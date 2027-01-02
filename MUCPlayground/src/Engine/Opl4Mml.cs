using System.Text;
using System.Text.RegularExpressions;

namespace MucPlayground;

// OPL4 MML (docs/OPL4_MML.TXT), stages 1 to 10: songs written on the OP3, WAV, RHTM and ADPB rows,
// with or without rows of other chips (YM2608 A to K, the MSX rows: PSG, SCC, MSX-MUSIC).
//
//   OP3A-OP3L   the OPL4's FM part: OP3A-OP3F are channels of 4 operators (0:0+0:3, 0:1+0:4, 0:2+0:5,
//               1:0+1:3, 1:1+1:4, 1:2+1:5), OP3G-OP3L of 2 (0:6-0:8, 1:6-1:8)
//   @n:{...}    an OPL voice, in the song or in the text file of #opl3voice: FB, ALG, then
//               AR DR RR SL TL KSL ML AM VIB EGT KSR WS for each of 2 or 4 operators
//               (#opl3voice n, file.fui: a Furnace OPL instrument as voice n; Opl4Fui.cs)
//               An OP3A-OP3F row that picks voices of the YM2608 (@n:{...} of 38 values, or a
//               number of the #voice file) is not compiled here: mucomDotNET's compiler and
//               driver play it as the YM2608's FM part A B C H I J, with every command of
//               those parts, and the #opl4 converter makes the OPL4's writes of what the
//               driver wrote (ReadCompat, Converted)
//   WAVA-WAVX   the OPL4's 24 wave channels, one row each (WAVA is channel 0)
//   #opl4wav    number, name, file, volume[, base note[, range]] [{commands}]: a wav file as
//               instrument `number` (several lines of one number: a wav for each range of notes),
//               or a Furnace MultiPCM instrument (.fui) with its samples, ranges, envelope and LFO.
//               ?SB8 or ?SB12 in the {commands}: the bits the wav is stored in (fewer than the file's)
//   RHTM        the G part's commands on the YRW801's drum tones: wave channels 17 to 22, one
//               drum each (a song with RHTM has WAVA to WAVQ; channel 23 is kept for ADPB)
//   ADPB        the K part's commands on wave channel 23: the samples of the #pcm bank (MUCOM88's,
//               or mucomDotNET's "mda ") as RAM waves (a song with ADPB has WAVA to WAVW)
//
// The rows are compiled here, not by mucomDotNET's compiler: their notes become register writes
// tick by tick, and those go into a stream MUB (msPs, Opl4Stream.cs) with the wavs as its sample
// block. The compile-time commands follow MUCOM88's (the driver's tick rules are those of its FM
// parts, music2.cs FMSUB):
//
//   c d e f g a b r, + # -, lengths (4, %n, dots), l o > < C K k & ^ [ / ]n L *n ! | ;
//   t T (tempo), q, v ( ) V, p, D, @n
//
// An OP3 row plays the pitches of a YM2608 FM row (o5a is 440 Hz; D is added to that chip's
// F-number), v takes the carriers' total levels down by the steps of those rows, and it has
// ?OWw1,w2[,w3,w4] (the operators' waveforms, until the next @). A voice of 2 operators on
// OP3A-OP3F leaves the second half of the pair silent. Of the WAV rows' commands below it takes
// ?VE (on the carriers' total levels, two of its steps to one of theirs), ?KE (cents), ?VSn,clocks
// (a slide of v) and ?QF ?QR; they too hold until the next @.
//
// A WAV row's o4c is MIDI note 60 and its D is in cents; it has ?TLn, ?PAn,
// ?HEar,d1r,dl,d2r,rc,rr and ?HE-, and the commands of 6.9 of the document, which the compiler
// turns into writes clock by clock:
//
//   ?VEn={...} ?KEn={...} ?PEn={...}   tables of volume (0-255), pitch (cents) and pan (-7 to 7):
//                                      value, value%clocks, L (repeat from here), / (after the key-off)
//   ?VEn ?KEn ?PEn, ?VE- ?KE- ?PE-     a row takes one, or goes back to its instrument's
//   ?TLn,clocks ?PAn,clocks ?VSn,clocks   slides
//   ?KTn={...}, ?KTn[,first] ?KT-      a table of cents for each note
//   ?QFn ?QR                           the key goes off n clocks after it went on
//   ?PYn                               the row takes n channels, a new note the one that is free
//   ?ECrow,clocks,level[,pan[,turn]]   the row is the echo of another (its pan moved by so many steps,
//                                      after being turned over left to right with turn 1); ?ES0 ?ES1 on that row
//   ?LD0 ?LD1                          a level changed while a note sounds: smoothed, or at once
//   ?LSn ?LVn ?LAn ?RVn                the chip's LFO (speed, vibrato depth, tremolo depth) and pseudo reverb
//   ?WTn                               wave n of the ROM (0-383) as the instrument; o4a plays it as recorded
//   ?GMn[,2]                           a General MIDI instrument of the YRW801 (128: the drum kit), as
//                                      Linux's OPL4 driver plays it (Opl4Gm.cs); ,2: its second layer
//
// RHTM and ADPB write what the #opl4 converter (Opl4Convert.cs) makes of the driver's writes for
// the G and K parts: @ v ( ) p (and vm, pm, the single v of mucomDotNET) on RHTM, a rest or q
// stopping the drums @ chose; @ v ( ) V p D q & on ADPB, its notes the K part's delta-N. The FM
// part is mixed down by 3 dB steps until the loudest bass drum, snare, rim shot or ADPCM note is
// as loud against it as on a YM2608 (9 dB at most), and the WAV rows come down with it.
//
// Rows of other chips (stage 5) are not compiled here: the song without the rows, tags and tables
// above goes to the compiler it would go to alone (MucEngine.Compile: mucomDotNET's, MucoMSX's),
// its driver is played, and what it writes is taken tick by tick (Opl4Other.cs) and put into the
// same stream, before the writes of the rows here: the YM2608 on ports 4 and 5, MSX-MUSIC on 6,
// the PSG on 3, the SCC on 7, the YM2608's ADPCM memory as a block of the file (msPs 0102). The
// tempo is one: a t or T on either side sets it (on one tick, the row here wins). The stream
// repeats when both sides are back where they were: from the later of the two starts, every least
// common multiple of the two lengths. A second YM2608, a YM2610 or a YM2151 is refused.
//
// The other commands of mucomDotNET's FM, rhythm and ADPCM parts (stage 8) are played as its
// driver plays them when #driver is mucomdotnet, whatever the song's #driver says: each tick the
// automatic pan, then the row's commands and notes, the voice that moves to another, the LFO,
// the slide, one write of the pitch, and E's level (music2.cs FMENT, AddEffect).
//
//   M MF MW MC ML MD        the software LFO: on an OP3 row its step is one of the YM2608's
//                           F-number (a block counts 26Ah), on a WAV row a cent, on ADPB one of delta-N
//   MTs,b                   OP3: the LFO on the levels of the operators s names (MT0: back to pitch)
//   {c4>g}, PO POS POR POL _ __    slides; on a WAV row in cents, straight from note to note
//   R Rm RF                 OP3: a note's end is its level halfway down to R's, the key still on
//   vm0 to vm3, v a,b,c,d   OP3: v's table, a table of 20, 0 to 127, a level for each operator
//   p4 p5 p6[,clocks]       the pan steps (RHTM: p$4x to p$6x, and p4 to p6 after pm1)
//   H s,v,t                 OP3: the voice's vibrato and tremolo bits (the OPL's LFO has one speed)
//   @a,b[,clocks[,again]]   OP3: voice a moves to voice b, every value one step each `clocks`
//   E al,ar,dr,sl,sr,rr     WAV and ADPB: the K part's software envelope
//   y r,v  y5,part,r,v  yDM yTL yKA ySL ySE,op,v    a write to a register
//   q255                    the key does not go off
//   x \ \=n,m s %n **n [| a | b |] : 'memo' PC   as mucomDotNET's compiler has them
//   KD S J                  read and not played (a message says so)
//
// For the page (stage 10): where each note and rest is in the text and the tick it is read in
// (Pass.Marks, CompileResult.Positions; the player turns ticks into times), and what the compiler
// found (Opl4Facts: the stream's size, the heaviest tick, the FM mix, the echo delays).
//
// Pages (stage 9): a digit after a row's letter is a page of that row (OP3A0 OP3A1, WAVA01,
// RHTM1, ADPB01), as mucomDotNET has them: rows that take turns on one channel. The page whose
// note started last has the channel, with its voice, level and pan; of notes that start in one
// tick the lowest page's is played. RHTM's pages all strike (one set of levels and pans).
// A note that goes on with & does not take the channel back (the driver does, and cuts the
// other page's note). ?PY and ?EC are for rows of one page.
//
// A value a register already holds is not written again, and a wave number is written only when
// the channel plays another wave than before (8.5 of the document).
public static class Opl4Mml
{
    public const string Code = "OPL4";
    public const int DefaultTimerB = 225;       // a song without t or T, as MucoMSX's
    public static bool SpreadWrites = true;
    // false: the MUB holds every sample of the bank ADPB chose with @, and the YM2608's ADPCM block
    // the whole bank (as it was until the 16th stage); true: only the samples that are played.
    public static bool PlayedOnly { get => Opl4Other.PackAdpcm; set => Opl4Other.PackAdpcm = value; }     // (the tests turn it off to see the song without it; Song.Spread)
    const int MaxTicks = 1_000_000, MaxMacroDepth = 8, MaxExpanded = 4_000_000;
    const int Unset = int.MinValue;
    const double Z80Clock = 3579545;            // the MSX's, for the estimate of a tick's writes

    // A row's name: WAV or OP3 and its letters, each with the digits of its pages (WAVA, OP3AB, OP3A01B2); RHTM, ADPB and pages.
    static readonly Regex AnyRow = new(@"^[ \t]*(WAV([A-X][0-9]*)+|OP3([A-L][0-9]*)+|(RHTM|ADPB)[0-9]*)(?=[ \t;]|$)", RegexOptions.CultureInvariant);
    static readonly Regex WavRow = new(@"^([ \t]*WAV)((?:[A-X][0-9]*)+)(?:[ \t]|(?=;|$))", RegexOptions.CultureInvariant);
    static readonly Regex Op3Row = new(@"^([ \t]*OP3)((?:[A-L][0-9]*)+)(?:[ \t]|(?=;|$))", RegexOptions.CultureInvariant);
    static readonly Regex OneRow = new(@"^([ \t]*(?:RHTM|ADPB))([0-9]*)(?:[ \t]|(?=;|$))", RegexOptions.CultureInvariant);
    static readonly Regex PcmTag = new(@"^#pcm(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex VoiceHead = new(@"^[ \t]*@[ \t]*([0-9]+)[ \t]*:[ \t]*\{", RegexOptions.CultureInvariant);
    static readonly Regex OldVoice = new(@"^ [ \t]@[%Mm]?[ \t]*([0-9]+)", RegexOptions.CultureInvariant);
    static readonly Regex OwnTag = new(@"^#(opl4wavs?|opl3voice)(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex PackTag = new(@"^#opl4wavs(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex TableTag = new(@"^\?([A-Z][A-Z])[ \t]*([0-9]*)[ \t]*=[ \t]*\{", RegexOptions.CultureInvariant);
    // ?KEn,speed,depth={ (its base values): what ?KEn,speed,depth counts in.
    static readonly Regex BendTag = new(@"^\?(KE)[ \t]*([0-9]*)[ \t]*(,[^={};]*)=[ \t]*\{", RegexOptions.CultureInvariant);
    static readonly Regex KtTaken = new(@"\?KT[ \t]*([0-9]+)", RegexOptions.CultureInvariant);
    // #opl4psg n, #opl4scc n: the MSX PSG's and the SCC's rows n dB quieter in the stream.
    static readonly Regex LevelTag = new(@"^#opl4(psg|scc)(?![A-Za-z0-9_])[ \t]*([^;]*)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex Opl4WavTag = new(@"^#opl4wav(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex StoreBits = new(@"\?SB[ \t]*([0-9]*)", RegexOptions.CultureInvariant);
    static readonly Regex HexMacro = new(@"^#[ \t]*\*[ \t]*\$", RegexOptions.CultureInvariant);
    static readonly Regex MacroTag = new(@"^#[ \t]*\*[ \t]*([0-9]+)[ \t]*\{", RegexOptions.CultureInvariant);

    // Whether a song of this compiler may play tones of the OPL4's ROM (a RHTM row, ?GM, ?WT), read
    // from its text alone: the page fetches the ROM set before it plays such a song.
    public static bool WantsRom(string text)
    {
        if (!IsSong(text)) return false;
        foreach (string raw in MucEngine.SongText(text).Split('\n'))
        {
            string line = raw.TrimEnd('\r');
            // (?GM and ?WT anywhere: a macro's line may hold them. A comment with them only costs a fetch.)
            if (line.Contains("?GM", StringComparison.Ordinal) || line.Contains("?WT", StringComparison.Ordinal)) return true;
            if (AnyRow.IsMatch(line) && line.TrimStart().StartsWith("RHTM", StringComparison.Ordinal)) return true;
        }
        return false;
    }

    // A song for this compiler: it has a row or a tag of the document.
    public static bool IsSong(string text)
    {
        foreach (string raw in MucEngine.SongText(text).Split('\n'))
        {
            string line = raw.TrimEnd('\r');
            if (AnyRow.IsMatch(line) || OwnTag.IsMatch(line)) return true;
        }
        return false;
    }

    class Refused : Exception
    {
        public readonly int Row, Col;
        public Refused(int row, int col, string text) : base(text) => (Row, Col) = (row, col);
    }
    // More than 128 RAM waves when ADPB chose one more sample (Compile then counts the played ones).
    sealed class TooManyWaves : Refused
    {
        public TooManyWaves(int row, int col, string text) : base(row, col, text) { }
    }

    struct Ch { public char C; public int Row, Col; }

    // ---- instruments -----------------------------------------------------------------------------
    sealed class Sample                         // one wav file: one RAM wave
    {
        public int Wave;                        // 0-127: wave number 384 + this; -1: Waiting has none yet
        public Opl4Converter.RamWave Waiting;   // a package's sample: it gets its RAM wave when a note plays it
        public int Rom = -1;                    // 0-383: a wave of the ROM (?WT, ?GM), which has no Wave
        public int Number => Rom >= 0 ? Rom : Opl4Converter.FirstRamWave + Wave;
        public double Rate;                     // of the file
        public int Unity = -1;                  // the smpl chunk's note, -1 when it has none
        public int Length; public bool Loops;   // samples; a wave that does not loop falls silent after them
    }

    sealed class Zone
    {
        public Sample Sample;
        public int Tl;                          // from the volume argument, 0.375 dB steps
        public double Volume = 100;             // of a package's instrument, before a #opl4wav line's comes to it
        public int Base, Low = 0, High = 127;
        public int Scale = 100;                 // % of a key's step in pitch (a ROM tone's key scaling; 0: one pitch)
        public int Pan = Unset;                 // a ROM tone's own
        public int[] Regs;                      // a ROM tone's registers 80h, 98h, B0h, C8h, E0h
        public int Row;
    }

    sealed class Instrument
    {
        public List<Zone> Zones = new();
        public List<Ev> Block;                  // its {commands}
        public int BlockRow;                    // the #opl4wav line that has them (0: they are the package's)
        // What a Furnace instrument (.fui) says besides its envelope: a fast fall at the key-off,
        // pseudo reverb, the LFO from its start at each note, level changes at once.
        public bool Damp, Reverb, Direct, LfoOff;
    }

    // An OPL voice (section 4 of the document): @n:{ FB,ALG, 12 values an operator } with 2 or 4 operators.
    sealed class Patch
    {
        public int Number, Row, Ops, Fb, Alg;
        public int[][] Op;                      // AR DR RR SL TL KSL ML AM VIB EGT KSR WS
        public int[] Carriers;                  // the operators that are heard: v moves their TL
        public bool Opna;                       // 38 values: a YM2608 voice (5.4 of the document)
        public int[] Values;                    // of a YM2608 voice: FB, ALG and 9 for each operator
    }
    static readonly string[] OpField = { "AR", "DR", "RR", "SL", "TL", "KSL", "ML", "AM", "VIB", "EGT", "KSR", "WS" };
    static readonly int[] OpLimit = { 15, 15, 15, 15, 63, 3, 15, 1, 1, 1, 1, 7 };
    static readonly int[][] Carriers2 = { new[] { 1 }, new[] { 0, 1 } };
    static readonly int[][] Carriers4 = { new[] { 3 }, new[] { 0, 3 }, new[] { 1, 3 }, new[] { 0, 2, 3 } };
    static readonly int[] SlotOf = { 0, 1, 2, 8, 9, 10, 16, 17, 18 };    // a channel's first operator
    // The YM2608's F-numbers of c to b (MUCOM88's table): an OP3 row plays the pitches its FM rows play.
    static readonly int[] OpnFnum = { 0x26A, 0x28F, 0x2B6, 0x2DF, 0x30B, 0x339, 0x36A, 0x39E, 0x3D5, 0x410, 0x44E, 0x48F };
    const double OpnRate = 7987200 / 144.0, OplRate = 33868800 / 684.0;
    // The K part's delta-N of c to b in its octave 1 (MUCOM88's table); an octave up halves it.
    static readonly int[] PcmDelta = { 0x49BA + 200, 0x4E1C + 200, 0x52C1 + 200, 0x57AD + 200, 0x5CE4 + 200, 0x626A + 200, 0x6844 + 200, 0x6E77 + 200, 0x7509 + 200, 0x7BFE + 200, 0x835E + 200, 0x8B2D + 200 };

    // ---- what a row is compiled into -------------------------------------------------------------
    enum K { Note, Rest, V, VRel, Tl, Pan, Q, D, Inst, He, Tempo, LoopStart, LoopBreak, LoopEnd,
             TlSlide, VSlide, PanSlide, Ve, Ke, Pe, Kt, Qf, Qd, Ld, Es, Ow, Ls, Lv, La, Rv,
             // MUCOM88's and mucomDotNET's own (stage 8): M, { }, R, vm, v a,b,c,d, p4-p6, H, y, @a,b, E
             Lfo, Porta, Reverb, VMode, VOps, AutoPan, HLfo, Y, Morph, SoftEnv,
             Vl, Pl,                         // ?VL ?PL: a list of levels or pans, an item a note (Tie: ?VL+n, n items on)
             Dt,                             // ?DT: an OP3 row's detune in cents
             None }                          // nothing (Parser.LastSound)

    // ?VEn ?KEn ?PEn = { value, value%clocks, L, / }: parts of (the value gone to, the clocks it takes;
    // 0, ?KE only: the value is the next part's start and takes no time).
    sealed class Table
    {
        public int Number, Row;
        public List<(int To, int Clocks)> Main = new(), Release = new();
        public int LoopAt = -1;                 // the part of Main its end goes back to
        public bool HasRelease;
        public int Speed = 100, Depth = 100;    // ?KEn,speed,depth={: what a row's ?KEn,speed,depth is measured by
    }

    // ?VLn = { level, level } or { (level,q), (level,q) }, ?PLn = { pan, pan }: an item a note, round and round.
    sealed class NoteList { public int Number, Row; public bool Pairs; public List<(int Value, int Q)> Items = new(); }

    sealed class Ev
    {
        public K Kind; public int A, A2; public bool Tie; public int[] He; public int Jump; public int Row, Col;
        public int Len = 1;                     // a note or rest: how many columns its text takes (the page shows where the song is)
        public bool Quiet;                      // the note of ?QD after its rest: the page's mark is the rest's
        public bool Slid;                       // a note a slide ({ }, PO) comes before: ?QD does not delay it
        public Ev Copy() => (Ev)MemberwiseClone();
    }

    sealed class Track
    {
        public int Channel, Row; public string Name = "";
        public string Part = ""; public int Page;       // OP3A1: page 1 of OP3A (mucomDotNET's pages: several rows on one channel)
        // The row's number for the page's position marks (MucPlayer.Trace): 7000 OP3, 8000 WAV, 9000 RHTM, 9010 ADPB; + letter * 10 + page.
        public int TraceKey => (Fm ? 7000 : Rhythm ? 9000 : Adpcm ? 9010 : 8000) + (Rhythm || Adpcm ? 0 : (Name[3] - 'A') * 10) + Page;
        public bool HasQd;                      // ?QD is written in the row
        public bool HasList;                    // ?VL or ?PL is
        public bool Fm;                         // an OP3 row: Channel is 0-11 (OP3A-OP3L)
        public bool Rhythm, Adpcm;              // RHTM (wave channels 17-22), ADPB (wave channel 23)
        public bool Plain => !Fm && !Rhythm && !Adpcm;      // a WAV row
        public string Kind => Fm ? "OP3" : Rhythm ? "RHTM" : Adpcm ? "ADPB" : "WAV";
        public List<Ev> Events = new();
        public int LoopAt = -1;                 // the event L stands before
        public int Poly = 1;                    // ?PYn: the channels it takes
        public char EchoOf; public Track Source; public int Delay, Atten, PanMove; public bool PanFlip;      // ?EC
    }

    static readonly int[] FmVolume = { 0x2A, 0x28, 0x25, 0x22, 0x20, 0x1D, 0x1A, 0x18, 0x15, 0x12, 0x10, 0x0D, 0x0A, 0x08, 0x05, 0x02 };
    // v as the YM2608's FM parts have it (0.75 dB a step of their table), v15 at total level 0.
    static int VolumeTl(int v) => (FmVolume[Math.Max(0, Math.Min(15, v))] - 2) * 2;
    // MUCOM88's table of the FM parts' v (20 total levels; v0 to v15 are its entries 4 to 19).
    static readonly int[] FmVolume20 = { 0x36, 0x33, 0x30, 0x2D, 0x2A, 0x28, 0x25, 0x22, 0x20, 0x1D, 0x1A, 0x18, 0x15, 0x12, 0x10, 0x0D, 0x0A, 0x08, 0x05, 0x02 };
    static readonly int[] AutoPanTable = { 2, 3, 1, 3 };     // p4 and p5 go round it: left, both, right, both
    static readonly int[] PanOf = { -8, 7, -7, 0 };        // p0-p3: off, right, left, both (the register's 4 bits, signed)
    // ?VE's 0-255 (255: the note's own level) as total level steps of 0.375 dB.
    static readonly int[] VeTl = Enumerable.Range(0, 256).Select(x => x == 0 ? 127 : Math.Min(127, (int)Math.Round(-20 * Math.Log10(x / 255.0) / 0.375))).ToArray();

    // For looking at what a song's driver writes in each tick (the rows of other chips, Opl4Other.cs).
    public static string DumpOther(byte[] mub, Func<string, Stream> openFile) => Opl4Other.Dump(mub, openFile);

    public static void Compile(byte[] source, Func<string, Stream> openFile, CompileResult result)
    {
        try
        {
            Song song = new() { Open = openFile, Result = result };
            // (No exception filter and the second compile outside the catch block: with "catch ...
            // when (PlayedOnly)" and the work inside it the browser's engine, compiled ahead of time,
            // read the song as having no rows, where the desktop build compiled it.)
            TooManyWaves over = null;
            try { song.Read(source); if (result.Errors.Count == 0) song.Run(); }
            catch (TooManyWaves e) { over = e; }
            if (over != null && !PlayedOnly) throw new Refused(over.Row, over.Col, over.Message);
            if (over != null)
            {
                // The samples ADPB chose (@n), the wav files and the package's samples that play are
                // more than the 128 RAM waves. A
                // sample that is chosen and never played is not in the MUB, so it does not count:
                // the song is played once without the limit to see which samples sound, and compiled
                // again with those alone (a chosen sample that stays silent gets no wave).
                Song dry = new() { Open = openFile, Result = new CompileResult(), Dry = true };
                dry.Read(source);
                if (dry.Result.Errors.Count == 0) dry.Run();
                if (dry.Result.Errors.Count > 0) { result.Errors.AddRange(dry.Result.Errors); result.Warnings.AddRange(dry.Result.Warnings); return; }
                result.Errors.Clear(); result.Warnings.Clear();
                song = new() { Open = openFile, Result = result, BankKeep = dry.PlayedSamples() };
                song.Read(source);
                if (result.Errors.Count == 0) song.Run();
            }
            if (result.Errors.Count > 0) return;
            song.Write(source);
        }
        catch (Refused e) { result.Mub = null; result.Errors.Add(new(e.Row, e.Col, e.Message, Code)); }
    }

    sealed class Song
    {
        public Func<string, Stream> Open;
        public CompileResult Result;
        readonly Dictionary<int, Instrument> instruments = new();
        readonly Dictionary<string, Sample> samples = new(StringComparer.OrdinalIgnoreCase);
        readonly List<Opl4Converter.RamWave> waves = new();
        readonly Dictionary<int, List<Ch>> macros = new();
        readonly List<Track> tracks = new();
        readonly Dictionary<int, Patch> patches = new();
        public bool HasFm => tracks.Any(t => t.Fm) || Compat != null;
        // ADPB: the #pcm bank (MUCOM88's: 32 entries of 32 bytes, then the ADPCM), its samples as RAM waves.
        byte[] bank; readonly Dictionary<int, int> bankWave = new();
        public readonly HashSet<int> BankPlayed = new();        // the waves of the bank ADPB started (the pass fills it)
        // Dry: a compile only to see which samples ADPB plays (no limit on the RAM waves; its stream
        // is not used). BankKeep: the samples (their numbers in the bank) that get a wave; one that
        // is not among them is chosen and never played, and has -2 for a wave.
        public bool Dry; public HashSet<int> BankKeep;
        public HashSet<int> PlayedSamples() => bankWave.Where(x => BankPlayed.Contains(x.Value)).Select(x => x.Key).ToHashSet();
        void RoomForBankWave(int row, int col)
        {
            if (Dry || waves.Count < Opl4Converter.MaxRamWaves) return;
            string text = pack == null ? "A song has 128 RAM waves at most (wav files and the ADPCM samples it plays together)."
                : "A song has 128 RAM waves at most (wav files, and the samples of the package and of ADPB it plays, together).";
            if (BankKeep == null && bankWave.Count > 0) throw new TooManyWaves(row, col, text);
            throw new Refused(row, col, text);
        }
        // A sample of the package of #opl4wavs gets its RAM wave here, at the first note that plays
        // it: what no note plays is not in the MUB and does not count.
        public void Place(Sample s, int row, int col)
        {
            if (s.Waiting == null || s.Wave >= 0) return;
            RoomForBankWave(row, col);
            waves.Add(s.Waiting); s.Wave = waves.Count - 1; packPlayed++;
        }
        Opl4Pack.Pack pack; string packName; int packRow, packPlayed;
        readonly Dictionary<int, Instrument> packMade = new();
        readonly Dictionary<string, Sample> packSamples = new();
        int headroom; double need = -99;        // the FM part down by 3 dB steps for RHTM and ADPB
        // The song's rows of other chips (the YM2608's A-K, the MSX rows): what their driver writes in each tick.
        public Opl4Other Other;
        // The OP3 rows that pick YM2608 voices (docs/OPL4_MML.TXT 5.4): they are played as the
        // YM2608's FM parts by its driver, and what it writes is converted as #opl4 converts it.
        public Opl4Other Compat;
        readonly List<(string name, int row)> compatRows = new();
        readonly HashSet<int> oldVoices = new();    // the numbers of the song's voices written the older way
        string voicesBelow = "";                    // its YM2608 voices as MUCOM88's compiler reads them (Read)
        string opnaVoiceFile = "voice.dat";         // the YM2608's voices: the #voice tag's file, or MUCOM88's own
        bool? opnaVoices;
        bool HasOpnaVoiceFile()
        {
            if (opnaVoices == null)
            {
                using Stream f = Open?.Invoke(opnaVoiceFile);
                opnaVoices = f != null;
            }
            return opnaVoices.Value;
        }
        readonly bool[] noHelper = new bool[6];     // OP3G-OP3L is a row of the song: no second channel for OP3A-OP3F
        readonly Dictionary<int, Table> volumeTables = new(), bendTables = new(), panTables = new();
        readonly Dictionary<int, int[]> pitchTables = new();
        public Table Bend(int n) => bendTables[n];
        bool HasTable(string kind, int n) => kind switch { "VE" => volumeTables.ContainsKey(n), "KE" => bendTables.ContainsKey(n), "PE" => panTables.ContainsKey(n), _ => pitchTables.ContainsKey(n) };

        // What a package of format 3.00 holds besides instruments (section 3.6 of the document): tables,
        // OPL voices and the instruments' {commands}, as MML. Each is read when the song first takes
        // it, so one that is not right and not taken does not matter.
        sealed class PackRefused : Refused { public PackRefused(int row, int col, string text) : base(row, col, text) { } }
        int packIns, askRow, askCol;            // the package's instrument whose {commands} are being read, and where the song takes it
        readonly HashSet<string> packTables = new();
        // Reads a text of the package. Its characters have the rows of the text; an error is shown where the song asks for it.
        T OfPack<T>(int row, int col, string what, string name, string text, Func<T> read)
        {
            try { return read(); }
            catch (Refused e) when (e is not PackRefused)
            {
                string line = e.Row > 0 && text.Contains('\n') ? $", line {e.Row}" : "";
                string said = Regex.Replace(e.Message, @"^(\?[A-Z]{2}|@)[0-9]+: ", "");      // (its number is in `what`)
                if (what.StartsWith("the commands")) said = e.Message;
                throw new PackRefused(row, col, $"#opl4wavs: '{packName}': {what}{(name.Length > 0 ? $" ({name})" : "")}{line}: {said}");
            }
        }
        static string[] TextLines(string text) => text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        static List<Ch> PackChars(string text)
        {
            List<Ch> body = new(); string[] lines = TextLines(text);
            for (int k = 0; k < lines.Length; k++)
            {
                string l = Uncommented(lines[k]);
                for (int c = 0; c < l.Length; c++) body.Add(new Ch { C = l[c], Row = k + 1, Col = c + 1 });
                body.Add(new Ch { C = ' ', Row = k + 1, Col = l.Length + 1 });
            }
            return body;
        }
        // Table n for a row or an instrument that takes it at row, col: the song's own, or else the package's.
        public bool FindTable(string kind, int n, int row, int col)
        {
            Opl4Pack.Item x = null; string key = kind + n;
            bool packed = pack != null && pack.Items.TryGetValue((kind, n), out x);
            if (HasTable(kind, n))
            {
                if (packIns > 0 && packed && !packTables.Contains(key) && !facts.InPlace.Contains((key, packIns)))
                {
                    facts.InPlace.Add((key, packIns));
                    remarks.Add($"?{key} of the song is played in place of the package's by its instrument {packIns}");
                }
                return true;
            }
            if (!packed) return false;
            if (packIns > 0) (row, col) = (askRow, askCol);
            if (kind == "KT" && (ktUse ??= KtUse(sourceLines)).Msx.Contains(n))
                throw new PackRefused(row, col, $"?KT{n} is taken by rows of the MSX's chips and by {(packIns > 0 ? $"instrument {packIns} of the package '{packName}'" : "WAV rows")}: a WAV row's table is in cents, theirs in periods or F-numbers. Give the two tables two numbers.");
            packTables.Add(key);
            OfPack(row, col, "?" + key, x.Name, x.Text, () => { Define(0, kind, n, PackChars(x.Text), x.Speed, x.Depth); return 0; });
            return true;
        }
        public string NoTable(string kind, int n) => $"?{kind}{n}: there is no ?{kind}{n}={{...}}" + (pack == null ? "." : $", and the package '{packName}' has none either.");
        // OPL voice n of the package, or null.
        Patch PackVoice(int n, int row, int col)
        {
            if (pack == null || !pack.Items.TryGetValue(("@", n), out Opl4Pack.Item x)) return null;
            if (row <= 0) (row, col) = (packRow, 1);
            return patches[n] = OfPack(row, col, $"OPL voice {n}", x.Name, "", () =>
            {
                Dictionary<int, Patch> made = new();
                string[] lines = TextLines($"@{n}:{{" + x.Text + "\n}");
                if (VoiceAt(lines, 0, made, 0, "") != lines.Length - 1) throw new Refused(0, 1, "a } is written in its values.");
                if (made[n].Opna) throw new Refused(0, 1, "it has the 38 values of a YM2608 voice; a package holds OPL voices (26 or 50 values).");
                return made[n];
            });
        }
        // The highest number of a kind of table or of an OPL voice (@): 255 (?KT 15), and in a song with
        // a package (#opl4wavs, on whichever row) that of a package, for the song's own ones too.
        bool usesPack;
        static string More(int top) => top == Opl4Pack.Top ? "" : $" (0 to {Opl4Pack.Top} in a song with #opl4wavs)";
        public int TopNumber(string kind) => usesPack ? Opl4Pack.Top : kind == "KT" ? 15 : 255;
        public string VoicePlace => pack == null ? "in the song or in the #opl3voice file" : $"in the song or in the package '{packName}'";

        // ?WTn: ROM wave n as an instrument. At o4a the wave plays as it was recorded (44,100 Hz).
        const int RomWaveKey = 10000, RomToneKey = 20000;      // (past the numbers of @)
        public bool UsesRom;
        public bool Invert, PcmInvert;          // #invert, #pcminvert
        public int RomWave(int n)
        {
            UsesRom = true;
            if (!instruments.ContainsKey(RomWaveKey + n))
            {
                Instrument ins = new();
                ins.Zones.Add(new Zone { Sample = new Sample { Rom = n, Rate = 44100, Loops = true }, Base = 69 });
                instruments[RomWaveKey + n] = ins;
            }
            return RomWaveKey + n;
        }

        // ?GMn[,layer]: a General MIDI instrument of the YRW801 (128: its drum kit, a key a drum) as
        // Linux's OPL4 driver plays it: the wave of the note's range, at the table's pitch, with
        // its envelope, LFO and pan, at the level the driver gives it at full volume and velocity.
        // An instrument that sounds two waves at once has the second as layer 2. -1: no such layer.
        public int RomTone(int n, int layer)
        {
            UsesRom = true;
            int key = RomToneKey + n * 16 + layer - 1;
            if (instruments.ContainsKey(key)) return key;
            int[] r = Opl4Gm.Regions[n]; int f = Opl4Gm.Fields; Instrument made = new();
            // A note's layers are the regions of the table that hold it, in the table's order.
            int last = -1;
            for (int note = 0; note < 128; note++)
            {
                int at = -1;
                for (int i = 0, seen = 0; i < r.Length; i += f)
                    if (r[i + Opl4Gm.KeyMin] <= note && note <= r[i + Opl4Gm.KeyMax] && ++seen == layer) { at = i; break; }
                if (at < 0) { last = -1; continue; }
                if (at == last) { made.Zones[^1].High = note; continue; }
                last = at;
                int att = 127 - (127 - r[at + Opl4Gm.Attenuate]) * r[at + Opl4Gm.Factor] / 254 - 8;
                made.Zones.Add(new Zone
                {
                    Sample = new Sample { Rom = r[at + Opl4Gm.Wave], Rate = 22050.0 * Math.Pow(2, (7680 + r[at + Opl4Gm.Pitch]) / 1536.0 - 8), Loops = true },
                    Base = 60, Low = note, High = note,
                    Scale = n == Opl4Gm.Drums ? 0 : r[at + Opl4Gm.Scaling],
                    Tl = Math.Max(0, Math.Min(126, att)), Pan = r[at + Opl4Gm.Pan],
                    Regs = new[] { (r[at + Opl4Gm.RegLfo] & ~7) | (n == Opl4Gm.Drums ? 0 : r[at + Opl4Gm.Vibrato] & 7), r[at + Opl4Gm.RegAd1], r[at + Opl4Gm.RegLd2], r[at + Opl4Gm.RegRc], r[at + Opl4Gm.RegAm] },
                });
            }
            if (made.Zones.Count == 0) return -1;
            instruments[key] = made;
            return key;
        }

        public void Warn(int row, int col, string text) => Result.Warnings.Add(new(row, col, text, Code));
        // @n of a WAV row: the song's own #opl4wav n, or else instrument n of the package.
        public bool HasInstrument(int number, int row, int col)
        {
            if (instruments.ContainsKey(number)) return true;
            Instrument of = FromPack(packRow, number, row, col);
            if (of == null) return false;
            instruments[number] = of;
            return true;
        }
        public string NoInstrument(int number) => pack == null ? $"@{number}: there is no #opl4wav {number}."
            : $"@{number}: there is no #opl4wav {number}, and the package '{packName}' has no instrument {number}.";
        // OPL voice n (or the song's own YM2608 voice n): the song's, #opl3voice's, or the package's.
        public Patch PatchOf(int number, int row = 0, int col = 1) => patches.TryGetValue(number, out Patch p) ? p : PackVoice(number, row, col);

        // ---- the source ----------------------------------------------------------------------------
        public void Read(byte[] source)
        {
            // One character a byte, so columns are the editor's for ASCII text; names are read as Shift-JIS.
            string[] lines = Encoding.Latin1.GetString(source).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            sourceLines = lines;
            Dictionary<string, List<Ch>> rows = new(); Dictionary<string, int> firstRow = new();
            List<(int row, string text)> tags = new(), voiceFiles = new();
            (int row, string text) pcm = (-1, null);
            Dictionary<int, Patch> own = new();
            // Rows that are this compiler's alone are taken out of what the song's own compiler gets
            // (the rows of other chips, with the tags, macros and YM2608 voices both read).
            bool[] mine = new bool[lines.Length]; int otherRow = -1; Refused stray = null;
            bool[] opnaVoice = new bool[lines.Length]; StringBuilder voiceText = new();
            List<(int line, int head, string letters)> op3Lines = new();
            List<(int number, int from, int to)> macroRows = new();
            usesPack = lines.Any(l => PackTag.IsMatch(l));
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i]; int row = i + 1;
                if (line.Length == 0) continue;
                if (line[0] == '#')
                {
                    if (Opl4Mub.HasTag(line))
                        throw new Refused(row, 1, "#opl4 cannot be used in a song with OPL4 MML rows or tags: take #opl4 out (it converts a song written for the YM2608).");
                    Match macro = MacroTag.Match(line);
                    if (macro.Success)
                    {
                        // #*n{ ... }: to its closing brace, on this row or a later one.
                        if (!int.TryParse(macro.Groups[1].Value, out int number) || number >= 1_000_000) throw new Refused(row, 1, "The macro number is too large (0 to 99999).");
                        // (A slide { } inside it is the macro's text: the brace that closes the macro is its own.)
                        List<Ch> body = new(); int at = macro.Length, depth = 1; bool closed = false;
                        for (; i < lines.Length && !closed; i++, at = 0)
                        {
                            string l = Plain(lines[i]);
                            for (; at < l.Length; at++)
                            {
                                // (a brace in a voice's name, @"a{b", is the name's)
                                int quote = l[at] == '"' ? l.IndexOf('"', at + 1) : -1;
                                for (; at < quote; at++) body.Add(new Ch { C = l[at], Row = i + 1, Col = at + 1 });
                                if (l[at] == '{') depth++;
                                if (l[at] == '}' && --depth == 0) { closed = true; break; }
                                body.Add(new Ch { C = l[at], Row = i + 1, Col = at + 1 });
                            }
                            body.Add(new Ch { C = ' ', Row = i + 1, Col = at + 1 });
                            if (closed) break;
                        }
                        if (!closed) throw new Refused(row, 1, $"Macro *{number} has no closing brace.");
                        Trailing(row, i, lines[i], $"macro *{number}", at);
                        macros[number] = body; macroRows.Add((number, row - 1, i));
                        continue;
                    }
                    if (PcmTag.IsMatch(line)) pcm = (row, MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(line.Substring(4))).Split(';')[0].Trim());
                    Match voiceTag = Regex.Match(line, @"^#voice[ \t]+([^;]*)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                    if (voiceTag.Success && voiceTag.Groups[1].Value.Trim().Length > 0)
                        opnaVoiceFile = MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(voiceTag.Groups[1].Value)).Trim();
                    // #invert on: > and < change places on every row; #pcminvert on: on ADPB (mucomDotNET's K part).
                    Match turn = Regex.Match(line, @"^#(pcm)?invert[ \t]+([^;]*)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                    if (turn.Success)
                    {
                        bool on = turn.Groups[2].Value.Trim().ToLowerInvariant() == "on";
                        if (turn.Groups[1].Success) PcmInvert = on; else Invert = on;
                    }
                    Match level = LevelTag.Match(line);
                    if (level.Success)
                    {
                        mine[i] = true;
                        bool psg = level.Groups[1].Value.ToLowerInvariant() == "psg";
                        string name = psg ? "#opl4psg" : "#opl4scc", text = level.Groups[2].Value.Trim();
                        Match number = Regex.Match(text, @"^-?[ \t]*([0-9]{1,3}(\.[0-9]{1,3})?)$", RegexOptions.CultureInvariant);
                        double down = number.Success ? double.Parse(number.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture) : -1;
                        if (down < 0 || down > 45)
                            throw new Refused(row, 1, $"{name} takes the dB the {(psg ? "MSX PSG" : "SCC")}'s rows are turned down by, 0 to 45 ({name} 6), not '{text}'.");
                        if ((psg ? psgRow : sccRow) > 0) throw new Refused(row, 1, $"{name} is written twice (row {(psg ? psgRow : sccRow)}).");
                        if (psg) { psgDown = down; psgRow = row; } else { sccDown = down; sccRow = row; }
                        continue;
                    }
                    Match tag = OwnTag.Match(line);
                    if (tag.Success)
                    {
                        mine[i] = true;
                        string which = tag.Groups[1].Value.ToLowerInvariant(), rest = MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(line.Substring(tag.Length)));
                        if (which == "opl4wavs") ReadPack(row, rest);
                        else (which == "opl3voice" ? voiceFiles : tags).Add((row, rest));
                    }
                    continue;
                }
                if (line[0] == '?')
                {
                    // ?VEn={ ... } and the like: to the closing brace, on this row or a later one.
                    Match def = TableTag.Match(line);
                    if (!def.Success) def = BendTag.Match(line);
                    if (!def.Success && Regex.IsMatch(line, @"^\?(VE|KE|PE|VL|PL)[ \t]*[0-9]", RegexOptions.CultureInvariant))
                        throw new Refused(row, 1, $"?{line.Substring(1, 2)} is defined as ?{line.Substring(1, 2)}n={{...}}, on a row of its own.");
                    if (!def.Success || def.Groups[1].Value is not ("VE" or "KE" or "PE" or "KT" or "VL" or "PL"))
                    {
                        // a definition of the MSX rows (?WD, ?PT ...): theirs, if the song has such rows
                        stray ??= !def.Success ? new Refused(row, 1, "A row that starts with ? defines a table: ?VEn={...}, ?KEn={...}, ?PEn={...}, ?KTn={...}, ?VLn={...} or ?PLn={...}.")
                            : new Refused(row, 1, def.Groups[1].Value is "WD" or "PT" or "ME" or "AE" or "NE"
                                ? $"?{def.Groups[1].Value} tables are those of the MSX rows, and the song has no rows of other chips."
                                : $"?{def.Groups[1].Value} is not a table of the WAV rows (they have ?VE, ?KE, ?PE, ?KT, ?VL and ?PL).");
                        continue;
                    }
                    if (def.Groups[1].Value == "KT" && int.TryParse(def.Groups[2].Value, out int ktNumber))
                    {
                        // ?KTn is a name of the MSX rows too (a table of periods or F-numbers, not of
                        // cents): the table is of the rows that take it.
                        ktUse ??= KtUse(lines);
                        bool wav = ktUse.Value.Wav.Contains(ktNumber), msx = ktUse.Value.Msx.Contains(ktNumber);
                        if (wav && msx)
                            throw new Refused(row, 1, $"?KT{ktNumber} is taken by WAV rows and by rows of the MSX's chips: a WAV row's table is in cents, theirs in periods or F-numbers. Give the two tables two numbers.");
                        if (msx) continue;
                    }
                    List<Ch> body = new(); int at = def.Length; bool closed = false;
                    for (; i < lines.Length && !closed; i++, at = 0)
                    {
                        mine[i] = true;
                        string l = Uncommented(lines[i]);
                        for (; at < l.Length; at++)
                        {
                            if (l[at] == '}') { closed = true; break; }
                            body.Add(new Ch { C = l[at], Row = i + 1, Col = at + 1 });
                        }
                        body.Add(new Ch { C = ' ', Row = i + 1, Col = at + 1 });
                        if (closed) break;
                    }
                    if (!closed) throw new Refused(row, 1, $"?{def.Groups[1].Value}{def.Groups[2].Value} has no closing brace.");
                    Trailing(row, i, lines[i], $"?{def.Groups[1].Value}{def.Groups[2].Value}", at);
                    if (def.Groups[1].Value is "VL" or "PL") DefineList(row, def.Groups[1].Value, def.Groups[2].Value, body);
                    else Define(row, def.Groups[1].Value, def.Groups[2].Value, body, def.Groups[3]);
                    continue;
                }
                // "  @n" and its values on the rows after it, without braces: MUCOM88's older way.
                Match older = OldVoice.Match(line);
                if (older.Success && !VoiceHead.IsMatch(line) && older.Groups[1].Length < 4) oldVoices.Add(int.Parse(older.Groups[1].Value));
                else if (Regex.IsMatch(line, @"^[ \t]*@[ \t]*[0-9]+[ \t]*[:=]") && !VoiceHead.IsMatch(line))
                    Warn(row, 1, "This row is not read: a voice is written @n:{ ... }, with the { on the row of its number.");
                int voiceEnd = VoiceAt(lines, i, own, row, null);
                if (voiceEnd >= 0)
                {
                    // an OPL voice is this compiler's; a YM2608 voice (38 values) stays for the rows of the YM2608
                    Match head = VoiceHead.Match(line);
                    Patch made = own[int.Parse(head.Groups[1].Value)]; bool opna = made.Opna;
                    if (opna && int.Parse(head.Groups[1].Value) > 255) throw new Refused(row, 1, "the number of a YM2608 voice (38 values) is 0 to 255.");
                    // MUCOM88's compiler reads a voice from fixed places of six rows of its own, so
                    // the voice goes to it written so, below the song's last row (Below).
                    if (opna)
                    {
                        voiceText.Append("  @").Append(made.Number).Append(":{\n  ").Append(made.Values[0]).Append(", ").Append(made.Values[1]);
                        for (int k = 0; k < 4; k++) voiceText.Append("\n  ").Append(string.Join(",", made.Values.Skip(2 + k * 9).Take(9)));
                        voiceText.Append("}\n");
                    }
                    Trailing(row, voiceEnd, lines[voiceEnd], "the voice");
                    for (int k = i; k <= voiceEnd; k++) { if (opna) opnaVoice[k] = true; else mine[k] = true; }
                    i = voiceEnd; continue;
                }
                Match m = WavRow.Match(line);
                if (!m.Success) m = Op3Row.Match(line);
                if (!m.Success) m = OneRow.Match(line);
                if (m.Success)
                {
                    string kind = m.Groups[1].Value.TrimStart();
                    string text = Plain(line);
                    mine[i] = true;
                    if (kind == "OP3") op3Lines.Add((i, m.Groups[1].Length + m.Groups[2].Length, m.Groups[2].Value));
                    // Each letter with the digits after it: a row for each page (no digit: page 0).
                    List<string> names = new();
                    string head = m.Groups[2].Value;
                    if (kind.Length == 4) { foreach (char d in head.Length == 0 ? "0" : head) names.Add(d == '0' ? kind : kind + d); }
                    else
                        for (int k = 0; k < head.Length; k++)
                        {
                            if (char.IsDigit(head[k])) continue;
                            int end = k + 1;
                            while (end < head.Length && char.IsDigit(head[end])) end++;
                            foreach (char d in end == k + 1 ? "0" : head.Substring(k + 1, end - k - 1)) names.Add(d == '0' ? kind + head[k] : kind + head[k] + d);
                        }
                    int pos = 0;
                    foreach (string name in names)
                    {
                        if (!rows.TryGetValue(name, out List<Ch> list)) { rows[name] = list = new List<Ch>(); firstRow[name] = row; }
                        foreach (int c in Chosen(text, m.Length, pos++)) list.Add(new Ch { C = text[c], Row = row, Col = c + 1 });
                        list.Add(new Ch { C = ' ', Row = row, Col = text.Length + 1 });
                    }
                    continue;
                }
                if (Regex.IsMatch(line, @"^[ \t]*(RHTM|ADPB)[A-Za-z]"))
                    throw new Refused(row, 1, $"{line.TrimStart().Substring(0, 4)} is one row: it takes no letters after its name.");
                // A name that is nearly one of this compiler's (a song with its rows has none of the
                // chips whose parts such letters would be).
                Match near = Regex.Match(line, @"^(OP3|WAV|RHTM|ADPB)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                if (near.Success)
                {
                    string kind = near.Value.ToUpperInvariant();
                    string names = kind == "OP3" ? "The OP3 rows are OP3A to OP3L (capital letters)" : kind == "WAV" ? "The WAV rows are WAVA to WAVX (capital letters)" : $"The {kind} row is written {kind} (capital letters)";
                    bool named = kind.Length == 4 ? near.Value == kind : Regex.IsMatch(line, kind == "OP3" ? "^OP3[A-L]" : "^WAV[A-X]", RegexOptions.CultureInvariant);
                    throw new Refused(row, 1, names + (named ? ", and a blank comes after the row's name." : "."));
                }
                string trimmed = line.TrimStart(' ', '\t');
                if ((line[0] == ' ' || line[0] == '\t') && (TableTag.IsMatch(trimmed) || BendTag.IsMatch(trimmed) || OwnTag.IsMatch(trimmed) || MacroTag.IsMatch(trimmed)))
                    Warn(row, line.Length - trimmed.Length + 1, "This row is not read: a tag, a macro or a table starts at the row's first column.");
                if (trimmed.Length == 0 || trimmed[0] == ';' || line[0] == ' ' || line[0] == '\t') continue;
                if (otherRow < 0) otherRow = row;       // a row of another chip
            }
            voicesBelow = voiceText.ToString();
            if (otherRow < 0 && stray != null) throw stray;
            // With a package the OPL voices are the package's, and #opl3voice is not read (3.6).
            foreach (var (row, text) in voiceFiles)
                if (pack == null) ReadVoiceFile(row, text);
                else Warn(row, 1, $"#opl3voice is not used in a song with #opl4wavs: its OPL voices are those of the song and of the package '{packName}'.");
            foreach (var (number, p) in own) patches[number] = p;       // the song's own voices come before the file's
            foreach (var (row, text) in tags) ReadInstrument(row, text);
            foreach (var (number, ins) in instruments) CheckZones(number, ins);
            if (rows.Keys.Any(n => n.StartsWith("ADPB"))) ReadBank(pcm.row, pcm.text, firstRow.Where(x => x.Key.StartsWith("ADPB")).Min(x => x.Value));
            // An OP3 row is of the kind of the voices it picks: OPL voices, or the YM2608's (5.4).
            HashSet<string> compat = new();
            // (A row with pages is of one kind: its pages are read as one row here.)
            foreach (var g in rows.Keys.Where(n => n.StartsWith("OP3")).OrderBy(n => n, StringComparer.Ordinal).GroupBy(n => n.Substring(0, 4)))
            {
                List<Ch> all = g.SelectMany(n => Expand(rows[n], 0)).ToList();
                if (!PicksOpna(g.Key, all)) continue;
                compat.Add(g.Key); compatRows.Add((g.Key, g.Min(n => firstRow[n])));
                LostWrites(g.Key, all);
            }
            for (int c = 0; c < 6; c++) noHelper[c] = rows.Keys.Any(n => n.StartsWith("OP3" + (char)('G' + c)));
            // In a tick the OP3 rows write first, then the WAV rows, RHTM and ADPB (the wave part's writes together).
            foreach (string name in rows.Keys.Where(n => !compat.Contains(n.Substring(0, 4))).OrderBy(n => n.StartsWith("OP3") ? 0 : n.StartsWith("WAV") ? 1 : n.StartsWith("RHTM") ? 2 : 3).ThenBy(n => n, StringComparer.Ordinal))
            {
                bool fm = name.StartsWith("OP3"), rhythm = name.StartsWith("RHTM"), adpcm = name.StartsWith("ADPB");
                Track t = new() { Channel = rhythm ? Opl4Converter.RhythmChannel : adpcm ? Opl4Converter.AdpcmChannel : name[3] - 'A', Name = name, Row = firstRow[name], Fm = fm, Rhythm = rhythm, Adpcm = adpcm };
                t.Part = name.Substring(0, 4); t.Page = name.Length > 4 ? name[4] - '0' : 0;
                new Parser(this, Expand(rows[name], 0), t).Row();
                tracks.Add(t);
            }
            if (tracks.Count == 0 && compat.Count == 0) throw new Refused(1, 1, "The song has no OP3, WAV, RHTM or ADPB rows.");
            Channels();
            if (compat.Count > 0) ReadCompat(lines, mine, opnaVoice, op3Lines, compat, macroRows);
            if (Result.Errors.Count > 0) return;
            if (otherRow >= 0) ReadOther(lines, mine, opnaVoice, otherRow, macroRows);
            if (Result.Errors.Count > 0) return;
            if (compatText != null && otherText != null) EchoApart();
            // #opl4psg, #opl4scc: what the rows' driver wrote to the PSG and the SCC, turned down.
            bool psgPlays = (Other != null && (Other.Chips & 4) != 0) || YPsg, sccPlays = Other != null && (Other.Chips & 0x20) != 0;
            if (psgRow > 0 && !psgPlays) Warn(psgRow, 1, "#opl4psg: the song has no rows that play the MSX PSG (MSXD, MSXE, MSXF and the PSG's part of MSXG) and no y5,3.");
            if (sccRow > 0 && !sccPlays) Warn(sccRow, 1, "#opl4scc: the song has no SCC rows.");
            if (!psgPlays) psgDown = 0;
            if (!sccPlays) sccDown = 0;
            if (Other != null && (psgDown > 0 || sccDown > 0)) Other.Level(psgDown, sccDown);
        }
        // A row writes the MSX's PSG itself (y5,3,register,value).
        bool YPsg => tracks.Any(t => t.Events.Any(e => e.Kind == K.Y && e.A == 3));
        double psgDown, sccDown; int psgRow, sccRow;

        // ---- OP3 rows with YM2608 voices -------------------------------------------------------------
        // The kind of an OP3 row: true when it picks voices of the YM2608. A number is an OPL voice
        // when the song or the #opl3voice file has an OPL voice of that number; any other number,
        // and a voice picked by its name, is a voice of the YM2608 (the song's own of 38 values, or
        // one of the #voice file).
        bool PicksOpna(string name, List<Ch> s)
        {
            Ch opna = default; bool found = false; string oplText = null, opnaText = null; bool known = false;
            for (int i = 0; i < s.Count; i++)
            {
                if (s[i].C != '@') continue;
                int j = i + 1;
                if (j < s.Count && s[j].C == '"')
                {
                    int e = j + 1;
                    while (e < s.Count && s[e].C != '"') e++;
                    if (e >= s.Count) break;
                    if (!found) { found = true; opna = s[i]; opnaText = "a voice picked by its name"; }
                    i = e; continue;
                }
                while (j < s.Count && s[j].C is ' ' or '\t') j++;
                bool hex = j < s.Count && s[j].C == '$';
                if (hex) j++;
                bool Is(int k) => k < s.Count && (hex ? char.IsAsciiHexDigit(s[k].C) : char.IsAsciiDigit(s[k].C));
                if (!Is(j)) continue;
                int n = 0;
                while (Is(j) && n < 100_000) n = n * (hex ? 16 : 10) + Convert.ToInt32(s[j++].C.ToString(), 16);
                Patch p = PatchOf(n, s[i].Row, s[i].Col); bool old = p == null && oldVoices.Contains(n);
                if (p != null && !p.Opna) oplText ??= "@" + n;
                else if (!found) { found = true; opna = s[i]; opnaText = "@" + n; known = p != null || old; }
                if (p == null && !old && !HasOpnaVoiceFile())
                    throw new Refused(s[i].Row, s[i].Col, $"{name}: @{n}: there is no OPL voice {n} (@{n}:{{...}} of 26 or 50 values {VoicePlace}), and no YM2608 voice {n} either (@{n}:{{...}} of 38 values in the song; the voice file '{opnaVoiceFile}' is not there).");
                i = j - 1;
            }
            if (!found) return false;
            if (name[3] >= 'G')
                throw new Refused(opna.Row, opna.Col, known
                    ? $"{name}: {opnaText} is a YM2608 voice (38 values). OP3A to OP3F play YM2608 voices; {name} is a channel of 2 operators and takes OPL voices (26 values)."
                    : $"{name}: {opnaText} is not an OPL voice of the song (@n:{{...}} of 26 or 50 values {VoicePlace}). As a voice of the YM2608 it can be played on OP3A to OP3F only.");
            if (oplText != null)
                throw new Refused(opna.Row, opna.Col, $"{name}: {oplText} is an OPL voice and {opnaText} is {(known ? "a YM2608 voice (38 values)" : "not one (it is taken as a voice of the YM2608)")}: a row plays voices of one kind.");
            return true;
        }

        // A row with YM2608 voices is played by that chip's driver, and of what it writes the FM
        // part's registers come over (22h, 27h for FM3's mode, 28h, 30h to B6h). A y to another register (the SSG's,
        // the rhythm's, the ADPCM's, a timer's) has nowhere to go on the OPL4: it is left out, and said.
        void LostWrites(string name, List<Ch> s)
        {
            List<string> lost = new(); Ch first = default;
            for (int i = 0; i < s.Count; i++)
            {
                if (s[i].C != 'y') continue;
                List<int> values = new(); int j = i + 1;
                while (true)
                {
                    while (j < s.Count && s[j].C is ' ' or '\t') j++;
                    bool hex = j < s.Count && s[j].C == '$';
                    if (hex) j++;
                    int from = j, n = 0;
                    while (j < s.Count && (hex ? Uri.IsHexDigit(s[j].C) : char.IsAsciiDigit(s[j].C)) && j - from < 6) n = n * (hex ? 16 : 10) + Convert.ToInt32(s[j++].C.ToString(), 16);
                    if (j == from) { values.Clear(); break; }
                    values.Add(n);
                    while (j < s.Count && s[j].C is ' ' or '\t') j++;
                    if (j < s.Count && s[j].C == ',' && values.Count < 4) { j++; continue; }
                    break;
                }
                // y reg,value; y chip,port,reg,value (the song's first YM2608 is chip 0).
                if (values.Count != 2 && values.Count != 4) continue;
                int reg = values[values.Count - 2] & 255;
                bool fm = reg is 0x22 or 0x27 or 0x28 or (>= 0x30 and <= 0xB6);
                if (values.Count == 4 && values[0] != 0) { if (lost.Count == 0) first = s[i]; lost.Add($"chip {values[0]}"); }
                else if (!fm) { if (lost.Count == 0) first = s[i]; lost.Add($"{reg:X2}h"); }
                i = j - 1;
            }
            if (lost.Count > 0)
                Warn(first.Row, first.Col, $"{name}: {lost.Count} y command(s) write what is not the YM2608's FM part ({string.Join(", ", lost.Distinct().Take(6))}{(lost.Distinct().Count() > 6 ? ", ..." : "")}): the row plays on the OPL4, and these writes are left out.");
        }

        // The text one of the song's other compilers gets: line i as take[i] (null: the row left
        // blank, so that every row keeps its number). A macro that only rows left out use stays out
        // too (a ? in a macro makes MucoMSX compile the MSX rows as a packed score): those kept are
        // the ones the rows taken, or a macro kept already, call by number (or, when they use **,
        // every macro that holds no ? command).
        // That compiler takes a macro only on one row: one over several rows is put on its first, the
        // others left empty. places: such a row's columns (from 0) -> the row and column they are written at.
        static string TextFor(string[] lines, string[] take, List<(int number, int from, int to)> macroRows, Dictionary<int, (int row, int col)[]> places)
        {
            bool[] macro = new bool[lines.Length], keep = new bool[lines.Length];
            foreach (var (_, from, to) in macroRows) for (int k = from; k <= to && k < lines.Length; k++) macro[k] = true;
            StringBuilder calls = new();
            for (int i = 0; i < lines.Length; i++) if (take[i] != null && !macro[i]) calls.Append(take[i]).Append('\n');
            // (Of a number defined more than once the last is the song's, as in macros: the others stay out.)
            Dictionary<int, int> last = new();
            foreach (var (number, from, _) in macroRows) last[number] = from;
            HashSet<int> kept = new();
            for (bool more = true; more;)
            {
                more = false;
                foreach (var (number, from, to) in macroRows)
                {
                    if (kept.Contains(number) || last[number] != from) continue;
                    // (After ** a call's number is not the macro's: every macro without a ? command is kept.)
                    bool shifted = calls.ToString().Contains("**") && !string.Join("\n", lines.Skip(from).Take(to - from + 1)).Contains('?');
                    // (*031 and *$1F call macro 31.)
                    if (!shifted && !Regex.IsMatch(calls.ToString(), $@"\*[ \t]*(?:0*{number}(?![0-9])|\$0*{number:X}(?![0-9A-F]))", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) continue;
                    kept.Add(number); more = true;
                    for (int k = from; k <= to && k < lines.Length; k++) { calls.Append(lines[k]).Append('\n'); keep[k] = true; }
                }
            }
            string[] rows = new string[lines.Length];
            for (int i = 0; i < lines.Length; i++) rows[i] = macro[i] ? keep[i] ? lines[i] : "" : take[i] ?? "";
            foreach (var (_, from, to) in macroRows)
            {
                if (to <= from || to >= lines.Length || !keep[from]) continue;
                StringBuilder one = new(); List<(int row, int col)> at = new();
                for (int k = from; k <= to; k++)
                {
                    string line = Plain(lines[k]); int end = line.TrimEnd(' ', '\t', '\r').Length, c = 0;
                    if (k > from) while (c < end && line[c] is ' ' or '\t') c++;
                    for (; c < end; c++) { one.Append(line[c]); at.Add((k + 1, c + 1)); }
                    if (k < to) { one.Append(' '); at.Add((k + 1, end + 1)); }
                    else at.Add((k + 1, end + 1));
                    rows[k] = "";
                }
                rows[from] = one.ToString(); places[from + 1] = at.ToArray();
            }
            return string.Join("\n", rows) + "\n";
        }

        // Where a place of the text made by TextFor is in the song.
        static (int row, int col) Place(Dictionary<int, (int row, int col)[]> places, int row, int col)
            => col > 0 && places.TryGetValue(row, out var at) ? at[Math.Min(col - 1, at.Length - 1)] : (row, col);

        // The columns from a place to another of the same row; to the row's end when the other is on a later one.
        int Span((int row, int col) from, (int row, int col) to)
            => to.row == from.row ? to.col - from.col : (sourceLines != null && from.row >= 1 && from.row <= sourceLines.Length ? Plain(sourceLines[from.row - 1]).TrimEnd().Length + 1 : from.col + 1) - from.col;

        static CompileMessage PlacedBy(CompileMessage e, Func<int, int, (int row, int col)> place)
        {
            var (row, col) = place(e.Row, e.Col);
            return e with { Row = row, Col = col, Text = Regex.Replace(e.Text, @"row:(\d+) (col(?:umn)?):(\d+)", m => { var p = place(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[3].Value)); return $"row:{p.row} {m.Groups[2].Value}:{p.col}"; }) };
        }
        readonly Dictionary<int, (int row, int col)[]> compatPlaces = new(), otherPlaces = new();

        // The rows are compiled as a song for the YM2608 alone: OP3A B C D E F as its FM parts
        // A B C H I J (the row's name padded, so that every command keeps its column), with the
        // song's tags, YM2608 voices and macros. Its driver plays it; Opl4Other keeps what it
        // writes to the FM part in each tick, for the #opl4 converter (Converted, below).
        void ReadCompat(string[] lines, bool[] mine, bool[] opnaVoice, List<(int line, int head, string letters)> op3Lines, HashSet<string> compat, List<(int number, int from, int to)> macroRows)
        {
            string[] take = new string[lines.Length];
            Dictionary<int, (int head, string letters)> heads = new();
            foreach (var (line, head, letters) in op3Lines) heads[line] = (head, letters);
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i];
                if (heads.TryGetValue(i, out var h))
                {
                    // (The letters keep the digits of their pages: OP3A01C is A01C.)
                    StringBuilder parts = new(); bool keep = false;
                    foreach (char l in h.letters)
                    {
                        if (!char.IsDigit(l)) keep = compat.Contains("OP3" + l);
                        if (keep) parts.Append(char.IsDigit(l) ? l : "ABCHIJ"[l - 'A']);
                    }
                    // A [| |] of the line has a text for each row the line names: only those of these rows stay.
                    if (parts.Length > 0) take[i] = parts.ToString().PadRight(h.head) + Kept(Plain(line).PadRight(h.head).Substring(h.head), h.letters, compat);
                    continue;
                }
                if (mine[i] || line.Length == 0) continue;
                if (opnaVoice[i]) continue;             // (below the text: voicesBelow)
                // (the rows play no ADPCM and no SSG: the tags of those stay out, and a macro with a number of $1F, which
                // rows of OPL4 MML do not have)
                if (line[0] == '#') { if (!HexMacro.IsMatch(line) && !PcmTag.IsMatch(line) && !Regex.IsMatch(line, @"^#(SSGExtend|PCMInvert)(?![A-Za-z0-9_])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) take[i] = line; continue; }
                string trimmed = line.TrimStart(' ', '\t');
                if (trimmed.Length == 0 || trimmed[0] == ';' || line[0] == ' ' || line[0] == '\t') take[i] = line;
            }
            int row = compatRows.Min(x => x.row);
            compatText = Bends(TextFor(lines, take, macroRows, compatPlaces), i => heads.TryGetValue(i, out var h) ? h.letters : macroRows.Any(m => i >= m.from && i <= m.to) ? "" : null) + voicesBelow;
            CompileResult r = MucEngine.Compile(Encoding.Latin1.GetBytes(compatText), Open, joined: compatPlaces.Keys);
            if (bends.Count + compatPlaces.Count > 0) { r.Errors = r.Errors.Select(e => PlacedBy(e, Written)).ToList(); r.Warnings = r.Warnings.Select(e => PlacedBy(e, Written)).ToList(); }
            // (The rows compiled apart share the song's voices and tags: what both warn of is said once.)
            foreach (CompileMessage w in r.Warnings) if (!Result.Warnings.Contains(w)) Result.Warnings.Add(w);
            if (!r.Ok)
            {
                Result.Errors.AddRange(r.Errors.Select(e => Named(Said(Question(e)))));
                if (r.Errors.Count == 0) throw new Refused(row, 1, "The OP3 rows with YM2608 voices could not be compiled (as the YM2608's FM parts).");
                return;
            }
            if (Opl4Mub.IsStream(r.Mub)) throw new Refused(row, 1, "The OP3 rows with YM2608 voices could not be compiled apart from the other rows.");
            Compat = Opl4Other.BuildFm(r.Mub, Open, out string error, r.Data, bends.Count > 0 ? Bent : null);
            if (Compat == null) throw new Refused(row, 1, error ?? "The OP3 rows with YM2608 voices could not be played.");

            // A part that is too long is named by its letter in the song made here (A B C H I J): by its own.
            CompileMessage Named(CompileMessage e)
                => e.Code == "E0700" ? e with { Text = Regex.Replace(e.Text, @"Ch\.([ABCHIJ])(\d?):", m => $"Ch.OP3{"ABCDEF"["ABCHIJ".IndexOf(m.Groups[1].Value[0])]}{m.Groups[2].Value}:") } : e;

            // Another ? command on a row with a YM2608 voice: MUCOM88's compiler has none of them and does not say so.
            CompileMessage Question(CompileMessage e)
            {
                string line = e.Row > 0 && e.Row <= lines.Length ? lines[e.Row - 1] : "";
                Match m = e.Col > 0 && e.Col <= line.Length ? Regex.Match(line.Substring(e.Col - 1), @"^\?[A-Z]{2}", RegexOptions.CultureInvariant) : Match.Empty;
                return m.Success && Op3Row.IsMatch(line) ? e with { Text = $"{m.Value} is not taken by an OP3 row with a YM2608 voice (38 values): it is a command of the rows with OPL voices (of the ? commands these rows take ?DT and ?KE)." } : e;
            }
        }

        // ---- ?DT and ?KE on the OP3 rows with YM2608 voices ------------------------------------------
        // The YM2608's driver has neither. It is given a write in their place, so that it comes to it when the
        // row does (a repeat's and a macro's every time): ySE,operator,16 to 255, a value no SSG-EG register of
        // the chip has, which also tells the channel. Bent takes these writes out of what the driver wrote and
        // plays the commands on the row's pitches, as AdvanceFm does on the rows with OPL voices.
        sealed class BendCommand { public bool Ke, Plus; public int N; public int[] How; public string Text; }
        readonly List<BendCommand> bends = new();
        readonly Dictionary<int, int[]> bendCols = new();       // a row's columns (from 0) of the text given to the driver's compiler -> the song's
        const int BendsMost = 4 * 240;

        // The column of the song's row that column `col` (from 1) of the text for the driver's compiler stands for.
        (int row, int col) Written(int row, int col) => Place(compatPlaces, row, col > 0 && bendCols.TryGetValue(row, out int[] m) ? m[Math.Min(col - 1, m.Length - 1)] + 1 : col);

        // letters: a row's channels, "" of a macro's row, null: not a row of notes.
        string Bends(string text, Func<int, string> letters)
        {
            string[] rows = text.Split('\n'); bool ke = false;
            for (int i = 0; i < rows.Length; i++) if (letters(i) != null && Plain(rows[i]).Contains("?KE")) ke = true;
            for (int i = 0; i < rows.Length; i++)
            {
                string of = letters(i); if (of == null) continue;
                string line = Plain(rows[i]); if (!line.Contains("?DT") && !line.Contains("?KE") && !(ke && line.Contains('@'))) continue;
                StringBuilder to = new(); List<int> cols = new();
                void Put(string t, int col) { foreach (char c in t) { to.Append(c); cols.Add(col); } }
                for (int k = 0; k < line.Length; k++)
                {
                    // A voice ends ?KE, as on the other rows.
                    if (ke && line[k] == '@') Put(Mark(new BendCommand { Ke = true, N = Unset, Text = "-" }, i, k), k);
                    if (line[k] != '?' || k + 2 >= line.Length || line.Substring(k + 1, 2) is not ("DT" or "KE")) { Put(line[k].ToString(), k); continue; }
                    List<Ch> rest = new(); for (int c = k; c < line.Length; c++) { var (r, w) = Place(compatPlaces, i + 1, c + 1); rest.Add(new Ch { C = line[c], Row = r, Col = w }); }
                    Track t = new() { Name = of == "" ? "" : "OP3" + of, Row = i + 1, Fm = true };
                    int used = new Parser(this, rest, t).Asked(); Ev e = t.Events[^1];
                    BendCommand b = new() { Ke = e.Kind == K.Ke, N = e.A, Plus = e.Tie, How = e.He };
                    b.Text = $"{b.N}{(b.Plus ? "+" : "")}{(b.How == null ? "" : "," + string.Join(",", b.How))}";
                    string mark = Mark(b, i, k);
                    Put(mark.PadRight(used), k);
                    k += used - 1;
                }
                rows[i] = to.ToString(); bendCols[i + 1] = cols.Append(line.Length).ToArray();
            }
            return string.Join("\n", rows);

            static Refused Over((int row, int col) at, string text) => new(at.row, at.col, text);
            string Mark(BendCommand b, int i, int k)
            {
                int n = bends.FindIndex(x => x.Ke == b.Ke && x.Text == b.Text);
                if (n < 0) { n = bends.Count; bends.Add(b); }
                if (n >= BendsMost) throw Over(Place(compatPlaces, i + 1, k + 1), $"The OP3 rows with YM2608 voices have more than {BendsMost} different ?DT and ?KE commands.");
                return $"ySE,{n / 240 + 1},{n % 240 + 16}";
            }
        }

        // The driver's writes with the commands played: each channel's F-number is the row's own with the
        // cents of now, written in a tick in which either moves. (The special mode of FM3: its four pitches.)
        void Bent(List<List<int>> log)
        {
            int[] dt = new int[6], asked = new int[6], ke = new int[6], keys = new int[8], was = new int[6]; int[][] how = new int[6][];
            Env[] env = new Env[6]; bool[] ever = new bool[6];
            Array.Fill(ke, Unset);
            int[] pitch = new int[9], latch = new int[4]; Array.Fill(pitch, -1);      // block and F-number: six channels, FM3's other three operators
            foreach (List<int> tick in log)
            {
                List<int> o = new(); List<(int at, int slot)> places = new(); int told = 0;
                foreach (int w in tick)
                {
                    int port = w >> 16, reg = (w >> 8) & 255, val = w & 255, c = port * 3 + (reg & 3);
                    if (port > 1) { o.Add(w); continue; }
                    if (reg >= 0x90 && reg <= 0x9F && val >= 16 && (reg & 3) != 3)
                    {
                        // (an operator's registers: 1, 3, 2, 4)
                        int n = ((reg >> 2 & 3) switch { 0 => 0, 1 => 2, 2 => 1, _ => 3 }) * 240 + val - 16;
                        if (n >= bends.Count) { o.Add(w); continue; }
                        BendCommand b = bends[n]; ever[c] = true; told |= 1 << c;
                        if (b.Ke) { ke[c] = b.N; how[c] = b.How; }
                        else asked[c] = b.Plus ? Math.Max(-1200, Math.Min(1200, asked[c] + b.N)) : b.N;
                        continue;
                    }
                    if (port == 0 && reg == 0x28 && (val & 3) != 3)
                    {
                        int k = (val & 4) / 4 * 3 + (val & 3); bool on = (val & 0xF0) != 0, had = keys[k] != 0; keys[k] = val & 0xF0;
                        if (on && !had) { dt[k] = asked[k]; env[k] = ke[k] == Unset ? null : new Env(bendTables[ke[k]], how[k]); }
                        else if (!on && had) env[k]?.Release();
                        o.Add(w); continue;
                    }
                    if (reg is >= 0xA4 and <= 0xA6) { latch[port] = val; continue; }
                    if (reg is >= 0xAC and <= 0xAE && port == 0) { latch[2] = val; continue; }
                    int slot = reg is >= 0xA0 and <= 0xA2 ? c : reg is >= 0xA8 and <= 0xAA && port == 0 ? 6 + (reg & 3) : -1;
                    if (slot < 0) { o.Add(w); continue; }
                    pitch[slot] = (slot < 6 ? latch[port] : latch[2]) << 8 | val;
                    dt[slot < 6 ? slot : 2] = asked[slot < 6 ? slot : 2];
                    places.Add((o.Count, slot)); o.Add(-1); o.Add(-1);
                }
                int[] cents = new int[6];
                // (After & the driver writes nothing for the same note again: the key is still on.)
                for (int c = 0; c < 6; c++) if ((told >> c & 1) != 0 && keys[c] != 0) dt[c] = asked[c];
                for (int c = 0; c < 6; c++) { env[c]?.Next(); cents[c] = dt[c] + (env[c]?.Value ?? 0); }
                foreach (var (at, slot) in places) (o[at], o[at + 1]) = Pitch(slot, cents[slot < 6 ? slot : 2]);
                for (int c = 0; c < 6; c++)
                {
                    if (!ever[c] || cents[c] == was[c]) { was[c] = cents[c]; continue; }
                    was[c] = cents[c];
                    for (int slot = 0; slot < 9; slot++)
                    {
                        if ((slot < 6 ? slot : 2) != c || pitch[slot] < 0 || places.Any(x => x.slot == slot)) continue;
                        (int hi, int lo) = Pitch(slot, cents[c]); o.Add(hi); o.Add(lo);
                    }
                }
                tick.Clear(); tick.AddRange(o);
            }

            (int, int) Pitch(int slot, int cents)
            {
                int block = pitch[slot] >> 11 & 7, f = pitch[slot] & 0x7FF;
                if (cents != 0)
                {
                    double x = f * Math.Pow(2, cents / 1200.0);
                    while (x > 2047.4 && block < 7) { x /= 2; block++; }
                    f = Math.Min(2047, (int)Math.Round(x));
                }
                int port = slot is >= 3 and < 6 ? 1 : 0, low = slot < 6 ? 0xA0 + slot % 3 : 0xA8 + slot - 6;
                return (port << 16 | (low + 4) << 8 | block << 3 | f >> 8, port << 16 | low << 8 | f & 255);
            }
        }

        // The one message of MUCOM88's compiler that is the runtime's own and not a sentence of its
        // own: T divided by a C it cannot be worked out with.
        static CompileMessage Said(CompileMessage e)
            => e.Text.Contains("divide by zero", StringComparison.OrdinalIgnoreCase) ? e with { Text = "T cannot be worked out with this C (C is less than 4)." } : e;

        // Text after the } that ends a definition is not read, and that is said.
        void Trailing(int row, int end, string line, string what, int from = -1)
        {
            int at = from >= 0 ? from : line.LastIndexOf('}');
            if (at >= 0 && Uncommented(line.Substring(at + 1)).Trim().Length > 0)
                Warn(end + 1, at + 2, $"What follows the }} of {what} is not read: write it on a row of its own.");
        }

        // ---- the rows of other chips ---------------------------------------------------------------
        // They are compiled as a song of their own (the rows of this compiler blank, so that every
        // row keeps its number) and played by its driver; Opl4Other keeps what each tick writes.
        void ReadOther(string[] lines, bool[] mine, bool[] opnaVoice, int otherRow, List<(int number, int from, int to)> macroRows)
        {
            string[] take = new string[lines.Length];
            for (int i = 0; i < lines.Length; i++) take[i] = mine[i] || opnaVoice[i] ? null : lines[i];
            otherText = TextFor(lines, take, macroRows, otherPlaces) + voicesBelow;
            CompileResult r = MucEngine.Compile(Encoding.Latin1.GetBytes(otherText), Open, traceMsx: true, joined: otherPlaces.Keys);
            if (otherPlaces.Count > 0) { r.Errors = r.Errors.Select(e => PlacedBy(e, OtherAt)).ToList(); r.Warnings = r.Warnings.Select(e => PlacedBy(e, OtherAt)).ToList(); }
            // (The rows compiled apart share the song's voices and tags: what both warn of is said once.)
            foreach (CompileMessage w in r.Warnings) if (!Result.Warnings.Contains(w)) Result.Warnings.Add(w);
            if (!r.Ok)
            {
                Result.Errors.AddRange(r.Errors.Select(Said));
                if (r.Errors.Count == 0) throw new Refused(otherRow, 1, "The rows of the other chips could not be compiled.");
                return;
            }
            if (Opl4Mub.IsStream(r.Mub)) throw new Refused(otherRow, 1, "The rows of the other chips could not be compiled apart from the OP3, WAV, RHTM and ADPB rows.");
            Other = Opl4Other.Build(r.Mub, Open, out string error, r.Data);
            if (Other == null) throw new Refused(otherRow, 1, error ?? "The rows of the other chips could not be played.");
        }

        // ---- the echo (\) across the rows compiled apart ------------------------------------------
        // mucom88's compiler keeps the echo's setting (\=n,m) and the last nine notes from one row to
        // the next: a \ plays the n-th note back, whichever row played it. Here the OP3 rows with
        // YM2608 voices and the rows of the other chips are compiled as two songs, so what a row of
        // the one set or played does not reach a row of the other. The rows are read here the way
        // that compiler reads them (the YM2608's A to K, then the MSX rows, then the SCC's; a row's
        // lines in the order they are written; a repeat's and a macro's notes once), once together
        // and once apart, and a \ that would not play the same is said.
        string compatText, otherText;
        (int row, int col) OtherAt(int row, int col) => Place(otherPlaces, row, col);
        sealed class EchoEvent { public char Kind; public int N, M, Row, Col; public string Part; public int Lot; }
        static readonly Regex EchoRow = new(@"^([A-Z][A-Z0-9]*)[ \t]", RegexOptions.Compiled | RegexOptions.CultureInvariant);
        static readonly Regex EchoMacro = new(@"^#[ \t]*\*[ \t]*([0-9]+|\$[0-9A-Fa-f]+)[ \t]*\{", RegexOptions.Compiled | RegexOptions.CultureInvariant);

        static List<(string part, int rank, List<EchoEvent> events)> EchoRead(string text, int lot)
        {
            string[] lines = text.Split('\n');
            Dictionary<int, List<(char c, int row, int col)>> macros = new();
            Dictionary<string, List<(char c, int row, int col)>> parts = new(); List<string> order = new();
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i].TrimEnd('\r');
                Match mm = EchoMacro.Match(line);
                if (mm.Success)
                {
                    List<(char, int, int)> body = new(); int at = mm.Length; bool closed = false;
                    for (int k = i; k < lines.Length && !closed; k++, at = 0)
                    {
                        string l = lines[k].TrimEnd('\r');
                        for (; at < l.Length; at++) { if (l[at] == '}') { closed = true; break; } if (l[at] == ';') break; body.Add((l[at], k + 1, at + 1)); }
                        body.Add((' ', k + 1, l.Length + 1));
                        if (closed) i = k;
                    }
                    string id = mm.Groups[1].Value;
                    if (id[0] == '$' ? int.TryParse(id.AsSpan(1), System.Globalization.NumberStyles.HexNumber, null, out int number) : int.TryParse(id, out number)) macros[number] = body;
                    continue;
                }
                Match m = EchoRow.Match(line);
                if (!m.Success) continue;
                string head = m.Groups[1].Value, prefix = head.Length > 3 && (head.StartsWith("MSX") || head.StartsWith("SCC")) ? head.Substring(0, 3) : "";
                foreach (char l in head.Substring(prefix.Length))
                {
                    if (char.IsDigit(l)) continue;
                    string name = prefix + l;
                    if (!parts.TryGetValue(name, out var list)) { parts[name] = list = new(); order.Add(name); }
                    for (int c = m.Length; c < line.Length; c++) list.Add((line[c], i + 1, c + 1));
                    list.Add(('\n', i + 1, line.Length + 1));
                }
            }
            List<(string, int, List<EchoEvent>)> o = new();
            foreach (string name in order)
            {
                List<EchoEvent> events = new();
                EchoScan(parts[name], macros, name, lot, events, 0);
                int rank = name.Length == 1 ? name[0] - 'A' : (name.StartsWith("MSX") ? 100 : 200) + name[3] - 'A';
                o.Add((name, rank, events));
            }
            return o;
        }

        static void EchoScan(List<(char c, int row, int col)> s, Dictionary<int, List<(char c, int row, int col)>> macros, string part, int lot, List<EchoEvent> events, int depth)
        {
            for (int i = 0; i < s.Count; i++)
            {
                char c = s[i].c;
                if (c == ';') { while (i < s.Count && s[i].c != '\n') i++; continue; }
                if (c == '"') { i++; while (i < s.Count && s[i].c != '"' && s[i].c != '\n') i++; continue; }
                if (c == '$') { while (i + 1 < s.Count && Uri.IsHexDigit(s[i + 1].c)) i++; continue; }
                if (c == '?' || c == '@') { while (i + 1 < s.Count && char.IsAsciiLetter(s[i + 1].c)) i++; continue; }
                if (c == '*')
                {
                    int j = i + 1, n = 0; bool any = false;
                    while (j < s.Count && s[j].c is ' ' or '\t') j++;
                    bool hex = j < s.Count && s[j].c == '$';
                    if (hex) j++;
                    while (j < s.Count && (hex ? Uri.IsHexDigit(s[j].c) : char.IsAsciiDigit(s[j].c)) && n < 100_000) { n = n * (hex ? 16 : 10) + Convert.ToInt32(s[j++].c.ToString(), 16); any = true; }
                    if (any && depth < 8 && macros.TryGetValue(n, out var body)) EchoScan(body, macros, part, lot, events, depth + 1);
                    i = j - 1; continue;
                }
                if (c == '\\')
                {
                    int j = i + 1;
                    if (j < s.Count && s[j].c == '=')
                    {
                        int[] v = { 0, 0 }; j++;
                        for (int k = 0; k < 2; k++)
                        {
                            while (j < s.Count && s[j].c is ' ' or '\t') j++;
                            while (j < s.Count && char.IsAsciiDigit(s[j].c) && v[k] < 1000) v[k] = v[k] * 10 + s[j++].c - '0';
                            while (j < s.Count && s[j].c is ' ' or '\t') j++;
                            if (k == 0 && j < s.Count && s[j].c == ',') j++; else break;
                        }
                        events.Add(new EchoEvent { Kind = '=', N = Math.Clamp(v[0], 1, 9), M = v[1], Row = s[i].row, Col = s[i].col, Part = part, Lot = lot });
                        i = j - 1; continue;
                    }
                    events.Add(new EchoEvent { Kind = '\\', Row = s[i].row, Col = s[i].col, Part = part, Lot = lot });
                    continue;
                }
                if (c >= 'a' && c <= 'g') events.Add(new EchoEvent { Kind = 'n', Row = s[i].row, Col = s[i].col, Part = part, Lot = lot });
            }
        }

        // What each \ of the rows plays: its setting and the note it echoes (null: none yet).
        static Dictionary<EchoEvent, (int n, int m, EchoEvent set, EchoEvent note)> EchoPlay(IEnumerable<(string part, int rank, List<EchoEvent> events)> rows)
        {
            Dictionary<EchoEvent, (int, int, EchoEvent, EchoEvent)> o = new();
            int n = 1, m = 0; EchoEvent set = null; List<EchoEvent> notes = new();
            foreach (var (_, _, events) in rows.OrderBy(r => r.rank))
                foreach (EchoEvent e in events)
                {
                    if (e.Kind == '=') { n = e.N; m = e.M; set = e; }
                    else if (e.Kind == 'n') { notes.Add(e); if (notes.Count > 9) notes.RemoveAt(0); }
                    else o[e] = (n, m, set, notes.Count >= n ? notes[notes.Count - n] : null);
                }
            return o;
        }

        void EchoApart()
        {
            var a = EchoRead(compatText, 0); foreach (EchoEvent e in a.SelectMany(x => x.events)) (e.Row, e.Col) = Written(e.Row, e.Col);
            var b = EchoRead(otherText, 1); foreach (EchoEvent e in b.SelectMany(x => x.events)) (e.Row, e.Col) = OtherAt(e.Row, e.Col);
            if (!a.Concat(b).Any(r => r.events.Any(e => e.Kind == '\\'))) return;
            string Name(EchoEvent e) => e.Lot == 0 && e.Part.Length == 1 && "ABCHIJ".IndexOf(e.Part[0]) >= 0 ? "OP3" + (char)('A' + "ABCHIJ".IndexOf(e.Part[0])) : e.Part;
            var together = EchoPlay(a.Concat(b)); var apartA = EchoPlay(a); var apartB = EchoPlay(b);
            HashSet<string> saidSet = new(), saidNote = new();
            foreach (var row in a.Concat(b).OrderBy(r => r.rank))
                foreach (EchoEvent e in row.events)
                {
                    if (e.Kind != '\\') continue;
                    var one = together[e]; var own = (e.Lot == 0 ? apartA : apartB)[e];
                    string name = Name(e), kinds = "the OP3 rows with YM2608 voices and the rows of the other chips are compiled apart";
                    if ((one.n != own.n || one.m != own.m) && one.set != null && one.set.Lot != e.Lot)
                    {
                        if (saidSet.Add(name))
                            Warn(e.Row, e.Col, $"{name}: on mucom88 this echo (\\) plays with the \\={one.n},{one.m} of row {Name(one.set)}. Here {kinds}, so that setting does not reach this row and the echo plays with \\={own.n},{own.m}{(own.set == null ? " (the setting a song starts with)" : "")}. Write \\={one.n},{one.m} in this row, before the echo.");
                    }
                    else if (one.note != null && one.note != own.note && one.note.Lot != e.Lot)
                    {
                        if (saidNote.Add(name))
                            Warn(e.Row, e.Col, $"{name}: this echo (\\) comes before the row has played {one.n} note(s) of its own. On mucom88 it would play a note of the row compiled before it again (row {Name(one.note)}'s, were the rows of this song one song there). Here {kinds}, so that note does not reach this row and the echo plays {(own.note == null ? "no note of the song (the lowest pitch)" : $"a note of row {Name(own.note)} instead")}. Write the note out in place of the \\.");
                    }
                }
        }

        // ---- ADPB: the #pcm bank ---------------------------------------------------------------
        void ReadBank(int row, string name, int adpbRow)
        {
            if (name == null) throw new Refused(adpbRow, 1, "ADPB plays the samples of the #pcm bank, as the K part does: the song has no #pcm tag.");
            if (name.Length == 0) name = "MUCOMPCM.BIN";
            using (Stream s = Open?.Invoke(name))
            {
                if (s == null) throw new Refused(row, 1, $"#pcm: the file '{name}' is not there.");
                using MemoryStream m = new(); s.CopyTo(m); bank = m.ToArray();
            }
            string kind = bank.Length > 6 ? Encoding.ASCII.GetString(bank, 0, 4) : "";
            if (kind == "mda ")
            {
                // mucomDotNET's own bank of YM2608 ADPCM (driver.cs GetPCMTable): "mda ", the number of
                // samples less one, then for each its name, a zero, a byte, six bytes (two of them the
                // start and two the end, in the ADPCM memory's units of 4 bytes); the samples follow.
                int count = (bank[4] | bank[5] << 8) + 1, at = 6;
                mda = new();
                for (int k = 0; k < count; k++)
                {
                    while (at < bank.Length && bank[at] != 0) at++;
                    at += 2;
                    if (at + 6 > bank.Length) throw new Refused(row, 1, $"#pcm: '{name}' is cut short (its table of samples does not end).");
                    mda.Add((bank[at + 2] | bank[at + 3] << 8, bank[at + 4] | bank[at + 5] << 8, bank[at]));
                    at += 6;
                }
                mdaData = at;
                return;
            }
            if (bank.Length < 0x400 || kind is "mdbb" or "mdba")
                throw new Refused(row, 1, kind is "mdbb" or "mdba" ? $"#pcm: '{name}' is a bank for the YM2610 (ADPCM-A or ADPCM-B); ADPB plays the YM2608's."
                    : $"#pcm: '{name}' is not a MUCOM88 ADPCM bank (32 entries of 32 bytes, then the samples).");
        }
        List<(int Start, int End, int Volume)> mda; int mdaData;

        // The volume the bank gives sample n (the K part takes it for the sample's after vm1: driver.cs
        // GetPCMTable's fourth number, of which the driver keeps the low byte); 0: no such sample.
        public int BankVolume(int n)
        {
            if (mda != null) return n >= 1 && n <= mda.Count ? mda[n - 1].Volume : 0;
            for (int i = 0, k = 0; i < 32; i++)
                if (bank[i * 32] != 0 && ++k == n) return bank[i * 32 + 26];
            return 0;
        }

        // The wave of sample n of the bank, made when a row first chooses it; -1: the bank has no such
        // sample. n counts the entries that hold a sample (a name), as the K part's driver does.
        public int BankWave(int n, int row, int col)
        {
            if (bankWave.TryGetValue(n, out int have)) return have;
            if (mda != null)
            {
                if (n < 1 || n > mda.Count) return -1;
                int a = mdaData + mda[n - 1].Start * 4, b = mdaData + (mda[n - 1].End + 1) * 4;
                if (a >= bank.Length) return -1;
                if (BankKeep != null && !BankKeep.Contains(n)) return bankWave[n] = -2;
                RoomForBankWave(row, col);
                waves.Add(Opl4Converter.AdpcmWave(bank, a, Math.Min(b, bank.Length), false, int.MaxValue));
                return bankWave[n] = waves.Count - 1;
            }
            int at = -1;
            for (int i = 0, k = 0; i < 32 && at < 0; i++)
                if (bank[i * 32] != 0 && ++k == n) at = i * 32;
            if (at < 0) return -1;
            // Start and length as the K part's driver reads them: the address registers count 4 bytes.
            int start = bank[at + 28] | bank[at + 29] << 8, length = bank[at + 30] | bank[at + 31] << 8;
            int from = 0x400 + start * 4, to = 0x400 + (start + (length >> 2) + 1) * 4;
            if (from >= bank.Length) return -1;
            if (BankKeep != null && !BankKeep.Contains(n)) return bankWave[n] = -2;
            RoomForBankWave(row, col);
            waves.Add(Opl4Converter.AdpcmWave(bank, from, Math.Min(to, bank.Length), false, int.MaxValue));
            return bankWave[n] = waves.Count - 1;
        }

        // Of the bank's samples the MUB holds those ADPB plays. One a row only chose (@n, and no
        // note before the next @) is taken out here, and the RAM waves after it move up: the wave
        // numbers in the stream (08h + channel, a RAM wave where bit 0 of 20h + channel is set and
        // the number is 80h or more) are written anew. -> how many were taken out.
        int Prune()
        {
            List<int> gone = bankWave.Values.Where(w => w >= 0 && !BankPlayed.Contains(w)).Distinct().OrderBy(w => w).ToList();
            if (gone.Count == 0) return 0;
            int[] to = new int[waves.Count]; int next = 0;
            for (int w = 0; w < waves.Count; w++) to[w] = gone.Contains(w) ? -1 : next++;
            int[] high = new int[24];
            // (First without writing: a stream that names one of them after all is left as it is.)
            foreach (bool write in new[] { false, true })
            {
                Array.Clear(high);
                foreach (List<int> writes in ticks.Select(t => t.Out).Append(restore))
                    for (int k = 0; k < writes.Count; k++)
                    {
                        int w = writes[k], reg = w >> 8 & 255, val = w & 255;
                        if (w >> 16 != Opl4Converter.PortWave) continue;
                        if (reg >= 0x20 && reg <= 0x37) high[reg - 0x20] = val & 1;
                        if (reg < 0x08 || reg > 0x1F || high[reg - 0x08] == 0 || val < 0x80 || val - 0x80 >= to.Length) continue;
                        if (to[val - 0x80] < 0) return 0;
                        if (write) writes[k] = (w & ~0xFF) | (0x80 + to[val - 0x80]);
                    }
            }
            for (int k = gone.Count - 1; k >= 0; k--) waves.RemoveAt(gone[k]);
            return gone.Count;
        }

        // ---- OPL voices: @n:{ ... } in the song, or in the file of #opl3voice ------------------
        // A voice that starts on lines[i]: read into `into`; the index of its last line, or -1.
        // file: the name of the #opl3voice file the lines are of (its errors are shown at the tag's row).
        int VoiceAt(string[] lines, int i, Dictionary<int, Patch> into, int row, string file)
        {
            Match head = VoiceHead.Match(lines[i]);
            if (!head.Success) return -1;
            string where = file is null or "" ? "" : $"{file} line {i + 1}: ";      // (""): a voice of a package
            int top = file == null ? TopNumber("@") : file == "" ? Opl4Pack.Top : 255;
            if (head.Groups[1].Length > 4 || int.Parse(head.Groups[1].Value) > top) throw new Refused(row, 1, where + $"a voice number is 0 to {top}{(file == null ? More(top) : "")}.");
            int number = int.Parse(head.Groups[1].Value);
            List<int> values = new(); bool closed = false; int c = head.Length, first = i;
            for (; i < lines.Length && !closed; i++, c = 0)
            {
                string l = lines[i];
                while (c < l.Length)
                {
                    char ch = l[c];
                    if (ch == '}') { closed = true; break; }
                    if (ch == ';') break;
                    if (ch == '"')
                    {
                        int end = l.IndexOf('"', c + 1);
                        if (end < 0) throw new Refused(file == null ? i + 1 : row, file == null ? c + 1 : 1, where + $"@{number}: the name has no closing quote.");
                        c = end + 1; continue;
                    }
                    if (ch is ' ' or '\t' or ',') { c++; continue; }
                    int from = c; long v = 0;
                    if (ch == '$')
                    {
                        c++;
                        while (c < l.Length && char.IsAsciiHexDigit(l[c]) && v < 100000) v = v * 16 + Convert.ToInt32(l[c++].ToString(), 16);
                        if (c == from + 1) throw new Refused(file == null ? i + 1 : row, file == null ? from + 1 : 1, where + $"@{number}: $ needs a hexadecimal number.");
                    }
                    else if (char.IsAsciiDigit(ch)) while (c < l.Length && char.IsAsciiDigit(l[c]) && v < 100000) v = v * 10 + l[c++] - '0';
                    else throw new Refused(file == null ? i + 1 : row, file == null ? from + 1 : 1, where + $"@{number}: '{ch}' is not a value.");
                    values.Add((int)v);
                }
                if (closed) break;
            }
            if (!closed) throw new Refused(row, 1, where + $"@{number} has no closing brace.");
            int last = i;
            if (into.ContainsKey(number)) throw new Refused(file == null ? first + 1 : row, 1, where + $"@{number} is defined twice.");
            Refused Bad(string text) => new Refused(file == null ? first + 1 : row, 1, where + $"@{number}: {text}");
            Patch p = new() { Number = number, Row = first + 1 };
            if (values.Count == 38) { p.Opna = true; p.Values = values.ToArray(); }
            else
            {
                if (values.Count != 26 && values.Count != 50)
                    throw Bad($"an OPL voice has 26 values (2 operators) or 50 (4 operators), not {values.Count}.");
                p.Ops = values.Count == 50 ? 4 : 2; p.Fb = values[0]; p.Alg = values[1];
                if (p.Fb > 7) throw Bad($"FB is 0 to 7, not {p.Fb}.");
                if (p.Alg > (p.Ops == 4 ? 3 : 1)) throw Bad($"ALG is 0 to {(p.Ops == 4 ? 3 : 1)} with {p.Ops} operators, not {p.Alg}.");
                p.Op = new int[p.Ops][];
                for (int k = 0; k < p.Ops; k++)
                {
                    p.Op[k] = values.GetRange(2 + k * 12, 12).ToArray();
                    for (int f = 0; f < 12; f++)
                        if (p.Op[k][f] > OpLimit[f]) throw Bad($"operator {k + 1}'s {OpField[f]} is 0 to {OpLimit[f]}, not {p.Op[k][f]}.");
                }
                p.Carriers = (p.Ops == 4 ? Carriers4 : Carriers2)[p.Alg];
            }
            into[number] = p;
            return last;
        }

        void ReadVoiceFile(int row, string text)
        {
            string name = text.Split(';')[0].Trim();
            if (name.Length == 0) throw new Refused(row, 1, "#opl3voice: the file name is missing.");
            int number = -1;
            if (name.Contains(','))
            {
                // number, file.fui: one OPL instrument of Furnace as voice `number`.
                string[] f = name.Split(',').Select(x => x.Trim()).ToArray();
                if (f.Length != 2 || !int.TryParse(f[0], out number) || number < 0 || number > 255 || f[1].Length == 0)
                    throw new Refused(row, 1, "#opl3voice takes a text file of @n:{...} voices, or: number (0 to 255), file.fui (a Furnace OPL instrument).");
                name = f[1];
                if (!name.EndsWith(".fui", StringComparison.OrdinalIgnoreCase)) throw new Refused(row, 1, "#opl3voice: with a number the file is a Furnace instrument (.fui); a text file of @n:{...} voices is given without one.");
            }
            else if (name.EndsWith(".fui", StringComparison.OrdinalIgnoreCase))
                throw new Refused(row, 1, "#opl3voice: a Furnace instrument (.fui) is given with the voice's number: #opl3voice number, file.fui.");
            byte[] d;
            using (Stream s = Open?.Invoke(name))
            {
                if (s == null) throw new Refused(row, 1, $"#opl3voice: the file '{name}' is not there.");
                using MemoryStream m = new(); s.CopyTo(m); d = m.ToArray();
            }
            if (number >= 0)
            {
                Opl4Fui.Voice fv = Opl4Fui.ReadVoice(d, out string error);
                if (fv == null) throw new Refused(row, 1, $"#opl3voice: '{name}': {error}.");
                if (patches.ContainsKey(number)) throw new Refused(row, 1, $"#opl3voice: @{number} is defined twice.");
                patches[number] = new Patch { Number = number, Row = row, Ops = fv.Ops, Fb = fv.Fb, Alg = fv.Alg, Op = fv.Op, Carriers = (fv.Ops == 4 ? Carriers4 : Carriers2)[fv.Alg] };
                if (fv.Ignored.Count > 0)
                    Warn(row, 1, $"#opl3voice: '{name}': the instrument's {string.Join(", ", fv.Ignored.Distinct())} data (macros and the like) is not used.");
                return;
            }
            string[] lines = Encoding.Latin1.GetString(d).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            int before = patches.Count;
            for (int i = 0; i < lines.Length; i++)
            {
                int end = VoiceAt(lines, i, patches, row, name);
                if (end >= 0) i = end;
            }
            if (patches.Count == before) throw new Refused(row, 1, $"#opl3voice: '{name}' holds no @n:{{...}} voice.");
        }

        // Echo rows find their rows; no channel is taken twice (?PYn and the echo of such a row take n).
        void Channels()
        {
            foreach (Track t in tracks.Where(t => t.EchoOf != 0))
            {
                t.Source = tracks.FirstOrDefault(x => x.Name == "WAV" + t.EchoOf)
                    ?? throw new Refused(t.Row, -1, $"{t.Name}: ?EC{t.EchoOf} echoes WAV{t.EchoOf}, and the song has no such row.");
            }
            foreach (Track t in tracks.Where(t => t.Source != null))
            {
                Track at = t; int steps = 0;
                while (at.Source != null) { at = at.Source; if (++steps > tracks.Count) throw new Refused(t.Row, -1, $"{t.Name}: the echo rows echo each other in a circle."); }
                t.Poly = at.Poly;
            }
            // A row with pages is one channel: ?PY and ?EC are for rows of one page.
            foreach (var g in tracks.Where(t => t.Plain).GroupBy(t => t.Part).Where(g => g.Count() > 1))
            {
                Track many = g.FirstOrDefault(t => t.Poly > 1), echo = g.FirstOrDefault(t => t.EchoOf != 0);
                if (many != null) throw new Refused(many.Row, -1, $"{many.Name}: ?PY is for a row of one page ({g.Key} has pages {string.Join(", ", g.Select(t => t.Page))}: they take turns on one channel).");
                if (echo != null) throw new Refused(echo.Row, -1, $"{echo.Name}: ?EC is for a row of one page.");
                Track heard = tracks.FirstOrDefault(t => t.Source != null && t.Source.Part == g.Key);
                if (heard != null) throw new Refused(heard.Row, -1, $"{heard.Name}: ?EC echoes a row of one page, and {g.Key} has pages.");
            }
            string[] owner = new string[24 + 8];
            // RHTM takes wave channels 17-22 for its drums and keeps 23 for ADPB; ADPB takes 23.
            bool rhythm = tracks.Any(t => t.Rhythm), adpcm = tracks.Any(t => t.Adpcm);
            foreach (Track t in tracks.Where(t => t.Plain))
                for (int i = 0; i < t.Poly; i++)
                {
                    int c = t.Channel + i;
                    if (c >= 24) throw new Refused(t.Row, -1, $"{t.Name} takes {t.Poly} channels, which goes past WAVX.");
                    if ((rhythm && c >= Opl4Converter.RhythmChannel) || (adpcm && c == Opl4Converter.AdpcmChannel))
                        throw new Refused(t.Row, -1, rhythm
                            ? $"{t.Name}{(i > 0 ? $" takes {t.Poly} channels, and WAV{(char)('A' + c)}" : "")} is one of the wave channels RHTM takes (WAVR to WAVW its drums, WAVX kept for ADPB): a song with RHTM has WAVA to WAVQ."
                            : $"{t.Name}{(i > 0 ? $" takes {t.Poly} channels, and WAVX" : "")} is the wave channel ADPB plays on: a song with ADPB has WAVA to WAVW.");
                    if (owner[c] != null && tracks.First(x => x.Name == owner[c]).Part == t.Part) continue;
                    if (owner[c] != null)
                        throw new Refused(t.Row, -1, i == 0
                            ? $"{t.Name} is one of the {tracks.First(x => x.Name == owner[c]).Poly} channels {owner[c]} takes: that row is left empty."
                            : $"{t.Name} takes {t.Poly} channels, and WAV{(char)('A' + c)} is {owner[c]}'s.");
                    owner[c] = t.Name;
                }
        }

        string[] sourceLines;           // the song's text (Read), for the places the other compilers report
        (HashSet<int> Wav, HashSet<int> Msx)? ktUse;
        // The ?KT numbers the song's WAV rows (and #opl4wav lines) take, and those the rows of other
        // chips take. (A macro's ?KT is counted for neither.)
        static (HashSet<int> Wav, HashSet<int> Msx) KtUse(string[] lines)
        {
            HashSet<int> wav = new(), msx = new();
            foreach (string raw in lines)
            {
                if (raw.Length == 0 || raw[0] == '?' || raw[0] == ' ' || raw[0] == '\t' || raw[0] == ';') continue;
                bool own = WavRow.IsMatch(raw) || Opl4WavTag.IsMatch(raw);
                if (!own && (raw[0] == '#' || Op3Row.IsMatch(raw) || OneRow.IsMatch(raw))) continue;
                foreach (Match m in KtTaken.Matches(Uncommented(raw))) if (int.TryParse(m.Groups[1].Value, out int n)) (own ? wav : msx).Add(n);
            }
            return (wav, msx);
        }

        // ---- ?VL ?PL definitions (the song's alone: a package holds none) ----------------------------
        readonly Dictionary<int, NoteList> levelLists = new(), panLists = new();
        public NoteList ListOf(string kind, int number) => (kind == "VL" ? levelLists : panLists).TryGetValue(number, out NoteList l) ? l : null;
        void DefineList(int row, string kind, string digits, List<Ch> body)
        {
            if (digits.Length == 0 || digits.Length > 4 || int.Parse(digits) > 1023) throw new Refused(row, 1, $"?{kind}: the number is 0 to 1023.");
            int number = int.Parse(digits), i = 0;
            if (ListOf(kind, number) is NoteList was) throw new Refused(row, 1, $"?{kind}{number} is defined twice (row {was.Row}).");
            NoteList list = new() { Number = number, Row = row };
            Refused Bad(int at, string text)
            {
                // (past the last character: the last one that is no blank)
                if (at >= body.Count) { at = body.Count - 1; while (at > 0 && body[at].C is ' ' or '\t') at--; }
                return new Refused(at < 0 ? row : body[at].Row, at < 0 ? 1 : body[at].Col, $"?{kind}{number}, item {list.Items.Count + 1}: {text}");
            }
            bool Is(char c)
            {
                while (i < body.Count && body[i].C is ' ' or '\t') i++;
                if (i >= body.Count || (c != ' ' && body[i].C != c)) return false;
                if (c != ' ') i++;
                return true;
            }
            int Num(int low, int high, string what)
            {
                Is(' ');
                int at = i, v = 0; bool minus = false;
                if (i < body.Count && body[i].C is '-' or '+') minus = body[i++].C == '-';
                if (i >= body.Count || !char.IsAsciiDigit(body[i].C)) throw Bad(at, $"{what} is a whole number, {low} to {high}.");
                while (i < body.Count && char.IsAsciiDigit(body[i].C)) v = Math.Min(1_000_000, v * 10 + body[i++].C - '0');
                if (minus) v = -v;
                if (v < low || v > high) throw Bad(at, $"{what} is {low} to {high}, not {v}.");
                return v;
            }
            if (!Is(' ')) throw new Refused(row, 1, $"?{kind}{number} has no values.");
            do
            {
                int at = i; bool pair = kind == "VL" && Is('('); int q = 0;
                if (list.Items.Count == 0) list.Pairs = pair;
                else if (Is(' ') && pair != list.Pairs) throw Bad(at, "a list holds levels alone or (level,q) pairs alone, not both.");
                int value = kind == "PL" ? Num(-7, 7, "a pan") : Num(0, 127, "a level");
                if (pair)
                {
                    if (!Is(',')) throw Bad(i, "a pair is (level,q).");
                    q = Num(0, 255, "q");
                    if (!Is(')')) throw Bad(i, "a pair is (level,q), closed with ).");
                }
                if (Is(' ') && body[i].C != ',') throw Bad(i, "the values are set apart with commas, one after each.");
                list.Items.Add((value, q));
            }
            while (Is(','));
            (kind == "VL" ? levelLists : panLists)[number] = list;
        }

        // ---- ?VE ?KE ?PE ?KT definitions -----------------------------------------------------------
        void Define(int row, string kind, string digits, List<Ch> body, Group bases)
        {
            int top = TopNumber(kind);
            if (digits.Length == 0 || digits.Length > 4 || int.Parse(digits) > top) throw new Refused(row, 1, $"?{kind}: the number is 0 to {top}{More(top)}.");
            int number = int.Parse(digits);
            if (HasTable(kind, number)) throw new Refused(row, 1, $"?{kind}{number} is defined twice.");
            int speed = 100, depth = 100;
            if (bases.Success)
            {
                // ?KEn,speed,depth={: either may be left out (100).
                string[] given = bases.Value.Split(',').Skip(1).Select(x => x.Trim(' ', '\t')).ToArray();
                if (given.Length > 2) throw new Refused(row, bases.Index + 1, $"?KE{number} is defined with two base values at most: ?KE{number},speed,depth={{...}}.");
                for (int k = 0; k < given.Length; k++)
                {
                    if (given[k].Length == 0 && k + 1 < given.Length) continue;
                    if (!Regex.IsMatch(given[k], "^[0-9]{1,4}$") || int.Parse(given[k]) < 1)
                        throw new Refused(row, bases.Index + 1, $"?KE{number}: the base {(k == 0 ? "speed" : "depth")} is 1 to 9999{(given[k].Length == 0 ? "" : $", not {MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(given[k]))}")}.");
                    if (k == 0) speed = int.Parse(given[k]); else depth = int.Parse(given[k]);
                }
            }
            Define(row, kind, number, body, speed, depth);
        }

        // The table of a definition's text (the song's, or a package's: row 0).
        void Define(int row, string kind, int number, List<Ch> body, int speed, int depth)
        {
            int low = kind == "VE" ? 0 : kind == "PE" ? -7 : kind == "KE" ? -4800 : -1200, high = kind == "VE" ? 255 : kind == "PE" ? 7 : kind == "KE" ? 4800 : 1200;
            Table t = new() { Number = number, Row = row, Speed = speed, Depth = depth };
            List<int> flat = new();
            List<(int, int)> part = t.Main;
            int i = 0;
            Refused Bad(int at, string text) => new Refused(at < body.Count ? body[at].Row : row, at < body.Count ? body[at].Col : 1, $"?{kind}{number}: {text}");
            int Num(bool sign)
            {
                int at = i; bool minus = false; long v = 0;
                if (sign && i < body.Count && (body[i].C == '-' || body[i].C == '+')) minus = body[i++].C == '-';
                if (i < body.Count && body[i].C == '$')
                {
                    i++;
                    if (i >= body.Count || !char.IsAsciiHexDigit(body[i].C)) throw Bad(at, "$ needs a hexadecimal number.");
                    while (i < body.Count && char.IsAsciiHexDigit(body[i].C) && v < 1_000_000) v = v * 16 + Convert.ToInt32(body[i++].C.ToString(), 16);
                }
                else
                {
                    if (i >= body.Count || !char.IsAsciiDigit(body[i].C)) throw Bad(at, $"'{(at < body.Count ? body[at].C : ' ')}' is not a value.");
                    while (i < body.Count && char.IsAsciiDigit(body[i].C) && v < 1_000_000) v = v * 10 + body[i++].C - '0';
                }
                return minus ? -(int)v : (int)v;
            }
            while (true)
            {
                while (i < body.Count && (body[i].C is ' ' or '\t' or ',')) i++;
                if (i >= body.Count) break;
                int at = i; char c = body[i].C;
                if (kind != "KT" && c == 'L')
                {
                    i++;
                    if (t.HasRelease) throw Bad(at, "L is written before the /.");
                    if (t.LoopAt >= 0) throw Bad(at, "a table has one L.");
                    t.LoopAt = t.Main.Count;
                    continue;
                }
                if (kind != "KT" && c == '/')
                {
                    i++;
                    if (t.HasRelease) throw Bad(at, "a table has one /.");
                    if (t.Main.Count == 0) throw Bad(at, "a value comes before the /.");
                    t.HasRelease = true; part = t.Release;
                    continue;
                }
                int value = Num(sign: true);
                if (value < low || value > high) throw Bad(at, $"a value is {low} to {high}, not {value}.");
                int clocks = 1;
                if (i < body.Count && body[i].C == '%')
                {
                    if (kind == "KT") throw Bad(i, "a ?KT table has one value a note, without %.");
                    int pat = i++;
                    clocks = Num(sign: false);
                    int least = kind == "KE" ? 0 : 1;       // ?KE's %0: the next part starts at the value
                    if (clocks < least || clocks > 65535) throw Bad(pat, $"clocks (%) are {least} to 65535, not {clocks}.");
                }
                if (kind == "KT") flat.Add(value); else part.Add((value, clocks));
            }
            if (kind == "KT")
            {
                if (flat.Count != 12 && (flat.Count < 13 || flat.Count > 128))
                    throw new Refused(row, 1, $"?KT{number} has {flat.Count} values: a table has 12 (c to b, for every octave) or 13 to 128 (a value a semitone, from o1c).");
                pitchTables[number] = flat.ToArray();
                return;
            }
            if (t.Main.Count == 0) throw new Refused(row, 1, $"?{kind}{number} has no values.");
            if (t.LoopAt >= t.Main.Count) throw new Refused(row, 1, $"?{kind}{number}: nothing follows its L.");
            if (t.LoopAt >= 0 && t.Main.Skip(t.LoopAt).All(x => x.Item2 == 0)) throw new Refused(row, 1, $"?{kind}{number}: what follows its L takes no time (every value there has %0).");
            if (t.HasRelease && t.Release.Count == 0) throw new Refused(row, 1, $"?{kind}{number}: nothing follows its /.");
            (kind == "VE" ? volumeTables : kind == "KE" ? bendTables : panTables)[number] = t;
        }

        static string Uncommented(string line)
        {
            int at = line.IndexOf(';');
            return at < 0 ? line : line.Substring(0, at);
        }

        // A row's text as it is read: the memos ('...', for an editor) blank, so that nothing in them
        // is taken for a command or a comment, and the comment gone. Columns stay.
        static string Plain(string line)
        {
            if (!line.Contains('\'')) return Uncommented(line);
            char[] c = line.ToCharArray(); bool memo = false;
            for (int i = 0; i < c.Length; i++)
            {
                if (c[i] == '\'') { memo = !memo; c[i] = ' '; }
                else if (memo) c[i] = ' ';
                else if (c[i] == ';') return new string(c, 0, i);
            }
            return new string(c);
        }

        // *n: the macro's text in its place (MUCOM88's macros are text, so what a macro sets stays set).
        List<Ch> Expand(List<Ch> s, int depth) { int shift = 0; return Expand(s, depth, ref shift); }

        // **n: added to the numbers of the macros called after it in the row (mucomDotNET).
        List<Ch> Expand(List<Ch> s, int depth, ref int shift)
        {
            List<Ch> o = new();
            for (int i = 0; i < s.Count; i++)
            {
                if (s[i].C == '"')
                {
                    // (a voice's name)
                    int e = i + 1;
                    while (e < s.Count && s[e].Row == s[i].Row && s[e].C != '"') e++;
                    if (e < s.Count && s[e].C == '"') { while (i <= e) o.Add(s[i++]); i--; continue; }
                }
                // ! and : end the row: nothing after them is read.
                if (depth == 0 && s[i].C is ('!' or ':')) { o.Add(s[i]); break; }
                if (s[i].C != '*') { o.Add(s[i]); continue; }
                int j = i + 1, n = 0;
                bool set = j < s.Count && s[j].C == '*', minus = false;
                if (set) { j++; if (j < s.Count && s[j].C == '-') { minus = true; j++; } }
                if (j >= s.Count || !char.IsAsciiDigit(s[j].C)) throw new Refused(s[i].Row, s[i].Col, set ? "** needs a number (what is added to the macro numbers after it)." : "* needs a macro number.");
                while (j < s.Count && char.IsAsciiDigit(s[j].C)) { if (n < 1_000_000) n = n * 10 + s[j].C - '0'; j++; }
                if (n >= 1_000_000) throw new Refused(s[i].Row, s[i].Col, "The macro number is too large (0 to 99999).");
                i = j - 1;
                if (set) { shift = minus ? -n : n; continue; }
                n += shift;
                if (!macros.TryGetValue(n, out List<Ch> body)) throw new Refused(s[i].Row, s[i].Col, shift != 0 ? $"Macro *{n} is not defined (** adds {shift} to the number)." : $"Macro *{n} is not defined.");
                if (depth >= MaxMacroDepth) throw new Refused(s[i].Row, s[i].Col, $"Macros are nested more than {MaxMacroDepth} deep.");
                o.AddRange(Expand(body, depth + 1, ref shift));
                if (o.Count > MaxExpanded) throw new Refused(s[i].Row, s[i].Col, $"The row's macros make more than {MaxExpanded} characters of text.");
            }
            return o;
        }

        // [| a | b | c |] in a line for several rows: the kth row of the line takes the kth text
        // (mucomDotNET). The places of the characters the row at pos keeps.
        // A line's text for the rows that go to mucomDotNET's compiler: of each [| a | b |] the
        // texts of those rows stay (the others blank, so that every command keeps its column).
        static string Kept(string text, string letters, HashSet<string> compat)
        {
            List<bool> keep = new();
            for (int k = 0; k < letters.Length; k++)
            {
                if (char.IsDigit(letters[k])) continue;
                int pages = 0;
                while (k + 1 + pages < letters.Length && char.IsDigit(letters[k + 1 + pages])) pages++;
                for (int n = Math.Max(1, pages); n > 0; n--) keep.Add(compat.Contains("OP3" + letters[k]));
            }
            if (keep.All(x => x) || !text.Contains("[|")) return text;
            char[] to = text.ToCharArray();
            for (int c = 0; c + 1 < to.Length; c++)
            {
                if (text[c] != '[' || text[c + 1] != '|') continue;
                int alt = 0; bool had = false;                  // had: a text that stays came before
                for (c += 2; c < to.Length; c++)
                {
                    bool mine = alt < keep.Count && keep[alt];
                    if (text[c] == '|')
                    {
                        if (c + 1 < text.Length && text[c + 1] == ']') { c++; break; }
                        had |= mine; alt++;
                        to[c] = alt < keep.Count && keep[alt] && had ? '|' : ' ';
                        continue;
                    }
                    if (!mine) to[c] = ' ';
                }
            }
            return new string(to);
        }

        static IEnumerable<int> Chosen(string text, int from, int pos)
        {
            bool on = false;
            for (int c = from; c < text.Length; c++)
            {
                if (!on && text[c] == '[' && c + 1 < text.Length && text[c + 1] == '|')
                {
                    c += 2; on = true;
                    for (int left = pos; left > 0 && on;)
                    {
                        if (c >= text.Length) { on = false; break; }
                        if (text[c++] != '|') continue;
                        if (c < text.Length && text[c] == ']') { c++; on = false; } else left--;
                    }
                    c--;
                    continue;
                }
                if (on && text[c] == '|')
                {
                    // The row's own text is over: on to the |] that closes them all.
                    int end = text.IndexOf("|]", c, StringComparison.Ordinal);
                    c = end < 0 ? text.Length : end + 1;
                    on = false;
                    continue;
                }
                yield return c;
            }
        }

        // ---- #opl4wav ------------------------------------------------------------------------------
        static readonly Regex NoteName = new(@"^o([0-9])([a-g])([+#-]?)$", RegexOptions.CultureInvariant);
        static readonly Regex NoteRange = new(@"^o([0-9])([a-g])([+#-]?)-o([0-9])([a-g])([+#-]?)$", RegexOptions.CultureInvariant);
        static readonly int[] Semitone = { 9, 11, 0, 2, 4, 5, 7 };      // a b c d e f g

        // o4c is MIDI note 60 (as the SSG rows count octaves).
        static int Midi(string octave, string name, string accidental)
            => 12 * (int.Parse(octave) + 1) + Semitone[name[0] - 'a'] + (accidental == "" ? 0 : accidental == "-" ? -1 : 1);

        void ReadInstrument(int row, string text)
        {
            string blockText = null; int storeBits = 0;
            text = text.Split(';')[0];
            int open = text.IndexOf('{');
            if (open >= 0)
            {
                int close = text.LastIndexOf('}');
                if (close < open) throw new Refused(row, 1, "#opl4wav: the {commands} have no closing brace.");
                if (text.Substring(close + 1).Trim().Length > 0) throw new Refused(row, 1, "#opl4wav: nothing can follow the {commands}.");
                blockText = text.Substring(open + 1, close - open - 1);
                text = text.Substring(0, open);
                // ?SB8, ?SB12: the bits the wav is stored in (it is the file's, not a command the row plays).
                Match sb = StoreBits.Match(blockText);
                if (sb.Success)
                {
                    if (sb.NextMatch().Success) throw new Refused(row, 1, "#opl4wav: ?SB is written once.");
                    if (sb.Groups[1].Value is not ("8" or "12" or "16")) throw new Refused(row, 1, "#opl4wav: ?SB takes 8, 12 or 16 (the bits the wav is stored in).");
                    storeBits = int.Parse(sb.Groups[1].Value);
                    blockText = blockText.Remove(sb.Index, sb.Length);
                    if (blockText.Trim().Length == 0) blockText = null;
                }
            }
            string[] f = text.Split(',').Select(x => x.Trim()).ToArray();
            if (f.Length < 4 || f.Length > 6) throw new Refused(row, 1, "#opl4wav takes: number, name, file, volume[, base note[, range]] [{commands}].");
            if (!int.TryParse(f[0], out int number) || number < 1 || number > Opl4Pack.Slots) throw new Refused(row, 1, $"#opl4wav: the number is 1 to {Opl4Pack.Slots}.");
            if (f[2].Length == 0) throw new Refused(row, 1, "#opl4wav: the file name is missing.");
            if (!int.TryParse(f[3], out int volume) || volume < 0 || volume > 100) throw new Refused(row, 1, "#opl4wav: the volume is 0 to 100.");
            int level = Level(volume);
            if (f[2].EndsWith(".fui", StringComparison.OrdinalIgnoreCase))
            {
                // A Furnace MultiPCM instrument: its samples, their ranges of notes, its envelope and LFO.
                if (f.Length > 4 && (f[4].Length > 0 || (f.Length > 5 && f[5].Length > 0)))
                    throw new Refused(row, 1, "#opl4wav: a Furnace instrument (.fui) brings its own base notes and ranges; the line takes number, name, file, volume [{commands}].");
                if (storeBits != 0) throw new Refused(row, 1, "#opl4wav: ?SB is for wav files (a Furnace instrument's samples have their own bits).");
                if (instruments.ContainsKey(number)) throw new Refused(row, 1, $"#opl4wav {number}: a Furnace instrument (.fui) is the whole instrument; the number has another line.");
                Instrument whole = instruments[number] = LoadFui(row, f[2], level);
                wholeInstruments[number] = "a Furnace instrument (.fui)";
                if (blockText != null) Block(row, number, whole, blockText);
                return;
            }
            // "@12" in the file's place: instrument 12 of the package of #opl4wavs.
            Match packed = Regex.Match(f[2], @"^@([0-9]{1,4})$", RegexOptions.CultureInvariant);
            if (packed.Success && f.Skip(4).All(x => x.Length == 0))
            {
                if (storeBits != 0) throw new Refused(row, 1, "#opl4wav: ?SB is for wav files (a package's samples have their own bits).");
                Instrument of = Packed(row, packed);
                if (instruments.ContainsKey(number)) throw new Refused(row, 1, $"#opl4wav {number}: {f[2]} is the whole instrument; the number has another line.");
                Instrument whole = instruments[number] = new Instrument { Damp = of.Damp, Reverb = of.Reverb, Direct = of.Direct, LfoOff = of.LfoOff, Block = of.Block };
                foreach (Zone z in of.Zones) whole.Zones.Add(new Zone { Sample = z.Sample, Row = row, Base = z.Base, Low = z.Low, High = z.High, Tl = Level(z.Volume * volume / 100.0) });
                wholeInstruments[number] = f[2];
                if (blockText != null) Block(row, number, whole, blockText);
                return;
            }
            if (wholeInstruments.TryGetValue(number, out string kind)) throw new Refused(row, 1, $"#opl4wav {number}: {kind} is the whole instrument; the number has another line.");
            Zone zone; Instrument from = null;
            if (packed.Success)
            {
                // Its sample alone, for the notes and with the base note the line gives.
                from = Packed(row, packed);
                if (from.Zones.Count != 1) throw new Refused(row, 1, $"#opl4wav: {f[2]} has {from.Zones.Count} ranges of its own, so the line gives no base note and no range: number, name, {f[2]}, volume [{{commands}}].");
                if (storeBits != 0) throw new Refused(row, 1, "#opl4wav: ?SB is for wav files (a package's samples have their own bits).");
                zone = new() { Sample = from.Zones[0].Sample, Row = row, Base = from.Zones[0].Base, Tl = Level(from.Zones[0].Volume * volume / 100.0) };
            }
            else
            {
                Sample sample = Load(row, f[2], storeBits);
                zone = new() { Sample = sample, Row = row, Base = sample.Unity >= 0 ? sample.Unity : 60, Tl = level };
            }
            if (f.Length > 4 && f[4].Length > 0)
            {
                Match m = NoteName.Match(f[4]);
                if (!m.Success) throw new Refused(row, 1, $"#opl4wav: the base note is written like o4c or o3f+, not '{f[4]}'.");
                zone.Base = Midi(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value);
            }
            if (f.Length > 5 && f[5].Length > 0)
            {
                Match m = NoteRange.Match(f[5]);
                if (!m.Success) throw new Refused(row, 1, $"#opl4wav: the range is written like o1c-o4b, not '{f[5]}'.");
                zone.Low = Midi(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value);
                zone.High = Midi(m.Groups[4].Value, m.Groups[5].Value, m.Groups[6].Value);
                if (zone.High < zone.Low) throw new Refused(row, 1, "#opl4wav: the range ends below where it starts.");
            }
            if (!instruments.TryGetValue(number, out Instrument ins))
                instruments[number] = ins = from == null ? new Instrument() : new Instrument { Damp = from.Damp, Reverb = from.Reverb, Direct = from.Direct, LfoOff = from.LfoOff, Block = from.Block };
            ins.Zones.Add(zone);
            if (blockText != null) Block(row, number, ins, blockText);
        }

        void Block(int row, int number, Instrument ins, string blockText)
        {
            if (ins.BlockRow > 0) throw new Refused(row, 1, $"#opl4wav {number}: the {{commands}} are written on one of its lines only (row {ins.BlockRow} has them).");
            List<Ch> chars = new();
            // (Columns are not the row's: the line was read as Shift-JIS up to the brace.)
            foreach (char c in blockText) chars.Add(new Ch { C = c, Row = row, Col = 1 });
            Track t = new();
            new Parser(this, chars, t).Block();
            // (After the commands the package's instrument has of its own: the line's win.)
            ins.Block = ins.Block == null ? t.Events : ins.Block.Concat(t.Events).ToList(); ins.BlockRow = row;
        }

        // The numbers whose one line is the whole instrument (a .fui, or an instrument of the package).
        readonly Dictionary<int, string> wholeInstruments = new();
        // A volume of 0 to 100 (a percentage of the level) as total level steps of 0.375 dB.
        static int Level(double volume) => volume <= 0 ? 127 : Math.Min(127, (int)Math.Round(-20 * Math.Log10(volume / 100.0) / 0.375));

        // ---- #opl4wavs: a package of instruments (.o4w, Opl4Pack.cs; section 3.5 of the document) ----
        void ReadPack(int row, string text)
        {
            if (pack != null) throw new Refused(row, 1, $"#opl4wavs is written twice (row {packRow}): a song takes one package.");
            string name = text.Split(';')[0].Trim();
            if (name.Length > 1 && name[0] == '"' && name[^1] == '"') name = name.Substring(1, name.Length - 2);
            if (name.Length == 0) throw new Refused(row, 1, "#opl4wavs takes the file of a package of OPL4 waves (.o4w).");
            byte[] d;
            using (Stream s = Open?.Invoke(name))
            {
                if (s == null) throw new Refused(row, 1, $"#opl4wavs: the file '{name}' is not there.");
                // (a package can be 100 MB: no more copies of it than one)
                if (s.CanSeek) s.ReadExactly(d = new byte[s.Length - s.Position]);
                else { using MemoryStream m = new(); s.CopyTo(m); d = m.ToArray(); }
            }
            pack = Opl4Pack.Read(d, out string error);
            if (pack == null) throw new Refused(row, 1, $"#opl4wavs: '{name}': {error}.");
            packName = name; packRow = row;
        }

        // Instrument n of the package, or null. row: the row of its samples' errors; atRow, atCol: where
        // the song takes it (the errors of its commands and of the tables they take).
        Instrument FromPack(int row, int n, int atRow, int atCol)
        {
            if (pack == null || n < 1 || n > Opl4Pack.Slots || pack.Instruments[n] == null) return null;
            if (packMade.TryGetValue(n, out Instrument have)) return have;
            Opl4Pack.Ins x = pack.Instruments[n];
            if (x.Ranges.Count == 0) throw new Refused(row, 1, $"#opl4wavs: '{packName}': instrument {n} has no sample to play.");
            Instrument ins = new() { Damp = x.Damp, Reverb = x.Reverb, Direct = x.Direct, LfoOff = x.LfoOff };
            foreach (var (low, high, sample, volume, shift) in x.Ranges)
                ins.Zones.Add(new Zone { Sample = PackSample(row, sample, x.Env), Row = row, Low = low, High = high, Base = pack.Samples[sample].Base - shift, Volume = x.Volume * volume / 100.0, Tl = Level(x.Volume * volume / 100.0) });
            if (x.Commands.Length > 0)
            {
                (packIns, askRow, askCol) = (n, atRow, atCol);
                Track t = new();
                OfPack(atRow, atCol, $"the commands of instrument {n}", x.Name, x.Commands, () => { new Parser(this, PackChars(x.Commands), t).Block(); return 0; });
                packIns = 0; ins.Block = t.Events;
            }
            return packMade[n] = ins;
        }

        // Its instrument for a #opl4wav line that names it (@n).
        Instrument Packed(int row, Match name)
        {
            if (pack == null) throw new Refused(row, 1, $"#opl4wav: {name.Value} is an instrument of the package of #opl4wavs, and the song has no #opl4wavs.");
            return FromPack(row, int.Parse(name.Groups[1].Value), row, 1) ?? throw new Refused(row, 1, $"#opl4wav: the package '{packName}' has no instrument {name.Groups[1].Value}.");
        }

        // Sample k of the package with an envelope: a wave header, so the same data with another
        // envelope is another wave (its sound data are stored once).
        Sample PackSample(int row, int k, byte[] env)
        {
            string key = k + ":" + Convert.ToHexString(env);
            if (packSamples.TryGetValue(key, out Sample have)) return have;
            Opl4Pack.Sound s = pack.Samples[k];
            string which = $"#opl4wavs: '{packName}': sample {k + 1}{(s.Name.Length > 0 ? $" ({s.Name})" : "")}";
            bool loops = s.LoopStart >= 0;
            int n = loops ? s.LoopEnd : s.Length, limit = loops ? 65535 : 65534;
            if (n == 0) throw new Refused(row, 1, $"{which} has no sound data.");
            if (s.Rate <= 0) throw new Refused(row, 1, $"{which} has no rate.");
            if (n > limit) throw new Refused(row, 1, $"{which} has {n} samples; a wave holds {limit} at most{(loops ? "" : " when it plays once")}.");
            // (The silent sample at the end, and 12 bits by twos: as LoadFui has them.)
            int bits = s.Bits == 12 && loops && n % 2 != 0 ? 16 : s.Bits;
            short[] pcm = new short[loops ? n : bits == 12 && n % 2 == 0 ? n + 2 : n + 1];
            Array.Copy(pack.Pcm(s, n), pcm, n);
            return packSamples[key] = new Sample
            {
                Wave = -1, Waiting = new Opl4Converter.RamWave { Pcm = pcm, Loop = loops ? s.LoopStart : n, Bits = bits, Env = env },
                Rate = s.Rate, Unity = s.Base, Length = n, Loops = loops,
            };
        }

        readonly Dictionary<string, Instrument> fuiFiles = new(StringComparer.OrdinalIgnoreCase);

        // A Furnace MultiPCM instrument (docs/OPL4_MML.TXT 3.4): each sample a RAM wave with the
        // instrument's envelope and LFO in its header, the sample map as ranges of notes.
        Instrument LoadFui(int row, string name, int level)
        {
            if (!fuiFiles.TryGetValue(name, out Instrument made))
            {
                byte[] d;
                using (Stream s = Open?.Invoke(name))
                {
                    if (s == null) throw new Refused(row, 1, $"#opl4wav: the file '{name}' is not there.");
                    using MemoryStream m = new(); s.CopyTo(m); d = m.ToArray();
                }
                Opl4Fui.Wave w = Opl4Fui.ReadWave(d, out string error);
                if (w == null) throw new Refused(row, 1, $"#opl4wav: '{name}': {error}.");
                byte[] env = { (byte)(w.Lfo[0] << 3 | w.Lfo[1]), (byte)(w.Env[0] << 4 | w.Env[1]), (byte)(w.Env[2] << 4 | w.Env[3]), (byte)(w.Env[5] << 4 | w.Env[4]), (byte)w.Lfo[2] };
                List<Sample> made2 = new();
                for (int k = 0; k < w.Samples.Count; k++)
                {
                    Opl4Fui.WaveSample fs = w.Samples[k];
                    bool loops = fs.LoopStart >= 0;
                    // The OPL4 plays a loop forwards only.
                    if (loops && fs.LoopMode != 0) throw new Refused(row, 1, $"#opl4wav: '{name}': sample {k + 1} loops backwards or back and forth; the OPL4 loops forwards only.");
                    int n = loops ? fs.LoopEnd : fs.Pcm.Length, limit = loops ? 65535 : 65534;
                    if (n == 0) throw new Refused(row, 1, $"#opl4wav: '{name}': sample {k + 1} has no sound data.");
                    if (fs.Rate <= 0) throw new Refused(row, 1, $"#opl4wav: '{name}': sample {k + 1} has no rate.");
                    if (n > limit) throw new Refused(row, 1, $"#opl4wav: '{name}': sample {k + 1} has {n} samples; a wave holds {limit} at most{(loops ? "" : " when it plays once")}.");
                    if (waves.Count >= Opl4Converter.MaxRamWaves) throw new Refused(row, 1, $"#opl4wav: a song has {Opl4Converter.MaxRamWaves} wav files at most.");
                    // One that plays once ends on a silent sample of its own; 12-bit samples are stored in pairs.
                    // (A looping one of an odd length is stored in 16 bits, with the same values.)
                    int bits = fs.Bits == 12 && loops && n % 2 != 0 ? 16 : fs.Bits;
                    short[] pcm = new short[loops ? n : bits == 12 && n % 2 == 0 ? n + 2 : n + 1];
                    Array.Copy(fs.Pcm, pcm, n);
                    waves.Add(new Opl4Converter.RamWave { Pcm = pcm, Loop = loops ? fs.LoopStart : n, Bits = bits, Env = env });
                    made2.Add(new Sample { Wave = waves.Count - 1, Rate = fs.Rate, Length = n, Loops = loops });
                }
                made = new Instrument { Damp = w.Damp, Reverb = w.Reverb, Direct = w.Direct, LfoOff = w.LfoOff };
                // A sample's rate is that of o4c (Furnace's C-4); a range's shift moves the note played.
                if (w.Map == null) made.Zones.Add(new Zone { Sample = made2[w.First], Row = row, Base = 60 });
                else foreach (var (low, high, sample, shift) in w.Map) made.Zones.Add(new Zone { Sample = made2[sample], Row = row, Base = 60 - shift, Low = low, High = high });
                if (w.Ignored.Count > 0)
                    Warn(row, 1, $"#opl4wav: '{name}': the instrument's {string.Join(", ", w.Ignored.Distinct())} data (macros and the like) is not used.");
                fuiFiles[name] = made;
            }
            // (The same file under another number: the same waves, at that line's volume.)
            Instrument ins = new() { Damp = made.Damp, Reverb = made.Reverb, Direct = made.Direct, LfoOff = made.LfoOff };
            foreach (Zone z in made.Zones) ins.Zones.Add(new Zone { Sample = z.Sample, Row = row, Base = z.Base, Low = z.Low, High = z.High, Tl = level });
            return ins;
        }

        void CheckZones(int number, Instrument ins)
        {
            List<Zone> z = ins.Zones.OrderBy(x => x.Low).ToList();
            for (int i = 1; i < z.Count; i++)
                if (z[i].Low <= z[i - 1].High)
                    throw new Refused(z[i].Row, 1, $"#opl4wav {number}: the ranges of rows {Math.Min(z[i - 1].Row, z[i].Row)} and {Math.Max(z[i - 1].Row, z[i].Row)} overlap.");
            ins.Zones = z;
        }

        // The zone a note is played with: the one whose range holds it, or else the nearest.
        static Zone ZoneFor(Instrument ins, int note)
        {
            Zone best = null; int far = int.MaxValue;
            foreach (Zone z in ins.Zones)
            {
                int d = note < z.Low ? z.Low - note : note > z.High ? note - z.High : 0;
                if (d < far) { far = d; best = z; }
            }
            return best;
        }

        // store: the bits ?SB asks for (0: the file's own).
        // "*noise" in place of a wav file's name: white noise the compiler makes (the OPL4's wave
        // part has no noise of its own). 32,768 samples of 8 bits at 44,100 Hz, played round and
        // round; its base note is o4c unless the line says another, so each octave below halves
        // the rate the noise changes at. The page makes the same samples (opl4-wave.js noiseSample).
        public const string NoiseName = "*noise";
        public const int NoiseLength = 32768;
        static byte[] NoiseWav()
        {
            using MemoryStream m = new();
            using BinaryWriter w = new(m);
            void Id(string id) => w.Write(Encoding.ASCII.GetBytes(id));
            Id("RIFF"); w.Write(4 + 24 + 68 + 8 + NoiseLength); Id("WAVE");
            Id("fmt "); w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(44100); w.Write(44100); w.Write((short)1); w.Write((short)8);
            Id("smpl"); w.Write(60);
            w.Write(0); w.Write(0); w.Write(22676); w.Write(60); w.Write(0); w.Write(0); w.Write(0); w.Write(1); w.Write(0);
            w.Write(0); w.Write(0); w.Write(0); w.Write(NoiseLength - 1); w.Write(0); w.Write(0);
            Id("data"); w.Write(NoiseLength);
            uint x = 0x2545F491;                     // xorshift32: the same numbers every time
            for (int k = 0; k < NoiseLength; k++)
            {
                x ^= x << 13; x ^= x >> 17; x ^= x << 5;
                w.Write((byte)(x >> 24));
            }
            w.Flush();
            return m.ToArray();
        }

        Sample Load(int row, string name, int store = 0)
        {
            string key = store == 0 ? name : name + "\n" + store;
            if (samples.TryGetValue(key, out Sample have)) return have;
            byte[] d;
            if (name.Equals(NoiseName, StringComparison.OrdinalIgnoreCase)) d = NoiseWav();
            else using (Stream s = Open?.Invoke(name))
            {
                if (s == null) throw new Refused(row, 1, $"#opl4wav: the file '{name}' is not there.");
                using MemoryStream m = new(); s.CopyTo(m); d = m.ToArray();
            }
            if (d.Length < 12 || Encoding.ASCII.GetString(d, 0, 4) != "RIFF" || Encoding.ASCII.GetString(d, 8, 4) != "WAVE")
                throw new Refused(row, 1, $"#opl4wav: '{name}' is not a wav file.");
            int format = 0, channels = 0, rate = 0, bits = 0, dataAt = -1, dataSize = 0, unity = -1, loopStart = -1, loopEnd = -1;
            for (int at = 12; at + 8 <= d.Length;)
            {
                string id = Encoding.ASCII.GetString(d, at, 4);
                long size = BitConverter.ToUInt32(d, at + 4);
                int body = at + 8, len = (int)Math.Min(size, d.Length - body);
                if (id == "fmt " && len >= 16)
                {
                    format = BitConverter.ToUInt16(d, body); channels = BitConverter.ToUInt16(d, body + 2);
                    rate = BitConverter.ToInt32(d, body + 4); bits = BitConverter.ToUInt16(d, body + 14);
                    if (format == 0xFFFE && len >= 26) format = BitConverter.ToUInt16(d, body + 24);    // WAVE_FORMAT_EXTENSIBLE
                }
                else if (id == "data" && dataAt < 0) { dataAt = body; dataSize = len; }
                else if (id == "smpl" && len >= 36)
                {
                    unity = (int)Math.Min(127, BitConverter.ToUInt32(d, body + 12));
                    if (BitConverter.ToUInt32(d, body + 28) > 0 && len >= 60)
                    {
                        loopStart = (int)Math.Min(int.MaxValue, BitConverter.ToUInt32(d, body + 44));
                        loopEnd = (int)Math.Min(int.MaxValue, BitConverter.ToUInt32(d, body + 48));
                    }
                }
                if (size > int.MaxValue - 16) break;
                at = body + (int)size + (int)(size & 1);
            }
            if (rate <= 0 || dataAt < 0) throw new Refused(row, 1, $"#opl4wav: '{name}' has no sound data.");
            if (format != 1 || (bits != 8 && bits != 16)) throw new Refused(row, 1, $"#opl4wav: '{name}' is not 8-bit or 16-bit PCM.");
            if (channels != 1) throw new Refused(row, 1, $"#opl4wav: '{name}' has {channels} channels; a wav for the OPL4 is mono.");
            int n = dataSize / (bits / 8);
            bool loops = loopStart >= 0 && loopEnd >= loopStart && loopStart < n;
            if (loops) n = Math.Min(n, loopEnd + 1);         // what follows the loop is never played
            if (n == 0) throw new Refused(row, 1, $"#opl4wav: '{name}' has no sound data.");
            // A wave's last sample is at 65,534 at most; one that plays once ends with a silent sample
            // of its own, which it then stays on (the OPL4 always goes back to the loop point).
            int limit = loops ? 65535 : 65534;
            if (n > limit) throw new Refused(row, 1, $"#opl4wav: '{name}' has {n} samples; a wave holds {limit} at most{(loops ? "" : " when it plays once")}.");
            if (store > bits) throw new Refused(row, 1, $"#opl4wav: ?SB{store}: '{name}' has {bits} bits.");
            if (store == bits) store = 0;
            // 12 bits: two samples in three bytes, so an even number of them. A wave that plays once gets
            // one more silent sample; one that loops and has an odd length stays in 16 bits.
            if (store == 12 && loops && n % 2 != 0)
            {
                store = 0;
                Warn(row, 1, $"#opl4wav: ?SB12: '{name}' loops and has an odd number of samples ({n}), so it stays in 16 bits (12 bits are stored two samples at a time).");
            }
            short[] pcm = new short[loops ? n : store == 12 && n % 2 == 0 ? n + 2 : n + 1];
            for (int i = 0; i < n; i++)
                pcm[i] = bits == 8 ? (short)((d[dataAt + i] - 128) << 8) : BitConverter.ToInt16(d, dataAt + i * 2);
            if (waves.Count >= Opl4Converter.MaxRamWaves) throw new Refused(row, 1, $"#opl4wav: a song has {Opl4Converter.MaxRamWaves} wav files at most.");
            // The envelope a new instrument has: AR 15, D1R 15, DL 0, D2R 0, RC 15, RR 15, no LFO.
            waves.Add(new Opl4Converter.RamWave { Pcm = pcm, Loop = loops ? loopStart : n, Bits = store != 0 ? store : bits, Env = new byte[] { 0x00, 0xFF, 0x00, 0xFF, 0x00 } });
            Sample made = new() { Wave = waves.Count - 1, Rate = rate, Unity = unity, Length = n, Loops = loops };
            samples[key] = made;
            return made;
        }

        // ---- running the rows ---------------------------------------------------------------------
        // What a channel is to sound in a tick. The rows work these out; Apply writes what differs
        // from the registers, and an echo row applies those of its row some ticks later.
        struct Sound
        {
            public bool On, Start, Key, Mute, Direct, Damp, Reset, LfoOff;
            public int Wave, R38, R20, E1, E2, E3, Tl, Pan;     // Wave: the wave number, 0-511. E1 to E3, Lfo, Am: -1 leaves the register as the wave's header set it
            public int Lfo, Am;
            public override string ToString() => On ? $"{(Start ? 1 : 0)}{(Key ? 1 : 0)}{(Mute ? 1 : 0)}{(Direct ? 1 : 0)}{(Damp ? 1 : 0)}{(Reset ? 1 : 0)}{(LfoOff ? 1 : 0)}.{Wave}.{R38}.{R20}.{E1}.{E2}.{E3}.{Lfo}.{Am}.{Tl}.{Pan}" : "-";
        }

        // A table (?VE ?KE ?PE) as one note runs it.
        sealed class Env
        {
            public readonly Table T;
            List<(int To, int Clocks)> part; int seg, k, from;
            public int Value; public bool Done;
            // ?KEn,speed,depth,start: the part is measured in units (a clock of the table is the base
            // speed's), and at is where in it the note is. low / over: the value the part starts at (a
            // fraction only where the key went off between two values); now / nowOver: the one it is at.
            readonly int speed, depth; readonly bool scaled; bool first; long at; Int128 low, over = 1, now, nowOver = 1;

            public Env(Table t, int[] how = null)
            {
                T = t; part = t.Main; from = Value = t.Main[0].To;
                for (int i = 0; i < part.Count && part[i].Clocks == 0; i++) from = Value = part[i].To;
                if (how == null) return;
                scaled = first = true; speed = how[0]; depth = how[1];
                low = now = from;
                Move(how[2], true);
            }
            public bool ReleaseDone => Done && part == T.Release;

            // Past the end: back to L, or done. False: done.
            bool Around()
            {
                if (seg < part.Count) return true;
                if (part == T.Main && T.LoopAt >= 0) seg = T.LoopAt; else Done = true;
                return !Done;
            }

            // One clock on: a part of n clocks is at its value on its nth.
            public void Next()
            {
                if (Done) return;
                if (scaled)
                {
                    // (The first clock of the note is at the start it was given.)
                    if (first) first = false; else Move(speed, false);
                    return;
                }
                while (part[seg].Clocks == 0)
                {
                    from = Value = part[seg++].To;
                    if (!Around()) return;
                }
                var (to, n) = part[seg];
                k++;
                Value = from + (int)Math.Round((double)(to - from) * k / n, MidpointRounding.AwayFromZero);
                if (k < n) return;
                from = Value = to; k = 0;
                seg++; Around();
            }

            // units on. Where they lead to L or past the table's end, what is left of them is dropped:
            // the place is L, and the value the last one reached. (start: only the end holds it.)
            void Move(long units, bool start)
            {
                at += units;
                while (!Done)
                {
                    // (With nothing left to go, a %0 waits for the next clock: this one has the value before it.)
                    if (at == 0) break;
                    while (part[seg].Clocks == 0)
                    {
                        low = now = part[seg++].To; over = nowOver = 1;
                        if (!Around()) { Show(); return; }
                    }
                    long n = (long)part[seg].Clocks * T.Speed;
                    if (at < n) { now = low * (n - at) + (Int128)part[seg].To * over * at; nowOver = over * n; break; }
                    at -= n; low = now = part[seg++].To; over = nowOver = 1;
                    if (at > 0)
                    {
                        int next = seg;
                        while (next < part.Count && part[next].Clocks == 0 && !(part == T.Main && next == T.LoopAt)) next++;
                        if (next == part.Count || (!start && part == T.Main && next == T.LoopAt)) at = 0;
                    }
                    if (seg == part.Count) Around();
                }
                Show();
            }

            // The depth, and the one rounding to cents.
            void Show()
            {
                Int128 a = now * depth, b = nowOver * T.Depth;
                int v = (int)((Int128.Abs(a) * 2 + b) / (b * 2));
                Value = Math.Max(-4800, Math.Min(4800, a < 0 ? -v : v));
            }

            // The key goes off: on to what follows "/", from the value it has now.
            public void Release()
            {
                if (!T.HasRelease || part == T.Release) return;
                part = T.Release; seg = 0; k = 0; from = Value; Done = false;
                at = 0; low = now; over = nowOver; first = false;
            }

            public string Key() => scaled ? $"{T.Number}*{speed}.{depth}:{(part == T.Release ? 1 : 0)}.{seg}.{at}.{low}.{over}.{Value}.{(Done ? 1 : 0)}{(first ? 1 : 0)}"
                : $"{T.Number}:{(part == T.Release ? 1 : 0)}.{seg}.{k}.{from}.{Value}.{(Done ? 1 : 0)}";
        }

        // MUCOM88's software LFO (M), stepped as mucomDotNET's driver steps it (music2.cs prcLFO).
        sealed class Lfo
        {
            public bool On, Cont;
            public int Delay, DelayWork, Count, CountWork, Delta, DeltaWork, Peak, PeakWork;
            public void Reset() { DelayWork = Delay; Cont = false; }
            public void Reset2() { PeakWork = Peak >> 1; DeltaWork = Delta; }

            // One tick: the step to take now, or null. again: called when the LFO starts anew.
            public int? Tick(Action again)
            {
                if (!On) return null;
                if (!Cont) { Reset(); Reset2(); again?.Invoke(); CountWork = Count; Cont = true; }
                if (DelayWork != 0) { DelayWork--; return null; }
                if (Count == 0) return null;                // the driver's counter never comes back to 0
                if (--CountWork != 0) return null;
                CountWork = Count;
                if (PeakWork == 0) { DeltaWork = -DeltaWork; PeakWork = Peak; }
                if (PeakWork > -1) PeakWork--;              // MD0: the driver's goes on down, and never turns
                return DeltaWork;
            }

            public string Key() => On || Cont ? $"{(On ? 1 : 0)}{(Cont ? 1 : 0)}.{Delay}.{DelayWork}.{Count}.{CountWork}.{Delta}.{DeltaWork}.{Peak}.{PeakWork}" : "";
        }

        sealed class Slide
        {
            public int From, To, Len, Start, Last;
            public int At(int tick) => From + (int)Math.Round((double)(To - From) * Math.Min(tick - Start, Len) / Len, MidpointRounding.AwayFromZero);
            public bool Over(int tick) => tick - Start >= Len;
            public string Key(int tick) => $"{From}.{To}.{Len}.{tick - Start}";
        }

        // One channel of a row and the note it sounds (a row has one, with ?PYn it has n).
        sealed class Tone
        {
            public int Channel; public Zone Zone; public int Note = -1, Cents;
            public bool Start, Key, Releasing, Silent = true, Mute;
            public int Age, Qf, BaseTl, PanBase;
            public int[] He;
            public int Ls = Unset, Lv = Unset, La = Unset; public bool Rv, Damp, LfoOff;    // ?LS ?LV ?LA ?RV as the note took them
            public int Bend;                                 // cents M and { } have moved the note by
            public int[] Env; public int EnvPhase, EnvCnt;   // E: MUCOM88's software envelope (1 attack, 2 decay, 3 sustain, 4 release)
            public Env Ve, Ke, Pe;
            public int OnTick = -1, OffTick = -1, EndedTick = -1;
            public double Left = double.PositiveInfinity, RelLeft, RelTotal;      // samples of a wave that plays once; seconds of release
            public int R38 = -1, R20, Oct, Fn; public double Rate;
            public Sound Out;
            // How far the envelope generator has fallen, in dB, and the samples played; and of a
            // channel taken from a note that still sounded, how far under full that was, in dB, and
            // how fast it fell (Pass.Cut; NaN: none was). Only for what the song is told of its cut
            // releases: not in State.
            public double Eg, Played, CutDb = double.NaN, CutFall;

            public string State() =>
                $"{(Zone == null ? -1 : Zone.GetHashCode())}.{Note}.{Cents}.{(Key ? 1 : 0)}{(Releasing ? 1 : 0)}{(Silent ? 1 : 0)}{(Mute ? 1 : 0)}.{Age}.{Qf}.{BaseTl}.{PanBase}."
                + $"{(He == null ? "-" : string.Join('.', He))}.{Ls}.{Lv}.{La}.{(Rv ? 1 : 0)}{(Damp ? 1 : 0)}{(LfoOff ? 1 : 0)}.{Ve?.Key()}.{Ke?.Key()}.{Pe?.Key()}.{R38}.{R20}."
                + (Bend != 0 || Env != null ? $"b{Bend}.{(Env == null ? "-" : string.Join('.', Env))}.{EnvPhase}.{EnvCnt}." : "")
                + (Silent ? "" : $"{(double.IsInfinity(Left) ? -1 : Math.Round(Left))}.{(Key ? 0 : Math.Round(RelLeft * 1e6))}");
        }

        // The pages of a row (mucomDotNET): rows that take turns on one channel. The page whose note
        // started last has the channel (music2.cs FMSUBC, PLAY: currentPageNo, keyOnCh).
        sealed class Part
        {
            public List<Voice> Pages = new();
            public Voice Current;               // the page whose settings are on the chip
            public Voice KeyOn;                 // the page that keyed on in this tick: a later page's note is skipped
            public bool Many => Pages.Count > 1;
        }

        sealed class Voice
        {
            public Part P; public int PageNote = -1;      // the last note the page played
            public Track T; public int Pc, Counter;
            public Dictionary<int, int> Left = new();       // LoopEnd event -> passes left
            public bool Ended, Held, TieIn, TieOut;
            public Instrument Ins;
            public int V = 15, Tl = -1;                     // Tl >= 0: ?TL was written after v
            public int Pan, Detune, Q, Ld = Unset; public bool Es = true;       // the row's own (Ld unset: as the instrument has it)
            public int[] He;                                 // the row's, to the next @
            public int Ve = Unset, Ke = Unset, Pe = Unset, Kt = Unset, KtStart, Qf = Unset;
            public NoteList Vl, Pl, VlL, PlL; public int VlAt, PlAt, VlAtL, PlAtL;       // ?VL ?PL: the list, its next item; and what they were at L
            public int Ls = Unset, Lv = Unset, La = Unset, Rv = Unset;      // ?LS ?LV ?LA ?RV: the row's, to the next @
            public int InsLs = Unset, InsLv = Unset, InsLa = Unset, InsRv = Unset;
            // The instrument's {commands}: until a row command of the kind or the next @.
            public int InsPan = Unset, InsDetune = Unset, InsQ = Unset;
            public int[] InsHe;
            public int InsVe = Unset, InsKe = Unset, InsPe = Unset, InsKt = Unset, InsKtStart, InsQf = Unset;
            public int Qd; public Ev Late; public bool OnTime;      // ?QD: its clocks, the note it holds back, and whether the next note is not delayed
            public Slide VolSlide, PanSlide;
            public Tone[] Tones; public Tone Cur;
            public readonly Dictionary<(int row, int col), double> Cuts = new();    // the notes that cut a release that is heard, and how far that was under them in dB
            // A voice for State: a morph's (@a,b,n) has the number of the voice it goes to and operators of its own.
            static string Voiced(Patch p) => p == null ? "-1" : p.Number + ":" + p.Ops + "." + p.Fb + "." + p.Alg + ":" + string.Join('.', p.Op.SelectMany(x => x));
            public int FirstLoop = -1, LoopLength = -1, Wraps, EndTick;
            // An echo row: the sounds of Source, Delay ticks late.
            public Voice Source; public int Delay, Atten, PanMove; public bool PanFlip;
            public Sound[][] Ring;                           // its sounds of the last ticks, when a row echoes it
            // An OP3 row: the voice @ chose, the one its channel holds (loaded when a note starts), ?OW.
            public Patch Patch, Loaded; public int[] Ow, LoadedOw;
            public int FmNote = -1, FmF, FmBlock; public bool FmKey, FmStart;
            // An OP3 row's ?VE, ?KE, ?VS and ?QF (stage 11): the note's tables, the slide of v, the clocks since the key on.
            public Env FmVe, FmKe; public Slide FmSlide; public int FmAge, FmQf; public bool FmRel; public double FmHzNow;
            public int[] KeHow, InsKeHow;                    // ?KEn,speed,depth,start (null: the table as it is)
            public int Dt, FmDt;                             // ?DT: the row's, and that of the note it plays
            // RHTM: the drums @ chose, v's levels, p's pans. ADPB: the wave @ chose, the note it plays.
            // (RHTM's pages: the levels, pans and hits are those of page 0; a page has its own @.)
            public int RMask, RTotal = 63, RDump, RHits; public int[] RLevel = new int[6], RPan = { 3, 3, 3, 3, 3, 3 };
            public int ASample = -1, ADelta, ACode = -1; public bool AKey, AStart;
            public int AVolReg = 8;                         // ADPB after vm1: v, added to the sample's own volume (8 until a v after vm1: what the driver's K part starts with, music2.cs FMINITex)
            // MUCOM88's and mucomDotNET's effects (stage 8), as the driver keeps them of a part.
            public Lfo Lf = new();                          // M
            public int FNum, FBlk, FmDetune; public bool FLive;     // an OP3 row's pitch as the YM2608's F-number and block: M and { } move it
            public bool TlLfo, TlEver; public int TlSlots, TlBase, TlVal, TlNow = -1;      // MT
            public bool PortaOn, PortaCont; public int PortaFrom, PortaTo, PortaTotal, PortaWork, PortaBefore;
            public bool RevOn, RevMode, RevTail; public int RevVol;         // R Rm RF
            public int VMode; public int[] VTable, VOps = { 255, 255, 255, 255 };   // vm, v a,b,c,d
            public int AutoPan, PanCount, PanWork, PanIx;   // p4-p6
            public int[] RAuto = new int[6], RCount = new int[6], RWork = new int[6], RIx = new int[6];
            public int HVib = Unset, HAm = Unset;           // H
            public Patch MorphFrom, MorphTo; public int MorphWait, MorphWork; public bool MorphAgain, Rewrite, FmLoad;     // @a,b
            public int[] Env; public int EnvPhase, EnvCnt;  // E (ADPB's own; a WAV row's notes keep theirs)
            public int AOff, ABase; public bool APitch;     // ADPB: a slide's part of the delta-N; the pitch has moved

            string Effects()
            {
                StringBuilder b = new();
                b.Append("|fx").Append(Lf.Key());
                if (T.Fm) b.Append('.').Append(FNum).Append('.').Append(FBlk).Append(FLive ? 'l' : '-').Append(FmDetune).Append('.').Append(Dt).Append('.').Append(FmDt);
                if (TlEver) b.Append(".t").Append(TlLfo ? 1 : 0).Append(TlSlots).Append('.').Append(TlBase).Append('.').Append(TlVal).Append('.').Append(TlNow);
                if (PortaOn) b.Append(".p").Append(PortaCont ? 1 : 0).Append(PortaFrom).Append('.').Append(PortaTo).Append('.').Append(PortaTotal).Append('.').Append(PortaWork).Append('.').Append(PortaBefore);
                if (RevOn || RevMode || RevTail) b.Append(".r").Append(RevOn ? 1 : 0).Append(RevMode ? 1 : 0).Append(RevTail ? 1 : 0).Append(RevVol);
                if (VMode != 0) b.Append(".v").Append(VMode).Append(VTable == null ? "" : string.Join('.', VTable)).Append('.').Append(string.Join('.', VOps));
                if (AutoPan != 0) b.Append(".a").Append(AutoPan).Append('.').Append(PanCount).Append('.').Append(PanWork).Append(AutoPan == 6 ? "" : "." + PanIx);
                if (T.Rhythm && RAuto.Any(x => x != 0))
                    b.Append(".a").Append(string.Join('.', RAuto)).Append('.').Append(string.Join('.', RCount)).Append('.').Append(string.Join('.', RWork)).Append('.').Append(string.Join('.', RIx.Select((x, i) => RAuto[i] == 6 ? 0 : x)));
                if (HVib != Unset || HAm != Unset) b.Append(".h").Append(HVib).Append('.').Append(HAm);
                if (MorphTo != null)
                {
                    b.Append(".m").Append(MorphFrom.Number).Append('.').Append(MorphTo.Number).Append('.').Append(MorphWait).Append('.').Append(MorphWork).Append(MorphAgain ? 1 : 0)
                        .Append('.').Append(Patch.Fb).Append('.').Append(Patch.Alg);
                    foreach (int[] op in Patch.Op) b.Append('.').Append(string.Join('.', op));
                }
                if (Env != null) b.Append(".e").Append(string.Join('.', Env)).Append('.').Append(EnvPhase).Append('.').Append(EnvCnt);
                if (T.Adpcm) b.Append(".o").Append(AOff).Append('.').Append(ABase).Append('.').Append(AVolReg);
                return b.Length == 3 ? "" : b.ToString();
            }

            public string Key(int tick)
            {
                StringBuilder b = new();
                b.Append(Pc).Append(',').Append(Counter).Append(',').Append(Ended ? 1 : 0).Append(Held ? 1 : 0).Append(TieIn ? 1 : 0).Append(TieOut ? 1 : 0)
                    .Append(',').Append(Ins == null ? -1 : Ins.GetHashCode())
                    .Append(',').Append(V).Append(',').Append(Tl).Append(',').Append(Pan).Append(',').Append(Detune).Append(',').Append(Q).Append(',').Append(Ld).Append(Es ? 1 : 0)
                    .Append(',').Append(InsPan).Append(',').Append(InsDetune).Append(',').Append(InsQ)
                    .Append(',').Append(He == null ? "-" : string.Join('.', He)).Append(',').Append(InsHe == null ? "-" : string.Join('.', InsHe))
                    .Append(',').Append(Ve).Append('.').Append(Ke).Append('.').Append(Pe).Append('.').Append(Kt).Append('.').Append(KtStart).Append('.').Append(Qf)
                    .Append(',').Append(InsVe).Append('.').Append(InsKe).Append('.').Append(InsPe).Append('.').Append(InsKt).Append('.').Append(InsKtStart).Append('.').Append(InsQf)
                    .Append(',').Append(Ls).Append('.').Append(Lv).Append('.').Append(La).Append('.').Append(Rv).Append('.').Append(InsLs).Append('.').Append(InsLv).Append('.').Append(InsLa).Append('.').Append(InsRv)
                    .Append(',').Append(VolSlide?.Key(tick)).Append(',').Append(PanSlide?.Key(tick));
                if (Qd != 0 || Late != null || OnTime) b.Append(".d").Append(Qd).Append('.').Append(Late?.A2 ?? 0).Append(OnTime ? 1 : 0);
                foreach (var (k, v) in Left.OrderBy(x => x.Key)) b.Append(';').Append(k).Append('=').Append(v);
                if (KeHow != null || InsKeHow != null) b.Append(".k").Append(KeHow == null ? "-" : string.Join('.', KeHow)).Append('/').Append(InsKeHow == null ? "-" : string.Join('.', InsKeHow));
                b.Append(Effects());
                if (T.Fm)
                    b.Append('/').Append(Voiced(Patch)).Append('.').Append(Voiced(Loaded))
                        .Append('.').Append(Ow == null ? "-" : string.Join('.', Ow)).Append('.').Append(LoadedOw == null ? "-" : string.Join('.', LoadedOw))
                        .Append('.').Append(FmNote).Append('.').Append(FmF).Append('.').Append(FmBlock).Append(FmKey ? 'k' : '-')
                        .Append(FmVe == null ? "" : ".v" + FmVe.Key()).Append(FmKe == null ? "" : ".k" + FmKe.Key())
                        .Append(FmSlide == null ? "" : ".s" + FmSlide.Key(tick)).Append(FmQf > 0 ? ".q" + FmQf + "." + (FmKey ? FmAge : 0) : "").Append(FmRel ? "r" : "");
                if (T.Rhythm) b.Append('/').Append(RMask).Append('.').Append(RTotal).Append('.').Append(string.Join('.', RLevel)).Append('.').Append(string.Join('.', RPan));
                if (T.HasList) b.Append('/').Append(Vl?.Number ?? -1).Append('.').Append(VlAt).Append('.').Append(Pl?.Number ?? -1).Append('.').Append(PlAt);
                if (T.Adpcm) b.Append('/').Append(ASample).Append('.').Append(ADelta).Append('.').Append(ACode).Append(AKey ? 'k' : '-');
                if (Tones != null)
                {
                    b.Append('/').Append(Cur == null ? -1 : Array.IndexOf(Tones, Cur));
                    foreach (Tone t in Tones) b.Append('/').Append(t.State());
                    if (Tones.Length > 1)
                    {
                        // Which channel the next note takes depends on their order in time, not on the times.
                        int[] ix = Enumerable.Range(0, Tones.Length).ToArray();
                        b.Append('/').Append(string.Join('.', ix.OrderBy(i => Tones[i].OnTick).ThenBy(i => i)))
                            .Append('/').Append(string.Join('.', ix.OrderBy(i => Tones[i].OffTick).ThenBy(i => i)));
                    }
                }
                if (Ring != null)
                    for (int i = 1; i <= Ring.Length; i++)
                    {
                        Sound[] at = Ring[(tick + i) % Ring.Length];
                        b.Append('~'); if (at != null) foreach (Sound x in at) b.Append(x.ToString()).Append(' ');
                    }
                return b.ToString();
            }
        }

        List<Opl4Converter.Tick> ticks; int loopTick = -1; List<int> restore = new(); bool loopTempo;
        int notes, highNotes, lowNotes, fmHigh, fmLow;
        List<int> marks = new();        // Pass.Marks of the pass the stream is made from
        readonly Opl4Facts facts = new();
        readonly List<string> remarks = new();

        // The rows a driver of their own plays (the rows of other chips, and the OP3 rows with
        // YM2608 voices), as one: where they repeat together, and the tempo they set in a tick.
        int outLoop = -1, outCount; long outPeriod;
        bool Outside => Other != null || Compat != null;
        string OutName => Compat == null ? "the rows of the other chips" : Other == null ? "the OP3 rows with YM2608 voices" : "the rows of the other chips with the OP3 rows with YM2608 voices";
        // endSilent: the rows here end, so a repeat of those rows with no sound in it (a part that only
        // sets the tempo goes on after the music) is taken as their end, and the song ends. When the
        // rows here repeat, such a repeat stays: its tempo is the song's.
        // The rows here repeat without a sound (Pass.SilentLoop) and the rows of other chips end or
        // repeat without one too: the rows here end where their repeat would start again, and so
        // the song ends (as it does when only the other rows go on without a sound).
        bool ownEnds;
        bool unequal;      // the repeats never meet: the stream repeats the longest of them, the registers put back
        // Repeats of different lengths meet again after their least common multiple. One longer than
        // 600 s (by the song's first tempo; half the time the rows of other chips are played for, in
        // which a repeat of theirs has to come twice to be seen) or than MaxTicks is taken as never.
        const int MeetSeconds = Opl4Other.MaxSeconds / 2;
        bool NeverMeet(long period, int timerB) => period > MaxTicks || period * (256 - timerB) * Opl4Converter.TimerBUnit > MeetSeconds;
        // A repeat of those rows that only sets the tempo (no register is written in it: a row that goes
        // between two tempos to play one in between, as Fantasy Zone II DX's F rows do) and does not fit
        // the repeat of the other rows: on mucom88 it goes on beside them, and the whole comes round only
        // after the least common multiple of the two (ten minutes of stream for a repeat of one). Here the
        // stream repeats with the other rows, and the tempo row starts its repeat again where the stream
        // comes back, as it was the first time round (tempoCut; a tick is at most a few ms from where
        // mucom88 has it).
        bool tempoCut;
        void Outsides(bool endSilent, int timerB, long ownPeriod)
        {
            long period = 1; int loop = -1, ended = 0;
            outLoop = -1; outCount = 0; outPeriod = 0; outSilent = false;
            List<Opl4Other> quiet = new();
            foreach (Opl4Other side in new[] { Other, Compat })
            {
                if (side == null) continue;
                side.TailUsed = false;
                if (side.Loop >= 0 && side.HasEnginePass && NeverMeet(side.Period, timerB)) side.EnginePass();
                if (side.Loop < 0) { ended = Math.Max(ended, side.Count); continue; }
                if (endSilent && side.SilentCount >= 0) { ended = Math.Max(ended, side.SilentCount); outSilent = side.TailUsed = true; continue; }
                if (side.SilentCount >= 0 && side.Exact && Enumerable.Range(side.Loop, side.Period).All(i => i < side.Ticks.Count && side.Ticks[i].Count == 0)) { quiet.Add(side); continue; }
                loop = Math.Max(loop, side.Loop);
                long g = period, b = side.Period; while (b != 0) (g, b) = (b, g % b);
                period = period / g * side.Period;
            }
            foreach (Opl4Other side in quiet)
            {
                long others = loop >= 0 ? period : 1;
                if (ownPeriod > 0) { long g = others, b = ownPeriod; while (b != 0) (g, b) = (b, g % b); others = others / g * ownPeriod; }
                if ((loop >= 0 || ownPeriod > 0) && others % side.Period != 0)
                {
                    tempoCut = true; ended = Math.Max(ended, side.Loop);       // (what those rows wrote before their repeat stays before the stream's)
                    long g2 = others, b2 = side.Period; while (b2 != 0) (g2, b2) = (b2, g2 % b2);
                    Warn(-1, -1, $"{(side == Other ? "The rows of the other chips" : "The OP3 rows with YM2608 voices")} only set the tempo in their repeat (every {side.Period} ticks), and that does not fit the repeat of the other rows ({others} ticks): the stream repeats with the other rows, and the tempo's repeat starts again there as it was the first time round. (On mucom88 it goes on beside them, and the whole comes round after {others / g2 * side.Period} ticks.)");
                    continue;
                }
                loop = Math.Max(loop, side.Loop);
                long g3 = period, b3 = side.Period; while (b3 != 0) (g3, b3) = (b3, g3 % b3);
                period = period / g3 * side.Period;
            }
            if (loop < 0) { outCount = ended; return; }
            if (NeverMeet(period, timerB))
            {
                period = Math.Max(Other.Period, Compat.Period); unequal = true;
                Warn(-1, -1, $"The rows of the other chips repeat every {Other.Period} ticks and the OP3 rows with YM2608 voices every {Compat.Period}: they do not meet again within {MeetSeconds} s, so the stream repeats every {period} ticks (the longer of the two), with the registers put back; the rows with the shorter repeat are cut where it ends.");
            }
            outLoop = Math.Max(loop, ended); outPeriod = period; outCount = outLoop + (int)period;
        }
        bool outSilent;
        long passStart = -1, passTicks;     // the song's own passes (Opl4Mub.Passes)
        bool OutInexact => (Other != null && Other.Loop >= 0 && !Other.Exact) || (Compat != null && Compat.Loop >= 0 && !Compat.Exact);
        // (A tempo of the OP3 rows with YM2608 voices comes after one of the rows of other chips in
        // the same tick. Rows without a t start with the compiler's own tempo: that is the song's
        // only when the rows of other chips set none in the first tick.)
        public int OutTimerAt(int tick)
        {
            int theirs = Compat?.TimerAt(tick) ?? -1;
            if (theirs < 0) theirs = Other?.TimerAt(tick) ?? -1;
            return theirs < 0 && tick == 0 && Compat != null ? Compat.StartTimer : theirs;
        }

        // The writes of those rows go into the ticks, before this compiler's rows'.
        void Merge(Pass used)
        {
            int total = Math.Max(ticks.Count, outCount), period = (int)outPeriod;
            if (loopTick < 0 && outLoop >= 0)
            {
                // Only those rows repeat: from where the rows here have ended. Their tempo is not set
                // again when they repeat, so the repeat starts where it starts as it ends.
                loopTick = Math.Max(outLoop, ticks.Count);
                int Entering(int tick)
                {
                    int timer = -1;
                    for (int i = tick - 1; i >= ticks.Count && timer < 0; i--) timer = OutTimerAt(i);
                    return timer >= 0 ? timer : used.TimerB;
                }
                if (Entering(loopTick) != Entering(loopTick + period)) loopTick += period;
                total = loopTick + period;
            }
            int now = used.TimerB;
            for (int i = ticks.Count; i < total; i++)
            {
                Opl4Converter.Tick t = new();
                int theirs = OutTimerAt(i);
                if (theirs >= 0 && theirs != now) { now = theirs; t.Period = (256 - now) * Opl4Converter.TimerBUnit; }
                ticks.Add(t);
            }
            if (Compat != null) Converted(used, total);
            if (Other != null)
                for (int i = 0; i < total; i++)
                {
                    List<int> o = Other.At(i);
                    if (o.Count > 0) ticks[i].Out.InsertRange(0, o);
                }
            if (Other != null) Thin(total);
            if (loopTick >= 0 && Other != null && Other.Exact && unequal) restore.InsertRange(0, Other.Restore(loopTick, total, true));
            if (loopTick >= 0 && Other != null && !Other.Exact)
            {
                restore.InsertRange(0, Other.Restore(loopTick, total));
                Warn(-1, -1, "The rows of the other chips do not repeat exactly within the time they were played for (their repeats have different lengths): the stream repeats one pass of them, with the registers put back.");
            }
            if (loopTick >= 0 && Compat != null && !Compat.Exact)
                Warn(compatRows[0].row, -1, "The OP3 rows with YM2608 voices do not repeat exactly within the time they were played for (their repeats have different lengths): the stream repeats one pass of them, with the registers put back.");
        }

        // The drivers of the MSX's PSG and of the SCC write a channel's volume, and more, again in
        // every tick. A write of the value the register already holds is left out, as the #opl4
        // converter leaves it out (Opl4Converter.PsgWrite, SccWrite): the PSG's envelope shape
        // (register 13: a write starts the envelope again) and the SCC's frequencies (a write can
        // start the wave again) are written as the song writes them. What a register holds is not
        // known where the stream comes back to (the repeat's first write to it stays). A y5,3 of
        // the rows here is a write like the driver's, with or without rows of other chips.
        void Thin(int total)
        {
            int[] psg = new int[16], scc = new int[256];
            Array.Fill(psg, -1); Array.Fill(scc, -1);
            for (int i = 0; i < total; i++)
            {
                if (i == loopTick) { Array.Fill(psg, -1); Array.Fill(scc, -1); }
                List<int> o = ticks[i].Out; int n = 0;
                for (int k = 0; k < o.Count; k++)
                {
                    int w = o[k], port = w >> 16, reg = (w >> 8) & 255, val = w & 255;
                    if (port == Opl4Converter.PortPsg && reg < 16)
                    {
                        if (reg != 13 && psg[reg] == val) continue;
                        psg[reg] = val;
                    }
                    else if (port == Opl4Converter.PortScc)
                    {
                        if ((reg < 0xA0 || reg > 0xA9) && scc[reg] == val) continue;
                        scc[reg] = val;
                    }
                    o[n++] = w;
                }
                if (n < o.Count) o.RemoveRange(n, o.Count - n);
            }
        }

        // The OP3 rows with YM2608 voices: what the YM2608's driver wrote for them, through the
        // #opl4 converter (FM only: the chip is set up by the first tick here, and a 4-operator
        // channel of the converter's is a bit of register 104h beside those of the OPL voices' rows).
        void Converted(Pass used, int total)
        {
            Opl4Converter conv = new() { FmOnly = true };
            noHelper.CopyTo(conv.NoHelper, 0);
            List<Opl4Converter.Tick> theirs = new();
            for (int i = 0; i < total; i++)
            {
                Opl4Converter.Tick t = new(); t.In.AddRange(Compat.At(i)); theirs.Add(t);
            }
            List<int> back = conv.Run(theirs, loopTick);
            int mask = 0, theirFour = 0, ownFour = 0, four = -1;
            for (int c = 0; c < 6; c++) if (conv.Plays(c)) mask |= 1 << c;
            List<int> Fours(IEnumerable<int> writes, bool their)
            {
                List<int> o = new();
                foreach (int w in writes)
                {
                    if (w >> 8 != 0x104) { o.Add(w); continue; }
                    if (their) theirFour = w & mask; else ownFour = w & 0x3F & ~mask;
                    int both = theirFour | ownFour;
                    if (both == four) continue;
                    four = both; o.Add(0x10400 | both);
                }
                return o;
            }
            for (int i = 0; i < total; i++)
            {
                // In the first tick the chip's setup comes first.
                List<int> own = ticks[i].Out; int setup = i == 0 ? used.SetupWrites : 0;
                List<int> all = Fours(own.Take(setup), false);
                all.AddRange(Fours(theirs[i].Out, true));
                all.AddRange(Fours(own.Skip(setup), false));
                ticks[i].Out = all;
            }
            back = Fours(back, true);
            back.AddRange(Fours(restore, false));
            restore = back;
            compatNotes = conv.Notes;
            List<string> said = new();
            foreach (var (name, row) in compatRows)
            {
                int c = name[3] - 'A';
                if (!conv.Plays(c)) { said.Add(name + " (no notes)"); continue; }
                said.Add(name + (conv.HasHelper(c) ? $"+{(char)('G' + c)}" : ""));
                if (conv.LostHelper(c))
                    Warn(row, -1, $"{name}: its YM2608 voices of algorithm 2, 3 or 5 are played without their second channel (OP3{(char)('G' + c)}'s, which is a row of the song): they sound rougher than with it.");
            }
            remarks.Add($"YM2608 voices on {string.Join(" ", said)}: {conv.Notes} notes, {Compat.Writes} YM2608 writes" + (Compat.Loop >= 0 ? $", repeat every {Compat.Period} ticks from {Compat.Loop}" + (outSilent && Compat.SilentCount >= 0 ? $" without a sound: taken as ended after {Compat.SilentCount} ticks" : "") : ", end"));
        }
        int compatNotes;

        // The song is played twice: once to learn where each row repeats, then for the stream.
        public void Run()
        {
            Pass first = new(this, 0);
            first.Play(-1, 0, out _, out _);
            if (first.Loop >= 0 && first.SilentLoop && new[] { Other, Compat }.All(x => x == null || x.Loop < 0 || x.SilentCount >= 0))
            {
                ownEnds = true; first = new(this, 0); first.Play(-1, 0, out _, out _);
                remarks.Add("the rows' repeat (L) has no sound in it: taken as their end");
            }
            Outsides(first.Loop < 0, first.FirstTimerB, first.Loop >= 0 ? first.Period : 0);
            if (tracks.Any(t => t.Rhythm || t.Adpcm))
            {
                // As the #opl4 converter: the FM part comes down by 3 dB steps (9 dB at most) until the
                // loudest drum hit or ADPCM note is as loud against it as on a YM2608; the WAV rows
                // come down with it, so what the song set between OP3 and WAV rows stays.
                need = first.Need;
                headroom = Math.Max(0, Math.Min(3, (int)Math.Ceiling(need / 3 - 0.01)));
                if (headroom > 0) { first = new(this, headroom); first.Play(-1, 0, out _, out _); }
                facts.FmMix = 3 * headroom; facts.FmShort = need > 3 * headroom + 0.05 ? Math.Round(need - 3 * headroom, 1) : 0;
                if (psgDown > 0) remarks.Add($"MSX PSG -{3 * (int)Math.Round(psgDown / 3)} dB (#opl4psg)");
                if (sccDown > 0) remarks.Add($"SCC -{sccDown:0.#} dB (#opl4scc)");
                remarks.Add($"FM mix {(headroom == 0 ? "0" : "-" + 3 * headroom)} dB for RHTM and ADPB" + (need > 3 * headroom + 0.05 ? $" (the loudest is {need - 3 * headroom:0.0} dB short of the YM2608's balance)" : ""));
            }
            // The song's own passes, near to how MUCOM's driver counts them (a pass is over when every row
            // that repeats has done so once more, music2.cs PageLooped): the first where the last of the rows
            // has repeated once and those that end have ended, and the ones after it as long as the longest
            // repeat.
            foreach (var (start, each) in new[] { (first.PassStart, first.PassTicks), (Other?.PassStart ?? -1, (long)(Other?.PassEnd - Other?.PassStart ?? 0)), (Compat?.PassStart ?? -1, (long)(Compat?.PassEnd - Compat?.PassStart ?? 0)) })
                if (start > 0 && each > 0) { passStart = Math.Max(passStart, start); passTicks = Math.Max(passTicks, each); }
            if (passStart > 0) passStart = Math.Max(passStart, Math.Max(first.Loop < 0 ? first.Ticks.Count : first.LastEnd, outCount > 0 && outLoop < 0 ? outCount : 0));
            Pass used = first; bool cutOwn = false;
            if (first.Loop < 0) ticks = first.Ticks;
            else
            {
                // With rows of other chips the whole repeats where both have repeated: from the later
                // of the two starts, every tick that is a period of both.
                long from = first.Loop, period = first.Period;
                if (first.Uneven != null)
                {
                    // The rows' own repeats never meet: the longest is the stream's, as with the rows of other chips.
                    cutOwn = true; unequal = true;
                    Warn(-1, -1, $"The rows' repeats (L) have lengths that do not meet again within {MeetSeconds} s ({first.Uneven}): the stream repeats every {period} ticks (the longest of them), with the registers put back; the rows with shorter repeats are cut where it ends.");
                }
                if (outLoop >= 0)
                {
                    from = Math.Max(from, outLoop);
                    long g = period, b = outPeriod; while (b != 0) (g, b) = (b, g % b);
                    period = period / g * outPeriod;
                    if (NeverMeet(period, first.FirstTimerB))
                    {
                        // They never meet (a row whose repeat is a few ticks longer or shorter than the
                        // others': on a YM2608 the parts then drift apart with every repeat). The stream
                        // repeats the longer of the two, as the driver's own pass ends when its last
                        // part has repeated; the rows with the shorter repeat have started it again by
                        // then and are cut there, their registers put back.
                        period = Math.Max(first.Period, outPeriod); cutOwn |= period != first.Period; unequal = true;
                        Warn(-1, -1, $"The OP3, WAV, RHTM and ADPB rows repeat every {first.Period} ticks and {OutName} every {outPeriod}: they do not meet again within {MeetSeconds} s, so the stream repeats every {period} ticks (the longer of the two), with the registers put back; the rows with the shorter repeat are cut where it ends.");
                    }
                }
                else if (Outside) from = Math.Max(from, outCount);
                if (outLoop >= 0)
                {
                    // Rows of other chips that set the tempo inside their repeat, where the tempo they leave
                    // at the repeat's end is not the one the intro left at its start: the stream's repeat
                    // starts in a tick that sets one, so that the tempo there is the same every time round.
                    int Before(long tick) { for (long i = tick - 1; i >= 0; i--) { int x = OutTimerAt((int)i); if (x >= 0) return x; } return -1; }
                    if (!unequal && !tempoCut && !OutInexact && OutTimerAt((int)from) < 0 && from + period < MaxTicks && Before(from) != Before(from + period))
                        for (int k = 0; k < Math.Min(outPeriod, 100000); k++)
                            if (OutTimerAt((int)from + k) >= 0) { from += k; break; }
                }
                used = new(this, headroom) { OnePass = cutOwn, OwnPeriod = outLoop >= 0 && !unequal && !OutInexact ? first.Period : 0 };
                ticks = used.Play((int)from, period, out loopTick, out restore);
                if (!used.Settled && !cutOwn)
                    Warn(-1, -1, "The rows do not come back to the same volumes, pans and instruments when the song repeats: the stream repeats what was played, with the registers put back.");
                // A repeat that is not the song's own (one pass played again, the registers put back):
                // the tempo too is the first time round's when the stream comes back.
                loopTempo = !used.Settled || unequal || tempoCut || OutInexact;
            }
            if (Outside) Merge(used);
            else if (YPsg) Thin(ticks.Count);
            if (loopTick > 0 && ticks[loopTick].Period <= 0)
            {
                // A repeat that is not the rows' own (the registers are put back): the tempo too is
                // that of the first time round when the stream comes back.
                double Tempo(int upto) { double p = (256 - used.FirstTimerB) * Opl4Converter.TimerBUnit; for (int i = 0; i <= upto; i++) if (ticks[i].Period > 0) p = ticks[i].Period; return p; }
                double entering = Tempo(loopTick - 1);
                if (entering != Tempo(ticks.Count - 1)) ticks[loopTick].Period = entering;
            }
            if (used.Stops > 0)
                Warn(tracks.First(t => t.Rhythm).Row, -1, $"RHTM: {used.Stops} time(s) a ) or ( after vm1 went past a drum's level 0 or 31: the level stops there (on the G part the driver's level wraps around).");
            marks = used.Marks;
            notes = used.Notes + compatNotes; highNotes = used.High; lowNotes = used.Low; fmHigh = used.FmHigh; fmLow = used.FmLow;
            foreach (Voice v in used.Voices)
            {
                if (v.Cuts.Count > 0)
                {
                    // (Places of the song, not times of the stream: that goes round as often as the
                    // turns of the row's channels need, so its count says nothing of the song.)
                    var (at, under) = v.Cuts.OrderBy(x => Math.Round(x.Value, 1)).ThenBy(x => x.Key).First();
                    Warn(at.row, at.col, $"{v.T.Name}: {v.Cuts.Count} note(s) had their release cut short, all {v.Tones.Length} channels of ?PY{v.Tones.Length} still sounding when the next note came. The loudest was "
                        + (under < 0.5 ? "as loud as this note." : $"{under:0} dB under this note."));
                }
                if (v.Source != null)
                {
                    facts.Echoes.Add((v.T.Name, v.Source.T.Name, v.Delay, Math.Round(v.Delay * (256 - used.FirstTimerB) * Opl4Converter.TimerBUnit * 1000, 1), used.Tempos > 1));
                    remarks.Add($"{v.T.Name} echoes {v.Source.T.Name} {v.Delay} clocks late = {v.Delay * (256 - used.FirstTimerB) * Opl4Converter.TimerBUnit * 1000:0.0} ms" + (used.Tempos > 1 ? " at the first tempo" : ""));
                }
            }
        }

        sealed class Pass
        {
            readonly Song song;
            readonly int[] wave = new int[256];             // the wave part's registers, -1: not written
            readonly int[] channelWave = new int[24], romSet = new int[24];      // (romSet: which of a ROM wave's header registers were written over, by 1 << their place in RomOwn)
            readonly int[] fm = new int[512];               // the FM part's registers (bank << 8 | register), -1: not written
            readonly bool hasFm; readonly int headroom;
            public double Need = -99;                       // of the loudest RHTM hit or ADPB note: dB over total level 0
            public int Stops;                               // ) ( after vm1 that went past a drum's 0 or 31
            List<int> o;
            public List<Opl4Converter.Tick> Ticks = new();
            // Where each row is in the song's text, tick by tick: groups of tick, row number (Track.TraceKey), row, column, columns.
            public List<int> Marks = new();
            public List<Voice> Voices;
            public int Loop = -1; public long Period;
            public int LastEnd;                             // where the last of the rows that end has ended
            public long PassStart = -1, PassTicks;          // where every repeating row has repeated once, and the longest repeat
            // The rows' repeat (L) has no sound in it: no note after the L of any row that repeats
            // (rests and commands only), and no key on when the last of them has come to its L.
            public bool SilentLoop;
            public int Notes, High, Low, FmHigh, FmLow; public bool Settled = true;
            // The repeat's length is not these rows' own (Run: repeats that never meet): the first
            // stretch of that length is the stream's repeat, and a key that is on at its end and was
            // off at its start is put off.
            public bool OnePass;
            // The rows' own period, when the stream's (Play's `period`) is a multiple of it because rows of
            // other chips repeat with another length. The rows here are at a repeat's start every OwnPeriod
            // ticks, so the stream's repeat can start at any of those: when the song is not at `loop` as it
            // will be a period later (what the intro left), the repeat starts OwnPeriod ticks on, where it is,
            // and not a whole period on (which wrote the long period out twice).
            public long OwnPeriod;
            // The rows' own repeats (L) never meet (their least common multiple is over 600 s or
            // MaxTicks): Period is the longest of them, and the rows and their lengths are named here.
            public string Uneven;
            public int FirstTimerB = -1, Tempos;
            public int TimerB => timerB;
            public int SetupWrites;                         // the first tick's writes that set the chip up
            int timerB = DefaultTimerB; bool tempoSet;
            int glideFrom, glideTo, glideClocks, glideAt;   // t n,clocks: the tempo on its way to n (glideClocks 0: none)
            double period;                                   // of this tick, seconds

            public Pass(Song s, int headroom) { song = s; this.headroom = headroom; hasFm = s.HasFm; Array.Fill(wave, -1); Array.Fill(channelWave, -1); Array.Fill(fm, -1); }

            void Fm(int bank, int reg, int val)
            {
                if (fm[bank << 8 | reg] == val) return;
                fm[bank << 8 | reg] = val; o.Add(bank << 16 | reg << 8 | val);
            }

            void Write(int reg, int val, bool force = false)
            {
                if (!force && wave[reg] == val) return;
                wave[reg] = val; o.Add(Opl4Converter.PortWave << 16 | reg << 8 | val);
            }

            // (The rows of other chips do not repeat exactly, or the repeats never meet: one pass is the stream's
            // repeat, the registers put back. The tempo too is then the first time round's, and is not looked at here.)
            // (A tempo the rows of other chips set in this very tick is the tick's, whatever the tick before left.)
            string State(int tick) => (song.OutInexact || song.unequal || song.tempoCut ? "" : song.OutTimerAt(tick) >= 0 ? song.OutTimerAt(tick).ToString() : timerB + (glideClocks > 0 ? "~" + glideFrom + "." + glideTo + "." + glideClocks + "." + glideAt : "")) + "|" + string.Join(',', wave) + "|" + string.Join(',', channelWave) + "|" + (hasFm ? string.Join(',', fm) + "|" : "")
                + string.Join('|', Voices.Select(v => v.Key(tick) + (v.P.Many ? (v.P.Current == v ? "*" : "/") + v.PageNote : "")));

            List<Voice> MakeVoices()
            {
                Dictionary<Track, Voice> of = new();
                foreach (Track t in song.tracks) of[t] = new Voice { T = t };
                foreach (Track t in song.tracks)
                {
                    Voice v = of[t];
                    if (t.Fm || t.Rhythm) { v.Pan = 3; continue; }
                    if (t.Adpcm) { v.Pan = 3; v.V = 0; continue; }      // the K part starts at v0
                    if (t.Source != null)
                    {
                        v.Source = of[t.Source]; v.Delay = t.Delay; v.Atten = t.Atten; v.PanMove = t.PanMove; v.PanFlip = t.PanFlip; v.Ended = true;
                        Voice src = v.Source;
                        if (src.Ring == null || src.Ring.Length < t.Delay + 1) src.Ring = new Sound[t.Delay + 1][];
                    }
                    else
                    {
                        v.Tones = new Tone[t.Poly];
                        for (int i = 0; i < t.Poly; i++) v.Tones[i] = new Tone { Channel = t.Channel + i };
                    }
                }
                foreach (var g in song.tracks.GroupBy(t => t.Part))
                {
                    Part part = new();
                    foreach (Track t in g.OrderBy(t => t.Page)) { part.Pages.Add(of[t]); of[t].P = part; }
                    Voice first = part.Current = part.Pages[0];
                    foreach (Voice v in part.Pages.Skip(1))
                    {
                        if (v.T.Plain) v.Tones = first.Tones;       // one channel, whose note is the last page's to start one
                        if (v.T.Rhythm) { v.RLevel = first.RLevel; v.RPan = first.RPan; v.RAuto = first.RAuto; v.RCount = first.RCount; v.RWork = first.RWork; v.RIx = first.RIx; }
                    }
                }
                return song.tracks.Select(t => of[t]).ToList();
            }

            // A page that starts a note takes the channel from the page that had it: its voice, level
            // and pan are the chip's from here, the pan's steps start again, and the key goes off.
            void TakeChannel(Voice v, int tick)
            {
                Voice was = v.P.Current;
                v.P.Current = v;
                if (v.AutoPan != 0) { v.PanWork = v.PanCount; v.PanIx = v.AutoPan == 4 ? 2 : v.AutoPan == 5 ? 0 : 1; v.Pan = AutoPanTable[v.PanIx]; }
                if (v.T.Fm) { v.FmKey = false; v.Loaded = null; v.FmLoad = true; v.RevTail = false; }
                else if (v.T.Adpcm) { v.AKey = false; v.EnvPhase = 0; v.TieIn = false; }
                else
                {
                    // (A WAV row's note that was tied to the one before starts as a new note here.)
                    if (was.Cur != null) Release(was, was.Cur, tick, true);
                    v.Cur = null; v.TieIn = false;
                }
            }

            // loop < 0: until every row has ended or every repeating row has repeated once (Loop and
            // Period then say where the song as a whole repeats). Otherwise: up to the end of the
            // first repeat that starts as the one before it started.
            public List<Opl4Converter.Tick> Play(int loop, long period, out int loopTick, out List<int> restore)
            {
                loopTick = -1; restore = new();
                List<Voice> voices = Voices = MakeVoices();
                // After the last row has ended, what the echo rows still hold is played out.
                int tail = 0, flush = -1;
                foreach (Voice v in voices)
                {
                    int chain = 0;
                    for (Voice e = v; e.Source != null; e = e.Source) chain += e.Delay;
                    tail = Math.Max(tail, chain);
                }
                // A repeat is found when the song is at a repeat's start as it was at an earlier one.
                // The channels of a ?PYn row can take n repeats to come round, so those get more tries.
                Dictionary<string, int> seen = new(); int[] regsBefore = null, fmBefore = null; int start = loop, tries = 0, most = 3;
                long round = 1;
                foreach (Voice v in voices) if (v.Tones != null && v.Tones.Length > 1) round = round / Gcd(round, v.Tones.Length) * v.Tones.Length;
                if (round > 1) most = (int)Math.Min(26, round + 2);
                if (OnePass) most = 1;
                Dictionary<int, string> later = new();
                bool stepped = loop >= 0 && !OnePass && OwnPeriod > 0 && OwnPeriod < period && period % OwnPeriod == 0;
                for (int tick = 0; ; tick++)
                {
                    if (tick >= MaxTicks) throw new Refused(-1, -1, $"The song runs over {MaxTicks} ticks without ending or repeating as a whole.");
                    if (stepped && tick > loop && tick < loop + period && (tick - loop) % OwnPeriod == 0 && later.Count < 8) later[tick] = State(tick);
                    if (stepped && tick > loop + period && later.TryGetValue((int)(tick - period), out string was) && was == State(tick))
                    {
                        loopTick = (int)(tick - period); return Ticks;
                    }
                    if (loop >= 0 && tick == start && seen.Count == 0)
                    {
                        seen[State(tick)] = tick; regsBefore = (int[])wave.Clone(); fmBefore = (int[])fm.Clone();
                    }
                    if (loop >= 0 && tick == start + period)
                    {
                        string now = State(tick);
                        if (seen.TryGetValue(now, out int earlier)) { loopTick = earlier; return Ticks; }
                        if (++tries == most || start + 2 * period >= MaxTicks)
                        {
                            // It does not settle: what was played last is repeated, the registers put back.
                            Settled = false; loopTick = start;
                            o = restore;
                            for (int c = 0; c < 24; c++)
                            {
                                bool waveChanged = regsBefore[0x08 + c] >= 0 && regsBefore[0x08 + c] != wave[0x08 + c];
                                foreach (int r in new[] { 0x38, 0x20, 0x08, 0x80, 0x98, 0xB0, 0xC8, 0xE0, 0x50, 0x68 })
                                {
                                    int want = regsBefore[r + c];
                                    // (a key that had never been on when the repeat began: off, for its first note to strike)
                                    if (want < 0 && r == 0x68 && OnePass && wave[r + c] >= 0 && (wave[r + c] & 0x80) != 0) want = wave[r + c] & 0x7F;
                                    if (want < 0) continue;
                                    if (r == 0x68) want = (want & 0x7F) | (wave[r + c] < 0 ? 0 : wave[r + c] & 0x80 & (OnePass ? want : 0x80));   // a pan, not a key-on
                                    Write(r + c, want, waveChanged && r >= 0x80);
                                }
                            }
                            // The FM part: every register as it was, the keys as they are.
                            for (int r = 0; r < 512; r++)
                            {
                                int want = fmBefore[r];
                                if (want < 0 || r == 0x105) continue;
                                if ((r & 0xF0) == 0xB0 && (r & 15) < 9) want = (want & ~0x20) | (fm[r] & 0x20 & (OnePass ? want : 0x20));
                                Fm(r >> 8, r & 255, want);
                            }
                            return Ticks;
                        }
                        start += (int)period; seen[now] = tick; regsBefore = (int[])wave.Clone(); fmBefore = (int[])fm.Clone();
                    }
                    Opl4Converter.Tick t = new(); o = t.Out;
                    if (tick == 0)
                    {
                        // The wave part on (NEW2), waves 384-511 read from the RAM's headers, both mixes at 0 dB.
                        o.Add(Opl4Converter.PortFm1 << 16 | 0x05 << 8 | 0x03);
                        Write(0x02, 0x10); Write(0xF8, headroom << 3 | headroom); Write(0xF9, 0x00);
                        if (hasFm)
                        {
                            // The FM part as the #opl4 converter sets it up: no rhythm mode, every channel
                            // of 2 operators, silent and released at once, heard on both sides.
                            Fm(0, 0x01, 0x20); Fm(0, 0x08, 0x00); Fm(1, 0x04, 0x00); Fm(0, 0xBD, 0x00);
                            for (int bank = 0; bank < 2; bank++)
                            {
                                for (int r = 0; r < 0x16; r++)
                                    if (r % 8 < 6) { Fm(bank, 0xE0 + r, 0); Fm(bank, 0x40 + r, 0x3F); Fm(bank, 0x80 + r, 0xFF); }
                                for (int c = 0; c < 9; c++) { Fm(bank, 0xB0 + c, 0); Fm(bank, 0xC0 + c, 0x30); }
                            }
                        }
                        SetupWrites = o.Count;
                    }
                    tempoSet = false;
                    // t n,clocks: the timer's value goes to n in a straight line, a step each clock.
                    if (glideClocks > 0)
                    {
                        glideAt++;
                        int now = glideFrom + (int)Math.Round((double)(glideTo - glideFrom) * glideAt / glideClocks);
                        if (now != timerB) { timerB = now; tempoSet = true; }
                        if (glideAt >= glideClocks) glideClocks = 0;
                    }
                    // A tempo the rows of other chips set in this tick is the song's (a t on a row here comes after it).
                    int theirs = song.OutTimerAt(tick);
                    if (theirs >= 0) glideClocks = 0;
                    if (theirs >= 0 && theirs != timerB) { timerB = theirs; tempoSet = true; }
                    // (One pass of rows that never meet, coming back to the tick after its L: this tick is
                    // that L's again, so a row whose repeat starts there starts it, wherever it is.)
                    if (OnePass && loop >= 0 && tick == loop + period - 1)
                        foreach (Voice v in voices)
                            if (!v.Ended && v.Source == null && v.FirstLoop == loop - 1)
                            { v.Pc = v.T.LoopAt; ListsBack(v); v.Counter = 1; v.Late = null; v.OnTime = v.TieOut = false; v.Left.Clear(); }
                    // The rows read their commands first: a tempo is that of the whole tick.
                    foreach (Voice v in voices) v.P.KeyOn = null;
                    foreach (Voice v in voices)
                        if (v.Source == null) Step(v, tick);
                    if (tick == 0) FirstTimerB = timerB;
                    if (tick == 0 || tempoSet) Tempos++;
                    this.period = (256 - timerB) * Opl4Converter.TimerBUnit;
                    foreach (Voice v in voices)
                    {
                        // (Of a row's pages the one that has the channel writes; RHTM's pages write as one.)
                        if (v.T.Rhythm) { if (v.P.Pages[0] == v) AdvanceRhythm(v); }
                        else if (v.P.Current != v) continue;
                        else if (v.T.Fm) AdvanceFm(v, tick);
                        else if (v.T.Adpcm) AdvanceAdpcm(v);
                        else if (v.Source == null) Advance(v, tick);
                        else Echo(v, tick);
                    }
                    if (tick == 0 || tempoSet || (loop >= 0 && tick == start)) t.Period = this.period;
                    Ticks.Add(t);
                    if (voices.All(v => v.Ended) && !voices.Any(v => (v.FmRel && v.P.Current == v) || (v.Tones != null && v.Tones.Any(x => x.Releasing))))
                    {
                        if (flush < 0) flush = tail;
                        if (flush-- == 0) return Ticks;
                    }
                    if (loop < 0 && voices.Any(v => !v.Ended) && voices.All(v => v.Ended || v.LoopLength > 0))
                    {
                        // The whole repeats once every repeating row is past its L and every other row has ended.
                        long lcm = 1; bool never = false;
                        foreach (Voice v in voices.Where(v => !v.Ended))
                        {
                            lcm = lcm / Gcd(lcm, v.LoopLength) * v.LoopLength;
                            if (lcm > MaxTicks) { never = true; break; }
                        }
                        if (never || song.NeverMeet(lcm, FirstTimerB))
                        {
                            // Repeats that never meet (as with the rows of other chips): the stream repeats
                            // the longest of them, the rows with shorter ones cut where it ends.
                            lcm = voices.Where(v => !v.Ended).Max(v => v.LoopLength);
                            Uneven = string.Join(", ", voices.Where(x => !x.Ended).GroupBy(x => x.LoopLength).OrderBy(g => g.Key).Select(g => $"{string.Join(" ", g.Select(x => x.T.Name).Distinct().Take(4))}{(g.Select(x => x.T.Name).Distinct().Count() > 4 ? " ..." : "")} {g.Key}"));
                        }
                        // (A row without L that is still playing has not ended, so this is not reached before it has.)
                        // One tick later, the first notes have been written: a song whose rows start with
                        // their settings and L then repeats from there at once (before that tick the
                        // registers hold nothing, which no later pass comes back to).
                        Loop = voices.Where(v => !v.Ended).Max(v => v.FirstLoop);
                        SilentLoop = voices.Where(v => !v.Ended).All(v => v.T.LoopAt < 0 || !v.T.Events.Skip(v.T.LoopAt).Any(e => e.Kind == K.Note))
                            && !voices.Any(v => v.FmKey || v.AKey || (v.Tones != null && v.Tones.Any(x => x.Key)));
                        foreach (Voice v in voices.Where(v => v.Ended)) { Loop = Math.Max(Loop, v.EndTick); LastEnd = Math.Max(LastEnd, v.EndTick); }
                        Loop++;
                        Period = lcm;
                        PassStart = voices.Where(v => !v.Ended).Max(v => (long)v.FirstLoop + v.LoopLength);
                        PassTicks = voices.Where(v => !v.Ended).Max(v => (long)v.LoopLength);
                        return Ticks;
                    }
                }
            }

            static long Gcd(long a, long b) { while (b != 0) (a, b) = (b, a % b); return a; }

            // ---- a row's commands, tick by tick ----
            // One tick of a row, as MUCOM88's driver counts (music2.cs FMSUB): the length runs down;
            // at 0 the next note is read, and at q or less the key goes off unless a tie follows.
            void Step(Voice v, int tick)
            {
                if (v.Ended) return;
                AutoPan(v, tick);
                if (v.Counter > 0) v.Counter--;
                if (v.Counter == 0) Fetch(v, tick);
                // (q255, mucomDotNET: the key does not go off.)
                else if (v.T.Fm)
                {
                    // (?QF: the key goes off so many clocks after it went on, and q is not looked at.)
                    if (v.Held && !v.TieOut && v.Counter <= v.Q && v.FmQf <= 0)
                    {
                        // With R the note is not keyed off: its level comes down, until the next note.
                        if (v.Q != 255) FmGate(v);
                        v.Held = false;
                    }
                }
                else if (v.T.Rhythm) { if (v.Held && !v.TieOut && v.Counter <= v.Q) { if (v.Q != 255) v.P.Pages[0].RDump |= v.RMask; v.Held = false; } }
                else if (v.T.Adpcm) { if (v.Held && !v.TieOut && v.Counter <= v.Q) { if (v.Q != 255) AdpcmOff(v); v.Held = false; } }
                else if (v.Held && !v.TieOut && v.Cur != null && v.Cur.Qf <= 0 && v.Counter <= Q(v) && Q(v) != 255) Release(v, v.Cur, tick);
            }

            // An OP3 row's note ends: R brings its level down, what follows "/" in its ?VE table is played
            // with the key still on, else the key goes off.
            static void FmGate(Voice v)
            {
                v.FmKe?.Release();
                if (v.RevOn) v.RevTail = true;
                else if (v.FmVe != null && v.FmVe.T.HasRelease && v.FmKey) { v.FmVe.Release(); v.FmRel = true; }
                else v.FmKey = false;
            }

            // v as steps of total level (0.75 dB) off the operators that are heard (vm0, vm1, vm2).
            static int VolumeSteps(Voice v)
            {
                if (v.VMode == 2) return 127 - Math.Max(0, Math.Min(127, v.V));
                int ix = Math.Max(0, Math.Min(15, v.V)) + 4;
                return v.VMode == 1 && v.VTable != null ? v.VTable[19 - ix] : FmVolume20[ix] - 2;
            }

            // ---- p4 to p6: the pan moves by itself, a step every so many clocks (music2.cs PANNING) ----
            ushort random = 0x1993;
            int Random()
            {
                int a;
                do { random = (ushort)(random * 5 + 0x1993); a = random & 0x300; } while (a == 0);
                return a >> 8;
            }

            void SetPanOf(Voice v, int a, int tick)
            {
                if (v.T.Fm || v.T.Adpcm) { v.Pan = a; return; }
                v.Pan = PanOf[a]; v.InsPan = Unset; v.PanSlide = null;
                if (v.P.Many && v.P.Current != v) return;       // (its pan is the channel's when it has it again)
                foreach (Tone t in v.Tones) if (t.Zone != null && !t.Silent) t.PanBase = NotePan(v, t.Zone, tick);
            }

            void AutoPan(Voice v, int tick)
            {
                if (v.T.Rhythm)
                {
                    // (With pages the driver steps the pans once for each page; here once a tick.)
                    if (v.P.Many && v.P.Pages.FirstOrDefault(x => !x.Ended) != v) return;
                    for (int n = 0; n < 6; n++)
                    {
                        if (v.RAuto[n] == 0 || --v.RWork[n] != 0) continue;
                        v.RWork[n] = v.RCount[n];
                        v.RIx[n] = v.RAuto[n] == 6 ? Random() : (v.RIx[n] + 1) & 3;
                        // (As the driver has it: the place in the table is written as the pan, so p$4x
                        // goes right, both, off, right, left, both, off ... and p$5x left, right, left, both, off ...)
                        v.RPan[n] = v.RIx[n];
                    }
                    return;
                }
                if (v.AutoPan == 0 || --v.PanWork != 0) return;
                v.PanWork = v.PanCount;
                int a;
                if (v.AutoPan == 6) a = Random();
                else { v.PanIx = (v.PanIx + 1) & 3; a = AutoPanTable[v.PanIx]; }
                SetPanOf(v, a, tick);
            }

            // ADPB's key-off: with E the sample plays on and its level falls (the K part's driver).
            void AdpcmOff(Voice v)
            {
                if (v.Env != null && v.AKey && v.EnvPhase != 0) v.EnvPhase = 4;
                else v.AKey = false;
            }

            // The level MT's LFO swings about: its own and the volume's (music2.cs LFORST2).
            void TlRestart(Voice v)
            {
                int ix = Math.Max(0, Math.Min(15, v.V)) + 4;
                int e = v.VMode == 2 ? 127 - Math.Max(0, Math.Min(127, v.V)) : v.VMode == 3 ? 0 : v.VMode == 1 && v.VTable != null ? v.VTable[19 - ix] : FmVolume20[ix] - 2;
                v.TlVal = v.TlBase + e; v.TlNow = -1;
            }

            static Patch Copy(Patch p) => new() { Number = p.Number, Row = p.Row, Ops = p.Ops, Fb = p.Fb, Alg = p.Alg, Op = p.Op.Select(x => (int[])x.Clone()).ToArray(), Carriers = p.Carriers };

            static int Or(int own, int ins) => own != Unset ? own : ins;
            static int Q(Voice v) => v.InsQ != Unset ? v.InsQ : v.Q;
            static int Detune(Voice v) => v.InsDetune != Unset ? v.InsDetune : v.Detune;
            static int SetPan(Voice v) => v.InsPan != Unset ? v.InsPan : v.Pan;
            static int RowPan(Voice v, int tick) => v.PanSlide != null ? v.PanSlide.At(tick) : SetPan(v);
            // A ROM tone's own pan (the YRW801's table) is added to the row's.
            static int NotePan(Voice v, Zone z, int tick)
            {
                int p = RowPan(v, tick);
                return z.Pan == Unset || p == -8 ? p : Math.Max(-7, Math.Min(7, p + z.Pan));
            }
            static int RowTl(Voice v, int tick) => v.VolSlide != null ? v.VolSlide.At(tick) : v.Tl >= 0 ? v.Tl : VolumeTl(v.V);

            int KtCents(Voice v, int note)
            {
                int n = Or(v.Kt, v.InsKt);
                if (n == Unset) return 0;
                int[] table = song.pitchTables[n];
                if (table.Length == 12) return table[note % 12];
                int at = note - 24 - (v.Kt != Unset ? v.KtStart : v.InsKtStart);       // the first entry is o1c
                return at >= 0 && at < table.Length ? table[at] : 0;
            }

            Env Run(Dictionary<int, Table> tables, int own, int ins, int[] how = null)
            {
                int n = Or(own, ins);
                return n == Unset ? null : new Env(tables[n], how);
            }

            // The note ends: the key goes off, or stays on for what follows "/" in its ?VE table.
            void Release(Voice v, Tone t, int tick, bool taken = false)
            {
                if (t == v.Cur) v.Held = false;
                // (A page that does not have the channel: its key-off is not the channel's.)
                if (v.P.Many && v.P.Current != v && !taken) return;
                if (!t.Key || t.Releasing) return;
                // E: the key stays on while the level falls by its last number a clock.
                if (t.Env != null && t.EnvPhase != 0 && t.EnvCnt > 0) { t.Releasing = true; t.OffTick = tick; t.EnvPhase = 4; }
                else if (t.Ve != null && t.Ve.T.HasRelease) { t.Releasing = true; t.OffTick = tick; t.Ve.Release(); }
                else KeyOff(t, tick, tick);
                t.Ke?.Release(); t.Pe?.Release();
            }

            void KeyOff(Tone t, int tick, int since)
            {
                t.Key = false; t.Releasing = false; t.OffTick = since;
                // (A ROM wave's own release is not known here: taken as the fastest, like a damped key-off.)
                t.RelLeft = t.RelTotal = t.Damp || t.Out.E3 < 0 ? ReleaseSeconds(15, 15, t.Oct, t.Fn) : ReleaseSeconds(t.Out.E3 >> 4, t.Out.E3 & 15, t.Oct, t.Fn);
            }

            // How long the chip takes from full level to silence at release rate rr (the envelope
            // generator as the emulators have it: 511 steps of 0.1875 dB at 44,100 a second).
            static double ReleaseSeconds(int rc, int rr, int oct, int fn)
            {
                if (rr == 0) return double.PositiveInfinity;
                int rate = rr == 15 ? 63 : rc == 15 ? rr * 4 : Math.Max(0, Math.Min(63, (oct + rc) * 2 + ((fn & 0x200) != 0 ? 1 : 0) + rr * 4));
                double a = rate >= 60 ? 4 : rate >= 56 ? 2 + (rate & 3) * 0.5 : rate >= 52 ? 1 + (rate & 3) * 0.25 : (4 + (rate & 3)) / 8.0;
                int shift = rate >= 48 ? 0 : 12 - rate / 4;
                return 511 / a * (1 << shift) / 44100;
            }

            // The channel a new note of a ?PYn row takes: one that is silent (the row's first such:
            // which of them makes no difference to the ear, and a choice that does not depend on
            // what was played long ago lets the song's repeat be found sooner), or else the one
            // whose key went off first, or else the oldest note's.
            // (A row ends its note when the next starts, so the second is always there.)
            Tone Take(Voice v)
            {
                if (v.Tones.Length == 1) return v.Tones[0];
                Tone best = null;
                foreach (Tone t in v.Tones) if (t.Silent) return t;
                foreach (Tone t in v.Tones) if ((!t.Key || t.Releasing) && (best == null || t.OffTick < best.OffTick)) best = t;
                if (best != null)
                {
                    Cut(best);
                    best.CutFall = best.Releasing ? 0 : FallOf(best, best.Out.E3 < 0 || best.Damp ? 15 : best.Out.E3 & 15);
                    return best;
                }
                foreach (Tone t in v.Tones) if (best == null || t.OnTick < best.OnTick) best = t;
                Cut(best); best.CutFall = 0;
                return best;
            }

            // The release of t is cut here: how loud it was.
            void Cut(Tone t)
            {
                t.CutDb = t.Eg + 0.375 * t.Out.Tl - WaveDb(t, t.Played);
            }

            // The wave's own level where it is played from, in dB (its RMS over HeardSeconds; 0 of a
            // ROM wave, which is not known here).
            double WaveDb(Tone t, double from)
            {
                Sample sm = t.Zone.Sample;
                if (sm.Rom >= 0 || sm.Wave < 0) return 0;
                Opl4Converter.RamWave w = song.waves[sm.Wave];
                int n = Math.Max(1, (int)(t.Rate * HeardSeconds)), length = w.Pcm.Length;
                double sum = 0;
                for (int i = 0; i < n; i++)
                {
                    double at = from + i;
                    if (at >= length)
                    {
                        if (!sm.Loops || w.Loop >= length) break;       // it has played to its end
                        at = w.Loop + (at - w.Loop) % (length - w.Loop);
                    }
                    double x = w.Pcm[(int)at] / 32768.0;
                    sum += x * x;
                }
                return Math.Max(-96, 10 * Math.Log10(sum / n + 1e-12));
            }

            // How fast the chip lets a note fall at rate rr, in dB a second.
            static double FallOf(Tone t, int rr) => 511 * 0.1875 / ReleaseSeconds(t.Damp ? 15 : t.Out.E3 < 0 ? 15 : t.Out.E3 >> 4, rr, t.Oct, t.Fn);

            // The envelope generator's fall in this tick (an attack is taken as over at once; what a
            // ROM wave picked by its number has of its own is not known here, and taken as no fall).
            void Fall(Tone t)
            {
                Sound s = t.Out;
                int rr;
                if (!t.Key) rr = t.Damp || s.E3 < 0 ? 15 : t.Rv && t.Eg >= 18 ? 5 : s.E3 & 15;
                else if (s.E1 < 0 || s.E2 < 0) return;
                else { int dl = s.E2 >> 4; rr = t.Eg < (dl == 15 ? 93 : 3 * dl) ? s.E1 & 15 : s.E2 & 15; }
                t.Eg = Math.Min(96, t.Eg + FallOf(t, rr) * period);
            }

            // A release cut short by the note of t counts where it is heard: it would have gone on
            // for HeardSeconds or more at no more than HeardDb under that note. (Of the rows of six
            // songs, played with 2 and 3 channels against 8, what this finds is as far under the
            // note as the difference that is measured, within about 5 dB down to 34 dB.)
            const double HeardDb = 30, HeardSeconds = 0.03;
            void Heard(Voice v, Tone t, Ev e)
            {
                double loud = -96;
                for (int i = 0; i < 4; i++) loud = Math.Max(loud, WaveDb(t, i * HeardSeconds * t.Rate));     // (the attack, for a tenth of a second)
                double under = t.CutDb - (0.375 * Math.Max(0, Math.Min(127, t.BaseTl + t.Zone.Tl + 8 * headroom)) - loud);
                t.CutDb = double.NaN;
                if (under + t.CutFall * HeardSeconds > HeardDb) return;
                if (!v.Cuts.TryGetValue((e.Row, e.Col), out double was) || under < was) v.Cuts[(e.Row, e.Col)] = under;
            }

            // The rows' repeat goes back to its L with the lists as they were there the first time.
            static void ListsBack(Voice v) { if (v.T.HasList) { v.Vl = v.VlL; v.VlAt = v.VlAtL; v.Pl = v.PlL; v.PlAt = v.PlAtL; } }

            static Queue<Ev> Listed(Voice v, Ev e)
            {
                Queue<Ev> to = new();
                void Put(K kind, int a) => to.Enqueue(new Ev { Kind = kind, A = a, Row = e.Row, Col = e.Col });
                if (v.Vl != null)
                {
                    (int level, int q) = v.Vl.Items[v.VlAt];
                    if (v.Vl.Pairs) Put(K.Q, q);
                    Put(K.Tl, level); v.VlAt = (v.VlAt + 1) % v.Vl.Items.Count;
                }
                if (v.Pl != null) { Put(K.Pan, v.Pl.Items[v.PlAt].Value); v.PlAt = (v.PlAt + 1) % v.Pl.Items.Count; }
                to.Enqueue(e);
                return to;
            }

            void Fetch(Voice v, int tick)
            {
                Queue<Ev> todo = null;
                bool wrapped = false;
                // (q255, mucomDotNET: the note that ends here was not keyed off if q was 255 when it
                // ended, whatever q the commands before the next note set. A rest goes by the q before it.)
                bool hold = (v.T.Plain ? Q(v) : v.Q) == 255;
                while (true)
                {
                    Ev late = v.Late; v.Late = null;
                    bool put = todo != null && todo.Count > 0;       // (what the lists put before a note, and the note)
                    if (!put && late == null && v.Pc >= v.T.Events.Count)
                    {
                        if (v.T.LoopAt < 0 || wrapped || v.T.LoopAt >= v.T.Events.Count || song.ownEnds)
                        {
                            // The row is over (or its repeat holds no note or rest).
                            if (v.T.Fm)
                            {
                                // (R's echo keeps its level as the key goes off; what follows / in ?VE is played.)
                                v.Held = false;
                                if (v.P.Current != v || v.RevOn) v.FmKey = v.FmRel = false;
                                else if (!v.FmRel) FmGate(v);
                            }
                            else if (v.T.Adpcm) { v.AKey = v.Held = false; v.EnvPhase = 0; }
                            else if (v.T.Rhythm) { v.P.Pages[0].RDump |= v.RMask; v.Held = false; }      // the driver's key-off at a part's end
                            else if (v.T.Plain && v.Cur != null)
                            {
                                Release(v, v.Cur, tick);
                                // (E's release may never end: the row's end is the notes' end.)
                                if (!v.P.Many || v.P.Current == v) foreach (Tone x in v.Tones) if (x.Env != null && x.Key) KeyOff(x, tick, tick);
                            }
                            v.Ended = true; v.EndTick = tick; return;
                        }
                        if (v.Wraps++ == 0) v.LoopLength = tick - v.FirstLoop;
                        v.Pc = v.T.LoopAt; ListsBack(v); wrapped = true;
                    }
                    if (!put && late == null && v.Pc == v.T.LoopAt && v.FirstLoop < 0)
                    {
                        v.FirstLoop = tick;
                        v.VlL = v.Vl; v.VlAtL = v.VlAt; v.PlL = v.Pl; v.PlAtL = v.PlAt;
                    }
                    Ev e = put ? todo.Dequeue() : late ?? v.T.Events[v.Pc++];
                    // ?VL ?PL: a note as it is written (not one that goes on with & or ^, nor what ?QD kept
                    // of one) takes an item of each, as if q, ?TL and ?PA were written before it.
                    if (e.Kind == K.Note && !put && late == null && !v.TieIn && !v.OnTime && (v.Vl != null || v.Pl != null)) { todo = Listed(v, e); continue; }
                    // ?QDn: a rest of n clocks, then the note for what is left of its length (a note of n
                    // clocks or fewer is not struck). Not a note that goes on with & from the one before,
                    // nor one a slide comes before.
                    if (e.Kind == K.Note && late == null && v.T.HasQd)
                    {
                        bool onTime = v.OnTime; v.OnTime = false;
                        if (v.Qd > 0 && !v.TieIn && !onTime && !e.Slid)
                        {
                            if (e.A2 > v.Qd) { v.Late = e.Copy(); v.Late.A2 -= v.Qd; v.Late.Quiet = true; }
                            else v.OnTime = e.Tie;      // (what it was tied to starts as a note of its own, on time)
                            e = new Ev { Kind = K.Rest, A2 = Math.Min(v.Qd, e.A2), Row = e.Row, Col = e.Col, Len = e.Len };
                        }
                    }
                    if (e.Kind is K.Note or K.Rest && e.Row > 0 && e.Col > 0 && !e.Quiet) { Marks.Add(tick); Marks.Add(v.T.TraceKey); Marks.Add(e.Row); Marks.Add(e.Col); Marks.Add(e.Len); }
                    if (e.Kind == K.Note && v.P.Many && !v.T.Rhythm)
                    {
                        // A page that keyed on in this tick keeps the channel: the note of a later page is not played.
                        // Nor is a note that goes on with & as the note before it, when the page has lost the
                        // channel since. (The driver takes the channel back there without a key on, which
                        // cuts the other page's note; its compiler ties every note over 127 clocks so.)
                        bool goesOn = v.TieIn && e.A == v.PageNote;
                        if ((v.P.KeyOn != null && v.P.KeyOn != v) || (v.P.Current != v && goesOn))
                        {
                            wrapped = false; v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        }
                        if (v.P.Current != v) TakeChannel(v, tick);
                        if (!goesOn) v.P.KeyOn = v;
                        v.PageNote = e.A;
                    }
                    if ((v.T.Rhythm || v.T.Adpcm) && (e.Kind is K.Note or K.Rest or K.V or K.VRel or K.Pan or K.Inst or K.AutoPan or K.SoftEnv || (v.T.Adpcm && e.Kind == K.VMode)))
                    {
                        if (!Other(v, e)) continue;
                        wrapped = false;
                        return;
                    }
                    switch (e.Kind)
                    {
                        case K.LoopStart: break;
                        case K.LoopEnd:
                        {
                            int left = (v.Left.TryGetValue(v.Pc - 1, out int l) ? l : e.A) - 1;
                            if (left > 0) { v.Left[v.Pc - 1] = left; v.Pc = e.Jump + 1; } else v.Left.Remove(v.Pc - 1);
                            break;
                        }
                        case K.LoopBreak:
                        {
                            Ev end = v.T.Events[e.Jump];
                            if ((v.Left.TryGetValue(e.Jump, out int l) ? l : end.A) == 1) { v.Left.Remove(e.Jump); v.Pc = e.Jump + 1; }
                            break;
                        }
                        case K.Tempo:
                            if (e.A2 > 0) { glideFrom = timerB; glideTo = e.A; glideClocks = e.A2; glideAt = 0; }
                            else { timerB = e.A; tempoSet = true; glideClocks = 0; }
                            break;
                        case K.Note:
                        {
                            wrapped = false;
                            if (v.T.Fm)
                            {
                                if (v.Patch == null) throw new Refused(e.Row, e.Col, $"{v.T.Name} plays a note before a voice is chosen (@n of an OPL voice).");
                                // A new note: the key goes off and on again, the voice @ chose is loaded.
                                // After &: the pitch moves and the key stays as it is.
                                // (q255, mucomDotNET: the key stays on from note to note.)
                                bool legato = !v.TieIn && hold && v.FmKey;
                                bool same = v.TieIn && e.A == v.FmNote && v.Detune == v.FmDetune && v.Dt == v.FmDt;
                                if (legato) { v.Held = v.FmLoad = true; Notes++; }
                                else if (!v.TieIn) { v.FmStart = v.FmKey = v.Held = true; Notes++; }
                                if (!v.TieIn)
                                {
                                    // ?VE and ?KE start with the note; ?QF counts from its key on.
                                    v.FmVe = v.Ve == Unset ? null : new Env(song.volumeTables[v.Ve]);
                                    v.FmKe = v.Ke == Unset ? null : new Env(song.bendTables[v.Ke], v.KeHow);
                                    v.FmRel = false; v.FmQf = v.Qf == Unset ? 0 : v.Qf;
                                    if (!legato) v.FmAge = 0;
                                }
                                // (After & the driver keys on too, when the note is another than the one before:
                                // that is heard when the key is off, after a rest or when a page takes the channel.)
                                else if (e.A != v.FmNote && !v.FmKey) v.FmStart = v.FmKey = v.Held = true;
                                if (!same)
                                {
                                    // The LFO starts anew with a note; after & to another note only its swing does.
                                    if (!v.TieIn)
                                    {
                                        v.Lf.Reset();
                                        if (v.MorphTo != null && v.MorphAgain) { v.Patch = Copy(v.MorphFrom); v.MorphWork = v.MorphWait; }
                                    }
                                    v.Lf.Reset2();
                                    if (v.TlLfo) TlRestart(v);
                                    v.RevTail = false;
                                    int from = e.A - 24;
                                    v.FBlk = from >= 0 ? from / 12 : -((11 - from) / 12);
                                    v.FNum = OpnFnum[from - v.FBlk * 12] + v.Detune; v.FLive = false;
                                }
                                v.FmNote = e.A; v.FmDetune = v.Detune; v.FmDt = v.Dt;
                                if (!same || !v.FLive) v.FmHzNow = FmPitch(e.A, v.Detune, v.Dt, out v.FmF, out v.FmBlock);
                                v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                                return;
                            }
                            if (v.Ins == null) throw new Refused(e.Row, e.Col, $"{v.T.Name} plays a note before an instrument is chosen (@n of #opl4wav).");
                            Tone t;
                            // (q255, mucomDotNET: the key stays on from note to note, as after &.)
                            bool slur = !v.TieIn && hold && v.Cur != null && v.Cur.Key && !v.Cur.Releasing;
                            if (slur) { v.Lf.Reset(); Notes++; }
                            if (!v.TieIn && !slur)
                            {
                                // A new note: the one before ends, and this one takes a channel.
                                if (v.Cur != null) Release(v, v.Cur, tick);
                                t = v.Cur = Take(v);
                                t.Bend = 0; v.Lf.Reset(); v.Lf.Reset2();
                                t.Env = v.Env; t.EnvPhase = v.Env != null ? 1 : 0; t.EnvCnt = v.Env != null ? v.Env[0] : 0;
                                t.Zone = ZoneFor(v.Ins, e.A); song.Place(t.Zone.Sample, e.Row, e.Col);
                                t.Start = t.Key = true; t.Releasing = t.Silent = false; t.Age = 0; t.OnTick = tick; t.Mute = !v.Es;
                                t.Ve = v.Env != null ? null : Run(song.volumeTables, v.Ve, v.InsVe);
                                t.Ke = Run(song.bendTables, v.Ke, v.InsKe, v.Ke != Unset ? v.KeHow : v.InsKeHow);
                                t.Pe = Run(song.panTables, v.Pe, v.InsPe);
                                t.Qf = Math.Max(0, Or(v.Qf, v.InsQf));
                                t.BaseTl = RowTl(v, tick); t.PanBase = NotePan(v, t.Zone, tick);
                                t.Eg = t.Played = 0;
                                t.Left = t.Zone.Sample.Loops ? double.PositiveInfinity : t.Zone.Sample.Length;
                                v.Held = true; Notes++;
                            }
                            else
                            {
                                // After &: the pitch moves and the key stays as it is (the wave too).
                                t = v.Cur ??= v.Tones[0];
                                if (t.Zone == null) { t.Zone = ZoneFor(v.Ins, e.A); song.Place(t.Zone.Sample, e.Row, e.Col); t.Silent = false; }
                                if (t.Note != e.A) { t.Bend = 0; v.Lf.Reset2(); }
                                if (v.Tones.Length == 1) { t.BaseTl = RowTl(v, tick); t.PanBase = NotePan(v, t.Zone, tick); }
                            }
                            t.Note = e.A; t.Cents = Detune(v) + KtCents(v, e.A); t.He = v.He ?? v.InsHe;
                            t.Ls = Or(v.Ls, v.InsLs); t.Lv = Or(v.Lv, v.InsLv); t.La = Or(v.La, v.InsLa);
                            int rv = Or(v.Rv, v.InsRv);
                            t.Rv = rv != Unset ? rv != 0 : v.Ins.Reverb; t.Damp = v.Ins.Damp; t.LfoOff = v.Ins.LfoOff;
                            Pitch(t, count: true);
                            if (!double.IsNaN(t.CutDb)) Heard(v, t, e);
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        }
                        case K.Rest:
                            wrapped = false;
                            if (v.T.Fm)
                            {
                                // With R (and not Rm1) a rest is the note's echo: its level down, its key on.
                                if (v.Q != 255)
                                {
                                    if (v.RevOn && !v.RevMode) v.RevTail = true;
                                    else if (v.FmVe != null && v.FmVe.T.HasRelease && v.FmKey) { v.FmVe.Release(); v.FmRel = true; }
                                    else v.FmKey = false;
                                    v.FmKe?.Release();
                                }
                                v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                                return;
                            }
                            if (v.Cur != null && Q(v) != 255) Release(v, v.Cur, tick);
                            if (v.Tones.Length == 1 && v.Tones[0].Zone != null && (!v.P.Many || v.P.Current == v)) { v.Tones[0].BaseTl = RowTl(v, tick); v.Tones[0].PanBase = NotePan(v, v.Tones[0].Zone, tick); }
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        case K.V:
                            if (v.T.Fm && e.A2 == -1 && v.VMode < 2 && e.A > 15) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?VS{e.A}: the volume is 0 to 15 (0 to 127 after vm2).");
                            if (v.T.Fm && e.A2 == -1 && v.VMode == 3) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?VS sets v: after vm3 the operators have levels of their own (v a,b,c,d).");
                            v.V = e.A; v.Tl = -1; v.VolSlide = null; v.FmSlide = null; break;
                        case K.VRel:
                            v.FmSlide = null;
                            // (vm3: every operator's level moves.)
                            if (v.T.Fm && v.VMode == 3) v.VOps = v.VOps.Select(x => x == 255 ? 255 : Math.Max(0, Math.Min(127, x - e.A))).ToArray();
                            v.V = Math.Max(0, Math.Min(v.T.Fm && v.VMode >= 2 ? 127 : 15, v.V + e.A)); v.Tl = -1; v.VolSlide = null;
                            break;
                        case K.VMode:
                            // (vm is the row's, whichever page writes it.)
                            foreach (Voice x in v.P.Pages)
                            {
                                x.FmSlide = null;
                                x.VMode = e.A;
                                if (e.He != null) x.VTable = e.He;
                                if (e.A < 2) x.V = Math.Min(15, x.V);
                            }
                            break;
                        case K.VOps: v.VOps = e.He; v.FmSlide = null; break;
                        case K.Lfo:
                            if (v.T.Rhythm) break;      // (read and not played)
                            switch (e.A)
                            {
                                case 0:
                                    v.Lf.Delay = v.Lf.DelayWork = e.He[0]; v.Lf.Count = v.Lf.CountWork = e.He[1];
                                    v.Lf.Delta = v.Lf.DeltaWork = e.He[2]; v.Lf.Peak = e.He[3]; v.Lf.PeakWork = e.He[3] >> 1;
                                    v.Lf.On = true;
                                    break;
                                case 1: v.Lf.On = false; break;
                                case 2: v.Lf.On = true; break;
                                case 3: v.Lf.Delay = v.Lf.DelayWork = e.He[0]; break;
                                case 4: v.Lf.Count = v.Lf.CountWork = e.He[0]; break;
                                case 5: v.Lf.Delta = v.Lf.DeltaWork = e.He[0]; v.Lf.Reset(); break;
                                case 6: v.Lf.Peak = e.He[0]; v.Lf.PeakWork = e.He[0] >> 1; break;
                                case 7:
                                    if (e.He[0] == 0) { v.TlLfo = false; v.TlNow = -1; }
                                    else { v.TlLfo = v.TlEver = true; v.TlSlots = e.He[0]; v.TlBase = v.TlVal = e.He[1]; }
                                    break;
                            }
                            break;
                        case K.Porta:
                            v.PortaOn = true; v.PortaCont = false; v.PortaWork = 0;
                            v.PortaFrom = e.A; v.PortaTo = e.A2; v.PortaTotal = e.He[0];
                            break;
                        case K.Reverb:
                            if (e.A == 0) { v.RevVol = e.A2; v.RevOn = true; }
                            else if (e.A == 1) v.RevMode = e.A2 != 0;
                            else { v.RevOn = e.A2 != 0; if (!v.RevOn) v.RevTail = false; }
                            break;
                        case K.AutoPan:
                            v.AutoPan = e.A; v.PanCount = v.PanWork = e.A2; v.PanIx = e.A == 4 ? 2 : e.A == 5 ? 0 : 1;
                            SetPanOf(v, AutoPanTable[v.PanIx], tick);
                            break;
                        case K.HLfo: v.HVib = e.He[1] != 0 ? 1 : Unset; v.HAm = e.He[2] != 0 ? 1 : Unset; v.Rewrite = true; break;
                        case K.Y:
                            // The write as it is; what the rows write themselves they write again in their turn.
                            if (e.A == 2)
                            {
                                Write(e.He[0], e.He[1], true);
                                if (e.He[0] is >= 0x08 and < 0x20) channelWave[e.He[0] - 0x08] = -1;
                                for (int k = 0; k < 5; k++) if (e.He[0] >= RomOwn[k] && e.He[0] < RomOwn[k] + 24 && channelWave[e.He[0] - RomOwn[k]] < Opl4Converter.FirstRamWave) romSet[e.He[0] - RomOwn[k]] |= 1 << k;
                            }
                            else if (e.A == 3)
                            {
                                // The MSX's PSG (y5,3,register,value): bits 7 and 6 of register 7 are the MSX's
                                // I/O port directions, and a volume comes down by #opl4psg as the rows' do.
                                int val = e.He[1];
                                if (e.He[0] == 7) val = (val & 0x3F) | 0x80;
                                else if (e.He[0] >= 8 && e.He[0] <= 10 && song.psgDown > 0 && (val & 0x10) == 0) val = Opl4Converter.PsgDown(val, song.psgDown);
                                o.Add(Opl4Converter.PortPsg << 16 | e.He[0] << 8 | val);
                            }
                            else { fm[e.A << 8 | e.He[0]] = -1; Fm(e.A, e.He[0], e.He[1]); }
                            break;
                        case K.Morph:
                            v.MorphFrom = song.PatchOf(e.A); v.MorphTo = song.PatchOf(e.He[0]); v.MorphWait = v.MorphWork = e.He[1]; v.MorphAgain = e.He[2] != 0;
                            v.Patch = Copy(v.MorphFrom); v.Ow = null; v.Ve = v.Ke = v.Qf = Unset; v.Qd = 0;
                            break;
                        // E holds until a ?VE is written; a note takes it when it starts.
                        case K.SoftEnv: v.Env = e.He; break;
                        case K.Tl: v.Tl = e.A; v.VolSlide = null; break;
                        case K.TlSlide: case K.VSlide:
                        {
                            if (v.T.Fm)
                            {
                                // An OP3 row: v's steps of total level (0.75 dB) from where they are now to those of the new v.
                                if (v.VMode == 3) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?VS slides v: after vm3 the operators have levels of their own (v a,b,c,d).");
                                if (v.VMode < 2 && e.A > 15) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?VS{e.A}: the volume is 0 to 15 (0 to 127 after vm2).");
                                int was = v.FmSlide != null ? v.FmSlide.At(tick) : VolumeSteps(v);
                                v.V = e.A;
                                v.FmSlide = new Slide { From = was, To = VolumeSteps(v), Len = e.A2, Start = tick, Last = was };
                                break;
                            }
                            // From the level it has now; ( ) and a later v count from where it is going.
                            int from = RowTl(v, tick);
                            if (e.Kind == K.TlSlide) v.Tl = e.A; else { v.V = e.A; v.Tl = -1; }
                            v.VolSlide = new Slide { From = from, To = RowTlSet(v), Len = e.A2, Start = tick, Last = from };
                            break;
                        }
                        case K.Pan: v.Pan = e.A; v.InsPan = Unset; v.PanSlide = null; v.AutoPan = 0; break;
                        case K.PanSlide:
                        {
                            int from = RowPan(v, tick);
                            v.Pan = e.A; v.InsPan = Unset; v.AutoPan = 0;
                            v.PanSlide = new Slide { From = from, To = e.A, Len = e.A2, Start = tick, Last = from };
                            break;
                        }
                        case K.Q: v.Q = e.A; v.InsQ = Unset; break;
                        case K.D:
                        {
                            // (Tie: D n+, added to the detune of now, within what D takes)
                            int most = v.T.Fm ? 600 : 1200;
                            v.Detune = !e.Tie ? e.A : v.T.Adpcm ? (short)(v.Detune + e.A) : Math.Max(-most, Math.Min(most, Or(v.InsDetune, v.Detune) + e.A));
                            v.InsDetune = Unset; break;
                        }
                        case K.Vl:
                            if (e.Tie)
                            {
                                // (as after n notes: the last item passed is what they left)
                                if (v.Vl == null) break;
                                int last = (v.VlAt + e.A - 1) % v.Vl.Items.Count; v.VlAt = (last + 1) % v.Vl.Items.Count;
                                v.Tl = v.Vl.Items[last].Value; v.VolSlide = null;
                                if (v.Vl.Pairs) { v.Q = v.Vl.Items[last].Q; v.InsQ = Unset; }
                            }
                            else { v.Vl = e.A == Unset ? null : song.ListOf("VL", e.A); v.VlAt = 0; }
                            break;
                        case K.Pl:
                            if (e.Tie)
                            {
                                if (v.Pl == null) break;
                                int last = (v.PlAt + e.A - 1) % v.Pl.Items.Count; v.PlAt = (last + 1) % v.Pl.Items.Count;
                                v.Pan = v.Pl.Items[last].Value; v.InsPan = Unset; v.PanSlide = null; v.AutoPan = 0;
                            }
                            else { v.Pl = e.A == Unset ? null : song.ListOf("PL", e.A); v.PlAt = 0; }
                            break;
                        case K.He: v.He = e.He; break;       // null: ?HE-
                        case K.Ve: v.Ve = e.A; v.Env = null; break;        // Unset: ?VE-, the instrument's
                        case K.Ke: v.Ke = e.A; v.KeHow = e.He; break;
                        case K.Dt: v.Dt = e.Tie ? Math.Max(-1200, Math.Min(1200, v.Dt + e.A)) : e.A; break;
                        case K.Pe: v.Pe = e.A; break;
                        case K.Kt: v.Kt = e.A; v.KtStart = e.A2; break;
                        case K.Qf: v.Qf = e.A; break;        // Unset: ?QR
                        case K.Qd: v.Qd = e.A; break;
                        case K.Ld: v.Ld = e.A; break;
                        case K.Ls: v.Ls = e.A; break;
                        case K.Lv: v.Lv = e.A; break;
                        case K.La: v.La = e.A; break;
                        case K.Rv: v.Rv = e.A; break;
                        case K.Es: v.Es = e.A != 0; break;
                        case K.Ow:
                            if (v.Patch == null) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?OW follows the @ whose waveforms it changes.");
                            if (e.He.Length != v.Patch.Ops) throw new Refused(e.Row, e.Col, $"{v.T.Name}: ?OW has {e.He.Length} values, and voice @{v.Patch.Number} has {v.Patch.Ops} operators.");
                            v.Ow = e.He;
                            break;
                        case K.Inst:
                            v.Qd = 0;
                            // (An OP3 row's ?OW, ?VE, ?KE and ?QF hold until the next @, as a WAV row's.)
                            if (v.T.Fm) { v.Patch = song.PatchOf(e.A); v.Ow = null; v.MorphTo = null; v.Ve = v.Ke = v.Qf = Unset; v.KeHow = null; break; }
                            // What the instrument before brought, and what the row set for it, end here (6.9 (12)).
                            v.Ins = song.instruments[e.A];
                            v.InsPan = v.InsDetune = v.InsQ = v.InsVe = v.InsKe = v.InsPe = v.InsKt = v.InsQf = Unset; v.InsHe = v.InsKeHow = v.KeHow = null;
                            v.InsLs = v.InsLv = v.InsLa = v.InsRv = Unset;
                            v.He = null; v.Ve = v.Ke = v.Pe = v.Kt = v.Qf = Unset;
                            v.Ls = v.Lv = v.La = v.Rv = Unset;
                            if (v.Ins.Block != null)
                                foreach (Ev b in v.Ins.Block)
                                    switch (b.Kind)
                                    {
                                        case K.Pan: v.InsPan = b.A; break;
                                        case K.Q: v.InsQ = b.A; break;
                                        case K.D: v.InsDetune = b.A; break;
                                        case K.He: v.InsHe = b.He; break;
                                        case K.Ve: v.InsVe = b.A; break;
                                        case K.Ke: v.InsKe = b.A; v.InsKeHow = b.He; break;
                                        case K.Pe: v.InsPe = b.A; break;
                                        case K.Kt: v.InsKt = b.A; v.InsKtStart = b.A2; break;
                                        case K.Qf: v.InsQf = b.A; break;
                                        case K.Ls: v.InsLs = b.A; break;
                                        case K.Lv: v.InsLv = b.A; break;
                                        case K.La: v.InsLa = b.A; break;
                                        case K.Rv: v.InsRv = b.A; break;
                                    }
                            break;
                    }
                }
            }

            static int RowTlSet(Voice v) => v.Tl >= 0 ? v.Tl : VolumeTl(v.V);

            // The wave plays at 22,050 Hz x 2^octave x (1024 + F-Number) / 1024 (octave 1, F-Number 0
            // is 44,100 Hz); D, ?KT and ?KE are in cents.
            void Pitch(Tone t, bool count)
            {
                Zone z = t.Zone;
                double r = z.Sample.Rate * Math.Pow(2, ((t.Note - z.Base) * z.Scale / 100.0 + (t.Cents + t.Bend + (t.Ke?.Value ?? 0)) / 100.0) / 12) / 44100.0;
                int oct = 0;
                while (r >= 2) { r /= 2; oct++; }
                while (r < 1) { r *= 2; oct--; }
                int fn = (int)Math.Round((r - 1) * 1024);
                if (fn == 1024) { fn = 0; oct++; }
                oct++;
                if (oct > 7) { oct = 7; fn = 1023; if (count) High++; }
                if (oct < -7) { oct = -7; fn = 0; if (count) Low++; }
                t.Oct = oct; t.Fn = fn;
                // With the pitch: pseudo reverb (38h bit 3), and the wave number's bit 8 (20h bit 0).
                t.R38 = (oct & 15) << 4 | (t.Rv ? 8 : 0) | fn >> 7; t.R20 = (fn & 127) << 1 | z.Sample.Number >> 8;
                t.Rate = 22050.0 * Math.Pow(2, oct) * (1024 + fn) / 1024;
            }

            // A command of the RHTM or ADPB row, as MUCOM88's driver has those of its G and K parts.
            // True: it took time (a note or a rest).
            bool Other(Voice v, Ev e)
            {
                if (v.T.Rhythm)
                    switch (e.Kind)
                    {
                        case K.Note:
                            // After &: the drums do not strike again, whatever the note (the G part's driver).
                            if (!v.TieIn) { v.P.Pages[0].RHits |= v.RMask; Notes++; }
                            v.Held = true; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return true;
                        // A rest stops the drums @ chose (the YM2608's dump), as q does before a note's end.
                        case K.Rest: if (v.Q != 255) v.P.Pages[0].RDump |= v.RMask; v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie; return true;
                        case K.Inst: v.RMask = e.A; break;
                        case K.V:
                            if (e.He != null) { v.P.Pages[0].RTotal = e.He[0]; for (int i = 0; i < 6; i++) v.RLevel[i] = e.He[i + 1]; }
                            else for (int i = 0; i < 6; i++) if ((v.RMask >> i & 1) != 0) v.RLevel[i] = e.A;
                            break;
                        case K.VRel:
                            if (!e.Tie) v.P.Pages[0].RTotal = (v.P.Pages[0].RTotal + e.A) & 255;
                            else
                                for (int i = 0; i < 6; i++)
                                    if ((v.RMask >> i & 1) != 0)
                                    {
                                        int to = v.RLevel[i] + e.A;
                                        if (to < 0 || to > 31) Stops++;
                                        v.RLevel[i] = Math.Max(0, Math.Min(31, to));
                                    }
                            break;
                        case K.Pan: v.RPan[e.A & 15] = e.A >> 4; v.RAuto[e.A & 15] = 0; break;
                        case K.AutoPan:
                        {
                            int b = e.A & 15, m = e.A >> 4;
                            v.RAuto[b] = m; v.RCount[b] = v.RWork[b] = e.A2; v.RIx[b] = m == 4 ? 2 : m == 5 ? 0 : 1;
                            v.RPan[b] = AutoPanTable[v.RIx[b]];
                            break;
                        }
                    }
                else
                    switch (e.Kind)
                    {
                        case K.Note:
                        {
                            if (v.ASample < 0) throw new Refused(e.Row, e.Col, "ADPB plays a note before a sample is chosen (@n of the #pcm bank).");
                            // After &: the same note plays on; another note starts the sample again (the K part's driver).
                            bool again = !v.TieIn || e.A != v.ACode;
                            if (again)
                            {
                                v.AStart = v.AKey = v.Held = true; Notes++;
                                // The LFO starts anew with every sample; E with every note that is not tied.
                                v.AOff = 0; v.Lf.Reset(); v.Lf.Reset2();
                                if (!v.TieIn || v.EnvPhase == 0) { v.EnvPhase = v.Env != null ? 1 : 0; v.EnvCnt = v.Env != null ? v.Env[0] : 0; }
                            }
                            v.ACode = e.A;
                            int at = e.A - 24;
                            // (The driver's 16 bits: with a D that takes the sum past 65,535 or under 0 the delta-N wraps, music2.cs FMSUB4.)
                            if (again || !v.Lf.On) v.ADelta = Math.Max(256, (int)(((uint)(PcmDelta[at % 12] + v.Detune) >> (at / 12)) & 0xFFFF));
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return true;
                        }
                        case K.Rest: if (v.Q != 255) AdpcmOff(v); v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie; return true;
                        case K.SoftEnv: v.Env = e.He; break;
                        case K.AutoPan:
                            v.AutoPan = e.A; v.PanCount = v.PanWork = e.A2; v.PanIx = e.A == 4 ? 2 : e.A == 5 ? 0 : 1;
                            v.Pan = AutoPanTable[v.PanIx];
                            break;
                        // vm (music2.cs PVMCHG, OTOPCM, PCMVOL, PLAY): after vm1 a sample has the volume its
                        // bank gives it, taken when @ chooses it, and v is added to that when a note starts.
                        // The mode is the part's, whichever page writes it.
                        case K.VMode: foreach (Voice x in v.P.Pages) x.VMode = e.A; break;
                        case K.Inst: v.ASample = e.A; if (v.VMode != 0) v.V = e.A2; break;
                        case K.V: if (v.VMode != 0) v.AVolReg = e.A; else v.V = e.A; break;
                        case K.VRel: v.V = (v.V + e.A) & 255; break;
                        case K.Pan: v.Pan = e.A; v.AutoPan = 0; break;
                    }
                return false;
            }

            static int WavePan(int p) => p switch { 3 => 0, 2 => 9, 1 => 7, _ => 8 };     // both, left, right, off

            // ---- RHTM: the YRW801's drum tones on wave channels 17-22, as the #opl4 converter plays the G part ----
            // A hit: the key off if it is on, the tone (the first time), the level, the key on. v and
            // p move a drum that is sounding at once, as the YM2608's registers do.
            void AdvanceRhythm(Voice v)
            {
                for (int i = 0; i < 6; i++)
                {
                    int c = Opl4Converter.RhythmChannel + i, held = wave[0x68 + c];
                    bool keyed = held >= 0 && (held & 0x80) != 0, hit = (v.RHits >> i & 1) != 0;
                    if (!hit && !keyed) continue;
                    // 0.75 dB a step of the total and the drum's level, from the level at which the ROM
                    // tone is as loud as the YM2608's drum against its FM (DrumShortfall).
                    double need = Opl4Converter.DrumShortfall[i] - ((63 - (v.RTotal & 63)) + (31 - v.RLevel[i])) * 0.75;
                    int tl = Math.Max(0, Math.Min(127, (int)Math.Round((-need + 3 * headroom) / 0.375)));
                    int pan = WavePan(v.RPan[i]);
                    if (!hit) { Write(0x50 + c, tl << 1 | 1); Write(0x68 + c, ((v.RDump >> i & 1) != 0 ? 0 : 0x80) | pan); continue; }
                    // The cymbal, hi-hat and tom tones are far quieter than the YM2608's: they do not decide the mix.
                    if (i is 0 or 1 or 5) Need = Math.Max(Need, need);
                    int[] d = Opl4Converter.Drum[i];
                    if (keyed) Write(0x68 + c, held & 0x7F);
                    int number = (d[2] & 1) << 8 | d[0];
                    if (channelWave[c] != number)
                    {
                        // The tone's wave number (the chip reads its header), then what the tone table gives the drum.
                        Write(0x20 + c, d[2]); Write(0x08 + c, d[0], true); Write(0x38 + c, d[1]);
                        Write(0x80 + c, 0, true); Write(0x98 + c, d[3], true); Write(0xB0 + c, d[4], true); Write(0xC8 + c, d[5], true); Write(0xE0 + c, 0, true);
                        channelWave[c] = number;
                    }
                    Write(0x50 + c, tl << 1 | 1);
                    Write(0x68 + c, 0x80 | pan, true);
                }
                v.RHits = 0; v.RDump = 0;
            }

            // ---- ADPB: a sample of the #pcm bank on wave channel 23, as the #opl4 converter plays the K part ----
            void AdvanceAdpcm(Voice v)
            {
                int c = Opl4Converter.AdpcmChannel, held = wave[0x68 + c];
                bool keyed = held >= 0 && (held & 0x80) != 0;
                if (!v.Ended)
                {
                    // M moves the delta-N itself, a slide what is added to it (music2.cs prcPLS2, prcCTPRO1_PCM).
                    int? step = v.Lf.Tick(null);
                    if (step != null) { v.ADelta += step.Value; v.APitch = true; }
                    if (v.PortaOn)
                    {
                        if (!v.PortaCont) { v.PortaWork = 0; v.PortaCont = true; }
                        if (v.PortaTotal != 0)
                        {
                            int st = v.PortaFrom - 24, ed = v.PortaTo - 24;
                            int stOct = st / 12, stNote = st % 12, edOct = ed / 12, edNote = ed % 12;
                            // (On the K part a higher octave is a lower pitch.)
                            bool neg = edNote < stNote; int dist = Math.Abs(stNote - edNote);
                            if (stOct != edOct) { neg = stOct < edOct; dist = neg ? stNote + 12 * (edOct - stOct) - edNote : edNote + 12 * (stOct - edOct) - stNote; }
                            double at = (double)(dist * v.PortaWork) / v.PortaTotal;
                            int i = (int)at; double frac = at - i;
                            if (neg) i = -i;
                            int a = i + stNote, b = ((a % 12) + 12) % 12, n = (((a + (neg ? -1 : 1)) % 12) + 12) % 12, bsOct, nxOct;
                            if (neg) { bsOct = stOct + ((11 - stNote) - i) / 12; nxOct = b < n ? bsOct + 1 : bsOct; }
                            else { bsOct = stOct - (stNote + i) / 12; nxOct = b > n ? bsOct - 1 : bsOct; }
                            int bs = PcmDelta[b] >> Math.Max(0, bsOct), nx = PcmDelta[n] >> Math.Max(0, nxOct);
                            double d = neg ? nx + (bs - nx) * (1.0 - frac) : bs + (nx - bs) * frac;
                            if (v.PortaWork == 0) v.PortaBefore = neg ? bs : (int)d;
                            int delta = (int)d - v.PortaBefore; v.PortaBefore = (int)d;
                            if (delta != 0) { v.AOff += delta; v.APitch = true; }
                            // (As the driver has it: the note the row holds is now the c of the octave the
                            // slide is in, so only a tie to that c plays on without starting the sample again.)
                            v.ACode = 24 + Math.Max(0, bsOct) * 12;
                            if (++v.PortaWork == v.PortaTotal) v.PortaOn = false;
                        }
                    }
                    if (v.Env != null && v.EnvPhase != 0)
                    {
                        EnvStep(v.Env, ref v.EnvPhase, ref v.EnvCnt);
                        if (v.EnvPhase == 4 && v.EnvCnt == 0) { v.AKey = false; v.EnvPhase = 0; }
                    }
                }
                bool env = v.Env != null && v.EnvPhase != 0;
                void Pitch()
                {
                    // 55,467 Hz x delta-N / 65,536 (times the wave's own rate when it was made shorter).
                    Opl4Converter.RamWave w = song.waves[v.ASample];
                    double r = OpnRate * Math.Max(256, Math.Min(65535, v.ADelta + v.AOff)) / 65536 / 44100.0 * w.Rate; int oct = 0;
                    while (r >= 2) { r /= 2; oct++; }
                    while (r < 1) { r *= 2; oct--; }
                    int fn = (int)Math.Round((r - 1) * 1024);
                    if (fn == 1024) { fn = 0; oct++; }
                    Write(0x38 + c, ((oct + 1) & 15) << 4 | fn >> 7); Write(0x20 + c, (fn & 127) << 1 | 1);
                }
                int Level()
                {
                    Opl4Converter.RamWave w = song.waves[v.ASample];
                    // v as the K part's driver writes it (250 and over is 0); the level is that of the
                    // YM2608's ADPCM against its FM, less what the wave was stored louder by. With E:
                    // the envelope's part of v (music2.cs SOFENVex).
                    int level = env ? (v.EnvCnt * ((v.V & 255) + 1)) >> 8 : v.V >= 250 ? 0 : v.V;
                    if (!env && v.VMode != 0) level = (level + v.AVolReg) & 255;        // vm1: v is added (a byte, as the driver's)
                    int full = env ? v.V & 255 : level;
                    if (full > 0) Need = Math.Max(Need, Opl4Converter.WaveShortfall - w.Gain / 100.0 + 20 * Math.Log10(full / 255.0));
                    if (level == 0) return -1;
                    double need = Opl4Converter.WaveShortfall - w.Gain / 100.0 + 20 * Math.Log10(level / 255.0);
                    return Math.Max(0, Math.Min(127, (int)Math.Round((-need + 3 * headroom) / 0.375)));
                }
                if (v.AStart)
                {
                    song.BankPlayed.Add(v.ASample);
                    int tl = Level();
                    if (keyed) Write(0x68 + c, held & 0x7F);
                    Pitch();
                    int number = Opl4Converter.FirstRamWave + v.ASample;
                    if (channelWave[c] != number) { Write(0x08 + c, number & 255, true); channelWave[c] = number; }
                    Write(0x50 + c, (tl < 0 ? 127 : tl) << 1 | 1);
                    Write(0x68 + c, 0x80 | (tl < 0 && !env ? 8 : WavePan(v.Pan)), true);
                }
                // The key off: silent at once, as the YM2608's ADPCM stops.
                else if (!v.AKey && keyed) { Write(0x50 + c, 0xFF); Write(0x68 + c, 0x08); }
                else if (keyed)
                {
                    if (v.APitch) Pitch();
                    if (env) { int tl = Level(); Write(0x50 + c, (tl < 0 ? 127 : tl) << 1 | 1); }
                    if (v.AutoPan != 0) Write(0x68 + c, 0x80 | WavePan(v.Pan));
                }
                v.AStart = v.APitch = false;
            }

            // E: MUCOM88's software envelope, a step a clock (music2.cs SOFENVex). p: the level it starts
            // at, what it rises by, falls by, the level it falls to, what it falls by from there and after the key-off.
            static void EnvStep(int[] p, ref int phase, ref int cnt)
            {
                switch (phase)
                {
                    case 1: cnt = Math.Min(cnt + p[1], 255); if (cnt == 255) phase = 2; break;
                    case 2: cnt = cnt < p[2] || cnt - p[2] < p[3] ? p[3] : cnt - p[2]; if (cnt == p[3]) phase = 3; break;
                    case 3: cnt = Math.Max(cnt - p[4], 0); if (cnt == 0) phase = 4; break;
                    default: cnt = Math.Max(cnt - p[5], 0); break;
                }
            }

            // ---- an OP3 row's channel, tick by tick ----
            // A note that starts: the key off if it is on, the voice if the channel holds another, the
            // pitch, the key on. v and p are written when they change, also while a note sounds.
            void AdvanceFm(Voice v, int tick)
            {
                int n = v.T.Channel, bank = n < 6 ? n / 3 : (n - 6) / 3, c = n < 6 ? n % 3 : 6 + (n - 6) % 3;
                int b0 = fm[bank << 8 | 0xB0 + c];
                if (!v.Ended) FmEffects(v);
                // ?VE, ?KE, ?VS and ?QF, in the order the WAV rows have them: the end of a release, ?QF's
                // key off, then the tables' clock.
                if (v.FmRel && v.FmVe != null && v.FmVe.ReleaseDone) { v.FmKey = false; v.FmRel = false; }
                if (v.FmQf > 0 && v.FmKey && !v.FmRel && !v.RevTail && !v.FmStart && v.FmAge >= v.FmQf) { FmGate(v); v.Held = false; }
                if (v.FmVe != null && v.FmKey) v.FmVe.Next();
                if (!v.Ended || v.FmKey) v.FmKe?.Next();
                if (v.FmSlide != null && v.FmSlide.Over(tick)) v.FmSlide = null;
                if ((v.FmStart || !v.FmKey) && b0 >= 0 && (b0 & 0x20) != 0) Fm(bank, 0xB0 + c, b0 & ~0x20);
                bool load = (v.FmStart || v.FmLoad) && (v.Loaded != v.Patch || v.LoadedOw != v.Ow);
                if (load || (v.Rewrite && v.Loaded != null))
                {
                    if (load) { v.Loaded = v.Patch; v.LoadedOw = v.Ow; }
                    Patch p = v.Loaded;
                    if (n < 6)
                    {
                        // OP3A-OP3F: the pair works as one channel of 4 operators, or its second half is left silent.
                        int bit = 1 << (bank * 3 + c), four = fm[0x104] < 0 ? 0 : fm[0x104];
                        Fm(1, 0x04, p.Ops == 4 ? four | bit : four & ~bit);
                        if (p.Ops == 2)
                            for (int k = 0; k < 2; k++) { Fm(bank, 0x40 + SlotOf[c + 3] + k * 3, 0x3F); Fm(bank, 0x80 + SlotOf[c + 3] + k * 3, 0xFF); }
                    }
                    for (int k = 0; k < p.Ops; k++)
                    {
                        int slot = SlotOf[c + (k >> 1) * 3] + (k & 1) * 3; int[] op = p.Op[k];
                        // (H: the vibrato of every operator, the tremolo of those that are heard.)
                        int am = v.HAm == 1 && p.Carriers.Contains(k) ? 1 : op[7], vib = v.HVib == 1 ? 1 : op[8];
                        Fm(bank, 0x20 + slot, am << 7 | vib << 6 | op[9] << 5 | op[10] << 4 | op[6]);
                        if (!p.Carriers.Contains(k)) Fm(bank, 0x40 + slot, op[5] << 6 | op[4]);
                        Fm(bank, 0x60 + slot, op[0] << 4 | op[1]);
                        Fm(bank, 0x80 + slot, op[3] << 4 | op[2]);
                        Fm(bank, 0xE0 + slot, v.LoadedOw != null ? v.LoadedOw[k] : op[11]);
                    }
                }
                v.Rewrite = v.FmLoad = false;
                if (v.Loaded != null)
                {
                    // v: the carriers' total levels down by the steps of the YM2608's FM parts (0.75 dB), to 63 at most.
                    Patch p = v.Loaded;
                    for (int k = 0; k < p.Ops; k++)
                    {
                        // MT: the LFO's level on the operators it names, whatever their own; else v on those that are heard.
                        int tl;
                        if (v.TlLfo && v.TlNow >= 0 && (v.TlSlots >> k & 1) != 0) tl = Math.Min(63, v.TlNow);
                        else if (p.Carriers.Contains(k))
                        {
                            tl = CarrierTl(v, p, k);
                            // ?VS: on its way between two volumes. ?VE: the table's level, in the OPL's steps of 0.75 dB.
                            if (v.FmSlide != null && !v.RevTail) tl = Math.Min(63, p.Op[k][4] + v.FmSlide.At(tick));
                            if (v.FmVe != null) tl = Math.Min(63, tl + (VeTl[v.FmVe.Value] + 1) / 2);
                        }
                        else if (v.TlEver) tl = p.Op[k][4];
                        else continue;
                        Fm(bank, 0x40 + SlotOf[c + (k >> 1) * 3] + (k & 1) * 3, p.Op[k][5] << 6 | tl);
                    }
                    int pan = ((v.Pan & 2) != 0 ? 0x10 : 0) | ((v.Pan & 1) != 0 ? 0x20 : 0);       // p1 right, p2 left
                    Fm(bank, 0xC0 + c, pan | p.Fb << 1 | (p.Alg & 1));
                    if (p.Ops == 4) Fm(bank, 0xC0 + c + 3, pan | (p.Alg >> 1 & 1));
                    int f = v.FmF, block = v.FmBlock;
                    // ?DT and ?KE: cents on the pitch the row has now.
                    int cents = v.FmDt + (v.FmKe?.Value ?? 0);
                    if (cents != 0 || v.FmDt != 0) FmHz(v.FmHzNow * Math.Pow(2, cents / 1200.0), out f, out block, count: false);
                    Fm(bank, 0xA0 + c, f & 255);
                    Fm(bank, 0xB0 + c, (v.FmKey ? 0x20 : 0) | block << 2 | f >> 8);
                }
                v.FmStart = false;
                if (v.FmKey) v.FmAge = Math.Min(v.FmAge + 1, 256);
            }

            // The level of an operator that is heard: its own and what v takes off it (vm: by which table).
            static int CarrierTl(Voice v, Patch p, int k)
            {
                int e;
                if (v.VMode == 2) e = 127 - Math.Max(0, Math.Min(127, v.V));
                else if (v.VMode == 3) e = v.VOps[p.Ops - 1 - k];      // v a,b,c,d: from the last operator to the first
                else
                {
                    int ix = Math.Max(0, Math.Min(15, v.V)) + 4;
                    // R: the note's echo, at the level between its own and R's (music2.cs FS2).
                    if (v.RevTail) ix = Math.Max(0, Math.Min(19, (ix + v.RevVol) >> 1));
                    e = v.VMode == 1 && v.VTable != null ? v.VTable[19 - ix] : FmVolume20[ix] - 2;
                }
                return Math.Min(63, p.Op[k][4] + e);
            }

            // The YM2608's F-number kept between 26Ah and 4D3h by moving its block (music2.cs GetFnum):
            // a block is 26Ah steps to the driver, so a step of M is of one size all over a block.
            static void Norm(ref int blk, ref int num)
            {
                while (num < 0x26A) { if (blk <= 0) break; blk--; num += 0x26A; }
                while (num >= 0x4D4) { if (blk >= 7) break; blk++; num -= 0x26A; }
                num = Math.Max(0, Math.Min(0x7FF, num));
            }

            // An OP3 row's voice morphing, LFO and slide of this tick, in the driver's order (music2.cs AddEffect).
            void FmEffects(Voice v)
            {
                if (v.MorphTo != null && v.MorphWait > 0 && --v.MorphWork == 0)
                {
                    v.MorphWork = v.MorphWait;
                    Patch w = v.Patch, to = v.MorphTo; bool moved = false;
                    for (int k = 0; k < w.Ops; k++)
                        for (int f = 0; f < 12; f++)
                            if (w.Op[k][f] != to.Op[k][f]) { w.Op[k][f] += Math.Sign(to.Op[k][f] - w.Op[k][f]); moved = true; }
                    if (w.Fb != to.Fb) { w.Fb += Math.Sign(to.Fb - w.Fb); moved = true; }
                    if (w.Alg != to.Alg) { w.Alg += Math.Sign(to.Alg - w.Alg); w.Carriers = (w.Ops == 2 ? Carriers2 : Carriers4)[w.Alg]; moved = true; }
                    if (moved) v.Rewrite = true;
                }
                int num = v.FNum, blk = v.FBlk;
                int? step = v.Lf.Tick(v.TlLfo ? () => TlRestart(v) : null);
                if (step != null)
                {
                    if (v.TlLfo) v.TlNow = v.TlVal = Math.Max(0, Math.Min(0x7FF, v.TlVal + step.Value));
                    else { v.FNum += step.Value; Norm(ref v.FBlk, ref v.FNum); }
                }
                if (v.PortaOn)
                {
                    if (!v.PortaCont) { v.PortaWork = 0; v.PortaCont = true; }
                    if (v.PortaTotal != 0)
                    {
                        // music2.cs prcCTPRO1_FM: between the F-numbers of the two notes it is between,
                        // a block counted as 26Ah; the last tick stops one step short of the note it goes to.
                        int st = v.PortaFrom - 24, ed = v.PortaTo - 24;
                        bool neg = ed < st; int dist = Math.Abs(st - ed);
                        double at = (double)(dist * v.PortaWork) / v.PortaTotal;
                        int i = (int)at; double frac = at - i;
                        if (neg) i = -i;
                        int a = i + st, b = ((a % 12) + 12) % 12, n = (((a + (neg ? 11 : 1)) % 12) + 12) % 12;
                        int bsOct = (a - b) / 12, nx0 = a + (neg ? -1 : 1), nxOct = (nx0 - (((nx0 % 12) + 12) % 12)) / 12;
                        int bs = OpnFnum[b] + bsOct * 0x26A, nx = OpnFnum[n] + nxOct * 0x26A;
                        double d = neg ? nx + (bs - nx) * (1.0 - frac) : bs + (nx - bs) * frac;
                        if (v.PortaWork == 0) v.PortaBefore = neg ? bs : (int)d;
                        int delta = (int)d - v.PortaBefore; v.PortaBefore = (int)d;
                        v.FNum += delta; Norm(ref v.FBlk, ref v.FNum);
                        if (++v.PortaWork == v.PortaTotal) v.PortaOn = false;
                    }
                }
                if (v.FNum == num && v.FBlk == blk) return;
                v.FLive = true;
                FmHz(Math.Max(1, v.FNum) * Math.Pow(2, v.FBlk) * OpnRate / (1 << 21), out v.FmF, out v.FmBlock, count: false);
                v.FmHzNow = lastHz;
            }

            // The pitch a YM2608 FM row plays the note at with D (o1c is the row's lowest: block 0 of
            // MUCOM88's table), as the OPL's block and the largest F-number that fits its 10 bits.
            // cents: ?DT, on that pitch. Returns the pitch without them (what M and { } move).
            double FmPitch(int note, int detune, int cents, out int f, out int block)
            {
                int at = note - 24, octave = at >= 0 ? at / 12 : -((11 - at) / 12);
                double hz = Math.Max(1, OpnFnum[at - octave * 12] + detune) * Math.Pow(2, octave) * OpnRate / (1 << 21);
                FmHz(cents == 0 ? hz : hz * Math.Pow(2, cents / 1200.0), out f, out block, count: true);
                return hz;
            }

            double lastHz;      // the pitch FmHz was last asked for
            void FmHz(double hz, out int f, out int block, bool count)
            {
                lastHz = hz;
                for (block = 0; ; block++)
                {
                    f = (int)Math.Round(hz * (1 << (20 - block)) / OplRate);
                    if (f < 1024) break;
                    if (block == 7) { f = 1023; if (count) FmHigh++; break; }
                }
                if (f < 1) { f = 1; if (count) FmLow++; }
            }

            // ---- the channels, tick by tick ----
            void Advance(Voice v, int tick)
            {
                // Slides: a row's one channel follows the row; the channels of ?PYn that sound move by as much.
                bool sliding = v.VolSlide != null;
                if (v.VolSlide != null)
                {
                    int now = v.VolSlide.At(tick);
                    foreach (Tone t in v.Tones) if (v.Tones.Length == 1) t.BaseTl = now; else if (!t.Silent) t.BaseTl += now - v.VolSlide.Last;
                    v.VolSlide.Last = now;
                    if (v.VolSlide.Over(tick)) v.VolSlide = null;
                }
                if (v.PanSlide != null)
                {
                    int now = v.PanSlide.At(tick);
                    foreach (Tone t in v.Tones) if (v.Tones.Length == 1) t.PanBase = t.Zone != null ? NotePan(v, t.Zone, tick) : now; else if (!t.Silent) t.PanBase += now - v.PanSlide.Last;
                    v.PanSlide.Last = now;
                    if (v.PanSlide.Over(tick)) v.PanSlide = null;
                }
                if (!v.Ended) WaveEffects(v);
                Sound[] kept = v.Ring != null ? new Sound[v.Tones.Length] : null;
                for (int i = 0; i < v.Tones.Length; i++)
                {
                    Tone t = v.Tones[i];
                    if (t.Zone == null) continue;
                    if (t.Env != null && t.EnvPhase != 0 && t.Key) EnvStep(t.Env, ref t.EnvPhase, ref t.EnvCnt);
                    if (t.Releasing && (t.Env != null ? t.EnvCnt == 0 : t.Ve.ReleaseDone)) KeyOff(t, tick, t.OffTick);
                    if (t.Key && !t.Releasing && t.Qf > 0 && t.Age >= t.Qf) Release(v, t, tick);
                    if (t.Ve != null && t.Key) t.Ve.Next();          // it stays where the key went off
                    if (!t.Silent && t.Ke != null) { int was = t.Ke.Value; t.Ke.Next(); if (t.Ke.Value != was) Pitch(t, count: false); }
                    if (!t.Silent) t.Pe?.Next();
                    // The envelope and LFO a wave number brings: a RAM wave's header, a ROM tone's
                    // table; of a ROM wave picked by its number (?WT) they are not known here.
                    Sample sm = t.Zone.Sample;
                    int[] regs = t.Zone.Regs;
                    byte[] env = sm.Rom < 0 ? song.waves[sm.Wave].Env : null;
                    int lfo = regs != null ? regs[0] : env != null ? env[0] : -1, am = regs != null ? regs[4] : env != null ? env[4] : -1;
                    if (t.Ls != Unset || t.Lv != Unset) lfo = (t.Ls != Unset ? t.Ls : lfo < 0 ? 0 : lfo >> 3 & 7) << 3 | (t.Lv != Unset ? t.Lv : lfo < 0 ? 0 : lfo & 7);
                    if (t.La != Unset) am = t.La;
                    Sound s = new()
                    {
                        On = true, Start = t.Start, Key = t.Key, Wave = sm.Number, R38 = t.R38, R20 = t.R20,
                        E1 = t.He != null ? t.He[0] << 4 | t.He[1] : regs != null ? regs[1] : env != null ? env[1] : -1,
                        E2 = t.He != null ? t.He[2] << 4 | t.He[3] : regs != null ? regs[2] : env != null ? env[2] : -1,
                        E3 = t.He != null ? t.He[4] << 4 | t.He[5] : regs != null ? regs[3] : env != null ? env[3] : -1,
                        Lfo = lfo, Am = am, Damp = t.Damp, LfoOff = t.LfoOff,
                        // The LFO from its start at each note, where it is heard.
                        Reset = t.Start && !t.LfoOff && ((lfo > 0 && (lfo & 7) != 0) || am > 0),
                        Tl = Math.Max(0, Math.Min(127, t.BaseTl + t.Zone.Tl + (t.Env != null ? VeTl[t.EnvCnt] : t.Ve != null ? VeTl[t.Ve.Value] : 0) + 8 * headroom)),
                        Pan = Math.Max(-8, Math.Min(7, t.Pe != null ? t.Pe.Value : t.PanBase)) & 15,
                        // What ?VE and a slide write clock by clock is not smoothed by the chip (6.9 (10)).
                        Direct = t.Start || t.Ve != null || t.Env != null || sliding || v.Ld == 1 || (v.Ld == Unset && v.Ins != null && v.Ins.Direct),
                    };
                    t.Out = s; t.Start = false;
                    Apply(t.Channel, s);
                    if (kept != null) { s.Mute = t.Mute; kept[i] = s; }     // ?ES0: not for the echo
                    // The tick passes.
                    if (t.Key) t.Age = Math.Min(t.Age + 1, 256);
                    if (!t.Silent)
                    {
                        Fall(t); t.Played += t.Rate * period;
                        if (!double.IsInfinity(t.Left)) t.Left -= t.Rate * period;
                        if (!t.Key) t.RelLeft -= period;
                        // Silent by the next tick: the wave has played to its end, or the release has run out.
                        if (t.Left <= 0 || (!t.Key && t.RelLeft <= 0)) { t.Silent = true; t.EndedTick = tick + 1; }
                    }
                }
                if (v.Ring != null) v.Ring[tick % v.Ring.Length] = kept;
            }

            // A WAV row's LFO and slide of this tick: in cents, on the note the row sounds now.
            void WaveEffects(Voice v)
            {
                Tone t = v.Cur;
                int? step = v.Lf.Tick(null);
                int move = step ?? 0;
                if (v.PortaOn)
                {
                    if (!v.PortaCont) { v.PortaWork = 0; v.PortaCont = true; }
                    if (v.PortaTotal != 0)
                    {
                        // As the driver's: at its kth tick it is k parts of the clocks on its way, so
                        // the last tick stops one step short of the note it goes to.
                        int now = (int)(100.0 * (v.PortaTo - v.PortaFrom) * v.PortaWork / v.PortaTotal);
                        if (v.PortaWork == 0) v.PortaBefore = now;
                        move += now - v.PortaBefore; v.PortaBefore = now;
                        if (++v.PortaWork == v.PortaTotal) v.PortaOn = false;
                    }
                }
                if (move == 0 || t == null || t.Zone == null || t.Silent) return;
                t.Bend += move;
                Pitch(t, count: false);
            }

            void Echo(Voice v, int tick)
            {
                Sound[] from = tick >= v.Delay ? v.Source.Ring[(tick - v.Delay) % v.Source.Ring.Length] : null;
                Sound[] kept = v.Ring != null ? new Sound[v.T.Poly] : null;
                for (int i = 0; from != null && i < from.Length; i++)
                {
                    Sound s = from[i];
                    s.Tl = Math.Min(127, s.Tl + v.Atten);
                    if ((v.PanMove != 0 || v.PanFlip) && s.Pan != 8)
                    {
                        // ?EC's pan: the sound's own, turned over and moved (what is off stays off).
                        int pan = (s.Pan ^ 8) - 8;
                        s.Pan = Math.Max(-7, Math.Min(7, (v.PanFlip ? -pan : pan) + v.PanMove)) & 15;
                    }
                    Apply(v.T.Channel + i, s);
                    if (kept != null) kept[i] = s;
                }
                if (v.Ring != null) v.Ring[tick % v.Ring.Length] = kept;
            }

            // The writes that bring channel c to a sound. A note that starts: the key off if it is
            // on, the pitch, the wave number (only when the channel plays another wave than before),
            // what the number does not bring, the level at once (level direct), the key.
            void Apply(int c, in Sound s)
            {
                if (!s.On) return;
                int held = wave[0x68 + c];
                bool keyed = held >= 0 && (held & 0x80) != 0;
                if (s.Mute)
                {
                    // A note the echo is not to play (?ES0): its channel only lets go of the note before.
                    if (keyed) Write(0x68 + c, held & 0x7F);
                    return;
                }
                if (s.Start)
                {
                    // (With the key-off the LFO is put back to its start, when the note asks for it.)
                    if (keyed || s.Reset) Write(0x68 + c, (s.Reset ? 0x20 : 0) | s.Pan);
                    Write(0x38 + c, s.R38); Write(0x20 + c, s.R20);
                    // (A ROM wave whose own envelope or LFO the note plays with, after one that set others:
                    // only the wave number brings them back.)
                    if (channelWave[c] != s.Wave || (romSet[c] & ((s.Lfo < 0 ? 1 : 0) | (s.E1 < 0 ? 2 : 0) | (s.E2 < 0 ? 4 : 0) | (s.E3 < 0 ? 8 : 0) | (s.Am < 0 ? 16 : 0))) != 0)
                    {
                        romSet[c] = 0;
                        // The chip reads the wave's header: its envelope and LFO registers now hold the
                        // header's values (a ROM wave's are not known here).
                        Write(0x08 + c, s.Wave & 255, true);
                        channelWave[c] = s.Wave;
                        byte[] env = s.Wave >= Opl4Converter.FirstRamWave ? song.waves[s.Wave - Opl4Converter.FirstRamWave].Env : null;
                        wave[0x80 + c] = env?[0] ?? -1; wave[0x98 + c] = env?[1] ?? -1; wave[0xB0 + c] = env?[2] ?? -1; wave[0xC8 + c] = env?[3] ?? -1; wave[0xE0 + c] = env?[4] ?? -1;
                    }
                    Envelope(c, s);
                    Write(0x50 + c, s.Tl << 1 | 1);
                    Write(0x68 + c, 0x80 | (s.LfoOff ? 0x20 : 0) | s.Pan, true);
                    return;
                }
                if (!s.Key && keyed) Write(0x68 + c, (s.Damp ? 0x40 : 0) | s.Pan);
                Write(0x38 + c, s.R38); Write(0x20 + c, s.R20);
                Envelope(c, s);
                // A level that changes while a note sounds is moved to by the chip, unless it is to be at once.
                if (wave[0x50 + c] < 0 || wave[0x50 + c] >> 1 != s.Tl) Write(0x50 + c, s.Tl << 1 | (s.Direct ? 1 : 0));
                Write(0x68 + c, s.Key ? 0x80 | (s.LfoOff ? 0x20 : 0) | s.Pan : (s.Damp ? 0x40 : 0) | s.Pan);
            }

            static readonly int[] RomOwn = { 0x80, 0x98, 0xB0, 0xC8, 0xE0 };

            void Envelope(int c, in Sound s)
            {
                if (channelWave[c] is >= 0 and < Opl4Converter.FirstRamWave)
                    romSet[c] |= (s.Lfo >= 0 ? 1 : 0) | (s.E1 >= 0 ? 2 : 0) | (s.E2 >= 0 ? 4 : 0) | (s.E3 >= 0 ? 8 : 0) | (s.Am >= 0 ? 16 : 0);
                if (s.Lfo >= 0) Write(0x80 + c, s.Lfo);
                if (s.E1 >= 0) Write(0x98 + c, s.E1);
                if (s.E2 >= 0) Write(0xB0 + c, s.E2);
                if (s.E3 >= 0) Write(0xC8 + c, s.E3);
                if (s.Am >= 0) Write(0xE0 + c, s.Am);
            }
        }

        // ---- the stream MUB ---------------------------------------------------------------------
        public void Write(byte[] source)
        {
            // The wav files are stored as they are given (8 or 16 bits); the ADPCM samples as #opl4bits
            // says (8, 12, or without the tag 8 where the sample loses nothing by it).
            byte[] tagText = MDPlayer.MucoNative.MucoMsxMubWriter.HeaderText(source);
            int chosenOnly = (PlayedOnly ? Prune() : 0) + bankWave.Values.Count(w => w == -2);
            byte[] samples = Opl4Mub.SampleBlock(waves, Opl4Mub.WaveBits(tagText), out int eight);
            if (samples.Length > 0x200000)
                throw new Refused(-1, -1, $"The waves take {(samples.Length + 1023) / 1024} KB of the OPL4's RAM; a song has 2,048 KB.");
            int moved = 0, movedTicks = 0;
            if (SpreadWrites) Spread(out moved, out movedTicks);
            if (moved > 0) remarks.Add($"{moved} update(s) of sounding WAV notes moved to the next tick in {movedTicks} tick(s) that held too many writes");
            facts.Moved = moved; facts.MovedTicks = movedTicks;
            if (pack != null) remarks.Add($"{packPlayed} wave(s) of the package {packName} ({pack.Instruments.Count(x => x != null)} instruments, {pack.Samples.Count} samples) are played and stored");
            if (chosenOnly > 0) remarks.Add($"{chosenOnly} sample(s) of the #pcm bank that ADPB chose and did not play are left out");
            byte[] file = Opl4Mub.Assemble(new Opl4Mub.Parts
            {
                Ticks = ticks, LoopTick = loopTick, EndTicks = 1, Restore = restore, LoopTempo = loopTempo,
                Tags = tagText, Samples = samples, Headroom = headroom,
                Chips = (HasFm ? 1 : 0) | (tracks.Any(t => !t.Fm) ? 2 : 0) | (Other?.Chips ?? 0) | (YPsg ? 4 : 0), WaveCount = waves.Count,
                Flags = (tracks.Any(t => t.Rhythm) ? 4 : 0) | (Other != null && Other.SccPlus && (Other.Chips & 0x20) != 0 ? 8 : 0),
                PassAt = passStart, PassTicks = passTicks,
                Adpcm = Other?.Adpcm, Extended = Other != null && ((Other.Chips & 0x18) != 0 || Other.Adpcm.Length > 0),
            }, out Opl4Mub.Stats st, out string error);
            if (file == null) throw new Refused(-1, -1, error ?? "The stream could not be written.");
            Load(out int over, out double heaviest, out int heaviestTick, out int itsWrites, out int itsNumbers, out int itsFm);
            if (over > 0)
                Warn(-1, -1, $"{over} tick(s) hold more writes than an MSX (Z80, 3.58 MHz) is estimated to get through before the next tick{(moved > 0 ? " (after what could wait was moved on)" : "")}: the heaviest, tick {heaviestTick}, about {heaviest:0}% of a tick ({(itsFm > 0 ? itsFm + " FM writes, " : "")}{itsWrites} wave writes, {itsNumbers} of them wave numbers).");
            if (fmHigh > 0) Warn(-1, -1, $"{fmHigh} note(s) of the OP3 rows are higher than the OPL plays (block 7, F-number 1023): they play at its highest pitch.");
            if (fmLow > 0) Warn(-1, -1, $"{fmLow} note(s) of the OP3 rows are lower than the OPL plays (F-number 1): they play at its lowest pitch.");
            if (highNotes > 0) Warn(-1, -1, $"{highNotes} note(s) are higher than the OPL4 can play their wav (octave register over 7): they play at the highest pitch it has.");
            if (lowNotes > 0) Warn(-1, -1, $"{lowNotes} note(s) are lower than the OPL4 can play their wav (octave register under -7): they play at the lowest pitch it has.");
            Result.Mub = file;
            // (The marks of the ticks the stream holds: a repeat goes back to those of its first tick.)
            // With them, tick by tick, where the rows of the other chips and the OP3 rows with YM2608
            // voices are, as their driver reported it: the other chips' with their own keys (A is 0,
            // MSXD 1030 ...), a YM2608 voice's row with its OP3 row's (the FM parts A B C H I J are
            // OP3A to OP3F). A packed MucoMSX score reports its own ticks (key -1; the page finds the places).
            List<int> kept = new(); int own = 0;
            for (int tick = 0; tick < ticks.Count; tick++)
            {
                if (Other != null)
                {
                    List<int> m = Other.MarksAt(tick);
                    for (int k = 0; k + 3 < m.Count; k += 4)
                    {
                        var at = m[k] < 0 ? (m[k + 1], m[k + 2]) : OtherAt(m[k + 1], m[k + 2]);
                        kept.Add(tick); kept.Add(m[k]); kept.Add(at.Item1); kept.Add(at.Item2);
                        kept.Add(m[k] >= 0 && otherPlaces.ContainsKey(m[k + 1]) ? Span(at, OtherAt(m[k + 1], m[k + 2] + m[k + 3])) : m[k + 3]);
                    }
                }
                if (Compat != null)
                {
                    List<int> m = Compat.MarksAt(tick);
                    for (int k = 0; k + 3 < m.Count; k += 4)
                    {
                        // (chip 0, part * 10 + page: the FM parts' letters back to the OP3 rows')
                        int part = m[k] / 10, row3 = part switch { 0 => 0, 1 => 1, 2 => 2, 7 => 3, 8 => 4, 9 => 5, _ => -1 };
                        if (m[k] < 0 || m[k] >= 1000 || row3 < 0) continue;
                        // (The driver reports its commands too; as on the rows with OPL voices, the
                        // places kept are the notes, the rests and the slides.)
                        var (r, c) = Written(m[k + 1], m[k + 2]);
                        if (sourceLines == null || r < 1 || r > sourceLines.Length || c < 1 || c > sourceLines[r - 1].Length || "cdefgabrx{\\".IndexOf(sourceLines[r - 1][c - 1]) < 0) continue;
                        // (without the blanks the driver counts after a rest)
                        int len = Math.Min(Span((r, c), Written(m[k + 1], m[k + 2] + m[k + 3])), sourceLines[r - 1].Length - c + 1);
                        while (len > 1 && sourceLines[r - 1][c - 1 + len - 1] is ' ' or '\t') len--;
                        kept.Add(tick); kept.Add(7000 + row3 * 10 + m[k] % 10); kept.Add(r); kept.Add(c); kept.Add(Math.Max(1, len));
                    }
                }
                for (; own + 4 < marks.Count && marks[own] <= tick; own += 5) if (marks[own] == tick) for (int j = 0; j < 5; j++) kept.Add(marks[own + j]);
            }
            Result.Positions = kept.ToArray();
            facts.Bytes = file.Length; facts.Ticks = st.TotalTicks; facts.LoopTick = st.LoopTick; facts.Notes = notes;
            facts.Heaviest = (int)Math.Round(heaviest); facts.HeaviestTick = heaviestTick; facts.Over = over;
            facts.SilentEnd = st.LoopTick >= 0 ? 0 : (ownEnds ? 1 : 0) | (outSilent ? 2 : 0);
            if (Other != null) { facts.Adpcm = Other.Adpcm.Length; facts.AdpcmWhole = Other.AdpcmWhole; facts.AdpcmNotFollowed = Other.AdpcmNotFollowed; }
            Result.Opl4 = facts;
            Result.Info = $"msPs: {file.Length} bytes (stream {st.Stream} in {st.Segments} segment(s), samples {samples.Length}, tags {file.Length - 64 - st.Stream - samples.Length - (Other?.Adpcm.Length ?? 0)}); "
                + $"{st.TotalTicks} ticks, {st.Frames} frames ({st.Different} different), {st.References} references (depth {st.Deepest}), "
                + $"most writes in a tick {st.MaxWrites}, first tick {st.FirstTick}; {(HasFm ? $"OP3 rows {tracks.Count(t => t.Fm) + compatRows.Count}{(compatRows.Count > 0 ? $" ({compatRows.Count} with YM2608 voices)" : "")}, " : "")}WAV rows {tracks.Count(t => t.Plain)}{(tracks.Any(t => t.Rhythm) ? ", RHTM" : "")}{(tracks.Any(t => t.Adpcm) ? ", ADPB" : "")}, notes {notes}, RAM waves {waves.Count}"
                + (eight > 0 ? $" ({eight} in 8 bits)" : "")
                + (Other != null ? "; other chips: " + string.Join(", ", new[] { (8, "YM2608"), (0x10, "MSX-MUSIC"), (4, "PSG"), (0x20, Other.SccPlus ? "SCC+" : "SCC") }.Where(x => (Other.Chips & x.Item1) != 0).Select(x => x.Item2).DefaultIfEmpty("none"))
                    + $" ({Other.Writes} writes" + (Other.Adpcm.Length > 0 ? $", ADPCM RAM {Other.Adpcm.Length} bytes" + (Other.AdpcmWhole > 0 ? $" (the {Other.AdpcmPlayed} sample(s) the K part plays; the whole bank {Other.AdpcmWhole})" : Other.AdpcmNotFollowed ? " (the whole bank: the addresses of the K part's samples cannot be followed)" : "") : "") + (Other.Loop >= 0 ? $", repeat every {Other.Period} ticks from {Other.Loop}" + (outSilent && Other.SilentCount >= 0 ? $" without a sound: taken as ended after {Other.SilentCount} ticks" : "") : ", end") + ")" : "")
                + (st.LoopTick >= 0 ? $"; repeats from tick {st.LoopTick}" + (restore.Count > 0 ? $" ({restore.Count} writes to get back)" : "") : "; ends")
                + $"; heaviest tick about {heaviest:0}% of a tick on a Z80 (tick {heaviestTick})"
                + string.Concat(remarks.Select(r => "; " + r));
        }

        // An estimate of the Z80's time in each tick after the first, from OPL4TestPlayer's measured
        // costs (SPEC.TXT 6: T-states at 3.58 MHz): the tick itself 264, a group of up to 16 writes
        // to one port 160 and 135 a write for the wave part, 114 and 59 for the FM part, the wait
        // after a wave number 1,013, a tempo 211, and one reference to a unit played before 614
        // (a tick with writes mostly has one).
        // A write to the YM2608 or MSX-MUSIC, with the waits those chips need (player.asm: popna0,
        // popna1, popll, and the wait after the rhythm key, port 0's register 10h).
        const int OtherGroup = 117, Opna0Cost = 93, Opna1Cost = 77, OpllCost = 127, RhythmWait = 237;   // test/cost.py
        void Load(out int over, out double heaviest, out int heaviestTick, out int itsWrites, out int itsNumbers, out int itsFm)
        {
            over = 0; heaviest = 0; heaviestTick = 0; itsWrites = itsNumbers = itsFm = 0;
            double period = 0;
            for (int k = 0; k < ticks.Count; k++)
            {
                Opl4Converter.Tick t = ticks[k];
                if (t.Period > 0) period = t.Period;
                if (k == 0 || period <= 0) continue;
                double share = Cost(t, out int writes, out int numbers, out int fmWrites) / (period * Z80Clock) * 100;
                if (share > 100) over++;
                if (share > heaviest) { heaviest = share; heaviestTick = k; itsWrites = writes; itsNumbers = numbers; itsFm = fmWrites; }
            }
        }

        // The T-states of one tick's writes (the estimate above).
        static double Cost(Opl4Converter.Tick t, out int writes, out int numbers, out int fmWrites)
        {
            writes = numbers = fmWrites = 0; double cost = 264;
            for (int i = 0; i < t.Out.Count;)
            {
                int port = t.Out[i] >> 16, n = 1;
                while (n < 16 && i + n < t.Out.Count && t.Out[i + n] >> 16 == port) n++;
                if (port == Opl4Converter.PortWave)
                {
                    cost += 160 + n * 135; writes += n;
                    for (int x = 0; x < n; x++) { int reg = t.Out[i + x] >> 8 & 255; if (reg >= 0x08 && reg <= 0x1F) numbers++; }
                }
                else if (port == Opl4Other.PortOpna0)
                {
                    cost += OtherGroup + n * Opna0Cost;
                    for (int x = 0; x < n; x++) if ((t.Out[i + x] >> 8 & 255) == 0x10) cost += RhythmWait;
                }
                else if (port == Opl4Other.PortOpna1) cost += OtherGroup + n * Opna1Cost;
                else if (port == Opl4Other.PortOpll) cost += OtherGroup + n * OpllCost;
                else if (port == Opl4Converter.PortScc) cost += 127 + n * 86;
                else if (port == Opl4Converter.PortPsg) cost += 114 + n * 59;
                else { cost += 114 + n * 59; fmWrites += n; }
                i += n;
            }
            return cost + numbers * 1013 + (t.Period > 0 ? 211 : 0) + (t.Out.Count > 0 ? 614 : 0);
        }

        // A tick that holds more writes than the Z80 gets through before the next one makes everything
        // after it late. What can wait a tick is moved on until the tick fits: the updates of WAV
        // notes that are sounding (a level, a pitch: what the slides, the tables and the LFO write).
        // A channel whose key or wave changes in the tick keeps all its writes, as do the FM part
        // and the other chips. In the next tick a moved write comes before that tick's own, and is
        // dropped where that tick writes the register itself. Of the updates that can wait, the one
        // that has waited the fewest ticks in a row goes first (then the higher channel, then the
        // level before the pitch), so that none is kept back for long.
        // A tick is taken as full at 85%: the estimate has come out up to 7% under what the player took.
        public const double SpreadRoom = 0.85;
        void Spread(out int moved, out int from)
        {
            moved = from = 0;
            double period = 0;
            bool[] key = new bool[24];
            int[] waited = new int[48];                 // channel * 2 + (0: its level, 1: its pitch)
            for (int k = 0; k < ticks.Count; k++)
            {
                Opl4Converter.Tick t = ticks[k];
                if (t.Period > 0) period = t.Period;
                bool[] busy = new bool[24];
                foreach (int w in t.Out)
                {
                    if (w >> 16 != Opl4Converter.PortWave) continue;
                    int reg = w >> 8 & 255;
                    if (reg >= 0x08 && reg <= 0x1F) busy[reg - 0x08] = true;
                    else if (reg >= 0x68 && reg <= 0x7F)
                    {
                        bool on = (w & 0x80) != 0;
                        if (on != key[reg - 0x68]) busy[reg - 0x68] = true;
                        key[reg - 0x68] = on;
                    }
                }
                bool[] went = new bool[48];
                // (Not from the first tick, which sets the chip up, nor from the last, which nothing follows.)
                // An update the next tick writes again is simply left out. One it does not write is put
                // into it only while that tick stays within the room (a tick must not be made too full by
                // what was moved into it: it may hold key changes, which cannot move on), and never into
                // the tick a repeat goes back to (it would be written again every time round, with a value
                // from before the repeat).
                double room = period * Z80Clock * SpreadRoom;
                if (k > 0 && k < ticks.Count - 1 && period > 0 && Cost(t, out _, out _, out _) > room)
                {
                    Opl4Converter.Tick next = ticks[k + 1];
                    bool Mine(int w, int what) => w >> 16 == Opl4Converter.PortWave && ((w >> 8 & 255) is int r
                        && ((what & 1) == 0 ? r == 0x50 + what / 2 : r == 0x38 + what / 2 || r == 0x20 + what / 2));
                    foreach (int what in Enumerable.Range(0, 48).Where(x => !busy[x / 2] && t.Out.Any(w => Mine(w, x)))
                                 .OrderBy(x => waited[x]).ThenByDescending(x => x / 2).ThenBy(x => x & 1).ToList())
                    {
                        List<int> mine = t.Out.Where(w => Mine(w, what)).ToList();
                        List<int> more = mine.Where(w => !next.Out.Any(x => x >> 8 == w >> 8)).ToList();
                        if (more.Count > 0)
                        {
                            if (k + 1 == loopTick) continue;
                            int at = next.Out.FindIndex(w => w >> 16 == Opl4Converter.PortWave);
                            if (at < 0) at = next.Out.Count;
                            next.Out.InsertRange(at, more);
                            double there = next.Period > 0 ? next.Period * Z80Clock * SpreadRoom : room;
                            if (Cost(next, out _, out _, out _) > there) { next.Out.RemoveRange(at, more.Count); continue; }
                        }
                        t.Out.RemoveAll(w => Mine(w, what));
                        moved += mine.Count; went[what] = true;
                        if (Cost(t, out _, out _, out _) <= room) break;
                    }
                    if (went.Any(x => x)) from++;
                }
                for (int x = 0; x < 48; x++) waited[x] = went[x] ? waited[x] + 1 : 0;
            }
        }
    }

    // ---- the MML of a row ----------------------------------------------------------------------
    sealed class Parser
    {
        readonly Song song; readonly List<Ch> s; readonly Track t; int i;
        int octave = 6, length = 24, clock = 128, shift, shift2, offset;    // as MUCOM88's compiler starts a part
        int opsNow;                             // an OP3 row: the operators of the voice @ chose
        int lastOctave = 1;                     // o without a number
        int lastNote = -1, commands; bool polySet;
        int mask; bool relMode, panMode;        // RHTM: the drums @ chose; vm1, pm1 (mucomDotNET)
        // What MUCOM88's compiler keeps of a part (stage 8): x, s, \, PO, vm.
        int lastName = -1;                      // x: the name of the last note (0 c to 11 b)
        int swing;                              // s: added to a note's length, its sign turning with every note
        readonly List<int> history = new(); int lastLength;     // \: the notes before, the length of the last
        int backAt, backDown;                   // \=n,m
        int porSw, porDelta, porTime, porOld = -1, porPin;      // PO POS POR POL _ __
        int volMode;                            // vm on an OP3 row
        bool inBlock;
        readonly HashSet<string> said = new();

        void Once(int at, string key, string text)
        {
            if (!said.Add(key)) return;
            Ch c = at < s.Count ? s[at] : new Ch { Row = t.Row, Col = -1 };
            song.Warn(c.Row, c.Col, (t.Name != "" ? t.Name + ": " : "") + text);
        }
        readonly Stack<int> loops = new();
        readonly Dictionary<int, List<int>> breaks = new();

        public Parser(Song song, List<Ch> s, Track t) => (this.song, this.s, this.t) = (song, s, t);

        Refused Bad(int at, string text)
        {
            Ch c = at < s.Count ? s[at] : s.Count > 0 ? s[^1] : new Ch { Row = -1, Col = -1 };
            return new Refused(c.Row, c.Col, (t.Name != "" ? t.Name + ": " : "") + text);
        }

        void Blanks() { while (i < s.Count && (s[i].C == ' ' || s[i].C == '\t' || s[i].C == '|')) i++; }
        bool Digit(int at) => at < s.Count && (char.IsAsciiDigit(s[at].C) || s[at].C == '$');

        // A number: decimal, or $ and hexadecimal. sign: a - or + may stand before it.
        bool Number(out int n, bool sign = false, bool peek = false)
        {
            n = 0; int at = i; bool minus = false;
            while (at < s.Count && (s[at].C == ' ' || s[at].C == '\t')) at++;
            if (sign && at < s.Count && (s[at].C == '-' || s[at].C == '+')) { minus = s[at].C == '-'; at++; }
            if (!Digit(at)) return false;
            long v = 0;
            if (s[at].C == '$')
            {
                at++;
                if (at >= s.Count || !char.IsAsciiHexDigit(s[at].C)) throw Bad(at, "$ needs a hexadecimal number.");
                while (at < s.Count && char.IsAsciiHexDigit(s[at].C) && v < int.MaxValue) v = v * 16 + Convert.ToInt32(s[at++].C.ToString(), 16);
            }
            else while (at < s.Count && char.IsAsciiDigit(s[at].C) && v < int.MaxValue) v = v * 10 + s[at++].C - '0';
            if (v >= int.MaxValue) throw Bad(i, "The number is too large.");
            n = minus ? -(int)v : (int)v; if (!peek) i = at;
            return true;
        }

        int Need(string what, int low, int high, bool sign = false)
        {
            int at = i;
            if (!Number(out int n, sign)) throw Bad(at, $"{what} needs a number.");
            if (n < low || n > high) throw Bad(at, $"{what} is {low} to {high}, not {n}.");
            return n;
        }

        // A length as written after a note: a note value, %clocks, or none (the l length), then dots.
        int Length(int at)
        {
            int n = length;
            if (i < s.Count && s[i].C == '%') { i++; n = Need("A length in clocks (%)", 1, 65535); }
            else if (Digit(i))
            {
                int v = Need("A length", 1, 65535);
                if (v > clock) throw Bad(at, $"A length of {v} is shorter than one clock (C{clock}).");
                n = clock / v;
            }
            int add = n;
            while (i < s.Count && s[i].C == '.') { i++; add /= 2; n += add; }
            if (n < 1) throw Bad(at, "The length is shorter than one clock.");
            return n;
        }

        Ev Add(K kind, int at, int a = 0)
        {
            Ev e = new() { Kind = kind, A = a, Row = at < s.Count ? s[at].Row : -1, Col = at < s.Count ? s[at].Col : -1 };
            if (kind is K.Note or K.Rest && at < s.Count)
            {
                // The note's text: its letter, its accidentals, its length.
                int end = at + 1;
                while (end < s.Count && s[end].Row == s[at].Row && s[end].Col == s[at].Col + (end - at) && (s[end].C is '+' or '#' or '-' or '%' or '.' || char.IsAsciiDigit(s[end].C))) end++;
                e.Len = end - at;
            }
            t.Events.Add(e);
            return e;
        }

        // The {commands} of a #opl4wav line: what an instrument brings with it.
        public void Block()
        {
            inBlock = true;
            for (Blanks(); i < s.Count; Blanks())
            {
                char c = s[i].C;
                if (c == '?') { Question(block: true); continue; }
                if (c == 'p' || c == 'q' || c == 'D') { Command(); continue; }
                if (c == ',') throw Bad(i, "#opl4wav: a slide (clocks after a comma) is written in the row, not in the {commands}.");
                throw Bad(i, $"#opl4wav: '{c}' cannot be written in the {{commands}} (they take p, q, D and ? commands).");
            }
        }

        public void Row()
        {
            for (Blanks(); i < s.Count; Blanks())
            {
                commands++;
                if (t.EchoOf != 0) throw Bad(i, "An echo row (?EC) holds nothing else.");
                if (!Command()) break;
            }
            if (loops.Count > 0) throw Bad(s.Count, "A [ has no ].");
            Delays();
        }

        // ?QDn: the notes played after it key on n clocks late and end where they would have (Fetch).
        // As ?QF, to the next @; ?QD0 ends it.
        void Delays()
        {
            t.HasQd = t.Events.Any(e => e.Kind == K.Qd);
            if (t.HasQd) for (int k = 1; k < t.Events.Count; k++) if (t.Events[k].Kind == K.Note && t.Events[k - 1].Kind == K.Porta) t.Events[k].Slid = true;
        }

        static readonly int[] Semis = { 9, 11, 0, 2, 4, 5, 7 };

        bool NoteAt(int at) => at < s.Count && ((s[at].C >= 'a' && s[at].C <= 'g') || s[at].C == 'x');

        // A note's name at s[i] (x: the name of the note before, in the octave of now) as the note it plays.
        int Pitch(int at)
        {
            char c = s[i++].C; int semi;
            if (c == 'x')
            {
                if (lastName < 0) throw Bad(at, "x follows a note (it plays the name of the note before again).");
                semi = lastName;
            }
            else
            {
                semi = Semis[c - 'a'];
                while (i < s.Count && (s[i].C == '+' || s[i].C == '#' || s[i].C == '-')) semi += s[i++].C == '-' ? -1 : 1;
                lastName = ((semi % 12) + 12) % 12;
            }
            int note = 12 * (octave + 1) + semi + shift + shift2;
            if (note < 0 || note > 127) throw Bad(at, "The note is outside what a row can play (with K and k).");
            if (t.Adpcm && (note < 24 || note >= 24 + 96)) throw Bad(at, "The note is outside what ADPB can play (o1c to o8b, with K and k).");
            return note;
        }

        // A note's length: s adds to it, the sign of what it adds turning with every note.
        int NoteLength(int at)
        {
            int n = Length(at) + swing; swing = -swing;
            if (n < 1) throw Bad(at, "With s the note is shorter than one clock.");
            return n;
        }

        void Remember(int note, int clocks)
        {
            history.Insert(0, note);
            if (history.Count > 9) history.RemoveAt(9);
            lastLength = clocks; lastNote = note;
        }

        // ) and ( as the row has them, for \.
        void Louder(int at, int n)
        {
            if (n == 0) return;
            Add(K.VRel, at, n).Tie = t.Rhythm && relMode;
        }

        void Slide(int at, int from, int to, int clocks)
        {
            if (t.Rhythm) throw Bad(at, "Portamento is not for the RHTM row.");
            Ev p = Add(K.Porta, at, from); p.A2 = to; p.He = new[] { clocks };
        }

        // A note while PO is on (muc88.cs analyzePor): a slide from the note before over POL's clocks,
        // then the note itself, tied, for the rest of its length.
        void Glide(int note, int at)
        {
            int clk = NoteLength(at);
            if (porSw == 0 && porPin == 2) porOld = -1;
            if (porOld < 0)
            {
                porOld = note + porDelta;
                if (porOld < 0 || porOld > 127 || (t.Adpcm && (porOld < 24 || porOld >= 24 + 96)))
                    throw Bad(at, "PO: the note the slide starts from is outside what the row can play.");
            }
            int time = Math.Min(porTime, clk), all = clk;
            if (time > 0)
            {
                Slide(at, porOld, note, time);
                Ev e = Add(K.Note, at, porOld); e.A2 = time;
                clk -= time;
                if (clk > 0) e.Tie = true;
            }
            if (clk > 0) Add(K.Note, at, note).A2 = clk;
            Remember(note, all);
            porOld = note; porPin = 0;
        }

        int[] Numbers(string what, int count, int low, int high, bool sign = false)
        {
            int[] v = new int[count];
            for (int k = 0; k < count; k++)
            {
                if (k > 0 && !Comma()) throw Bad(i, $"{what} takes {count} numbers.");
                v[k] = Need(what, low, high, sign);
            }
            return v;
        }

        bool Letter(char c)
        {
            int at = i;
            while (at < s.Count && (s[at].C == ' ' || s[at].C == '\t')) at++;
            if (at >= s.Count || s[at].C != c) return false;
            i = at + 1;
            return true;
        }

        // The clocks an automatic pan (p4 to p6) waits between its steps: written, or the l length.
        int PanWait(int at)
        {
            int w = Comma() ? Need("p (the clocks between the steps)", 1, 255) : length;
            if (w < 1 || w > 255) throw Bad(at, $"p4 to p6 step every 1 to 255 clocks: the l length is {w}, so write the clocks after a comma.");
            if (inBlock) throw Bad(at, "#opl4wav: p4 to p6 (automatic pan) are written in the row.");
            return w;
        }

        // & and ^: the note (or rest) played last goes on into the next. Commands may stand between, and a
        // repeat: [c d]3&e ties the d of the last time round, so that pass is written out after the
        // other two. False: no note before.
        bool GoesOn()
        {
            int k = LastSound(t.Events.Count - 1, 0);
            if (k < 0) return false;
            t.Events[k].Tie = true;
            return true;
        }

        int LastSound(int k, int from)
        {
            for (; k >= from; k--)
                switch (t.Events[k].Kind)
                {
                    case K.Note: case K.Rest: return k;
                    case K.LoopStart: case K.LoopBreak: return -1;
                    case K.LoopEnd:
                    {
                        Ev e = t.Events[k]; int start = e.Jump, stop = k;
                        for (int b = start + 1; b < k; b++) if (t.Events[b].Kind == K.LoopBreak && t.Events[b].Jump == k) { stop = b; break; }
                        if (e.A == 1) return LastSound(stop - 1, start + 1);
                        List<Ev> last = new();
                        for (int b = start + 1; b < stop; b++)
                        {
                            Ev c = t.Events[b].Copy();
                            if (c.Kind is K.LoopEnd or K.LoopBreak) c.Jump += k - start;
                            last.Add(c);
                        }
                        // (the passes that stay are whole ones: none leaves at the /)
                        for (int b = stop; b < k; b++) if (t.Events[b].Kind == K.LoopBreak && t.Events[b].Jump == k) t.Events[b].Kind = K.None;
                        e.A--;
                        t.Events.InsertRange(k + 1, last);
                        if (t.LoopAt > k) t.LoopAt += last.Count;
                        return LastSound(k + last.Count, k + 1);
                    }
                }
            return -1;
        }

        // D n+ (MUCOM88): n is added to the detune the row has.
        bool Plus()
        {
            if (i >= s.Count || s[i].C != '+') return false;
            if (inBlock) throw Bad(i, "#opl4wav: D n+ (added to the detune of now) is written in the row.");
            i++; return true;
        }

        // One command at s[i]. False: the row stops here (!).
        bool Command()
        {
            int at = i; char c = s[i].C;
            if ((c >= 'a' && c <= 'g') || c == 'x')
            {
                int note = Pitch(at);
                // PO (mucomDotNET): the note is slid to from the one before.
                if (!t.Rhythm && ((porSw != 0) != (porPin != 0)) && porOld != note) { Glide(note, at); return true; }
                porOld = note; porPin = 0;
                Ev e = Add(K.Note, at, note); e.A2 = NoteLength(at);
                Remember(note, e.A2);
                return true;
            }
            switch (c)
            {
                case 'r': { i++; Ev e = Add(K.Rest, at); e.A2 = Length(at); return true; }
                case '&':
                    i++;
                    if (!GoesOn()) throw Bad(at, "& follows a note.");
                    return true;
                case '^':
                {
                    // More length for the note before it; after a rest, the last note's pitch tied on (as MUCOM88).
                    i++;
                    int n = Length(at);
                    if (t.Events.Count == 0) throw Bad(at, "^ follows a note.");
                    n += swing; swing = -swing;
                    if (n < 1) throw Bad(at, "With s the length is shorter than one clock.");
                    if (t.Events[^1].Kind == K.Note) { t.Events[^1].A2 += n; lastLength = t.Events[^1].A2; }
                    else if (lastNote < 0 && t.Events[^1].Kind == K.Rest) t.Events[^1].A2 += n;     // (no note yet: a longer rest)
                    else { if (lastNote < 0 || !GoesOn()) throw Bad(at, "^ follows a note."); Ev e = Add(K.Note, at, lastNote); e.A2 = n; lastLength = n; }
                    return true;
                }
                case 'l':
                    i++;
                    if (!(i < s.Count && (s[i].C == '%' || Digit(i)))) throw Bad(at, "l needs a length.");
                    length = Length(at);
                    return true;
                case 'o': i++; octave = Number(out _, peek: true) ? lastOctave = Need("o", 1, 8) : lastOctave; return true;      // (without a number: the last o's, as MUCOM88)
                case '>': case '<': i++; Octave(at, c); return true;
                case 'C': i++; clock = Need("C", 1, 65535); return true;
                case 'K' when i + 1 < s.Count && s[i + 1].C == 'D':
                    // The YM2608's operators keyed on one after another: an OPL channel has one key.
                    i += 2; Numbers("KD", 4, 0, 255);
                    if (!t.Fm) throw Bad(at, "KD is a command of the FM rows.");
                    Once(at, "KD", "KD (the operators keyed on one after another) is not played: an OPL channel has one key for all its operators.");
                    return true;
                case 'K': i++; shift = Need("K", -128, 127, true); return true;
                case 'k': i++; shift2 = Need("k", -128, 127, true); return true;
                case 't':
                {
                    // t n,clocks: the tempo goes there over so many clocks.
                    i++;
                    Ev e = Add(K.Tempo, at, Need("t", 0, 255));
                    if (Comma()) e.A2 = Need("t's clocks", 1, 65535);
                    return true;
                }
                case 'T':
                {
                    // MUCOM88's own arithmetic (muc88.cs SETTMP), bytes and all.
                    i++;
                    int n = Need("T", 1, 255);
                    int per = clock / 4 * n;
                    if (per == 0) throw Bad(at, "T cannot be worked out with this C.");
                    Ev e = Add(K.Tempo, at, (byte)((25600 - 346 * (byte)(60000 / per + 1)) / 100));
                    // (The arithmetic is of bytes: a tempo below what timer B counts wraps round.)
                    if (60000 / per + 1 > 74)
                        song.Warn(s[at].Row, s[at].Col, $"{t.Name}: T{n} with C{clock} is slower than the timer goes (T{(811 + clock / 4 - 1) / (clock / 4)} is the slowest): the number wraps round, as MUCOM88's does, and the row plays at t{e.A}. A larger C, or t, gives slow tempos.");
                    if (Comma()) e.A2 = Need("T's clocks", 1, 65535);
                    return true;
                }
                case 'q': i++; Add(K.Q, at, Need("q", 0, 255)); return true;
                case 'v' when t.Rhythm:
                {
                    i++;
                    if (i < s.Count && s[i].C == 'm') { i++; relMode = Need("vm", 0, 1) != 0; return true; }
                    // Seven numbers: the total and the six drums. One (mucomDotNET): the drums @ chose.
                    int[] all = new int[7];
                    all[0] = Need("v", 0, 63);
                    if (!Comma())
                    {
                        if (all[0] > 31) throw Bad(at, $"v with one number is the level of the drums @ chose, 0 to 31, not {all[0]} (v total,BD,SD,TOP,HH,TOM,RIM sets them all).");
                        Add(K.V, at, offset < 0 ? 31 : Math.Min(31, all[0] + offset));
                        return true;
                    }
                    for (int k = 1; k < 7; k++)
                    {
                        if (k > 1 && !Comma()) throw Bad(at, "v takes one number (the drums @ chose) or seven: total,BD,SD,TOP,HH,TOM,RIM.");
                        all[k] = Need("v (a drum's level)", 0, 31);
                    }
                    // V on the G part, as mucomDotNET compiles it: it is added to the total, which stops
                    // at 63; a negative V makes the total 63 (its offset is kept as a byte).
                    all[0] = offset < 0 ? 63 : Math.Min(63, all[0] + offset);
                    Add(K.V, at).He = all;
                    return true;
                }
                // The K part's v: 0 to 255, written to the YM2608 with 4 (and V) added.
                case 'v' when t.Adpcm:
                {
                    i++;
                    // vm n (mucomDotNET's K part): 0 v is the volume; other v is added to the volume the bank gives the sample.
                    if (i < s.Count && s[i].C == 'm') { i++; relMode = Need("vm", 0, 255) != 0; Add(K.VMode, at, relMode ? 1 : 0); return true; }
                    int n = (Need("v", 0, 255) + offset + 4) & 255;
                    if (!relMode && (n >= 250 || n < 4)) song.Warn(s[at].Row, s[at].Col, $"{t.Name}: this v is silent or nearly so, as on the K part (4 and V are added to it, and of what comes of that 250 to 255 is 0 and 256 on starts again from 0): v245 is the loudest.");
                    Add(K.V, at, n);
                    return true;
                }
                case 'v' when t.Fm:
                {
                    i++;
                    if (i < s.Count && s[i].C == 'm')
                    {
                        // vm (mucomDotNET): 0 v0-v15, 1 a table of one's own, 2 v0-v127, 3 a level an operator.
                        i++; volMode = Need("vm", 0, 3);
                        Ev m = Add(K.VMode, at, volMode);
                        if (volMode == 1)
                        {
                            m.He = new int[20];
                            for (int k = 0; k < 20; k++)
                            {
                                if (!Comma()) throw Bad(i, "vm1 is followed by 20 total levels, from v15's down: vm1,0,1,2,...");
                                m.He[k] = Need("vm1 (a total level)", 0, 127);
                            }
                        }
                        return true;
                    }
                    int high = volMode >= 2 ? 127 : 15;
                    int n = Need("v", 0, high);
                    if (!Comma())
                    {
                        Add(K.V, at, volMode == 2 ? n : Math.Max(0, Math.Min(high, n + offset)));
                        // (vm3: one number is the last operator's level, and the others are silent.)
                        if (volMode == 3) Add(K.VOps, at).He = new[] { 127 - n, 255, 255, 255 };
                        return true;
                    }
                    // v a,b,c,d (after vm3): the levels of the operators, from the last to the first.
                    int[] ops = { 127 - n, 255, 255, 255 };
                    for (int k = 1; ; k++)
                    {
                        if (k == 4) throw Bad(at, "v takes 4 levels at most: those of the operators, from the last to the first.");
                        ops[k] = 127 - Need("v (an operator's level)", 0, 127);
                        if (!Comma()) break;
                    }
                    Add(K.V, at, Math.Max(0, Math.Min(high, volMode == 2 ? n : n + offset)));
                    Add(K.VOps, at).He = ops;
                    if (volMode != 3) Once(at, "vops", "v with several levels sets the operators' levels for vm3; they are not heard before vm3 is written.");
                    return true;
                }
                case 'u' when t.Plain: i++; Level(at, "u"); return true;       // (?TL by its short name)
                case 'v': i++; Add(K.V, at, Math.Max(0, Math.Min(15, Need("v", 0, 15) + offset))); return true;
                case 'V' when t.Rhythm || t.Adpcm: i++; offset = Need("V", -128, 127, true); return true;
                case 'V': i++; offset = Need("V", -15, 15, true); return true;
                case ')' or '(' when t.Rhythm || t.Adpcm:
                {
                    i++;
                    int n = Digit(i) ? Need(c.ToString(), 0, t.Rhythm ? 63 : 255) : 1;
                    // RHTM: the total; after vm1 (mucomDotNET) the drums @ chose.
                    Add(K.VRel, at, c == ')' ? n : -n).Tie = t.Rhythm && relMode;
                    return true;
                }
                case 'p' when t.Rhythm:
                {
                    i++;
                    if (i < s.Count && s[i].C == 'm') { i++; panMode = Need("pm", 0, 1) != 0; return true; }
                    int n = Need("p", 0, 255);
                    if (panMode)
                    {
                        // pm1 (mucomDotNET): p1 to p3 for the drums @ chose.
                        if (n < 1 || n > 6) throw Bad(at, $"p (after pm1) is 1 to 6, not {n}.");
                        int wait = n > 3 ? PanWait(at) : 0;
                        for (int k = 0; k < 6; k++) if ((mask >> k & 1) != 0) Add(n > 3 ? K.AutoPan : K.Pan, at, n << 4 | k).A2 = wait;
                        return true;
                    }
                    // MUCOM88's: p$PD, P 1 right, 2 left, 3 both; D 0 BD, 1 SD, 2 TOP, 3 HH, 4 TOM, 5 RIM.
                    if ((n >> 4) < 1 || (n >> 4) > 6 || (n & 15) > 5)
                        throw Bad(at, $"p on RHTM is p$PD: P 1 (right), 2 (left), 3 (both) or 4 to 6 (automatic), D the drum, 0 (BD) to 5 (RIM); not ${n:X} (after pm1, p1 to p6 pans the drums @ chose).");
                    if ((n >> 4) > 3) Add(K.AutoPan, at, n).A2 = PanWait(at); else Add(K.Pan, at, n);
                    return true;
                }
                case 'p' when t.Adpcm:
                {
                    i++;
                    int n = Need("p", 0, 6);
                    if (n > 3) Add(K.AutoPan, at, n).A2 = PanWait(at); else Add(K.Pan, at, n);
                    return true;
                }
                case '@' when t.Rhythm:
                    i++;
                    mask = Need("@", 0, 63);
                    Add(K.Inst, at, mask);
                    return true;
                case '@' when t.Adpcm:
                {
                    // (A MUCOM88 bank has 32 entries; a bank of mucomDotNET (mda) can hold more, and the K part takes them.)
                    i++;
                    int n = Need("@", 1, 256);
                    int w = song.BankWave(n, s[at].Row, s[at].Col);
                    if (w == -1) throw Bad(at, $"@{n}: the #pcm bank has no sample {n}.");
                    Add(K.Inst, at, w).A2 = song.BankVolume(n);
                    return true;
                }
                // The K part's D: added to its delta-N (19,074 to 35,829 from c to b in octave 1). The
                // driver keeps it in 16 bits with a sign, and the compiler takes numbers up to 65,535:
                // D40000 is D-25536, and the sum is the delta-N's 16 bits either way.
                case 'D' when t.Adpcm: i++; Add(K.D, at, (short)Need("D", -32768, 65535, true)).Tie = Plus(); return true;
                case 'D' when t.Rhythm:
                    i++; Need("D", -32768, 32767, true); Plus();
                    Once(at, "idleD", "D (detune) is read and not played: a drum has no pitch (the G part's drums do not play it either).");
                    return true;
                case '?' when t.Rhythm || t.Adpcm:
                    throw Bad(at, $"? commands are those of the WAV rows: {t.Name} takes the commands of the {(t.Rhythm ? "G" : "K")} part.");
                case ')': case '(':
                {
                    i++;
                    int n = Digit(i) ? Need(c.ToString(), 0, t.Fm && volMode >= 2 ? 127 : 15) : 1;
                    Add(K.VRel, at, c == ')' ? n : -n);
                    return true;
                }
                case 'p':
                {
                    i++;
                    int n = Need("p", 0, 6);
                    if (n > 3) Add(K.AutoPan, at, n).A2 = PanWait(at); else Add(K.Pan, at, t.Fm ? n : PanOf[n]);
                    return true;
                }
                case 'D':
                    i++;
                    // An OP3 row's D is the YM2608 FM rows': added to their F-number (618 to 1,167 from c to b).
                    Add(K.D, at, t.Fm ? Need("D", -600, 600, true) : Need("D (cents)", -1200, 1200, true)).Tie = Plus();
                    return true;
                case '@' when t.Fm:
                {
                    i++;
                    int n = Need("@", 0, song.TopNumber("@"));
                    Patch p = song.PatchOf(n, s[at].Row, s[at].Col) ?? throw Bad(at, $"@{n}: there is no OPL voice {n} (@{n}:{{...}} {song.VoicePlace}).");
                    if (p.Opna) throw Bad(at, $"@{n} is a YM2608 voice (38 values), and the row plays OPL voices: a row plays voices of one kind.");
                    if (p.Ops == 4 && t.Channel >= 6) throw Bad(at, $"@{n} is a voice of 4 operators: {t.Name} is a channel of 2 (OP3A to OP3F take it).");
                    opsNow = p.Ops;
                    if (!Comma()) { Add(K.Inst, at, n); return true; }
                    // @a,b[,clocks[,again]] (mucomDotNET): voice a moves to voice b, a step every so many clocks.
                    int to = Need("@ (the voice it moves to)", 0, song.TopNumber("@"));
                    Patch q = song.PatchOf(to, s[at].Row, s[at].Col) ?? throw Bad(at, $"@{n},{to}: there is no OPL voice {to}.");
                    if (q.Opna) throw Bad(at, $"@{n},{to}: voice {to} is a YM2608 voice (38 values); a voice moves to one of its own kind.");
                    if (q.Ops != p.Ops) throw Bad(at, $"@{n},{to}: voice {n} has {p.Ops} operators and voice {to} has {q.Ops}; a voice moves to one with as many.");
                    int wait = Comma() ? Need("@ (the clocks a step)", 1, 255) : 1;
                    int again = Comma() ? Need("@ (from the start at each note: 0 or 1)", 0, 1) : 1;
                    Add(K.Morph, at, n).He = new[] { to, wait, again };
                    return true;
                }
                case '@':
                {
                    i++;
                    int n = Need("@", 1, Opl4Pack.Slots);
                    if (!song.HasInstrument(n, s[at].Row, s[at].Col)) throw Bad(at, song.NoInstrument(n));
                    Add(K.Inst, at, n);
                    return true;
                }
                case '[' when i + 1 < s.Count && s[i + 1].C == '|':
                    throw Bad(at, "[| |] (a text for each row of the line) is written in the rows' lines, not in a macro.");
                case '[': i++; loops.Push(t.Events.Count); Add(K.LoopStart, at); return true;
                case '/':
                    i++;
                    if (loops.Count == 0) throw Bad(at, "/ is written inside [ ].");
                    if (!breaks.TryGetValue(loops.Peek(), out List<int> list)) breaks[loops.Peek()] = list = new List<int>();
                    list.Add(t.Events.Count); Add(K.LoopBreak, at);
                    return true;
                case ']':
                {
                    i++;
                    if (loops.Count == 0) throw Bad(at, "] has no [.");
                    int n = Digit(i) ? Need("]", 1, 255) : 2;
                    int start = loops.Pop(), end = t.Events.Count;
                    Ev e = Add(K.LoopEnd, at, n); e.Jump = start;
                    if (breaks.TryGetValue(start, out List<int> inside)) foreach (int b in inside) t.Events[b].Jump = end;
                    return true;
                }
                case 'L':
                    i++;
                    if (loops.Count > 0) throw Bad(at, "L is written outside [ ].");
                    if (t.LoopAt >= 0) throw Bad(at, "A row has one L.");
                    t.LoopAt = t.Events.Count;
                    return true;
                case '!':
                    if (loops.Count > 0) throw Bad(at, "! is written outside [ ].");
                    i = s.Count; t.LoopAt = -1;
                    return false;
                // The row ends here, as with !, and its L stays.
                case ':':
                    if (loops.Count > 0) throw Bad(at, ": is written outside [ ].");
                    i = s.Count;
                    return false;
                case '?': Question(block: false); return true;
            }
            if (More(at, c)) return true;
            if (t.Rhythm || t.Adpcm)
            {
                if (c is 'H' or 'S' or 'R' or 'P' or 'w' or 'M' or 'E' or '{') throw Bad(at, $"{c} is not a command of the {t.Name} row.");
                throw Bad(at, $"'{c}' is not a command.");
            }
            if (!t.Fm && c is 'H' or 'S' or 'R')
                throw Bad(at, $"{c} is a command of the FM rows: a WAV row has ?LS ?LV ?LA (the chip's LFO) and ?RV (its reverb).");
            if (c is 'H' or 'S' or 'R' or 'P' or 'w' or 'E') throw Bad(at, $"{c} is not a command of the {(t.Fm ? "OP3" : "WAV")} rows.");
            throw Bad(at, $"'{c}' is not a command.");
        }

        static readonly string[] YNames = { "DM", "TL", "KA", "DR", "SR", "SL", "SE" };
        static readonly int[] YRegs = { 0x20, 0x40, 0x60, -1, -1, 0x80, 0xE0 };

        // MUCOM88's and mucomDotNET's other commands (stage 8). False: not one of them on this row.
        // > and <: an octave up and down, or (#invert on; #pcminvert on, on ADPB) down and up.
        void Octave(int at, char c)
        {
            bool up = (c == '>') != (song.Invert || (song.PcmInvert && t.Adpcm));
            if (up && ++octave > 8) throw Bad(at, $"{c} goes above octave 8.");
            if (!up && --octave < 1) throw Bad(at, $"{c} goes below octave 1.");
        }

        bool More(int at, char c)
        {
            int bank = t.Channel < 6 ? t.Channel / 3 : (t.Channel - 6) / 3;
            switch (c)
            {
                case '%': i++; length = Need("%", 1, 65535); return true;
                case 's': i++; swing = Need("s", -128, 127, true); return true;
                case 'J':
                    i++;
                    Once(at, "J", "J (play from here) is not used: the song is made from its start.");
                    return true;
                case '\\':
                {
                    i++;
                    if (i < s.Count && s[i].C == '=')
                    {
                        i++;
                        backAt = Math.Max(1, Need("\\=", 0, 9)) - 1;
                        if (Comma()) backDown = Need("\\= (the steps it is quieter by)", 0, t.Rhythm ? 63 : t.Adpcm ? 255 : 127);
                        return true;
                    }
                    if (history.Count <= backAt)
                        throw Bad(at, backAt == 0 ? "\\ follows a note (it plays the note before again)." : $"\\ plays the note {backAt + 1} before it: the row has not played that many.");
                    Louder(at, -backDown);
                    Add(K.Note, at, history[backAt]).A2 = lastLength;
                    Louder(at, backDown);
                    return true;
                }
                case '\'':
                {
                    // A memo (for an editor): to the next ' of the line.
                    int row = s[i].Row;
                    i++;
                    while (i < s.Count && s[i].Row == row && s[i].C != '\'') i++;
                    if (i < s.Count && s[i].C == '\'') i++;
                    return true;
                }
                case 'P' when i + 1 < s.Count && s[i + 1].C == 'C': i += 2; Need("PC", 0, 255); return true;
                case 'P' when i + 1 < s.Count && s[i + 1].C == 'O':
                {
                    if (t.Rhythm) Once(at, "idlePO", "PO (portamento) is read and not played: a drum has no pitch (the G part's drums do not play it either).");
                    i += 2;
                    char k = i < s.Count ? s[i].C : ' ';
                    if (k == 'S') { i++; porSw = Need("POS", 0, 1); return true; }
                    if (k == 'R') { i++; porDelta = Need("POR", -128, 127, true); porOld = -1; return true; }
                    if (k == 'L') { i++; porTime = Need("POL", 0, 65535); return true; }
                    porSw = Need("PO", 0, 1);
                    if (!Comma()) return true;
                    porDelta = Need("PO (the notes away the first slide starts)", -128, 127, true); porOld = -1;
                    if (!Comma()) return true;
                    porTime = Need("PO (the clocks of a slide)", 0, 65535);
                    return true;
                }
                case '_':
                    if (t.Rhythm) Once(at, "idlePO", "PO (portamento) is read and not played: a drum has no pitch (the G part's drums do not play it either).");
                    i++; porPin = 1;
                    if (i < s.Count && s[i].C == '_') { i++; porPin = 2; }
                    return true;
                case '{':
                {
                    // (RHTM: one strike for the length; the G part's drums do not slide either.)
                    if (t.Rhythm) Once(at, "idle{", "{ } is played as one strike of its length: a drum has no pitch to slide.");
                    i++;
                    while (i < s.Count && (s[i].C == ' ' || s[i].C == '\t')) i++;
                    if (!NoteAt(i)) throw Bad(at, "{ is followed by a note: {c4>g} slides from c to the g above over a quarter note.");
                    int from = Pitch(i), clocks = NoteLength(at);
                    for (; i < s.Count && (s[i].C is ' ' or '\t' or '>' or '<'); i++)
                        if (s[i].C is '>' or '<') Octave(i, s[i].C);
                    if (!NoteAt(i)) throw Bad(i, "{ } holds two notes, the length after the first: {c4>g} (in a macro, the first } ends the macro).");
                    int to = Pitch(i);
                    while (i < s.Count && (s[i].C == ' ' || s[i].C == '\t')) i++;
                    if (i >= s.Count || s[i].C != '}') throw Bad(i, "{ } is closed after its second note, which takes no length: {c4>g}.");
                    i++;
                    if (!t.Rhythm) Slide(at, from, to, clocks);
                    Ev slid = Add(K.Note, at, from);
                    slid.A2 = clocks;
                    // The page marks the whole of { } while it plays.
                    if (s[i - 1].Row == s[at].Row && s[i - 1].Col > s[at].Col) slid.Len = s[i - 1].Col - s[at].Col + 1;
                    Remember(from, clocks);
                    return true;
                }
                case 'M':
                {
                    if (t.Rhythm) Once(at, "idleM", "M (the LFO) is read and not played: a drum has no pitch (the G part's drums do not play it either).");
                    i++;
                    if (Letter('F')) { Add(K.Lfo, at, Need("MF", 0, 1) == 0 ? 1 : 2); return true; }
                    if (Letter('W')) { Add(K.Lfo, at, 3).He = new[] { Need("MW", 0, 255) }; return true; }
                    if (Letter('C')) { Add(K.Lfo, at, 4).He = new[] { Need("MC", 0, 255) }; return true; }
                    if (Letter('L')) { Add(K.Lfo, at, 5).He = new[] { Need("ML", -32768, 32767, true) }; return true; }
                    if (Letter('D')) { Add(K.Lfo, at, 6).He = new[] { Need("MD", 0, 255) }; return true; }
                    if (Letter('T'))
                    {
                        if (!t.Fm) throw Bad(at, "MT (the LFO on the operators' levels) is a command of the OP3 rows.");
                        int slots = Need("MT", 0, 15), level = 0;
                        if (slots != 0)
                        {
                            if (!Comma()) throw Bad(i, "MT takes the operators and their level: MT s,b (MT0 ends it).");
                            level = Need("MT (the level)", 0, 127);
                        }
                        Add(K.Lfo, at, 7).He = new[] { slots, level };
                        return true;
                    }
                    int[] m = new int[4];
                    m[0] = Need("M (the clocks before it starts)", 0, 255);
                    if (!Comma()) throw Bad(i, "M takes 4 numbers: M delay,clocks,step,steps.");
                    m[1] = Need("M (the clocks a step)", 0, 255);
                    if (!Comma()) throw Bad(i, "M takes 4 numbers: M delay,clocks,step,steps.");
                    m[2] = Need("M (the step)", -32768, 32767, true);
                    if (!Comma()) throw Bad(i, "M takes 4 numbers: M delay,clocks,step,steps.");
                    m[3] = Need("M (the steps of half a wave)", 0, 255);
                    if (Comma()) Need("M", -32768, 65535, true);       // a fifth is read and not used, as in MUCOM88
                    Add(K.Lfo, at, 0).He = m;
                    return true;
                }
                case 'R':
                    if (!t.Fm) return false;
                    i++;
                    if (i < s.Count && s[i].C == 'm') { i++; Add(K.Reverb, at, 1).A2 = Need("Rm", 0, 1); }
                    else if (i < s.Count && s[i].C == 'F') { i++; Add(K.Reverb, at, 2).A2 = Need("RF", 0, 1); }
                    else Add(K.Reverb, at, 0).A2 = Need("R", 0, 255);
                    return true;
                case 'H':
                {
                    if (!t.Fm) return false;
                    i++;
                    int[] h = new int[3];
                    h[0] = Need("H (the speed)", 0, 7);
                    if (!Comma()) throw Bad(i, "H takes 3 numbers: H speed,vibrato,tremolo.");
                    h[1] = Need("H (the vibrato)", 0, 7);
                    if (!Comma()) throw Bad(i, "H takes 3 numbers: H speed,vibrato,tremolo.");
                    h[2] = Need("H (the tremolo)", 0, 3);
                    Add(K.HLfo, at).He = h;
                    Once(at, "H", "H turns the voice's vibrato (its second number, when not 0) and tremolo (its third) on: the OPL's LFO has one speed, and one depth for the whole chip (bits 6 and 7 of register $BD, with y).");
                    return true;
                }
                case 'S':
                    if (!t.Fm) return false;
                    i++; Numbers("S", 4, -32768, 32767, true);
                    Once(at, "S", "S (a detune for each operator) is not played: the operators of an OPL channel have one pitch.");
                    return true;
                case 'E' when t.Fm && i + 1 < s.Count && s[i + 1].C == 'X':
                    // EXON, EXOF, EXn: the YM2608's third FM channel with a pitch for each operator.
                    i += 2;
                    if (i + 1 < s.Count && s[i].C == 'O' && s[i + 1].C is 'N' or 'F') i += 2;
                    else Need("EX", 0, 65535);
                    Once(at, "EX", "EXON, EXOF and EX (a pitch for each operator) are not played: the operators of an OPL channel have one pitch.");
                    return true;
                case 'E':
                    if (t.Fm || t.Rhythm) return false;
                    i++;
                    if (i < s.Count && s[i].C == 'X') throw Bad(at, "EX (a pitch for each operator) is a command of the FM rows.");
                    Add(K.SoftEnv, at).He = Numbers("E", 6, 0, 255);
                    return true;
                case 'y':
                {
                    i++;
                    if (i + 1 < s.Count && char.IsAsciiLetterUpper(s[i].C))
                    {
                        string name = $"{s[i].C}{s[i + 1].C}";
                        int ix = Array.IndexOf(YNames, name);
                        if (ix < 0) throw Bad(at, "y takes a register and a value, or DM, TL, KA, SL or SE with an operator and a value (yTL,1,20).");
                        if (!t.Fm) throw Bad(at, $"y{name} is a command of the OP3 rows.");
                        i += 2;
                        if (!Comma()) throw Bad(i, $"y{name} takes an operator and a value: y{name},1,20.");
                        int op = Need($"y{name} (the operator)", 1, 4);
                        if (!Comma()) throw Bad(i, $"y{name} takes an operator and a value: y{name},1,20.");
                        int val = Need($"y{name}", 0, 255);
                        if (YRegs[ix] < 0) throw Bad(at, $"y{name}: the OPL has no register of the kind (its decay rate is in yKA's byte, its sustain level and release rate in ySL's).");
                        if (op > 2 && t.Channel >= 6) throw Bad(at, $"y{name}: {t.Name} is a channel of 2 operators.");
                        if (op > 2 && opsNow == 2) song.Warn(s[at].Row, s[at].Col, $"{t.Name}: y{name},{op}: the voice has 2 operators; operators 3 and 4 are those of the channel OP3{(char)('G' + t.Channel)} plays.");
                        int c2 = t.Channel < 6 ? t.Channel % 3 : 6 + (t.Channel - 6) % 3;
                        Add(K.Y, at, bank).He = new[] { YRegs[ix] + SlotOf[c2 + ((op - 1) >> 1) * 3] + ((op - 1) & 1) * 3, val };
                        return true;
                    }
                    int a = Need("y", 0, 255);
                    if (!Comma()) throw Bad(i, "y takes a register and a value: y register,value.");
                    int b = Need("y", 0, 255);
                    if (!Comma())
                    {
                        // On a G part these were the YM2608's rhythm (10h key and dump, 11h total level, 18h-1Dh
                        // the drums' levels and pans) and SSG registers. Here y writes the OPL4's wave part.
                        if (t.Rhythm && (a == 0x10 || a == 0x11 || (a >= 0x18 && a <= 0x1D)))
                            Once(at, "rhythmY", $"y${a:X2},{b} writes register {a:X2}h of the OPL4's wave part (a channel's wave number), not the YM2608's rhythm register a G part's y wrote: RHTM's own commands do what those did (the levels: v total,BD,SD,TOP,HH,TOM,RIM or v; the pans: p; a drum's key off: y$79 to y$7E for BD SD TOP HH TOM RIM, with the pan as the value).");
                        else if (t.Rhythm && a <= 0x0D)
                            Once(at, "ssgY", $"y${a:X2},{b} writes register {a:X2}h of the OPL4's wave part (03h-06h: its memory address and data), not the YM2608's SSG register a G part's y wrote (the MSX's PSG is written with y5,3,register,value).");
                        Add(K.Y, at, t.Fm ? bank : 2).He = new[] { a, b }; return true;
                    }
                    int reg = Need("y", 0, 255);
                    if (!Comma()) throw Bad(i, "y takes 2 numbers (a register of the row's own part and a value) or 4 (y5,part,register,value).");
                    int value = Need("y", 0, 255);
                    if (a != 5) throw Bad(at, $"y with 4 numbers names a chip first: the OPL4 is 5 (y5,part,register,value), not {a}.");
                    if (b > 3) throw Bad(at, $"y5,part,register,value: the part is 0 or 1 (the two halves of the FM part), 2 (the wave part) or 3 (the MSX's PSG), not {b}.");
                    if (b == 3 && reg > 13) throw Bad(at, $"y5,3,register,value: the MSX's PSG has registers 0 to 13, not {reg}.");
                    Add(K.Y, at, b).He = new[] { reg, value };
                    return true;
                }
            }
            return false;
        }

        // ",n" after a command's first number: the clocks of a slide, and the like.
        bool Comma()
        {
            int at = i;
            while (at < s.Count && (s[at].C == ' ' || s[at].C == '\t')) at++;
            if (at >= s.Count || s[at].C != ',') return false;
            i = at + 1;
            return true;
        }

        // ?KEn[,speed[,depth[,start]]]: what is left out is the table's base (start: 0). null: the table as it is.
        int[] Scale(int from, int n)
        {
            Table b = song.Bend(n);
            int[] how = { b.Speed, b.Depth, 0 };
            for (int k = 0; k < 3 && Comma(); k++)
            {
                Blanks();
                if (k < 2 && i < s.Count && s[i].C == ',') continue;
                how[k] = k == 0 ? Need("?KE's speed", 1, 9999) : k == 1 ? Need("?KE's depth", -9999, 9999, true) : Need("?KE's start", 0, 9999);
            }
            if (how[0] == b.Speed && how[1] == b.Depth && how[2] == 0) return null;
            int most = b.Main.Concat(b.Release).Max(x => Math.Abs(x.To));
            if ((long)most * Math.Abs(how[1]) > 4800L * b.Depth)
                Once(from, "deep" + n + "." + how[1], $"?KE{n}: with the depth {how[1]} the table goes past 4800 cents; it is held at 4800.");
            return how;
        }

        // One ? command at the beginning of the text -> the characters it takes. Its event is the track's last.
        public int Asked() { Question(false); return i; }

        // ?TLn, or u n: the level itself; with clocks, a slide to it.
        void Level(int at, string name)
        {
            int n = Need(name, 0, 127);
            if (Comma()) Add(K.TlSlide, at, n).A2 = Need(name + "'s clocks", 1, 65535); else Add(K.Tl, at, n);
        }

        void Question(bool block)
        {
            int at = i;
            if (i + 2 >= s.Count) throw Bad(at, "? is followed by a command's two letters.");
            string name = s[i + 1].C.ToString() + s[i + 2].C;
            i += 3;
            if (t.Fm && name is not ("VE" or "KE" or "VS" or "QF" or "QR" or "QD" or "DT"))
            {
                if (name != "OW")
                    throw Bad(at, name is "TL" or "VS" or "PA" or "HE" or "VE" or "KE" or "PE" or "KT" or "QF" or "QR" or "LD" or "ES" or "PY" or "EC" or "LS" or "LV" or "LA" or "RV" or "WT" or "GM" or "VL" or "PL"
                        ? $"?{name} is a command of the WAV rows." : $"?{name} is not a command of the OP3 rows (they have ?OW, ?DT, ?VE, ?KE, ?VS, ?QF and ?QD).");
                // ?OWw1,w2[,w3,w4]: the operators' waveforms, until the next @.
                List<int> w = new() { Need("?OW", 0, 7) };
                while (Comma()) w.Add(Need("?OW", 0, 7));
                if (w.Count != 2 && w.Count != 4) throw Bad(at, $"?OW takes 2 or 4 waveforms (one for each operator of the voice), not {w.Count}.");
                Add(K.Ow, at).He = w.ToArray();
                return;
            }
            if (block && name is not ("PA" or "HE" or "VE" or "KE" or "PE" or "KT" or "QF" or "LS" or "LV" or "LA" or "RV" or "DT"))
                throw Bad(at, name == "TL" ? "#opl4wav: ?TL cannot be written in the {commands} (the volume argument is the instrument's level)."
                    : $"#opl4wav: ?{name} cannot be written in the {{commands}} (they take p, q, D, ?DT, ?PA, ?HE, ?LS, ?LV, ?LA, ?RV, ?VE, ?KE, ?PE, ?KT and ?QF).");
            if (t.EchoOf != 0) throw Bad(at, "An echo row (?EC) holds nothing else.");
            switch (name)
            {
                case "TL": Level(at, "?TL"); return;
                case "VL": case "PL":
                {
                    // ?VLn: a level (and q) of the list for each note from here on; ?VL-: no more; ?VL+n: as after n notes (the page's playing of one row).
                    K kind = name == "VL" ? K.Vl : K.Pl; t.HasList = true;
                    if (i < s.Count && s[i].C == '-') { i++; Add(kind, at, Unset); return; }
                    if (i < s.Count && s[i].C == '+') { i++; Add(kind, at, Need("?" + name + "+", 1, 1_000_000)).Tie = true; return; }
                    int n = Need("?" + name, 0, 1023);
                    if (i < s.Count && s[i].C == '=') throw Bad(at, $"?{name}{n}={{...}} is written on a row of its own, from the row's first column.");
                    if (song.ListOf(name, n) == null) throw Bad(at, $"?{name}{n}: there is no ?{name}{n}={{...}} in the song.");
                    Add(kind, at, n);
                    return;
                }
                case "VS":
                {
                    // v by its other name; with clocks, a slide to it.
                    // (An OP3 row: 0-127 for vm2; what the row's vm takes is looked at when it plays.)
                    int n = t.Fm ? Need("?VS", 0, 127) : Math.Max(0, Math.Min(15, Need("?VS", 0, 15) + offset));
                    if (Comma()) Add(K.VSlide, at, n).A2 = Need("?VS's clocks", 1, 65535); else Add(K.V, at, n).A2 = -1;     // (-1: written as ?VS)
                    return;
                }
                case "DT":
                    // Cents. A WAV row's D is in cents, so ?DT is D there; an OP3 row has it beside its D.
                    Add(t.Fm ? K.Dt : K.D, at, Need("?DT (cents)", -1200, 1200, true)).Tie = Plus();
                    return;
                case "PA":
                {
                    int n = Need("?PA", -7, 7, true);
                    if (!block && Comma()) Add(K.PanSlide, at, n).A2 = Need("?PA's clocks", 1, 65535); else Add(K.Pan, at, n);
                    return;
                }
                case "HE":
                {
                    Ev e = Add(K.He, at);
                    if (i < s.Count && s[i].C == '-') { i++; return; }
                    e.He = new int[6];
                    string[] names = { "AR", "D1R", "DL", "D2R", "RC", "RR" };
                    for (int k = 0; k < 6; k++)
                    {
                        if (k > 0) { Blanks(); if (i >= s.Count || s[i].C != ',') throw Bad(i, "?HE takes six values: ar,d1r,dl,d2r,rc,rr."); i++; }
                        e.He[k] = Need("?HE's " + names[k], 0, 15);
                    }
                    return;
                }
                case "VE": case "KE": case "PE": case "KT":
                {
                    K kind = name switch { "VE" => K.Ve, "KE" => K.Ke, "PE" => K.Pe, _ => K.Kt };
                    if (i < s.Count && s[i].C == '-') { i++; Add(kind, at, Unset); return; }
                    int n = Need("?" + name, 0, song.TopNumber(name));
                    if (i < s.Count && s[i].C == '=') throw Bad(at, $"?{name}{n}={{...}} is written on a row of its own, from the row's first column.");
                    if (!song.FindTable(name, n, s[at].Row, s[at].Col)) throw Bad(at, song.NoTable(name, n));
                    Ev e = Add(kind, at, n);
                    if (name == "KT" && Comma()) e.A2 = Need("?KT's first note", 0, 103);
                    if (name == "KE") e.He = Scale(at, n);
                    return;
                }
                // The chip's LFO (speed, vibrato depth, tremolo depth) and pseudo reverb: to the next @.
                case "LS": Add(K.Ls, at, Need("?LS", 0, 7)); return;
                case "LV": Add(K.Lv, at, Need("?LV", 0, 7)); return;
                case "LA": Add(K.La, at, Need("?LA", 0, 7)); return;
                case "RV": Add(K.Rv, at, Need("?RV", 0, 1)); return;
                // A wave of the ROM by its number, and a General MIDI instrument of the YRW801.
                case "WT": Add(K.Inst, at, song.RomWave(Need("?WT", 0, 383))); return;
                case "GM":
                {
                    int n = Need("?GM", 0, 128), layer = Comma() ? Need("?GM's layer", 1, 2) : 1;
                    int key = song.RomTone(n, layer);
                    if (key < 0) throw Bad(at, $"?GM{n},{layer}: the instrument has one layer only.");
                    Add(K.Inst, at, key);
                    return;
                }
                case "QF": Add(K.Qf, at, Need("?QF", 1, 255)); return;
                case "QR": Add(K.Qf, at, Unset); return;
                case "QD":
                    if (t.Rhythm || t.Adpcm) throw Bad(at, "?QD is a command of the WAV and OP3 rows.");
                    Add(K.Qd, at, Need("?QD", 0, 255));
                    return;
                case "LD": Add(K.Ld, at, Need("?LD", 0, 1)); return;
                case "ES": Add(K.Es, at, Need("?ES", 0, 1)); return;
                case "PY":
                {
                    int n = Need("?PY", 1, 8);
                    if (t.Poly > 1 || polySet) throw Bad(at, "A row has one ?PY.");
                    if (t.Events.Any(e => e.Kind is K.Note or K.Rest)) throw Bad(at, "?PY is written before the row's first note.");
                    t.Poly = n; polySet = true;
                    return;
                }
                case "EC":
                {
                    if (commands > 1) throw Bad(at, "An echo row (?EC) holds nothing else.");
                    if (i >= s.Count || s[i].C < 'A' || s[i].C > 'X') throw Bad(i, "?EC takes: the row's letter (A to X), clocks of delay, level steps down, as ?ECA,16,21.");
                    char row = s[i++].C;
                    if ("WAV" + row == t.Name) throw Bad(at, "A row cannot be its own echo.");
                    if (!Comma()) throw Bad(i, "?EC takes: the row's letter, clocks of delay, level steps down, as ?ECA,16,21.");
                    t.Delay = Need("?EC's delay", 1, 255);
                    if (!Comma()) throw Bad(i, "?EC takes: the row's letter, clocks of delay, level steps down, as ?ECA,16,21.");
                    t.Atten = Need("?EC's level", 0, 127);
                    // Its pan: moved by so many steps of ?PA, after being turned over left to right (1).
                    if (Comma()) { t.PanMove = Need("?EC's pan", -14, 14, true); if (Comma()) t.PanFlip = Need("?EC's turn", 0, 1) == 1; }
                    t.EchoOf = row;
                    return;
                }
            }
            if (name == "OW") throw Bad(at, "?OW is a command of the OP3 rows.");
            throw Bad(at, $"?{name} is not a command of the WAV rows.");
        }
    }
}
