using System.Text;
using System.Text.RegularExpressions;

namespace MucPlayground;

// OPL4 MML (docs/OPL4_MML.TXT), stage 1: songs written on the WAV rows.
//
//   WAVA-WAVX   the OPL4's 24 wave channels, one row each (WAVA is channel 0)
//   #opl4wav    number, name, file, volume[, base note[, range]] [{commands}]: a wav file as
//               instrument `number` (several lines of one number: a wav for each range of notes)
//
// The rows are compiled here, not by mucomDotNET's compiler: their notes become register writes
// tick by tick, and those go into a stream MUB (msPs, Opl4Stream.cs) with the wavs as its sample
// block. The compile-time commands follow MUCOM88's (the driver's tick rules are those of its FM
// parts, music2.cs FMSUB):
//
//   c d e f g a b r, + # -, lengths (4, %n, dots), l o > < C K k & ^ [ / ]n L *n ! | ;
//   t T (tempo), q, v ( ) V, p, D (cents), @n, ?TLn, ?PAn, ?HEar,d1r,dl,d2r,rc,rr and ?HE-
//
// What the rest of the document describes (other rows, the other ? commands, M, { }, E, y, J,
// pages, ROM tones, .fui files) is refused with a message that names it.
//
// A value a register already holds is not written again, and a wave number is written only when
// the channel plays another wave than before (8.5 of the document).
public static class Opl4Mml
{
    public const string Code = "OPL4";
    public const int DefaultTimerB = 225;       // a song without t or T, as MucoMSX's
    const int MaxTicks = 1_000_000, MaxMacroDepth = 8;

    static readonly Regex AnyRow = new(@"^[ \t]*(WAV[A-X]+|OP3[A-L]+|RHTM|ADPB)[0-9]*[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex WavRow = new(@"^([ \t]*WAV)([A-X]+)([0-9]*)[ \t]", RegexOptions.CultureInvariant);
    static readonly Regex OwnTag = new(@"^#(opl4wav|opl3voice)(?![A-Za-z0-9_])", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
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
        public int Rate;                        // of the file
        public int Unity = -1;                  // the smpl chunk's note, -1 when it has none
    }

    sealed class Zone
    {
        public Sample Sample;
        public int Tl;                          // from the volume argument, 0.375 dB steps
        public int Base, Low = 0, High = 127;
        public int Row;
    }

    sealed class Instrument
    {
        public List<Zone> Zones = new();
        public List<Ev> Block;                  // its {commands}
        public int BlockRow;
    }

    // ---- what a row is compiled into -------------------------------------------------------------
    enum K { Note, Rest, V, VRel, Tl, Pan, Q, D, Inst, He, Tempo, LoopStart, LoopBreak, LoopEnd }

    sealed class Ev
    {
        public K Kind; public int A, A2; public bool Tie; public int[] He; public int Jump; public int Row, Col;
    }

    sealed class Track
    {
        public int Channel; public string Name = "";
        public List<Ev> Events = new();
        public int LoopAt = -1;                 // the event L stands before
    }

    static readonly int[] FmVolume = { 0x2A, 0x28, 0x25, 0x22, 0x20, 0x1D, 0x1A, 0x18, 0x15, 0x12, 0x10, 0x0D, 0x0A, 0x08, 0x05, 0x02 };
    // v as the YM2608's FM parts have it (0.75 dB a step of their table), v15 at total level 0.
    static int VolumeTl(int v) => (FmVolume[Math.Max(0, Math.Min(15, v))] - 2) * 2;
    static readonly int[] PanOf = { 8, 7, 9, 0 };          // p0-p3: off, right, left, both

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

        void Warn(int row, int col, string text) => Result.Warnings.Add(new(row, col, text, Code));
        public bool HasInstrument(int number) => instruments.ContainsKey(number);

        // ---- the source ----------------------------------------------------------------------------
        public void Read(byte[] source)
        {
            // One character a byte, so columns are the editor's for ASCII text; names are read as Shift-JIS.
            string[] lines = Encoding.Latin1.GetString(source).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            Dictionary<char, List<Ch>> rows = new();
            List<(int row, string text)> tags = new();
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
                        macros[number] = body;
                        continue;
                    }
                    Match own = OwnTag.Match(line);
                    if (own.Success)
                    {
                        if (own.Groups[1].Value.ToLowerInvariant() == "opl3voice")
                            throw new Refused(row, 1, "#opl3voice (the OP3 rows) is not supported yet: this version compiles the WAV rows.");
                        tags.Add((row, MucEngine.ShiftJis.GetString(Encoding.Latin1.GetBytes(line.Substring(own.Length)))));
                    }
                    continue;
                }
                Match m = WavRow.Match(line);
                if (m.Success)
                {
                    if (m.Groups[3].Length > 0)
                        throw new Refused(row, m.Groups[1].Length + m.Groups[2].Length + 1, "Pages (a digit after the row name) are not supported on WAV rows yet.");
                    string text = Uncommented(line);
                    foreach (char name in m.Groups[2].Value)
                    {
                        if (!rows.TryGetValue(name, out List<Ch> list)) rows[name] = list = new List<Ch>();
                        for (int c = m.Length; c < text.Length; c++) list.Add(new Ch { C = text[c], Row = row, Col = c + 1 });
                        list.Add(new Ch { C = ' ', Row = row, Col = text.Length + 1 });
                    }
                    continue;
                }
                if (AnyRow.IsMatch(line))
                    throw new Refused(row, 1, $"{line.TrimStart().Substring(0, line.TrimStart().StartsWith("OP3") ? 3 : 4)} rows are not supported yet: this version compiles the WAV rows.");
                string trimmed = line.TrimStart(' ', '\t');
                if (trimmed.Length == 0 || trimmed[0] == ';' || line[0] == ' ' || line[0] == '\t') continue;
                throw new Refused(row, 1, "A song with WAV rows cannot have rows of other chips yet: this version compiles songs written on WAV rows only.");
            }
            foreach (var (row, text) in tags) ReadInstrument(row, text);
            foreach (var (number, ins) in instruments) CheckZones(number, ins);
            foreach (char name in rows.Keys.Order())
            {
                Track t = new() { Channel = name - 'A', Name = "WAV" + name };
                new Parser(this, Expand(rows[name], 0), t).Row();
                tracks.Add(t);
            }
            if (tracks.Count == 0) throw new Refused(1, 1, "The song has no WAV rows.");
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
            if (f[2].EndsWith(".fui", StringComparison.OrdinalIgnoreCase)) throw new Refused(row, 1, "#opl4wav: Furnace instrument files (.fui) are not supported yet; give a wav file.");
            if (!int.TryParse(f[3], out int volume) || volume < 0 || volume > 100) throw new Refused(row, 1, "#opl4wav: the volume is 0 to 100.");
            Sample sample = Load(row, f[2]);
            Zone zone = new() { Sample = sample, Row = row, Base = sample.Unity >= 0 ? sample.Unity : 60 };
            zone.Tl = volume == 0 ? 127 : Math.Min(127, (int)Math.Round(-20 * Math.Log10(volume / 100.0) / 0.375));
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
            if (blockText != null)
            {
                if (ins.Block != null) throw new Refused(row, 1, $"#opl4wav {number}: the {{commands}} are written on one of its lines only (row {ins.BlockRow} has them).");
                List<Ch> chars = new();
                // (Columns are not the row's: the line was read as Shift-JIS up to the brace.)
                foreach (char c in blockText) chars.Add(new Ch { C = c, Row = row, Col = 1 });
                Track t = new();
                new Parser(this, chars, t).Block();
                ins.Block = t.Events; ins.BlockRow = row;
            }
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
            Sample made = new() { Wave = waves.Count - 1, Rate = rate, Unity = unity };
            samples[name] = made;
            return made;
        }

        // ---- running the rows ---------------------------------------------------------------------
        sealed class Voice
        {
            public Track T; public int Pc, Counter;
            public Dictionary<int, int> Left = new();       // LoopEnd event -> passes left
            public bool Ended, KeyOn, TieIn, TieOut;
            public int Note = -1;
            public Instrument Ins; public Zone Zone;
            public int V = 15, Tl = -1;                     // Tl >= 0: ?TL was written after v
            public int Pan = 0, Detune, Q;                  // the row's own
            public int InsPan = -1, InsDetune = int.MinValue, InsQ = -1;    // the instrument's {commands}, until a row command or the next @
            public int[] He, InsHe;
            public int FirstLoop = -1, LoopLength = -1, Wraps, EndTick;

            public string Key()
            {
                StringBuilder b = new();
                b.Append(Pc).Append(',').Append(Counter).Append(',').Append(Ended ? 1 : 0).Append(KeyOn ? 1 : 0).Append(TieIn ? 1 : 0).Append(TieOut ? 1 : 0)
                    .Append(',').Append(Note).Append(',').Append(Ins == null ? -1 : Ins.GetHashCode()).Append(',').Append(Zone == null ? -1 : Zone.GetHashCode())
                    .Append(',').Append(V).Append(',').Append(Tl).Append(',').Append(Pan).Append(',').Append(Detune).Append(',').Append(Q)
                    .Append(',').Append(InsPan).Append(',').Append(InsDetune).Append(',').Append(InsQ)
                    .Append(',').Append(He == null ? "-" : string.Join('.', He)).Append(',').Append(InsHe == null ? "-" : string.Join('.', InsHe));
                foreach (var (k, v) in Left.OrderBy(x => x.Key)) b.Append(';').Append(k).Append('=').Append(v);
                return b.ToString();
            }
        }

        List<Opl4Converter.Tick> ticks; int loopTick = -1; List<int> restore = new();
        int notes, highNotes, lowNotes;

        // The song is played twice: once to learn where each row repeats, then for the stream.
        public void Run()
        {
            Pass first = new(this);
            first.Play(-1, 0, out _, out _);
            notes = first.Notes; highNotes = first.High; lowNotes = first.Low;
            if (first.Loop < 0) { ticks = first.Ticks; return; }
            Pass second = new(this);
            ticks = second.Play(first.Loop, first.Period, out loopTick, out restore);
            notes = second.Notes; highNotes = second.High; lowNotes = second.Low;
            if (!second.Settled)
                Warn(-1, -1, "The rows do not come back to the same volumes, pans and instruments when the song repeats: the stream repeats what was played, with the registers put back.");
        }

        sealed class Pass
        {
            readonly Song song;
            readonly int[] wave = new int[256];             // the wave part's registers, -1: not written
            readonly int[] channelWave = new int[24];
            List<int> o;
            public List<Opl4Converter.Tick> Ticks = new();
            public int Loop = -1; public long Period;
            public int Notes, High, Low; public bool Settled = true;
            int timerB = DefaultTimerB; bool tempoSet;

            public Pass(Song s) { song = s; Array.Fill(wave, -1); Array.Fill(channelWave, -1); }

            void Write(int reg, int val, bool force = false)
            {
                if (!force && wave[reg] == val) return;
                wave[reg] = val; o.Add(Opl4Converter.PortWave << 16 | reg << 8 | val);
            }

            string State(List<Voice> voices) => timerB + "|" + string.Join(',', wave) + "|" + string.Join(',', channelWave) + "|" + string.Join('|', voices.Select(v => v.Key()));

            // loop < 0: until every row has ended or every repeating row has repeated once (Loop and
            // Period then say where the song as a whole repeats). Otherwise: up to the end of the
            // first repeat that starts as the one before it started.
            public List<Opl4Converter.Tick> Play(int loop, long period, out int loopTick, out List<int> restore)
            {
                loopTick = -1; restore = new();
                List<Voice> voices = song.tracks.Select(t => new Voice { T = t }).ToList();
                string before = null; int[] regsBefore = null; int start = loop, tries = 0;
                for (int tick = 0; ; tick++)
                {
                    if (tick >= MaxTicks) throw new Refused(-1, -1, $"The song runs over {MaxTicks} ticks without ending or repeating as a whole.");
                    if (loop >= 0 && tick == start)
                    {
                        before = State(voices); regsBefore = (int[])wave.Clone();
                    }
                    if (loop >= 0 && tick == start + period)
                    {
                        string now = State(voices);
                        if (now == before) { loopTick = start; return Ticks; }
                        if (++tries == 3)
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
                            return Ticks;
                        }
                        start += (int)period; before = now; regsBefore = (int[])wave.Clone();
                    }
                    Opl4Converter.Tick t = new(); o = t.Out;
                    if (tick == 0)
                    {
                        // The wave part on (NEW2), waves 384-511 read from the RAM's headers, both mixes at 0 dB.
                        o.Add(Opl4Converter.PortFm1 << 16 | 0x05 << 8 | 0x03);
                        Write(0x02, 0x10); Write(0xF8, 0x00); Write(0xF9, 0x00);
                    }
                    tempoSet = false;
                    foreach (Voice v in voices) Step(v, tick);
                    if (tick == 0 || tempoSet || (loop >= 0 && tick == start)) t.Period = (256 - timerB) * Opl4Converter.TimerBUnit;
                    Ticks.Add(t);
                    if (voices.All(v => v.Ended)) return Ticks;
                    if (loop < 0 && voices.All(v => v.Ended || v.LoopLength > 0))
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

            // One tick of a row, as MUCOM88's driver counts (music2.cs FMSUB): the length runs down;
            // at 0 the next note is read, and at q or less the key goes off unless a tie follows.
            void Step(Voice v, int tick)
            {
                if (v.Ended) return;
                if (v.Counter > 0) v.Counter--;
                if (v.Counter == 0) Fetch(v, tick);
                else if (v.KeyOn && v.Counter <= Q(v) && !v.TieOut) KeyOff(v);
            }

            static int Q(Voice v) => v.InsQ >= 0 ? v.InsQ : v.Q;
            static int Pan(Voice v) => v.InsPan >= 0 ? v.InsPan : v.Pan;
            static int Detune(Voice v) => v.InsDetune != int.MinValue ? v.InsDetune : v.Detune;

            void KeyOff(Voice v)
            {
                Write(0x68 + v.T.Channel, Pan(v));
                v.KeyOn = false;
            }

            void Fetch(Voice v, int tick)
            {
                int c = v.T.Channel; bool wrapped = false;
                while (true)
                {
                    if (v.Pc >= v.T.Events.Count)
                    {
                        if (v.T.LoopAt < 0 || wrapped || v.T.LoopAt >= v.T.Events.Count)
                        {
                            // The row is over (or its repeat holds no note or rest).
                            if (v.KeyOn) KeyOff(v);
                            v.Ended = true; v.EndTick = tick; return;
                        }
                        if (v.Wraps++ == 0) v.LoopLength = tick - v.FirstLoop;
                        v.Pc = v.T.LoopAt; wrapped = true;
                    }
                    if (v.Pc == v.T.LoopAt && v.FirstLoop < 0) v.FirstLoop = tick;
                    Ev e = v.T.Events[v.Pc++];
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
                            if (v.Ins == null) throw new Refused(e.Row, e.Col, $"{v.T.Name} plays a note before an instrument is chosen (@n of #opl4wav).");
                            bool tied = v.TieIn;
                            if (!tied)
                            {
                                // A new note: its wave, then what the wave number does not bring, then the key.
                                if (v.KeyOn) KeyOff(v);
                                v.Zone = ZoneFor(v.Ins, e.A);
                                Pitch(v, e.A);
                                int number = Opl4Converter.FirstRamWave + v.Zone.Sample.Wave;
                                if (channelWave[c] != number)
                                {
                                    // The chip reads the wave's header: its envelope registers now hold the header's values.
                                    Write(0x08 + c, number & 255, true);
                                    channelWave[c] = number;
                                    byte[] env = song.waves[v.Zone.Sample.Wave].Env;
                                    wave[0x80 + c] = env[0]; wave[0x98 + c] = env[1]; wave[0xB0 + c] = env[2]; wave[0xC8 + c] = env[3]; wave[0xE0 + c] = env[4];
                                }
                                Envelope(v);
                                Level(v, direct: true);
                                Write(0x68 + c, 0x80 | Pan(v), true);
                                v.KeyOn = true; Notes++;
                            }
                            else
                            {
                                // After &: the pitch moves and the key stays as it is (the wave too).
                                if (v.Zone == null) v.Zone = ZoneFor(v.Ins, e.A);
                                Pitch(v, e.A);
                                Envelope(v);
                                Level(v, direct: false);
                                Write(0x68 + c, (v.KeyOn ? 0x80 : 0) | Pan(v));
                            }
                            v.Note = e.A; v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        }
                        case K.Rest:
                            wrapped = false;
                            if (v.KeyOn) KeyOff(v);
                            if (v.Zone != null) { Level(v, direct: false); Write(0x68 + c, Pan(v)); }
                            v.Counter = e.A2; v.TieOut = v.TieIn = e.Tie;
                            return;
                        case K.V: v.V = e.A; v.Tl = -1; break;
                        case K.VRel: v.V = Math.Max(0, Math.Min(15, v.V + e.A)); v.Tl = -1; break;
                        case K.Tl: v.Tl = e.A; break;
                        case K.Pan: v.Pan = e.A; v.InsPan = -1; break;
                        case K.Q: v.Q = e.A; v.InsQ = -1; break;
                        case K.D: v.Detune = e.A; v.InsDetune = int.MinValue; break;
                        case K.He: v.He = e.He; break;       // null: ?HE-
                        case K.Inst:
                            // What the instrument before brought, and a ?HE of the row, end here (6.9 (12)).
                            v.Ins = song.instruments[e.A];
                            v.InsPan = -1; v.InsDetune = int.MinValue; v.InsQ = -1; v.InsHe = null; v.He = null;
                            if (v.Ins.Block != null)
                                foreach (Ev b in v.Ins.Block)
                                    switch (b.Kind)
                                    {
                                        case K.Pan: v.InsPan = b.A; break;
                                        case K.Q: v.InsQ = b.A; break;
                                        case K.D: v.InsDetune = b.A; break;
                                        case K.He: v.InsHe = b.He; break;
                                    }
                            break;
                    }
                }
            }

            // The wave plays at 22,050 Hz x 2^octave x (1024 + F-Number) / 1024 (octave 1, F-Number 0
            // is 44,100 Hz); D is in cents.
            void Pitch(Voice v, int note)
            {
                Zone z = v.Zone;
                double r = z.Sample.Rate * Math.Pow(2, (note - z.Base + Detune(v) / 100.0) / 12) / 44100.0;
                int oct = 0;
                while (r >= 2) { r /= 2; oct++; }
                while (r < 1) { r *= 2; oct--; }
                int fn = (int)Math.Round((r - 1) * 1024);
                if (fn == 1024) { fn = 0; oct++; }
                oct++;
                if (oct > 7) { oct = 7; fn = 1023; High++; }
                if (oct < -7) { oct = -7; fn = 0; Low++; }
                int c = v.T.Channel;
                Write(0x38 + c, (oct & 15) << 4 | fn >> 7);
                Write(0x20 + c, (fn & 127) << 1 | 1);
            }

            void Envelope(Voice v)
            {
                int[] he = v.He ?? v.InsHe;
                int c = v.T.Channel;
                byte[] env = song.waves[v.Zone.Sample.Wave].Env;
                Write(0x98 + c, he != null ? he[0] << 4 | he[1] : env[1]);
                Write(0xB0 + c, he != null ? he[2] << 4 | he[3] : env[2]);
                Write(0xC8 + c, he != null ? he[4] << 4 | he[5] : env[3]);
            }

            // A note starts at its level at once (level direct); a level that changes while a note
            // sounds is moved to by the chip.
            void Level(Voice v, bool direct)
            {
                int tl = Math.Min(127, (v.Tl >= 0 ? v.Tl : VolumeTl(v.V)) + v.Zone.Tl);
                int c = v.T.Channel, reg = 0x50 + c;
                if (!direct && wave[reg] >= 0 && wave[reg] >> 1 == tl) return;
                Write(reg, tl << 1 | (direct ? 1 : 0));
            }
        }

        // ---- the stream MUB ---------------------------------------------------------------------
        public void Write(byte[] source)
        {
            byte[] samples = Opl4Mub.SampleBlock(waves, 0, out int eight);
            if (samples.Length > 0x200000)
                throw new Refused(-1, -1, $"The wav files take {(samples.Length + 1023) / 1024} KB of the OPL4's RAM; a song has 2,048 KB.");
            byte[] file = Opl4Mub.Assemble(new Opl4Mub.Parts
            {
                Ticks = ticks, LoopTick = loopTick, EndTicks = 1, Restore = restore,
                Tags = MDPlayer.MucoNative.MucoMsxMubWriter.HeaderText(source), Samples = samples,
                Chips = 2, WaveCount = waves.Count,
            }, out Opl4Mub.Stats st, out string error);
            if (file == null) throw new Refused(-1, -1, error ?? "The stream could not be written.");
            if (highNotes > 0) Warn(-1, -1, $"{highNotes} note(s) are higher than the OPL4 can play their wav (octave register over 7): they play at the highest pitch it has.");
            if (lowNotes > 0) Warn(-1, -1, $"{lowNotes} note(s) are lower than the OPL4 can play their wav (octave register under -7): they play at the lowest pitch it has.");
            Result.Mub = file;
            Result.Info = $"msPs: {file.Length} bytes (stream {st.Stream} in {st.Segments} segment(s), samples {samples.Length}, tags {file.Length - 64 - st.Stream - samples.Length}); "
                + $"{st.TotalTicks} ticks, {st.Frames} frames ({st.Different} different), {st.References} references (depth {st.Deepest}), "
                + $"most writes in a tick {st.MaxWrites}, first tick {st.FirstTick}; WAV rows {tracks.Count}, notes {notes}, RAM waves {waves.Count}"
                + (eight > 0 ? $" ({eight} in 8 bits)" : "")
                + (st.LoopTick >= 0 ? $"; repeats from tick {st.LoopTick}" + (restore.Count > 0 ? $" ({restore.Count} writes to get back)" : "") : "; ends");
        }
    }

    // ---- the MML of a row ----------------------------------------------------------------------
    sealed class Parser
    {
        readonly Song song; readonly List<Ch> s; readonly Track t; int i;
        int octave = 6, length = 24, clock = 128, shift, shift2, offset;    // as MUCOM88's compiler starts a part
        int lastNote = -1;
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
                if (!Command()) break;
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
                case 'v': i++; Add(K.V, at, Math.Max(0, Math.Min(15, Need("v", 0, 15) + offset))); return true;
                case 'V': i++; offset = Need("V", -15, 15, true); return true;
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
                    Add(K.Pan, at, PanOf[n]);
                    return true;
                }
                case 'D': i++; Add(K.D, at, Need("D (cents)", -1200, 1200, true)); return true;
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
            if (later != null) throw Bad(at, $"{later} is not supported on WAV rows yet.");
            if (c is 'H' or 'S' or 'R' or 'P' or 'w') throw Bad(at, $"{c} is not a command of the WAV rows.");
            throw Bad(at, $"'{c}' is not a command.");
        }

        static readonly string[] Later = { "VE", "KE", "PE", "VS", "KT", "QF", "QR", "PY", "EC", "ES", "LD", "LS", "LV", "LA", "RV", "WT", "GM" };

        void Question(bool block)
        {
            int at = i;
            if (i + 2 >= s.Count) throw Bad(at, "? is followed by a command's two letters.");
            string name = s[i + 1].C.ToString() + s[i + 2].C;
            i += 3;
            switch (name)
            {
                case "TL":
                    if (block) throw Bad(at, "#opl4wav: ?TL cannot be written in the {commands} (the volume argument is the instrument's level).");
                    Add(K.Tl, at, Need("?TL", 0, 127));
                    if (i < s.Count && s[i].C == ',') throw Bad(i, "?TL with clocks (a slide) is not supported yet.");
                    return;
                case "PA":
                {
                    int n = Need("?PA", -7, 7, true);
                    if (i < s.Count && s[i].C == ',') throw Bad(i, "?PA with clocks (a slide) is not supported yet.");
                    Add(K.Pan, at, n >= 0 ? n : 16 + n);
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
            }
            if (Later.Contains(name)) throw Bad(at, $"?{name} is not supported yet.");
            if (name == "OW") throw Bad(at, "?OW is a command of the OP3 rows.");
            throw Bad(at, $"?{name} is not a command of the WAV rows.");
        }
    }
}
