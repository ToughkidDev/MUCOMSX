using System.Text;

namespace MucPlayground;

// Plays a #opl4 stream (msPs, Opl4Stream.cs) on the chips it is for: an OPL4 (YMF278B), the MSX
// PSG (AY-3-8910) and an SCC. Its writes are laid out in time once, then Step() is called once
// per sample (per driver step when the song's own driver runs beside it).
public sealed class Opl4Playback
{
    public MDSound.MDSound Mds { get; private set; }
    public string Chips { get; private set; } = "";
    public MDSound.ymf278b Opl4; public MDSound.ay8910 Ay; public MDSound.K051649 Scc;   // for the oscilloscope
    // An OPL4 MML song with rows of other chips (0102): the YM2608 and the MSX-MUSIC they play on.
    public MDSound.ym2608 Opna; public MDSound.emu2413 Opll;
    public readonly int[] OpnaAlgo = new int[6];
    public string ChipList { get; private set; } = "";      // "type:id:clock;..." for the channel view
    public string Title = "", Composer = "";
    public bool RomTones { get; private set; }               // plays tones of the OPL4's ROM
    public bool HasRom { get; private set; }
    public int Loops { get; private set; }                  // passes of the song, as its header counts them (Opl4Mub.Passes) or the stream's repeats
    public bool Ended { get; private set; }
    // Every write as it happens, in VGM terms (command, port, address, value): for the channel view.
    public Action<int, int, int, int> Log;
    // Of a stream opened with chips of the caller's own (Open's outside): which ones it plays, and
    // what they hold before the first write (a block of the OPL4's RAM, YM2608 writes: port, register, value).
    public bool HasOpl4 => !native; public bool HasPsg { get; private set; } public bool HasScc { get; private set; }
    public bool SccPlus => plus; public bool HasOpna { get; private set; } public bool HasOpll { get; private set; }
    public int RamAt { get; private set; } public int RamSize { get; private set; }
    public readonly List<(int port, int reg, int val)> OpnaSetup = new();
    Action<ChannelMixer.Chip, int, int, int> outside;
    // For measuring: stream ports left out (bit n: port n).
    public static int MutePorts = 0;

    long[] at; int[] write;
    internal long[] WriteTimes => at;       // (the sample each write is played at: NativeStream.TimingCheck)
    int loopIndex = -1, next;
    bool twoPasses;                         // the writes hold two passes (Opl4Mub.PlayLoop): the second starts at loopAt
    long loopAt, end, now;
    // The song's own passes, when they are not the stream's repeats (Opl4Mub.Passes): the sample the next
    // one ends at, counted from the start, and the sample a tick of the song played on and on comes at.
    long passEach, passTick, passSample, played; Func<long, long> tickSample;
    bool plus;
    readonly int[][] fm = { new int[256], new int[256] };
    readonly int[] wave = new int[256];
    readonly bool[] keyed = new bool[8]; readonly int[] opllReg = new int[64];
    bool native;

    // The chips play at the emulators' own levels, as the VGM engine plays the song's VGM
    // (rendered both ways, the samples are the same). For measuring: offsets of the OPL4, the
    // PSG and the SCC, in 0.5 dB steps.
    public static int[] LevelOffset = { 0, 0, 0 };
    // The channel view's faders (ChannelMixer): the OPL4's FM and wave channels, the PSG's and the SCC's.
    public readonly ChannelMixer Mixer = new();

    // Whether a stream keys on a wave of the OPL4's ROM (0 to 383; those after are in its RAM). The
    // header's bit2 says it only of a converted song's rhythm, not of ?GM, ?WT and RHTM in OPL4 MML.
    static bool KeysRomWave(int[] writes)
    {
        int[] wave = new int[24];
        foreach (int w in writes)
        {
            int reg = (w >> 8) & 255, val = w & 255;
            if (w >> 16 != 2) continue;
            if (reg >= 0x08 && reg < 0x20) wave[reg - 0x08] = (wave[reg - 0x08] & 0x100) | val;
            else if (reg >= 0x20 && reg < 0x38) wave[reg - 0x20] = (wave[reg - 0x20] & 0xFF) | (val & 1) << 8;
            else if (reg >= 0x68 && reg < 0x80 && (val & 0x80) != 0 && wave[reg - 0x68] < 384) return true;
        }
        return false;
    }

    // d: the msPs file. timeline: the song's own times (null: the stream's ticks, as an MSX plays it).
    // positions: where the song's rows are in its text at each tick (CompileResult.Positions), or null.
    // outside: takes every write (chip, port, register, value) in place of chips made here, for a
    // player that has its own (MDPlayer4Mac); Mds is then null.
    public static Opl4Playback Open(byte[] d, Opl4Mub.Timeline timeline, out string error, int[] positions = null, Action<ChannelMixer.Chip, int, int, int> outside = null)
    {
        Opl4Playback p = new();
        List<long> at = new(); List<int> write = new(), tickOf = new();
        double time = 0, perTick = 0; int lastTick = 0;
        List<(int tick, double time, double perTick)> tempos = new(); int loopTick = -1;
        long At(int tick)
        {
            if (timeline != null) return tick < timeline.TickAt.Length ? timeline.TickAt[tick] : timeline.End;
            time += (tick - lastTick) * perTick; lastTick = tick;
            return (long)Math.Round(time);
        }
        long loopTime = -1;
        if (!Opl4Mub.IsStream(d)) { error = "Not an msPs file."; return null; }
        if (Opl4Mub.SamplesCut(d)) { error = Opl4Mub.CutText; return null; }
        void Put(int tick, int port, int reg, int val) { at.Add(At(tick)); write.Add(port << 16 | reg << 8 | val); tickOf.Add(tick); }
        void Tempo(int tick, int reg, int div) { At(tick); perTick = Opl4Mub.TickSeconds(d, reg, div) * MucEngine.SampleRate; tempos.Add((tick, time, perTick)); }
        void Loop(int tick) { p.loopIndex = write.Count; loopTime = At(tick); loopTick = tick; }
        int ticks;
        // (on the song's own times every pass is laid out as the first)
        if (timeline != null) Opl4Mub.Play(d, Put, Tempo, Loop, out ticks, out error);
        else Opl4Mub.PlayLoop(d, Put, Tempo, Loop, out ticks, out p.twoPasses, out error);
        if (error != null) return null;
        if (p.twoPasses && positions != null)
        {
            // the marks of the second pass
            int period = ticks - loopTick; List<int> more = new(positions);
            for (int k = 0; k + 4 < positions.Length; k += 5)
                if (positions[k] >= loopTick - period && positions[k] < loopTick) { more.Add(positions[k] + period); for (int x = 1; x < 5; x++) more.Add(positions[k + x]); }
            positions = more.ToArray();
        }
        if (positions != null && timeline == null && tempos.Count > 0)
        {
            // Each mark at its tick's time, by the tempo in force there.
            List<long> markAt = new(); int seg = 0;
            for (int k = 0; k + 4 < positions.Length; k += 5)
            {
                int tick = positions[k];
                while (seg + 1 < tempos.Count && tempos[seg + 1].tick <= tick) seg++;
                markAt.Add((long)Math.Round(tempos[seg].time + (tick - tempos[seg].tick) * tempos[seg].perTick));
                if (p.markLoop < 0 && loopTick >= 0 && tick >= loopTick) p.markLoop = markAt.Count - 1;
            }
            p.markAt = markAt.ToArray(); p.marks = positions;
        }
        p.end = timeline != null ? timeline.End : At(ticks);
        p.loopAt = timeline != null ? timeline.LoopAt : loopTime;
        if (p.loopIndex >= 0 && (p.loopAt < 0 || p.end <= p.loopAt)) p.loopIndex = -1;
        if (p.loopIndex >= 0 && loopTick >= 0 && ticks > loopTick && Opl4Mub.Passes(d, out long passFirst, out long each))
        {
            long Within(long tick)
            {
                if (timeline != null) return tick < timeline.TickAt.Length ? timeline.TickAt[tick] : timeline.End;
                int k = tempos.Count - 1; while (k > 0 && tempos[k].tick > tick) k--;
                return (long)Math.Round(tempos[k].time + (tick - tempos[k].tick) * tempos[k].perTick);
            }
            long repeat = ticks - loopTick, length = p.end - p.loopAt;
            p.tickSample = tick => tick <= ticks ? Within(tick) : Within(loopTick + (tick - loopTick) % repeat) + (tick - loopTick) / repeat * length;
            p.passEach = each; p.passTick = passFirst; p.passSample = p.tickSample(passFirst);
        }
        if (timeline != null && timeline.Unroll && p.loopIndex >= 0 && loopTick >= 0 && ticks > loopTick)
        {
            // (tests) The passes after the first at the times the timeline has for them, not at the
            // first pass's times again: tick t of pass n is the timeline's tick t + n x (the loop's ticks).
            int body = write.Count, period = ticks - loopTick;
            for (int n = 1; loopTick + n * period < timeline.TickAt.Length; n++)
                for (int j = p.loopIndex; j < body; j++)
                {
                    int tick = tickOf[j] + n * period;
                    if (tick >= timeline.TickAt.Length) break;
                    at.Add(timeline.TickAt[tick]); write.Add(write[j]);
                }
            p.loopIndex = -1; p.end = timeline.TickAt[^1] + 1;
        }
        p.at = at.ToArray(); p.write = write.ToArray();
        p.plus = (d[0x08] & 8) != 0; p.RomTones = (d[0x08] & 4) != 0 || (!Opl4Mub.IsNative(d) && KeysRomWave(p.write));
        Opl4Mub.Tags(d, out p.Title, out p.Composer);

        bool psg = (d[0x09] & 4) != 0, scc = (d[0x09] & 0x20) != 0, opna = (d[0x09] & 8) != 0, opll = (d[0x09] & 0x10) != 0;
        if (Opl4Mub.IsNative(d) && d[0x35] != 0)
        {
            // the chips the song is played on, as the file says (NativeStream.cs)
            int own = d[0x35]; psg &= (own & 4) != 0; opna &= (own & 8) != 0; opll &= (own & 0x10) != 0; scc &= (own & 0x20) != 0;
        }
        else if (Opl4Mub.IsNative(d))
        {
            // (a file saved before 2026-12-28 does not say)
            // A #mucomsx stream names every chip its song's driver wrote to, also the ones the driver
            // only silences as it starts (and it sets up the MSX-MUSIC's rhythm in songs without an
            // MSX-MUSIC part too). Here the chips are the ones that sound (a volume above 0, a key
            // on, a sample started), so that the levels between the chips are the song's own
            // (ChipLevels: a chip's level can depend on the chips beside it). A chip that has a part
            // in the song and never sounds is left out by this, which the stream cannot tell from
            // the first case: the levels of such a song are not the song's (docs/MUCOMSX_TAG_SPEC.TXT 2.3).
            bool psgOn = false, sccOn = false, opllOn = false, opnaOn = false;
            foreach (int w in p.write)
            {
                int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (port == 3) psgOn |= reg >= 8 && reg <= 10 && (val & 0x1F) != 0;
                else if (port == Opl4Other.PortOpna0) opnaOn |= (reg == 0x28 && (val & 0xF0) != 0) || (reg >= 8 && reg <= 10 && (val & 0x1F) != 0) || (reg == 0x10 && (val & 0x80) == 0 && (val & 0x3F) != 0);
                else if (port == Opl4Other.PortOpna1) opnaOn |= reg == 0 && (val & 0x80) != 0 && (val & 0x01) == 0;
                else if (port == Opl4Other.PortOpll) opllOn |= (reg >= 0x20 && reg <= 0x28 && (val & 0x10) != 0) || (reg == 0x0E && (val & 0x20) != 0 && (val & 0x1F) != 0);
                else if (port == 7) { Opl4Mub.SccPort(reg, p.plus, out int vport, out _); sccOn |= vport == 2 && (val & 15) != 0; }
            }
            // (a stream in which nothing sounds keeps the chips of its header)
            if (psgOn || sccOn || opllOn || opnaOn) { psg &= psgOn; scc &= sccOn; opll &= opllOn; opna &= opnaOn; }
        }
        p.native = Opl4Mub.IsNative(d);        // a #mucomsx stream: the song's own chips, no OPL4
        p.HasPsg = psg; p.HasScc = scc; p.HasOpna = opna; p.HasOpll = opll;
        // A #mucomsx stream has no write of 29h: its player sets the six FM channels before tick 0
        // (docs/MUCOMSX_STREAM_MUB.TXT 5.1).
        if (opna && p.native) p.OpnaSetup.Add((0, 0x29, 0x82));
        if (opna && Opl4Mub.AdpcmData(d, out int adpcmAt, out int adpcmSize, out int adpcmRam, out int adpcmCtl))
            foreach (var (reg, val) in Opl4Other.AdpcmLoad(d, adpcmAt, adpcmSize, adpcmRam, adpcmCtl)) p.OpnaSetup.Add((1, reg, val));
        int sampleAt = BitConverter.ToInt32(d, 0x20), sampleSize = BitConverter.ToInt32(d, 0x24);
        if (!p.native && sampleAt > 0 && sampleSize > 0) { p.RamAt = sampleAt; p.RamSize = sampleSize; }
        if (outside != null) { p.outside = outside; return p; }

        List<MDSound.MDSound.Chip> chips = new(); List<string> names = new(), list = new();
        MDSound.ymf278b opl4 = new();
        byte[] rom = MucEngine.Opl4Rom;
        p.HasRom = rom != null;
        if (!p.native) chips.Add(new()
        {
            type = MDSound.MDSound.enmInstrumentType.YMF278B, ID = 0, Instrument = opl4,
            Update = opl4.Update, Start = opl4.Start, Stop = opl4.Stop, Reset = opl4.Reset,
            SamplingRate = MucEngine.SampleRate, Volume = LevelOffset[0], Clock = 33_868_800,
            Option = rom != null ? new object[] { (Func<string, Stream>)(_ => new MemoryStream(rom)) } : null,
        });
        if (!p.native) { p.Opl4 = opl4; names.Add("YMF278B (OPL4)"); list.Add("YMF278B:0:33868800"); }
        if (psg)
        {
            MDSound.ay8910 ay = new(); p.Ay = ay;
            chips.Add(new()
            {
                type = MDSound.MDSound.enmInstrumentType.AY8910, ID = 0, Instrument = ay,
                Update = ay.Update, Start = ay.Start, Stop = ay.Stop, Reset = ay.Reset,
                SamplingRate = MucEngine.SampleRate, Volume = LevelOffset[1], Clock = 1_789_773 / 2,
            });
            names.Add("AY8910 (MSX PSG)"); list.Add($"AY8910:0:{VgmWriter.PsgClock}");
        }
        if (scc)
        {
            MDSound.K051649 k = new(); p.Scc = k;
            chips.Add(new()
            {
                type = MDSound.MDSound.enmInstrumentType.K051649, ID = 0, Instrument = k,
                Update = k.Update, Start = k.Start, Stop = k.Stop, Reset = k.Reset,
                SamplingRate = MucEngine.SampleRate, Volume = LevelOffset[2], Clock = 1_789_773,
                // a #mucomsx stream's SCC is the song's own: set up as the song's driver sets it up
                Option = p.native ? new object[] { "mucom-exact-clock" } : null,
            });
            names.Add(p.plus ? "SCC+" : "SCC"); list.Add($"K051649:0:{VgmWriter.SccClock}");
        }
        if (opna)
        {
            MDSound.ym2608 ym = new(); p.Opna = ym;
            chips.Add(new()
            {
                type = MDSound.MDSound.enmInstrumentType.YM2608, ID = 0, Instrument = ym,
                Update = ym.Update, Start = ym.Start, Stop = ym.Stop, Reset = ym.Reset,
                SamplingRate = 55467, Volume = 0, Clock = MucEngine.OpnaClock,
                Option = new object[] { (Func<string, Stream>)MucEngine.OpenRhythm },
            });
            names.Add("YM2608"); list.Add($"YM2608:0:{MucEngine.OpnaClock}");
        }
        if (opll)
        {
            MDSound.emu2413 ym = new(); p.Opll = ym;
            chips.Add(new()
            {
                type = MDSound.MDSound.enmInstrumentType.YM2413emu, ID = 0, Instrument = ym,
                Update = ym.Update, Start = ym.Start, Stop = ym.Stop, Reset = ym.Reset,
                SamplingRate = MucEngine.SampleRate, Volume = 0, Clock = 3_579_545,
            });
            names.Add("YM2413 (MSX-MUSIC)"); list.Add($"YM2413:0:{VgmWriter.OplClock}");
        }
        p.Mds = new MDSound.MDSound(MucEngine.SampleRate, 2048, null);
        p.Mds.Init(MucEngine.SampleRate, 2048, chips.ToArray());
        foreach (var (port, reg, val) in p.OpnaSetup) p.Mds.WriteYM2608(0, (byte)port, (byte)reg, (byte)val);
        if (p.RamSize > 0) p.Mds.WriteYMF278BPCMRAMData(0, 0x200000, 0, (uint)p.RamSize, d, (uint)p.RamAt);
        p.Chips = string.Join(" + ", names); p.ChipList = string.Join(";", list);
        p.Mixer.Sink(ChannelMixer.Chip.Opl4, (id, port, a, v) => p.Mds.WriteYMF278B(0, (byte)port, (byte)a, (byte)v));
        p.Mixer.Sink(ChannelMixer.Chip.Psg, (id, port, a, v) => p.Mds.WriteAY8910(0, (byte)a, (byte)v));
        p.Mixer.Sink(ChannelMixer.Chip.Opna, (id, port, a, v) => p.Mds.WriteYM2608(0, (byte)port, (byte)a, (byte)v));
        p.Mixer.Sink(ChannelMixer.Chip.Opll, (id, port, a, v) => p.Mds.WriteYM2413emu(0, (byte)a, (byte)v));
        p.Mixer.Sink(ChannelMixer.Chip.Scc, (id, port, a, v) => { p.Mds.WriteK051649(0, port * 2, (byte)a); p.Mds.WriteK051649(0, port * 2 + 1, (byte)v); });
        return p;
    }

    // One sample (or one step of the driver beside it): what is due is written.
    // The rows' places in the text (Open's positions), reported as their ticks are played.
    public Action<int, int, int, int> Mark;
    long[] markAt = new long[0]; int[] marks; int markNext, markLoop = -1;

    public void Step()
    {
        if (Ended) return;
        if (passEach > 0)
            while (played >= passSample) { Loops++; passTick += passEach; passSample = tickSample(passTick); }
        else if (twoPasses && Loops == 0 && now >= loopAt) Loops = 1;
        played++;
        for (int guard = 0; guard < 4; guard++)
        {
            while (next < write.Length && at[next] <= now) Write(write[next++]);
            while (markNext < markAt.Length && markAt[markNext] <= now) { int k = markNext++ * 5; Mark?.Invoke(marks[k + 1], marks[k + 2], marks[k + 3], marks[k + 4]); }
            if (now < end) break;
            if (loopIndex < 0) { Ended = true; return; }
            now = loopAt; next = loopIndex; if (passEach <= 0) Loops++;
            markNext = markLoop < 0 ? markAt.Length : markLoop;
        }
        now++;
    }

    void Out(ChannelMixer.Chip chip, int port, int reg, int val)
    {
        if (outside != null) { outside(chip, port, reg, val); return; }
        byte v = (byte)Mixer.Adjust(chip, 0, port, reg, val);
        switch (chip)
        {
            case ChannelMixer.Chip.Opl4: Mds.WriteYMF278B(0, (byte)port, (byte)reg, v); break;
            case ChannelMixer.Chip.Psg: Mds.WriteAY8910(0, (byte)reg, v); return;
            case ChannelMixer.Chip.Opna: Mds.WriteYM2608(0, (byte)port, (byte)reg, v); break;
            case ChannelMixer.Chip.Opll: Mds.WriteYM2413emu(0, (byte)reg, v); break;
            case ChannelMixer.Chip.Scc: Mds.WriteK051649(0, port * 2, (byte)reg); Mds.WriteK051649(0, port * 2 + 1, v); return;
        }
        Mixer.After(chip, 0, port, reg);
    }

    void Write(int w)
    {
        int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
        if ((MutePorts >> port & 1) != 0 && !(port == 1 && reg == 5) && !(port == 2 && (reg == 2 || reg >= 0xF8))) return;
        if (port <= 2)
        {
            if (port < 2) fm[port][reg] = val; else wave[reg] = val;
            Out(ChannelMixer.Chip.Opl4, port, reg, val);
            Log?.Invoke(0xD0, port, reg, val);
        }
        else if (port == 3 && !HasPsg) return;
        else if (port == 3) { Out(ChannelMixer.Chip.Psg, 0, reg, val); Log?.Invoke(0xA0, 0, reg, val); }
        else if (port == Opl4Other.PortOpna0 || port == Opl4Other.PortOpna1)
        {
            if (!HasOpna) return;
            int op = port - Opl4Other.PortOpna0;
            if (reg >= 0xB0 && reg <= 0xB2) OpnaAlgo[op * 3 + reg - 0xB0] = val & 7;
            if (op == 0 && reg == 0x28) keyed[val & 7] = (val & 0xF0) != 0;
            Out(ChannelMixer.Chip.Opna, op, reg, val);
            Log?.Invoke(0x56 + op, 0, reg, val);
        }
        else if (port == Opl4Other.PortOpll)
        {
            if (!HasOpll) return;
            opllReg[reg & 63] = val;
            Out(ChannelMixer.Chip.Opll, 0, reg, val);
            Log?.Invoke(0x51, 0, reg, val);
        }
        else if (port == 7)
        {
            if (!HasScc) return;
            Opl4Mub.SccPort(reg, plus, out int vport, out int addr);
            Out(ChannelMixer.Chip.Scc, vport, addr, val);
            Log?.Invoke(0xD2, vport, addr, val);
        }
    }

    // The rows of an OPL4 MML song (Opl4Mml.cs) by the numbers of their position marks (Track.TraceKey:
    // 7000 OP3, 8000 WAV, 9000 RHTM, 9010 ADPB, + letter * 10 + page), and the wave channels no row
    // is named after that the song plays all the same (?PY), as WAV rows. Null without such rows.
    internal List<ChannelScope.Opl4Row> MmlRows(int[] positions)
    {
        SortedSet<int> keys = new();
        for (int k = 1; positions != null && k < positions.Length; k += 5) if (positions[k] is >= 7000 and < 10000) keys.Add(positions[k] / 10);
        if (keys.Count == 0) return null;
        List<ChannelScope.Opl4Row> rows = new();
        bool[] owned = new bool[24], keyedWaves = KeyedWaves();
        foreach (int key in keys)
        {
            int part = key % 100;
            if (key < 800)
            {
                if (part >= 12) continue;
                int bank = part % 6 / 3 * 9, c = part % 3;
                // OP3A-OP3F: a pair, and the channel beside it that helps YM2608 voices when it is no row
                int[] fm = part >= 6 ? new[] { bank + 6 + c } : keys.Contains(706 + part) ? new[] { bank + c, bank + c + 3 } : new[] { bank + c, bank + c + 3, bank + c + 6 };
                rows.Add(new("OP3" + (char)('A' + part), "OPL3", fm, Array.Empty<int>()));
            }
            else if (key == 900)
            {
                rows.Add(new("RHTM", "RHY", Array.Empty<int>(), Enumerable.Range(Opl4Converter.RhythmChannel, 6).ToArray()));
                for (int n = 0; n < 6; n++) owned[Opl4Converter.RhythmChannel + n] = true;
            }
            else if (key == 901) { rows.Add(new("ADPB", "ADPCM", Array.Empty<int>(), new[] { Opl4Converter.AdpcmChannel })); owned[Opl4Converter.AdpcmChannel] = true; }
            else if (part < 24) { rows.Add(WaveRow(part)); owned[part] = true; }
        }
        for (int n = 0; n < 24; n++) if (!owned[n] && keyedWaves[n]) rows.Add(WaveRow(n));
        int Place(ChannelScope.Opl4Row r) => r.Name[0] switch { 'O' => r.Name[3] - 'A', 'W' => 100 + r.Name[3] - 'A', 'R' => 200, _ => 201 };
        return rows.OrderBy(Place).ToList();
    }
    static ChannelScope.Opl4Row WaveRow(int n) => new("WAV" + (char)('A' + n), "OPL4", Array.Empty<int>(), new[] { n });

    // The wave channels a key-on of the stream goes to.
    bool[] KeyedWaves()
    {
        bool[] on = new bool[24];
        foreach (int w in write) if (w >> 16 == 2 && (w >> 8 & 255) is >= 0x68 and < 0x80 && (w & 0x80) != 0) on[(w >> 8 & 255) - 0x68] = true;
        return on;
    }

    // Every note off (the song ended or was stopped).
    public void Silence()
    {
        if (Mds == null && outside == null) return;
        try
        {
            if (!native)
            {
                Write(0 << 16 | 0xBD << 8 | (fm[0][0xBD] & 0xC0));
                for (int b = 0; b < 2; b++)
                    for (int c = 0; c < 9; c++) Write(b << 16 | (0xB0 + c) << 8 | (fm[b][0xB0 + c] & ~0x20 & 255));
                for (int c = 0; c < 24; c++) Write(2 << 16 | (0x68 + c) << 8 | (wave[0x68 + c] & 0x7F) | 0x40);
            }
            for (int c = 0; c < 3; c++) Write(3 << 16 | (8 + c) << 8);
            Write(7 << 16 | 0xAF << 8);
            if (HasOpna)
            {
                // the YM2608 as the song's own player leaves it: keys off, rhythm and ADPCM stopped, SSG silent
                int a = Opl4Other.PortOpna0 << 16, b = Opl4Other.PortOpna1 << 16;
                for (int ch = 0; ch < 6; ch++) Write(a | 0x28 << 8 | (ch < 3 ? ch : ch + 1));
                Write(b | 0x00 << 8 | 0x01); Write(a | 0x10 << 8 | 0xBF);
                for (int c = 0; c < 3; c++) Write(a | (8 + c) << 8);
            }
            if (HasOpll)
            {
                Write(Opl4Other.PortOpll << 16 | 0x0E << 8 | (opllReg[0x0E] & 0x20));
                for (int c = 0; c < 9; c++) Write(Opl4Other.PortOpll << 16 | (0x20 + c) << 8 | (opllReg[0x20 + c] & 0x0F));
            }
        }
        catch { }
    }
}
