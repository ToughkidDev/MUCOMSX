using System.Text;

namespace MucPlayground;

// Plays a #opl4 stream (msPs, Opl4Stream.cs) on the chips it is for: an OPL4 (YMF278B), the MSX
// PSG (AY-3-8910) and an SCC. Its writes are laid out in time once, then Step() is called once
// per sample (per driver step when the song's own driver runs beside it).
public sealed class Opl4Playback
{
    public MDSound.MDSound Mds { get; private set; }
    public string Chips { get; private set; } = "";
    public MDSound.ay8910 Ay; public MDSound.K051649 Scc;   // for the oscilloscope
    // An OPL4 MML song with rows of other chips (0102): the YM2608 and the MSX-MUSIC they play on.
    public MDSound.ym2608 Opna; public MDSound.emu2413 Opll;
    public readonly int[] OpnaAlgo = new int[6];
    public string ChipList { get; private set; } = "";      // "type:id:clock;..." for the channel view
    public string Title = "", Composer = "";
    public bool RomTones { get; private set; }               // plays drum tones of the OPL4's ROM
    public bool HasRom { get; private set; }
    public int Loops { get; private set; }
    public bool Ended { get; private set; }
    // Every write as it happens, in VGM terms (command, port, address, value): for the channel view.
    public Action<int, int, int, int> Log;
    // For measuring: stream ports left out (bit n: port n).
    public static int MutePorts = 0;

    long[] at; int[] write;
    int loopIndex = -1, next;
    long loopAt, end, now;
    bool plus;
    readonly int[][] fm = { new int[256], new int[256] };
    readonly int[] wave = new int[256];
    readonly bool[] keyed = new bool[8]; readonly int[] opllReg = new int[64];

    // The chips play at the emulators' own levels, as the VGM engine plays the song's VGM
    // (rendered both ways, the samples are the same). For measuring: offsets of the OPL4, the
    // PSG and the SCC, in 0.5 dB steps.
    public static int[] LevelOffset = { 0, 0, 0 };
    // The channel view's faders (ChannelMixer): the OPL4's FM and wave channels, the PSG's and the SCC's.
    public readonly ChannelMixer Mixer = new();

    // d: the msPs file. timeline: the song's own times (null: the stream's ticks, as an MSX plays it).
    // positions: where the song's rows are in its text at each tick (CompileResult.Positions), or null.
    public static Opl4Playback Open(byte[] d, Opl4Mub.Timeline timeline, out string error, int[] positions = null)
    {
        Opl4Playback p = new();
        List<long> at = new(); List<int> write = new();
        double time = 0, perTick = 0; int lastTick = 0;
        List<(int tick, double time, double perTick)> tempos = new(); int loopTick = -1;
        long At(int tick)
        {
            if (timeline != null) return tick < timeline.TickAt.Length ? timeline.TickAt[tick] : timeline.End;
            time += (tick - lastTick) * perTick; lastTick = tick;
            return (long)Math.Round(time);
        }
        long loopTime = -1;
        Opl4Mub.Play(d, (tick, port, reg, val) => { at.Add(At(tick)); write.Add(port << 16 | reg << 8 | val); },
            (tick, reg, div) => { At(tick); perTick = (256 - reg) * div * Opl4Mub.TimerUnit * MucEngine.SampleRate; tempos.Add((tick, time, perTick)); },
            tick => { p.loopIndex = write.Count; loopTime = At(tick); loopTick = tick; }, out int ticks, out error);
        if (error != null) return null;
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
        p.at = at.ToArray(); p.write = write.ToArray();
        p.plus = (d[0x08] & 8) != 0; p.RomTones = (d[0x08] & 4) != 0;
        Opl4Mub.Tags(d, out p.Title, out p.Composer);

        bool psg = (d[0x09] & 4) != 0, scc = (d[0x09] & 0x20) != 0, opna = (d[0x09] & 8) != 0, opll = (d[0x09] & 0x10) != 0;
        List<MDSound.MDSound.Chip> chips = new(); List<string> names = new(), list = new();
        MDSound.ymf278b opl4 = new();
        byte[] rom = MucEngine.Opl4Rom;
        p.HasRom = rom != null;
        chips.Add(new()
        {
            type = MDSound.MDSound.enmInstrumentType.YMF278B, ID = 0, Instrument = opl4,
            Update = opl4.Update, Start = opl4.Start, Stop = opl4.Stop, Reset = opl4.Reset,
            SamplingRate = MucEngine.SampleRate, Volume = LevelOffset[0], Clock = 33_868_800,
            Option = rom != null ? new object[] { (Func<string, Stream>)(_ => new MemoryStream(rom)) } : null,
        });
        names.Add("YMF278B (OPL4)"); list.Add("YMF278B:0:33868800");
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
        int adpcmAt = BitConverter.ToInt32(d, 0x38), adpcmSize = BitConverter.ToInt32(d, 0x3C);
        if (opna && adpcmAt > 0 && adpcmSize > 0 && adpcmAt + adpcmSize <= d.Length)
            foreach (var (reg, val) in Opl4Other.AdpcmLoad(d, adpcmAt, adpcmSize)) p.Mds.WriteYM2608(0, 1, (byte)reg, (byte)val);
        int sampleAt = BitConverter.ToInt32(d, 0x20), sampleSize = BitConverter.ToInt32(d, 0x24);
        if (sampleAt > 0 && sampleSize > 0 && sampleAt + sampleSize <= d.Length)
            p.Mds.WriteYMF278BPCMRAMData(0, 0x200000, 0, (uint)sampleSize, d, (uint)sampleAt);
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
        for (int guard = 0; guard < 4; guard++)
        {
            while (next < write.Length && at[next] <= now) Write(write[next++]);
            while (markNext < markAt.Length && markAt[markNext] <= now) { int k = markNext++ * 5; Mark?.Invoke(marks[k + 1], marks[k + 2], marks[k + 3], marks[k + 4]); }
            if (now < end) break;
            if (loopIndex < 0) { Ended = true; return; }
            now = loopAt; next = loopIndex; Loops++;
            markNext = markLoop < 0 ? markAt.Length : markLoop;
        }
        now++;
    }

    void Write(int w)
    {
        int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
        if ((MutePorts >> port & 1) != 0 && !(port == 1 && reg == 5) && !(port == 2 && (reg == 2 || reg >= 0xF8))) return;
        if (port <= 2)
        {
            if (port < 2) fm[port][reg] = val; else wave[reg] = val;
            Mds.WriteYMF278B(0, (byte)port, (byte)reg, (byte)Mixer.Adjust(ChannelMixer.Chip.Opl4, 0, port, reg, val));
            Mixer.After(ChannelMixer.Chip.Opl4, 0, port, reg);
            Log?.Invoke(0xD0, port, reg, val);
        }
        else if (port == 3) { Mds.WriteAY8910(0, (byte)reg, (byte)Mixer.Adjust(ChannelMixer.Chip.Psg, 0, 0, reg, val)); Log?.Invoke(0xA0, 0, reg, val); }
        else if (port == Opl4Other.PortOpna0 || port == Opl4Other.PortOpna1)
        {
            if (Opna == null) return;
            int op = port - Opl4Other.PortOpna0;
            if (reg >= 0xB0 && reg <= 0xB2) OpnaAlgo[op * 3 + reg - 0xB0] = val & 7;
            if (op == 0 && reg == 0x28) keyed[val & 7] = (val & 0xF0) != 0;
            Mds.WriteYM2608(0, (byte)op, (byte)reg, (byte)Mixer.Adjust(ChannelMixer.Chip.Opna, 0, op, reg, val));
            Mixer.After(ChannelMixer.Chip.Opna, 0, op, reg);
            Log?.Invoke(0x56 + op, 0, reg, val);
        }
        else if (port == Opl4Other.PortOpll)
        {
            if (Opll == null) return;
            opllReg[reg & 63] = val;
            Mds.WriteYM2413emu(0, (byte)reg, (byte)Mixer.Adjust(ChannelMixer.Chip.Opll, 0, 0, reg, val));
            Mixer.After(ChannelMixer.Chip.Opll, 0, 0, reg);
            Log?.Invoke(0x51, 0, reg, val);
        }
        else if (port == 7)
        {
            Opl4Mub.SccPort(reg, plus, out int vport, out int addr);
            Mds.WriteK051649(0, vport * 2, (byte)addr); Mds.WriteK051649(0, vport * 2 + 1, (byte)Mixer.Adjust(ChannelMixer.Chip.Scc, 0, vport, addr, val));
            Log?.Invoke(0xD2, vport, addr, val);
        }
    }

    // Every note off (the song ended or was stopped).
    public void Silence()
    {
        if (Mds == null) return;
        try
        {
            Write(0 << 16 | 0xBD << 8 | (fm[0][0xBD] & 0xC0));
            for (int b = 0; b < 2; b++)
                for (int c = 0; c < 9; c++) Write(b << 16 | (0xB0 + c) << 8 | (fm[b][0xB0 + c] & ~0x20 & 255));
            for (int c = 0; c < 24; c++) Write(2 << 16 | (0x68 + c) << 8 | (wave[0x68 + c] & 0x7F) | 0x40);
            for (int c = 0; c < 3; c++) Write(3 << 16 | (8 + c) << 8);
            Write(7 << 16 | 0xAF << 8);
            if (Opna != null)
            {
                // the YM2608 as the song's own player leaves it: keys off, rhythm and ADPCM stopped, SSG silent
                int a = Opl4Other.PortOpna0 << 16, b = Opl4Other.PortOpna1 << 16;
                for (int ch = 0; ch < 6; ch++) Write(a | 0x28 << 8 | (ch < 3 ? ch : ch + 1));
                Write(b | 0x00 << 8 | 0x01); Write(a | 0x10 << 8 | 0xBF);
                for (int c = 0; c < 3; c++) Write(a | (8 + c) << 8);
            }
            if (Opll != null)
            {
                Write(Opl4Other.PortOpll << 16 | 0x0E << 8 | (opllReg[0x0E] & 0x20));
                for (int c = 0; c < 9; c++) Write(Opl4Other.PortOpll << 16 | (0x20 + c) << 8 | (opllReg[0x20 + c] & 0x0F));
            }
        }
        catch { }
    }
}
