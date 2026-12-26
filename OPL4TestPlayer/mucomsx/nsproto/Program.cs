using System.Text;
using MucPlayground;
// nsproto <song.muc> <out.mub> [d5]: a #mucomsx stream MUB (msPs 0200) prototype, built as the
// #opl4 converter builds its frames (Opl4Stream.cs), from the song's own chip writes.
string path = args[0]; string variant = args.Length > 2 ? args[2] : "";
string dir = Path.GetDirectoryName(Path.GetFullPath(path));
Stream Open(string name) { string p = Path.Combine(dir, name); return File.Exists(p) ? File.OpenRead(p) : null; }
CompileResult r = MucEngine.Compile(File.ReadAllBytes(path), Open, traceMsx: true);
if (!r.Ok) { Console.WriteLine("ERR compile"); return 1; }
const int MaxSeconds = 3600, CutSeconds = 1800;   // (run to 3,600 s, a song still cut keeps 1,800 s)
int extraSeconds = 600;     // (the log's run past the engine's first pass; MaxSeconds when no period was found in it)
again:
byte[] log = ExportLog(r.Mub, Open, MaxSeconds, extraSeconds, out string error, out bool capped, out long passEnd);
if (log == null) { Console.WriteLine("ERR " + error); return 1; }
if ((BitConverter.ToUInt32(log, 0x48) & 0x40000000) != 0 || BitConverter.ToUInt32(log, 0x30) != 0 || BitConverter.ToUInt32(log, 0x4C) != 0) { Console.WriteLine("ERR second chip"); return 1; }
bool sccPlus = (BitConverter.ToUInt32(log, 0x9C) & 0x80000000) != 0;
var ticks0 = Opl4Converter.ReadLog(log, out int loopTick, out int endTicks);
// The log runs past the engine's first pass (passEnd: where its loop count came back the second
// time) for at least two more passes and 600 s (again to 3,600 s when that has no period). The engine's pass is not always the song's period:
// its count follows one part's loop, and parts whose loops have other lengths (Syura: FM1 640 ticks,
// FM4/5 160, FM6 1,920; the engine's pass 160) do not repeat with it. So the loop is taken from the
// log itself: the shortest period with which the log's last stretch repeats (every tick's writes
// the same as those one period before, for at least two periods), from the earliest tick the
// repetition reaches back to. The stream then plays the engine's log exactly for as long as the
// log runs (replay check below). A song cut at the time limit (no loop count: SOUNDTEST1, whose
// MSX part's player counts a loop only when its whole state repeats and remembers 65,536 states)
// is searched the same way.
int loopFix = 0, foundPeriod = 0, enginePass = 0, replayTicks = 0, replayAll = 0;
int n0 = ticks0.Count;
int engTotal = -1;                                   // the engine's pass ends before this tick
if (passEnd >= 0)
{
    int after = ticks0.FindIndex(t => t.At >= passEnd), lastIn = (after < 0 ? n0 : after) - 1;
    while (lastIn > 0 && ticks0[lastIn].In.Count == 0) lastIn--;
    double per = lastIn + 1 < n0 ? ticks0[lastIn + 1].At - ticks0[lastIn].At : lastIn > 0 ? ticks0[lastIn].At - ticks0[lastIn - 1].At : 1;   // (samples)
    engTotal = lastIn + Math.Max(1, (int)Math.Round((passEnd - ticks0[lastIn].At) / per));    // (as ReadLog's endTicks)
}
if (engTotal < 0 || engTotal > n0) engTotal = n0;
if (loopTick >= 0) enginePass = engTotal - loopTick;
long[] hs = new long[n0];
for (int i = 0; i < n0; i++) { long x = 17; foreach (int w in ticks0[i].In) x = x * 1000003 + w; hs[i] = x * 31 + ticks0[i].In.Count; }
var full = ticks0;
string dump = Environment.GetEnvironmentVariable("NSDUMP");    // (diagnosis: the whole log as text)
if (!string.IsNullOrEmpty(dump)) File.WriteAllLines(dump, full.Select((t, i) => i + " " + t.At + (t.In.Count > 0 ? " " : "") + string.Join(" ", t.In.Select(w => w.ToString("X6")))).Prepend($"# loop={loopTick} engTotal={engTotal}"));                                   // (the whole log, for the replay check)
bool Same(int a, int b) => hs[a] == hs[b] && full[a].In.SequenceEqual(full[b].In);
if ((loopTick >= 0 || capped) && n0 > 3)
{
    int e = n0 - 2;                                   // (the log's last tick may be cut short)
    // the repeating stretch must cover the whole log after the engine's pass (at least 240 s), not
    // only two periods (a few empty ticks at the end repeat with period 1)
    int tail = e - Math.Max(0, ticks0.FindIndex(t => t.At >= ticks0[e].At - 240L * MucEngine.SampleRate)) + 1;
    int minLen = loopTick >= 0 ? Math.Max(tail, e - engTotal + 1) : tail;
    for (int pp = 1; pp <= (e + 1) / 2; pp++)
    {
        if (!Same(e, e - pp)) continue;
        int k = e; while (k - pp >= 0 && Same(k, k - pp)) k--;
        int s0 = Math.Max(1, k + 1 - pp);    // ticks after k each equal the one pp before: [k+1-pp, e] has period pp
        if (e - s0 + 1 < Math.Max(2 * pp, minLen)) continue;
        ticks0 = ticks0.GetRange(0, s0 + pp); loopTick = s0; endTicks = 1; foundPeriod = pp; capped = false;
        break;
    }
}
// no period in 600 s more (a tempo part with a short loop of its own: FantasyZone2DX 09, 22 ticks
// against the music's 3,072): once more, to MaxSeconds
if (foundPeriod == 0 && loopTick >= 0 && passEnd >= 0 && extraSeconds < MaxSeconds && full[^1].At < (MaxSeconds - 1) * (long)MucEngine.SampleRate)
{ extraSeconds = MaxSeconds; goto again; }
if (foundPeriod == 0 && capped)
{
    // none: the song stays cut, at 1,800 s (the log ran to MaxSeconds to look for the period)
    int cut = ticks0.FindIndex(t => t.At >= CutSeconds * (long)MucEngine.SampleRate);
    if (cut > 1) { ticks0 = ticks0.GetRange(0, cut); endTicks = 1; }
}
else if (foundPeriod == 0 && loopTick >= 0)
{
    // no period in the log: the engine's pass, as it played (its last tick is the head of the next
    // pass: the tick where the count came back). When that tick is the same as the one before the
    // loop point, the loop point moves back onto it and the last tick goes (the same stream when it
    // repeats, and no note of a next pass when it stops).
    ticks0 = ticks0.GetRange(0, Math.Min(n0, engTotal)); endTicks = 1;
    if (loopTick > 0 && ticks0.Count - 1 > loopTick && ticks0[^1].In.Count > 0 && Same(ticks0.Count - 1, loopTick - 1))
    { ticks0.RemoveAt(ticks0.Count - 1); loopTick--; loopFix = 1; }
}
// Replay check: the stream's ticks (to its end, then from the loop point again) against the log.
if (loopTick >= 0)
{
    int len = ticks0.Count; replayAll = n0 - 1;
    for (replayTicks = 0; replayTicks < replayAll; replayTicks++)
    {
        int t = replayTicks, j = t < len ? t : loopTick + (t - loopTick) % (len - loopTick);
        if (hs[t] != hs[j] || !full[t].In.SequenceEqual(full[j].In)) break;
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
// song ends instead of repeating it.
bool silentLoop = false; int silentCut = 0;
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
        // and nothing sounding when one pass of it ends (keys, volumes): a sound held into the loop
        // and stopped in it (BARE1 stk023, THE SCHEME pcmt31: the loop only writes key offs and
        // stops again) ends with that pass; one held through it (SOUNDTEST1) keeps the loop
        var e = new Dictionary<int, int>(); adpcmOn = false;
        for (int i = 0; i < ticks0.Count; i++)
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
    if (silentLoop)
    {
        // the song ends 2 s (releases) after the last tick something sounds in (a key on, a volume,
        // the ADPCM playing: the writes after it only repeat key offs and stops), at most at the
        // end of the pass
        var stt = new Dictionary<int, int>(); int lastChange = loopTick - 1; bool adOn = false;
        bool Sounding()
        {
            bool On(int k, int mask) => stt.TryGetValue(k, out int v) && (v & mask) != 0;
            return adOn || Enumerable.Range(0, 8).Any(c => On(0x2800 | c, 0xF0)) || Enumerable.Range(0, 9).Any(c => On(0x620 + c, 0x10))
                || Enumerable.Range(8, 3).Any(r => On(0x300 | r, 0x1F) || On(0x400 | r, 0x1F))
                || (stt.TryGetValue(0x7AF, out int en) && Enumerable.Range(0, 5).Any(c => (en >> c & 1) != 0 && On(0x7AA + c, 0x0F)));
        }
        for (int i = 0; i < ticks0.Count; i++)
        {
            foreach (int w in ticks0[i].In)
            {
                if (!MapRaw(w, out int port, out int sreg)) continue;
                int val = w & 255;
                if (port == 5 && sreg == 0 && (val & 0x60) != 0x60) adOn = (val & 0x80) != 0;
                if (port == 4 && sreg == 0x28) stt[0x2800 | (val & 7)] = val & 0xF0; else stt[port << 8 | sreg] = val;
            }
            if (i >= loopTick && Sounding()) lastChange = i;
        }
        long until = ticks0[Math.Min(ticks0.Count - 1, lastChange + 1)].At + 2L * MucEngine.SampleRate;
        int keep = ticks0.FindIndex(t => t.At >= until);
        if (keep > lastChange && keep < ticks0.Count) { silentCut = ticks0.Count - keep; ticks0 = ticks0.GetRange(0, keep); endTicks = 1; }
        loopTick = -1;
    }
}
// A register the loop section left with another value than the loop point's, but writes again
// before it is used, is not restored (a restore in the last tick would change a sound still
// playing there): an FM channel's registers and frequency written again before the channel's first
// key on in the section, an MSX-MUSIC channel's before its first key on, any other register in the
// section's first tick. Instead that first write stays with d5 (keepFirst: 0x10000 | channel for a
// frequency), whatever the value before it.
// With the period found in the log (exact) the stream already plays as the engine does, pass after
// pass: the second and later passes start in the state the loop section leaves, not in the first
// pass's (the introduction's last values), and nothing is restored. Then every register the loop
// section leaves with another value keeps its first write in the section (and FM3's mode its first
// F7h), used before it or not.
bool exact = foundPeriod > 0, keepFirstMode = false;
var keepFirst = new HashSet<int>();
Dictionary<int, int> preEnt = null, preCur = null, preEntFr = null, preFr = null; int preEntMode = -1, preCurMode = -1;   // (state at the loop tick and at the end)
// The ADPCM block holds only the samples the song plays (below, before the d5 loop): then the
// address registers of the samples (port 1's 02h-05h) are never restored. A restore would move the
// stop address under a sample still playing, and every START has its own four writes in its tick:
// the section's first write of each stays instead (keepFirst).
bool packedAddr = false;
void Prepare()
{
keepFirst.Clear(); keepFirstMode = false;
if (loopTick >= 0)
{
    var cur = new Dictionary<int, int>(); var fr = new Dictionary<int, int>(); Dictionary<int, int> ent = null, entFr = null;
    var rewr = new HashSet<int>(); var seen = new HashSet<int>(); var kf = new HashSet<int>(); var ko = new HashSet<int>();
    int la = -1, l3 = -1, curMode = -1, entMode = -1; bool mem = false;
    int FmCh(int port, int sreg)
    {
        if (port != 4 && port != 5) return -1;
        if (port == 4 && sreg >= 0xA8 && sreg <= 0xAE && sreg != 0xAB) return 2;
        if ((sreg >= 0x30 && sreg <= 0xA6) || (sreg >= 0xB0 && sreg <= 0xB6)) return (sreg & 3) == 3 ? -1 : (port - 4) << 2 | (sreg & 3);
        return -1;
    }
    for (int i = 0; i < ticks0.Count; i++)
    {
        if (i == loopTick) { ent = new(cur); entFr = new(fr); entMode = curMode; }
        foreach (int w in ticks0[i].In)
        {
            int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
            if (src == 1 && reg == 0) { if ((val & 0x60) == 0x60) { mem = true; continue; } mem = false; }
            if (src == 1 && mem) continue;
            if (src == 0 && reg == 0x27) { curMode = val & 0xC0; continue; }
            if (src == 0 && reg == 0x29) continue;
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
    foreach (var (k, v) in ent) if (cur[k] != v && (exact || rewr.Contains(k) || (packedAddr && k >= 0x502 && k <= 0x505))) keepFirst.Add(k);
    foreach (var (c, v) in entFr) if (fr[c] != v && (exact || rewr.Contains(0x10000 | c))) keepFirst.Add(0x10000 | c);
    keepFirstMode = exact && entMode != curMode;
    preEnt = ent; preCur = cur; preEntFr = entFr; preFr = fr; preEntMode = entMode; preCurMode = curMode;
}
}
Prepare();
// ---- only the ADPCM samples the song plays ----
// The driver uploads its whole PCM bank; the song starts some of its samples. PackAdpcm finds the
// RAM every START reads (start address A, stop address E, the last unit played: [unit x A,
// unit x (E + 1))), joins the stretches that overlap or touch, moves them together from address 0
// in their order, and changes the four address writes of every START to the new place. The block
// then holds those stretches only (nothing when the song starts no sample).
// It needs every START to have its own writes of 02h-05h before it in its tick, after the START
// before it (as the driver writes a K note): then each write belongs to one START and a loop
// changes nothing. Otherwise the song keeps the whole bank and its writes (packCode, the OK line's
// adpack=): 2 the address unit changes, 3 a START without its four writes in its tick, 4 an address
// write that no START uses, after a sample was started (it would move the stop address under a
// sample that may still be playing), 5 a stop address before its start, 6 a sample past 256 KB,
// 7 a limit address (0Ch, 0Dh) other than FFFFh, 8 an upload after a sample was started, 9 a START
// with REC. 1: nothing uploaded (no block either way).
// NSPACK=0: the whole bank as before; NSPACK=both: that first, as song.whole.mub (.whole.d5.mub),
// then the packed files under their names (packcheck.py compares the two).
string packEnv = Environment.GetEnvironmentVariable("NSPACK") ?? "";
List<(int S, int E, int To)> packRuns = null; int packCode = -1, packStarts = 0;
int PackAdpcm()
{
    int[] reg = new int[16]; bool mem = false, uploaded = false, started = false; int unit = -1, ctlUnit = -1;
    var pend = new (int t, int j)[6]; bool[] has = new bool[6];
    var starts = new List<(int a, int e, (int t, int j)[] at)>();
    for (int i = 0; i < ticks0.Count; i++)
    {
        Array.Clear(has);
        var w = ticks0[i].In;
        for (int j = 0; j < w.Count; j++)
        {
            int src = w[j] >> 16, r = (w[j] >> 8) & 255, val = w[j] & 255;
            if (src != 1 || r > 15) continue;
            if (r == 0)
            {
                if ((val & 0x60) == 0x60)
                {
                    if (!mem) { if (started) return 8; int u = (reg[1] & 3) == 0 ? 4 : 32; if (ctlUnit >= 0 && ctlUnit != u) return 2; ctlUnit = u; }
                    mem = true; continue;
                }
                mem = false;
            }
            if (mem) { if (r == 8) uploaded = true; else if (r == 2 || r == 3) reg[r] = val; continue; }
            reg[r] = val;
            if (r >= 2 && r <= 5) { if (has[r] && started) return 4; has[r] = true; pend[r] = (i, j); continue; }
            if ((r == 0x0C || r == 0x0D) && val != 0xFF) return 7;
            if (r != 0 || (val & 0x80) == 0 || (val & 0x01) != 0) continue;
            if ((val & 0x40) != 0) return 9;
            if (!(has[2] && has[3] && has[4] && has[5])) return 3;
            int un = (reg[1] & 3) == 0 ? 4 : 32;
            if (unit >= 0 && unit != un) return 2;
            unit = un;
            int a = reg[3] << 8 | reg[2], e = reg[5] << 8 | reg[4];
            if (e < a) return 5;
            if ((e + 1) * un > 0x40000) return 6;
            starts.Add((a, e, new[] { pend[2], pend[3], pend[4], pend[5] })); started = true; Array.Clear(has);
        }
        if (started && (has[2] || has[3] || has[4] || has[5])) return 4;
    }
    if (!uploaded) return 1;
    if (unit >= 0 && ctlUnit >= 0 && unit != ctlUnit) return 2;
    packStarts = starts.Count; packRuns = new();
    foreach (var x in starts.Select(s => (S: s.a * unit, E: (s.e + 1) * unit)).Distinct().OrderBy(x => x.S).ThenBy(x => x.E))
    {
        if (packRuns.Count > 0 && x.S <= packRuns[^1].E) { if (x.E > packRuns[^1].E) packRuns[^1] = (packRuns[^1].S, x.E, packRuns[^1].To); }
        else packRuns.Add((x.S, x.E, packRuns.Count > 0 ? packRuns[^1].To + packRuns[^1].E - packRuns[^1].S : 0));
    }
    var moved = new Dictionary<int, int>();          // a sample's start address -> its new one
    void Set((int t, int j) at, int v) => ticks0[at.t].In[at.j] = (ticks0[at.t].In[at.j] & ~0xFF) | (v & 255);
    foreach (var s in starts)
    {
        if (!moved.TryGetValue(s.a, out int na)) { var run = packRuns.Last(q => q.S <= s.a * unit); moved[s.a] = na = (run.To + s.a * unit - run.S) / unit; }
        int ne = na + (s.e - s.a);
        Set(s.at[0], na); Set(s.at[1], na >> 8); Set(s.at[2], ne); Set(s.at[3], ne >> 8);
    }
    return 0;
}
// The tail of a song that ends (F3h): the player stops writing there and leaves the chips as they
// are, so notes keyed off near the end go on in their release. The engine plays the song again with
// its chip emulators (MDSound, as MUCPlayground sounds) to TailSeconds after the stream's end, and
// the tail is the time from the end to the last output sample over TailLevel (16-bit, either
// channel): 0200/0300 header 22h/16h in ms, FFFFh = still sounding at TailSeconds (a held SSG/PSG/
// SCC volume or a long release). A guide for the player's host (how long before the next song's
// setup); the player itself does nothing at F3h.
int tailMs = 0;
if (loopTick < 0 && !capped && ticks0.Count > 0)
{
    double per = 0;
    foreach (var t in ticks0) if (t.Period > 0) per = t.Period;
    long endAt = ticks0[^1].At + (long)Math.Round(endTicks * per * MucEngine.SampleRate);
    tailMs = MeasureTail(r.Mub, Open, endAt);
}
foreach (bool packNow in packEnv == "0" ? new[] { false } : packEnv == "both" ? new[] { false, true } : new[] { true })
{
if (packNow) { packCode = PackAdpcm(); packedAddr = packCode == 0 && packRuns.Count > 0; Prepare(); }
bool packed = packNow && packCode == 0;
foreach (bool d5 in variant == "both" ? new[] { false, true } : new[] { variant == "d5" })
{
string outName = !packNow && packEnv == "both" ? args[1].Substring(0, args[1].Length - 4) + ".whole.mub" : args[1];
string outPath = variant == "both" && d5 ? outName.Substring(0, outName.Length - 4) + ".d5.mub" : outName;
var ticks = ticks0.Select(t => { var c = new Opl4Converter.Tick { At = t.At, Period = t.Period }; c.In.AddRange(t.In); return c; }).ToList();
int totalTicks = ticks0.Count - 1 + endTicks;
// The song's last ticks (empty ones at the end too: a loop section ends with the last tick's wait), made real here.
if (loopTick >= 0) while (ticks.Count < totalTicks) ticks.Add(new Opl4Converter.Tick { At = ticks[^1].At, Period = ticks[^1].Period });
bool timed = BitConverter.ToUInt32(log, 0x48) != 0;
const int F7 = 15 << 16;                       // a marker in the write list: F7h mm
int ctl = 0, mode = -1, firstNb = -1; long adpcm = 0; bool inMem = false;
// The ADPCM RAM the driver fills (port 1's 08h in memory-write mode) goes to the ADPCM block, not
// to the stream: the bytes at their RAM addresses, from the lowest written address (packed: only
// the stretches the song's samples read, from address 0, see PackAdpcm; what follows is the whole bank). The address
// registers count 4 bytes with 1-bit RAM (control 2 bits 0-1 = 0, the PC-8801's: MUCOM88 writes
// 00h), 32 bytes with 8-bit RAM or ROM (the YM2608's manual, p. 48). The stop address is the last
// unit played: a sample from A to E reads [4A, 4(E+1)). The block reaches at least to the end of
// every sample the song starts, the bytes the driver did not write 00h (a stop address one unit
// past the data: 59 songs, 236 bytes). adOdd: sessions with different control 2 values.
int[] areg = new int[16]; var adRam = new Dictionary<int, byte>(); int adAt = 0, adCtl2 = -1, adSessions = 0, adEnd = 0; bool adOdd = false;
var adPages = new SortedSet<int>();            // the 256-byte RAM pages the samples the song starts read (the block's range table)
int AdUnit() => (areg[1] & 3) == 0 ? 4 : 32;
int AdAddr() => (areg[3] << 8 | areg[2]) * AdUnit();
var last = new Dictionary<int, int>(); bool[] used = new bool[16]; int dropped = 0;
// A song without the period in the log (exact false: its parts' loops keep drifting) loops on the
// engine's pass and comes back to the loop tick in the last tick's state, not in the state the
// first pass reached the loop with. So the loop tick begins with restore writes: each register that
// the loop section leaves with another value than it had at the loop tick gets that value back (a
// channel's committed frequency as a pair, FM3's mode with F7h). They come after the last tick's
// wait (not in the last tick, where they would change the sound still playing there); the first
// pass writes the same values again. Not the key, trigger and envelope-restart registers (keyReg: a
// write starts or stops a sound) nor the SCC's channel enable (AFh). Every pass of the loop section
// then starts in the same state, and d5 drops a write there when it repeats the value it follows,
// the loop tick's state for the section's first write of a register. The file's flag bit7 marks
// such a loop (it repeats the first pass, not the engine).
int restored = 0, skippedRestore = 0;
var firstKept = new HashSet<int>(); bool modeKept = false;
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
    if (i == loopTick && !exact && preEnt != null)
    {
        // the restore writes, at the head of the loop tick: after the last tick's wait (the first
        // pass reaches the loop tick in that state already: the same values again)
        if (preEntMode >= 0 && preCurMode != preEntMode) { mode = preEntMode; o.Add(F7 | 0xF7 << 8 | mode); restored++; }
        foreach (var (key, v) in preEnt.OrderBy(e => e.Key))
        {
            int port = key >> 8, sreg = key & 255;
            bool keyReg = (port == 4 && (sreg == 0x28 || sreg == 0x10 || sreg == 0x0D)) || (port == 5 && sreg == 0) || (port == 6 && ((sreg >= 0x20 && sreg <= 0x28) || sreg == 0x0E))
                || (port == 3 && sreg == 13) || (port == 7 && sreg >= 0xA0 && sreg <= 0xA9);
            if (keyReg && !(port == 7 && sreg <= 0xA9)) continue;      // (the SCC's periods are restored)
            if ((port == 7 && sreg == 0xAF) || (port == 5 && sreg == 8)) continue;   // (and no ADPCM data byte)
            if (preCur[key] == v) continue;
            if (keepFirst.Contains(key)) { skippedRestore++; continue; }
            last[key] = v; used[port] = true; o.Add(port << 16 | sreg << 8 | v); restored++;
        }
        foreach (var (ch, v) in preEntFr.OrderBy(e => e.Key))
        {
            if (preFr[ch] == v) continue;
            if (keepFirst.Contains(0x10000 | ch)) { skippedRestore++; continue; }
            int port = ch < 8 ? 4 + (ch >> 2) : 4, lo = ch < 8 ? 0xA0 + (ch & 3) : 0xA8 + (ch - 8);
            o.Add(port << 16 | (lo + 4) << 8 | v >> 8); o.Add(port << 16 | lo << 8 | (v & 255));
            if (ch < 8) { latchAll = latchPort[port - 4] = v >> 8; fnumPort[ch] = v; } else latch3 = v >> 8;
            fnumAll[ch] = v; restored += 2;
        }
    }
    foreach (int w in ticks[i].In)
    {
        int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
        if (src == 1 && reg == 0)
        {
            if ((val & 0x60) == 0x60)
            {
                if (!inMem) { adSessions++; adAt = AdAddr(); if (adCtl2 >= 0 && adCtl2 != areg[1]) adOdd = true; adCtl2 = areg[1]; }
                inMem = true; ctl = val; continue;
            }
            if (inMem) { inMem = false; ctl = val; }
        }
        if (src == 1 && reg < 16 && !inMem) areg[reg] = val;
        if (src == 1 && reg == 0 && !inMem && (val & 0x80) != 0 && (val & 0x01) == 0)
        {
            int a0 = (areg[3] << 8 | areg[2]) * AdUnit(), a1 = ((areg[5] << 8 | areg[4]) + 1) * AdUnit();
            adEnd = Math.Max(adEnd, a1);
            for (int pg = a0 >> 8; pg < Math.Min(a1, 0x40000) + 255 >> 8; pg++) adPages.Add(pg);
        }
        if (src == 1 && inMem)
        {
            if (reg == 8) { adpcm++; adRam[adAt & 0x3FFFF] = (byte)val; adAt++; }
            else if (reg == 2 || reg == 3) { areg[reg] = val; adAt = AdAddr(); }
            continue;
        }
        if (src == 0 && reg == 0x27)
        {
            int m = val & 0xC0;
            if (m != mode || (keepFirstMode && i >= loopTick && !modeKept)) { mode = m; o.Add(F7 | 0xF7 << 8 | m); }
            if (i >= loopTick && loopTick >= 0) modeKept = true;
            continue;
        }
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
byte[] block = Array.Empty<byte>(); int adData = 0, adRuns = 0, adUp = 0, adWhole = 0;
if (adRam.Count > 0)
{ int adu0 = (adCtl2 & 3) == 0 ? 4 : 32; adWhole = Math.Min((adRam.Keys.Max() / adu0 + 2) * adu0, 0x40000) - adRam.Keys.Min(); }   // (what the driver uploaded, with the zero unit after it)
if (adRam.Count > 0 && !(packed && packRuns.Count == 0))
{
    // the data: the uploaded bytes (from the lowest address), then one zero unit (4 bytes, 32 with
    // 8-bit RAM) past the last whole unit, so that a sample's end address, which the driver sets one
    // unit past the sample, reads zeros: the same bank gives the same data (length, CRC) in every
    // song, whichever samples it plays (and longer when a START reads further)
    // (packed: the stretches the song's samples read, from address 0; the bytes the driver did not write 00h)
    int adu = (adCtl2 & 3) == 0 ? 4 : 32, lo = packed ? 0 : adRam.Keys.Min();
    int hi = packed ? packRuns[^1].To + packRuns[^1].E - packRuns[^1].S - 1 : Math.Min(Math.Max((adRam.Keys.Max() / adu + 2) * adu, adEnd), 0x40000) - 1;
    // the range table after the data: runs of the 256-byte pages the song's samples read (first
    // page, pages; 2 bytes each), for a loader that uploads only those (the rest of the RAM is never read)
    var runs = new List<(int, int)>();
    foreach (int pg in adPages)
        if (runs.Count > 0 && runs[^1].Item1 + runs[^1].Item2 == pg) runs[^1] = (runs[^1].Item1, runs[^1].Item2 + 1); else runs.Add((pg, 1));
    int dn = hi - lo + 1;
    block = new byte[16 + dn + 4 * runs.Count];
    block[0] = (byte)adCtl2; block[2] = (byte)runs.Count; block[3] = (byte)(runs.Count >> 8);
    BitConverter.GetBytes(lo).CopyTo(block, 4); BitConverter.GetBytes(dn).CopyTo(block, 8);
    if (!packed) foreach (var (a, v) in adRam) block[16 + a - lo] = v;
    else foreach (var q in packRuns) for (int a = q.S; a < q.E; a++) if (adRam.TryGetValue(a, out byte v)) block[16 + q.To + a - q.S] = v;
    uint crc = 0xFFFFFFFF;                     // CRC-32 (the zlib one) of the data: a loader's cache key with the length
    for (int i = 16; i < 16 + dn; i++) { crc ^= block[i]; for (int k = 0; k < 8; k++) crc = (crc >> 1) ^ (0xEDB88320u & (uint)-(int)(crc & 1)); }
    BitConverter.GetBytes(~crc).CopyTo(block, 12);
    for (int i = 0; i < runs.Count; i++)
    {
        int at = 16 + dn + 4 * i;
        block[at] = (byte)runs[i].Item1; block[at + 1] = (byte)(runs[i].Item1 >> 8); block[at + 2] = (byte)runs[i].Item2; block[at + 3] = (byte)(runs[i].Item2 >> 8);
    }
    adData = dn; adRuns = runs.Count; adUp = runs.Sum(r => Math.Min((r.Item1 + r.Item2) << 8, lo + dn) - Math.Max(r.Item1 << 8, lo));
}
byte[] file = new byte[64 + stream.Length + block.Length];
block.CopyTo(file, 64 + stream.Length);
void U16(int at, int v) { file[at] = (byte)v; file[at + 1] = (byte)(v >> 8); }
void U32(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(file, at);
Encoding.ASCII.GetBytes("msPs0200").CopyTo(file, 0);
file[8] = (byte)((loopUnit >= 0 ? 1 : 0) | (used[7] && sccPlus ? 8 : 0) | (!timed ? 0x10 : 0) | (block.Length > 0 ? 0x20 : 0) | (capped ? 0x40 : 0) | (loopUnit >= 0 && !exact ? 0x80 : 0));
file[9] = (byte)((used[3] ? 4 : 0) | (used[4] || used[5] ? 8 : 0) | (used[6] ? 0x10 : 0) | (used[7] ? 0x20 : 0));
file[0x0A] = (byte)(timed ? (firstNb >= 0 ? firstNb : 225) : 198); file[0x0B] = 1;
U32(0x0C, totalTicks); U32(0x10, loopUnit >= 0 ? frameTick[loopFrame] : 0xFFFFFFFF);
file[0x14] = (byte)(loopUnit >= 0 ? seg[loopUnit] : 0); file[0x15] = (byte)((stream.Length + SegmentSize - 1) / SegmentSize);
U16(0x16, loopUnit >= 0 ? addr[loopUnit] : 0);
U32(0x18, 64); U32(0x1C, stream.Length); stream.CopyTo(file, 64);
U16(0x20, loopUnit >= 0 ? restored : 0);
U16(0x22, loopUnit >= 0 ? 0 : tailMs);           // the tail after F3h, ms (see MeasureTail)       // (no OPL4 sample block in 0200: bit1 = 0) the restore writes at the head of the loop tick
U16(0x30, Math.Min(65535, maxWrites)); U16(0x32, Math.Min(65535, ticks[0].Out.Count)); file[0x34] = (byte)deepest; file[0x37] = 1;
if (block.Length > 0) { U32(0x38, 64 + stream.Length); U32(0x3C, block.Length); }
File.WriteAllBytes(outPath, file);
Console.WriteLine($"OK stream={stream.Length} segs={file[0x15]} ticks={totalTicks} frames={n} different={ids.Count} refs={references} depth={deepest} maxw={maxWrites} first={ticks[0].Out.Count} adpcm={adpcm} adblock={block.Length} adpad={(block.Length > 0 ? adData - adRam.Count : 0)} adruns={adRuns} adup={adUp} adsessions={adSessions} adodd={(adOdd ? 1 : 0)} dropped={dropped} loop={loopTick} capped={(capped ? 1 : 0)} latchsplit={latchSplit} restored={restored} skipped={skippedRestore} loopfix={loopFix} period={foundPeriod} pass={enginePass} replay={replayTicks}/{replayAll} silentloop={(silentLoop ? 1 : 0)} silentcut={silentCut} tail={tailMs} adpack={(packNow ? packCode : -1)} adstarts={packStarts} adwhole={adWhole}");
}
}
return 0;

// MucPlayer.ExportVgm, with two changes. A song whose MSX parts (MucoMSX's packed score) end
// without repeating while its YM2608 parts still loop counts the YM2608 loops alone (the engine's
// count is the smaller of the two and stays at 0: such a song ran to the time limit, as if it never
// ended). The loop point is the YM2608 parts' first loop back after the MSX parts end, and the log
// ends at the next one (one pass). capped: the song reached maxSeconds without ending or looping.
static int MeasureTail(byte[] mub, Func<string, Stream> openFile, long endAt)
{
    const int TailSeconds = 10, TailLevel = 64;
    MucPlayer p = new();
    if (!p.Start(mub, openFile)) return 0;
    short[] buf = new short[2 * 441];
    long pos = 0, last = -1, stop = endAt + TailSeconds * (long)MucEngine.SampleRate;
    bool dbg = Environment.GetEnvironmentVariable("NSTAIL") != null; int peak = 0;
    while (pos < stop)
    {
        int n = p.Render(buf, 0, buf.Length);
        if (n <= 0) break;
        int pk = 0;
        for (int i = 0; i < n; i++) { int a = Math.Abs((int)buf[i]); if (a > pk) pk = a; if (a > TailLevel) last = pos + i / 2; }
        if (dbg && pos >= endAt - 44100 && (pos / 441) % 10 == 0) Console.Error.WriteLine($"tail {(pos - endAt) / 44.1:F0} ms peak {pk}");
        peak = Math.Max(peak, pk);
        pos += n / 2;
    }
    if (dbg) Console.Error.WriteLine($"tail end {endAt} rendered {pos} last {last} songpeak {peak}");
    if (last >= stop - 441) return 0xFFFF;
    return last <= endAt ? 0 : (int)Math.Min(0xFFFE, (last - endAt) * 1000 / MucEngine.SampleRate);
}
static byte[] ExportLog(byte[] mub, Func<string, Stream> openFile, int maxSeconds, int extraSeconds, out string error, out bool capped, out long passEnd)
{
    const System.Reflection.BindingFlags BF = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance;
    Type tp = typeof(MucPlayer), tv = tp.Assembly.GetType("MucPlayground.VgmWriter");
    MucPlayer p = new();
    object vgm = Activator.CreateInstance(tv, true);
    tp.GetField("vgm", BF).SetValue(p, vgm);
    capped = false; passEnd = -1;
    if (!p.Start(mub, openFile)) { error = p.Error; return null; }
    var fFrame = tp.GetField("frame", BF); var mOne = tp.GetMethod("OneFrame", BF);
    long Frame() => (long)fFrame.GetValue(p);
    long limit = (long)maxSeconds * MucEngine.SampleRate;
    bool looped = false; long seqAtEnd = -1, loopFrame = -1, stopAt = limit;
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
        if (loop >= 1 && !looped) { tv.GetMethod("MarkLoop").Invoke(vgm, new object[] { Frame() }); looped = true; loopFrame = Frame(); }
        if (loop >= 2 && passEnd < 0)
        {
            // one pass (the engine's count): go on for more of them, at least two and extraSeconds, to find
            // the period the song really repeats with (channels whose loops differ in length)
            passEnd = Frame();
            stopAt = Math.Min(limit, passEnd + Math.Max(2 * (passEnd - loopFrame), extraSeconds * (long)MucEngine.SampleRate));
        }
        if (passEnd >= 0 && Frame() >= stopAt) break;
    }
    capped = !p.Stopped && !looped && Frame() >= limit;
    error = p.Error;
    return (byte[])tv.GetMethod("Finish").Invoke(vgm, new object[] { Frame(), p.Title, p.Composer });
}
struct Unit { public int Start, Frames, Depth, Size, Target, Count; }
