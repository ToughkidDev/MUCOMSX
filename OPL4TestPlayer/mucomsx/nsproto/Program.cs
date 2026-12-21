using System.Text;
using MucPlayground;
// nsproto <song.muc> <out.mub> [d5]: a #mucomsx stream MUB (msPs 0200) prototype, built as the
// #opl4 converter builds its frames (Opl4Stream.cs), from the song's own chip writes.
// Not done here: the ADPCM block's bytes (only counted).
string path = args[0]; string variant = args.Length > 2 ? args[2] : "";
string dir = Path.GetDirectoryName(Path.GetFullPath(path));
Stream Open(string name) { string p = Path.Combine(dir, name); return File.Exists(p) ? File.OpenRead(p) : null; }
CompileResult r = MucEngine.Compile(File.ReadAllBytes(path), Open, traceMsx: true);
if (!r.Ok) { Console.WriteLine("ERR compile"); return 1; }
const int MaxSeconds = 1800;
byte[] log = ExportLog(r.Mub, Open, MaxSeconds, out string error, out bool capped);
if (log == null) { Console.WriteLine("ERR " + error); return 1; }
if ((BitConverter.ToUInt32(log, 0x48) & 0x40000000) != 0 || BitConverter.ToUInt32(log, 0x30) != 0 || BitConverter.ToUInt32(log, 0x4C) != 0) { Console.WriteLine("ERR second chip"); return 1; }
bool sccPlus = (BitConverter.ToUInt32(log, 0x9C) & 0x80000000) != 0;
var ticks0 = Opl4Converter.ReadLog(log, out int loopTick, out int endTicks);
foreach (bool d5 in variant == "both" ? new[] { false, true } : new[] { variant == "d5" })
{
string outPath = variant == "both" && d5 ? args[1].Substring(0, args[1].Length - 4) + ".d5.mub" : args[1];
var ticks = ticks0.Select(t => { var c = new Opl4Converter.Tick { At = t.At, Period = t.Period }; c.In.AddRange(t.In); return c; }).ToList();
int totalTicks = ticks0.Count - 1 + endTicks;
// The loop's restore writes go in the song's last tick (the one before the loop back), made real here.
if (loopTick >= 0) while (ticks.Count < totalTicks) ticks.Add(new Opl4Converter.Tick { At = ticks[^1].At, Period = ticks[^1].Period });
bool timed = BitConverter.ToUInt32(log, 0x48) != 0;
const int F7 = 15 << 16;                       // a marker in the write list: F7h mm
int ctl = 0, mode = -1, firstNb = -1; long adpcm = 0; bool inMem = false;
var last = new Dictionary<int, int>(); bool[] used = new bool[16]; int dropped = 0;
// A song that repeats comes back to the loop tick from its last tick, in that tick's state, not in
// the state the first pass reached the loop with (its channels' own loops need not have the same
// length). So the last tick ends with restore writes: each register that the loop section left
// with another value than it had at the loop tick gets that value back (a channel's committed
// frequency as a pair, FM3's mode with F7h). Not the key, trigger and envelope-restart registers
// (keyReg: a write starts or stops a sound) nor the SCC's channel enable (AFh). Every pass of the
// loop section then starts in the same state, and d5 drops a write there when it repeats the value
// it follows, the loop tick's state for the section's first write of a register.
Dictionary<int, int> entryLast = null, entryFnum = null; int entryMode = -1, restored = 0;
// The YM2608's frequency high registers (A4h-A6h, and ACh-AEh for FM3's slots) go to a latch that
// the next low write (A0h-A2h, A8h-AAh) commits with it. The latch is the chip's, not the
// register's: a high write dropped or moved away from its low write lets another channel's high
// reach this channel (and the 0300 converter reorders writes across tracks). So with d5 a low
// write that changes its channel's committed block/F-number goes out as a pair, the latch's value
// written just before it, and every high write is left out; a low write that changes nothing goes
// too. (Committed values with one latch for the chip; latchSplit counts the low writes where one
// latch per port would commit something else.)
int latchAll = -1, latch3 = -1, latchSplit = 0; int[] latchPort = { -1, -1 };
var fnumAll = new Dictionary<int, int>(); var fnumPort = new Dictionary<int, int>();
// -> -1: drop; else the high register to write before (or 0: write it as it is)
int Fnum(int port, int sreg, int val)
{
    int pi = port - 4;
    if (sreg >= 0xA4 && sreg <= 0xA6) { latchAll = latchPort[pi] = val; return -1; }
    if (pi == 0 && sreg >= 0xAC && sreg <= 0xAE) { latch3 = val; return -1; }
    if (sreg >= 0xA0 && sreg <= 0xA2)
    {
        if (latchAll < 0) return 0;
        int ch = pi << 2 | (sreg - 0xA0), a = latchAll << 8 | val, b = latchPort[pi] << 8 | val;
        if (a != b) latchSplit++;
        bool same = fnumAll.TryGetValue(ch, out int x) && x == a;
        fnumAll[ch] = a; fnumPort[ch] = b;
        return same ? -1 : sreg + 4;
    }
    if (pi == 0 && sreg >= 0xA8 && sreg <= 0xAA)
    {
        if (latch3 < 0) return 0;
        int ch = 8 | (sreg - 0xA8), a = latch3 << 8 | val;
        bool same = fnumAll.TryGetValue(ch, out int x) && x == a;
        fnumAll[ch] = a; return same ? -1 : sreg + 4;
    }
    return 0;
}
for (int i = 0; i < ticks.Count; i++)
{
    var o = ticks[i].Out; o.Clear();
    if (i == loopTick) { entryLast = new(last); entryFnum = new(fnumAll); entryMode = mode; }
    foreach (int w in ticks[i].In)
    {
        int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
        if (src == 1 && reg == 0)
        {
            if ((val & 0x60) == 0x60) { inMem = true; ctl = val; continue; }
            if (inMem) { inMem = false; ctl = val; }
        }
        if (src == 1 && inMem) { if (reg == 8) adpcm++; continue; }
        if (src == 0 && reg == 0x27) { int m = val & 0xC0; if (m != mode) { mode = m; o.Add(F7 | 0xF7 << 8 | m); } continue; }
        if (src == 0 && reg == 0x29) continue;
        if (src == 0 && reg == 0x26 && i == 0 && firstNb < 0) firstNb = val;
        int port, sreg = reg;
        if (src <= 1) port = 4 + src; else if (src == 2) port = 6; else if (src == 3) port = 3;
        else
        {
            int vp = src - 4; port = 7;
            sreg = vp switch { 0 or 4 => reg, 1 => 0xA0 + reg, 2 => 0xAA + reg, 3 => 0xAF, _ => 0xC0 };
            if (sreg > 0xC0 || (vp == 1 && reg > 9) || (vp == 2 && reg > 4) || ((vp == 0 || vp == 4) && reg > 0x9F)) continue;
        }
        int key = port << 8 | sreg;
        bool keyReg = (port == 4 && (sreg == 0x28 || sreg == 0x10 || sreg == 0x0D)) || (port == 5 && sreg == 0) || (port == 6 && ((sreg >= 0x20 && sreg <= 0x28) || sreg == 0x0E))
            || (port == 3 && sreg == 13) || (port == 7 && sreg >= 0xA0 && sreg <= 0xA9);
        bool fnumReg = (port == 4 || port == 5) && sreg >= 0xA0 && sreg <= 0xAE && sreg != 0xA3 && sreg != 0xA7 && sreg != 0xAB;
        if (fnumReg)
        {
            int hi = Fnum(port, sreg, val);
            if (d5)
            {
                if (hi < 0) { dropped++; continue; }
                if (hi > 0) { int lv2 = sreg >= 0xA8 ? latch3 : latchAll; o.Add(port << 16 | hi << 8 | lv2); dropped--; }
            }
        }
        else if (d5 && !keyReg && last.TryGetValue(key, out int lv) && lv == val) { dropped++; continue; }
        if (!fnumReg) last[key] = val;
        used[port] = true;
        o.Add(port << 16 | sreg << 8 | val);
    }
    if (loopTick >= 0 && i == totalTicks - 1 && entryLast != null)
    {
        if (entryMode >= 0 && mode != entryMode) { mode = entryMode; o.Add(F7 | 0xF7 << 8 | mode); restored++; }
        foreach (var (key, v) in entryLast.OrderBy(e => e.Key))
        {
            int port = key >> 8, sreg = key & 255;
            bool keyReg = (port == 4 && (sreg == 0x28 || sreg == 0x10 || sreg == 0x0D)) || (port == 5 && sreg == 0) || (port == 6 && ((sreg >= 0x20 && sreg <= 0x28) || sreg == 0x0E))
                || (port == 3 && sreg == 13) || (port == 7 && sreg >= 0xA0 && sreg <= 0xA9);
            if (keyReg && !(port == 7 && sreg <= 0xA9)) continue;      // (the SCC's periods are restored)
            if ((port == 7 && sreg == 0xAF) || (port == 5 && sreg == 8)) continue;   // (and no ADPCM data byte)
            if (last[key] == v) continue;
            last[key] = v; o.Add(port << 16 | sreg << 8 | v); restored++;
        }
        foreach (var (ch, v) in entryFnum.OrderBy(e => e.Key))
        {
            if (fnumAll[ch] == v) continue;
            int port = ch < 8 ? 4 + (ch >> 2) : 4, lo = ch < 8 ? 0xA0 + (ch & 3) : 0xA8 + (ch - 8);
            o.Add(port << 16 | (lo + 4) << 8 | v >> 8); o.Add(port << 16 | lo << 8 | (v & 255));
            if (ch < 8) { latchAll = latchPort[port - 4] = v >> 8; fnumPort[ch] = v; } else latch3 = v >> 8;
            fnumAll[ch] = v; restored += 2;
        }
    }
}
// ---- frames (as Opl4Stream.Build, without F4h/F6h) ----
List<byte[]> frames = new(); List<int> frameTick = new();
int loopFrame = -1, maxWrites = 0;
List<(int tick, byte[] body)> bodies = new();
void Groups(Stream b, List<int> writes)
{
    for (int i = 0; i < writes.Count;)
    {
        if (writes[i] >> 16 == 15) { b.WriteByte(0xF7); b.WriteByte((byte)writes[i]); i++; continue; }
        int port = writes[i] >> 16, k = 1;
        while (k < 16 && i + k < writes.Count && writes[i + k] >> 16 == port) k++;
        b.WriteByte((byte)(port << 4 | (k - 1)));
        for (int x = 0; x < k; x++) { b.WriteByte((byte)(writes[i + x] >> 8)); b.WriteByte((byte)writes[i + x]); }
        i += k;
    }
}
for (int i = 0; i < Math.Max(ticks.Count, totalTicks); i++)
{
    bool real = i < ticks.Count;
    List<int> outs = real ? ticks[i].Out : new List<int>();
    if (outs.Count == 0 && i != 0 && i != loopTick) continue;
    MemoryStream b = new(); Groups(b, outs);
    if (i > 0) maxWrites = Math.Max(maxWrites, outs.Count);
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
const int SegmentSize = 16384, MaxDepth = 4;
int n = frames.Count; int[] id = new int[n]; Dictionary<string, int> ids = new();
for (int i = 0; i < n; i++) { string key = Encoding.Latin1.GetString(frames[i]); if (!ids.TryGetValue(key, out id[i])) { id[i] = ids.Count; ids[key] = id[i]; } }
List<Unit> units = new(); Dictionary<int, List<int>> startsWith = new();
int[] unitAt = new int[n + 1]; Array.Fill(unitAt, -1); int deepest = 0, references = 0;
for (int i = 0; i < n;)
{
    int limit = loopFrame > i ? loopFrame : n; Unit best = default; int bestSaved = 0;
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
            if (bytes - 5 > bestSaved) { bestSaved = bytes - 5; best = new Unit { Start = i, Frames = m, Depth = depth + 1, Size = 5, Target = cands[q], Count = count }; }
        }
    if (bestSaved == 0) best = new Unit { Start = i, Frames = 1, Size = frames[i].Length, Target = -1 };
    else { references++; deepest = Math.Max(deepest, best.Depth); }
    unitAt[i] = units.Count;
    if (!startsWith.TryGetValue(id[i], out List<int> list)) startsWith[id[i]] = list = new List<int>();
    list.Add(units.Count); units.Add(best); i += best.Frames;
}
MemoryStream s = new(); int[] seg = new int[units.Count], addr = new int[units.Count];
void Room(int size) { int usedb = (int)(s.Length % SegmentSize); if (usedb + size <= SegmentSize - 1) return; s.WriteByte(0xF5); while (s.Length % SegmentSize != 0) s.WriteByte(0); }
for (int u = 0; u < units.Count; u++)
{
    Unit unit = units[u]; Room(unit.Size);
    seg[u] = (int)(s.Length / SegmentSize); addr[u] = (int)(s.Length % SegmentSize);
    if (unit.Target < 0) s.Write(frames[unit.Start]);
    else s.Write(new[] { (byte)0xF1, (byte)seg[unit.Target], (byte)addr[unit.Target], (byte)(addr[unit.Target] >> 8), (byte)(unit.Count - 1) });
}
int loopUnit = loopFrame >= 0 ? unitAt[loopFrame] : -1;
MemoryStream tail = new();
if (loopUnit >= 0) tail.Write(new[] { (byte)0xF2, (byte)seg[loopUnit], (byte)addr[loopUnit], (byte)(addr[loopUnit] >> 8) }); else tail.WriteByte(0xF3);
Room((int)tail.Length); s.Write(tail.ToArray());
byte[] stream = s.ToArray();
if (stream.Length > 255 * SegmentSize) { Console.WriteLine("ERR too long"); continue; }
byte[] file = new byte[64 + stream.Length];
void U16(int at, int v) { file[at] = (byte)v; file[at + 1] = (byte)(v >> 8); }
void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
Encoding.ASCII.GetBytes("msPs0200").CopyTo(file, 0);
file[8] = (byte)((loopUnit >= 0 ? 1 : 0) | (used[7] && sccPlus ? 8 : 0) | (!timed ? 0x10 : 0) | (adpcm > 0 ? 0x20 : 0) | (capped ? 0x40 : 0));
file[9] = (byte)((used[3] ? 4 : 0) | (used[4] || used[5] ? 8 : 0) | (used[6] ? 0x10 : 0) | (used[7] ? 0x20 : 0));
file[0x0A] = (byte)(timed ? (firstNb >= 0 ? firstNb : 225) : 198); file[0x0B] = 1;
U32(0x0C, totalTicks); U32(0x10, loopUnit >= 0 ? frameTick[loopFrame] : 0xFFFFFFFF);
file[0x14] = (byte)(loopUnit >= 0 ? seg[loopUnit] : 0); file[0x15] = (byte)((stream.Length + SegmentSize - 1) / SegmentSize);
U16(0x16, loopUnit >= 0 ? addr[loopUnit] : 0);
U32(0x18, 64); U32(0x1C, stream.Length); stream.CopyTo(file, 64);
U16(0x30, Math.Min(65535, maxWrites)); U16(0x32, Math.Min(65535, ticks[0].Out.Count)); file[0x34] = (byte)deepest; file[0x37] = 1;
U32(0x3C, adpcm);           // (the block itself is not written by the prototype)
File.WriteAllBytes(outPath, file);
Console.WriteLine($"OK stream={stream.Length} segs={file[0x15]} ticks={totalTicks} frames={n} different={ids.Count} refs={references} depth={deepest} maxw={maxWrites} first={ticks[0].Out.Count} adpcm={adpcm} dropped={dropped} loop={loopTick} capped={(capped ? 1 : 0)} latchsplit={latchSplit} restored={restored}");
}
return 0;

// MucPlayer.ExportVgm, with two changes. A song whose MSX parts (MucoMSX's packed score) end
// without repeating while its YM2608 parts still loop counts the YM2608 loops alone (the engine's
// count is the smaller of the two and stays at 0: such a song ran to the time limit, as if it never
// ended). The loop point is the YM2608 parts' first loop back after the MSX parts end, and the log
// ends at the next one (one pass). capped: the song reached maxSeconds without ending or looping.
static byte[] ExportLog(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error, out bool capped)
{
    const System.Reflection.BindingFlags BF = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance;
    Type tp = typeof(MucPlayer), tv = tp.Assembly.GetType("MucPlayground.VgmWriter");
    MucPlayer p = new();
    object vgm = Activator.CreateInstance(tv, true);
    tp.GetField("vgm", BF).SetValue(p, vgm);
    capped = false;
    if (!p.Start(mub, openFile)) { error = p.Error; return null; }
    var fFrame = tp.GetField("frame", BF); var mOne = tp.GetMethod("OneFrame", BF);
    long Frame() => (long)fFrame.GetValue(p);
    long limit = (long)maxSeconds * MucEngine.SampleRate;
    bool looped = false; long seqAtEnd = -1;
    while (!p.Stopped && Frame() < limit)
    {
        mOne.Invoke(p, null);
        int loop = p.LoopCount;
        object nat = tp.GetField("native", BF).GetValue(p);
        object packed = nat?.GetType().GetField("packed", BF)?.GetValue(nat);
        if (packed != null && loop == 0)
        {
            var pt = packed.GetType();
            bool ended = (bool)pt.GetProperty("Ended", BF).GetValue(packed) && (long)pt.GetProperty("LoopCounter", BF).GetValue(packed) == 0;
            object prof = nat.GetType().GetProperty("Profile").GetValue(nat);
            object seq = nat.GetType().GetProperty("Sequencer", BF).GetValue(nat);
            if (ended && (bool)prof.GetType().GetProperty("HasOpnaSequence", BF).GetValue(prof) && (int)seq.GetType().GetMethod("GetStatus").Invoke(seq, null) > 0)
            {
                long sl = (int)seq.GetType().GetMethod("GetNowLoopCounter").Invoke(seq, null);
                if (seqAtEnd < 0) seqAtEnd = sl;
                loop = (int)(sl - seqAtEnd);
            }
        }
        if (loop >= 1 && !looped) { tv.GetMethod("MarkLoop").Invoke(vgm, new object[] { Frame() }); looped = true; }
        if (loop >= 2) break;
    }
    capped = !p.Stopped && !looped && Frame() >= limit;
    error = p.Error;
    return (byte[])tv.GetMethod("Finish").Invoke(vgm, new object[] { Frame(), p.Title, p.Composer });
}
struct Unit { public int Start, Frames, Depth, Size, Target, Count; }
