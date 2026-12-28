using musicDriverInterface;
using System.Text;

namespace MucPlayground;

// OPL4 MML (docs/OPL4_MML.TXT, sections 1 and 8): a song's rows that are not OPL4 MML rows. The
// YM2608's A-K and the MSX rows (PSG, SCC, MSX-MUSIC) are compiled and played as in a song
// without OP3, WAV, RHTM and ADPB rows, and what their driver writes in each tick goes into the
// stream as it is, to the chips it was written for: ports 4 and 5 (the YM2608's two ports), 6
// (MSX-MUSIC), 3 (the PSG) and 7 (the SCC). Opl4Mml.cs puts those writes beside its own rows'.
//
// What is not copied: the YM2608's timers (the stream's tick is the OPL4's timer; a tempo the
// rows set becomes the stream's), its interrupt enables, and the bytes the driver loads into the
// ADPCM RAM, which go to a block of their own that a player loads before the first tick.
internal sealed class Opl4Other
{
    public const int PortOpna0 = 4, PortOpna1 = 5, PortOpll = 6;
    public const int MaxSeconds = 1200, ExtraSeconds = 30;

    public List<List<int>> Ticks = new();       // port << 16 | register << 8 | value
    public int[] Timer;                         // by tick: the timer-B value the rows set in it, -1: none
    public int StartTimer = -1;                 // BuildFm: the tempo the driver started with, when the rows set none
    public int Loop = -1, Period;               // ticks from Loop on come again every Period ticks; -1: the rows end
    public int PassStart = -1, PassEnd = -1;    // the ticks in which the driver's own loop count came to 1 and to 2 (-1: it did not)
    public bool Exact = true;                   // false: the engine's pass is repeated, the registers put back
    public int SilentCount = -1;                // the repeat has no sound in it: the ticks after which the rows can be taken as ended (Opl4Mml: when its own rows end); -1: it sounds
    public byte[] Adpcm = Array.Empty<byte>();  // the YM2608's ADPCM RAM from address 0
    public int Chips;                           // header 09h: 4 PSG, 8 YM2608, 10h MSX-MUSIC, 20h SCC
    public bool SccPlus;
    public int Writes;
    public int Count => pass;
    // Ticks holds the driver's ticks to the rows' end or to the end of their first round (`pass` ticks), and
    // for a repeat without a sound the ticks the driver went on to write after those, to the log's last whole
    // tick (such a repeat need not be the same every round: rows that end in rests of different lengths).
    // Those are played as they were written when the repeat is taken as the rows' end (TailUsed,
    // Opl4Mml.Outsides: to SilentCount, or for as long as the rows here go on); else the round repeats.
    // Rows whose repeats have different lengths (Exact false) have no round of their own: a stream longer than
    // the engine's pass goes on with what the driver wrote after it, as long as the log goes, not with the pass again.
    int pass, full;
    public bool TailUsed;
    // What a longer log took the place of: the engine's pass. EnginePass: it is taken after all (Opl4Mml.Outsides:
    // the round found is too long for a stream).
    (int loop, int period, int pass, int silent)? engine;
    public bool HasEnginePass => engine != null;
    public void EnginePass() { (Loop, Period, pass, SilentCount) = engine.Value; Exact = false; engine = null; }
    // Where the rows are in the text, by tick: key, row, column, columns (MucPlayer.Trace's), when
    // the compiler's data was given (key -1: the tick of MucoMSX's packed score, for the page to find its places).
    public Dictionary<int, List<int>> Marks = new();
    // Those of stream tick `tick` (a repeat goes back to the ticks it repeats).
    public List<int> MarksAt(int tick) => Index(tick) is int i && i >= 0 && Marks.TryGetValue(i, out List<int> m) ? m : None;

    static readonly List<int> None = new();
    int Index(int tick) => tick < (TailUsed || !Exact ? Ticks.Count : pass) ? tick : Loop >= 0 ? Loop + (tick - Loop) % Period : -1;
    public List<int> At(int tick) => Index(tick) is int i && i >= 0 ? Ticks[i] : None;
    public int TimerAt(int tick) => Index(tick) is int i && i >= 0 ? Timer[i] : -1;

    static bool Same(List<List<int>> t, long[] hs, int a, int b)
    {
        if (hs[a] != hs[b] || t[a].Count != t[b].Count) return false;
        List<int> x = t[a], y = t[b];
        for (int i = 0; i < x.Count; i++) if (x[i] != y[i]) return false;
        return true;
    }

    // The OP3 rows that play YM2608 voices, compiled as the FM parts of a song of their own: what
    // their driver writes to the YM2608's FM part in each tick (Ticks: source << 16 | register << 8
    // | value, as the #opl4 converter reads them), for Opl4Mml.cs to convert.
    public static Opl4Other BuildFm(byte[] mub, Func<string, Stream> open, out string error, MmlDatum[] traced = null, Action<List<List<int>>> bent = null)
    {
        Opl4Other o = Start(mub, open, "OP3 rows with YM2608 voices", out MucPlayer.TickLog log, out int count, out error, traced, settle: true, bent: bent);
        if (o == null) return null;
        o.Timer = new int[o.full];
        int mode = 0;
        for (int i = 0; i < o.full; i++)
        {
            List<int> to = new(); o.Ticks.Add(to); o.Timer[i] = -1;
            foreach (int w in log.Ticks[i])
            {
                int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (src > 1) continue;
                if (src == 0 && reg == 0x26) { o.Timer[i] = val; continue; }
                // FM3's special mode (bits 6 and 7; the rest is the timers'), when it changes
                if (src == 0 && reg == 0x27) { if ((val & 0xC0) != mode) { mode = val & 0xC0; to.Add(w); } continue; }
                // the hardware LFO, the keys, and the channels' registers
                if ((src == 0 && (reg == 0x22 || reg == 0x28)) || (reg >= 0x30 && reg <= 0xB6)) { to.Add(w); if (i < count) o.Writes++; }
            }
        }
        // The driver sets the tempo when it starts: the song's first t, or without one the
        // compiler's own (MucoMSX's 225). That one is no tempo the rows set.
        if (o.Timer[0] == Opl4Mml.DefaultTimerB) { o.StartTimer = o.Timer[0]; o.Timer[0] = -1; }
        return o;
    }

    public static Opl4Other Build(byte[] mub, Func<string, Stream> open, out string error, MmlDatum[] traced = null)
    {
        Opl4Other o = Start(mub, open, "rows of the other chips", out MucPlayer.TickLog log, out int count, out error, traced, true);
        if (o == null) return null;
        List<List<int>> raw = log.Ticks; int n = raw.Count;
        return o.Filter(log, raw, n, count);
    }

    // The rows' driver played, and where what it writes repeats. Rows whose repeats have different lengths may
    // come round together later than the log goes (Sonic 2's 14: after six of the engine's passes): then longer
    // logs are taken until one shows it, as the #opl4 converter does (Opl4Stream.cs, PlaySong).
    static readonly int[] Longer = { 300, MaxSeconds };
    static Opl4Other Start(byte[] mub, Func<string, Stream> open, string what, out MucPlayer.TickLog log, out int count, out string error, MmlDatum[] traced = null, bool msxTempo = false, bool settle = false, Action<List<List<int>>> bent = null)
    {
        Opl4Other o = Start(mub, open, what, ExtraSeconds, out log, out count, out error, traced, msxTempo, settle, bent);
        foreach (int more in Longer)
        {
            if (o == null || o.Exact) break;
            int had = log.Ticks.Count;
            Opl4Other next = Start(mub, open, what, more, out MucPlayer.TickLog longer, out int upTo, out _, traced, msxTempo, settle, bent);
            if (next == null || longer.Ticks.Count <= had) break;
            if (next.Exact) { next.engine = (o.Loop, o.Period, o.pass, o.SilentCount); next.full = Math.Max(next.full, longer.Ticks.Count - 1); }
            o = next; log = longer; count = upTo;
        }
        return o;
    }

    static Opl4Other Start(byte[] mub, Func<string, Stream> open, string what, int extraSeconds, out MucPlayer.TickLog log, out int count, out string error, MmlDatum[] traced, bool msxTempo, bool settle, Action<List<List<int>>> bent)
    {
        count = 0;
        log = MucPlayer.RecordTicks(mub, open, MaxSeconds, extraSeconds, out error, traced, msxTempo);
        if (log == null) return null;
        if (log.Other) { error = "A song with OP3, WAV, RHTM or ADPB rows cannot have rows for a second YM2608, a YM2610 or a YM2151."; return null; }
        List<List<int>> raw = log.Ticks; int n = raw.Count;
        bent?.Invoke(raw);                          // (?DT and ?KE on the driver's writes: Opl4Mml.Bent)
        if (n == 0) { error = $"The {what} write nothing."; return null; }
        Opl4Other o = new() { SccPlus = log.SccPlus, PassStart = log.PassStart, PassEnd = log.PassEnd };
        for (int k = 0; k + 4 < log.Marks.Count; k += 5)
        {
            if (!o.Marks.TryGetValue(log.Marks[k], out List<int> at)) o.Marks[log.Marks[k]] = at = new();
            for (int j = 1; j < 5; j++) at.Add(log.Marks[k + j]);
        }

        // ---- where the rows repeat ---------------------------------------------------------------
        // The engine's pass follows one part's repeat; parts whose repeats have other lengths come
        // round later. So the repeat is taken from the log itself: the shortest period with which
        // its last stretch (everything after the engine's second pass began, two periods at least)
        // repeats, from the earliest tick that repetition reaches back to.
        count = n;
        if (!log.Ended && n > 3)
        {
            long[] hs = new long[n];
            for (int i = 0; i < n; i++) { long x = 17; foreach (int w in raw[i]) x = x * 1000003 + w; hs[i] = x * 31 + raw[i].Count; }
            int e = n - 2;
            int minLen = log.PassEnd >= 0 ? e - log.PassEnd + 1 : (e + 1) / 2;
            // The engine's count went from 0 to 2 in one tick: the music's parts ended in it, and a part
            // that only sets the tempo had repeated long before (Fantasy Zone II DX's F rows). That tick
            // is the music's last, so the repetition starts in the tick after it.
            if (log.PassEnd >= 0 && log.PassEnd == log.PassStart) minLen--;
            for (int pp = 1; pp <= (e + 1) / 2; pp++)
            {
                if (!Same(raw, hs, e, e - pp)) continue;
                int k = e; while (k - pp >= 0 && Same(raw, hs, k, k - pp)) k--;
                int s0 = Math.Max(1, k + 1 - pp);
                if (e - s0 + 1 < Math.Max(2 * pp, minLen)) continue;
                // (the rows whose writes go through a converter that keeps what the chip holds)
                if (settle) s0 = Math.Min(s0 + Opl4Converter.Settle(i => raw[i], s0, pp), n - pp);
                o.Loop = s0; o.Period = pp; count = s0 + pp;
                break;
            }
            if (o.Loop < 0 && log.PassStart >= 1 && log.PassEnd > log.PassStart)
            {
                o.Loop = log.PassStart; o.Period = log.PassEnd - log.PassStart; o.Exact = false; count = log.PassEnd;
            }
            if (o.Loop < 0)
            {
                error = $"The {what} neither end nor repeat as a whole within {MaxSeconds} s.";
                return null;
            }
            // A repeat with no sound in it (only a tempo part goes on, or key offs and stops come
            // again): the rows can be taken as ended, 2 s (the releases) after the last tick in which
            // something sounds, at most at the end of the log. (The #mucomsx converter, NativeStream.cs,
            // ends such a song at the end of the first pass at the latest: its file says how long the
            // sound goes on after the end, which a stream of this compiler does not.)
            // (All the log is looked at, to its last whole tick: a repeat that is the engine's pass says
            // nothing of the rows that come round later.)
            Hearing h = new(); bool sound = false; int last = -1;
            for (int i = 0; i < Math.Max(count, n - 1); i++)
            {
                bool started = false;
                foreach (int w in raw[i]) if (h.Feed(w)) { started = true; if (i >= o.Loop) sound = true; }
                if (started || h.Any) last = i;
            }
            if (!sound && !h.Any)
            {
                long until = log.At[Math.Min(log.At.Count - 1, last + 1)] + 2L * MucEngine.SampleRate;
                int keep = log.At.FindIndex(x => x >= until);
                o.SilentCount = keep > last ? keep : log.At.Count;
            }
        }
        o.pass = count; o.full = o.SilentCount >= 0 || !o.Exact ? Math.Max(count, n - 1) : count;
        return o;
    }

    // Whether nothing sounds in the ticks from `from` on, one period long: a part that only sets the
    // tempo goes on after the music has ended (Fantasy Zone II DX 26). at: a tick's writes, as they come from the driver.
    public static bool Silent(Func<int, List<int>> at, int from, int period)
    {
        Hearing h = new();
        for (int i = 0; i < from + period; i++)
            foreach (int w in at(i)) if (h.Feed(w) && i >= from) return false;
        return !h.Any;
    }

    // What the driver's writes leave sounding: the YM2608's FM keys, SSG volumes and ADPCM, the MSX
    // PSG's volumes, MSX-MUSIC's keys, the SCC's volumes of the channels that are on.
    sealed class Hearing
    {
        readonly Dictionary<int, int> held = new(); bool adpcm; int sccOn;
        // -> the write starts a sound
        public bool Feed(int w)
        {
            int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
            if (src == 1 && reg == 0) { if ((val & 0x60) == 0x60) return false; adpcm = (val & 0x80) != 0; return adpcm; }
            if (src == 0 && reg == 0x28) { held[0x2800 | (val & 7)] = val & 0xF0; return (val & 0xF0) != 0; }
            if (src == 0 && reg == 0x10) return (val & 0x80) == 0 && (val & 0x3F) != 0;                 // a drum
            if ((src == 0 || src == 3) && reg >= 8 && reg <= 10) { held[src << 8 | reg] = val & 0x1F; return (val & 0x1F) != 0; }
            if (src == 2 && reg >= 0x20 && reg <= 0x28) { held[0x200 | reg] = val & 0x10; return (val & 0x10) != 0; }
            if (src == 2 && reg == 0x0E) return (val & 0x20) != 0 && (val & 0x1F) != 0;                 // MSX-MUSIC's drums
            if (src == 6 && reg <= 4) { held[0x600 | reg] = val & 0x0F; return (val & 0x0F) != 0; }     // the SCC's volumes
            if (src == 7) sccOn = val;
            return false;
        }
        public bool Any => adpcm || held.Any(x => x.Value != 0 && (x.Key >> 8 != 6 || (sccOn >> (x.Key & 7) & 1) != 0));
    }

    Opl4Other Filter(MucPlayer.TickLog log, List<List<int>> raw, int n, int count)
    {
        Opl4Other o = this;
        // ---- the writes --------------------------------------------------------------------------
        // A chip the rows do not sound (no key on MSX-MUSIC, no volume over 0 on the PSG or the SCC)
        // gets only what silences it: its writes are left out, and the file does not ask for it.
        bool opll = false, psg = false, scc = false;
        for (int i = 0; i < count; i++)
            foreach (int w in raw[i])
            {
                int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (src == 2) opll |= (reg >= 0x20 && reg <= 0x28 && (val & 0x10) != 0) || (reg == 0x0E && (val & 0x1F) != 0);
                else if (src == 3) psg |= reg >= 8 && reg <= 10 && (val & 0x1F) != 0;
                else if (src == 6) scc |= reg <= 4 && (val & 0x0F) != 0;
            }
        opll &= log.Opll; psg &= log.Psg; scc &= log.Scc;
        o.Timer = new int[full];
        int[] areg = new int[16]; bool inMem = false; int adAt = 0, adEnd = 0, adTop = 0;
        Dictionary<int, byte> adRam = new();
        int Unit() => (areg[1] & 3) == 0 ? 4 : 32;
        int mode = -1, sch = -1;
        int[] perTimer = new int[256];
        for (int b = 0; b < 256; b++) perTimer[b] = mucomDotNET.Driver.MsxRawTimer.TickSamples(b);
        int lastTimer = -1;
        for (int i = 0; i < full; i++)
        {
            List<int> to = new(); o.Ticks.Add(to); o.Timer[i] = -1;
            if (log.Packed && i + 1 < n)
            {
                // MucoMSX's packed score alone: no timer write is seen, the ticks' distance says the tempo.
                long d = log.At[i + 1] - log.At[i]; int best = -1;
                for (int b = 0; b < 256; b++) if (best < 0 || Math.Abs(perTimer[b] - d) < Math.Abs(perTimer[best] - d)) best = b;
                if (best != lastTimer) { o.Timer[i] = best; lastTimer = best; }
            }
            foreach (int w in raw[i])
            {
                int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (src <= 1 && !log.Opna)
                {
                    // An MSX song's sequencer keeps its time with the YM2608's timer B; the song has no YM2608 part.
                    if (src == 0 && reg == 0x26) o.Timer[i] = val;
                    continue;
                }
                if ((src == 2 && !opll) || (src == 3 && !psg) || (src >= 4 && !scc)) continue;
                if (src == 1 && reg == 0)
                {
                    if ((val & 0x60) == 0x60)
                    {
                        // memory write: the bytes that follow (08h) go to the ADPCM RAM from the start address
                        if (!inMem) adAt = (areg[3] << 8 | areg[2]) * Unit();
                        inMem = true; continue;
                    }
                    inMem = false;
                }
                if (src == 1 && inMem)
                {
                    if (reg == 8) { adRam[adAt & 0x3FFFF] = (byte)val; adAt++; adTop = Math.Max(adTop, adAt); }
                    else if (reg == 2 || reg == 3) { areg[reg] = val; adAt = (areg[3] << 8 | areg[2]) * Unit(); }
                    else if (reg < 16) areg[reg] = val;
                    continue;
                }
                if (src == 1 && reg < 16) areg[reg] = val;
                if (src == 1 && reg == 0 && (val & 0x80) != 0 && (val & 0x01) == 0)
                    adEnd = Math.Max(adEnd, ((areg[5] << 8 | areg[4]) + 1) * Unit());     // a sample starts: it reads to its stop address
                if (src == 0)
                {
                    if (reg == 0x26) { o.Timer[i] = val; continue; }
                    if (reg == 0x24 || reg == 0x25) continue;
                    if (reg == 0x27)
                    {
                        // FM3's mode (bits 6, 7) stays; both timers stopped, their flags cleared, no interrupt
                        int m = val & 0xC0;
                        if (m == mode) continue;
                        mode = m; val = m | 0x30;
                    }
                    else if (reg == 0x29)
                    {
                        // six FM channels (bit 7) stays; no interrupt
                        int s = val & 0x80;
                        if (s == sch) continue;
                        sch = s; val = s;
                    }
                }
                int port, sreg = reg;
                if (src <= 1) port = PortOpna0 + src; else if (src == 2) port = PortOpll; else if (src == 3) port = Opl4Converter.PortPsg;
                else
                {
                    // the SCC: waveform, frequency, volume, enable, deformation, SCC+ waveform (docs/OPL4_STREAM_MUB.TXT 3.2)
                    int vp = src - 4; port = Opl4Converter.PortScc;
                    sreg = vp switch { 0 or 4 => reg, 1 => 0xA0 + reg, 2 => 0xAA + reg, 3 => 0xAF, _ => 0xC0 };
                    if (sreg > 0xC0 || (vp == 1 && reg > 9) || (vp == 2 && reg > 4) || ((vp == 0 || vp == 4) && reg > 0x9F)) continue;
                }
                to.Add(port << 16 | sreg << 8 | val); if (i < count) o.Writes++;
                o.Chips |= port == Opl4Converter.PortPsg ? 4 : port == PortOpll ? 0x10 : port == Opl4Converter.PortScc ? 0x20 : 8;
            }
        }
        if (adEnd > 0 && adTop > 0 && !(PackAdpcm && Pack(adRam, count)))
        {
            o.AdpcmNotFollowed = PackAdpcm;
            // From address 0 to the end of the bytes loaded, and of every sample the song starts
            // (a stop address is the last unit read), bytes that were not loaded 00h.
            int size = Math.Min(0x40000, (Math.Max(adTop, adEnd) + 3) & ~3);
            o.Adpcm = new byte[size];
            foreach (var (at, b) in adRam) if (at < size) o.Adpcm[at] = b;
        }
        return o;
    }

    // The ADPCM block holds only the samples the K part plays (docs/OPL4_STREAM_MUB.TXT 3.5): the
    // stretches of the ADPCM RAM between the start and stop addresses of the samples it starts, one
    // after another from address 0 in the order they have in the bank, and the address registers
    // (02h to 05h) written with where each now is. A sample is one the part starts (register 00h
    // with bit 7), not one it only chooses. Stretches that overlap are kept as one.
    // false, and nothing changed: the addresses cannot be followed (one is not written by the rows
    // before a start, or is written and never used by a start, or one write would have to hold two
    // values, or a stop is before its start). Then the whole bank is the block, as it was loaded.
    public static bool PackAdpcm = true;
    public int AdpcmWhole;                      // the bytes the block would hold with the whole bank in it
    public bool AdpcmNotFollowed;               // the block is the whole bank because Pack could not follow the addresses
    bool Pack(Dictionary<int, byte> ram, int count)
    {
        int[] reg = new int[16]; (int Tick, int At)[] last = new (int, int)[6];
        for (int r = 0; r < 6; r++) last[r] = (-1, -1);
        Dictionary<(int, int), HashSet<(int S, int E)>> serves = new();
        HashSet<(int S, int E)> pairs = new(); int unit = 0, top = 0;
        foreach (int at in ram.Keys) top = Math.Max(top, at + 1);
        // (A repeat: its ticks once more, for the starts that use what the end of the round left.)
        for (int round = 0; round < (Loop >= 0 ? 2 : 1); round++)
            for (int i = round == 0 ? 0 : Loop; i < count; i++)
                for (int j = 0; j < Ticks[i].Count; j++)
                {
                    int w = Ticks[i][j], r = (w >> 8) & 255, v = w & 255;
                    if (w >> 16 != PortOpna1 || r >= 16) continue;
                    reg[r] = v;
                    if (r >= 2 && r <= 5) { last[r] = (i, j); if (!serves.ContainsKey((i, j))) serves[(i, j)] = new(); }
                    if (r != 0 || (v & 0x80) == 0 || (v & 0x01) != 0) continue;
                    int u = (reg[1] & 3) == 0 ? 4 : 32;
                    (int S, int E) pair = (reg[3] << 8 | reg[2], reg[5] << 8 | reg[4]);
                    if ((unit != 0 && unit != u) || pair.E < pair.S) return false;
                    unit = u; pairs.Add(pair);
                    for (int r2 = 2; r2 <= 5; r2++)
                    {
                        if (last[r2].Tick < 0) return false;
                        serves[last[r2]].Add(pair);
                    }
                }
        if (pairs.Count == 0 || serves.Values.Any(x => x.Count == 0)) return false;
        // The stretches, in the order of their addresses; those that overlap are one.
        List<(int S, int E, int To)> kept = new();
        foreach ((int S, int E) x in pairs.OrderBy(x => x.S).ThenBy(x => x.E))
        {
            if (kept.Count > 0 && x.S <= kept[^1].E) { if (x.E > kept[^1].E) kept[^1] = (kept[^1].S, x.E, kept[^1].To); continue; }
            kept.Add((x.S, x.E, kept.Count == 0 ? 0 : kept[^1].To + kept[^1].E - kept[^1].S + 1));
        }
        int Moved(int a) { (int S, int E, int To) k = kept.Last(x => x.S <= a); return a - k.S + k.To; }
        Dictionary<(int, int), int> values = new();
        foreach (var (at, of) in serves)
        {
            int r = (Ticks[at.Item1][at.Item2] >> 8) & 255, value = -1;
            foreach ((int S, int E) x in of)
            {
                int a = Moved(r <= 3 ? x.S : x.E), b = (r & 1) == 0 ? a & 255 : a >> 8;
                if (value >= 0 && value != b) return false;
                value = b;
            }
            values[at] = value;
        }
        foreach (var (at, value) in values) Ticks[at.Item1][at.Item2] = (Ticks[at.Item1][at.Item2] & ~0xFF) | value;
        int units = kept[^1].To + kept[^1].E - kept[^1].S + 1;
        Adpcm = new byte[Math.Min(0x40000, units * unit)];
        foreach ((int S, int E, int To) k in kept)
            for (int a = k.S * unit, to = k.To * unit; a < (k.E + 1) * unit && to < Adpcm.Length; a++, to++)
                if (ram.TryGetValue(a & 0x3FFFF, out byte b)) Adpcm[to] = b;
        AdpcmPlayed = pairs.Count; AdpcmWhole = Math.Min(0x40000, (Math.Max(top, (pairs.Max(x => x.E) + 1) * unit) + 3) & ~3);
        return true;
    }
    public int AdpcmPlayed;                     // Pack: the samples the block holds (the pairs of a start and a stop address)

    // The registers as they were when the tick `loop` began, written when the stream comes back to
    // it after `count` ticks (a repeat that is the engine's pass, not the rows' own period). Not
    // the registers a write to which starts or stops a sound.
    // force: also for rows that repeat exactly, when the stream's repeat is not their period (Opl4Mml:
    // repeats that never meet). An FM key that is on at the end and was off at `loop` is then put off,
    // so a note cut there does not stay.
    public List<int> Restore(int loop, int count, bool force = false)
    {
        List<int> back = new();
        if ((Exact && !force) || loop < 0) return back;
        int[] keyNow = new int[8], keyAt = null;
        Dictionary<int, int> at = null, now = new(), fAt = null, fNow = new();
        int[] latch = { -1, -1 }; int latch3 = -1;
        for (int i = 0; i < count; i++)
        {
            if (i == loop) { at = new(now); fAt = new(fNow); keyAt = (int[])keyNow.Clone(); }
            foreach (int w in At(i))
            {
                int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (port == PortOpna0 && reg == 0x28) keyNow[val & 7] = val & 0xF0;
                if (port == PortOpna0 || port == PortOpna1)
                {
                    int p = port - PortOpna0;
                    if (reg >= 0xA4 && reg <= 0xA6) { latch[p] = val; continue; }
                    if (p == 0 && reg >= 0xAC && reg <= 0xAE) { latch3 = val; continue; }
                    if (reg >= 0xA0 && reg <= 0xA2) { if (latch[p] >= 0) fNow[p << 2 | (reg - 0xA0)] = latch[p] << 8 | val; continue; }
                    if (p == 0 && reg >= 0xA8 && reg <= 0xAA) { if (latch3 >= 0) fNow[8 | (reg - 0xA8)] = latch3 << 8 | val; continue; }
                }
                bool key = (port == PortOpna0 && (reg == 0x28 || reg == 0x10 || reg == 0x0D)) || (port == PortOpna1 && (reg == 0 || reg == 8 || reg == 0x10))
                    || (port == PortOpll && ((reg >= 0x20 && reg <= 0x28) || reg == 0x0E)) || (port == Opl4Converter.PortPsg && reg == 13)
                    || (port == Opl4Converter.PortScc && reg == 0xAF);
                if (!key) now[port << 8 | reg] = val;
            }
        }
        if (at == null) return back;
        // The ADPCM's start and stop addresses (port 1, 02h-05h) are read when a sample starts: one
        // that the rows write again before their next start after `loop` (the K part writes all
        // four before every start), or with no start to come, need not be put back.
        {
            HashSet<int> written = new(); bool started = false;
            for (int i = loop; i < count && !started; i++)
                foreach (int w in At(i))
                {
                    int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                    if (port != PortOpna1) continue;
                    if (reg == 0 && (val & 0x80) != 0) { started = true; break; }
                    if (reg >= 2 && reg <= 5) written.Add(reg);
                }
            for (int reg = 2; reg <= 5; reg++) if (!started || written.Contains(reg)) at.Remove(PortOpna1 << 8 | reg);
        }
        if (force) for (int c = 0; c < 8; c++) if (keyNow[c] != 0 && keyAt[c] == 0) back.Add(PortOpna0 << 16 | 0x28 << 8 | c);
        foreach (var (k, v) in at.OrderBy(x => x.Key))
            if (now[k] != v) back.Add(k >> 8 << 16 | (k & 255) << 8 | v);
        foreach (var (ch, v) in fAt.OrderBy(x => x.Key))
        {
            if (fNow[ch] == v) continue;
            int port = ch < 8 ? PortOpna0 + (ch >> 2) : PortOpna0, lo = ch < 8 ? 0xA0 + (ch & 3) : 0xA8 + (ch - 8);
            back.Add(port << 16 | (lo + 4) << 8 | v >> 8); back.Add(port << 16 | lo << 8 | (v & 255));
        }
        return back;
    }

    // The writes that load an ADPCM block (header 38h, 3Ch) into the YM2608's RAM from address 0,
    // as MUCOM88's driver loads its bank (1-bit RAM, 4 bytes an address unit): what a player does
    // before the first tick. Port 1's (register, value) pairs, in the driver's order.
    // ramAddress, control2: where the data goes and the RAM type (a #mucomsx stream's block; 0 for 0102)
    public static IEnumerable<(int reg, int val)> AdpcmLoad(byte[] d, int at, int size, int ramAddress = 0, int control2 = 0)
    {
        int unit = (control2 & 3) == 0 ? 4 : 32, first = ramAddress / unit;
        yield return (0x00, 0x20); yield return (0x00, 0x21); yield return (0x00, 0x00);      // reset
        yield return (0x10, 0x00); yield return (0x10, 0x80);                                  // flags
        yield return (0x00, 0x61); yield return (0x00, 0x68);                                  // memory write
        yield return (0x01, control2 & 3);                                                      // 1-bit RAM
        yield return (0x02, first & 255); yield return (0x03, first >> 8);                     // start address
        yield return (0x04, 0xFF); yield return (0x05, 0xFF);                                  // stop address
        yield return (0x0C, 0xFF); yield return (0x0D, 0xFF);                                  // limit address
        for (int i = 0; i < size; i++) yield return (0x08, d[at + i]);
        yield return (0x00, 0x00); yield return (0x10, 0x80);
    }

    // #opl4psg, #opl4scc (Opl4Mml): the MSX PSG's volumes and the SCC's waveforms and volumes, so
    // many dB quieter, as the #opl4 converter writes them (3 dB a step of the PSG; a channel on the
    // hardware envelope stays as it is, and one that sounds does not fall silent).
    public void Level(double psgDown, double sccDown)
    {
        foreach (List<int> t in Ticks)
            for (int j = 0; j < t.Count; j++)
            {
                int w = t[j], port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (port == Opl4Converter.PortPsg && psgDown > 0 && reg >= 8 && reg <= 10 && (val & 0x10) == 0) val = Opl4Converter.PsgDown(val, psgDown);
                else if (port == Opl4Converter.PortScc && sccDown > 0) val = Opl4Converter.SccLevel(reg, val, sccDown);
                t[j] = port << 16 | reg << 8 | val;
            }
    }

    // For looking at what the driver wrote: one line a tick (tick, sample, writes).
    public static string Dump(byte[] mub, Func<string, Stream> open)
    {
        MucPlayer.TickLog log = MucPlayer.RecordTicks(mub, open, MaxSeconds, ExtraSeconds, out string error);
        if (log == null) return "error: " + error;
        StringBuilder b = new();
        b.Append($"# ticks {log.Ticks.Count} pass {log.PassStart}..{log.PassEnd} ended {log.Ended} other {log.Other} opna {log.Opna} opll {log.Opll} psg {log.Psg} scc {log.Scc} packed {log.Packed}\n");
        for (int i = 0; i < log.Ticks.Count; i++)
        {
            List<int> t = log.Ticks[i];
            b.Append(i).Append(' ').Append(log.At[i]);
            int mem = 0;
            foreach (int w in t)
            {
                if (w >> 8 == 0x108) { mem++; continue; }
                b.Append(' ').Append(w.ToString("X5"));
            }
            if (mem > 0) b.Append($" (+{mem} ADPCM bytes)");
            b.Append('\n');
        }
        return b.ToString();
    }
}
