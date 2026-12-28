namespace MucPlayground;

// What `#opl4` does to a song: the chips' register writes, tick by tick, become writes for
// an OPL4 (YMF278B) and the MSX's own PSG and SCC.
//
//   YM2608 FM 1-6 -> OPL4 FM. Each channel has one 4-operator channel (two 2-operator channels,
//                    which can also run as a plain pair) and, while one is free, one of the six
//                    remaining 2-operator channels.
//   YM2608 SSG    -> the MSX PSG, periods rescaled for its clock.
//   YM2608 ADPCM  -> an OPL4 wave channel playing the sample from the OPL4's RAM (the sample block).
//   YM2608 rhythm -> six OPL4 wave channels playing drum tones of the OPL4's ROM.
//   MSX-MUSIC     -> OPL4 FM: one 2-operator channel each, its rhythm on the OPL's own rhythm mode.
//   MSX PSG, SCC  -> as they are. (There is one PSG: a song's MSX PSG parts are left out when
//                    it has YM2608 SSG parts.)
//
// The numbers below were measured in the emulators this engine plays with (fmgen's OPNA, MAME's
// YMF262 inside the YMF278B): the same total level and feedback values sound the same, an OPL
// envelope rate 4*reg+ksr runs like the OPNA's 2*reg+ksr minus 6, and the OPL4's FM part runs at
// 33868800/684 Hz.
public sealed class Opl4Converter
{
    // One driver tick: the writes that happened in it (source << 16 | register << 8 | value).
    // Sources: 0, 1 the YM2608's ports, 2 the YM2413, 3 the MSX PSG, 4-9 the SCC (VGM ports 0-5).
    public sealed class Tick
    {
        public List<int> In = new();
        public List<int> Out = new();       // stream port << 16 | register << 8 | value
        public double Period = -1;
        public long At;                 // the sample (44100 Hz) the tick's writes happened at          // seconds a tick lasts from this tick on, when it changed
    }

    public const int PortFm0 = 0, PortFm1 = 1, PortWave = 2, PortPsg = 3, PortScc = 7;
    public const double TimerBUnit = 2304.0 / 7987200;         // the YM2608's Timer B counts in steps of 288.46 us
    public const double VsyncPeriod = 228.0 * 262 / 3579545;   // songs for the MSX's own chips run once per frame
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
    public const double WaveShortfall = 11.45;
    const int MaxHeadroom = 3;
    // The ROM drum tones (wave number, pitch registers 38h and 20h, envelope registers 98h, B0h,
    // C8h as the YRW801's tone table has them) and how much louder than total level 0 each would
    // have to be to match the OPNA's rhythm sound at full level (by the first 100 ms of a hit, less
    // 3 dB because the ROM's drums ring two to three times as long).
    public static readonly int[][] Drum =
    {
        new[] { 0x11, 0xF6, 0x5E, 0xF0, 0x00, 0x06 },   // bass drum
        new[] { 0xD1, 0xF5, 0xEA, 0xF0, 0x05, 0x05 },   // snare drum
        new[] { 0x31, 0xF6, 0x88, 0xF0, 0x05, 0x05 },   // top cymbal
        new[] { 0x79, 0x10, 0x0E, 0xF5, 0x19, 0x09 },   // hi-hat
        new[] { 0xC7, 0x02, 0x62, 0xF6, 0x17, 0x07 },   // tom
        new[] { 0xD2, 0xF6, 0x98, 0xF0, 0x00, 0x06 },   // rim shot
    };
    public static readonly double[] DrumShortfall = { 3.1, -1.5, 9.8, 18.8, 13.3, 3.5 };

    sealed class Op { public int dt, ml, tl = 127, ks, ar, am, dr, sr, sl, rr; }
    sealed class Ch
    {
        public int fn, blk, latch, alg, fb, L = 1, R = 1, ams, pms;
        public bool key, fit, pair;
        public int ffn, fblk;
        public Op[] ops = { new(), new(), new(), new() };
        // The third channel's special mode, in which each operator has a pitch and a key of its own
        // (S1, S2, S3; S4's pitch is the channel's): what plays them, set at key on (Split).
        public bool mode, split;
        public int keys, fresh;
        public readonly int[] xfn = new int[4], xblk = new int[4], xlatch = new int[4], xffn = new int[4], xfblk = new int[4];
    }

    readonly Ch[] ch = { new(), new(), new(), new(), new(), new() };
    int lfo, four;
    readonly int[] fm = new int[0x200];             // what the OPL4's FM registers hold (-1: not written yet)
    readonly int[] psg = new int[16];
    readonly int[] wave = new int[0x100];
    readonly int[] ssg = new int[16];
    readonly bool[] dirty = new bool[6], retrig = new bool[6], offNow = new bool[6];
    // The song plays the third channel's operators at pitches or with keys of their own, and those of
    // them (bits: S1 S2 S3 S4) that went off, or off and on again, in this tick.
    // apart: its carriers of algorithm 7 that differ (1: S1 and S2, 2: S3 and S4).
    bool splits;
    int apart;
    int offOps, retrigOps;
    readonly Dictionary<int, int> d = new();        // one channel as registers: bank << 8 | register -> value
    List<int> o;                                    // the tick being written

    // ADPCM
    readonly byte[] ram = new byte[0x40000];
    readonly int[] areg = new int[0x11];
    uint memAddr, startAddr, stopAddr = 0x40;
    bool adPlaying;
    int adWave = -1, adGain;                        // the playing sample's wave and the gain it was stored with (0.01 dB)
    readonly Dictionary<long, int> waveOf = new();  // start, stop, repeat -> index into Waves
    // Noise: the ADPCM's own rounding noise in the stored wave (mean square, in the units of Pcm).
    // Bits: 0 as #opl4bits says (the YM2608's ADPCM made into 8 or 12 bits), 8 or 16 as given (a
    // #opl4wav file). Env: the header's five envelope bytes (registers 80h, 98h, B0h, C8h, E0h),
    // or null for those of a converted sample.
    public sealed class RamWave { public short[] Pcm; public int Loop; public int Gain; public double Noise; public double Rate = 1; public int Bits; public byte[] Env; }
    public readonly List<RamWave> Waves = new();
    // Rhythm
    readonly int[] rreg = new int[0x20];
    int rkey;

    // MSX-MUSIC (YM2413)
    readonly int[] lreg = new int[0x40];
    // The OPL4 FM channels (1-18, as the channel view numbers them) the YM2413 plays on (7-9: its rhythm).
    public string OpllChannels => string.Join(" ", oplOf.Where(x => x >= 0).Select(x => (x >> 4) * 9 + (x & 15) + 1).Concat(opllRhythm ? new[] { 7, 8, 9 } : new int[0]).OrderBy(x => x));
    readonly int[] oplOf = { -1, -1, -1, -1, -1, -1, -1, -1, -1 };  // its channel -> bank << 4 | OPL channel
    bool opllRhythm;
    // What the song uses (found before converting): which chips' channels need an OPL channel.
    readonly bool[] usedFm = new bool[6], usedOpll = new bool[9], hasH = new bool[6];
    // The song's parts and the OPL4's channels they play on, as the parts are named on the page: the
    // YM2608's A B C H I J, G and K, and the MSX-MUSIC's MSXA-MSXC, MSXH-MSXJ and MSXG.
    internal List<ChannelScope.Opl4Row> ScopeRows()
    {
        List<ChannelScope.Opl4Row> rows = new();
        int[] none = Array.Empty<int>();
        for (int c = 0; c < 6; c++)
        {
            int k = c / 3 * 9 + c % 3;
            if (usedFm[c]) rows.Add(new("ABCHIJ"[c].ToString(), "OPL3", hasH[c] ? new[] { k, k + 3, k + 6 } : new[] { k, k + 3 }, none));
        }
        for (int j = 0; j < 9; j++) if (oplOf[j] >= 0) rows.Add(new(j < 6 ? "MSX" + "ABCHIJ"[j] : "MSXG" + (j - 5), "OPL3", new[] { (oplOf[j] >> 4) * 9 + (oplOf[j] & 15) }, none));
        if (opllRhythm) rows.Add(new("MSXG", "DRUM", new[] { 6, 7, 8 }, none));
        if (UsesRhythm) rows.Add(new("G", "RHY", none, Enumerable.Range(RhythmChannel, 6).ToArray()));
        if (UsesAdpcm) rows.Add(new("K", "ADPCM", none, new[] { AdpcmChannel }));
        return rows;
    }
    public bool SsgOnPsg => ssgPlays;
    readonly bool[] lkey = new bool[9];
    readonly int[] needH = new int[6], scanAlg = new int[6];        // how much a channel's voices want its helper: 0, 1, 2
    bool nativePsg, ssgPlays;
    readonly int[] npsg = new int[16];
    readonly int[] scc = new int[0x100];

    public int Headroom { get; private set; }       // FM mixed down by this many 3 dB steps

    // OPL4 MML's rows that play YM2608 voices (Opl4Mml.cs): only the FM part is converted, and the
    // chip is set up by the song's other rows. NoHelper: the 2-operator channel beside YM2608
    // channel c (0-5: A B C H I J) is a row of the song's own.
    public bool FmOnly;
    public readonly bool[] NoHelper = new bool[6];
    public bool Plays(int c) => usedFm[c];
    public bool HasHelper(int c) => hasH[c];
    public bool LostHelper(int c) => usedFm[c] && needH[c] == 2 && !hasH[c];

    // ---- the balance of the chips ------------------------------------------------------------
    // The stream is to sound as the page plays the song, and the page plays a song's chips at
    // the levels of chip-levels.js (ChipLevels): the YM2608's SSG 6 dB under its FM, and the
    // MSX's own chips 10 dB down in a song that also plays the YM2608. The stream's chips have
    // no such rule (it plays on an OPL4, a PSG and an SCC), so the levels go into what is
    // written: how far the PSG (the SSG parts, or the MSX's PSG parts), the SCC and the YM2413
    // stand under the YM2608's FM there, in dB.
    // Besides, the YM2608's FM, converted, comes out 3 dB under the PSG and the SCC, register
    // for register (measured on 13 songs of Samples/Muc, each part against the original's:
    // SCC 2.0 to 3.7 dB, MSX PSG 3.0 and 3.1, SSG 2.9 to 3.9 and one 5.4), and the wave
    // channels are set against that FM: in a song with a YM2608 the PSG, the SCC and the
    // YM2413 come down by that as well.
    const double FmUnder = 3.0;
    // The song plays a YM2608 (its chip list has one).
    public bool Opna;
    double ssgDown, psgDown, sccDown, opllDown;     // dB, for this song
    public string Balance { get; private set; } = "";
    void SetBalance()
    {
        if (!Opna) return;
        var playing = new[] { MDSound.MDSound.enmInstrumentType.YM2608, MDSound.MDSound.enmInstrumentType.YM2413,
            MDSound.MDSound.enmInstrumentType.AY8910, MDSound.MDSound.enmInstrumentType.K051649 };
        double L(MDSound.MDSound.enmInstrumentType kind, string part = "") => ChipLevels.Level(kind, part, playing) / 2.0;
        double opna = L(MDSound.MDSound.enmInstrumentType.YM2608), fm = opna + L(MDSound.MDSound.enmInstrumentType.YM2608, "FM");
        double Down(double level) => Math.Max(0, fm - level + FmUnder);
        ssgDown = Down(opna + L(MDSound.MDSound.enmInstrumentType.YM2608, "SSG"));
        psgDown = Down(L(MDSound.MDSound.enmInstrumentType.AY8910));
        sccDown = Down(L(MDSound.MDSound.enmInstrumentType.K051649));
        opllDown = Down(L(MDSound.MDSound.enmInstrumentType.YM2413));
        bool psgPlays = nativePsg || ssgPlays, opllPlays = opllRhythm || usedOpll.Any(x => x);
        if (!usedFm.Any(x => x) && !wavePlays)
        {
            // Nothing of the YM2608's FM, rhythm or ADPCM to stand under: only the levels between
            // the chips that do play count, and the loudest of them is written as it is.
            double least = new[] { psgPlays ? nativePsg ? psgDown : ssgDown : 99, sccPlays ? sccDown : 99, opllPlays ? opllDown : 99 }.Min();
            if (least == 99) least = 0;
            ssgDown = Math.Max(0, ssgDown - least); psgDown = Math.Max(0, psgDown - least);
            sccDown = Math.Max(0, sccDown - least); opllDown = Math.Max(0, opllDown - least);
        }
        var said = new List<string>();
        if (psgPlays && (nativePsg ? psgDown : ssgDown) > 0) said.Add($"PSG -{(nativePsg ? psgDown : ssgDown):0.#} dB");
        if (sccPlays && sccDown > 0) said.Add($"SCC -{sccDown:0.#} dB");
        if (opllPlays && opllDown > 0) said.Add($"MSX-MUSIC -{opllDown:0.#} dB");
        Balance = string.Join(", ", said);
    }
    bool sccPlays, wavePlays;
    // A PSG volume register, `down` dB quieter (3 dB a step); a channel on the hardware envelope
    // cannot be turned down, and one that sounds does not fall silent.
    internal static int PsgDown(int val, double down)
    {
        if ((val & 0x10) != 0) return 0x10;
        int v = val & 15;
        return v == 0 ? 0 : Math.Max(1, v - (int)Math.Round(down / 3));
    }
    // The SCC: its volume has 15 linear steps, too few to turn it down by much, so the waveforms
    // are written smaller instead (their 8 bits leave room), and only what is beyond 24 dB goes
    // to the volume.
    const double SccWaveDown = 24;
    // A stream register of the SCC (00h-9Fh waveforms, AAh-AEh volumes), `down` dB quieter.
    internal static int SccLevel(int reg, int val, double down)
    {
        if (reg >= 0xAA && reg <= 0xAE)
        {
            val &= 15;
            return val == 0 ? 0 : Math.Max(1, (int)(val * Math.Pow(10, -Math.Max(0, down - SccWaveDown) / 20.0) + 0.5));
        }
        return reg < 0xA0 ? (int)Math.Round((sbyte)val * Math.Pow(10, -Math.Min(down, SccWaveDown) / 20.0)) & 255 : val;
    }
    double SccDown => 3 * Headroom + sccDown;
    public bool UsesFm, UsesPsg, UsesAdpcm, UsesRhythm, UsesScc, UsesOpll;
    public int Notes, DroppedSamples, LongSamples, DroppedPsgNotes, DroppedOpll, LostHelpers;

    public Opl4Converter()
    {
        Array.Fill(fm, -1); Array.Fill(psg, -1); Array.Fill(wave, -1); Array.Fill(scc, -1);
        for (int i = 0x18; i < 0x1E; i++) rreg[i] = 0xC0;
    }

    // ---- the whole song ---------------------------------------------------------------------
    // loopTick: the first tick of the part that repeats (-1: the song ends). The writes that put
    // the chips back to their state at that point are returned for the end of the stream.
    public string Place = "";    // where Run is, for the message of an exception (Opl4Mub.Build)

    public List<int> Run(List<Tick> ticks, int loopTick)
    {
        Scan(ticks);
        int[] atLoop = null;
        for (int i = 0; i < ticks.Count; i++)
        {
            if (i == loopTick) atLoop = Snapshot();
            Tick t = ticks[i]; o = t.Out;
            Place = $"tick {i} ({t.At / 44100.0:0.00} s)";
            if (i == 0) Setup();
            foreach (int w in t.In)
            {
                int src = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (src < 2) { if ((Mute & 1) == 0 || (src == 0 && reg == 0x26)) OpnWrite(src, reg, val, t); }
                else if (src == 2) { if ((Mute & 2) == 0) OpllWrite(reg, val); }
                else if (src == 3) { if ((Mute & 4) == 0) PsgWrite(reg, val); }
                else if ((Mute & 8) == 0) SccWrite(src - 4, reg, val);
            }
            Flush();
        }
        o = new List<int>();
        if (atLoop != null) Restore(atLoop);
        // The PSG and the SCC are written only when they sound: their header bits (chips 2, 5) then
        // say whether the stream writes to them at all, and a song that only sets one up stays off it.
        bool Silent(int w) => (w >> 16) switch { PortPsg => !UsesPsg, PortScc => !UsesScc, _ => false };
        foreach (Tick t in ticks) t.Out.RemoveAll(Silent);
        o.RemoveAll(Silent);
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
        if (FmOnly) o.Clear();      // the registers hold these values: the song's own first tick wrote them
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
        if (port == 0 && reg < 0x10)
        {
            if (!nativePsg) SsgWrite(reg, val); else ssg[reg] = val;
            return;
        }
        if (port == 0 && reg >= 0x10 && reg < 0x20) { RhythmWrite(reg, val); return; }
        if (port == 1 && reg <= 0x10) { AdpcmWrite(reg, val, true); return; }
        if (port == 0 && reg == 0x22) { lfo = val & 15; for (int i = 0; i < 6; i++) dirty[i] = true; return; }
        if (port == 0 && reg == 0x26) { if (t != null) t.Period = (256 - val) * TimerBUnit; return; }
        if (port == 0 && reg == 0x27) { ch[2].mode = (val & 0xC0) != 0; return; }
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
            if (c == 2)
            {
                int keys = val >> 4, now = keys & ~k.keys;
                offOps |= k.keys & ~keys; retrigOps |= now & offOps; k.fresh |= now; k.keys = keys;
                if (now != 0 && splits && k.mode) k.fit = false;
            }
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
        else if (reg < 0xB0)                        // the third channel's operator pitches: A8h S3, A9h S1, AAh S2
        {
            if (port != 0) return;
            n = 2; h = ch[2]; int i = (reg & 3) switch { 0 => 2, 1 => 0, _ => 1 };
            if (reg >= 0xAC) { h.xlatch[i] = val; return; }
            h.xfn[i] = (h.xlatch[i] & 7) << 8 | val; h.xblk[i] = (h.xlatch[i] >> 3) & 7;
            if (!splits) return;
        }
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
        // A decay slower than the OPL's slowest (2.4 dB/s at rate 4) that comes to its sustain level (3 dB a
        // step) within 8 s takes that one: with 0 the operator would stay at its top for good, and the sustain
        // rate, which goes on from the sustain level, would never start.
        bool arrives = p.sl != 0 && Rd >= 2 && 3 * (p.sl == 15 ? 31 : p.sl) <= 8 * 2.4 * Math.Pow(2, (Rd - 6 - 4) / 4.0);
        double best = -1; int bk = 0, ba = 0, bd = 0, bs = 0, br = 0;
        for (int ksr = 0; ksr < 2; ksr++)
        {
            int k = ksr != 0 ? kcl : kcl >> 2;
            (int, double) Q(int Rn, bool release = false, bool attack = false, bool ends = false)
            {
                if (Rn == 0) return (0, 0.0);
                if (attack && Rn >= 62) return (15, 0.0);
                int t = Rn - 6;
                int r = t - k > 0 ? (int)((t - k) / 4.0 + 0.5) : 0;
                // (an attack slower than the OPL's slowest takes that one: with 0 the note would never sound)
                if (r < 1) r = release || (attack && Rn >= 2) || ends || t - k >= 1 ? 1 : 0;
                r = Math.Min(r, 15);
                if (attack && r == 15) r = 56 + k < 60 ? 14 : 15;
                // 0 stops the envelope: it is as far off as the rate it replaces is fast, so a slow decay
                // is kept with the other KSR value when that one has a rate for it.
                return (r, r != 0 ? Math.Abs(4 * r + k - t) : Math.Max(1.0, t));
            }
            var (qa, ea) = Q(Ra, attack: true); var (qd, ed) = Q(Rd, ends: arrives); var (qs, es) = Q(Rs); var (qr, er) = Q(Rr, release: true);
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
    void Decide(Ch k)
    {
        k.xfn[3] = k.fn; k.xblk[3] = k.blk;
        if (k.mode && splits)
        {
            // Its first two operators and its last two are 2-operator channels with a pitch and a key
            // each (algorithms 4 to 7), or all four one channel at S4's pitch (0 to 3).
            for (int i = 0; i < 4; i++)
                if ((k.fresh >> i & 1) != 0 || !k.split) { k.xffn[i] = k.xfn[i]; k.xfblk[i] = k.xblk[i]; }
            k.ffn = k.xffn[3]; k.fblk = k.xfblk[3]; k.fresh = 0; k.split = true; k.pair = k.alg >= 4; k.fit = true;
            return;
        }
        k.fresh = 0; k.split = false;
        Op S1 = k.ops[0], S2 = k.ops[1], S3 = k.ops[2], S4 = k.ops[3];
        bool Ok(Op[] ops) => ops.All(p => p.ml == 1 || (p.ml != 0 && p.ml % 2 == 0));
        bool pair = false;
        bool apart = !(St(S2, k) == St(S3, k) && St(S3, k) == St(S4, k));
        if (k.alg == 4) pair = St(S2, k) != St(S4, k) || (k.ops.Any(p => p.ml == 14) && !Ok(k.ops));
        else if (k.alg == 5 || k.alg == 6) pair = k.fb != 0 || apart;
        else if (k.alg == 7) pair = true;
        k.ffn = k.fn; k.fblk = k.blk; k.pair = pair; k.fit = true;
    }

    // An operator's multiple for the OPL when the channel plays at another pitch than the operator's
    // own (the third channel's special mode): the nearest the OPL has (0 is a half; no 11, 13, 14).
    static int Multiple(int ml, double ratio)
    {
        if (Math.Abs(ratio - 1) < 0.03) return ml;
        double want = Math.Log((ml == 0 ? 0.5 : ml) * ratio); int best = 0;
        foreach (int m in new[] { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15 })
            if (Math.Abs(Math.Log(m == 0 ? 0.5 : m) - want) < Math.Abs(Math.Log(best == 0 ? 0.5 : best) - want)) best = m;
        return best;
    }

    // keys: which operators' keys are on (0 or 15 but for a split channel).
    int Build(int c, int keys)
    {
        Ch k = ch[c]; int b = c / 3, kk = c % 3, A = kk, B = kk + 3, H = kk + 6;
        d.Clear();
        if (!k.fit) Decide(k);
        bool pair = k.pair;
        int kc = k.fblk << 2 | FK[k.ffn >> 7];
        OplPitch(k.ffn, k.fblk, out int fb2, out int ff2); int kcl = fb2 << 1 | ff2 >> 9;
        int fnc = k.fn, blkc = k.blk;           // the pitch and the key of the OPL channel being set up
        bool split = k.split, keyed = split ? (keys & 8) != 0 : keys != 0;
        if (split) { k.xfn[3] = k.fn; k.xblk[3] = k.blk; }
        OplPitch(fnc, blkc, out int blk2, out int fn2);
        int pan = (k.L != 0 ? 0x10 : 0) | (k.R != 0 ? 0x20 : 0);
        bool lfoOn = (lfo & 8) != 0;
        int vib = lfoOn && k.pms != 0 ? 1 : 0;

        void PutOp(int chn, int which, Op p, int tlAdd, int up)
        {
            int r = chn % 3 + 8 * (chn / 3) + 3 * which;
            if (p == null) { d[b << 8 | 0x20 + r] = 0x21; d[b << 8 | 0x40 + r] = 0x3F; d[b << 8 | 0x60 + r] = 0x00; d[b << 8 | 0x80 + r] = 0xFF; return; }
            int ml = up != 0 ? p.ml >> 1 : p.ml, opKc = kc;
            if (split)
            {
                int i = Array.IndexOf(k.ops, p);
                opKc = k.xfblk[i] << 2 | FK[k.xffn[i] >> 7];
                ml = Multiple(ml, k.xfn[i] * Math.Pow(2, k.xblk[i]) / Math.Max(1, fnc * Math.Pow(2, blkc)));
            }
            RateFit(p, opKc, Math.Min(15, kcl + 2 * up), keyed, out int ksr, out int egt, out int a, out int dd, out int rr);
            int am = lfoOn && p.am != 0 && k.ams != 0 ? 1 : 0;
            d[b << 8 | 0x20 + r] = am << 7 | vib << 6 | egt << 5 | ksr << 4 | ml;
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
            if (split && !second && tune != null)
            {
                int i = Array.IndexOf(k.ops, tune), on = 0;
                for (int j = 0; j < 4; j++) if ((k.ops[j] == o2 || (cnt != 0 && k.ops[j] == o1)) && (keys >> j & 1) != 0) on = 1;
                fnc = k.xfn[i]; blkc = k.xblk[i]; keyed = on != 0;
                OplPitch(fnc, blkc, out blk2, out fn2);
                OplPitch(k.xffn[i], k.xfblk[i], out int xb, out int xf); kcl = xb << 1 | xf >> 9;
            }
            if (!second) upNow = OctaveUp(group ?? new[] { o1, o2 });
            int up = upNow;
            PutOp(chn, 0, o1, t1, up); PutOp(chn, 1, o2, t2, up);
            if (split && !second && cnt != 0 && tune != null && tune == o1 && o2 != null)
            {
                // Two carriers in one channel: the second is left out while the note is not its own too.
                int i = Array.IndexOf(k.ops, o1), j = Array.IndexOf(k.ops, o2);
                double ratio = k.xfn[j] * Math.Pow(2, k.xblk[j]) / Math.Max(1, k.xfn[i] * Math.Pow(2, k.xblk[i]));
                int mul = Multiple(o2.ml, ratio); double off = (mul == 0 ? 0.5 : mul) / ((o2.ml == 0 ? 0.5 : o2.ml) * ratio);
                int s1 = keys >> i & 1, s2 = keys >> j & 1;
                if (s2 == 0 && s1 != 0 || s2 != 0 && s1 != 0 && Math.Abs(off - 1) > 0.03) d[b << 8 | 0x43 + chn % 3 + 8 * (chn / 3)] = 0x3F;
                if (s1 == 0 && s2 != 0) d[b << 8 | 0x40 + chn % 3 + 8 * (chn / 3)] = 0x3F;
            }
            d[b << 8 | 0xC0 + chn] = pan | fb << 1 | cnt;
            if (second) { d[b << 8 | 0xB0 + chn] = 0; return; }
            int f = fn2;
            if (tune != null) f = Math.Max(1, Math.Min(1023, fn2 + (int)Math.Round(DetSteps(tune, fnc, blkc))));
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
        int fbk = k.fb, alg = k.alg; bool useH = false, hp = hasH[c];
        if (alg <= 1 || (alg <= 3 && !hp))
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
            // Without a third channel: two carriers that differ only in level sound as one, louder;
            // if there are none such the quietest carrier is left out.
            Op c1 = S2, c2 = S3; int t1 = 0, t2 = 0;
            if (!hp)
            {
                Op[] cs = { S2, S3, S4 };
                bool Same(Op x, Op y) => x.ml == y.ml && x.dt == y.dt && x.ks == y.ks && x.ar == y.ar && x.dr == y.dr && x.sr == y.sr && x.sl == y.sl && x.rr == y.rr && x.am == y.am;
                int Sum(Op x, Op y) => -(int)Math.Round(20 * Math.Log10(1 + Math.Pow(10, -(y.tl - x.tl) * 0.75 / 20)) / 0.75);
                int i = 0, j = 1;
                if (Same(S2, S3)) { i = 0; j = 1; } else if (Same(S2, S4)) { i = 0; j = 2; } else if (Same(S3, S4)) { i = 1; j = 2; } else i = -1;
                if (i >= 0)
                {
                    Op loud = cs[i].tl <= cs[j].tl ? cs[i] : cs[j], other = cs[3 - i - j];
                    c1 = loud; c2 = other; t1 = Sum(loud, loud == cs[i] ? cs[j] : cs[i]);
                }
                else
                {
                    Op quiet = S4.tl >= S3.tl && S4.tl >= S2.tl ? S4 : S3.tl >= S2.tl ? S3 : S2;
                    c1 = quiet == S2 ? S3 : S2; c2 = quiet == S4 ? S3 : S4; if (c1 == c2) c2 = S4;
                }
            }
            if (pair) { Chan(A, S1, c1, fbk, 0, t2: t1, tune: c1); Chan(B, S1, c2, fbk, 0, t2: t2, tune: c2); if (hp) Chan(H, S1, S4, fbk, 0, tune: S4); }
            else { Chan(A, S1, c1, 0, 0, t2: t1, group: new[] { S1, c1, c2 }); Chan(B, S1, c2, 0, 1, true, t2: t2); if (hp) Chan(H, S1, S4, 0, 0); }
            useH = hp;
        }
        else if (alg == 6)      // (S1->S2) + S3 + S4
        {
            if (pair)
            {
                Chan(A, S1, S2, fbk, 0, tune: S2);
                if (hp && (split || St(S3, k) != St(S4, k))) { Chan(B, S3, null, 0, 1, tune: S3); Chan(H, S4, null, 0, 1, tune: S4); useH = true; }
                else Chan(B, S3, S4, 0, 1, tune: S3);
            }
            else { Chan(A, S3, S1, 0, 1, group: k.ops); Chan(B, S2, S4, 0, 1, true); }          // 1 + (2 -> 3) + 4
        }
        else if (split && hp && apart != 0)     // four carriers at pitches of their own: one more channel
        {
            Chan(A, S1, (apart & 1) != 0 ? null : S2, fbk, 1, tune: S1); Chan(B, S3, apart == 2 ? null : S4, 0, 1, tune: S3);
            Chan(H, apart == 2 ? S4 : S2, null, 0, 1, tune: apart == 2 ? S4 : S2); useH = true;
        }
        else { Chan(A, S1, S2, fbk, 1, tune: S1); Chan(B, S3, S4, 0, 1, tune: S3); }           // four carriers
        if (hp && !useH) Unused(H);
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
            Put(reg, PsgDown(val, 3 * Headroom + ssgDown));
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
        RamWave made = AdpcmWave(ram, from, to, repeat, 0x3FFFF);
        if (made.Rate != 1) LongSamples++;
        Waves.Add(made);
        waveOf[key] = Waves.Count - 1;
        return Waves.Count - 1;
    }

    // The YM2608's ADPCM between two byte addresses of ram as a RAM wave (also for the ADPB row
    // of an OPL4 MML song, Opl4Mml.cs).
    public static RamWave AdpcmWave(byte[] ram, int from, int to, bool repeat, int mask)
    {
        int n = (to - from) * 2, tail = repeat ? 0 : 4;
        double[] s = new double[n];
        int x = 0, step = 127;
        double steps = 0;
        for (int i = 0; i < n; i++)
        {
            int at = (from + (i >> 1)) & mask;
            int data = at < ram.Length ? ram[at] : 0;
            int nib = (i & 1) == 0 ? data >> 4 : data & 15;
            steps += (double)step * step;
            x = Math.Max(-32768, Math.Min(32767, x + AdStep[nib] * step / 8));
            step = Math.Max(127, Math.Min(24576, step * AdScale[nib] / 64));
            s[i] = x;
        }
        // The ADPCM steps by step / 4 (the difference is an odd number of step / 8): its rounding
        // noise is about (step / 4)^2 / 12.
        double noise = n > 0 ? steps / n / 16 / 12 : 0;
        // A wave holds at most MaxWaveSamples (its last sample at most 65534: at 65535 the OPL4's
        // 16-bit position runs over to 0 before it meets the end and the wave starts again).
        // A longer sample is made into fewer samples that play faster, so it is all there.
        double rate = 1;
        int fit = MaxWaveSamples - 1 - tail;
        if (n > fit) { rate = (double)fit / n; s = Resample(s, fit, repeat); n = fit; noise *= rate; }
        short[] pcm = new short[(n + tail + 1) & ~1];
        double peak = 1;
        for (int i = 0; i < n; i++) peak = Math.Max(peak, Math.Abs(s[i]));
        // Stored as loud as it goes (at most 24 dB up); the channel's level takes the gain back.
        double g = Math.Min(32000.0 / peak, 15.85);
        for (int i = 0; i < n; i++) pcm[i] = (short)Math.Max(-32768, Math.Min(32767, Math.Round(s[i] * g)));
        return new RamWave { Pcm = pcm, Loop = repeat ? 0 : pcm.Length - 1, Gain = (int)Math.Round(2000 * Math.Log10(g)), Noise = noise * g * g, Rate = rate };
    }

    // The most samples a RAM wave has (even, for the 12-bit pairs).
    public const int MaxWaveSamples = 65534;

    // The samples made into m (m < s.Length): low-passed below the new half rate (a Blackman-
    // windowed sinc, 16 zero crossings a side), read in between. A repeating sample wraps around.
    static double[] Resample(double[] s, int m, bool wrap)
    {
        int n = s.Length; double q = (double)n / m, fc = 0.5 / q * 0.97, half = 16 / (2 * fc);
        double[] o = new double[m];
        for (int j = 0; j < m; j++)
        {
            double c = j * q, sum = 0, wsum = 0;
            int lo = (int)Math.Ceiling(c - half), hi = (int)Math.Floor(c + half);
            for (int k = lo; k <= hi; k++)
            {
                double t = k - c, u = t / half;
                double w = 0.42 + 0.5 * Math.Cos(Math.PI * u) + 0.08 * Math.Cos(2 * Math.PI * u);
                double a = 2 * fc * t, h = (a == 0 ? 1 : Math.Sin(Math.PI * a) / (Math.PI * a)) * w;
                int i = k;
                if (i < 0 || i >= n) { if (!wrap) { wsum += h; continue; } i = ((i % n) + n) % n; }
                sum += s[i] * h; wsum += h;
            }
            o[j] = wsum != 0 ? sum / wsum : 0;
        }
        return o;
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

    // The sample rate is 55466.67 Hz * delta-N / 65536 (times the wave's Rate when it was made
    // into fewer samples); a wave plays at 22050 Hz * 2^OCT * (1024 + F) / 1024
    // (OCT 1 = 44100 Hz), so the octave computed against 44100 Hz is written plus one.
    void AdpcmPitch()
    {
        int dn = Math.Max(256, areg[0x0A] << 8 | areg[0x09]);
        double r = OpnFs * dn / 65536 / 44100.0 * Waves[adWave].Rate; int oct = 0;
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
        int mode = 0; int[] r3 = new int[0x100];
        foreach (Tick t in ticks)
            foreach (int w in t.In)
            {
                int port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                if (port == 0 && reg == 0x27) mode = val & 0xC0;
                else if (port == 0 && reg is >= 0xA2 and <= 0xAE) r3[reg] = val;
                // (A block and F-number is written high byte first: compared at a key on, both are there.)
                if (port == 0 && reg == 0x28 && mode != 0 && (val & 7) == 2 && (val & 0xF0) != 0 && !splits)
                    splits = (val & 0xF0) != 0xF0 || new[] { 0xA8, 0xA9, 0xAA }.Any(x => r3[x] != r3[0xA2] || ((r3[x + 4] ^ r3[0xA6]) & 0x3F) != 0);
                if (port == 0 && reg == 0x28 && mode != 0 && (val & 7) == 2 && (val & 0xF0) != 0 && scanAlg[2] >= 6)
                {
                    double Hz(int x) => ((r3[x + 4] & 7) << 8 | r3[x]) * Math.Pow(2, r3[x + 4] >> 3 & 7);
                    int Differ(int x, int y, int keys) => keys is 1 or 2 ? 2 : keys == 0 || Hz(x) == Hz(y) ? 0 : Math.Abs(Hz(x) / Math.Max(1, Hz(y)) - 1) > 0.03 ? 2 : 1;
                    int d12 = scanAlg[2] == 7 ? Differ(0xA9, 0xAA, val >> 4 & 3) : 0, d34 = Differ(0xA8, 0xA2, val >> 6);
                    if (scanAlg[2] == 7) apart |= (d12 != 0 ? 1 : 0) | (d34 != 0 ? 2 : 0);
                    needH[2] = Math.Max(needH[2], Math.Max(d12, d34));
                }
                if (port == 0 && reg == 0x28 && (val & 0xF0) != 0 && (val & 3) != 3)
                {
                    int c = (val & 3) + ((val & 4) != 0 ? 3 : 0), alg = scanAlg[c];
                    usedFm[c] = true; needH[c] = Math.Max(needH[c], alg == 2 || alg == 3 || alg == 5 ? 2 : alg == 6 ? 1 : 0);
                }
                else if (port < 2 && reg >= 0xB0 && reg <= 0xB2) scanAlg[port * 3 + reg - 0xB0] = val & 7;
                else if (port == 2)
                {
                    reg &= 0x3F;
                    if (reg == 0x0E && (val & 0x20) != 0 && (val & 0x1F) != 0) opllRhythm = true;
                    if (reg >= 0x20 && reg <= 0x28 && (val & 0x10) != 0) usedOpll[reg - 0x20] = true;
                }
                else if (port == 3 && reg >= 8 && reg <= 10 && (val & 0x1F) != 0) nativePsg = true;
                else if (port == 6 && (val & 15) != 0) sccPlays = true;
                if (port == 0 && reg >= 8 && reg <= 10 && (val & 0x1F) != 0) ssgPlays = true;
                if (port == 1 && reg <= 0x10)
                {
                    AdpcmWrite(reg, val, false);
                    if (adPlaying) wavePlays = true;
                    if (adPlaying && (reg == 0x00 || reg == 0x0B)) need = Math.Max(need, AdpcmNeed());
                }
                else if (port == 0 && reg >= 0x10 && reg < 0x20)
                {
                    if (reg != 0x10) { rreg[reg] = val; continue; }
                    if ((val & 0x80) != 0) continue;
                    if ((val & 0x3F) != 0) wavePlays = true;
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

        // OPL channels. A YM2608 channel that plays has channels k and k+3 of its bank; the YM2413's
        // rhythm is the OPL's (channels 6-8 of bank 0); its other channels take what is free, first
        // what no YM2608 channel's voices would use; what is left of channels 6-8 helps the YM2608
        // channel of the same bank and number.
        // There is one PSG: it is the YM2608's SSG part's when the song has one, and the song's MSX
        // PSG parts are then left out.
        if (ssgPlays) nativePsg = false;
        bool[] taken = new bool[18];
        for (int c = 0; c < 6; c++) if (usedFm[c]) taken[c / 3 * 9 + c % 3] = taken[c / 3 * 9 + c % 3 + 3] = true;
        if (opllRhythm) taken[6] = taken[7] = taken[8] = true;
        int[] order = { 15, 16, 17, 6, 7, 8, 0, 3, 1, 4, 2, 5, 9, 12, 10, 13, 11, 14 };
        for (int j = 0; j < 9; j++)
        {
            if (!usedOpll[j] || (opllRhythm && j >= 6)) continue;
            int Cost(int x) => x % 9 >= 6 && usedFm[x / 9 * 3 + x % 9 - 6] ? needH[x / 9 * 3 + x % 9 - 6] : 0;
            int at = -1;
            for (int i = 0; i < order.Length; i++) if (!taken[order[i]] && (at < 0 || Cost(order[i]) < Cost(order[at]))) at = i;
            if (at < 0) { DroppedOpll++; continue; }
            taken[order[at]] = true; oplOf[j] = order[at] / 9 << 4 | order[at] % 9;
        }
        for (int c = 0; c < 6; c++)
        {
            int h = c / 3 * 9 + c % 3 + 6;
            hasH[c] = usedFm[c] && !taken[h] && !NoHelper[c];
            if (hasH[c]) taken[h] = true; else if (usedFm[c] && needH[c] == 2) LostHelpers++;
        }
        UsesOpll = opllRhythm || usedOpll.Any(x => x);
        SetBalance();
        opllLevel = 4 + (int)Math.Round(opllDown / 0.75);
    }

    // ---- MSX-MUSIC (YM2413) -> OPL4 FM ----------------------------------------------------------
    // The same operators as the OPL's, so a voice goes over register for register. Its instrument
    // ROM (and the three rhythm voices), as this engine's YM2413 has them.
    static readonly byte[][] OpllRom =
    {
        new byte[8],
        new byte[] { 0x71, 0x61, 0x1e, 0x17, 0xd0, 0x78, 0x00, 0x17 }, new byte[] { 0x13, 0x41, 0x1a, 0x0d, 0xd8, 0xf7, 0x23, 0x13 },
        new byte[] { 0x13, 0x01, 0x99, 0x00, 0xf2, 0xc4, 0x21, 0x23 }, new byte[] { 0x11, 0x61, 0x0e, 0x07, 0x8d, 0x64, 0x70, 0x27 },
        new byte[] { 0x32, 0x21, 0x1e, 0x06, 0xe1, 0x76, 0x01, 0x28 }, new byte[] { 0x31, 0x22, 0x16, 0x05, 0xe0, 0x71, 0x00, 0x18 },
        new byte[] { 0x21, 0x61, 0x1d, 0x07, 0x82, 0x81, 0x11, 0x07 }, new byte[] { 0x33, 0x21, 0x2d, 0x13, 0xb0, 0x70, 0x00, 0x07 },
        new byte[] { 0x61, 0x61, 0x1b, 0x06, 0x64, 0x65, 0x10, 0x17 }, new byte[] { 0x41, 0x61, 0x0b, 0x18, 0x85, 0xf0, 0x81, 0x07 },
        new byte[] { 0x33, 0x01, 0x83, 0x11, 0xea, 0xef, 0x10, 0x04 }, new byte[] { 0x17, 0xc1, 0x24, 0x07, 0xf8, 0xf8, 0x22, 0x12 },
        new byte[] { 0x61, 0x50, 0x0c, 0x05, 0xd2, 0xf5, 0x40, 0x42 }, new byte[] { 0x01, 0x01, 0x55, 0x03, 0xe9, 0x90, 0x03, 0x02 },
        new byte[] { 0x41, 0x41, 0x89, 0x03, 0xf1, 0xe4, 0xc0, 0x13 },
        new byte[] { 0x01, 0x01, 0x18, 0x0f, 0xdf, 0xf8, 0x6a, 0x6d },     // bass drum
        new byte[] { 0x01, 0x01, 0x00, 0x00, 0xc8, 0xd8, 0xa7, 0x68 },     // hi-hat (modulator) / snare drum (carrier)
        new byte[] { 0x05, 0x01, 0x00, 0x00, 0xf8, 0xaa, 0x59, 0x55 },     // tom-tom (modulator) / top cymbal (carrier)
    };
    // F-number: 9 bits at 3579545/72 Hz against the OPL's 10 bits at 33868800/684 Hz.
    const double OpllK = 2 * (3579545 / 72.0) / OplFs;
    // Total level steps (0.75 dB) added to a YM2413 carrier. Measured in this engine: carrier for
    // carrier the OPL4's FM comes out 3 dB above the YM2413 against the PSG and the SCC (4 steps);
    // in a song with a YM2608 its level under the YM2608's FM comes on top (opllDown).
    int opllLevel = 4;
    // For measuring: steps added to that.
    public static int OpllLevel = 0;
    // For measuring: chips left out of the conversion (1 YM2608, 2 YM2413, 4 MSX PSG, 8 SCC).
    public static int Mute = 0;
    static int Ksl(int v) => (v == 1 ? 2 : v == 2 ? 1 : v) << 6;       // the OPL has 1.5 and 3 dB/octave the other way round
    int Vol(int v) => Math.Max(0, Math.Min(63, (v & 15) * 4 + opllLevel + OpllLevel));

    void OpllWrite(int reg, int val)
    {
        reg &= 0x3F; lreg[reg] = val;
        if (reg < 8) { for (int j = 0; j < 9; j++) if (lreg[0x30 + j] >> 4 == 0) OpllChannel(j); }
        else if (reg == 0x0E) { if (opllRhythm) { OpllDrums(); Globals(); } }
        else if (reg >= 0x10 && (reg & 15) < 9) OpllChannel(reg & 15);
    }

    void OpllPitch(int j, int key, out int lo, out int hi)
    {
        int f9 = lreg[0x10 + j] | (lreg[0x20 + j] & 1) << 8, blk = (lreg[0x20 + j] >> 1) & 7;
        double x = f9 * OpllK;
        while (x >= 1023.5 && blk < 7) { x /= 2; blk++; }
        int f = Math.Min(1023, (int)(x + 0.5));
        lo = f & 255; hi = key | blk << 2 | f >> 8;
    }

    void OpllChannel(int j)
    {
        if (opllRhythm && j >= 6) { OpllDrums(); return; }
        if (oplOf[j] < 0) return;
        int b = oplOf[j] >> 4, c = oplOf[j] & 15, r = c % 3 + 8 * (c / 3), inst = lreg[0x30 + j] >> 4;
        byte[] v = inst == 0 ? Array.ConvertAll(lreg[..8], x => (byte)x) : OpllRom[inst];
        bool key = (lreg[0x20 + j] & 0x10) != 0;
        // Released, the YM2413 falls at rate 5 with the sustain bit, else at the voice's rate (a held
        // voice) or at 7 (a percussive one); the OPL has the one release rate, set to suit.
        int rr = key || (v[1] & 0x20) != 0 ? v[7] & 15 : 7;
        if (!key && (lreg[0x20 + j] & 0x20) != 0) rr = 5;
        d.Clear();
        d[b << 8 | 0x20 + r] = v[0]; d[b << 8 | 0x23 + r] = v[1];
        d[b << 8 | 0x40 + r] = Ksl(v[2] >> 6) | (v[2] & 0x3F); d[b << 8 | 0x43 + r] = Ksl(v[3] >> 6) | Vol(lreg[0x30 + j]);
        d[b << 8 | 0x60 + r] = v[4]; d[b << 8 | 0x63 + r] = v[5];
        // (its modulator does not release at all: it stays where it is)
        d[b << 8 | 0x80 + r] = key ? v[6] : v[6] & 0xF0; d[b << 8 | 0x83 + r] = (v[7] & 0xF0) | rr;
        d[b << 8 | 0xE0 + r] = (v[3] >> 3) & 1; d[b << 8 | 0xE3 + r] = (v[3] >> 4) & 1;
        d[b << 8 | 0xC0 + c] = 0x30 | (v[3] & 7) << 1;
        OpllPitch(j, key ? 0x20 : 0, out int lo, out int hi);
        d[b << 8 | 0xA0 + c] = lo; d[b << 8 | 0xB0 + c] = hi;
        if (key && !lkey[j]) Notes++;
        lkey[j] = key;
        Emit(d);
    }

    // Rhythm: the OPL's rhythm mode has the same five drums on the same operators (channels 6-8 of bank 0).
    void OpllDrums()
    {
        byte[] bd = OpllRom[16], hs = OpllRom[17], tc = OpllRom[18];
        d.Clear();
        void Put(int r, int a, int tl, int ad, int sr, int w) { d[0x20 + r] = a; d[0x40 + r] = tl; d[0x60 + r] = ad; d[0x80 + r] = sr; d[0xE0 + r] = w; }
        Put(0x10, bd[0], Ksl(bd[2] >> 6) | (bd[2] & 0x3F), bd[4], bd[6], (bd[3] >> 3) & 1);
        Put(0x13, bd[1], Ksl(bd[3] >> 6) | Vol(lreg[0x36]), bd[5], bd[7], (bd[3] >> 4) & 1);
        Put(0x11, hs[0], Vol(lreg[0x37] >> 4), hs[4], hs[6], 0); Put(0x14, hs[1], Vol(lreg[0x37]), hs[5], hs[7], 0);
        Put(0x12, tc[0], Vol(lreg[0x38] >> 4), tc[4], tc[6], 0); Put(0x15, tc[1], Vol(lreg[0x38]), tc[5], tc[7], 0);
        d[0xC6] = 0x30 | (bd[3] & 7) << 1; d[0xC7] = 0x30; d[0xC8] = 0x30;
        for (int j = 6; j < 9; j++) { OpllPitch(j, 0, out int lo, out int hi); d[0xA0 + j] = lo; d[0xB0 + j] = hi; }
        Emit(d);
    }

    // ---- the MSX's own PSG and SCC: as they are -------------------------------------------------
    void PsgWrite(int reg, int val)
    {
        reg &= 15;
        if (!nativePsg)                                 // the PSG is the YM2608's SSG part's
        {
            if (reg >= 8 && reg <= 10 && (val & 0x1F) != 0 && (npsg[reg] & 0x1F) == 0) DroppedPsgNotes++;
            npsg[reg] = val; return;
        }
        if (reg == 7) val = (val & 0x3F) | 0x80;        // bits 7, 6: the MSX's I/O port directions
        else if (reg >= 8 && reg <= 10)
        {
            if ((val & 0x1F) != 0) UsesPsg = true;
            val = PsgDown(val, 3 * Headroom + psgDown);
        }
        else if (reg > 13) return;
        if (reg == 13 || psg[reg] != val) Psg(reg, val);
    }

    // Stream registers are the SCC+'s: 00h-9Fh five waveforms, A0h-A9h frequencies, AAh-AEh volumes,
    // AFh channel enable, C0h deformation. vport: the VGM's port (waveform, frequency, volume,
    // enable, SCC+ waveform, deformation).
    void SccWrite(int vport, int addr, int val)
    {
        int reg = vport switch { 0 or 4 => addr, 1 => 0xA0 + addr, 2 => 0xAA + addr, 3 => 0xAF, _ => 0xC0 };
        if (reg > 0xC0 || (vport == 1 && addr > 9) || (vport == 2 && addr > 4) || ((vport == 0 || vport == 4) && addr > 0x9F)) return;
        if (reg >= 0xAA && reg <= 0xAE)
        {
            // the FM is mixed down for the waves' sake (3 dB a step) and the SCC follows, with its own level (SccDown)
            val &= 15;
            if (val != 0) { UsesScc = true; val = SccLevel(reg, val, SccDown); }
        }
        else if (reg < 0xA0) val = SccLevel(reg, val, SccDown);
        bool frequency = reg >= 0xA0 && reg <= 0xA9;    // written again as the song does: it can restart the wave
        if (!frequency && scc[reg] == val) return;
        scc[reg] = val; o.Add(PortScc << 16 | reg << 8 | val);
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
        // The YM2413's vibrato and tremolo are the OPL's deep ones.
        bool deepV = UsesOpll || ch.Any(k => k.pms >= 4), deepA = UsesOpll || ch.Any(k => k.ams >= 2);
        Emit(new Dictionary<int, int> { [0x104] = four, [0x0BD] = (deepA ? 0x80 : 0) | (deepV ? 0x40 : 0) | (opllRhythm ? lreg[0x0E] & 0x3F : 0) });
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
            if (!dirty[c] || !usedFm[c]) continue;        // a channel that never plays keeps no OPL channels
            Ch k = ch[c];
            bool split = c == 2 && splits;            // (each half of the channel has its own key)
            if (retrig[c] || (offNow[c] && !k.key) || (split && (retrigOps != 0 || (offOps & ~k.keys) != 0)))
            {
                int f = Build(c, split ? k.keys & ~retrigOps : 0); Emit(d);     // the true release rates, then key off
                if (!k.key) SetFour(c, f);
            }
            if (k.key || !offNow[c])
            {
                int f = Build(c, split ? k.keys : k.key ? 15 : 0);
                SetFour(c, f); Globals(); Emit(d);
            }
        }
        offOps = retrigOps = 0;
        Array.Clear(dirty); Array.Clear(retrig); Array.Clear(offNow);
    }

    int[] Snapshot()
    {
        int[] s = new int[0x200 + 16 + 0x100 + 0x100];
        fm.CopyTo(s, 0); psg.CopyTo(s, 0x200); wave.CopyTo(s, 0x210); scc.CopyTo(s, 0x310);
        return s;
    }

    // The writes that take the chips from where the song's end left them to where they were when
    // the repeating part began. Keys stay as they are: a key bit set here would start a note.
    void Restore(int[] s)
    {
        if (s[0x104] != -1 && s[0x104] != fm[0x104])
        {
            Fm(1, 0x04, s[0x104]);
            // (FmOnly: the channels of the song's other rows are not this converter's to write.)
            for (int b = 0; b < 2; b++)
                for (int c = 0; c < 9; c++)
                    if (!FmOnly || (usedFm[b * 3 + c % 3] && (c < 6 || hasH[b * 3 + c % 3]))) fm[b << 8 | 0xC0 + c] = -1;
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
        for (int r = 0; r <= 0xC0; r++)
        {
            int v = s[0x310 + r];
            if (v == -1 || v == scc[r]) continue;
            scc[r] = v; o.Add(PortScc << 16 | r << 8 | v);
        }
    }

    // ---- the chip log (the engine's VGM export) as ticks ------------------------------------------
    // The driver runs once per YM2608 Timer-B period, or once per frame when the song has no
    // YM2608 and sets no tempo (a song for the MSX's own chips can set one too: a write of 26h);
    // every write carries the sample it happened at.
    public static List<Tick> ReadLog(byte[] vgm, out int loopTick, out int endTicks) => ReadLog(vgm, out loopTick, out endTicks, out _, out _);

    // loopAt: the sample the second pass starts at (-1: none); end: the sample the log ends at.
    // until: the log is read up to this sample, as if it ended there (-1: all of it).
    public static List<Tick> ReadLog(byte[] vgm, out int loopTick, out int endTicks, out long loopAt, out long end, long until = -1)
    {
        List<Tick> ticks = new(); int loopIndex = -1; endTicks = 1;
        int total = BitConverter.ToInt32(vgm, 0x18), loopOff = BitConverter.ToInt32(vgm, 0x1C), gd3 = BitConverter.ToInt32(vgm, 0x14);
        int stop = gd3 != 0 ? 0x14 + gd3 : vgm.Length, lo = loopOff != 0 ? 0x1C + loopOff : -1;
        bool timed = BitConverter.ToUInt32(vgm, 0x48) != 0;
        int p = 0x34 + BitConverter.ToInt32(vgm, 0x34);
        long t = 0, last = 0, loopT = -1; int nb = -1; Tick cur = null;
        if (until >= 0) total = (int)Math.Min(total, until); else until = long.MaxValue;
        double Period() => (timed || nb >= 0 ? (256 - Math.Max(nb, 0)) * TimerBUnit : VsyncPeriod) * 44100;
        void Add(int w)
        {
            if (cur == null) { cur = new Tick { At = t }; ticks.Add(cur); last = t; }
            else if (t != last)
            {
                int gap = (int)Math.Round((t - last) / Period());
                if (gap >= 1)
                {
                    for (int i = 1; i < gap; i++)
                    {
                        long between = last + (long)Math.Round(i * Period());
                        if (loopT >= 0 && loopIndex < 0 && between >= loopT) loopIndex = ticks.Count;
                        ticks.Add(new Tick { At = between });
                    }
                    if (loopT >= 0 && loopIndex < 0) loopIndex = ticks.Count;
                    cur = new Tick { At = t }; ticks.Add(cur); last = t;
                }
            }
            cur.In.Add(w);
        }
        while (p < stop && t < until)
        {
            if (p == lo) loopT = t;
            int c = vgm[p];
            if (c == 0x56 || c == 0x57)
            {
                Add((c - 0x56) << 16 | vgm[p + 1] << 8 | vgm[p + 2]);
                if (c == 0x56 && vgm[p + 1] == 0x26) nb = vgm[p + 2];
                p += 3;
            }
            else if (c == 0x51) { Add(2 << 16 | vgm[p + 1] << 8 | vgm[p + 2]); p += 3; }
            else if (c == 0xA0) { Add(3 << 16 | (vgm[p + 1] & 0x7F) << 8 | vgm[p + 2]); p += 3; }
            else if (c == 0xD2) { if (vgm[p + 1] < 6) Add((4 + vgm[p + 1]) << 16 | vgm[p + 2] << 8 | vgm[p + 3]); p += 4; }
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
        loopTick = loopIndex >= ticks.Count ? -1 : loopIndex;
        loopAt = loopTick >= 0 ? loopT : -1; end = Math.Max(total, ticks.Count > 0 ? ticks[^1].At + 1 : 0);
        if (!timed && ticks.Count > 0) ticks[0].Period = VsyncPeriod;
        return ticks;
    }

    // The period a log repeats with, looked for in the log itself: the shortest one with which its
    // last stretch repeats (every tick's writes the same as those one period before, for at least two
    // periods), from the earliest tick the repetition reaches back to. engTotal: the engine's own pass
    // ends before this tick (its count follows one part's loop, and parts whose loops have other
    // lengths do not repeat with it). False: the log has none.
    public static bool FindPeriod(List<Tick> full, bool looped, int engTotal, out int start, out int period)
    {
        start = -1; period = 0; int n = full.Count;
        if (n <= 3) return false;
        long[] hash = Hashes(full);
        bool Same(int a, int b) => hash[a] == hash[b] && full[a].In.SequenceEqual(full[b].In);
        int e = n - 2;                                    // (the log's last tick may be cut short)
        // the repeating stretch must cover the whole log after the engine's pass (at least 240 s), not
        // only two periods (a few empty ticks at the end repeat with period 1)
        int tail = e - Math.Max(0, full.FindIndex(t => t.At >= full[e].At - 240L * MucEngine.SampleRate)) + 1;
        int minLen = looped ? Math.Max(tail, e - engTotal + 1) : tail;
        for (int pp = 1; pp <= (e + 1) / 2; pp++)
        {
            if (!Same(e, e - pp)) continue;
            int k = e; while (k - pp >= 0 && Same(k, k - pp)) k--;
            int s0 = Math.Max(1, k + 1 - pp);             // ticks after k each equal the one pp before: [k+1-pp, e] has period pp
            if (e - s0 + 1 < Math.Max(2 * pp, minLen)) continue;
            start = s0; period = pp; return true;
        }
        return false;
    }

    // How many ticks after `from` a repeat found in what a driver writes can start, for the registers to
    // be what they are a period later. The writes alone can repeat from a tick in which a channel still
    // holds what the introduction left there (its last note's pitch, sounding at the end of the repeat
    // as another): a stream that came back to that tick would have to put that back, and be heard doing
    // it. After the tick each such register is written in, the two are the same. at: a tick's writes, as
    // Tick.In. (The keys of the YM2608 are taken by channel; not looked at: its timers, the drums and
    // the ADPCM's start, addresses and data, MSX-MUSIC's drums, and the envelope shapes.)
    public static int Settle(Func<int, List<int>> at, int from, int period)
    {
        static int Key(int w)
        {
            int src = w >> 16, reg = (w >> 8) & 255;
            if (src == 0 && reg == 0x28) return 0x28 << 8 | (w & 7);
            if (src == 0 && (reg == 0x10 || reg == 0x0D || reg is >= 0x24 and <= 0x27)) return -1;
            if (src == 1 && (reg <= 5 || reg == 8 || reg == 0x10) && reg != 1) return -1;
            if ((src == 2 && reg == 0x0E) || (src == 3 && reg == 13)) return -1;
            return src << 16 | reg << 8;
        }
        Dictionary<int, int> now = new(), then = null;
        for (int i = 0; i < from + period; i++)
        {
            if (i == from) then = new(now);
            foreach (int w in at(i)) { int k = Key(w); if (k >= 0) now[k] = w & 255; }
        }
        if (then == null) return 0;
        HashSet<int> differ = new();
        foreach (var (k, v) in now) if (!then.TryGetValue(k, out int was) || was != v) differ.Add(k);
        int start = 0;
        for (int i = 0; i < period && differ.Count > 0; i++)
            foreach (int w in at(from + i)) if (differ.Remove(Key(w))) start = i + 1;
        return start;
    }

    public static long[] Hashes(List<Tick> ticks)
    {
        long[] hs = new long[ticks.Count];
        for (int i = 0; i < hs.Length; i++) { long x = 17; foreach (int w in ticks[i].In) x = x * 1000003 + w; hs[i] = x * 31 + ticks[i].In.Count; }
        return hs;
    }
}
