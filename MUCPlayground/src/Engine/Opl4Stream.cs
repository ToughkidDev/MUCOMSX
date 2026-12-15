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
        foreach (string line in (text ?? "").Split('\n'))
        {
            string t = line.TrimStart();
            if (t.Length >= 5 && t.StartsWith("#opl4", StringComparison.OrdinalIgnoreCase) && (t.Length == 5 || !char.IsLetterOrDigit(t[5]))) return true;
        }
        return false;
    }

    public static bool IsStream(byte[] d) => d != null && d.Length >= HeaderSize && d[0] == 'm' && d[1] == 's' && d[2] == 'P' && d[3] == 's';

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
    }

    // mub: the song compiled as usual. Null and an error when it cannot be played.
    public static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out string info, byte[] source = null)
        => Build(mub, openFile, maxSeconds, out error, out info, out _, source);

    // source: the song's MUC text (Shift-JIS), for the tags of a MUB that does not carry them all.
    public static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out string info, out Timeline timeline, byte[] source = null)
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
        log = MucPlayer.ExportVgm(mub, openFile, maxSeconds, out error);
        if (log == null) return null;
        bool sccPlus = (BitConverter.ToUInt32(log, 0x9C) & 0x80000000) != 0;
        List<Opl4Converter.Tick> ticks = Opl4Converter.ReadLog(log, out int loopTick, out int endTicks, out long loopAt, out long end);
        if (ticks.Count == 0) { error = "#opl4: the song writes nothing."; return null; }
        timeline = new Timeline { TickAt = ticks.Select(t => t.At).ToArray(), LoopAt = loopAt, End = end };
        Opl4Converter cv = new() { Opna = BitConverter.ToUInt32(log, 0x48) != 0 };
        List<int> restore = cv.Run(ticks, loopTick);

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
        // with the value it began with, whatever the tick writes. So a player that only writes
        // F4h's T would come an interval late after each change. The stream therefore also writes
        // FM register 02h itself (a write group after the tick's F4h), with the values that make
        // the ticks come when F4h means them to: the timer is followed here interval by interval.
        // With D = 1 the next interval is already running, so the tick writes the one after it;
        // with D > 1 the tick's later intervals make up for the first (over two ticks). A change at
        // tick 1 cannot be written ahead (the player sets the timer up after tick 0): the timer
        // starts with tick 1's value instead, so tick 1 comes that much later and the intervals
        // after it are right.
        if (ticks.Count > 1 && tempoAt[1]) { firstReg = regAt[1]; firstDiv = divAt[1]; }
        int[] hwReg = Schedule(ticks.Count, totalTicks, loopTick, firstReg, firstDiv, regAt, divAt, tempoAt);
        Dictionary<int, int> early = new();
        for (int k = 1; k < totalTicks; k++)
        {
            int before = k < ticks.Count && tempoAt[k] ? regAt[k] : hwReg[k - 1];
            if (hwReg[k] != before) early[k] = hwReg[k];
        }
        List<(int tick, byte[] body)> bodies = new();
        for (int i = 0; i < Math.Max(ticks.Count, totalTicks); i++)
        {
            bool real = i < ticks.Count, pre = early.TryGetValue(i, out int preReg);
            List<int> outs = real ? ticks[i].Out : new List<int>();
            if (outs.Count == 0 && !(real && tempoAt[i]) && i != 0 && i != loopTick && !pre) continue;
            MemoryStream b = new();
            Groups(b, outs);
            if (real && tempoAt[i]) { b.WriteByte(0xF4); b.WriteByte((byte)regAt[i]); b.WriteByte((byte)divAt[i]); }
            if (pre) { b.WriteByte(0x00); b.WriteByte(0x02); b.WriteByte((byte)preReg); }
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
        if (stream.Length > 255 * SegmentSize) { error = "#opl4: the song is too long for the stream format."; return null; }

        // ---- sample block: what goes into the OPL4's RAM from 200000h ---------------------------------
        byte[] tags = TagBlock(mub, source);
        byte[] samples = SampleBlock(cv.Waves, WaveBits(tags), out int waves8);

        byte[] file = new byte[HeaderSize + tags.Length + stream.Length + samples.Length];
        void U16(int at, int v) { file[at] = (byte)v; file[at + 1] = (byte)(v >> 8); }
        void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
        Encoding.ASCII.GetBytes("msPs0100").CopyTo(file, 0);
        file[0x08] = (byte)((loopUnit >= 0 ? 1 : 0) | (samples.Length > 0 ? 2 : 0) | (cv.UsesRhythm ? 4 : 0) | (cv.UsesScc && sccPlus ? 8 : 0)
            | (ticks[0].Period == Opl4Converter.VsyncPeriod ? 0x10 : 0));
        file[0x09] = (byte)((cv.UsesFm || cv.UsesOpll ? 1 : 0) | (cv.UsesAdpcm || cv.UsesRhythm ? 2 : 0) | (cv.UsesPsg ? 4 : 0) | (cv.UsesScc ? 0x20 : 0));
        file[0x0A] = (byte)firstReg; file[0x0B] = (byte)firstDiv;
        U32(0x0C, totalTicks);
        U32(0x10, loopUnit >= 0 ? frameTick[loopFrame] : 0xFFFFFFFF);
        file[0x14] = (byte)(loopUnit >= 0 ? seg[loopUnit] : 0);
        file[0x15] = (byte)((stream.Length + SegmentSize - 1) / SegmentSize);
        U16(0x16, loopUnit >= 0 ? addr[loopUnit] : 0);
        int at = HeaderSize;
        U32(0x28, tags.Length > 0 ? at : 0); U32(0x2C, tags.Length); tags.CopyTo(file, at); at += tags.Length;
        U32(0x18, at); U32(0x1C, stream.Length); stream.CopyTo(file, at); at += stream.Length;
        U32(0x20, samples.Length > 0 ? at : 0); U32(0x24, samples.Length); samples.CopyTo(file, at);
        U16(0x30, Math.Min(65535, maxWrites)); U16(0x32, Math.Min(65535, ticks[0].Out.Count));
        file[0x34] = (byte)deepest; file[0x35] = (byte)cv.Waves.Count; file[0x36] = (byte)cv.Headroom;

        info = $"msPs: {file.Length} bytes (stream {stream.Length} in {file[0x15]} segment(s), samples {samples.Length}, tags {tags.Length}); "
            + $"{totalTicks} ticks, {n} frames ({ids.Count} different), {references} references (depth {deepest}), "
            + $"most writes in a tick {maxWrites}, first tick {ticks[0].Out.Count}; FM notes {cv.Notes}, RAM waves {cv.Waves.Count}, FM mix -{cv.Headroom * 3} dB"
            + (loopUnit >= 0 ? $"; repeats from tick {frameTick[loopFrame]} ({restore.Count} writes to get back)" : "; ends")
            + (cv.UsesOpll ? "; MSX-MUSIC on the OPL4's FM" + (cv.OpllChannels != "" ? $" (FM {cv.OpllChannels})" : "") : "") + (cv.UsesScc ? sccPlus ? "; SCC+" : "; SCC" : "") + (cv.Balance != "" ? "; with the YM2608: " + cv.Balance : "")
            + (cv.DroppedPsgNotes > 0 ? $"; the MSX PSG parts are left out (the PSG plays the YM2608's SSG parts; {cv.DroppedPsgNotes} notes)" : "")
            + (cv.LostHelpers > 0 ? $"; {cv.LostHelpers} FM channel(s) play algorithm 2, 3 or 5 voices without their third OPL channel" : "")
            + (cv.DroppedOpll > 0 ? $"; {cv.DroppedOpll} MSX-MUSIC channel(s) left out (no OPL channel free)" : "")
            + (cv.DroppedSamples > 0 ? $"; {cv.DroppedSamples} sample(s) beyond the 128 RAM waves left out" : "")
            + (cv.LongSamples > 0 ? $"; {cv.LongSamples} sample(s) longer than {Opl4Converter.MaxWaveSamples} samples made into fewer samples that play faster" : "")
            + (waves8 > 0 ? $"; {waves8} of the {cv.Waves.Count} RAM waves in 8 bits" : "")
            + (samples.Length > 640 * 1024 ? $"; the samples take {(samples.Length + 1023) / 1024} KB of the OPL4's RAM, more than a 640 KB MoonSound has" : "");
        return file;
    }

    struct Unit { public int Start, Frames, Depth, Size, Target, Count; }

    // Writes as groups: (port << 4 | pairs - 1), then that many register, value pairs.
    // The timer 1 value (FM 02h) to leave after each tick, so that the OPL4's ticks come when the
    // stream's F4h values mean them to (see Build). Periods are in timer steps (256 - value).
    static int[] Schedule(int n, int total, int loopTick, int firstReg, int firstDiv, int[] regAt, int[] divAt, bool[] tempoAt)
    {
        static int P(int reg) => 256 - reg;
        int RegAt(int k) => k < n ? regAt[k] : regAt[n - 1];
        int DivAt(int k) => k < n ? divAt[k] : divAt[n - 1];
        bool loops = loopTick > 0 && loopTick < n;
        // The tick after the last is the loop tick again: its own F4h, or what the song ends with
        // (the song goes on in the tempo it ended in until the loop sets another, as its driver
        // does; the last tick leaves the value for that).
        int RegNext(int k) => k < total ? RegAt(k) : loops && tempoAt[loopTick] ? regAt[loopTick] : RegAt(total - 1);
        int DivNext(int k) => k < total ? DivAt(k) : loops && tempoAt[loopTick] ? divAt[loopTick] : DivAt(total - 1);
        long[] ideal = new long[total + 2];
        ideal[1] = (long)P(firstReg) * firstDiv;
        for (int k = 1; k <= total; k++) ideal[k + 1] = ideal[k] + (long)P(RegNext(k)) * DivNext(k);
        int[] w = new int[Math.Max(1, total)];
        w[0] = P(firstReg);                       // the player writes the header's T after tick 0
        long t = ideal[Math.Min(1, total)]; int run = w[0];   // when tick k comes, and the interval it begins
        // A song that repeats plays its loop the same on every pass when it comes to the loop tick
        // with the tempo's own value both times (not one in the middle of making up for an
        // error): the tick before the loop tick and the last tick leave that value, and the
        // tick before each of them makes up for it, so that the next tick still comes on time.
        // That value is the loop tick's tempo when it sets one, else the tempo each pass comes
        // there in (which may differ: the driver keeps the tempo a song ends in).
        Dictionary<int, int> pinAt = new();
        if (loops)
        {
            if (loopTick - 1 >= 1) pinAt[loopTick - 1] = tempoAt[loopTick] ? P(regAt[loopTick]) : P(RegAt(loopTick - 1));
            if (total - 1 >= 1 && total - 1 != loopTick - 1) pinAt[total - 1] = tempoAt[loopTick] ? P(regAt[loopTick]) : P(RegAt(total - 1));
        }
        for (int k = 1; k < total; k++)
        {
            int d = DivNext(k), want;
            if (pinAt.TryGetValue(k, out int v)) want = v;
            else if (pinAt.TryGetValue(k + 1, out v) && DivNext(k + 1) >= 2)
                want = (int)Math.Round((double)(ideal[k + 2] - t - run - (long)(DivNext(k + 1) - 1) * v) / d);
            else if (d >= 2 && DivNext(k + 1) == 1)
            {
                // The value also begins the next tick's single interval, which then cannot be
                // changed: the error is shared between this tick and the next.
                double c = t + run - ideal[k + 1], p = ideal[k + 2] - ideal[k + 1];
                want = (int)Math.Round((p - 2 * c) / (2 * d - 1));
            }
            else if (d >= 2)
            {
                // Half way: the tick's error and the first interval's are made up over this tick
                // and the next, so that the value comes back to the tempo's own within two ticks
                // (making it all up at once would leave the values swinging about it).
                double pk = P(RegNext(k)), e = t - ideal[k], r = run - pk;
                want = (int)Math.Round(pk - (e + r) / d);
            }
            else want = DivNext(k + 1) == 1 ? (int)(ideal[k + 2] - (t + run)) : P(RegNext(k + 1));
            want = Math.Max(1, Math.Min(256, want));
            w[k] = want;
            t += run + (long)(d - 1) * want; run = want;
        }
        int[] reg = new int[w.Length];
        for (int k = 0; k < w.Length; k++) reg[k] = (256 - w[k]) & 255;
        return reg;
    }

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
    static byte[] SampleBlock(List<Opl4Converter.RamWave> waves, int bits, out int waves8)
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
            bool eight = bits == 8 || bits == 0 && Fits8(waves[w]);
            if (stats != null)
                File.AppendAllText(stats, $"{pcm.Length} {waves[w].Noise:F2} {Error8(pcm):F2} {(eight ? 8 : 12)}\n");
            byte[] body = eight ? Body8(pcm) : Body12(pcm);
            if (eight) waves8++;
            int format = eight ? 0x00 : 0x40, at = -1;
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
        }
        byte[] image = b.ToArray();
        headers.CopyTo(image, 0);
        return image;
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

    // #opl4bits 8, 12 or auto (the default): how the RAM waves are stored. (OPL4_WAVE_BITS, when
    // set, overrides it: for comparing.)
    static int WaveBits(byte[] tags)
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
    // a quiet tail would hiss in 8 bits although its average noise allows them).
    public const double Fits8Db = 1.0, Min8Snr = 30;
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
    static byte[] TagBlock(byte[] mub, byte[] source)
    {
        try
        {
            string magic = Encoding.ASCII.GetString(mub, 0, 4);
            if (magic == "msPb" && source != null && string.CompareOrdinal(Encoding.ASCII.GetString(mub, 4, 4), "0103") >= 0)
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
        if (!IsStream(d) || Encoding.ASCII.GetString(d, 4, 4) != "0100") { error = "Not an msPs 0100 file."; return -1; }
        int stream = BitConverter.ToInt32(d, 0x18), size = BitConverter.ToInt32(d, 0x1C);
        bool loops = (d[0x08] & 1) != 0;
        int loopPos = d[0x14] * SegmentSize + BitConverter.ToUInt16(d, 0x16), loopTick = -1;
        int pos = 0, tick = 0;
        int[] retPos = new int[MaxDepth], left = new int[MaxDepth]; int depth = 0;
        tempo?.Invoke(0, d[0x0A], d[0x0B]);
        for (long guard = 0; guard < 50_000_000; guard++)
        {
            if (pos < 0 || pos >= size) { error = $"The stream runs out of its data at {pos}."; return -1; }
            if (loops && depth == 0 && pos == loopPos && loopTick < 0) { loopTick = tick; atLoop?.Invoke(tick); }
            int c = d[stream + pos];
            if (c < 0xE0)
            {
                int port = c >> 4, k = (c & 15) + 1;
                for (int i = 0; i < k; i++) write(tick, port, d[stream + pos + 1 + i * 2], d[stream + pos + 2 + i * 2]);
                pos += 1 + k * 2; continue;
            }
            if (c <= 0xF0)
            {
                if (c == 0xF0) { tick += d[stream + pos + 1] + 1; pos += 2; } else { tick += c - 0xE0 + 1; pos++; }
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
                default: error = $"Unknown command {c:X2}h at {pos}."; return -1;
            }
        }
        error = "The stream does not end.";
        return -1;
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
        if (tagAt <= 0 || tagSize <= 0 || tagAt + tagSize > d.Length) return;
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
        int sampleAt = BitConverter.ToInt32(d, 0x20), sampleSize = BitConverter.ToInt32(d, 0x24);
        if (IsStream(d) && sampleAt > 0 && sampleSize > 0)
        {
            body.Write(new byte[] { 0x67, 0x66, 0x87 });
            body.Write(BitConverter.GetBytes(sampleSize + 8)); body.Write(BitConverter.GetBytes(0x200000)); body.Write(BitConverter.GetBytes(0));
            body.Write(d, sampleAt, sampleSize);
        }
        double now = 0, perTick = 0; long written = 0, loopSample = -1, loopOffset = -1; int lastTick = 0;
        void WaitTo(int tick)
        {
            now += (tick - lastTick) * perTick; lastTick = tick;
            long nn = (long)Math.Round(now) - written; written += nn;
            while (nn > 0) { int k = (int)Math.Min(nn, 65535); body.WriteByte(0x61); body.WriteByte((byte)k); body.WriteByte((byte)(k >> 8)); nn -= k; }
        }
        Play(d, (tick, port, reg, val) =>
        {
            WaitTo(tick);
            if (port <= 2) body.Write(new[] { (byte)0xD0, (byte)port, (byte)reg, (byte)val });
            else if (port == 3) body.Write(new[] { (byte)0xA0, (byte)reg, (byte)val });
            else if (port == 7)
            {
                // back to the VGM's ports: SCC+ waveform, frequency, volume, enable, deformation
                SccPort(reg, (d[0x08] & 8) != 0, out int vport, out int addr);
                body.Write(new[] { (byte)0xD2, (byte)vport, (byte)addr, (byte)val });
            }
        }, (tick, reg, div) => { WaitTo(tick); perTick = (256 - reg) * div * TimerUnit * 44100; },
        tick => { WaitTo(tick); loopSample = written; loopOffset = body.Length; }, out int ticks, out error);
        if (error != null) return null;
        WaitTo(ticks);
        body.WriteByte(0x66);

        Tags(d, out string title, out string composer);
        MemoryStream text = new();
        foreach (string f in new[] { title, title, "", "", "MSX (MoonSound)", "", composer, composer, "", "MUCPlayground", "" })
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
        U32(0x60, 33868800);
        if ((d[0x09] & 4) != 0) U32(0x74, VgmWriter.PsgClock);
        if ((d[0x09] & 0x20) != 0) U32(0x9C, VgmWriter.SccClock | ((d[0x08] & 8) != 0 ? 0x8000_0000u : 0));
        b.CopyTo(file, headerSize);
        int g = headerSize + b.Length;
        Encoding.ASCII.GetBytes("Gd3 ").CopyTo(file, g); U32(g + 4, 0x100); U32(g + 8, text.Length);
        text.ToArray().CopyTo(file, g + 12);
        return file;
    }
}
