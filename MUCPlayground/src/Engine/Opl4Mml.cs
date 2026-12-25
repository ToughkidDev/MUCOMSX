using System.Text;
using System.Text.RegularExpressions;

namespace MucPlayground;

// OPL4 MML (docs/OPL4_MML.TXT), stages 1 to 7: songs written on the OP3, WAV, RHTM and ADPB rows,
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
//               or a Furnace MultiPCM instrument (.fui) with its samples, ranges, envelope and LFO
//   RHTM        the G part's commands on the YRW801's drum tones: wave channels 17 to 22, one
//               drum each (a song with RHTM has WAVA to WAVQ; channel 23 is kept for ADPB)
//   ADPB        the K part's commands on wave channel 23: the samples of the #pcm bank as RAM
//               waves (a song with ADPB has WAVA to WAVW)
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
// OP3A-OP3F leaves the second half of the pair silent.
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
//   ?ECrow,clocks,level                the row is the echo of another; ?ES0 ?ES1 on that row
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
// What the rest of the document describes (M, { }, H, R, S, E, y, J, pages) is refused with a
// message that names it.
//
// A value a register already holds is not written again, and a wave number is written only when
// the channel plays another wave than before (8.5 of the document).
public static class Opl4Mml
{
    public const string Code = "OPL4";
    public const int DefaultTimerB = 225;       // a song without t or T, as MucoMSX's
    const int MaxTicks = 1_000_000, MaxMacroDepth = 8;
    const int Unset = int.MinValue;
    const double Z80Clock = 3579545;            // the MSX's, for the estimate of a tick's writes

    static readonly Regex AnyRow = new(@"^[ \t]*(WAV[A-X]+|OP3[A-L]+|RHTM|ADPB)[0-9]*[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex WavRow = new(@"^([ \t]*WAV)([A-X]+)([0-9]*)[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex Op3Row = new(@"^([ \t]*OP3)([A-L]+)([0-9]*)[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex OneRow = new(@"^([ \t]*(?:RHTM|ADPB))()([0-9]*)[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex PcmTag = new(@"^#pcm(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex VoiceHead = new(@"^[ \t]*@[ \t]*([0-9]+)[ \t]*:[ \t]*\{", RegexOptions.CultureInvariant);
    static readonly Regex OwnTag = new(@"^#(opl4wav|opl3voice)(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    static readonly Regex TableTag = new(@"^\?([A-Z][A-Z])[ \t]*([0-9]*)[ \t]*=[ \t]*\{", RegexOptions.CultureInvariant);
    static readonly Regex MacroTag = new(@"^#[ \t]*\*[ \t]*([0-9]+)[ \t]*\{", RegexOptions.CultureInvariant);

    // A song for this compiler: it has a row or a tag of the document.
    public static bool IsSong(string text)
    {
        foreach (string raw in (text ?? "").Split('\n'))
        {
            string line = raw.TrimEnd('\r');
            if (AnyRow.IsMatch(line) || OwnTag.IsMatch(line)) return true;
        }
        return false;
    }

    sealed class Refused : Exception
    {
        public readonly int Row, Col;
        public Refused(int row, int col, string text) : base(text) => (Row, Col) = (row, col);
    }

    struct Ch { public char C; public int Row, Col; }

    // ---- instruments -----------------------------------------------------------------------------
    sealed class Sample                         // one wav file: one RAM wave
    {
        public int Wave;                        // 0-127: wave number 384 + this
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
        public int BlockRow;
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
             TlSlide, VSlide, PanSlide, Ve, Ke, Pe, Kt, Qf, Ld, Es, Ow, Ls, Lv, La, Rv }

    // ?VEn ?KEn ?PEn = { value, value%clocks, L, / }: parts of (the value gone to, the clocks it takes).
    sealed class Table
    {
        public int Number, Row;
        public List<(int To, int Clocks)> Main = new(), Release = new();
        public int LoopAt = -1;                 // the part of Main its end goes back to
        public bool HasRelease;
    }

    sealed class Ev
    {
        public K Kind; public int A, A2; public bool Tie; public int[] He; public int Jump; public int Row, Col;
    }

    sealed class Track
    {
        public int Channel, Row; public string Name = "";
        public bool Fm;                         // an OP3 row: Channel is 0-11 (OP3A-OP3L)
        public bool Rhythm, Adpcm;              // RHTM (wave channels 17-22), ADPB (wave channel 23)
        public bool Plain => !Fm && !Rhythm && !Adpcm;      // a WAV row
        public string Kind => Fm ? "OP3" : Rhythm ? "RHTM" : Adpcm ? "ADPB" : "WAV";
        public List<Ev> Events = new();
        public int LoopAt = -1;                 // the event L stands before
        public int Poly = 1;                    // ?PYn: the channels it takes
        public char EchoOf; public Track Source; public int Delay, Atten;      // ?EC
    }

    static readonly int[] FmVolume = { 0x2A, 0x28, 0x25, 0x22, 0x20, 0x1D, 0x1A, 0x18, 0x15, 0x12, 0x10, 0x0D, 0x0A, 0x08, 0x05, 0x02 };
    // v as the YM2608's FM parts have it (0.75 dB a step of their table), v15 at total level 0.
    static int VolumeTl(int v) => (FmVolume[Math.Max(0, Math.Min(15, v))] - 2) * 2;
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
            song.Read(source);
            if (result.Errors.Count > 0) return;
            song.Run();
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
        int headroom; double need = -99;        // the FM part down by 3 dB steps for RHTM and ADPB
        // The song's rows of other chips (the YM2608's A-K, the MSX rows): what their driver writes in each tick.
        public Opl4Other Other;
        // The OP3 rows that pick YM2608 voices (docs/OPL4_MML.TXT 5.4): they are played as the
        // YM2608's FM parts by its driver, and what it writes is converted as #opl4 converts it.
        public Opl4Other Compat;
        readonly List<(string name, int row)> compatRows = new();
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
        public bool HasTable(string kind, int n) => kind switch { "VE" => volumeTables.ContainsKey(n), "KE" => bendTables.ContainsKey(n), "PE" => panTables.ContainsKey(n), _ => pitchTables.ContainsKey(n) };

        // ?WTn: ROM wave n as an instrument. At o4a the wave plays as it was recorded (44,100 Hz).
        const int RomWaveKey = 1000, RomToneKey = 2000;
        public bool UsesRom;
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
        public bool HasInstrument(int number) => instruments.ContainsKey(number);
        public Patch PatchOf(int number) => patches.TryGetValue(number, out Patch p) ? p : null;

        // ---- the source ----------------------------------------------------------------------------
        public void Read(byte[] source)
        {
            // One character a byte, so columns are the editor's for ASCII text; names are read as Shift-JIS.
            string[] lines = Encoding.Latin1.GetString(source).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            Dictionary<string, List<Ch>> rows = new(); Dictionary<string, int> firstRow = new();
            List<(int row, string text)> tags = new(), voiceFiles = new();
            (int row, string text) pcm = (-1, null);
            Dictionary<int, Patch> own = new();
            // Rows that are this compiler's alone are taken out of what the song's own compiler gets
            // (the rows of other chips, with the tags, macros and YM2608 voices both read).
            bool[] mine = new bool[lines.Length]; int otherRow = -1; Refused stray = null;
            bool[] opnaVoice = new bool[lines.Length];
            List<(int line, int head, string letters)> op3Lines = new();
            List<(int number, int from, int to)> macroRows = new();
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
                        int number = int.Parse(macro.Groups[1].Value);
                        List<Ch> body = new(); int at = macro.Length; bool closed = false;
                        for (; i < lines.Length && !closed; i++, at = 0)
                        {
                            string l = Uncommented(lines[i]);
                            for (; at < l.Length; at++)
                            {
                                if (l[at] == '}') { closed = true; break; }
                                body.Add(new Ch { C = l[at], Row = i + 1, Col = at + 1 });
                            }
                            body.Add(new Ch { C = ' ', Row = i + 1, Col = at + 1 });
                            if (closed) break;
                        }
                        if (!closed) throw new Refused(row, 1, $"Macro *{number} has no closing brace.");
                        macros[number] = body; macroRows.Add((number, row - 1, i));
                        continue;
                    }
                    if (PcmTag.IsMatch(line)) pcm = (row, MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(line.Substring(4))).Split(';')[0].Trim());
                    Match voiceTag = Regex.Match(line, @"^#voice[ \t]+([^;]*)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                    if (voiceTag.Success && voiceTag.Groups[1].Value.Trim().Length > 0)
                        opnaVoiceFile = MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(voiceTag.Groups[1].Value)).Trim();
                    Match tag = OwnTag.Match(line);
                    if (tag.Success)
                    {
                        mine[i] = true;
                        (tag.Groups[1].Value.ToLowerInvariant() == "opl3voice" ? voiceFiles : tags)
                            .Add((row, MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(line.Substring(tag.Length)))));
                    }
                    continue;
                }
                if (line[0] == '?')
                {
                    // ?VEn={ ... } and the like: to the closing brace, on this row or a later one.
                    Match def = TableTag.Match(line);
                    if (!def.Success || def.Groups[1].Value is not ("VE" or "KE" or "PE" or "KT"))
                    {
                        // a definition of the MSX rows (?WD, ?PT ...): theirs, if the song has such rows
                        stray ??= !def.Success ? new Refused(row, 1, "A row that starts with ? defines a table: ?VEn={...}, ?KEn={...}, ?PEn={...} or ?KTn={...}.")
                            : new Refused(row, 1, def.Groups[1].Value is "WD" or "PT" or "ME" or "AE" or "NE"
                                ? $"?{def.Groups[1].Value} tables are those of the MSX rows, and the song has no rows of other chips."
                                : $"?{def.Groups[1].Value} is not a table of the WAV rows (they have ?VE, ?KE, ?PE and ?KT).");
                        continue;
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
                    Define(row, def.Groups[1].Value, def.Groups[2].Value, body);
                    continue;
                }
                int voiceEnd = VoiceAt(lines, i, own, row, null);
                if (voiceEnd >= 0)
                {
                    // an OPL voice is this compiler's; a YM2608 voice (38 values) stays for the rows of the YM2608
                    Match head = VoiceHead.Match(line);
                    bool opna = own[int.Parse(head.Groups[1].Value)].Opna;
                    for (int k = i; k <= voiceEnd; k++) { if (opna) opnaVoice[k] = true; else mine[k] = true; }
                    i = voiceEnd; continue;
                }
                Match m = WavRow.Match(line);
                if (!m.Success) m = Op3Row.Match(line);
                if (!m.Success) m = OneRow.Match(line);
                if (m.Success)
                {
                    string kind = m.Groups[1].Value.TrimStart();
                    if (m.Groups[3].Length > 0)
                        throw new Refused(row, m.Groups[1].Length + m.Groups[2].Length + 1, $"Pages (a digit after the row name) are not supported on {kind} rows yet.");
                    string text = Uncommented(line);
                    mine[i] = true;
                    if (kind == "OP3") op3Lines.Add((i, m.Groups[1].Length + m.Groups[2].Length, m.Groups[2].Value));
                    foreach (string name in m.Groups[2].Length == 0 ? new[] { kind } : m.Groups[2].Value.Select(letter => kind + letter))
                    {
                        if (!rows.TryGetValue(name, out List<Ch> list)) { rows[name] = list = new List<Ch>(); firstRow[name] = row; }
                        for (int c = m.Length; c < text.Length; c++) list.Add(new Ch { C = text[c], Row = row, Col = c + 1 });
                        list.Add(new Ch { C = ' ', Row = row, Col = text.Length + 1 });
                    }
                    continue;
                }
                if (Regex.IsMatch(line, @"^[ \t]*(RHTM|ADPB)[A-Za-z]"))
                    throw new Refused(row, 1, $"{line.TrimStart().Substring(0, 4)} is one row: it takes no letters after its name.");
                Match near = Regex.Match(line, @"^(OP3|WAV)[A-Za-z]+[0-9]*[ \t]");
                if (near.Success)
                    throw new Refused(row, 1, near.Groups[1].Value == "OP3" ? "The OP3 rows are OP3A to OP3L (capital letters)." : "The WAV rows are WAVA to WAVX (capital letters).");
                string trimmed = line.TrimStart(' ', '\t');
                if (trimmed.Length == 0 || trimmed[0] == ';' || line[0] == ' ' || line[0] == '\t') continue;
                if (otherRow < 0) otherRow = row;       // a row of another chip
            }
            if (otherRow < 0 && stray != null) throw stray;
            foreach (var (row, text) in voiceFiles) ReadVoiceFile(row, text);
            foreach (var (number, p) in own) patches[number] = p;       // the song's own voices come before the file's
            foreach (var (row, text) in tags) ReadInstrument(row, text);
            foreach (var (number, ins) in instruments) CheckZones(number, ins);
            if (rows.ContainsKey("ADPB")) ReadBank(pcm.row, pcm.text, firstRow["ADPB"]);
            // An OP3 row is of the kind of the voices it picks: OPL voices, or the YM2608's (5.4).
            HashSet<string> compat = new();
            foreach (string name in rows.Keys.Where(n => n.StartsWith("OP3")).OrderBy(n => n, StringComparer.Ordinal))
                if (PicksOpna(name, Expand(rows[name], 0))) { compat.Add(name); compatRows.Add((name, firstRow[name])); }
            for (int c = 0; c < 6; c++) noHelper[c] = rows.ContainsKey("OP3" + (char)('G' + c));
            // In a tick the OP3 rows write first, then the WAV rows, RHTM and ADPB (the wave part's writes together).
            foreach (string name in rows.Keys.Where(n => !compat.Contains(n)).OrderBy(n => n.StartsWith("OP3") ? 0 : n.StartsWith("WAV") ? 1 : n == "RHTM" ? 2 : 3).ThenBy(n => n, StringComparer.Ordinal))
            {
                bool fm = name.StartsWith("OP3"), rhythm = name == "RHTM", adpcm = name == "ADPB";
                Track t = new() { Channel = rhythm ? Opl4Converter.RhythmChannel : adpcm ? Opl4Converter.AdpcmChannel : name[3] - 'A', Name = name, Row = firstRow[name], Fm = fm, Rhythm = rhythm, Adpcm = adpcm };
                new Parser(this, Expand(rows[name], 0), t).Row();
                tracks.Add(t);
            }
            if (tracks.Count == 0 && compat.Count == 0) throw new Refused(1, 1, "The song has no OP3, WAV, RHTM or ADPB rows.");
            Channels();
            if (compat.Count > 0) ReadCompat(lines, mine, opnaVoice, op3Lines, compat, macroRows);
            if (Result.Errors.Count > 0) return;
            if (otherRow >= 0) ReadOther(lines, mine, otherRow, macroRows);
        }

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
                    if (!found) { found = true; opna = s[i]; opnaText = "a voice picked by its name"; }
                    i = e; continue;
                }
                if (j >= s.Count || !char.IsAsciiDigit(s[j].C)) continue;
                int n = 0;
                while (j < s.Count && char.IsAsciiDigit(s[j].C) && n < 100_000) n = n * 10 + s[j++].C - '0';
                Patch p = PatchOf(n);
                if (p != null && !p.Opna) oplText ??= "@" + n;
                else if (!found) { found = true; opna = s[i]; opnaText = "@" + n; known = p != null; }
                if (p == null && !HasOpnaVoiceFile())
                    throw new Refused(s[i].Row, s[i].Col, $"{name}: @{n}: there is no OPL voice {n} (@{n}:{{...}} of 26 or 50 values in the song or in the #opl3voice file), and no YM2608 voice {n} either (@{n}:{{...}} of 38 values in the song; the voice file '{opnaVoiceFile}' is not there).");
                i = j - 1;
            }
            if (!found) return false;
            if (name[3] >= 'G')
                throw new Refused(opna.Row, opna.Col, known
                    ? $"{name}: {opnaText} is a YM2608 voice (38 values). OP3A to OP3F play YM2608 voices; {name} is a channel of 2 operators and takes OPL voices (26 values)."
                    : $"{name}: {opnaText} is not an OPL voice of the song (@n:{{...}} of 26 or 50 values in the song or in the #opl3voice file). As a voice of the YM2608 it can be played on OP3A to OP3F only.");
            if (oplText != null)
                throw new Refused(opna.Row, opna.Col, $"{name}: {oplText} is an OPL voice and {opnaText} is {(known ? "a YM2608 voice (38 values)" : "not one (it is taken as a voice of the YM2608)")}: a row plays voices of one kind.");
            return true;
        }

        // The text one of the song's other compilers gets: line i as take[i] (null: the row left
        // blank, so that every row keeps its number). A macro that only rows left out use stays out
        // too (a ? in a macro makes MucoMSX compile the MSX rows as a packed score): those kept are
        // the ones the rows taken, or a macro kept already, call by number.
        static string TextFor(string[] lines, string[] take, List<(int number, int from, int to)> macroRows)
        {
            bool[] macro = new bool[lines.Length], keep = new bool[lines.Length];
            foreach (var (_, from, to) in macroRows) for (int k = from; k <= to && k < lines.Length; k++) macro[k] = true;
            StringBuilder calls = new();
            for (int i = 0; i < lines.Length; i++) if (take[i] != null && !macro[i]) calls.Append(take[i]).Append('\n');
            HashSet<int> kept = new();
            for (bool more = true; more;)
            {
                more = false;
                foreach (var (number, from, to) in macroRows)
                {
                    if (kept.Contains(number) || !Regex.IsMatch(calls.ToString(), @"\*[ \t]*" + number + "(?![0-9])")) continue;
                    kept.Add(number); more = true;
                    for (int k = from; k <= to && k < lines.Length; k++) { calls.Append(lines[k]).Append('\n'); keep[k] = true; }
                }
            }
            StringBuilder text = new();
            for (int i = 0; i < lines.Length; i++) text.Append(macro[i] ? keep[i] ? lines[i] : "" : take[i] ?? "").Append('\n');
            return text.ToString();
        }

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
                    string parts = string.Concat(h.letters.Distinct().Where(l => compat.Contains("OP3" + l)).Select(l => "ABCHIJ"[l - 'A']));
                    if (parts.Length > 0) take[i] = parts.PadRight(h.head) + line.Substring(h.head);
                    continue;
                }
                if (mine[i] || line.Length == 0) continue;
                if (opnaVoice[i]) { take[i] = line; continue; }
                // (the rows play no ADPCM and no SSG: the tags of those stay out)
                if (line[0] == '#') { if (!PcmTag.IsMatch(line) && !Regex.IsMatch(line, @"^#(SSGExtend|PCMInvert)(?![A-Za-z0-9_])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) take[i] = line; continue; }
                string trimmed = line.TrimStart(' ', '\t');
                if (trimmed.Length == 0 || trimmed[0] == ';' || line[0] == ' ' || line[0] == '\t') take[i] = line;
            }
            int row = compatRows.Min(x => x.row);
            CompileResult r = MucEngine.Compile(Encoding.Latin1.GetBytes(TextFor(lines, take, macroRows)), Open);
            Result.Warnings.AddRange(r.Warnings);
            if (!r.Ok)
            {
                Result.Errors.AddRange(r.Errors);
                if (r.Errors.Count == 0) throw new Refused(row, 1, "The OP3 rows with YM2608 voices could not be compiled (as the YM2608's FM parts).");
                return;
            }
            if (Opl4Mub.IsStream(r.Mub)) throw new Refused(row, 1, "The OP3 rows with YM2608 voices could not be compiled apart from the other rows.");
            Compat = Opl4Other.BuildFm(r.Mub, Open, out string error);
            if (Compat == null) throw new Refused(row, 1, error ?? "The OP3 rows with YM2608 voices could not be played.");
        }

        // ---- the rows of other chips ---------------------------------------------------------------
        // They are compiled as a song of their own (the rows of this compiler blank, so that every
        // row keeps its number) and played by its driver; Opl4Other keeps what each tick writes.
        void ReadOther(string[] lines, bool[] mine, int otherRow, List<(int number, int from, int to)> macroRows)
        {
            string[] take = new string[lines.Length];
            for (int i = 0; i < lines.Length; i++) take[i] = mine[i] ? null : lines[i];
            CompileResult r = MucEngine.Compile(Encoding.Latin1.GetBytes(TextFor(lines, take, macroRows)), Open);
            Result.Warnings.AddRange(r.Warnings);
            if (!r.Ok)
            {
                Result.Errors.AddRange(r.Errors);
                if (r.Errors.Count == 0) throw new Refused(otherRow, 1, "The rows of the other chips could not be compiled.");
                return;
            }
            if (Opl4Mub.IsStream(r.Mub)) throw new Refused(otherRow, 1, "The rows of the other chips could not be compiled apart from the OP3, WAV, RHTM and ADPB rows.");
            Other = Opl4Other.Build(r.Mub, Open, out string error);
            if (Other == null) throw new Refused(otherRow, 1, error ?? "The rows of the other chips could not be played.");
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
            if (bank.Length < 0x400 || (bank.Length > 4 && Encoding.ASCII.GetString(bank, 0, 3) == "mda") || (bank.Length > 4 && Encoding.ASCII.GetString(bank, 0, 3) == "mdb"))
                throw new Refused(row, 1, $"#pcm: '{name}' is not a MUCOM88 ADPCM bank (32 entries of 32 bytes, then the samples).");
        }

        // The wave of sample n of the bank, made when a row first chooses it; -1: the bank has no such
        // sample. n counts the entries that hold a sample (a name), as the K part's driver does.
        public int BankWave(int n, int row, int col)
        {
            if (bankWave.TryGetValue(n, out int have)) return have;
            int at = -1;
            for (int i = 0, k = 0; i < 32 && at < 0; i++)
                if (bank[i * 32] != 0 && ++k == n) at = i * 32;
            if (at < 0) return -1;
            // Start and length as the K part's driver reads them: the address registers count 4 bytes.
            int start = bank[at + 28] | bank[at + 29] << 8, length = bank[at + 30] | bank[at + 31] << 8;
            int from = 0x400 + start * 4, to = 0x400 + (start + (length >> 2) + 1) * 4;
            if (from >= bank.Length) return -1;
            if (waves.Count >= Opl4Converter.MaxRamWaves) throw new Refused(row, col, $"A song has {Opl4Converter.MaxRamWaves} RAM waves at most (wav files and ADPCM samples together).");
            waves.Add(Opl4Converter.AdpcmWave(bank, from, Math.Min(to, bank.Length), false, int.MaxValue));
            return bankWave[n] = waves.Count - 1;
        }

        // ---- OPL voices: @n:{ ... } in the song, or in the file of #opl3voice ------------------
        // A voice that starts on lines[i]: read into `into`; the index of its last line, or -1.
        // file: the name of the #opl3voice file the lines are of (its errors are shown at the tag's row).
        int VoiceAt(string[] lines, int i, Dictionary<int, Patch> into, int row, string file)
        {
            Match head = VoiceHead.Match(lines[i]);
            if (!head.Success) return -1;
            string where = file == null ? "" : $"{file} line {i + 1}: ";
            if (head.Groups[1].Length > 3 || int.Parse(head.Groups[1].Value) > 255) throw new Refused(row, 1, where + "a voice number is 0 to 255.");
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
            if (values.Count == 38) p.Opna = true;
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
                    if (owner[c] != null)
                        throw new Refused(t.Row, -1, i == 0
                            ? $"{t.Name} is one of the {tracks.First(x => x.Name == owner[c]).Poly} channels {owner[c]} takes: that row is left empty."
                            : $"{t.Name} takes {t.Poly} channels, and WAV{(char)('A' + c)} is {owner[c]}'s.");
                    owner[c] = t.Name;
                }
        }

        // ---- ?VE ?KE ?PE ?KT definitions -----------------------------------------------------------
        void Define(int row, string kind, string digits, List<Ch> body)
        {
            int top = kind == "KT" ? 15 : 255;
            if (digits.Length == 0 || digits.Length > 3 || int.Parse(digits) > top) throw new Refused(row, 1, $"?{kind}: the number is 0 to {top}.");
            int number = int.Parse(digits);
            if (HasTable(kind, number)) throw new Refused(row, 1, $"?{kind}{number} is defined twice.");
            int low = kind == "VE" ? 0 : kind == "PE" ? -7 : kind == "KE" ? -4800 : -1200, high = kind == "VE" ? 255 : kind == "PE" ? 7 : kind == "KE" ? 4800 : 1200;
            Table t = new() { Number = number, Row = row };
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
                    if (clocks < 1 || clocks > 65535) throw Bad(pat, $"clocks (%) are 1 to 65535, not {clocks}.");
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
            if (t.HasRelease && t.Release.Count == 0) throw new Refused(row, 1, $"?{kind}{number}: nothing follows its /.");
            (kind == "VE" ? volumeTables : kind == "KE" ? bendTables : panTables)[number] = t;
        }

        static string Uncommented(string line)
        {
            int at = line.IndexOf(';');
            return at < 0 ? line : line.Substring(0, at);
        }

        // *n: the macro's text in its place (MUCOM88's macros are text, so what a macro sets stays set).
        List<Ch> Expand(List<Ch> s, int depth)
        {
            List<Ch> o = new();
            for (int i = 0; i < s.Count; i++)
            {
                if (s[i].C != '*') { o.Add(s[i]); continue; }
                int j = i + 1, n = 0;
                if (j < s.Count && s[j].C == '*') throw new Refused(s[i].Row, s[i].Col, "** is not supported yet.");
                if (j >= s.Count || !char.IsAsciiDigit(s[j].C)) throw new Refused(s[i].Row, s[i].Col, "* needs a macro number.");
                while (j < s.Count && char.IsAsciiDigit(s[j].C) && n < 1_000_000) n = n * 10 + s[j++].C - '0';
                if (!macros.TryGetValue(n, out List<Ch> body)) throw new Refused(s[i].Row, s[i].Col, $"Macro *{n} is not defined.");
                if (depth >= MaxMacroDepth) throw new Refused(s[i].Row, s[i].Col, $"Macros are nested more than {MaxMacroDepth} deep.");
                o.AddRange(Expand(body, depth + 1));
                i = j - 1;
            }
            return o;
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
            string blockText = null;
            int open = text.IndexOf('{');
            if (open >= 0)
            {
                int close = text.LastIndexOf('}');
                if (close < open) throw new Refused(row, 1, "#opl4wav: the {commands} have no closing brace.");
                if (text.Substring(close + 1).Split(';')[0].Trim().Length > 0) throw new Refused(row, 1, "#opl4wav: nothing can follow the {commands}.");
                blockText = text.Substring(open + 1, close - open - 1);
                text = text.Substring(0, open);
            }
            else text = text.Split(';')[0];
            string[] f = text.Split(',').Select(x => x.Trim()).ToArray();
            if (f.Length < 4 || f.Length > 6) throw new Refused(row, 1, "#opl4wav takes: number, name, file, volume[, base note[, range]] [{commands}].");
            if (!int.TryParse(f[0], out int number) || number < 1 || number > 128) throw new Refused(row, 1, "#opl4wav: the number is 1 to 128.");
            if (f[2].Length == 0) throw new Refused(row, 1, "#opl4wav: the file name is missing.");
            if (!int.TryParse(f[3], out int volume) || volume < 0 || volume > 100) throw new Refused(row, 1, "#opl4wav: the volume is 0 to 100.");
            int level = volume == 0 ? 127 : Math.Min(127, (int)Math.Round(-20 * Math.Log10(volume / 100.0) / 0.375));
            if (f[2].EndsWith(".fui", StringComparison.OrdinalIgnoreCase))
            {
                // A Furnace MultiPCM instrument: its samples, their ranges of notes, its envelope and LFO.
                if (f.Length > 4 && (f[4].Length > 0 || (f.Length > 5 && f[5].Length > 0)))
                    throw new Refused(row, 1, "#opl4wav: a Furnace instrument (.fui) brings its own base notes and ranges; the line takes number, name, file, volume [{commands}].");
                if (instruments.ContainsKey(number)) throw new Refused(row, 1, $"#opl4wav {number}: a Furnace instrument (.fui) is the whole instrument; the number has another line.");
                Instrument whole = instruments[number] = LoadFui(row, f[2], level);
                fuiInstruments.Add(number);
                if (blockText != null) Block(row, number, whole, blockText);
                return;
            }
            if (fuiInstruments.Contains(number)) throw new Refused(row, 1, $"#opl4wav {number}: a Furnace instrument (.fui) is the whole instrument; the number has another line.");
            Sample sample = Load(row, f[2]);
            Zone zone = new() { Sample = sample, Row = row, Base = sample.Unity >= 0 ? sample.Unity : 60 };
            zone.Tl = level;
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
            if (!instruments.TryGetValue(number, out Instrument ins)) instruments[number] = ins = new Instrument();
            ins.Zones.Add(zone);
            if (blockText != null) Block(row, number, ins, blockText);
        }

        void Block(int row, int number, Instrument ins, string blockText)
        {
            if (ins.Block != null) throw new Refused(row, 1, $"#opl4wav {number}: the {{commands}} are written on one of its lines only (row {ins.BlockRow} has them).");
            List<Ch> chars = new();
            // (Columns are not the row's: the line was read as Shift-JIS up to the brace.)
            foreach (char c in blockText) chars.Add(new Ch { C = c, Row = row, Col = 1 });
            Track t = new();
            new Parser(this, chars, t).Block();
            ins.Block = t.Events; ins.BlockRow = row;
        }

        readonly HashSet<int> fuiInstruments = new();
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

        Sample Load(int row, string name)
        {
            if (samples.TryGetValue(name, out Sample have)) return have;
            byte[] d;
            using (Stream s = Open?.Invoke(name))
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
            short[] pcm = new short[loops ? n : n + 1];
            for (int i = 0; i < n; i++)
                pcm[i] = bits == 8 ? (short)((d[dataAt + i] - 128) << 8) : BitConverter.ToInt16(d, dataAt + i * 2);
            if (waves.Count >= Opl4Converter.MaxRamWaves) throw new Refused(row, 1, $"#opl4wav: a song has {Opl4Converter.MaxRamWaves} wav files at most.");
            // The envelope a new instrument has: AR 15, D1R 15, DL 0, D2R 0, RC 15, RR 15, no LFO.
            waves.Add(new Opl4Converter.RamWave { Pcm = pcm, Loop = loops ? loopStart : n, Bits = bits, Env = new byte[] { 0x00, 0xFF, 0x00, 0xFF, 0x00 } });
            Sample made = new() { Wave = waves.Count - 1, Rate = rate, Unity = unity, Length = n, Loops = loops };
            samples[name] = made;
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
            public Env(Table t) { T = t; part = t.Main; from = Value = t.Main[0].To; }
            public bool ReleaseDone => Done && part == T.Release;

            // One clock on: a part of n clocks is at its value on its nth.
            public void Next()
            {
                if (Done) return;
                var (to, n) = part[seg];
                k++;
                Value = from + (int)Math.Round((double)(to - from) * k / n, MidpointRounding.AwayFromZero);
                if (k < n) return;
                from = Value = to; k = 0;
                if (++seg < part.Count) return;
                if (part == T.Main && T.LoopAt >= 0) seg = T.LoopAt; else Done = true;
            }

            // The key goes off: on to what follows "/", from the value it has now.
            public void Release()
            {
                if (!T.HasRelease || part == T.Release) return;
                part = T.Release; seg = 0; k = 0; from = Value; Done = false;
            }

            public string Key() => $"{T.Number}:{(part == T.Release ? 1 : 0)}.{seg}.{k}.{from}.{Value}.{(Done ? 1 : 0)}";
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
            public Env Ve, Ke, Pe;
            public int OnTick = -1, OffTick = -1, EndedTick = -1;
            public double Left = double.PositiveInfinity, RelLeft, RelTotal;      // samples of a wave that plays once; seconds of release
            public int R38 = -1, R20, Oct, Fn; public double Rate;
            public Sound Out;

            public string State() =>
                $"{(Zone == null ? -1 : Zone.GetHashCode())}.{Note}.{Cents}.{(Key ? 1 : 0)}{(Releasing ? 1 : 0)}{(Silent ? 1 : 0)}{(Mute ? 1 : 0)}.{Age}.{Qf}.{BaseTl}.{PanBase}."
                + $"{(He == null ? "-" : string.Join('.', He))}.{Ls}.{Lv}.{La}.{(Rv ? 1 : 0)}{(Damp ? 1 : 0)}{(LfoOff ? 1 : 0)}.{Ve?.Key()}.{Ke?.Key()}.{Pe?.Key()}.{R38}.{R20}."
                + (Silent ? "" : $"{(double.IsInfinity(Left) ? -1 : Math.Round(Left))}.{(Key ? 0 : Math.Round(RelLeft * 1e6))}");
        }

        sealed class Voice
        {
            public Track T; public int Pc, Counter;
            public Dictionary<int, int> Left = new();       // LoopEnd event -> passes left
            public bool Ended, Held, TieIn, TieOut;
            public Instrument Ins;
            public int V = 15, Tl = -1;                     // Tl >= 0: ?TL was written after v
            public int Pan, Detune, Q, Ld = Unset; public bool Es = true;       // the row's own (Ld unset: as the instrument has it)
            public int[] He;                                 // the row's, to the next @
            public int Ve = Unset, Ke = Unset, Pe = Unset, Kt = Unset, KtStart, Qf = Unset;
            public int Ls = Unset, Lv = Unset, La = Unset, Rv = Unset;      // ?LS ?LV ?LA ?RV: the row's, to the next @
            public int InsLs = Unset, InsLv = Unset, InsLa = Unset, InsRv = Unset;
            // The instrument's {commands}: until a row command of the kind or the next @.
            public int InsPan = Unset, InsDetune = Unset, InsQ = Unset;
            public int[] InsHe;
            public int InsVe = Unset, InsKe = Unset, InsPe = Unset, InsKt = Unset, InsKtStart, InsQf = Unset;
            public Slide VolSlide, PanSlide;
            public Tone[] Tones; public Tone Cur; public int Cuts;
            public int FirstLoop = -1, LoopLength = -1, Wraps, EndTick;
            // An echo row: the sounds of Source, Delay ticks late.
            public Voice Source; public int Delay, Atten;
            public Sound[][] Ring;                           // its sounds of the last ticks, when a row echoes it
            // An OP3 row: the voice @ chose, the one its channel holds (loaded when a note starts), ?OW.
            public Patch Patch, Loaded; public int[] Ow, LoadedOw;
            public int FmNote = -1, FmF, FmBlock; public bool FmKey, FmStart;
            // RHTM: the drums @ chose, v's levels, p's pans. ADPB: the wave @ chose, the note it plays.
            public int RMask, RTotal = 63, RDump; public int[] RLevel = new int[6], RPan = { 3, 3, 3, 3, 3, 3 }; public bool RHit;
            public int ASample = -1, ADelta, ACode = -1; public bool AKey, AStart;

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
                foreach (var (k, v) in Left.OrderBy(x => x.Key)) b.Append(';').Append(k).Append('=').Append(v);
                if (T.Fm)
                    b.Append('/').Append(Patch?.Number ?? -1).Append('.').Append(Loaded?.Number ?? -1)
                        .Append('.').Append(Ow == null ? "-" : string.Join('.', Ow)).Append('.').Append(LoadedOw == null ? "-" : string.Join('.', LoadedOw))
                        .Append('.').Append(FmNote).Append('.').Append(FmF).Append('.').Append(FmBlock).Append(FmKey ? 'k' : '-');
                if (T.Rhythm) b.Append('/').Append(RMask).Append('.').Append(RTotal).Append('.').Append(string.Join('.', RLevel)).Append('.').Append(string.Join('.', RPan));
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

        List<Opl4Converter.Tick> ticks; int loopTick = -1; List<int> restore = new();
        int notes, highNotes, lowNotes, fmHigh, fmLow;
        readonly List<string> remarks = new();

        // The rows a driver of their own plays (the rows of other chips, and the OP3 rows with
        // YM2608 voices), as one: where they repeat together, and the tempo they set in a tick.
        int outLoop = -1, outCount; long outPeriod;
        bool Outside => Other != null || Compat != null;
        string OutName => Compat == null ? "the rows of the other chips" : Other == null ? "the OP3 rows with YM2608 voices" : "the rows of the other chips with the OP3 rows with YM2608 voices";
        void Outsides()
        {
            long period = 1; int loop = -1, ended = 0;
            foreach (Opl4Other side in new[] { Other, Compat })
            {
                if (side == null) continue;
                if (side.Loop < 0) { ended = Math.Max(ended, side.Count); continue; }
                loop = Math.Max(loop, side.Loop);
                long g = period, b = side.Period; while (b != 0) (g, b) = (b, g % b);
                period = period / g * side.Period;
            }
            if (loop < 0) { outCount = ended; return; }
            if (period > MaxTicks) throw new Refused(-1, -1, $"The rows of the other chips repeat every {Other.Period} ticks and the OP3 rows with YM2608 voices every {Compat.Period}: they do not meet again within {MaxTicks} ticks.");
            outLoop = Math.Max(loop, ended); outPeriod = period; outCount = outLoop + (int)period;
        }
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
            if (loopTick >= 0 && Other != null && !Other.Exact)
            {
                restore.InsertRange(0, Other.Restore(loopTick, total));
                Warn(-1, -1, "The rows of the other chips do not repeat exactly within the time they were played for (their repeats have different lengths): the stream repeats one pass of them, with the registers put back.");
            }
            if (loopTick >= 0 && Compat != null && !Compat.Exact)
                Warn(compatRows[0].row, -1, "The OP3 rows with YM2608 voices do not repeat exactly within the time they were played for (their repeats have different lengths): the stream repeats one pass of them, with the registers put back.");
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
            remarks.Add($"YM2608 voices on {string.Join(" ", said)}: {conv.Notes} notes, {Compat.Writes} YM2608 writes" + (Compat.Loop >= 0 ? $", repeat every {Compat.Period} ticks from {Compat.Loop}" : ", end"));
        }
        int compatNotes;

        // The song is played twice: once to learn where each row repeats, then for the stream.
        public void Run()
        {
            Outsides();
            Pass first = new(this, 0);
            first.Play(-1, 0, out _, out _);
            if (tracks.Any(t => t.Rhythm || t.Adpcm))
            {
                // As the #opl4 converter: the FM part comes down by 3 dB steps (9 dB at most) until the
                // loudest drum hit or ADPCM note is as loud against it as on a YM2608; the WAV rows
                // come down with it, so what the song set between OP3 and WAV rows stays.
                need = first.Need;
                headroom = Math.Max(0, Math.Min(3, (int)Math.Ceiling(need / 3 - 0.01)));
                if (headroom > 0) { first = new(this, headroom); first.Play(-1, 0, out _, out _); }
                remarks.Add($"FM mix {(headroom == 0 ? "0" : "-" + 3 * headroom)} dB for RHTM and ADPB" + (need > 3 * headroom + 0.05 ? $" (the loudest is {need - 3 * headroom:0.0} dB short of the YM2608's balance)" : ""));
            }
            Pass used = first;
            if (first.Loop < 0) ticks = first.Ticks;
            else
            {
                // With rows of other chips the whole repeats where both have repeated: from the later
                // of the two starts, every tick that is a period of both.
                long from = first.Loop, period = first.Period;
                if (outLoop >= 0)
                {
                    from = Math.Max(from, outLoop);
                    long g = period, b = outPeriod; while (b != 0) (g, b) = (b, g % b);
                    period = period / g * outPeriod;
                    if (period > MaxTicks) throw new Refused(-1, -1, $"The OP3, WAV, RHTM and ADPB rows repeat every {first.Period} ticks and {OutName} every {outPeriod}: they do not meet again within {MaxTicks} ticks.");
                }
                else if (Outside) from = Math.Max(from, outCount);
                used = new(this, headroom);
                ticks = used.Play((int)from, period, out loopTick, out restore);
                if (!used.Settled)
                    Warn(-1, -1, "The rows do not come back to the same volumes, pans and instruments when the song repeats: the stream repeats what was played, with the registers put back.");
            }
            if (Outside) Merge(used);
            if (used.Stops > 0)
                Warn(tracks.First(t => t.Rhythm).Row, -1, $"RHTM: {used.Stops} time(s) a ) or ( after vm1 went past a drum's level 0 or 31: the level stops there (on the G part the driver's level wraps around).");
            notes = used.Notes + compatNotes; highNotes = used.High; lowNotes = used.Low; fmHigh = used.FmHigh; fmLow = used.FmLow;
            foreach (Voice v in used.Voices)
            {
                if (v.Cuts > 0)
                    Warn(v.T.Row, -1, $"{v.T.Name}: {v.Cuts} note(s) had their release cut short, all {v.Tones.Length} channels of ?PY{v.Tones.Length} still sounding when the next note came.");
                if (v.Source != null)
                    remarks.Add($"{v.T.Name} echoes {v.Source.T.Name} {v.Delay} clocks late = {v.Delay * (256 - used.FirstTimerB) * Opl4Converter.TimerBUnit * 1000:0.0} ms" + (used.Tempos > 1 ? " at the first tempo" : ""));
            }
        }

        sealed class Pass
        {
            readonly Song song;
            readonly int[] wave = new int[256];             // the wave part's registers, -1: not written
            readonly int[] channelWave = new int[24];
            readonly int[] fm = new int[512];               // the FM part's registers (bank << 8 | register), -1: not written
            readonly bool hasFm; readonly int headroom;
            public double Need = -99;                       // of the loudest RHTM hit or ADPB note: dB over total level 0
            public int Stops;                               // ) ( after vm1 that went past a drum's 0 or 31
            List<int> o;
            public List<Opl4Converter.Tick> Ticks = new();
            public List<Voice> Voices;
            public int Loop = -1; public long Period;
            public int Notes, High, Low, FmHigh, FmLow; public bool Settled = true;
            public int FirstTimerB = -1, Tempos;
            public int TimerB => timerB;
            public int SetupWrites;                         // the first tick's writes that set the chip up
            int timerB = DefaultTimerB; bool tempoSet;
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

            string State(int tick) => timerB + "|" + string.Join(',', wave) + "|" + string.Join(',', channelWave) + "|" + (hasFm ? string.Join(',', fm) + "|" : "") + string.Join('|', Voices.Select(v => v.Key(tick)));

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
                        v.Source = of[t.Source]; v.Delay = t.Delay; v.Atten = t.Atten; v.Ended = true;
                        Voice src = v.Source;
                        if (src.Ring == null || src.Ring.Length < t.Delay + 1) src.Ring = new Sound[t.Delay + 1][];
                    }
                    else
                    {
                        v.Tones = new Tone[t.Poly];
                        for (int i = 0; i < t.Poly; i++) v.Tones[i] = new Tone { Channel = t.Channel + i };
                    }
                }
                return song.tracks.Select(t => of[t]).ToList();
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
                for (int tick = 0; ; tick++)
                {
                    if (tick >= MaxTicks) throw new Refused(-1, -1, $"The song runs over {MaxTicks} ticks without ending or repeating as a whole.");
                    if (loop >= 0 && tick == start && seen.Count == 0)
                    {
                        seen[State(tick)] = tick; regsBefore = (int[])wave.Clone(); fmBefore = (int[])fm.Clone();
                    }
                    if (loop >= 0 && tick == start + period)
                    {
                        string now = State(tick);
                        if (seen.TryGetValue(now, out int earlier)) { loopTick = earlier; return Ticks; }
                        if (++tries == most)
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
                                    if (want < 0) continue;
                                    if (r == 0x68) want = (want & 0x7F) | (wave[r + c] < 0 ? 0 : wave[r + c] & 0x80);   // a pan, not a key-on
                                    Write(r + c, want, waveChanged && r >= 0x80);
                                }
                            }
                            // The FM part: every register as it was, the keys as they are.
                            for (int r = 0; r < 512; r++)
                            {
                                int want = fmBefore[r];
                                if (want < 0 || r == 0x105) continue;
                                if ((r & 0xF0) == 0xB0 && (r & 15) < 9) want = (want & ~0x20) | (fm[r] & 0x20);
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
                    // A tempo the rows of other chips set in this tick is the song's (a t on a row here comes after it).
                    int theirs = song.OutTimerAt(tick);
                    if (theirs >= 0 && theirs != timerB) { timerB = theirs; tempoSet = true; }
                    // The rows read their commands first: a tempo is that of the whole tick.
                    foreach (Voice v in voices)
                        if (v.Source == null) Step(v, tick);
                    if (tick == 0) FirstTimerB = timerB;
                    if (tick == 0 || tempoSet) Tempos++;
                    this.period = (256 - timerB) * Opl4Converter.TimerBUnit;
                    foreach (Voice v in voices)
                    {
                        if (v.T.Fm) AdvanceFm(v, tick);
                        else if (v.T.Rhythm) AdvanceRhythm(v);
                        else if (v.T.Adpcm) AdvanceAdpcm(v);
                        else if (v.Source == null) Advance(v, tick);
                        else Echo(v, tick);
                    }
                    if (tick == 0 || tempoSet || (loop >= 0 && tick == start)) t.Period = this.period;
                    Ticks.Add(t);
                    if (voices.All(v => v.Ended) && !voices.Any(v => v.Tones != null && v.Tones.Any(x => x.Releasing)))
                    {
                        if (flush < 0) flush = tail;
                        if (flush-- == 0) return Ticks;
                    }
                    if (loop < 0 && voices.Any(v => !v.Ended) && voices.All(v => v.Ended || v.LoopLength > 0))
                    {
                        // The whole repeats once every repeating row is past its L and every other row has ended.
                        long lcm = 1;
                        foreach (Voice v in voices.Where(v => !v.Ended))
                        {
                            lcm = lcm / Gcd(lcm, v.LoopLength) * v.LoopLength;
                            if (lcm > MaxTicks) throw new Refused(-1, -1, "The rows' repeats (L) have lengths that do not meet again within " + MaxTicks + " ticks: " + string.Join(", ", voices.Where(x => !x.Ended).Select(x => $"{x.T.Name} {x.LoopLength}")) + ".");
                        }
                        // (A row without L that is still playing has not ended, so this is not reached before it has.)
                        // One tick later, the first notes have been written: a song whose rows start with
                        // their settings and L then repeats from there at once (before that tick the
                        // registers hold nothing, which no later pass comes back to).
                        Loop = voices.Where(v => !v.Ended).Max(v => v.FirstLoop);
                        foreach (Voice v in voices.Where(v => v.Ended)) Loop = Math.Max(Loop, v.EndTick);
                        Loop++;
                        Period = lcm;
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
                if (v.Counter > 0) v.Counter--;
                if (v.Counter == 0) Fetch(v, tick);
                else if (v.T.Fm) { if (v.Held && !v.TieOut && v.Counter <= v.Q) v.FmKey = v.Held = false; }
                else if (v.T.Rhythm) { if (v.Held && !v.TieOut && v.Counter <= v.Q) { v.RDump |= v.RMask; v.Held = false; } }
                else if (v.T.Adpcm) { if (v.Held && !v.TieOut && v.Counter <= v.Q) v.AKey = v.Held = false; }
                else if (v.Held && !v.TieOut && v.Cur.Qf <= 0 && v.Counter <= Q(v)) Release(v, v.Cur, tick);
            }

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

            Env Run(Dictionary<int, Table> tables, int own, int ins)
            {
                int n = Or(own, ins);
                return n == Unset ? null : new Env(tables[n]);
            }

            // The note ends: the key goes off, or stays on for what follows "/" in its ?VE table.
            void Release(Voice v, Tone t, int tick)
            {
                if (t == v.Cur) v.Held = false;
                if (!t.Key || t.Releasing) return;
                if (t.Ve != null && t.Ve.T.HasRelease) { t.Releasing = true; t.OffTick = tick; t.Ve.Release(); }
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
                    // Its release is cut; that counts while it can still be heard (the first half of
                    // the release's time, about 48 dB at the chip's even fall, or a ?VE table's own).
                    if (best.Releasing || double.IsInfinity(best.RelLeft) || best.RelLeft > best.RelTotal / 2) v.Cuts++;
                    return best;
                }
                foreach (Tone t in v.Tones) if (best == null || t.OnTick < best.OnTick) best = t;
                v.Cuts++;
                return best;
            }

            void Fetch(Voice v, int tick)
            {
                bool wrapped = false;
                while (true)
                {
                    if (v.Pc >= v.T.Events.Count)
                    {
                        if (v.T.LoopAt < 0 || wrapped || v.T.LoopAt >= v.T.Events.Count)
                        {
                            // The row is over (or its repeat holds no note or rest).
                            if (v.T.Fm) v.FmKey = v.Held = false;
                            else if (v.T.Adpcm) v.AKey = v.Held = false;
                            else if (v.T.Rhythm) { v.RDump |= v.RMask; v.Held = false; }      // the driver's key-off at a part's end
                            else if (v.T.Plain && v.Cur != null) Release(v, v.Cur, tick);
                            v.Ended = true; v.EndTick = tick; return;
                        }
                        if (v.Wraps++ == 0) v.LoopLength = tick - v.FirstLoop;
                        v.Pc = v.T.LoopAt; wrapped = true;
                    }
                    if (v.Pc == v.T.LoopAt && v.FirstLoop < 0) v.FirstLoop = tick;
                    Ev e = v.T.Events[v.Pc++];
                    if ((v.T.Rhythm || v.T.Adpcm) && e.Kind is K.Note or K.Rest or K.V or K.VRel or K.Pan or K.Inst)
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
                        case K.Tempo: timerB = e.A; tempoSet = true; break;
                        case K.Note:
                        {
                            wrapped = false;
                            if (v.T.Fm)
                            {
                                if (v.Patch == null) throw new Refused(e.Row, e.Col, $"{v.T.Name} plays a note before a voice is chosen (@n of an OPL voice).");
                                // A new note: the key goes off and on again, the voice @ chose is loaded.
                                // After &: the pitch moves and the key stays as it is.
                                if (!v.TieIn) { v.FmStart = v.FmKey = v.Held = true; Notes++; }
                                v.FmNote = e.A;
                                FmPitch(e.A, v.Detune, out v.FmF, out v.FmBlock);
                                v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                                return;
                            }
                            if (v.Ins == null) throw new Refused(e.Row, e.Col, $"{v.T.Name} plays a note before an instrument is chosen (@n of #opl4wav).");
                            Tone t;
                            if (!v.TieIn)
                            {
                                // A new note: the one before ends, and this one takes a channel.
                                if (v.Cur != null) Release(v, v.Cur, tick);
                                t = v.Cur = Take(v);
                                t.Zone = ZoneFor(v.Ins, e.A);
                                t.Start = t.Key = true; t.Releasing = t.Silent = false; t.Age = 0; t.OnTick = tick; t.Mute = !v.Es;
                                t.Ve = Run(song.volumeTables, v.Ve, v.InsVe);
                                t.Ke = Run(song.bendTables, v.Ke, v.InsKe);
                                t.Pe = Run(song.panTables, v.Pe, v.InsPe);
                                t.Qf = Math.Max(0, Or(v.Qf, v.InsQf));
                                t.BaseTl = RowTl(v, tick); t.PanBase = NotePan(v, t.Zone, tick);
                                t.Left = t.Zone.Sample.Loops ? double.PositiveInfinity : t.Zone.Sample.Length;
                                v.Held = true; Notes++;
                            }
                            else
                            {
                                // After &: the pitch moves and the key stays as it is (the wave too).
                                t = v.Cur ??= v.Tones[0];
                                if (t.Zone == null) { t.Zone = ZoneFor(v.Ins, e.A); t.Silent = false; }
                                if (v.Tones.Length == 1) { t.BaseTl = RowTl(v, tick); t.PanBase = NotePan(v, t.Zone, tick); }
                            }
                            t.Note = e.A; t.Cents = Detune(v) + KtCents(v, e.A); t.He = v.He ?? v.InsHe;
                            t.Ls = Or(v.Ls, v.InsLs); t.Lv = Or(v.Lv, v.InsLv); t.La = Or(v.La, v.InsLa);
                            int rv = Or(v.Rv, v.InsRv);
                            t.Rv = rv != Unset ? rv != 0 : v.Ins.Reverb; t.Damp = v.Ins.Damp; t.LfoOff = v.Ins.LfoOff;
                            Pitch(t, count: true);
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        }
                        case K.Rest:
                            wrapped = false;
                            if (v.T.Fm) { v.FmKey = v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie; return; }
                            if (v.Cur != null) Release(v, v.Cur, tick);
                            if (v.Tones.Length == 1 && v.Tones[0].Zone != null) { v.Tones[0].BaseTl = RowTl(v, tick); v.Tones[0].PanBase = NotePan(v, v.Tones[0].Zone, tick); }
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        case K.V: v.V = e.A; v.Tl = -1; v.VolSlide = null; break;
                        case K.VRel: v.V = Math.Max(0, Math.Min(15, v.V + e.A)); v.Tl = -1; v.VolSlide = null; break;
                        case K.Tl: v.Tl = e.A; v.VolSlide = null; break;
                        case K.TlSlide: case K.VSlide:
                        {
                            // From the level it has now; ( ) and a later v count from where it is going.
                            int from = RowTl(v, tick);
                            if (e.Kind == K.TlSlide) v.Tl = e.A; else { v.V = e.A; v.Tl = -1; }
                            v.VolSlide = new Slide { From = from, To = RowTlSet(v), Len = e.A2, Start = tick, Last = from };
                            break;
                        }
                        case K.Pan: v.Pan = e.A; v.InsPan = Unset; v.PanSlide = null; break;
                        case K.PanSlide:
                        {
                            int from = RowPan(v, tick);
                            v.Pan = e.A; v.InsPan = Unset;
                            v.PanSlide = new Slide { From = from, To = e.A, Len = e.A2, Start = tick, Last = from };
                            break;
                        }
                        case K.Q: v.Q = e.A; v.InsQ = Unset; break;
                        case K.D: v.Detune = e.A; v.InsDetune = Unset; break;
                        case K.He: v.He = e.He; break;       // null: ?HE-
                        case K.Ve: v.Ve = e.A; break;        // Unset: ?VE-, the instrument's
                        case K.Ke: v.Ke = e.A; break;
                        case K.Pe: v.Pe = e.A; break;
                        case K.Kt: v.Kt = e.A; v.KtStart = e.A2; break;
                        case K.Qf: v.Qf = e.A; break;        // Unset: ?QR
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
                            if (v.T.Fm) { v.Patch = song.PatchOf(e.A); v.Ow = null; break; }
                            // What the instrument before brought, and what the row set for it, end here (6.9 (12)).
                            v.Ins = song.instruments[e.A];
                            v.InsPan = v.InsDetune = v.InsQ = v.InsVe = v.InsKe = v.InsPe = v.InsKt = v.InsQf = Unset; v.InsHe = null;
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
                                        case K.Ke: v.InsKe = b.A; break;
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
                double r = z.Sample.Rate * Math.Pow(2, ((t.Note - z.Base) * z.Scale / 100.0 + (t.Cents + (t.Ke?.Value ?? 0)) / 100.0) / 12) / 44100.0;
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
                            if (!v.TieIn) { v.RHit = true; Notes++; }
                            v.Held = true; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return true;
                        // A rest stops the drums @ chose (the YM2608's dump), as q does before a note's end.
                        case K.Rest: v.RDump |= v.RMask; v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie; return true;
                        case K.Inst: v.RMask = e.A; break;
                        case K.V:
                            if (e.He != null) { v.RTotal = e.He[0]; for (int i = 0; i < 6; i++) v.RLevel[i] = e.He[i + 1]; }
                            else for (int i = 0; i < 6; i++) if ((v.RMask >> i & 1) != 0) v.RLevel[i] = e.A;
                            break;
                        case K.VRel:
                            if (!e.Tie) v.RTotal = (v.RTotal + e.A) & 255;
                            else
                                for (int i = 0; i < 6; i++)
                                    if ((v.RMask >> i & 1) != 0)
                                    {
                                        int to = v.RLevel[i] + e.A;
                                        if (to < 0 || to > 31) Stops++;
                                        v.RLevel[i] = Math.Max(0, Math.Min(31, to));
                                    }
                            break;
                        case K.Pan: v.RPan[e.A & 15] = e.A >> 4; break;
                    }
                else
                    switch (e.Kind)
                    {
                        case K.Note:
                        {
                            if (v.ASample < 0) throw new Refused(e.Row, e.Col, "ADPB plays a note before a sample is chosen (@n of the #pcm bank).");
                            // After &: the same note plays on; another note starts the sample again (the K part's driver).
                            if (!v.TieIn || e.A != v.ACode) { v.AStart = v.AKey = v.Held = true; Notes++; }
                            v.ACode = e.A;
                            int at = e.A - 24;
                            v.ADelta = Math.Max(256, Math.Min(65535, (PcmDelta[at % 12] + v.Detune) >> (at / 12)));
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return true;
                        }
                        case K.Rest: v.AKey = v.Held = false; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie; return true;
                        case K.Inst: v.ASample = e.A; break;
                        case K.V: v.V = e.A; break;
                        case K.VRel: v.V = (v.V + e.A) & 255; break;
                        case K.Pan: v.Pan = e.A; break;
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
                    bool keyed = held >= 0 && (held & 0x80) != 0, hit = v.RHit && (v.RMask >> i & 1) != 0;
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
                v.RHit = false; v.RDump = 0;
            }

            // ---- ADPB: a sample of the #pcm bank on wave channel 23, as the #opl4 converter plays the K part ----
            void AdvanceAdpcm(Voice v)
            {
                int c = Opl4Converter.AdpcmChannel, held = wave[0x68 + c];
                bool keyed = held >= 0 && (held & 0x80) != 0;
                if (v.AStart)
                {
                    Opl4Converter.RamWave w = song.waves[v.ASample];
                    // v as the K part's driver writes it (250 and over is 0); the level is that of the
                    // YM2608's ADPCM against its FM, less what the wave was stored louder by.
                    int level = v.V >= 250 ? 0 : v.V;
                    double need = level == 0 ? -99 : Opl4Converter.WaveShortfall - w.Gain / 100.0 + 20 * Math.Log10(level / 255.0);
                    Need = Math.Max(Need, need);
                    int tl = Math.Max(0, Math.Min(127, (int)Math.Round((-need + 3 * headroom) / 0.375)));
                    if (keyed) Write(0x68 + c, held & 0x7F);
                    // 55,467 Hz x delta-N / 65,536 (times the wave's own rate when it was made shorter).
                    double r = OpnRate * v.ADelta / 65536 / 44100.0 * w.Rate; int oct = 0;
                    while (r >= 2) { r /= 2; oct++; }
                    while (r < 1) { r *= 2; oct--; }
                    int fn = (int)Math.Round((r - 1) * 1024);
                    if (fn == 1024) { fn = 0; oct++; }
                    Write(0x38 + c, ((oct + 1) & 15) << 4 | fn >> 7); Write(0x20 + c, (fn & 127) << 1 | 1);
                    int number = Opl4Converter.FirstRamWave + v.ASample;
                    if (channelWave[c] != number) { Write(0x08 + c, number & 255, true); channelWave[c] = number; }
                    Write(0x50 + c, tl << 1 | 1);
                    Write(0x68 + c, 0x80 | (level == 0 ? 8 : WavePan(v.Pan)), true);
                }
                // The key off: silent at once, as the YM2608's ADPCM stops.
                else if (!v.AKey && keyed) { Write(0x50 + c, 0xFF); Write(0x68 + c, 0x08); }
                v.AStart = false;
            }

            // ---- an OP3 row's channel, tick by tick ----
            // A note that starts: the key off if it is on, the voice if the channel holds another, the
            // pitch, the key on. v and p are written when they change, also while a note sounds.
            void AdvanceFm(Voice v, int tick)
            {
                int n = v.T.Channel, bank = n < 6 ? n / 3 : (n - 6) / 3, c = n < 6 ? n % 3 : 6 + (n - 6) % 3;
                int b0 = fm[bank << 8 | 0xB0 + c];
                if ((v.FmStart || !v.FmKey) && b0 >= 0 && (b0 & 0x20) != 0) Fm(bank, 0xB0 + c, b0 & ~0x20);
                if (v.FmStart && (v.Loaded != v.Patch || v.LoadedOw != v.Ow))
                {
                    Patch p = v.Loaded = v.Patch; v.LoadedOw = v.Ow;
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
                        Fm(bank, 0x20 + slot, op[7] << 7 | op[8] << 6 | op[9] << 5 | op[10] << 4 | op[6]);
                        if (!p.Carriers.Contains(k)) Fm(bank, 0x40 + slot, op[5] << 6 | op[4]);
                        Fm(bank, 0x60 + slot, op[0] << 4 | op[1]);
                        Fm(bank, 0x80 + slot, op[3] << 4 | op[2]);
                        Fm(bank, 0xE0 + slot, v.Ow != null ? v.Ow[k] : op[11]);
                    }
                }
                if (v.Loaded != null)
                {
                    // v: the carriers' total levels down by the steps of the YM2608's FM parts (0.75 dB), to 63 at most.
                    Patch p = v.Loaded; int down = FmVolume[v.V] - 2;
                    foreach (int k in p.Carriers)
                        Fm(bank, 0x40 + SlotOf[c + (k >> 1) * 3] + (k & 1) * 3, p.Op[k][5] << 6 | Math.Min(63, p.Op[k][4] + down));
                    int pan = ((v.Pan & 2) != 0 ? 0x10 : 0) | ((v.Pan & 1) != 0 ? 0x20 : 0);       // p1 right, p2 left
                    Fm(bank, 0xC0 + c, pan | p.Fb << 1 | (p.Alg & 1));
                    if (p.Ops == 4) Fm(bank, 0xC0 + c + 3, pan | (p.Alg >> 1 & 1));
                    Fm(bank, 0xA0 + c, v.FmF & 255);
                    Fm(bank, 0xB0 + c, (v.FmKey ? 0x20 : 0) | v.FmBlock << 2 | v.FmF >> 8);
                }
                v.FmStart = false;
            }

            // The pitch a YM2608 FM row plays the note at with D (o1c is the row's lowest: block 0 of
            // MUCOM88's table), as the OPL's block and the largest F-number that fits its 10 bits.
            void FmPitch(int note, int detune, out int f, out int block)
            {
                int at = note - 24, octave = at >= 0 ? at / 12 : -((11 - at) / 12);
                double hz = Math.Max(1, OpnFnum[at - octave * 12] + detune) * Math.Pow(2, octave) * OpnRate / (1 << 21);
                for (block = 0; ; block++)
                {
                    f = (int)Math.Round(hz * (1 << (20 - block)) / OplRate);
                    if (f < 1024) break;
                    if (block == 7) { f = 1023; FmHigh++; break; }
                }
                if (f < 1) { f = 1; FmLow++; }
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
                    foreach (Tone t in v.Tones) if (v.Tones.Length == 1) t.PanBase = now; else if (!t.Silent) t.PanBase += now - v.PanSlide.Last;
                    v.PanSlide.Last = now;
                    if (v.PanSlide.Over(tick)) v.PanSlide = null;
                }
                Sound[] kept = v.Ring != null ? new Sound[v.Tones.Length] : null;
                for (int i = 0; i < v.Tones.Length; i++)
                {
                    Tone t = v.Tones[i];
                    if (t.Zone == null) continue;
                    if (t.Releasing && t.Ve.ReleaseDone) KeyOff(t, tick, t.OffTick);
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
                        Tl = Math.Max(0, Math.Min(127, t.BaseTl + t.Zone.Tl + (t.Ve != null ? VeTl[t.Ve.Value] : 0) + 8 * headroom)),
                        Pan = Math.Max(-8, Math.Min(7, t.Pe != null ? t.Pe.Value : t.PanBase)) & 15,
                        // What ?VE and a slide write clock by clock is not smoothed by the chip (6.9 (10)).
                        Direct = t.Start || t.Ve != null || sliding || v.Ld == 1 || (v.Ld == Unset && v.Ins != null && v.Ins.Direct),
                    };
                    t.Out = s; t.Start = false;
                    Apply(t.Channel, s);
                    if (kept != null) { s.Mute = t.Mute; kept[i] = s; }     // ?ES0: not for the echo
                    // The tick passes.
                    if (t.Key) t.Age = Math.Min(t.Age + 1, 256);
                    if (!t.Silent)
                    {
                        if (!double.IsInfinity(t.Left)) t.Left -= t.Rate * period;
                        if (!t.Key) t.RelLeft -= period;
                        // Silent by the next tick: the wave has played to its end, or the release has run out.
                        if (t.Left <= 0 || (!t.Key && t.RelLeft <= 0)) { t.Silent = true; t.EndedTick = tick + 1; }
                    }
                }
                if (v.Ring != null) v.Ring[tick % v.Ring.Length] = kept;
            }

            void Echo(Voice v, int tick)
            {
                Sound[] from = tick >= v.Delay ? v.Source.Ring[(tick - v.Delay) % v.Source.Ring.Length] : null;
                Sound[] kept = v.Ring != null ? new Sound[v.T.Poly] : null;
                for (int i = 0; from != null && i < from.Length; i++)
                {
                    Sound s = from[i];
                    s.Tl = Math.Min(127, s.Tl + v.Atten);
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
                    if (channelWave[c] != s.Wave)
                    {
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

            void Envelope(int c, in Sound s)
            {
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
            byte[] samples = Opl4Mub.SampleBlock(waves, Opl4Mub.WaveBits(tagText), out int eight);
            if (samples.Length > 0x200000)
                throw new Refused(-1, -1, $"The waves take {(samples.Length + 1023) / 1024} KB of the OPL4's RAM; a song has 2,048 KB.");
            byte[] file = Opl4Mub.Assemble(new Opl4Mub.Parts
            {
                Ticks = ticks, LoopTick = loopTick, EndTicks = 1, Restore = restore,
                Tags = tagText, Samples = samples, Headroom = headroom,
                Chips = (HasFm ? 1 : 0) | (tracks.Any(t => !t.Fm) ? 2 : 0) | (Other?.Chips ?? 0), WaveCount = waves.Count,
                Flags = (tracks.Any(t => t.Rhythm) ? 4 : 0) | (Other != null && Other.SccPlus && (Other.Chips & 0x20) != 0 ? 8 : 0),
                Adpcm = Other?.Adpcm, Extended = Other != null && ((Other.Chips & 0x18) != 0 || Other.Adpcm.Length > 0),
            }, out Opl4Mub.Stats st, out string error);
            if (file == null) throw new Refused(-1, -1, error ?? "The stream could not be written.");
            Load(out int over, out double heaviest, out int heaviestTick, out int itsWrites, out int itsNumbers, out int itsFm);
            if (over > 0)
                Warn(-1, -1, $"{over} tick(s) hold more writes than an MSX (Z80, 3.58 MHz) is estimated to get through before the next tick: the heaviest, tick {heaviestTick}, about {heaviest:0}% of a tick ({(itsFm > 0 ? itsFm + " FM writes, " : "")}{itsWrites} wave writes, {itsNumbers} of them wave numbers).");
            if (fmHigh > 0) Warn(-1, -1, $"{fmHigh} note(s) of the OP3 rows are higher than the OPL plays (block 7, F-number 1023): they play at its highest pitch.");
            if (fmLow > 0) Warn(-1, -1, $"{fmLow} note(s) of the OP3 rows are lower than the OPL plays (F-number 1): they play at its lowest pitch.");
            if (highNotes > 0) Warn(-1, -1, $"{highNotes} note(s) are higher than the OPL4 can play their wav (octave register over 7): they play at the highest pitch it has.");
            if (lowNotes > 0) Warn(-1, -1, $"{lowNotes} note(s) are lower than the OPL4 can play their wav (octave register under -7): they play at the lowest pitch it has.");
            Result.Mub = file;
            Result.Info = $"msPs: {file.Length} bytes (stream {st.Stream} in {st.Segments} segment(s), samples {samples.Length}, tags {file.Length - 64 - st.Stream - samples.Length - (Other?.Adpcm.Length ?? 0)}); "
                + $"{st.TotalTicks} ticks, {st.Frames} frames ({st.Different} different), {st.References} references (depth {st.Deepest}), "
                + $"most writes in a tick {st.MaxWrites}, first tick {st.FirstTick}; {(HasFm ? $"OP3 rows {tracks.Count(t => t.Fm) + compatRows.Count}{(compatRows.Count > 0 ? $" ({compatRows.Count} with YM2608 voices)" : "")}, " : "")}WAV rows {tracks.Count(t => t.Plain)}{(tracks.Any(t => t.Rhythm) ? ", RHTM" : "")}{(tracks.Any(t => t.Adpcm) ? ", ADPB" : "")}, notes {notes}, RAM waves {waves.Count}"
                + (eight > 0 ? $" ({eight} in 8 bits)" : "")
                + (Other != null ? "; other chips: " + string.Join(", ", new[] { (8, "YM2608"), (0x10, "MSX-MUSIC"), (4, "PSG"), (0x20, Other.SccPlus ? "SCC+" : "SCC") }.Where(x => (Other.Chips & x.Item1) != 0).Select(x => x.Item2).DefaultIfEmpty("none"))
                    + $" ({Other.Writes} writes" + (Other.Adpcm.Length > 0 ? $", ADPCM RAM {Other.Adpcm.Length} bytes" : "") + (Other.Loop >= 0 ? $", repeat every {Other.Period} ticks from {Other.Loop}" : ", end") + ")" : "")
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
                int writes = 0, numbers = 0, fmWrites = 0; double cost = 264;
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
                cost += numbers * 1013 + (t.Period > 0 ? 211 : 0) + (t.Out.Count > 0 ? 614 : 0);
                double share = cost / (period * Z80Clock) * 100;
                if (share > 100) over++;
                if (share > heaviest) { heaviest = share; heaviestTick = k; itsWrites = writes; itsNumbers = numbers; itsFm = fmWrites; }
            }
        }
    }

    // ---- the MML of a row ----------------------------------------------------------------------
    sealed class Parser
    {
        readonly Song song; readonly List<Ch> s; readonly Track t; int i;
        int octave = 6, length = 24, clock = 128, shift, shift2, offset;    // as MUCOM88's compiler starts a part
        int lastNote = -1, commands; bool polySet;
        int mask; bool relMode, panMode;        // RHTM: the drums @ chose; vm1, pm1 (mucomDotNET)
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
        bool Number(out int n, bool sign = false)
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
            n = minus ? -(int)v : (int)v; i = at;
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
            t.Events.Add(e);
            return e;
        }

        // The {commands} of a #opl4wav line: what an instrument brings with it.
        public void Block()
        {
            for (Blanks(); i < s.Count; Blanks())
            {
                char c = s[i].C;
                if (c == '?') { Question(block: true); continue; }
                if (c == 'p' || c == 'q' || c == 'D') { Command(); continue; }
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
        }

        static readonly int[] Semis = { 9, 11, 0, 2, 4, 5, 7 };

        // One command at s[i]. False: the row stops here (!).
        bool Command()
        {
            int at = i; char c = s[i].C;
            if (c >= 'a' && c <= 'g')
            {
                i++;
                int semi = Semis[c - 'a'];
                while (i < s.Count && (s[i].C == '+' || s[i].C == '#' || s[i].C == '-')) semi += s[i++].C == '-' ? -1 : 1;
                int note = 12 * (octave + 1) + semi + shift + shift2;
                if (note < 0 || note > 127) throw Bad(at, "The note is outside what a row can play (with K and k).");
                if (t.Adpcm && (note < 24 || note >= 24 + 96)) throw Bad(at, "The note is outside what ADPB can play (o1c to o8b, with K and k).");
                Ev e = Add(K.Note, at, note); e.A2 = Length(at);
                lastNote = note;
                return true;
            }
            switch (c)
            {
                case 'r': { i++; Ev e = Add(K.Rest, at); e.A2 = Length(at); return true; }
                case '&':
                    i++;
                    if (t.Events.Count == 0 || t.Events[^1].Kind is not (K.Note or K.Rest)) throw Bad(at, "& follows a note.");
                    t.Events[^1].Tie = true;
                    return true;
                case '^':
                {
                    // More length for the note before it; after a rest, the last note's pitch tied on (as MUCOM88).
                    i++;
                    int n = Length(at);
                    if (t.Events.Count == 0 || t.Events[^1].Kind is not (K.Note or K.Rest) || lastNote < 0) throw Bad(at, "^ follows a note.");
                    if (t.Events[^1].Kind == K.Note) t.Events[^1].A2 += n;
                    else { t.Events[^1].Tie = true; Ev e = Add(K.Note, at, lastNote); e.A2 = n; }
                    return true;
                }
                case 'l':
                    i++;
                    if (!(i < s.Count && (s[i].C == '%' || Digit(i)))) throw Bad(at, "l needs a length.");
                    length = Length(at);
                    return true;
                case 'o': i++; octave = Need("o", 1, 8); return true;
                case '>': i++; if (++octave > 8) throw Bad(at, "> goes above octave 8."); return true;
                case '<': i++; if (--octave < 1) throw Bad(at, "< goes below octave 1."); return true;
                case 'C': i++; clock = Need("C", 1, 255); return true;
                case 'K': i++; shift = Need("K", -128, 127, true); return true;
                case 'k': i++; shift2 = Need("k", -128, 127, true); return true;
                case 't': i++; Add(K.Tempo, at, Need("t", 0, 255)); return true;
                case 'T':
                {
                    // MUCOM88's own arithmetic (muc88.cs SETTMP), bytes and all.
                    i++;
                    int n = Need("T", 1, 255);
                    int per = clock / 4 * n;
                    if (per == 0) throw Bad(at, "T cannot be worked out with this C.");
                    Add(K.Tempo, at, (byte)((25600 - 346 * (byte)(60000 / per + 1)) / 100));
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
                    int n = (Need("v", 0, 255) + offset + 4) & 255;
                    if (n >= 250 || n < 4) song.Warn(s[at].Row, s[at].Col, $"{t.Name}: this v is silent or nearly so, as on the K part (4 and V are added to it, and of what comes of that 250 to 255 is 0 and 256 on starts again from 0): v245 is the loudest.");
                    Add(K.V, at, n);
                    return true;
                }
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
                        if (n < 1 || n > 6) throw Bad(at, $"p (after pm1) is 1 to 3, not {n}.");
                        if (n > 3) throw Bad(at, "p4 to p6 (automatic pan) are not supported yet.");
                        for (int k = 0; k < 6; k++) if ((mask >> k & 1) != 0) Add(K.Pan, at, n << 4 | k);
                        return true;
                    }
                    // MUCOM88's: p$PD, P 1 right, 2 left, 3 both; D 0 BD, 1 SD, 2 TOP, 3 HH, 4 TOM, 5 RIM.
                    if ((n >> 4) is >= 4 and <= 6) throw Bad(at, "p$4x to p$6x (automatic pan) are not supported yet.");
                    if ((n >> 4) < 1 || (n >> 4) > 3 || (n & 15) > 5)
                        throw Bad(at, $"p on RHTM is p$PD: P 1 (right), 2 (left) or 3 (both), D the drum, 0 (BD) to 5 (RIM); not ${n:X} (after pm1, p1 to p3 pans the drums @ chose).");
                    Add(K.Pan, at, n);
                    return true;
                }
                case 'p' when t.Adpcm:
                {
                    i++;
                    int n = Need("p", 0, 6);
                    if (n > 3) throw Bad(at, "p4 to p6 (automatic pan) are not supported yet.");
                    Add(K.Pan, at, n);
                    return true;
                }
                case '@' when t.Rhythm:
                    i++;
                    mask = Need("@", 0, 63);
                    Add(K.Inst, at, mask);
                    return true;
                case '@' when t.Adpcm:
                {
                    i++;
                    int n = Need("@", 1, 32);
                    int w = song.BankWave(n, s[at].Row, s[at].Col);
                    if (w < 0) throw Bad(at, $"@{n}: the #pcm bank has no sample {n}.");
                    Add(K.Inst, at, w);
                    return true;
                }
                // The K part's D: added to its delta-N (19,074 to 35,829 from c to b in octave 1).
                case 'D' when t.Adpcm: i++; Add(K.D, at, Need("D", -32768, 32767, true)); return true;
                case 'D' when t.Rhythm: throw Bad(at, "D is not a command of the RHTM row.");
                case '?' when t.Rhythm || t.Adpcm:
                    throw Bad(at, $"? commands are those of the WAV rows: {t.Name} takes the commands of the {(t.Rhythm ? "G" : "K")} part.");
                case ')': case '(':
                {
                    i++;
                    int n = Digit(i) ? Need(c.ToString(), 0, 15) : 1;
                    Add(K.VRel, at, c == ')' ? n : -n);
                    return true;
                }
                case 'p':
                {
                    i++;
                    int n = Need("p", 0, 6);
                    if (n > 3) throw Bad(at, "p4 to p6 (automatic pan) are not supported yet.");
                    Add(K.Pan, at, t.Fm ? n : PanOf[n]);
                    return true;
                }
                case 'D':
                    i++;
                    // An OP3 row's D is the YM2608 FM rows': added to their F-number (618 to 1,167 from c to b).
                    Add(K.D, at, t.Fm ? Need("D", -600, 600, true) : Need("D (cents)", -1200, 1200, true));
                    return true;
                case '@' when t.Fm:
                {
                    i++;
                    int n = Need("@", 0, 255);
                    Patch p = song.PatchOf(n) ?? throw Bad(at, $"@{n}: there is no OPL voice {n} (@{n}:{{...}} in the song or in the #opl3voice file).");
                    if (p.Opna) throw Bad(at, $"@{n} is a YM2608 voice (38 values): those are not supported on OP3 rows yet; an OPL voice has 26 or 50 values.");
                    if (p.Ops == 4 && t.Channel >= 6) throw Bad(at, $"@{n} is a voice of 4 operators: {t.Name} is a channel of 2 (OP3A to OP3F take it).");
                    Add(K.Inst, at, n);
                    return true;
                }
                case '@':
                {
                    i++;
                    int n = Need("@", 1, 128);
                    if (!song.HasInstrument(n)) throw Bad(at, $"@{n}: there is no #opl4wav {n}.");
                    Add(K.Inst, at, n);
                    return true;
                }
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
                case '?': Question(block: false); return true;
            }
            string later = c switch
            {
                'M' => "M (the software LFO)", '{' or '}' => "{ } (portamento)", 'E' => "E (the software envelope)", 'y' => "y (register writes)",
                'J' => "J", 's' => "s", '\\' => "\\", ':' => ":", 'x' => "x", '_' => "_", '\'' => "' (memo)", 'P' when i + 1 < s.Count && s[i + 1].C is 'O' or 'C' => "PO and PC",
                _ => null,
            };
            if (t.Fm && later == null) later = c switch { 'H' => "H (the hardware LFO)", 'S' => "S", 'R' => "R (reverb)", _ => null };
            if (t.Fm && c == 'E') later = null;
            if (t.Rhythm || t.Adpcm)
            {
                // What the G and K parts take besides: not looked into for these rows yet.
                later ??= c switch { 'H' => "H", 'S' => "S", 'R' => "R", 'P' => "P", 'w' => "w", _ => null };
                if (later != null) throw Bad(at, $"{later} is not supported on the {t.Name} row yet.");
                throw Bad(at, $"'{c}' is not a command.");
            }
            if (later != null) throw Bad(at, $"{later} is not supported on {t.Kind} rows yet.");
            if (c is 'H' or 'S' or 'R' or 'P' or 'w' or 'E') throw Bad(at, $"{c} is not a command of the {(t.Fm ? "OP3" : "WAV")} rows.");
            throw Bad(at, $"'{c}' is not a command.");
        }

        static readonly string[] Later = { };

        // ",n" after a command's first number: the clocks of a slide, and the like.
        bool Comma()
        {
            int at = i;
            while (at < s.Count && (s[at].C == ' ' || s[at].C == '\t')) at++;
            if (at >= s.Count || s[at].C != ',') return false;
            i = at + 1;
            return true;
        }

        void Question(bool block)
        {
            int at = i;
            if (i + 2 >= s.Count) throw Bad(at, "? is followed by a command's two letters.");
            string name = s[i + 1].C.ToString() + s[i + 2].C;
            i += 3;
            if (t.Fm)
            {
                if (name != "OW")
                    throw Bad(at, name is "TL" or "VS" or "PA" or "HE" or "VE" or "KE" or "PE" or "KT" or "QF" or "QR" or "LD" or "ES" or "PY" or "EC" or "LS" or "LV" or "LA" or "RV" or "WT" or "GM"
                        ? $"?{name} is a command of the WAV rows." : $"?{name} is not a command of the OP3 rows (they have ?OW).");
                // ?OWw1,w2[,w3,w4]: the operators' waveforms, until the next @.
                List<int> w = new() { Need("?OW", 0, 7) };
                while (Comma()) w.Add(Need("?OW", 0, 7));
                if (w.Count != 2 && w.Count != 4) throw Bad(at, $"?OW takes 2 or 4 waveforms (one for each operator of the voice), not {w.Count}.");
                Add(K.Ow, at).He = w.ToArray();
                return;
            }
            if (block && name is not ("PA" or "HE" or "VE" or "KE" or "PE" or "KT" or "QF" or "LS" or "LV" or "LA" or "RV"))
                throw Bad(at, name == "TL" ? "#opl4wav: ?TL cannot be written in the {commands} (the volume argument is the instrument's level)."
                    : $"#opl4wav: ?{name} cannot be written in the {{commands}} (they take p, q, D, ?PA, ?HE, ?LS, ?LV, ?LA, ?RV, ?VE, ?KE, ?PE, ?KT and ?QF).");
            if (t.EchoOf != 0) throw Bad(at, "An echo row (?EC) holds nothing else.");
            switch (name)
            {
                case "TL":
                {
                    int n = Need("?TL", 0, 127);
                    if (Comma()) Add(K.TlSlide, at, n).A2 = Need("?TL's clocks", 1, 65535); else Add(K.Tl, at, n);
                    return;
                }
                case "VS":
                {
                    // v by its other name; with clocks, a slide to it.
                    int n = Math.Max(0, Math.Min(15, Need("?VS", 0, 15) + offset));
                    if (Comma()) Add(K.VSlide, at, n).A2 = Need("?VS's clocks", 1, 65535); else Add(K.V, at, n);
                    return;
                }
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
                    int n = Need("?" + name, 0, name == "KT" ? 15 : 255);
                    if (i < s.Count && s[i].C == '=') throw Bad(at, $"?{name}{n}={{...}} is written on a row of its own, from the row's first column.");
                    if (!song.HasTable(name, n)) throw Bad(at, $"?{name}{n}: there is no ?{name}{n}={{...}}.");
                    Ev e = Add(kind, at, n);
                    if (name == "KT" && Comma()) e.A2 = Need("?KT's first note", 0, 103);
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
                    t.EchoOf = row;
                    return;
                }
            }
            if (Later.Contains(name)) throw Bad(at, $"?{name} is not supported yet.");
            if (name == "OW") throw Bad(at, "?OW is a command of the OP3 rows.");
            throw Bad(at, $"?{name} is not a command of the WAV rows.");
        }
    }
}
