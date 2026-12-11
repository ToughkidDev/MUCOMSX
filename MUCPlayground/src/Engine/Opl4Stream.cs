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
    const double TimerUnit = 2736.0 / 33868800;             // the OPL4's FM timer 1 counts in steps of 80.78 us
    const double TimerBUnit = 2304.0 / 7987200;             // the YM2608's Timer B: 288.46 us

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

    // The OPL4 timer-1 register value and the number of its interrupts that make one tick of this Timer-B value.
    static void TimerFor(int timerB, out int reg, out int div)
    {
        double target = (256 - timerB) * TimerBUnit / TimerUnit;
        div = Math.Max(1, Math.Min(16, (int)Math.Ceiling(target / 256)));
        int count = Math.Max(1, Math.Min(256, (int)Math.Round(target / div)));
        reg = (256 - count) & 255;
    }

    // mub: the song compiled as usual. Null and an error when it cannot be played.
    public static byte[] Build(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out string info)
    {
        info = "";
        // The chips the song plays on show in a short run already.
        byte[] log = MucPlayer.ExportVgm(mub, openFile, 1, out error);
        if (log == null) return null;
        if (BitConverter.ToUInt32(log, 0x48) == 0 || (BitConverter.ToUInt32(log, 0x48) & 0x40000000) != 0
            || BitConverter.ToUInt32(log, 0x10) != 0 || BitConverter.ToUInt32(log, 0x30) != 0 || BitConverter.ToUInt32(log, 0x4C) != 0
            || BitConverter.ToUInt32(log, 0x74) != 0 || BitConverter.ToUInt32(log, 0x9C) != 0)
        {
            error = "#opl4: only songs for one YM2608 (channels A-K) can be converted so far.";
            return null;
        }
        log = MucPlayer.ExportVgm(mub, openFile, maxSeconds, out error);
        if (log == null) return null;
        List<Opl4Converter.Tick> ticks = Opl4Converter.ReadLog(log, out int loopTick, out int endTicks);
        if (ticks.Count == 0) { error = "#opl4: the song writes nothing."; return null; }
        Opl4Converter cv = new();
        List<int> restore = cv.Run(ticks, loopTick);

        // ---- frames: what one tick writes, then how many ticks until the next ----------------
        List<byte[]> frames = new(); List<int> frameTick = new();
        int loopFrame = -1, timerB = ticks[0].TimerB >= 0 ? ticks[0].TimerB : 200, maxWrites = 0;
        TimerFor(timerB, out int firstReg, out int firstDiv);
        List<(int tick, byte[] body)> bodies = new();
        for (int i = 0; i < ticks.Count; i++)
        {
            Opl4Converter.Tick t = ticks[i];
            bool tempo = i > 0 && t.TimerB >= 0 && t.TimerB != timerB;
            if (t.TimerB >= 0) timerB = t.TimerB;
            if (t.Out.Count == 0 && !tempo && i != 0 && i != loopTick) continue;
            MemoryStream b = new();
            Groups(b, t.Out);
            if (tempo) { TimerFor(timerB, out int reg, out int div); b.WriteByte(0xF4); b.WriteByte((byte)reg); b.WriteByte((byte)div); }
            if (i > 0) maxWrites = Math.Max(maxWrites, t.Out.Count);
            bodies.Add((i, b.ToArray()));
        }
        int totalTicks = ticks.Count - 1 + endTicks;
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
        byte[] samples = SampleBlock(cv.Waves);
        byte[] tags = TagBlock(mub);

        byte[] file = new byte[HeaderSize + tags.Length + stream.Length + samples.Length];
        void U16(int at, int v) { file[at] = (byte)v; file[at + 1] = (byte)(v >> 8); }
        void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
        Encoding.ASCII.GetBytes("msPs0100").CopyTo(file, 0);
        file[0x08] = (byte)((loopUnit >= 0 ? 1 : 0) | (samples.Length > 0 ? 2 : 0) | (cv.UsesRhythm ? 4 : 0));
        file[0x09] = (byte)((cv.UsesFm ? 1 : 0) | (cv.UsesAdpcm || cv.UsesRhythm ? 2 : 0) | (cv.UsesPsg ? 4 : 0));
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
            + (cv.DroppedSamples > 0 ? $"; {cv.DroppedSamples} sample(s) beyond the 128 RAM waves left out" : "")
            + (cv.LongSamples > 0 ? $"; {cv.LongSamples} sample(s) cut at 65536 samples" : "");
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

    // 128 wave headers of 12 bytes (waves 384-511), then the samples, 12 bits each (3 bytes a pair).
    static byte[] SampleBlock(List<Opl4Converter.RamWave> waves)
    {
        if (waves.Count == 0) return Array.Empty<byte>();
        MemoryStream b = new();
        b.Write(new byte[Opl4Converter.MaxRamWaves * 12]);
        byte[] headers = new byte[Opl4Converter.MaxRamWaves * 12];
        for (int w = 0; w < waves.Count; w++)
        {
            short[] pcm = waves[w].Pcm; int at = 0x200000 + (int)b.Length, last = pcm.Length - 1, loop = waves[w].Loop;
            new byte[] { (byte)(0x40 | ((at >> 16) & 0x3F)), (byte)(at >> 8), (byte)at, (byte)(loop >> 8), (byte)loop,
                (byte)((last ^ 0xFFFF) >> 8), (byte)(last ^ 0xFFFF), 0x00, 0xF0, 0x00, 0x0F, 0x00 }.CopyTo(headers, w * 12);
            for (int i = 0; i + 1 < pcm.Length; i += 2)
            {
                int x = (pcm[i] >> 4) & 0xFFF, y = (pcm[i + 1] >> 4) & 0xFFF;
                b.WriteByte((byte)(x >> 4)); b.WriteByte((byte)((x & 15) << 4 | (y & 15))); b.WriteByte((byte)(y >> 4));
            }
        }
        byte[] image = b.ToArray();
        headers.CopyTo(image, 0);
        return image;
    }

    // The song's tags (#title ...) as the usual MUB carries them: Shift-JIS text lines.
    static byte[] TagBlock(byte[] mub)
    {
        try
        {
            string magic = Encoding.ASCII.GetString(mub, 0, 4);
            int at, size;
            if (magic == "MUC8" || magic == "MUB8") { at = BitConverter.ToInt32(mub, 0x0C); size = BitConverter.ToInt32(mub, 0x10); }
            else if (magic == "muPb") { at = BitConverter.ToInt32(mub, 0x12); size = BitConverter.ToInt32(mub, 0x16); }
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

    // The stream as a VGM for a YMF278B and an AY-3-8910: what the MUB holds, to listen to.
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
        }, (tick, reg, div) => { WaitTo(tick); perTick = (256 - reg) * div * TimerUnit * 44100; },
        tick => { WaitTo(tick); loopSample = written; loopOffset = body.Length; }, out int ticks, out error);
        if (error != null) return null;
        WaitTo(ticks);
        body.WriteByte(0x66);

        string title = "", composer = "";
        int tagAt = BitConverter.ToInt32(d, 0x28), tagSize = BitConverter.ToInt32(d, 0x2C);
        if (tagAt > 0 && tagSize > 0)
            foreach (string line in MucEngine.ShiftJis.GetString(d, tagAt, tagSize).Split('\n'))
            {
                string t = line.Trim('\r', ' ', '\0');
                if (t.StartsWith("#title ", StringComparison.OrdinalIgnoreCase)) title = t[7..].Trim();
                if (t.StartsWith("#composer ", StringComparison.OrdinalIgnoreCase)) composer = t[10..].Trim();
            }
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
        b.CopyTo(file, headerSize);
        int g = headerSize + b.Length;
        Encoding.ASCII.GetBytes("Gd3 ").CopyTo(file, g); U32(g + 4, 0x100); U32(g + 8, text.Length);
        text.ToArray().CopyTo(file, g + 12);
        return file;
    }
}
