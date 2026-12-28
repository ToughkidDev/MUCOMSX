using System.Text;

namespace MucPlayground;

// The MUB of a `#opl4` song: "msPs", a register stream a Z80 can play without a sequencer.
// The format is described in docs/OPL4_STREAM_MUB.TXT; this file writes it and reads it back.
//
// The song is compiled and run as usual, its YM2608 writes are converted for the OPL4 and the
// PSG (Opl4Convert.cs), and what each driver tick writes becomes one frame of the stream.
// Frames that repeat are stored once and referenced.
public static class Opl4Mub
{
    public const int SegmentSize = 16384, HeaderSize = 64, MaxDepth = 4;
    public const double TimerUnit = 2736.0 / 33868800;             // the OPL4's FM timer 1 counts in steps of 80.78 us

    // A line that starts with #opl4 (the tag takes no value).
    public static bool HasTag(string text)
    {
        foreach (string line in MucEngine.SongText(text).Split('\n'))
        {
            string t = line.TrimStart();
            if (t.Length >= 5 && t.StartsWith("#opl4", StringComparison.OrdinalIgnoreCase) && (t.Length == 5 || !char.IsLetterOrDigit(t[5]))) return true;
        }
        return false;
    }

    public static bool IsStream(byte[] d) => d != null && d.Length >= HeaderSize && d[0] == 'm' && d[1] == 's' && d[2] == 'P' && d[3] == 's';
    // A #mucomsx song's stream (0200, NativeStream.cs): the song's own chips, no OPL4. Its tick is the
    // YM2608's timer B ((256 - NB) x 2,304 clocks), the tempo is the stream's own writes of 26h, and
    // F7h mm stands for 27h's mode bits.
    public static bool IsNative(byte[] d) => IsStream(d) && d[4] == '0' && d[5] == '2' && d[6] == '0' && d[7] == '0';
    // The seconds of a tick for the timer value and divider the stream gives. In a 0200 stream:
    // timer B's period for the value. div 0 (Play gives it for the header's value of a stream whose
    // song ran once per screen frame, 08h bit 4): the frame. Such a stream has no write of 26h when
    // its song's ticks were frames, and then every tick is a frame (the header's 198 is the nearest
    // timer value, 0.26% slower; docs/MUCOMSX_STREAM_MUB.TXT 5.3 lets a player use either). When the
    // song's driver set a tempo, its 26h write is in the stream and the ticks are the timer's.
    public static double TickSeconds(byte[] d, int reg, int div)
        => !IsNative(d) ? (256 - reg) * div * TimerUnit : div == 0 ? Opl4Converter.VsyncPeriod : (256 - reg) * 2304.0 / MucEngine.OpnaClock;
    // The header names samples past the file's end: a file cut short, which would play without them.
    public const string CutText = "The file is damaged: its samples are not all there.";
    public static bool SamplesCut(byte[] d)
    {
        bool Past(int field) { int at = BitConverter.ToInt32(d, field), size = BitConverter.ToInt32(d, field + 4); return at < 0 || size < 0 || (at > 0 && (long)at + size > d.Length); }
        return (!IsNative(d) && Past(0x20)) || ((IsNative(d) || d[7] >= '2') && Past(0x38));
    }

    // The YM2608's ADPCM data of a stream: 0102 holds the RAM from address 0 as it is, 0200 a block
    // with a 16-byte head (control 2, the RAM address and length of the data; docs/MUCOMSX_STREAM_MUB.TXT 4).
    public static bool AdpcmData(byte[] d, out int at, out int size, out int ramAddress, out int control2)
    {
        at = BitConverter.ToInt32(d, 0x38); size = BitConverter.ToInt32(d, 0x3C); ramAddress = 0; control2 = 0;
        if (!IsStream(d) || at <= 0 || size <= 0 || (long)at + size > d.Length) return false;
        if (!IsNative(d)) return d[7] >= '2';
        if (size < 16) return false;
        control2 = d[at]; ramAddress = BitConverter.ToInt32(d, at + 4); int n = BitConverter.ToInt32(d, at + 8);
        if (n <= 0 || 16 + (long)n > size || ramAddress < 0 || (long)ramAddress + n > 0x40000) return false;
        at += 16; size = n; return true;
    }

    // The OPL4 timer-1 register value and the number of its interrupts that make one tick of this length (seconds).
    static void TimerFor(double period, out int reg, out int div)
    {
        double target = period / TimerUnit;
        div = Math.Max(1, Math.Min(16, (int)Math.Ceiling(target / 256)));
        int count = Math.Max(1, Math.Min(256, (int)Math.Round(target / div)));
        reg = (256 - count) & 255;
    }

    // When the song's own driver wrote what each tick of its stream holds: samples (44100 Hz) from
    // the start. A stream played on these times runs beside the driver (the stream's own ticks
    // are the OPL4 timer's, a fraction of a percent off).
    public sealed class Timeline
    {
        public long[] TickAt;           // by tick; ticks past its end are at End
        public long LoopAt = -1, End;   // where the second pass starts, and where the log ends
        public bool Unroll;             // (tests) see Opl4Playback.Open
        internal List<ChannelScope.Opl4Row> Rows;     // the song's parts on the OPL4 (for the oscilloscope)
        public bool SsgOnPsg;           // the PSG plays the YM2608's SSG part (D E F)
    }

    // mub: the song compiled as usual. Null and an error when it cannot be played.
    public static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out string info, byte[] source = null)
        => Build(mub, openFile, maxSeconds, out error, out info, out _, source);

    // source: the song's MUC text (Shift-JIS), for the tags of a MUB that does not carry them all.
    public static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out string info, out Timeline timeline, byte[] source = null)
    {
        // (a mistake of the converter's is this song's error, not the engine's end)
        Opl4Converter cv = new();
        try { return Build(mub, openFile, maxSeconds, cv, out error, out info, out timeline, source); }
        catch (Exception e)
        {
            info = ""; timeline = null;
            error = $"#opl4: the converter failed{(cv.Place != "" ? " at " + cv.Place : "")}: {e.Message}";
            return null;
        }
    }

    static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, Opl4Converter cv, out string error, out string info, out Timeline timeline, byte[] source)
    {
        info = ""; timeline = null;
        // The chips the song plays on show in a short run already.
        byte[] log = MucPlayer.ExportVgm(mub, openFile, 1, out error);
        if (log == null) return null;
        if ((BitConverter.ToUInt32(log, 0x48) & 0x40000000) != 0 || BitConverter.ToUInt32(log, 0x30) != 0 || BitConverter.ToUInt32(log, 0x4C) != 0)
        {
            error = "#opl4: songs for a second YM2608, a YM2610 or a YM2151 cannot be converted.";
            return null;
        }
        List<Opl4Converter.Tick> ticks = PlaySong(mub, openFile, maxSeconds, out log, out int loopTick, out int endTicks, out long loopAt, out long end, out long passAt, out long passTicks, out error);
        if (ticks == null) return null;
        bool sccPlus = (BitConverter.ToUInt32(log, 0x9C) & 0x80000000) != 0;
        if (ticks.Count == 0) { error = "#opl4: the song writes nothing."; return null; }
        timeline = new Timeline { TickAt = ticks.Select(t => t.At).ToArray(), LoopAt = loopAt, End = end };
        cv.Opna = BitConverter.ToUInt32(log, 0x48) != 0;
        List<int> restore = cv.Run(ticks, loopTick);
        timeline.Rows = cv.ScopeRows(); timeline.SsgOnPsg = cv.SsgOnPsg;

        byte[] tags = TagBlock(mub, source);
        byte[] samples = SampleBlock(cv.Waves, WaveBits(tags), out int waves8);
        byte[] file = Assemble(new Parts
        {
            Ticks = ticks, LoopTick = loopTick, EndTicks = endTicks, Restore = restore, Tags = tags, Samples = samples,
            Flags = (cv.UsesRhythm ? 4 : 0) | (cv.UsesScc && sccPlus ? 8 : 0) | (ticks[0].Period == Opl4Converter.VsyncPeriod ? 0x10 : 0),
            Chips = (cv.UsesFm || cv.UsesOpll ? 1 : 0) | (cv.UsesAdpcm || cv.UsesRhythm ? 2 : 0) | (cv.UsesPsg ? 4 : 0) | (cv.UsesScc ? 0x20 : 0),
            WaveCount = cv.Waves.Count, Headroom = cv.Headroom, PassAt = passAt, PassTicks = passTicks,
        }, out Stats st, out error);
        if (file == null) { if (error != null) error = "#opl4: " + char.ToLowerInvariant(error[0]) + error[1..]; return null; }

        info = $"msPs: {file.Length} bytes (stream {st.Stream} in {st.Segments} segment(s), samples {samples.Length}, tags {tags.Length}); "
            + $"{st.TotalTicks} ticks, {st.Frames} frames ({st.Different} different), {st.References} references (depth {st.Deepest}), "
            + $"most writes in a tick {st.MaxWrites}, first tick {st.FirstTick}; FM notes {cv.Notes}, RAM waves {cv.Waves.Count}, FM mix -{cv.Headroom * 3} dB"
            + (st.LoopTick >= 0 ? $"; repeats from tick {st.LoopTick} ({restore.Count} writes to get back)" : "; ends")
            + (cv.UsesOpll ? "; MSX-MUSIC on the OPL4's FM" + (cv.OpllChannels != "" ? $" (FM {cv.OpllChannels})" : "") : "") + (cv.UsesScc ? sccPlus ? "; SCC+" : "; SCC" : "") + (cv.Balance != "" ? "; with the YM2608: " + cv.Balance : "")
            + (cv.DroppedPsgNotes > 0 ? $"; the MSX PSG parts are left out (the PSG plays the YM2608's SSG parts; {cv.DroppedPsgNotes} notes)" : "")
            + (cv.LostHelpers > 0 ? $"; {cv.LostHelpers} FM channel(s) play algorithm 2, 3 or 5 voices (or FM3 notes of their own) without their third OPL channel" : "")
            + (cv.DroppedOpll > 0 ? $"; {cv.DroppedOpll} MSX-MUSIC channel(s) left out (no OPL channel free)" : "")
            + (cv.DroppedSamples > 0 ? $"; {cv.DroppedSamples} sample(s) beyond the 128 RAM waves left out" : "")
            + (cv.LongSamples > 0 ? $"; {cv.LongSamples} sample(s) longer than {Opl4Converter.MaxWaveSamples} samples made into fewer samples that play faster" : "")
            + (waves8 > 0 ? $"; {waves8} of the {cv.Waves.Count} RAM waves in 8 bits" : "")
            + (samples.Length > 640 * 1024 ? $"; the samples take {(samples.Length + 1023) / 1024} KB of the OPL4's RAM, more than a 640 KB MoonSound has" : "");
        return file;
    }

    // The song's ticks as its driver plays them, up to the end of what repeats. The engine's own pass
    // is taken when the song does repeat with it: the ticks after it (one more pass, at least 30 s) are
    // the pass again. Its count follows one part's loop, and parts whose loops have other lengths do
    // not repeat with it (Detana!! TwinBee 09: 2,863 ticks counted, 2,880 played), or it comes to 2 in
    // the tick it came to 1 (a part ends that lasted longer than two loops of another): then the period
    // is looked for in a longer log, taken further until it has one: 300, 600, 900, 1,200 s more and
    // maxSeconds of it. (The log is quick to make: SkipIdle in MucEngine.cs.) A song whose log has none
    // keeps the engine's pass.
    static List<Opl4Converter.Tick> PlaySong(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out byte[] log, out int loopTick, out int endTicks, out long loopAt, out long end, out long passAt, out long passTicks, out string error)
    {
        loopTick = -1; endTicks = 1; loopAt = end = -1; passAt = passTicks = 0;
        MucPlayer.LongLog run = new(mub, openFile, maxSeconds, 1);
        log = run.Until(30); error = run.Error;
        if (log == null) return null;
        bool capped = run.Capped; long passEnd = run.PassEnd;
        var ticks = Opl4Converter.ReadLog(log, out loopTick, out endTicks, out loopAt, out end, passEnd);
        if (ticks.Count == 0 || (passEnd < 0 && !capped)) return ticks;     // (it ends)
        int total = ticks.Count - 1 + endTicks, pass = total - loopTick;
        if (passEnd >= 0 && loopTick > 0 && pass > 0) { passAt = loopTick; passTicks = pass; }
        List<Opl4Converter.Tick> full;
        bool Take(List<Opl4Converter.Tick> all, out int start, out int length)
            => Opl4Converter.FindPeriod(all, passEnd >= 0, Math.Min(total, all.Count), out start, out length) && start + length < all.Count;
        int from, period;
        if (passEnd >= 0)
        {
            full = Opl4Converter.ReadLog(log, out _, out _);
            bool exact = loopTick >= 0 && pass > 0 && full.Count > total;
            for (int i = total; i < full.Count - 1 && exact; i++) exact = full[i].In.SequenceEqual(full[i - pass].In);
            if (exact)
            {
                int later = Opl4Converter.Settle(i => full[i].In, loopTick, pass);
                if (later == 0) return ticks;
                if (total + later < full.Count)
                {
                    loopTick += later; endTicks = 1; loopAt = full[loopTick].At; end = full[total + later].At;
                    return full.GetRange(0, total + later);
                }
            }
            foreach (int more in new[] { 300, 600, 900, 1200, maxSeconds })
            {
                if (run.Over || Take(full, out _, out _)) break;
                byte[] longer = run.Until(more);
                error = run.Error;
                full = Opl4Converter.ReadLog(longer, out _, out _);
            }
        }
        else full = ticks;
        // (The engine's pass had no repeat of its own, and what is found is one without a sound: the song ends.)
        if (Take(full, out from, out period) && !(loopTick < 0 && passEnd >= 0 && Opl4Other.Silent(i => full[i].In, from, period)))
        {
            int later = Opl4Converter.Settle(i => full[i].In, from, period);
            if (from + later + period < full.Count) from += later;
            loopTick = from; endTicks = 1; loopAt = full[from].At; end = full[from + period].At;
            ticks = full.GetRange(0, from + period);
        }
        return ticks;
    }

    // Passes this near to the stream's repeat (in ticks) are taken as the same.
    const int PassSlack = 32;

    // The song's own passes (header 37h bit 0, 40h, 44h): the tick the first ends in, and the ticks of each
    // after it. False: they are the stream's repeats.
    public static bool Passes(byte[] d, out long first, out long each)
    {
        first = each = 0;
        if (!IsStream(d) || IsNative(d) || (d[0x37] & 1) == 0 || (d[0x08] & 1) == 0 || d.Length < HeaderSize + 8) return false;
        first = BitConverter.ToUInt32(d, HeaderSize); each = BitConverter.ToUInt32(d, HeaderSize + 4);
        return first > 0 && each > 0;
    }

    // What a stream is put together from: the ticks' writes (Out) and periods, where it repeats,
    // the writes that bring the chips back to what they held there, the tags and the sample block.
    internal sealed class Parts
    {
        public List<Opl4Converter.Tick> Ticks; public int LoopTick = -1, EndTicks = 1;
        public List<int> Restore = new();
        // The tempo of the loop tick is written again when the stream comes back to it (Opl4Mml: a
        // repeat that is one pass played again, where the tempo at the end is not the loop tick's).
        public bool LoopTempo;
        public byte[] Tags, Samples;
        public int Flags, Chips, WaveCount, Headroom;       // header 08h (bits 2-4), 09h, 35h, 36h
        // The song's own passes: the tick in which every part has repeated once, and the ticks of each pass
        // after it (0: not known). The stream's repeat can be another: it goes from where everything it
        // writes comes again, which parts with repeats of different lengths do only after many passes.
        public long PassAt = -1, PassTicks;
        public byte[] Adpcm;                                // the YM2608's ADPCM RAM (header 38h, 3Ch)
        public bool Extended;                               // 0102: ports 4-6 or the ADPCM block
    }

    internal struct Stats { public int Stream, Segments, TotalTicks, Frames, Different, References, Deepest, MaxWrites, FirstTick, LoopTick; }

    internal static byte[] Assemble(Parts parts, out Stats stats, out string error)
    {
        error = null; stats = default;
        List<Opl4Converter.Tick> ticks = parts.Ticks; int loopTick = parts.LoopTick, endTicks = parts.EndTicks; List<int> restore = parts.Restore;
        // ---- frames: what one tick writes, then how many ticks until the next ----------------
        List<byte[]> frames = new(); List<int> frameTick = new();
        int loopFrame = -1, maxWrites = 0;
        double period = ticks[0].Period > 0 ? ticks[0].Period : 56 * Opl4Converter.TimerBUnit;
        TimerFor(period, out int firstReg, out int firstDiv);
        int totalTicks = ticks.Count - 1 + endTicks;
        // The timer register and D each tick goes on with (after its F4h), and which ticks change them.
        int[] regAt = new int[ticks.Count], divAt = new int[ticks.Count]; bool[] tempoAt = new bool[ticks.Count];
        for (int i = 0; i < ticks.Count; i++)
        {
            Opl4Converter.Tick t = ticks[i];
            tempoAt[i] = i > 0 && t.Period > 0 && t.Period != period;
            if (t.Period > 0) period = t.Period;
            if (i == 0) { regAt[0] = firstReg; divAt[0] = firstDiv; }
            else if (tempoAt[i]) TimerFor(period, out regAt[i], out divAt[i]);
            else { regAt[i] = regAt[i - 1]; divAt[i] = divAt[i - 1]; }
        }
        // The OPL4's timer takes a new value at its next overflow: an interval that has begun runs
        // with the value it began with, whatever the tick writes. A player that only wrote F4h's T
        // would come an interval late after each change. So the tick before a change carries F6h
        // with the new T, which the player writes at the interrupt just before the next tick (with
        // D = 1 right after this tick; with D > 1 at this tick's last interrupt): every interval of
        // the changed tick then runs with it. A song that repeats and sets a tempo at its loop tick
        // has it on its last tick too, for the passes after the first.
        if (parts.LoopTempo && loopTick > 0 && loopTick < ticks.Count && (regAt[loopTick] != regAt[^1] || divAt[loopTick] != divAt[^1])) tempoAt[loopTick] = true;
        Dictionary<int, int> early = new();
        for (int k = 1; k < ticks.Count; k++) if (tempoAt[k]) early[k - 1] = regAt[k];
        if (loopTick > 0 && loopTick < ticks.Count && tempoAt[loopTick]) early[totalTicks - 1] = regAt[loopTick];
        List<(int tick, byte[] body)> bodies = new();
        for (int i = 0; i < Math.Max(ticks.Count, totalTicks); i++)
        {
            bool real = i < ticks.Count, pre = early.TryGetValue(i, out int preReg);
            List<int> outs = real ? ticks[i].Out : new List<int>();
            if (outs.Count == 0 && !(real && tempoAt[i]) && i != 0 && i != loopTick && !pre) continue;
            MemoryStream b = new();
            Groups(b, outs);
            if (real && tempoAt[i]) { b.WriteByte(0xF4); b.WriteByte((byte)regAt[i]); b.WriteByte((byte)divAt[i]); }
            if (pre) { b.WriteByte(0xF6); b.WriteByte((byte)preReg); }
            if (i > 0) maxWrites = Math.Max(maxWrites, outs.Count + (pre ? 1 : 0));
            bodies.Add((i, b.ToArray()));
        }
        for (int k = 0; k < bodies.Count; k++)
        {
            int wait = (k + 1 < bodies.Count ? bodies[k + 1].tick : totalTicks) - bodies[k].tick;
            if (bodies[k].tick == loopTick) loopFrame = frames.Count;
            byte[] body = bodies[k].body; int tickNow = bodies[k].tick;
            do
            {
                int w = Math.Min(wait, 256);
                byte[] f = new byte[body.Length + (w <= 16 ? 1 : 2)];
                body.CopyTo(f, 0);
                if (w <= 16) f[^1] = (byte)(0xE0 + w - 1); else { f[^2] = 0xF0; f[^1] = (byte)(w - 1); }
                frames.Add(f); frameTick.Add(tickNow);
                wait -= w; tickNow += w; body = Array.Empty<byte>();
            } while (wait > 0);
        }

        // ---- references: a run of earlier units that plays the same frames --------------------
        int n = frames.Count;
        int[] id = new int[n];
        Dictionary<string, int> ids = new();
        for (int i = 0; i < n; i++)
        {
            string key = Encoding.Latin1.GetString(frames[i]);
            if (!ids.TryGetValue(key, out id[i])) { id[i] = ids.Count; ids[key] = id[i]; }
        }
        List<Unit> units = new();
        Dictionary<int, List<int>> startsWith = new();       // frame id -> the units that begin with it
        int[] unitAt = new int[n + 1]; Array.Fill(unitAt, -1);
        int deepest = 0, references = 0;
        for (int i = 0; i < n;)
        {
            int limit = loopFrame > i ? loopFrame : n;       // the repeating part starts with a unit of its own
            Unit best = default; int bestSaved = 0;
            if (startsWith.TryGetValue(id[i], out List<int> cands))
                for (int q = cands.Count - 1; q >= 0 && q >= cands.Count - 64; q--)
                {
                    int m = 0, bytes = 0, count = 0, depth = 0;
                    for (int p = cands[q]; p < units.Count && count < 256; p++)
                    {
                        Unit u = units[p];
                        if (u.Depth >= MaxDepth || i + m + u.Frames > limit) break;
                        bool same = true;
                        for (int x = 0; x < u.Frames && same; x++) same = id[u.Start + x] == id[i + m + x];
                        if (!same) break;
                        m += u.Frames; bytes += u.Size; count++; depth = Math.Max(depth, u.Depth);
                    }
                    if (bytes - 5 > bestSaved)
                    {
                        bestSaved = bytes - 5;
                        best = new Unit { Start = i, Frames = m, Depth = depth + 1, Size = 5, Target = cands[q], Count = count };
                    }
                }
            if (bestSaved == 0) best = new Unit { Start = i, Frames = 1, Size = frames[i].Length, Target = -1 };
            else { references++; deepest = Math.Max(deepest, best.Depth); }
            unitAt[i] = units.Count;
            if (!startsWith.TryGetValue(id[i], out List<int> list)) startsWith[id[i]] = list = new List<int>();
            list.Add(units.Count);
            units.Add(best);
            i += best.Frames;
        }

        // ---- layout: 16 KB segments, nothing crosses from one into the next ----------------------
        MemoryStream s = new();
        int[] seg = new int[units.Count], addr = new int[units.Count];
        void Room(int size)
        {
            int used = (int)(s.Length % SegmentSize);
            if (used + size <= SegmentSize - 1) return;
            s.WriteByte(0xF5);
            while (s.Length % SegmentSize != 0) s.WriteByte(0);
        }
        for (int u = 0; u < units.Count; u++)
        {
            Unit unit = units[u];
            Room(unit.Size);
            seg[u] = (int)(s.Length / SegmentSize); addr[u] = (int)(s.Length % SegmentSize);
            if (unit.Target < 0) s.Write(frames[unit.Start]);
            else s.Write(new[] { (byte)0xF1, (byte)seg[unit.Target], (byte)addr[unit.Target], (byte)(addr[unit.Target] >> 8), (byte)(unit.Count - 1) });
        }
        MemoryStream tail = new();
        int loopUnit = loopFrame >= 0 ? unitAt[loopFrame] : -1;
        if (loopUnit >= 0)
        {
            Groups(tail, restore);
            tail.Write(new[] { (byte)0xF2, (byte)seg[loopUnit], (byte)addr[loopUnit], (byte)(addr[loopUnit] >> 8) });
        }
        else tail.WriteByte(0xF3);
        Room((int)tail.Length);
        s.Write(tail.ToArray());
        byte[] stream = s.ToArray();
        if (stream.Length > 255 * SegmentSize) { error = "The song is too long for the stream format."; return null; }

        byte[] tags = parts.Tags ?? Array.Empty<byte>(), samples = parts.Samples ?? Array.Empty<byte>(), adpcm = parts.Adpcm ?? Array.Empty<byte>();
        // The song's passes are written when a player that counts the stream's repeats would count other ones.
        long repeat = loopUnit >= 0 ? totalTicks - frameTick[loopFrame] : 0;
        bool passes = repeat > 0 && parts.PassAt > 0 && parts.PassTicks > 0 && (Math.Abs(parts.PassAt - totalTicks) > PassSlack || Math.Abs(parts.PassTicks - repeat) > PassSlack);
        int first = HeaderSize + (passes ? 8 : 0);
        byte[] file = new byte[first + tags.Length + stream.Length + samples.Length + adpcm.Length];
        void U16(int at, int v) { file[at] = (byte)v; file[at + 1] = (byte)(v >> 8); }
        void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
        Encoding.ASCII.GetBytes(parts.Extended ? "msPs0102" : "msPs0101").CopyTo(file, 0);
        file[0x08] = (byte)((loopUnit >= 0 ? 1 : 0) | (samples.Length > 0 ? 2 : 0) | parts.Flags);
        file[0x09] = (byte)parts.Chips;
        file[0x0A] = (byte)firstReg; file[0x0B] = (byte)firstDiv;
        U32(0x0C, totalTicks);
        U32(0x10, loopUnit >= 0 ? frameTick[loopFrame] : 0xFFFFFFFF);
        file[0x14] = (byte)(loopUnit >= 0 ? seg[loopUnit] : 0);
        file[0x15] = (byte)((stream.Length + SegmentSize - 1) / SegmentSize);
        U16(0x16, loopUnit >= 0 ? addr[loopUnit] : 0);
        if (passes) { file[0x37] = 1; U32(HeaderSize, parts.PassAt); U32(HeaderSize + 4, parts.PassTicks); }
        int at = first;
        U32(0x28, tags.Length > 0 ? at : 0); U32(0x2C, tags.Length); tags.CopyTo(file, at); at += tags.Length;
        U32(0x18, at); U32(0x1C, stream.Length); stream.CopyTo(file, at); at += stream.Length;
        U32(0x20, samples.Length > 0 ? at : 0); U32(0x24, samples.Length); samples.CopyTo(file, at); at += samples.Length;
        if (adpcm.Length > 0) { U32(0x38, at); U32(0x3C, adpcm.Length); adpcm.CopyTo(file, at); }
        U16(0x30, Math.Min(65535, maxWrites)); U16(0x32, Math.Min(65535, ticks[0].Out.Count));
        file[0x34] = (byte)deepest; file[0x35] = (byte)parts.WaveCount; file[0x36] = (byte)parts.Headroom;


        stats = new Stats { Stream = stream.Length, Segments = file[0x15], TotalTicks = totalTicks, Frames = n, Different = ids.Count, References = references,
            Deepest = deepest, MaxWrites = maxWrites, FirstTick = ticks[0].Out.Count, LoopTick = loopUnit >= 0 ? frameTick[loopFrame] : -1 };
        return file;
    }

    struct Unit { public int Start, Frames, Depth, Size, Target, Count; }

    // Writes as groups: (port << 4 | pairs - 1), then that many register, value pairs.
    static void Groups(Stream b, List<int> writes)
    {
        for (int i = 0; i < writes.Count;)
        {
            int port = writes[i] >> 16, k = 1;
            while (k < 16 && i + k < writes.Count && writes[i + k] >> 16 == port) k++;
            b.WriteByte((byte)(port << 4 | (k - 1)));
            for (int x = 0; x < k; x++) { b.WriteByte((byte)(writes[i + x] >> 8)); b.WriteByte((byte)writes[i + x]); }
            i += k;
        }
    }

    // 128 wave headers of 12 bytes (waves 384-511), then the samples: 12 bits each (3 bytes a
    // pair) or 8 bits each. bits: 12, 8, or 0 to choose for each wave (Fits8). A wave whose bytes
    // are already there (the same, or the start of a longer wave's) points at them.
    internal static byte[] SampleBlock(List<Opl4Converter.RamWave> waves, int bits, out int waves8)
    {
        waves8 = 0;
        if (waves.Count == 0) return Array.Empty<byte>();
        MemoryStream b = new();
        b.Write(new byte[Opl4Converter.MaxRamWaves * 12]);
        byte[] headers = new byte[Opl4Converter.MaxRamWaves * 12];
        List<(int At, int Format, byte[] Body)> written = new();
        string stats = Environment.GetEnvironmentVariable("OPL4_WAVE_STATS");
        for (int w = 0; w < waves.Count; w++)
        {
            short[] pcm = waves[w].Pcm; int last = pcm.Length - 1, loop = waves[w].Loop;
            int given = waves[w].Bits;
            bool eight = given == 8 || given == 0 && (bits == 8 || bits == 0 && Fits8(waves[w]));
            if (stats != null)
                File.AppendAllText(stats, $"{pcm.Length} {waves[w].Noise:F2} {Error8(pcm):F2} {(eight ? 8 : given == 16 ? 16 : 12)}\n");
            byte[] body = eight ? Body8(pcm) : given == 16 ? Body16(pcm) : Body12(pcm);
            if (eight) waves8++;
            int format = eight ? 0x00 : given == 16 ? 0x80 : 0x40, at = -1;
            foreach (var x in written)
                if (x.Format == format && x.Body.Length >= body.Length && x.Body.AsSpan(0, body.Length).SequenceEqual(body)) { at = x.At; break; }
            if (at < 0)
            {
                at = 0x200000 + (int)b.Length;
                b.Write(body);
                written.Add((at, format, body));
            }
            new byte[] { (byte)(format | ((at >> 16) & 0x3F)), (byte)(at >> 8), (byte)at, (byte)(loop >> 8), (byte)loop,
                (byte)((last ^ 0xFFFF) >> 8), (byte)(last ^ 0xFFFF), 0x00, 0xF0, 0x00, 0x0F, 0x00 }.CopyTo(headers, w * 12);
            waves[w].Env?.CopyTo(headers, w * 12 + 7);
        }
        byte[] image = b.ToArray();
        headers.CopyTo(image, 0);
        return image;
    }

    // 16 bits: the high byte first.
    static byte[] Body16(short[] pcm)
    {
        byte[] o = new byte[pcm.Length * 2];
        for (int i = 0; i < pcm.Length; i++) { o[i * 2] = (byte)(pcm[i] >> 8); o[i * 2 + 1] = (byte)pcm[i]; }
        return o;
    }

    static byte[] Body8(short[] pcm)
    {
        byte[] o = new byte[pcm.Length];
        for (int i = 0; i < pcm.Length; i++) o[i] = (byte)To8(pcm[i]);
        return o;
    }

    // 12 bits, as the OPL4 reads them (openMSX, ymfm): the first sample's low 4 bits in the middle
    // byte's low nibble, the second's in its high nibble. Rounded to the nearest 12-bit step.
    static byte[] Body12(short[] pcm)
    {
        byte[] o = new byte[pcm.Length / 2 * 3];
        for (int i = 0, j = 0; i + 1 < pcm.Length; i += 2, j += 3)
        {
            int x = To12(pcm[i]) & 0xFFF, y = To12(pcm[i + 1]) & 0xFFF;
            o[j] = (byte)(x >> 4); o[j + 1] = (byte)((y & 15) << 4 | (x & 15)); o[j + 2] = (byte)(y >> 4);
        }
        return o;
    }

    static int To12(int v) => Math.Max(-2048, Math.Min(2047, (v + 8) >> 4));

    // The row of an #opl4bits (from 1) whose value is none of 8, 12 and auto; 0: there is none.
    internal static int BadBits(string text)
    {
        string[] rows = text.Split('\n');
        for (int i = 0; i < rows.Length; i++)
        {
            string t = rows[i].Trim();
            if (t.StartsWith("#opl4bits", StringComparison.OrdinalIgnoreCase)) return t.Substring(9).Split(';')[0].Trim().ToLowerInvariant() is "8" or "12" or "auto" ? 0 : i + 1;
        }
        return 0;
    }

    // #opl4bits 8, 12 or auto (the default): how the RAM waves are stored. (OPL4_WAVE_BITS, when
    // set, overrides it: for comparing.)
    internal static int WaveBits(byte[] tags)
    {
        string forced = Environment.GetEnvironmentVariable("OPL4_WAVE_BITS");
        string text = forced != null ? "#opl4bits " + forced : Encoding.ASCII.GetString(tags);
        foreach (string line in text.Split('\n'))
        {
            string t = line.Trim();
            if (!t.StartsWith("#opl4bits", StringComparison.OrdinalIgnoreCase)) continue;
            string v = t.Substring(9).Split(';')[0].Trim();
            return v == "8" ? 8 : v == "12" ? 12 : 0;
        }
        return 0;
    }

    static int To8(int v) => Math.Max(-128, Math.Min(127, (int)Math.Round(v / 256.0, MidpointRounding.AwayFromZero)));

    // Mean square of what 8 bits lose (in the units of the 16-bit samples).
    static double Error8(short[] pcm)
    {
        double e = 0;
        foreach (short v in pcm) { double d = v - To8(v) * 256; e += d * d; }
        return pcm.Length > 0 ? e / pcm.Length : 0;
    }

    // A wave goes in 8 bits when what they lose is small beside the noise the ADPCM already has
    // (the noise rises by at most Fits8Db), and the wave stays Min8Snr dB above what 8 bits lose
    // (the ADPCM's noise falls with the sound; that of 8 bits does not, so a wave that is mostly
    // a quiet tail would hiss in 8 bits although its average noise allows them). The floor is 33 dB:
    // measured against the decoded ADPCM itself (over the part that sounds, with the gain fitted)
    // a wave comes out up to about 2 dB under this estimate, and 30 dB there is the aim.
    public const double Fits8Db = 1.0, Min8Snr = 33;
    static bool Fits8(Opl4Converter.RamWave w)
    {
        double e = Error8(w.Pcm), p = 0;
        foreach (short v in w.Pcm) p += (double)v * v;
        p /= Math.Max(1, w.Pcm.Length);
        return w.Noise > 0 && 10 * Math.Log10(1 + e / w.Noise) <= Fits8Db && (e == 0 || 10 * Math.Log10(p / e) >= Min8Snr);
    }

    // The song's tags (#title ...) as the usual MUB carries them: Shift-JIS text lines.
    // A packed msPb (0103 and later) carries its title only, and not as Shift-JIS: its tags are
    // the '#' rows of the source's header (what the other MUBs carry), when the source is given.
    internal static byte[] TagBlock(byte[] mub, byte[] source)
    {
        try
        {
            string magic = Encoding.ASCII.GetString(mub, 0, 4);
            if (magic == "msPb" && source?.Length > 0 && string.CompareOrdinal(Encoding.ASCII.GetString(mub, 4, 4), "0103") >= 0)
            {
                byte[] header = MDPlayer.MucoNative.MucoMsxMubWriter.HeaderText(source);
                if (header.Length > 0) return header;
            }
            int at, size;
            if (magic == "MUC8" || magic == "MUB8") { at = BitConverter.ToInt32(mub, 0x0C); size = BitConverter.ToInt32(mub, 0x10); }
            // (muPb, and MucoMSX's msPb for songs with MSX parts: the same directory start)
            else if (magic == "muPb" || magic == "msPb") { at = BitConverter.ToInt32(mub, 0x12); size = BitConverter.ToInt32(mub, 0x16); }
            else return Array.Empty<byte>();
            if (at <= 0 || size <= 0 || at + size > mub.Length) return Array.Empty<byte>();
            return mub.AsSpan(at, size).ToArray();
        }
        catch { return Array.Empty<byte>(); }
    }

    // ---- reading it back ------------------------------------------------------------------------
    // Plays the stream the way a player does and hands every write to `write` (tick, port, register,
    // value). One pass: a song that repeats stops at its jump. Returns the tick the repeat starts at (-1: none).
    public static int Play(byte[] d, Action<int, int, int, int> write, Action<int, int, int> tempo, Action<int> atLoop, out int ticks, out string error)
    {
        error = null; ticks = 0;
        if (!IsStream(d) || Encoding.ASCII.GetString(d, 4, 4) is not ("0100" or "0101" or "0102" or "0200")) { error = "Not an msPs 0100, 0101, 0102 or 0200 file."; return -1; }
        // 0200: a write of 26h (timer B) is the tempo from the tick after it (the timer takes the new
        // value at its next overflow, which is the next tick); one in tick 0 from tick 0, for the
        // player starts the timer after tick 0's writes (5.1)
        bool native = IsNative(d); int nextTimer = -1;
        int stream = BitConverter.ToInt32(d, 0x18), size = BitConverter.ToInt32(d, 0x1C);
        if (stream <= 0 || size <= 0 || (long)stream + size > d.Length) { error = "The file is damaged: its stream is not all there."; return -1; }
        bool loops = (d[0x08] & 1) != 0;
        int loopPos = d[0x14] * SegmentSize + BitConverter.ToUInt16(d, 0x16), loopTick = -1;
        int pos = 0, tick = 0;
        int[] retPos = new int[MaxDepth], left = new int[MaxDepth]; int depth = 0;
        tempo?.Invoke(0, d[0x0A], IsNative(d) && (d[0x08] & 0x10) != 0 ? 0 : d[0x0B]);
        for (long guard = 0; guard < 50_000_000; guard++)
        {
            if (pos < 0 || pos >= size) { error = $"The stream runs out of its data at {pos}."; return -1; }
            if (loops && depth == 0 && pos == loopPos && loopTick < 0) { loopTick = tick; atLoop?.Invoke(tick); }
            int c = d[stream + pos];
            if (pos + (c < 0xE0 ? ((c & 15) + 1) * 2 : c == 0xF1 ? 4 : c == 0xF4 ? 2 : c is 0xF0 or 0xF6 or 0xF7 ? 1 : 0) >= size) { error = $"The stream runs out of its data at {pos}."; return -1; }
            if (c < 0xE0)
            {
                int port = c >> 4, k = (c & 15) + 1;
                for (int i = 0; i < k; i++)
                {
                    write(tick, port, d[stream + pos + 1 + i * 2], d[stream + pos + 2 + i * 2]);
                    if (native && port == Opl4Other.PortOpna0 && d[stream + pos + 1 + i * 2] == 0x26) nextTimer = d[stream + pos + 2 + i * 2];
                }
                pos += 1 + k * 2; continue;
            }
            if (c <= 0xF0)
            {
                int wait = c == 0xF0 ? d[stream + pos + 1] + 1 : c - 0xE0 + 1;
                if (nextTimer >= 0) { tempo?.Invoke(tick == 0 ? 0 : tick + 1, nextTimer, 1); nextTimer = -1; }
                tick += wait; pos += c == 0xF0 ? 2 : 1;
                // A unit is done: the innermost reference counts it, and one that is finished returns
                // (which is a unit done for the reference around it).
                while (depth > 0 && --left[depth - 1] == 0) pos = retPos[--depth];
                continue;
            }
            switch (c)
            {
                case 0xF1:
                    if (depth == MaxDepth) { error = "References are nested too deep."; return -1; }
                    retPos[depth] = pos + 5; left[depth] = d[stream + pos + 4] + 1; depth++;
                    pos = d[stream + pos + 1] * SegmentSize + BitConverter.ToUInt16(d, stream + pos + 2);
                    break;
                case 0xF2: ticks = tick; return loopTick;
                case 0xF3: ticks = tick; return -1;
                case 0xF4: tempo?.Invoke(tick, d[stream + pos + 1], d[stream + pos + 2]); pos += 3; break;
                case 0xF5: pos = (pos / SegmentSize + 1) * SegmentSize; break;
                case 0xF6: pos += 2; break;   // the timer's next value (only for a player that runs on the OPL4's timer)
                case 0xF7 when native: write(tick, Opl4Other.PortOpna0, 0x27, (d[stream + pos + 1] & 0xC0) | 0x2A); pos += 2; break;   // (0200) 27h's mode bits; the timer bits as a player sets them
                default: error = $"Unknown command {c:X2}h at {pos}."; return -1;
            }
        }
        error = "The stream does not end.";
        return -1;
    }

    // Play for a listener that lays the passes out in time once (Opl4Playback, ToVgm). A player keeps
    // the tempo it has at the jump, so when a song that repeats ends at another tempo than it entered
    // its loop with (a slowing down at the end, no tempo at the loop point), its first pass does not
    // take as long as the ones after it: then two passes are handed out, and the repeat is the second
    // one (carried; loop tick and ticks count on). Every pass after that is as the second.
    public static int PlayLoop(byte[] d, Action<int, int, int, int> write, Action<int, int, int> tempo, Action<int> atLoop, out int ticks, out bool carried, out string error)
    {
        (int, int) now = default, entry = default; int from = -1, set = int.MaxValue;     // (set: the loop's own first tempo)
        int loop = Play(d, (_, _, _, _) => { }, (tick, reg, div) => { now = (reg, div); if (from >= 0) set = Math.Min(set, tick); }, tick => { entry = now; from = tick; }, out ticks, out error);
        // (a loop that sets its tempo in its first tick has at most that one tick at the other tempo: left as it is)
        carried = error == null && loop >= 0 && ticks > loop && now != entry && set > loop + 1;
        if (!carried) return Play(d, write, tempo, atLoop, out ticks, out error);
        Play(d, write, tempo, null, out int end, out error);
        bool inside = false; int shift = end - loop;
        Play(d, (tick, port, reg, val) => { if (inside) write(tick + shift, port, reg, val); },
            (tick, reg, div) => { if (inside) tempo?.Invoke(tick + shift, reg, div); },
            tick => { inside = true; atLoop?.Invoke(tick + shift); }, out _, out error);
        ticks = end + shift;
        return end;
    }

    // A stream SCC register as the VGM's (and this engine's) port and address: waveform (SCC+: its
    // own five), frequency, volume, enable, deformation.
    public static void SccPort(int reg, bool plus, out int port, out int addr)
    {
        port = reg < 0xA0 ? plus ? 4 : 0 : reg < 0xAA ? 1 : reg < 0xAF ? 2 : reg == 0xAF ? 3 : 5;
        addr = reg < 0xA0 ? reg : reg < 0xAA ? reg - 0xA0 : reg < 0xAF ? reg - 0xAA : 0;
    }

    public static void Tags(byte[] d, out string title, out string composer)
    {
        title = ""; composer = "";
        int tagAt = BitConverter.ToInt32(d, 0x28), tagSize = BitConverter.ToInt32(d, 0x2C);
        if (tagAt <= 0 || tagSize <= 0 || (long)tagAt + tagSize > d.Length) return;
        foreach (string line in MucEngine.ShiftJis.GetString(d, tagAt, tagSize).Split('\n'))
        {
            string t = line.Trim('\r', ' ', '\0');
            if (t.StartsWith("#title ", StringComparison.OrdinalIgnoreCase)) title = t[7..].Trim();
            if (t.StartsWith("#composer ", StringComparison.OrdinalIgnoreCase)) composer = t[10..].Trim();
        }
    }

    // The stream as a VGM for a YMF278B, an AY-3-8910 and an SCC: what the MUB holds, to listen to.
    public static byte[] ToVgm(byte[] d, out string error)
    {
        MemoryStream body = new();
        if (!IsStream(d)) { error = "Not an msPs file."; return null; }
        if (SamplesCut(d)) { error = CutText; return null; }
        int sampleAt = BitConverter.ToInt32(d, 0x20), sampleSize = BitConverter.ToInt32(d, 0x24);
        if (!IsNative(d) && sampleAt > 0 && sampleSize > 0)
        {
            body.Write(new byte[] { 0x67, 0x66, 0x87 });
            body.Write(BitConverter.GetBytes(sampleSize + 8)); body.Write(BitConverter.GetBytes(0x200000)); body.Write(BitConverter.GetBytes(0));
            body.Write(d, sampleAt, sampleSize);
        }
        if (AdpcmData(d, out int adpcmAt, out int adpcmSize, out int adpcmRam, out _))
        {
            // the YM2608's ADPCM RAM (0102, 0200), as a VGM data block of its DELTA-T memory
            body.Write(new byte[] { 0x67, 0x66, 0x81 });
            body.Write(BitConverter.GetBytes(adpcmSize + 8)); body.Write(BitConverter.GetBytes(0x40000)); body.Write(BitConverter.GetBytes(adpcmRam));
            body.Write(d, adpcmAt, adpcmSize);
        }
        // what a 0200 player writes before tick 0: the six FM channels (the stream has no write of 29h)
        if (IsNative(d) && (d[0x09] & 8) != 0) body.Write(new byte[] { 0x56, 0x29, 0x82 });
        double now = 0, perTick = 0; long written = 0, loopSample = -1, loopOffset = -1; int lastTick = 0;
        void WaitTo(int tick)
        {
            now += (tick - lastTick) * perTick; lastTick = tick;
            long nn = (long)Math.Round(now) - written; written += nn;
            while (nn > 0) { int k = (int)Math.Min(nn, 65535); body.WriteByte(0x61); body.WriteByte((byte)k); body.WriteByte((byte)(k >> 8)); nn -= k; }
        }
        PlayLoop(d, (tick, port, reg, val) =>
        {
            WaitTo(tick);
            if (port <= 2) body.Write(new[] { (byte)0xD0, (byte)port, (byte)reg, (byte)val });
            else if (port == 3) body.Write(new[] { (byte)0xA0, (byte)reg, (byte)val });
            else if (port == Opl4Other.PortOpna0 || port == Opl4Other.PortOpna1) body.Write(new[] { (byte)(0x56 + port - Opl4Other.PortOpna0), (byte)reg, (byte)val });
            else if (port == Opl4Other.PortOpll) body.Write(new[] { (byte)0x51, (byte)reg, (byte)val });
            else if (port == 7)
            {
                // back to the VGM's ports: SCC+ waveform, frequency, volume, enable, deformation
                SccPort(reg, (d[0x08] & 8) != 0, out int vport, out int addr);
                body.Write(new[] { (byte)0xD2, (byte)vport, (byte)addr, (byte)val });
            }
        }, (tick, reg, div) => { WaitTo(tick); perTick = TickSeconds(d, reg, div) * 44100; },
        tick => { WaitTo(tick); loopSample = written; loopOffset = body.Length; }, out int ticks, out _, out error);
        if (error != null) return null;
        WaitTo(ticks);
        body.WriteByte(0x66);

        Tags(d, out string title, out string composer);
        MemoryStream text = new();
        foreach (string f in new[] { title, title, "", "", IsNative(d) ? "MSX" : "MSX (MoonSound)", "", composer, composer, "", "MUCPlayground", "" })
        {
            text.Write(Encoding.Unicode.GetBytes(f)); text.Write(new byte[2]);
        }
        const int headerSize = 0x100;
        byte[] b = body.ToArray();
        byte[] file = new byte[headerSize + b.Length + 12 + text.Length];
        void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
        Encoding.ASCII.GetBytes("Vgm ").CopyTo(file, 0);
        U32(0x04, file.Length - 4); U32(0x08, 0x171);
        U32(0x14, headerSize + b.Length - 0x14); U32(0x18, written);
        if (loopOffset >= 0) { U32(0x1C, headerSize + loopOffset - 0x1C); U32(0x20, written - loopSample); }
        U32(0x34, headerSize - 0x34);
        if (!IsNative(d)) U32(0x60, 33868800);
        if ((d[0x09] & 4) != 0) U32(0x74, VgmWriter.PsgClock);
        if ((d[0x09] & 8) != 0) U32(0x48, MucEngine.OpnaClock);
        if ((d[0x09] & 0x10) != 0) U32(0x10, VgmWriter.OplClock);
        if ((d[0x09] & 0x20) != 0) U32(0x9C, VgmWriter.SccClock | ((d[0x08] & 8) != 0 ? 0x8000_0000u : 0));
        b.CopyTo(file, headerSize);
        int g = headerSize + b.Length;
        Encoding.ASCII.GetBytes("Gd3 ").CopyTo(file, g); U32(g + 4, 0x100); U32(g + 8, text.Length);
        text.ToArray().CopyTo(file, g + 12);
        return file;
    }
}
