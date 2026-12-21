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
const int MaxSeconds = 3600, CutSeconds = 1800;   // (run to 3,600 s, a song still cut keeps 1,800 s)
byte[] log = ExportLog(r.Mub, Open, MaxSeconds, out string error, out bool capped);
if (log == null) { Console.WriteLine("ERR " + error); return 1; }
if ((BitConverter.ToUInt32(log, 0x48) & 0x40000000) != 0 || BitConverter.ToUInt32(log, 0x30) != 0 || BitConverter.ToUInt32(log, 0x4C) != 0) { Console.WriteLine("ERR second chip"); return 1; }
bool sccPlus = (BitConverter.ToUInt32(log, 0x9C) & 0x80000000) != 0;
var ticks0 = Opl4Converter.ReadLog(log, out int loopTick, out int endTicks);
// The log ends with the tick where the song came back to its loop the second time (the loop's head:
// its first notes again). The loop point is where the engine's count went up the first time: just
// after that tick (most songs), or on it. So the loop section ends with the head of the next pass,
// and a player that stops there plays a note too many. With the head before the loop point (the
// last tick nearer to it), the loop point moves back one tick onto it and the last tick goes (the
// same length, one pass of the engine as it played). With the head on the loop point (the loop
// section held it twice, one tick too long), the last tick goes.
int loopFix = 0;
// A song cut at the time limit: the MSX part's player counts a loop only when its whole state
// repeats, and remembers 65,536 ticks of states (SOUNDTEST1: a 130,560-tick introduction). If the
// log's writes end in a stretch that repeats with one period for at least two periods, that period
// is the loop (from the stretch's start) and the song is no longer cut.
int foundPeriod = 0;
if (capped && loopTick < 0 && ticks0.Count > 2)
{
    int n = ticks0.Count, e = n - 1; long[] hs = new long[n];
    for (int i = 0; i < n; i++) { long x = 17; foreach (int w in ticks0[i].In) x = x * 1000003 + w; hs[i] = x * 31 + ticks0[i].In.Count; }
    bool Same(int a, int b) => hs[a] == hs[b] && ticks0[a].In.SequenceEqual(ticks0[b].In);
    for (int pp = 1; pp <= Math.Min(65536, n / 3); pp++)
    {
        if (!Same(e, e - pp)) continue;
        int k = e; while (k - pp >= 0 && Same(k, k - pp)) k--;
        int s0 = Math.Max(1, k + 1 - pp);    // ticks after k each equal the one pp before: [k+1-pp, e] has period pp
        if (e - s0 + 1 < 2 * pp) continue;
        ticks0.RemoveRange(s0 + pp, n - (s0 + pp)); loopTick = s0; endTicks = 1; foundPeriod = pp; capped = false;
        break;
    }
    // none: the song stays cut, at 1,800 s (the log ran to MaxSeconds to look for the period)
    if (foundPeriod == 0) { int cut = ticks0.FindIndex(t => t.At >= CutSeconds * (long)MucEngine.SampleRate); if (cut > 1) { ticks0.RemoveRange(cut, ticks0.Count - cut); endTicks = 1; } }
}
if (foundPeriod == 0 && loopTick > 0 && endTicks == 1 && ticks0.Count - 1 > loopTick && ticks0[^1].In.Count > 0)
{
    int Common(List<int> a, List<int> b)     // writes in both (as multisets)
    {
        var c = new Dictionary<int, int>(); foreach (int x in a) c[x] = c.GetValueOrDefault(x) + 1;
        int n = 0; foreach (int x in b) if (c.GetValueOrDefault(x) > 0) { c[x]--; n++; }
        return n;
    }
    List<int> end = ticks0[^1].In, before = ticks0[loopTick - 1].In, on = ticks0[loopTick].In;
    // the last tick must be the head (its writes those of the ticks at the loop point, at least 80%);
    // the head before the loop point when that tick's writes are in it (even with the loop tick's:
    // the chips' parts may come back one tick apart), else on it
    if (Common(end, before.Concat(on).ToList()) >= 0.8 * end.Count)
    {
        if (before.Count > 0 && Common(before, end) >= 0.8 * before.Count) { ticks0.RemoveAt(ticks0.Count - 1); loopTick--; loopFix = 1; }
        else if (on.Count > 0 && Common(on, end) >= 0.8 * on.Count) { ticks0.RemoveAt(ticks0.Count - 1); loopFix = 2; }
    }
}
// The chip register a log write goes to (the stream's port and register), or false.
bool MapRaw(int w, out int port, out int sreg)
{
    int src = w >> 16, reg = (w >> 8) & 255; sreg = reg;
    if (src <= 1) port = 4 + src; else if (src == 2) port = 6; else if (src == 3) port = 3;
    else
    {
        int vp = src - 4; port = 7;
        sreg = vp switch { 0 or 4 => reg, 1 => 0xA0 + reg, 2 => 0xAA + reg, 3 => 0xAF, _ => 0xC0 };
        if (sreg > 0xC0 || (vp == 1 && reg > 9) || (vp == 2 && reg > 4) || ((vp == 0 || vp == 4) && reg > 0x9F)) return false;
    }
    return true;
}
// A loop section with no sound (FantasyZone2DX: only a tempo part loops, the music parts ended): the
// song ends after one pass of it (time for the releases) instead of repeating it.
bool silentLoop = false;
if (loopTick > 0)
{
    var st = new Dictionary<int, int>(); bool sound = false; bool adpcmOn = false;
    for (int i = 0; i < ticks0.Count && !sound; i++)
        foreach (int w in ticks0[i].In)
        {
            if (!MapRaw(w, out int port, out int sreg)) continue;
            int val = w & 255;
            if (port == 5 && sreg == 0 && (val & 0x60) != 0x60) adpcmOn = (val & 0x80) != 0;
            if (port == 4 && sreg == 0x28) { st[0x2800 | (val & 7)] = val & 0xF0; }
            else st[port << 8 | sreg] = val;
            if (i < loopTick) continue;
            if ((port == 4 && sreg == 0x28 && (val & 0xF0) != 0) || (port == 4 && sreg == 0x10 && (val & 0x80) == 0 && (val & 0x3F) != 0)
                || (port == 5 && sreg == 0 && (val & 0x80) != 0 && (val & 0x60) != 0x60) || (port == 6 && sreg >= 0x20 && sreg <= 0x28 && (val & 0x10) != 0)
                || (port == 6 && sreg == 0x0E && (val & 0x20) != 0 && (val & 0x1F) != 0) || ((port == 3 || port == 4) && sreg >= 8 && sreg <= 10 && (val & 0x1F) != 0)
                || (port == 7 && sreg >= 0xAA && sreg <= 0xAE && (val & 0x0F) != 0)) { sound = true; break; }
        }
    if (!sound)
    {
        // and nothing sounding when the loop starts (keys, volumes as the first pass left them)
        var e = new Dictionary<int, int>(); adpcmOn = false;
        for (int i = 0; i < loopTick; i++)
            foreach (int w in ticks0[i].In)
            {
                if (!MapRaw(w, out int port, out int sreg)) continue;
                int val = w & 255;
                if (port == 5 && sreg == 0 && (val & 0x60) != 0x60) adpcmOn = (val & 0x80) != 0;
                if (port == 4 && sreg == 0x28) e[0x2800 | (val & 7)] = val & 0xF0; else e[port << 8 | sreg] = val;
            }
        bool On(int k, int mask) => e.TryGetValue(k, out int v) && (v & mask) != 0;
        silentLoop = !adpcmOn && !Enumerable.Range(0, 8).Any(c => On(0x2800 | c, 0xF0)) && !Enumerable.Range(0, 9).Any(c => On(0x620 + c, 0x10))
            && !Enumerable.Range(8, 3).Any(r => On(0x300 | r, 0x1F) || On(0x400 | r, 0x1F))
            && (!(e.TryGetValue(0x7AF, out int en)) || Enumerable.Range(0, 5).All(c => (en >> c & 1) == 0 || !On(0x7AA + c, 0x0F)));
    }
    if (silentLoop) loopTick = -1;
}
// A register the loop section left with another value than the loop point's, but writes again
// before it is used, is not restored (a restore in the last tick would change a sound still
// playing there): an FM channel's registers and frequency written again before the channel's first
// key on in the section, an MSX-MUSIC channel's before its first key on, any other register in the
// section's first tick. Instead that first write stays with d5 (keepFirst: 0x10000 | channel for a
// frequency), whatever the value before it.
var keepFirst = new HashSet<int>();
if (loopTick >= 0)
{
    var cur = new Dictionary<int, int>(); var fr = new Dictionary<int, int>(); Dictionary<int, int> ent = null, entFr = null;
    var rewr = new HashSet<int>(); var seen = new HashSet<int>(); var kf = new HashSet<int>(); var ko = new HashSet<int>();
    int la = -1, l3 = -1; bool mem = false;
    int FmCh(int port, int sreg)
    {
        if (port != 4 && port != 5) return -1;
        if (port == 4 && sreg >= 0xA8 && sreg <= 0xAE && sreg != 0xAB) return 2;
        if ((sreg >= 0x30 && sreg <= 0xA6) || (sreg >= 0xB0 && sreg <= 0xB6)) return (sreg & 3) == 3 ? -1 : (port - 4) << 2 | (sreg & 3);
        return -1;
    }
    for (int i = 0; i < ticks0.Count; i++)
    {
        if (i == loopTick) { ent = new(cur); entFr = new(fr); }
        foreach (int w in ticks0[i].In)
        {
            int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
            if (src == 1 && reg == 0) { if ((val & 0x60) == 0x60) { mem = true; continue; } mem = false; }
            if (src == 1 && mem) continue;
            if (src == 0 && (reg == 0x27 || reg == 0x29)) continue;
            if (!MapRaw(w, out int port, out int sreg)) continue;
            int key = port << 8 | sreg, fc = FmCh(port, sreg);
            bool freq = fc >= 0 && sreg >= 0xA0 && sreg <= 0xAE;
            if (freq)
            {
                if (sreg >= 0xA4 && sreg <= 0xA6) la = val; else if (sreg >= 0xAC) l3 = val;
                else if (sreg <= 0xA2) { if (la >= 0) fr[(port - 4) << 2 | (sreg & 3)] = la << 8 | val; }
                else if (l3 >= 0) fr[8 + (sreg & 3)] = l3 << 8 | val;
                key = 0x10000 | (sreg >= 0xA8 ? 8 + (sreg & 3) : fc);
            }
            else cur[key] = val;
            if (i < loopTick) continue;
            if (port == 4 && sreg == 0x28) { if ((val & 0xF0) != 0) kf.Add(val & 7); continue; }
            if (port == 6 && sreg >= 0x20 && sreg <= 0x28 && (val & 0x10) != 0) ko.Add(sreg & 15);
            if (!seen.Add(key)) continue;
            bool before = fc >= 0 ? !kf.Contains(fc)
                : port == 6 && ((sreg >= 0x10 && sreg <= 0x18) || (sreg >= 0x30 && sreg <= 0x38)) ? !ko.Contains(sreg & 15)
                : i == loopTick;
            if (before) rewr.Add(key);
        }
    }
    foreach (var (k, v) in ent) if (cur[k] != v && rewr.Contains(k)) keepFirst.Add(k);
    foreach (var (c, v) in entFr) if (fr[c] != v && rewr.Contains(0x10000 | c)) keepFirst.Add(0x10000 | c);
}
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
Dictionary<int, int> entryLast = null, entryFnum = null; int entryMode = -1, restored = 0, skippedRestore = 0;
var firstKept = new HashSet<int>();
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
            int chKey = 0x10000 | (sreg >= 0xA8 ? 8 + (sreg & 3) : (port - 4) << 2 | (sreg & 3));
            if ((sreg & 4) == 0 && loopTick >= 0 && i >= loopTick && keepFirst.Contains(chKey) && firstKept.Add(chKey) && hi < 0) hi = sreg + 4;
            if (d5)
            {
                if (hi < 0) { dropped++; continue; }
                if (hi > 0) { int lv2 = sreg >= 0xA8 ? latch3 : latchAll; o.Add(port << 16 | hi << 8 | lv2); dropped--; }
            }
        }
        else if (d5 && !keyReg && !(loopTick >= 0 && i >= loopTick && keepFirst.Contains(key) && firstKept.Add(key)) && last.TryGetValue(key, out int lv) && lv == val) { dropped++; continue; }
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
            if (keepFirst.Contains(key)) { skippedRestore++; continue; }
            last[key] = v; o.Add(port << 16 | sreg << 8 | v); restored++;
        }
        foreach (var (ch, v) in entryFnum.OrderBy(e => e.Key))
        {
            if (fnumAll[ch] == v) continue;
            if (keepFirst.Contains(0x10000 | ch)) { skippedRestore++; continue; }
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
Console.WriteLine($"OK stream={stream.Length} segs={file[0x15]} ticks={totalTicks} frames={n} different={ids.Count} refs={references} depth={deepest} maxw={maxWrites} first={ticks[0].Out.Count} adpcm={adpcm} dropped={dropped} loop={loopTick} capped={(capped ? 1 : 0)} latchsplit={latchSplit} restored={restored} skipped={skippedRestore} loopfix={loopFix} period={foundPeriod} silentloop={(silentLoop ? 1 : 0)}");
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
