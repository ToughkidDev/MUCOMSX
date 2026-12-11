namespace MucPlayground;

// What `#opl4` does to a song: the YM2608's register writes, tick by tick, become writes for
// an OPL4 (YMF278B) and the MSX's PSG.
//
//   FM 1-6   -> OPL4 FM. Each channel has one 4-operator channel (two 2-operator channels, which
//               can also run as a plain pair) and one of the six remaining 2-operator channels.
//   SSG      -> the MSX PSG, periods rescaled for its clock.
//   ADPCM    -> an OPL4 wave channel playing the sample from the OPL4's RAM (the sample block).
//   Rhythm   -> six OPL4 wave channels playing drum tones of the OPL4's ROM.
//
// The numbers below were measured in the emulators this engine plays with (fmgen's OPNA, MAME's
// YMF262 inside the YMF278B): the same total level and feedback values sound the same, an OPL
// envelope rate 4*reg+ksr runs like the OPNA's 2*reg+ksr minus 6, and the OPL4's FM part runs at
// 33868800/684 Hz.
public sealed class Opl4Converter
{
    // One driver tick: the OPNA writes that happened in it (port << 16 | register << 8 | value).
    public sealed class Tick
    {
        public List<int> In = new();
        public List<int> Out = new();       // stream port << 16 | register << 8 | value
        public int TimerB = -1;             // the OPNA Timer-B value from this tick on, when it changed
    }

    public const int PortFm0 = 0, PortFm1 = 1, PortWave = 2, PortPsg = 3;
    public const int AdpcmChannel = 23, RhythmChannel = 17;     // wave channels 17-22: BD SD TOP HH TOM RIM
    public const int FirstRamWave = 384, MaxRamWaves = 128;

    const double OpnFs = 7987200 / 144.0, OplFs = 33868800 / 684.0;
    const double FreqK = OpnFs / OplFs / 2;                     // OPNA fnum << block -> OPL fnum << block
    const double PsgK = (1789772 + 0.5) / (7987200 / 4.0);
    static readonly int[] FK = { 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 3, 3, 3, 3, 3, 3 };
    static readonly int[][] DtTab =
    {
        new int[32],
        new[] { 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 8, 8 },
        new[] { 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13, 14, 16, 16, 16, 16 },
        new[] { 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 22, 22, 22, 22 },
    };

    // A wave channel at total level 0 is this much quieter than the OPNA's ADPCM at level 255
    // would need (both against one FM channel). The OPL4 cannot raise a wave channel, so the FM
    // part is mixed down instead (register F8h, 3 dB steps, at most the chip's own default of
    // -9 dB) and the PSG's volumes follow; samples are stored normalized.
    const double WaveShortfall = 11.45;
    const int MaxHeadroom = 3;
    // The ROM drum tones (wave number, pitch registers 38h and 20h, envelope registers 98h, B0h,
    // C8h as the YRW801's tone table has them) and how much louder than total level 0 each would
    // have to be to match the OPNA's rhythm sound at full level (by the first 100 ms of a hit, less
    // 3 dB because the ROM's drums ring two to three times as long).
    static readonly int[][] Drum =
    {
        new[] { 0x11, 0xF6, 0x5E, 0xF0, 0x00, 0x06 },   // bass drum
        new[] { 0xD1, 0xF5, 0xEA, 0xF0, 0x05, 0x05 },   // snare drum
        new[] { 0x31, 0xF6, 0x88, 0xF0, 0x05, 0x05 },   // top cymbal
        new[] { 0x79, 0x10, 0x0E, 0xF5, 0x19, 0x09 },   // hi-hat
        new[] { 0xC7, 0x02, 0x62, 0xF6, 0x17, 0x07 },   // tom
        new[] { 0xD2, 0xF6, 0x98, 0xF0, 0x00, 0x06 },   // rim shot
    };
    static readonly double[] DrumShortfall = { 3.1, -1.5, 9.8, 18.8, 13.3, 3.5 };

    sealed class Op { public int dt, ml, tl = 127, ks, ar, am, dr, sr, sl, rr; }
    sealed class Ch
    {
        public int fn, blk, latch, alg, fb, L = 1, R = 1, ams, pms;
        public bool key, fit, pair;
        public int ffn, fblk;
        public Op[] ops = { new(), new(), new(), new() };
    }

    readonly Ch[] ch = { new(), new(), new(), new(), new(), new() };
    int lfo, four;
    readonly int[] fm = new int[0x200];             // what the OPL4's FM registers hold (-1: not written yet)
    readonly int[] psg = new int[16];
    readonly int[] wave = new int[0x100];
    readonly int[] ssg = new int[16];
    readonly bool[] dirty = new bool[6], retrig = new bool[6], offNow = new bool[6];
    readonly Dictionary<int, int> d = new();        // one channel as registers: bank << 8 | register -> value
    List<int> o;                                    // the tick being written

    // ADPCM
    readonly byte[] ram = new byte[0x40000];
    readonly int[] areg = new int[0x11];
    uint memAddr, startAddr, stopAddr = 0x40;
    bool adPlaying;
    int adWave = -1, adGain;                        // the playing sample's wave and the gain it was stored with (0.01 dB)
    readonly Dictionary<long, int> waveOf = new();  // start, stop, repeat -> index into Waves
    public sealed class RamWave { public short[] Pcm; public int Loop; public int Gain; }
    public readonly List<RamWave> Waves = new();
    // Rhythm
    readonly int[] rreg = new int[0x20];
    int rkey;

    public int Headroom { get; private set; }       // FM mixed down by this many 3 dB steps
    public bool UsesFm, UsesPsg, UsesAdpcm, UsesRhythm;
    public int Notes, DroppedSamples, LongSamples;

    public Opl4Converter()
    {
        Array.Fill(fm, -1); Array.Fill(psg, -1); Array.Fill(wave, -1);
        for (int i = 0x18; i < 0x1E; i++) rreg[i] = 0xC0;
    }

    // ---- the whole song ---------------------------------------------------------------------
    // loopTick: the first tick of the part that repeats (-1: the song ends). The writes that put
    // the chips back to their state at that point are returned for the end of the stream.
    public List<int> Run(List<Tick> ticks, int loopTick)
    {
        Scan(ticks);
        int[] atLoop = null;
        for (int i = 0; i < ticks.Count; i++)
        {
            if (i == loopTick) atLoop = Snapshot();
            Tick t = ticks[i]; o = t.Out;
            if (i == 0) Setup();
            foreach (int w in t.In) OpnWrite(w >> 16, (w >> 8) & 255, w & 255, t);
            Flush();
        }
        o = new List<int>();
        if (atLoop != null) Restore(atLoop);
        return o;
    }

    void Setup()
    {
        Fm(1, 0x05, 0x03); Fm(0, 0x01, 0x20); Fm(0, 0x08, 0x00); Fm(1, 0x04, 0x00); Fm(0, 0xBD, 0x00);
        if (Waves.Count > 0) Wave(0x02, 0x10);                  // waves 384-511: headers in RAM at 200000h
        Wave(0xF8, Headroom << 3 | Headroom); Wave(0xF9, 0x00);
        for (int bank = 0; bank < 2; bank++)
        {
            for (int r = 0; r < 0x16; r++)
                if (r % 8 < 6) { Fm(bank, 0xE0 + r, 0); Fm(bank, 0x40 + r, 0x3F); Fm(bank, 0x80 + r, 0xFF); }
            for (int c = 0; c < 9; c++) { Fm(bank, 0xB0 + c, 0); Fm(bank, 0xC0 + c, 0x30); }
        }
        Psg(7, 0xBF);
        for (int r = 8; r < 11; r++) Psg(r, 0);
    }

    void Fm(int bank, int reg, int val) { fm[bank << 8 | reg] = val; o.Add(bank << 16 | reg << 8 | val); }
    void Psg(int reg, int val) { psg[reg] = val; o.Add(PortPsg << 16 | reg << 8 | val); }
    void Wave(int reg, int val, bool force = false)
    {
        if (!force && wave[reg] == val) return;
        wave[reg] = val; o.Add(PortWave << 16 | reg << 8 | val);
    }

    // ---- OPNA side --------------------------------------------------------------------------
    void OpnWrite(int port, int reg, int val, Tick t)
    {
        if (port == 0 && reg < 0x10) { SsgWrite(reg, val); return; }
        if (port == 0 && reg >= 0x10 && reg < 0x20) { RhythmWrite(reg, val); return; }
        if (port == 1 && reg <= 0x10) { AdpcmWrite(reg, val, true); return; }
        if (port == 0 && reg == 0x22) { lfo = val & 15; for (int i = 0; i < 6; i++) dirty[i] = true; return; }
        if (port == 0 && reg == 0x26) { if (t != null) t.TimerB = val; return; }
        if (port == 0 && reg == 0x28)
        {
            int c = val & 7;
            if ((c & 3) == 3) return;
            c = (c & 3) + ((c & 4) != 0 ? 3 : 0);
            Ch k = ch[c]; bool on = (val & 0xF0) != 0;
            if (on && !k.key)
            {
                Notes++; k.fit = false; UsesFm = true;
                if (offNow[c]) retrig[c] = true;
            }
            if (!on && k.key) offNow[c] = true;
            k.key = on; dirty[c] = true; return;
        }
        if (reg < 0x30 || reg >= 0xB8) return;
        int n = reg & 3;
        if (n == 3) return;
        n += port * 3; Ch h = ch[n];
        if (reg < 0xA0)
        {
            Op p = h.ops[new[] { 0, 2, 1, 3 }[(reg >> 2) & 3]];
            switch (reg & 0xF0)
            {
                case 0x30: p.dt = (val >> 4) & 7; p.ml = val & 15; break;
                case 0x40: p.tl = val & 127; break;
                case 0x50: p.ks = val >> 6; p.ar = val & 31; break;
                case 0x60: p.am = val >> 7; p.dr = val & 31; break;
                case 0x70: p.sr = val & 31; break;
                case 0x80: p.sl = val >> 4; p.rr = val & 15; break;
            }
        }
        else if (reg < 0xA4) { h.fn = (h.latch & 7) << 8 | val; h.blk = (h.latch >> 3) & 7; }
        else if (reg < 0xA8) h.latch = val;
        else if (reg < 0xB0) return;                // the third channel's operator pitches: not converted
        else if (reg < 0xB4) { h.alg = val & 7; h.fb = (val >> 3) & 7; }
        else { h.L = val >> 7; h.R = (val >> 6) & 1; h.ams = (val >> 4) & 3; h.pms = val & 7; }
        dirty[n] = true;
    }

    // ---- one OPNA FM channel as OPL registers ---------------------------------------------------
    static void OplPitch(int fn, int blk, out int b, out int f)
    {
        double x = fn * FreqK * (1 << blk);
        for (b = 0; b < 8; b++)
        {
            double v = x / (1 << b);
            if (v < 1023.5) { f = (int)(v + 0.5); return; }
        }
        b = 7; f = 1023;
    }

    // OPL attack, decay and release register values and the KSR bit for an OPNA operator at this pitch.
    static void RateFit(Op p, int kc, int kcl, bool keyed, out int ksrOut, out int egt, out int a, out int dd, out int rr)
    {
        int kn = kc >> (3 - p.ks);
        int R(int x) => x == 0 ? 0 : Math.Min(63, 2 * x + kn);
        int Ra = R(p.ar), Rd = R(p.dr), Rs = R(p.sr), Rr = Math.Min(63, 4 * p.rr + 2 + kn);
        double best = -1; int bk = 0, ba = 0, bd = 0, bs = 0, br = 0;
        for (int ksr = 0; ksr < 2; ksr++)
        {
            int k = ksr != 0 ? kcl : kcl >> 2;
            (int, double) Q(int Rn, bool release = false, bool attack = false)
            {
                if (Rn == 0) return (0, 0.0);
                if (attack && Rn >= 62) return (15, 0.0);
                int t = Rn - 6;
                int r = t - k > 0 ? (int)((t - k) / 4.0 + 0.5) : 0;
                if (r < 1) r = release || t - k >= 1 ? 1 : 0;
                r = Math.Min(r, 15);
                if (attack && r == 15) r = 56 + k < 60 ? 14 : 15;
                return (r, r != 0 ? Math.Abs(4 * r + k - t) : 1.0);
            }
            var (qa, ea) = Q(Ra, attack: true); var (qd, ed) = Q(Rd); var (qs, es) = Q(Rs); var (qr, er) = Q(Rr, release: true);
            double err = ea + (p.sl != 0 ? ed : 0) + (p.sr != 0 ? es : 0) + er;
            if (best < 0 || err < best) { best = err; bk = ksr; ba = qa; bd = qd; bs = qs; br = qr; }
        }
        // The OPL has no sustain rate: an operator that has one runs without the sustain bit and
        // with the sustain rate in the release register while its key is on.
        ksrOut = bk; egt = p.sr != 0 ? 0 : 1; a = ba; dd = bd; rr = keyed && p.sr != 0 ? bs : br;
    }

    // An operator's detune at this pitch, in F-number steps of the OPL channel that plays it.
    static double DetSteps(Op p, int fn, int blk)
    {
        if ((p.dt & 3) == 0) return 0.0;
        int kc = blk << 2 | FK[fn >> 7];
        int v = DtTab[p.dt & 3][kc] * ((p.dt & 4) != 0 ? -1 : 1);
        OplPitch(fn, blk, out int b, out _);
        return v * (OpnFs / OplFs) / (1 << b);
    }
    static int St(Op p, Ch k) => (int)Math.Round(DetSteps(p, k.fn, k.blk));

    // At key on: what the envelope rates are fitted for, and whether the note runs as separate
    // 2-operator channels (feedback on more than one pair, or carriers detuned apart).
    static void Decide(Ch k)
    {
        Op S1 = k.ops[0], S2 = k.ops[1], S3 = k.ops[2], S4 = k.ops[3];
        bool Ok(Op[] ops) => ops.All(p => p.ml == 1 || (p.ml != 0 && p.ml % 2 == 0));
        bool pair = false;
        bool apart = !(St(S2, k) == St(S3, k) && St(S3, k) == St(S4, k));
        if (k.alg == 4) pair = St(S2, k) != St(S4, k) || (k.ops.Any(p => p.ml == 14) && !Ok(k.ops));
        else if (k.alg == 5 || k.alg == 6) pair = k.fb != 0 || apart;
        else if (k.alg == 7) pair = true;
        k.ffn = k.fn; k.fblk = k.blk; k.pair = pair; k.fit = true;
    }

    int Build(int c, bool keyed)
    {
        Ch k = ch[c]; int b = c / 3, kk = c % 3, A = kk, B = kk + 3, H = kk + 6;
        d.Clear();
        if (!k.fit) Decide(k);
        bool pair = k.pair;
        int kc = k.fblk << 2 | FK[k.ffn >> 7];
        OplPitch(k.ffn, k.fblk, out int fb2, out int ff2); int kcl = fb2 << 1 | ff2 >> 9;
        OplPitch(k.fn, k.blk, out int blk2, out int fn2);
        int pan = (k.L != 0 ? 0x10 : 0) | (k.R != 0 ? 0x20 : 0);
        bool lfoOn = (lfo & 8) != 0;
        int vib = lfoOn && k.pms != 0 ? 1 : 0;

        void PutOp(int chn, int which, Op p, int tlAdd, int up)
        {
            int r = chn % 3 + 8 * (chn / 3) + 3 * which;
            if (p == null) { d[b << 8 | 0x20 + r] = 0x21; d[b << 8 | 0x40 + r] = 0x3F; d[b << 8 | 0x60 + r] = 0x00; d[b << 8 | 0x80 + r] = 0xFF; return; }
            RateFit(p, kc, Math.Min(15, kcl + 2 * up), keyed, out int ksr, out int egt, out int a, out int dd, out int rr);
            int am = lfoOn && p.am != 0 && k.ams != 0 ? 1 : 0;
            d[b << 8 | 0x20 + r] = am << 7 | vib << 6 | egt << 5 | ksr << 4 | (up != 0 ? p.ml >> 1 : p.ml);
            d[b << 8 | 0x40 + r] = Math.Max(0, Math.Min(63, p.tl + tlAdd));
            d[b << 8 | 0x60 + r] = a << 4 | dd;
            d[b << 8 | 0x80 + r] = p.sl << 4 | rr;
        }
        // The OPL has no multiple 14: the channel plays an octave up with halved multiples when that is exact.
        int OctaveUp(params Op[] ops)
        {
            bool has = false, all = true;
            foreach (Op p in ops)
            {
                if (p == null) continue;
                if (p.ml == 14) has = true;
                if (!(p.ml == 1 || (p.ml != 0 && p.ml % 2 == 0))) all = false;
            }
            return has && all && blk2 < 7 ? 1 : 0;
        }
        int upNow = 0;
        // A 2-operator channel. second: the second half of a 4-operator channel (no pitch or key of its own).
        void Chan(int chn, Op o1, Op o2, int fb, int cnt, bool second = false, int t1 = 0, int t2 = 0, Op tune = null, Op[] group = null)
        {
            if (!second) upNow = OctaveUp(group ?? new[] { o1, o2 });
            int up = upNow;
            PutOp(chn, 0, o1, t1, up); PutOp(chn, 1, o2, t2, up);
            d[b << 8 | 0xC0 + chn] = pan | fb << 1 | cnt;
            if (second) { d[b << 8 | 0xB0 + chn] = 0; return; }
            int f = fn2;
            if (tune != null) f = Math.Max(1, Math.Min(1023, fn2 + (int)Math.Round(DetSteps(tune, k.fn, k.blk))));
            d[b << 8 | 0xA0 + chn] = f & 255;
            d[b << 8 | 0xB0 + chn] = (keyed ? 0x20 : 0) | (blk2 + up) << 2 | f >> 8;
        }
        void Unused(int chn)
        {
            PutOp(chn, 0, null, 0, 0); PutOp(chn, 1, null, 0, 0); d[b << 8 | 0xC0 + chn] = 0; d[b << 8 | 0xB0 + chn] = 0;
        }
        // Algorithms 2 and 3 add two modulators into one operator, which no OPL connection does: the
        // carrier is played twice, once under each branch. The copy under the stronger branch is the
        // louder one, and each branch is raised towards the sum of both.
        void Weights(Op ma, Op mb, double w, out int ca, out int cb, out int qa, out int qb)
        {
            double x = Math.Pow(10, -ma.tl * 0.75 / 20), y = Math.Pow(10, -mb.tl * 0.75 / 20), al = x / (x + y);
            int Steps(double g) => (int)Math.Round(20 * Math.Log10(g) / 0.75);
            ca = Math.Min(48, -Steps(al) - 1); cb = Math.Min(48, -Steps(1 - al) - 1);
            qa = -(int)Math.Round(Steps((x + y) / x) * w); qb = -(int)Math.Round(Steps((x + y) / y) * w);
        }

        Op S1 = k.ops[0], S2 = k.ops[1], S3 = k.ops[2], S4 = k.ops[3];
        int fbk = k.fb, alg = k.alg; bool useH = false;
        if (alg <= 1)
        {
            Chan(A, S1, S2, fbk, 0, group: k.ops); Chan(B, S3, S4, 0, 0, true);                 // 1 -> 2 -> 3 -> 4
        }
        else if (alg == 2)      // (S1 + (S2->S3)) -> S4
        {
            Weights(S3, S1, 1.0, out int ca, out int cb, out int qa, out int qb);
            Chan(A, null, S2, 0, 1, group: new[] { S2, S3, S4 }); Chan(B, S3, S4, 0, 0, true, qa, ca);
            Chan(H, S1, S4, fbk, 0, false, qb, cb); useH = true;
        }
        else if (alg == 3)      // ((S1->S2) + S3) -> S4, without S1's feedback
        {
            Weights(S2, S3, 0.5, out int ca, out int cb, out int qa, out int qb);
            Chan(A, null, S1, 0, 1, group: new[] { S1, S2, S4 }); Chan(B, S2, S4, 0, 0, true, qa, ca);
            Chan(H, S3, S4, 0, 0, false, qb, cb); useH = true;
        }
        else if (alg == 4)      // (S1->S2) + (S3->S4)
        {
            if (pair) { Chan(A, S1, S2, fbk, 0, tune: S2); Chan(B, S3, S4, 0, 0, tune: S4); }
            else { Chan(A, S1, S2, fbk, 0, group: k.ops); Chan(B, S3, S4, 0, 1, true); }
        }
        else if (alg == 5)      // S1 -> S2, S1 -> S3, S1 -> S4
        {
            if (pair) { Chan(A, S1, S2, fbk, 0, tune: S2); Chan(B, S1, S3, fbk, 0, tune: S3); Chan(H, S1, S4, fbk, 0, tune: S4); }
            else { Chan(A, S1, S2, 0, 0, group: new[] { S1, S2, S3 }); Chan(B, S1, S3, 0, 1, true); Chan(H, S1, S4, 0, 0); }
            useH = true;
        }
        else if (alg == 6)      // (S1->S2) + S3 + S4
        {
            if (pair)
            {
                Chan(A, S1, S2, fbk, 0, tune: S2);
                if (St(S3, k) != St(S4, k)) { Chan(B, S3, null, 0, 1, tune: S3); Chan(H, S4, null, 0, 1, tune: S4); useH = true; }
                else Chan(B, S3, S4, 0, 1, tune: S3);
            }
            else { Chan(A, S3, S1, 0, 1, group: k.ops); Chan(B, S2, S4, 0, 1, true); }          // 1 + (2 -> 3) + 4
        }
        else { Chan(A, S1, S2, fbk, 1, tune: S1); Chan(B, S3, S4, 0, 1, tune: S3); }           // four carriers
        if (!useH) Unused(H);
        return pair ? 0 : 1;
    }

    // ---- SSG -> PSG ---------------------------------------------------------------------------
    void SsgWrite(int reg, int val)
    {
        ssg[reg] = val;
        void Put(int r, int x) { if (psg[r] != x) Psg(r, x); }
        if (reg < 6)
        {
            int c = reg >> 1, tp = ssg[c * 2] | (ssg[c * 2 + 1] & 15) << 8;
            int tp2 = tp != 0 ? Math.Min(4095, Math.Max(1, (int)(tp * PsgK + 0.5))) : 0;
            Put(c * 2, tp2 & 255); Put(c * 2 + 1, tp2 >> 8);
        }
        else if (reg == 6) Put(6, (val & 31) != 0 ? Math.Min(31, Math.Max(1, (int)((val & 31) * PsgK + 0.5))) : 0);
        else if (reg == 7) Put(7, (val & 0x3F) | 0x80);
        else if (reg <= 10)
        {
            if ((val & 0x1F) != 0) UsesPsg = true;
            Put(reg, (val & 0x10) != 0 ? 0x10 : Math.Max(0, (val & 15) - Headroom));
        }
        else if (reg <= 12)
        {
            int ep = ssg[11] | ssg[12] << 8;
            int ep2 = ep != 0 ? Math.Min(65535, Math.Max(1, (int)(ep * PsgK + 0.5))) : 0;
            Put(11, ep2 & 255); Put(12, ep2 >> 8);
        }
        else if (reg == 13) Psg(13, val & 15);      // always: writing the shape restarts the envelope
    }

    // ---- ADPCM -> a wave channel playing from RAM ----------------------------------------------
    static readonly int[] AdStep = { 1, 3, 5, 7, 9, 11, 13, 15, -1, -3, -5, -7, -9, -11, -13, -15 };
    static readonly int[] AdScale = { 57, 57, 57, 57, 77, 102, 128, 153, 57, 57, 57, 57, 77, 102, 128, 153 };

    // The sample between the start and stop addresses as a RAM wave (found again when it was made before).
    int WaveFor(bool repeat)
    {
        long key = (long)startAddr << 33 | (long)stopAddr << 1 | (repeat ? 1L : 0L);
        if (waveOf.TryGetValue(key, out int have)) return have;
        int from = (int)(startAddr >> 4), to = (int)(stopAddr >> 4);
        if (to <= from || Waves.Count >= MaxRamWaves) { if (to > from) DroppedSamples++; waveOf[key] = -1; return -1; }
        int n = (to - from) * 2, tail = repeat ? 0 : 4;
        if (n > 65536 - tail) { n = 65536 - tail; LongSamples++; }
        short[] pcm = new short[(n + tail + 1) & ~1];
        int x = 0, step = 127, peak = 1;
        for (int i = 0; i < n; i++)
        {
            int at = (from + (i >> 1)) & 0x3FFFF;
            int nib = (i & 1) == 0 ? ram[at] >> 4 : ram[at] & 15;
            x = Math.Max(-32768, Math.Min(32767, x + AdStep[nib] * step / 8));
            step = Math.Max(127, Math.Min(24576, step * AdScale[nib] / 64));
            pcm[i] = (short)x; peak = Math.Max(peak, Math.Abs(x));
        }
        // Stored as loud as it goes (at most 24 dB up); the channel's level takes the gain back.
        double g = Math.Min(32000.0 / peak, 15.85);
        for (int i = 0; i < n; i++) pcm[i] = (short)Math.Round(pcm[i] * g);
        Waves.Add(new RamWave { Pcm = pcm, Loop = repeat ? 0 : pcm.Length - 1, Gain = (int)Math.Round(2000 * Math.Log10(g)) });
        waveOf[key] = Waves.Count - 1;
        return Waves.Count - 1;
    }

    // How far above total level 0 the playing sample would have to be (dB; negative: it fits).
    double AdpcmNeed() => adWave < 0 || areg[0x0B] == 0 ? -99 : WaveShortfall - adGain / 100.0 + 20 * Math.Log10(areg[0x0B] / 255.0);

    void AdpcmWrite(int reg, int val, bool emit)
    {
        int c = AdpcmChannel;
        switch (reg)
        {
            case 0x00:
                if ((val & 0x80) != 0 && !adPlaying)
                {
                    adPlaying = true; memAddr = startAddr;
                    areg[0] = val;
                    adWave = WaveFor((val & 0x10) != 0);
                    if (adWave >= 0) { adGain = Waves[adWave].Gain; UsesAdpcm = true; }
                    if (emit && adWave >= 0)
                    {
                        if (wave[0x68 + c] > 0 && (wave[0x68 + c] & 0x80) != 0) Wave(0x68 + c, wave[0x68 + c] & 0x7F);
                        AdpcmPitch();
                        Wave(0x08 + c, (FirstRamWave + adWave) & 255);
                        AdpcmLevel();
                        Wave(0x68 + c, 0x80 | AdpcmPan(), true);
                    }
                }
                if ((val & 1) != 0)
                {
                    adPlaying = false;
                    if (emit && wave[0x68 + c] > 0 && (wave[0x68 + c] & 0x80) != 0) Wave(0x68 + c, wave[0x68 + c] & 0x7F);
                }
                areg[0] = val; break;
            case 0x01:
                areg[1] = val;
                if (emit && adPlaying && adWave >= 0) Wave(0x68 + c, 0x80 | AdpcmPan());
                break;
            case 0x02: case 0x03:
                areg[reg] = val; startAddr = (uint)((areg[3] << 8 | areg[2]) << 6);
                if ((areg[0] & 0x40) != 0) memAddr = startAddr;
                break;
            case 0x04: case 0x05:
                areg[reg] = val; stopAddr = (uint)(((areg[5] << 8 | areg[4]) + 1) << 6); break;
            case 0x08:
                if ((areg[0] & 0x60) == 0x60) { ram[(memAddr >> 4) & 0x3FFFF] = (byte)val; memAddr += 16; }
                break;
            case 0x09: case 0x0A:
                areg[reg] = val;
                if (emit && adPlaying && adWave >= 0) AdpcmPitch();
                break;
            case 0x0B:
                areg[reg] = val;
                if (emit && adPlaying && adWave >= 0) { AdpcmLevel(); Wave(0x68 + c, 0x80 | AdpcmPan()); }
                break;
            default: if (reg < areg.Length) areg[reg] = val; break;
        }
    }

    int AdpcmPan()
    {
        if (areg[0x0B] == 0) return 8;                          // level 0: both sides off
        return (areg[1] & 0xC0) switch { 0xC0 => 0, 0x80 => 9, 0x40 => 7, _ => 8 };
    }

    void AdpcmLevel()
    {
        double att = -AdpcmNeed() + 3 * Headroom;
        Wave(0x50 + AdpcmChannel, Math.Max(0, Math.Min(127, (int)Math.Round(att / 0.375))) << 1 | 1);
    }

    // The sample rate is 55466.67 Hz * delta-N / 65536; a wave plays at 44100 Hz * 2^octave * (1024 + F) / 1024.
    void AdpcmPitch()
    {
        int dn = Math.Max(256, areg[0x0A] << 8 | areg[0x09]);
        double r = OpnFs * dn / 65536 / 44100.0; int oct = 0;
        while (r >= 2) { r /= 2; oct++; }
        while (r < 1) { r *= 2; oct--; }
        int fn = (int)Math.Round((r - 1) * 1024);
        if (fn == 1024) { fn = 0; oct++; }
        int c = AdpcmChannel;
        Wave(0x38 + c, ((oct + 1) & 15) << 4 | fn >> 7);
        Wave(0x20 + c, (fn & 127) << 1 | 1);
    }

    // ---- Rhythm -> ROM drum tones ---------------------------------------------------------------
    double RhythmNeed(int i) => DrumShortfall[i] - ((63 - (rreg[0x11] & 63)) + (31 - (rreg[0x18 + i] & 31))) * 0.75;

    void RhythmWrite(int reg, int val)
    {
        if (reg == 0x10)
        {
            for (int i = 0; i < 6; i++)
            {
                if ((val & 1 << i) == 0) continue;
                int c = RhythmChannel + i;
                if (wave[0x68 + c] > 0 && (wave[0x68 + c] & 0x80) != 0) Wave(0x68 + c, wave[0x68 + c] & 0x7F);
                if ((val & 0x80) != 0) continue;                // dump: the drum stops
                UsesRhythm = true;
                Wave(0x20 + c, Drum[i][2]); Wave(0x08 + c, Drum[i][0]); Wave(0x38 + c, Drum[i][1]);
                Wave(0x80 + c, 0); Wave(0x98 + c, Drum[i][3]); Wave(0xB0 + c, Drum[i][4]); Wave(0xC8 + c, Drum[i][5]); Wave(0xE0 + c, 0);
                RhythmLevel(i);
                Wave(0x68 + c, 0x80 | RhythmPan(i), true);
            }
            return;
        }
        rreg[reg] = val;
        for (int i = 0; i < 6; i++)
        {
            int c = RhythmChannel + i;
            if ((reg != 0x11 && reg != 0x18 + i) || wave[0x68 + c] <= 0 || (wave[0x68 + c] & 0x80) == 0) continue;
            RhythmLevel(i); Wave(0x68 + c, 0x80 | RhythmPan(i));
        }
    }

    int RhythmPan(int i) => (rreg[0x18 + i] & 0xC0) switch { 0xC0 => 0, 0x80 => 9, 0x40 => 7, _ => 8 };

    void RhythmLevel(int i)
    {
        double att = -RhythmNeed(i) + 3 * Headroom;
        Wave(0x50 + RhythmChannel + i, Math.Max(0, Math.Min(127, (int)Math.Round(att / 0.375))) << 1 | 1);
    }

    // Before converting: which samples the song plays (so the first tick can say there is a sample
    // block) and how far the FM part has to come down for the loudest ADPCM or drum hit.
    void Scan(List<Tick> ticks)
    {
        double need = 0;
        foreach (Tick t in ticks)
            foreach (int w in t.In)
            {
                int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (port == 1 && reg <= 0x10)
                {
                    AdpcmWrite(reg, val, false);
                    if (adPlaying && (reg == 0x00 || reg == 0x0B)) need = Math.Max(need, AdpcmNeed());
                }
                else if (port == 0 && reg >= 0x10 && reg < 0x20)
                {
                    if (reg != 0x10) { rreg[reg] = val; continue; }
                    if ((val & 0x80) != 0) continue;
                    // The cymbal, hi-hat and tom tones are far quieter than the OPNA's; they do not decide.
                    foreach (int i in new[] { 0, 1, 5 })
                        if ((val & 1 << i) != 0) need = Math.Max(need, RhythmNeed(i));
                }
            }
        Headroom = Math.Max(0, Math.Min(MaxHeadroom, (int)Math.Ceiling(need / 3 - 0.01)));
        Array.Clear(ram); Array.Clear(areg); Array.Clear(rreg);
        for (int i = 0x18; i < 0x1E; i++) rreg[i] = 0xC0;
        memAddr = 0; startAddr = 0; stopAddr = 0x40; adPlaying = false; adWave = -1;
        // The waves stay: the second pass finds them again by their addresses.
    }

    // ---- output -------------------------------------------------------------------------------
    static int Order(int reg) => reg < 0x20 ? -1 : (reg & 0xF0) switch { 0x80 => 0, 0xC0 => 2, 0xA0 => 3, 0xB0 => 4, _ => 1 };

    void Emit(Dictionary<int, int> regs)
    {
        foreach (var kv in regs.OrderBy(kv => Order(kv.Key & 255)).ThenBy(kv => kv.Key))
            if (fm[kv.Key] != kv.Value) Fm(kv.Key >> 8, kv.Key & 255, kv.Value);
    }

    void Globals()
    {
        bool deepV = ch.Any(k => k.pms >= 4), deepA = ch.Any(k => k.ams >= 2);
        Emit(new Dictionary<int, int> { [0x104] = four, [0x0BD] = (deepA ? 0x80 : 0) | (deepV ? 0x40 : 0) });
    }

    void SetFour(int c, int on)
    {
        int bit = 1 << c, was = four;
        four = on != 0 ? four | bit : four & ~bit;
        if (four == was) return;
        // MAME's OPL3 core (this engine's) works out a channel's connection only when its C0h is
        // written, not when the 4-operator bit changes: both are written again. Harmless on the chip.
        int b = c / 3, k = c % 3; fm[b << 8 | 0xC0 + k] = -1; fm[b << 8 | 0xC0 + k + 3] = -1;
    }

    // After all OPNA writes of one tick: bring the OPL to the same state.
    void Flush()
    {
        for (int c = 0; c < 6; c++)
        {
            if (!dirty[c]) continue;
            Ch k = ch[c];
            if (retrig[c] || (offNow[c] && !k.key))
            {
                int f = Build(c, false); Emit(d);                // the true release rates, then key off
                if (!k.key) SetFour(c, f);
            }
            if (k.key || !offNow[c])
            {
                int f = Build(c, k.key);
                SetFour(c, f); Globals(); Emit(d);
            }
        }
        Array.Clear(dirty); Array.Clear(retrig); Array.Clear(offNow);
    }

    int[] Snapshot()
    {
        int[] s = new int[0x200 + 16 + 0x100];
        fm.CopyTo(s, 0); psg.CopyTo(s, 0x200); wave.CopyTo(s, 0x210);
        return s;
    }

    // The writes that take the chips from where the song's end left them to where they were when
    // the repeating part began. Keys stay as they are: a key bit set here would start a note.
    void Restore(int[] s)
    {
        if (s[0x104] != -1 && s[0x104] != fm[0x104])
        {
            Fm(1, 0x04, s[0x104]);
            for (int b = 0; b < 2; b++) for (int c = 0; c < 9; c++) fm[b << 8 | 0xC0 + c] = -1;
        }
        Dictionary<int, int> want = new();
        for (int r = 0; r < 0x200; r++)
        {
            if (s[r] == -1 || r == 0x104) continue;
            int v = s[r];
            if ((r & 0xF0) == 0xB0 && (r & 15) < 9 && fm[r] != -1) v = (v & ~0x20) | (fm[r] & 0x20);
            want[r] = v;
        }
        Emit(want);
        for (int r = 0; r < 13; r++) if (s[0x200 + r] != -1 && s[0x200 + r] != psg[r]) Psg(r, s[0x200 + r]);
        for (int r = 0x08; r < 0x100; r++)
        {
            int v = s[0x210 + r];
            if (v == -1 || (r >= 0x08 && r < 0x20)) continue;   // a wave number written again would reload the tone
            if (r >= 0x68 && r < 0x80 && wave[r] != -1) v = (v & 0x7F) | (wave[r] & 0x80);
            Wave(r, v);
        }
    }

    // ---- the OPNA log (the engine's VGM export) as ticks -------------------------------------------
    // The driver runs once per Timer-B period and every write carries the sample it happened at.
    public static List<Tick> ReadLog(byte[] vgm, out int loopTick, out int endTicks)
    {
        List<Tick> ticks = new(); loopTick = -1; endTicks = 1;
        int total = BitConverter.ToInt32(vgm, 0x18), loopOff = BitConverter.ToInt32(vgm, 0x1C), gd3 = BitConverter.ToInt32(vgm, 0x14);
        int end = gd3 != 0 ? 0x14 + gd3 : vgm.Length, lo = loopOff != 0 ? 0x1C + loopOff : -1;
        int p = 0x34 + BitConverter.ToInt32(vgm, 0x34);
        long t = 0, last = 0, loopT = -1; int nb = 0; Tick cur = null;
        double Period() => (256 - nb) * 2304.0 / 7987200 * 44100;
        while (p < end)
        {
            if (p == lo) loopT = t;
            int c = vgm[p];
            if (c == 0x56 || c == 0x57)
            {
                if (cur == null || t != last)
                {
                    int gap = cur == null ? 0 : Math.Max(1, (int)Math.Round((t - last) / Period()));
                    if (loopT >= 0 && loopTick < 0) loopTick = ticks.Count;
                    for (int i = 1; i < gap; i++) ticks.Add(new Tick());
                    cur = new Tick(); ticks.Add(cur); last = t;
                }
                cur.In.Add((c - 0x56) << 16 | vgm[p + 1] << 8 | vgm[p + 2]);
                if (c == 0x56 && vgm[p + 1] == 0x26) nb = vgm[p + 2];
                p += 3;
            }
            else if ((c >= 0x51 && c <= 0x5F) || (c >= 0xA0 && c <= 0xBF)) p += 3;
            else if (c >= 0xC0 && c <= 0xDF) p += 4;
            else if (c == 0x61) { t += BitConverter.ToUInt16(vgm, p + 1); p += 3; }
            else if (c == 0x62) { t += 735; p++; }
            else if (c == 0x63) { t += 882; p++; }
            else if (c >= 0x70 && c <= 0x7F) { t += c - 0x6F; p++; }
            else if (c == 0x66) break;
            else if (c == 0x67) p += 7 + BitConverter.ToInt32(vgm, p + 3);
            else break;
        }
        if (cur != null) endTicks = Math.Max(1, (int)Math.Round((total - last) / Period()));
        if (loopTick >= ticks.Count) loopTick = -1;
        return ticks;
    }
}
