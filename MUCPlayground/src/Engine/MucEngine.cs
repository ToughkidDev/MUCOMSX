// MUCPlayground engine: compile MUC source and render it to PCM, entirely in memory.
//
// This is a trimmed copy of MDPlayer4Mac's MUC/MUB path (macos/MDPlayerCore/MusicEngine.cs
// LoadMub and Driver/MUCOM/MucomDotNET.cs). The compiler, MUCOM88 driver, MSX helpers and
// MDSound chip emulators are MDPlayer4Mac's own; what is left out here is the desktop
// player's UI bookkeeping (channel masks, LEDs, piano roll, real-chip output, fades), none
// of which changes the samples when it is idle.
using System.Reflection;
using System.Text;
using MDPlayer.Driver.MUCOM;
using MDPlayer.MucoNative;
using mucomDotNET.Common;
using musicDriverInterface;

namespace MucPlayground;

// Code is the compiler's message id (E0498, W0408 ...) when it could be identified.
public sealed record CompileMessage(int Row, int Col, string Text, string Code = "");

public sealed class CompileResult
{
    public byte[] Mub;
    // The compiler's own output, which still carries each byte's source position. For
    // MUCOMSX native MSX songs (an msPb container) it is rebuilt by MsxTrace when asked
    // for, and null when the positions could not be recovered.
    internal MmlDatum[] Data;
    public List<CompileMessage> Errors = new();
    public List<CompileMessage> Warnings = new();
    public bool Ok => Mub != null && Errors.Count == 0;
    public string Info = "";            // an OPL4 MML song: what the stream MUB holds
    // An OPL4 MML song: where its OP3, WAV, RHTM and ADPB rows are in the text at each tick of the
    // stream (groups of tick, row number, row, column, columns), for MucPlayer.Trace.
    public int[] Positions;
    public Opl4Facts Opl4;              // an OPL4 MML song: what the page says about its stream
}

// What the compiler found out about an OPL4 MML song, for the page to say in its own words.
public sealed class Opl4Facts
{
    public int Bytes, Ticks, LoopTick = -1, Notes;
    public int Heaviest, HeaviestTick, Over;        // the heaviest tick: % of a tick on a Z80 (an estimate), which tick; ticks over 100%
    public int Moved, MovedTicks;                   // updates of sounding WAV notes moved to the next tick, and from how many ticks
    public int FmMix = -1;                          // RHTM or ADPB: the FM part mixed down by this many dB (-1: neither row)
    public double FmShort;                          // and how many dB the loudest of them is still short of the YM2608's balance
    public List<(string row, string source, int clocks, double ms, bool firstTempo)> Echoes = new();    // ?EC rows
    // A repeat with no sound in it was taken as an end: 1 the song's own rows (L followed by rests only), 2 the rows of
    // the other chips, 3 both (0: neither)
    public int SilentEnd;
    // The YM2608's ADPCM block: its bytes (0: none), the bytes of the whole bank (0: the block is the whole bank), and
    // whether the whole bank was kept because the addresses of the K part's samples could not be followed
    public int Adpcm, AdpcmWhole; public bool AdpcmNotFollowed;
    public List<(string table, int instrument)> InPlace = new();    // tables of the song ("VE3") played in place of the package's by an instrument of the package
}

public static class MucEngine
{
    public const uint SampleRate = 44100;
    public const uint OpnaClock = 7_987_200;
    public const uint OpnbClock = 8_000_000;
    public const uint OpmClock = 3_579_545;

    static bool encodingsRegistered;
    static string loadedLanguage;

    // Shift-JIS and compiler messages need one-time setup in the browser. Calling again with
    // another language ("en" or "ja") reloads the compiler's messages.
    public static void Initialize(string language = null)
    {
        if (!encodingsRegistered)
        {
            Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
            encodingsRegistered = true;
        }
        language = language == "ja" ? "ja" : language == null && loadedLanguage != null ? loadedLanguage : "en";
        if (language == loadedLanguage) return;
        string name = language == "ja" ? "lang/mucomDotNETmessage.ja-JP.txt" : "lang/mucomDotNETmessage.txt";
        using Stream s = Resource(name) ?? Resource("lang/mucomDotNETmessage.txt");
        if (s != null)
        {
            using StreamReader r = new(s, Encoding.UTF8);
            msg.MakeMessageDic(r.ReadToEnd().Split('\n').Select(l => l.TrimEnd('\r')).ToArray());
        }
        loadedLanguage = language;
    }

    public static Encoding ShiftJis => Encoding.GetEncoding(932);

    // The compiler reports message text only. Recover its id by matching the text against
    // the message templates, so the page can explain each one in detail.
    static List<(string Code, System.Text.RegularExpressions.Regex Pattern, int Length)> templates;
    static readonly System.Text.RegularExpressions.Regex Position =
        new(@"^\[(?:row|行):\s*-?\d+\s*(?:column|桁):\s*-?\d+\]\s*", System.Text.RegularExpressions.RegexOptions.Compiled);

    public static string IdentifyCode(string text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        if (templates == null)
        {
            templates = new();
            foreach (string name in new[] { "lang/mucomDotNETmessage.txt", "lang/mucomDotNETmessage.ja-JP.txt" })
            {
                using Stream s = Resource(name);
                if (s == null) continue;
                using StreamReader r = new(s, Encoding.UTF8);
                foreach (string raw in r.ReadToEnd().Split('\n'))
                {
                    string line = raw.TrimEnd('\r');
                    int eq = line.IndexOf('=');
                    if (eq < 5 || !(line[0] == 'E' || line[0] == 'W') || !char.IsDigit(line[1])) continue;
                    string code = line[..eq], template = line[(eq + 1)..].Replace("\\r", "\r").Replace("\\n", "\n").Trim();
                    if (code is "E0300" or "E0000" || template.Length == 0) continue;
                    string pattern = "^" + System.Text.RegularExpressions.Regex.Escape(template).Replace("\\{", "{");
                    pattern = System.Text.RegularExpressions.Regex.Replace(pattern, @"\{\d+\}", "(.*?)") + "$";
                    templates.Add((code, new(pattern, System.Text.RegularExpressions.RegexOptions.Singleline), template.Length));
                }
            }
            templates.Sort((a, b) => b.Length.CompareTo(a.Length));   // most specific first
        }
        string body = Position.Replace(text, "").Trim();
        foreach (var t in templates)
            if (t.Pattern.IsMatch(body)) return t.Code;
        // a message with a detail after it: "... definition file. (@68: the voice file has @0 to @67)"
        var detail = System.Text.RegularExpressions.Regex.Match(body, @"^(.*\S)\s+\(@\d+: [^()]*\)$", System.Text.RegularExpressions.RegexOptions.Singleline);
        if (detail.Success)
            foreach (var t in templates)
                if (t.Pattern.IsMatch(detail.Groups[1].Value)) return t.Code;
        return "";
    }

    static Stream Resource(string name)
        => typeof(MucEngine).Assembly.GetManifestResourceStream(name);

    // The OPL4's sample ROM (yrw801.rom) the page keeps (opl4-rom.js), or null: for songs
    // that play the OPL4's ROM tones. Not part of the engine (it is Yamaha's); set from outside.
    public static byte[] Opl4Rom { get; set; }

    // The YM2608 emulator asks for 2608_BD.WAV etc. by name.
    public static Stream OpenRhythm(string name)
    {
        string wanted = "rhythm/" + Path.GetFileName(name ?? "");
        string match = typeof(MucEngine).Assembly.GetManifestResourceNames()
            .FirstOrDefault(n => string.Equals(n, wanted, StringComparison.OrdinalIgnoreCase));
        return match == null ? null : Resource(match);
    }

    // The part of a MUC text that is the song: without the mark some editors put at its start (BOM),
    // to the end-of-file character (1Ah) of a file saved on an MSX. Compile takes the same part.
    public static string SongText(string text)
    {
        text ??= "";
        int start = text.StartsWith('\uFEFF') ? 1 : text.StartsWith("\u00EF\u00BB\u00BF", StringComparison.Ordinal) ? 3 : 0, end = text.IndexOf('\x1A', start);
        return start == 0 && end < 0 ? text : text.Substring(start, (end < 0 ? text.Length : end) - start);
    }

    static byte[] Written(byte[] source, ICollection<int> joined)
        => joined == null || joined.Count == 0 ? source : Encoding.Latin1.GetBytes(string.Join('\n', Encoding.Latin1.GetString(source).Split('\n').Select((row, i) => joined.Contains(i + 1) ? "" : row)));

    // Same framing and normalization as MDPlayer4Mac's MucomDotNET.CompileMuc.
    // joined: rows of a text made for this compiler (Opl4Mml.TextFor) that hold a macro written over
    // several: MucoMSX's limit of 1023 bytes a row is for rows as they are written.
    public static CompileResult Compile(byte[] source, Func<string, Stream> openFile, bool traceMsx = false, ICollection<int> joined = null)
    {
        Initialize();
        CompileResult result = new();
        if (source != null)
        {
            int start = source.AsSpan().StartsWith(new byte[] { 0xef, 0xbb, 0xbf }) ? 3 : 0;
            int eof = Array.IndexOf(source, (byte)0x1a, start);
            int end = eof < 0 ? source.Length : eof;
            if (start != 0 || end != source.Length) source = source.AsSpan(start, end - start).ToArray();
        }
        if (source == null || source.Length == 0)
        {
            result.Errors.Add(new(-1, -1, "MUC source is empty."));
            return result;
        }

        try
        {
            // #mucomsx (docs/MUCOMSX_TAG_SPEC.TXT): the song's MUB is saved as the stream of its own
            // chips (NativeStream.cs). It is one stream or the other, so not with #opl4, and an OPL4
            // MML song already is a stream of its own kind.
            string whole = Encoding.Latin1.GetString(source);
            int nativeRow = NativeStream.TagRow(whole);
            if (nativeRow > 0 && Opl4Mub.HasTag(whole)) { result.Errors.Add(new(nativeRow, 1, "#opl4 and #mucomsx cannot be used together.")); return result; }
            if (nativeRow > 0 && Opl4Mml.IsSong(whole)) { result.Errors.Add(new(nativeRow, 1, "#mucomsx cannot be used in a song with OP3, WAV, RHTM or ADPB rows, #opl4wav or #opl4wavs (an OPL4 MML song).")); return result; }
            bool mml = Opl4Mml.IsSong(whole); int bitsRow = mml || Opl4Mub.HasTag(whole) ? Opl4Mub.BadBits(whole) : 0;
            void Bits() { if (bitsRow > 0) result.Warnings.Add(new(bitsRow, 1, "#opl4bits is 8, 12 or auto: the bits are chosen for each sample, as without it.")); }
            if (!mml) Bits();
            // OPL4 MML (docs/OPL4_MML.TXT): a song with WAV rows or #opl4wav is compiled here, into
            // a stream MUB (msPs), which is what plays.
            if (mml)
            {
                Opl4Mml.Compile(source, openFile, result);
                Bits();
                return result;
            }
            // MUCOMSX: MSX parts with the chip extension commands (?EP, ?WD, PSGS …) become a
            // packed msPb0103–010A score, older native MSX songs an msPb0100–0102 one; both
            // through MDPlayer4Mac's native core, as MDPlayer4Mac compiles them.
            bool packed = MsxMusicalCompiler.HasExtensions(Encoding.Latin1.GetString(source));
            if (packed || MsxMucCompiler.IsNativeSource(source))
            {
                result.Mub = NativeMucCompiler.Compile(source, openFile, "song.muc");
                if (result.Mub == null) result.Errors.Add(new(-1, -1, "MUCOMSX native MSX compilation failed."));
                else
                {
                    if (traceMsx && !MsxMubProfile.Parse(result.Mub).IsPacked)
                        result.Data = MsxTrace.Build(source, result.Mub, openFile);
                }
                return result;
            }

            // As MDPlayer4Mac's MucomDotNET.CompileMuc does (0.3.0, 0.3.2), following MucoMSX:
            // a source MucoMSX refuses before compiling (a #pcm tag naming a file that is not
            // there, a row over 1023 bytes, macros nested more than eight deep) is refused
            // with its code and message.
            string refused = MucoMsxSourceRules.CheckPcm(source, openFile) ?? MucoMsxSourceRules.CheckRows(Written(source, joined))
                ?? MucoMsxSourceRules.CheckMacroDepth(source);
            if (refused != null)
            {
                result.Errors.Add(Refusal(refused));
                return result;
            }
            // The MUB is MucoMSX's (MucomCompileMode): a classic score as a MUCOM88 v1.7 MUB8
            // played in classic mode, an extended one as muPb in mucomDotNET mode.
            byte[] mub = MucomCompileMode.Compile(source, openFile, out string modeError);
            bool classic = MucoMsxMubWriter.IsMub8(mub);
            // The driver data with each byte's source position, compiled in the same mode. The
            // mode tag goes after the score (tags are read from any row), so rows keep their
            // numbers for the messages and the playing marks.
            byte[] normalized = NormalizeTrackDeclarationIndentation(source);
            if (classic) normalized = normalized.Concat(Encoding.ASCII.GetBytes("\r\n#driver mucom88\r\n")).ToArray();
            // The same #pcm rules as the MUB (0.3.2): without a #pcm tag the compiler's default
            // PCM file is not opened; a #pcm tag without a name opens MUCOMPCM.BIN.
            Func<string, Stream> pcmFiles = MucoMsxSourceRules.PcmAsset(source, openFile);
            MmlDatum[] Run()
            {
                mucomDotNET.Compiler.Compiler compiler = new();
                compiler.Init();
                using MemoryStream input = new(normalized, writable: false);
                MmlDatum[] output = compiler.Compile(input, pcmFiles);
                CompilerInfo info = compiler.GetCompilerInfo();
                if (info?.warningList != null)
                    foreach (var w in info.warningList) result.Warnings.Add(new(w.Item1, w.Item2, w.Item3, IdentifyCode(w.Item3)));
                if (info?.errorList != null)
                    foreach (var e in info.errorList) result.Errors.Add(new(e.Item1, e.Item2, e.Item3, IdentifyCode(e.Item3)));
                return output;
            }
            // A score without t/T plays at MucoMSX's default Timer-B (225), as its MUB does.
            int[] tempo = { -1 };
            MmlDatum[] compiled = classic ? mucomDotNET.Compiler.Muc88.CaptureTempo(tempo, Run)
                : mucomDotNET.Compiler.Muc88.CompileMucoMsxExtended(Run, tempo);
            if (mub == null && result.Errors.Count == 0)
                result.Errors.Add(string.IsNullOrEmpty(modeError) ? new(-1, -1, "MUCOM88 compilation failed.") : Refusal(modeError));
            if (result.Errors.Count == 0)
            {
                result.Mub = mub;
                if (compiled != null)
                {
                    result.Data = compiled.Select(d => d ?? new MmlDatum(0)).ToArray();
                    OpnaLayout.AlignTrace(result);
                }
            }
        }
        catch (Exception ex)
        {
            // (MucoMSX's refusals from the native MSX compiler come as exceptions: code 9, 16 …)
            result.Mub = null;
            result.Errors.Add(Refusal(ex.Message));
        }
        return result;
    }

    // Some failures (a crash on l0, an unexpected character) come with no position at all.
    // Find the first line that triggers the same message by compiling the song with every
    // later line blanked, binary-searching on how many lines are kept. Returns the 1-based
    // line, or 0 if the failure cannot be reproduced that way.
    public static int LocateFailure(string text, string message, Func<string, Stream> openFile)
    {
        string[] lines = (text ?? "").Split('\n');
        bool Fails(int kept)
        {
            string partial = string.Join("\n", lines.Select((l, i) => i < kept ? l : ""));
            return Compile(ShiftJis.GetBytes(partial), openFile).Errors.Any(e => e.Text == message);
        }
        if (lines.Length == 0 || !Fails(lines.Length)) return 0;
        int lo = 1, hi = lines.Length;
        while (lo < hi)
        {
            int mid = (lo + hi) / 2;
            if (Fails(mid)) hi = mid; else lo = mid + 1;
        }
        return lo;
    }

    // MDPlayer4Mac's own: the upstream compiler only recognizes track labels in column zero
    // and splits lines on CRLF, and a portamento length written after the brace ({ce}4) is
    // moved after the first note. Line count is preserved, so compiler row numbers still
    // point at the editor's lines.
    // "Error line 3 (code 19): PCM file in #pcm tag not found\n> #pcm X.BIN" (MucoMsxSourceRules)
    // as a message on that row, with the code as MucoMSX numbers it.
    // "Error, line unknown (code 20): K part needs a #pcm tag" has no row.
    // MucoMSX's code 9 has no line and one text for every error of the MSX grammar; the compiler
    // puts the reason it found on the next row, from MDPlayer4Mac v0.3.7 with the row as written
    // when it knows it ("line 72: PSGS: …"). That reason follows the message, and its row is the
    // message's place. (The rows after other codes are the source row MucoMSX shows: not repeated.)
    static CompileMessage Refusal(string text)
    {
        var m = System.Text.RegularExpressions.Regex.Match(text, @"^Error,? line (\d+|unknown) \(code (\d+)\): ([^\n]*)(?:\n(.*))?",
            System.Text.RegularExpressions.RegexOptions.Singleline);
        if (!m.Success) return new(-1, -1, text);
        int row = int.TryParse(m.Groups[1].Value, out int r) ? r : -1;
        string message = m.Groups[3].Value, reason = m.Groups[4].Success ? m.Groups[4].Value.Trim() : "";
        if (m.Groups[2].Value == "9" && reason.Length > 0)
        {
            var at = System.Text.RegularExpressions.Regex.Match(reason, @"^line (\d+): (.*)$", System.Text.RegularExpressions.RegexOptions.Singleline);
            if (at.Success && row < 0) { row = int.Parse(at.Groups[1].Value); reason = at.Groups[2].Value; }
            message += ": " + reason.Replace('\n', ' ');
        }
        return new(row, row > 0 ? 1 : -1, message, "MSX" + m.Groups[2].Value);
    }

    internal static byte[] NormalizeTrackDeclarationIndentation(byte[] source)
        => MucSourceNormalization.NormalizeTrackDeclarationIndentation(source);

    public static bool IsMub(byte[] data)
        => data?.Length >= 4
            && ((data[0] == 'M' && data[1] == 'U' && (data[2] == 'C' || data[2] == 'B') && data[3] == '8')
                || (data[0] == 'm' && (data[1] == 'u' || data[1] == 's') && data[2] == 'P' && data[3] == 'b'));
}

// One playing song. Mirrors MusicEngine.LoadMub + MucomDotNET.init/oneFrameProc.
public sealed class MucPlayer
{
    MDSound.MDSound mds;
    mucomDotNET.Driver.Driver driver;
    MsxMubProfile msx;
    MsxSoundMapper mapper;
    NativeMucomSession native;   // a packed msPb0103–010A score: MDPlayer4Mac's native core plays it
    // The per-channel oscilloscope (ChannelScope.cs): its channels are found when playback
    // starts; their samples are kept while ScopeOn.
    ChannelScope scope;
    public bool ScopeOn { get; set; }
    public string[] ScopeNames => scope?.Probes.Select((p) => p.Name).ToArray() ?? Array.Empty<string>();
    public string[] ScopeChips => scope?.Probes.Select((p) => p.Chip).ToArray() ?? Array.Empty<string>();
    public short[] TakeScope(out long frame) { if (scope == null) { frame = -1; return Array.Empty<short>(); } return scope.Take(out frame); }
    // The algorithm of each YM2608 FM channel, from $B0–$B2 (which operators the scope sums).
    readonly int[][] opnaAlgo = { new int[6], new int[6] };
    MDSound.emu2413 opllChip;
    MDSound.ay8910 psgChip;
    MDSound.K051649 sccChip;
    PackedMusicPlayer packed;    // its sequencer, for the song position (ticks)
    long packedTicks = -1;
    static readonly FieldInfo NativePacked = typeof(NativeMucomSession).GetField("packed", BindingFlags.NonPublic | BindingFlags.Instance);
    static readonly FieldInfo NativeThreshold = typeof(NativeMucomSession).GetField("packedThreshold", BindingFlags.NonPublic | BindingFlags.Instance);
    int packedThreshold = mucomDotNET.Driver.MsxRawTimer.TickSamples(198);      // (the player's own start)
    long frame;
    VgmWriter vgm;          // only while exporting
    double speedDue;        // driver steps owed (Speed per output sample)

    // The channel view's per-channel faders (ChannelMixer): applied to what the emulators
    // get; the chip log and VGM export keep the song's own values.
    public readonly ChannelMixer Mixer = new();
    readonly Dictionary<(ChannelMixer.Chip, int, int), int> faders = new();
    // A fader: for the song's own chips, and for the chips a #opl4 stream sounds on.
    public void SetChannelVolume(ChannelMixer.Chip chip, int id, int channel, int volume)
    {
        faders[(chip, id, channel)] = volume;
        Mixer.SetVolume(chip, id, channel, volume);
        opl4?.Mixer.SetVolume(chip, id, channel, volume);
    }

    // Playback speed (0.25–2): the driver's timers run this many steps per output sample,
    // so the tempo changes and the pitch does not. Exports always run at 1.
    public double Speed { get; set; } = 1;

    // Where each channel is in the source, as the driver plays it: flat groups of
    // frame, channel key, row, column, length. Only changes are recorded. A packed score
    // has no source positions; it reports its tick count instead, as frame, -1, tick, 0, 0
    // (the page finds the notes at that tick in the text).
    public readonly List<int> Trace = new();
    readonly Dictionary<int, long> lastPosition = new();

    // Every chip write while playing, for the page's channel view: pairs of frame and
    // VGM command << 24 | port << 16 | address << 8 | value (port is only used for SCC).
    // Not kept while exporting.
    public readonly List<int> ChipLog = new();

    // The emulators' live output levels for MDPlayer4Mac's OPNA/OPNB meters, sampled while
    // rendering: groups of frame, VGM command of the chip (0x56 YM2608, 0x58 YM2610), chip
    // id, key mask (rhythm or ADPCM-A), then the left and right levels of sources 1-4
    // (FM, SSG, rhythm / ADPCM-A, ADPCM / ADPCM-B).
    public readonly List<int> VisLog = new();
    MDSound.ym2608 opna;
    MDSound.ym2610 opnb;
    readonly List<(int Command, int Id)> visChips = new();

    public bool Stopped { get; private set; }
    // A MUCOMSX song (msPb): its second chip's parts are MSXA.., the third's SCCA..
    public bool Msx => msx != null || opl4Msx;
    bool opl4Msx;               // an OPL4 MML song with rows of the MSX's chips (their places have the keys 1000 and 2000)
    public string Error { get; private set; } = "";
    // Not an error (MucoMSX's MUBPLAY): a MUB without embedded PCM whose #pcm file is not
    // there plays without its ADPCM part.
    public string Notice => string.IsNullOrEmpty(driver?.MissingPcmFile) ? "" : driver.MissingPcmFile;
    public string Chips { get; private set; } = "";
    // The chips in VGM terms for the channel view: "type:id:clock" joined by ';'.
    public string ChipList { get; private set; } = "";
    public string Title { get; private set; } = "";
    public string Composer { get; private set; } = "";
    public int LoopCount => opl4 != null && driver == null && native == null ? opl4.Loops : native != null ? (int)Math.Min(int.MaxValue, native.LoopCounter)
        : driver == null ? 0 : Math.Max(0, driver.GetNowLoopCounter());

    // Plays a fresh compile. With trace on, the driver is given the compiler's own data
    // (identical bytes) so it can report source positions in Trace.
    // opl4: a #opl4 song. It sounds as its stream MUB does, on an OPL4, the PSG and an SCC, while
    // the driver runs beside it for the source positions. source: the MUC (Shift-JIS), for the
    // tags a packed MUB does not carry (#opl4bits).
    public bool Start(CompileResult compiled, Func<string, Stream> openFile, bool trace = true, bool opl4 = false, byte[] source = null)
    {
        byte[] mub = compiled.Mub;
        opl4Positions = trace ? compiled.Positions : null;
        try { if (!Start(mub, openFile, trace ? compiled.Data : null)) return false; }
        finally { opl4Positions = null; }
        return !opl4 || StartOpl4(mub, openFile, source);
    }

    public bool Start(byte[] mub, Func<string, Stream> openFile) => Start(mub, openFile, null);

    // ---- #opl4 ---------------------------------------------------------------------------------
    // The stream being played (Opl4Play.cs): alone (a .mub that is a stream), or beside the song's
    // own driver, whose chips then stay silent.
    Opl4Playback opl4;
    public bool Opl4 => opl4 != null;
    // It plays drum tones of the OPL4's ROM, and there is none (MucEngine.Opl4Rom).
    public bool Opl4RomMissing => opl4 != null && opl4.RomTones && !opl4.HasRom;
    public bool Opl4RomTones => opl4 != null && opl4.RomTones;

    bool StartOpl4(byte[] mub, Func<string, Stream> openFile, byte[] source)
    {
        byte[] stream = Opl4Mub.Build(mub, openFile, Opl4Seconds, out string error, out _, out Opl4Mub.Timeline timeline, source);
        if (stream == null) { Fail(error ?? "#opl4: the song cannot be converted."); return false; }
        return UseOpl4(stream, timeline);
    }

    // How much of a #opl4 song that neither repeats nor ends is converted to be played.
    const int Opl4Seconds = 1800;

    int[] opl4Positions;        // of the stream being started (an OPL4 MML song compiled from its text)

    bool UseOpl4(byte[] stream, Opl4Mub.Timeline timeline)
    {
        Opl4Playback p;
        try { p = Opl4Playback.Open(stream, timeline, out string error, opl4Positions); if (p == null) { Fail(error); return false; } }
        catch (Exception e) { Fail(e.Message); return false; }
        opl4 = p;
        opl4Msx = false;
        for (int k = 1; opl4Positions != null && k < opl4Positions.Length; k += 5) if (opl4Positions[k] is >= 1000 and < 3000 or -1) { opl4Msx = true; break; }
        // The rows' places in the text, as the driver's are reported (Track).
        p.Mark = (key, row, col, length) => { Trace.Add((int)frame); Trace.Add(key); Trace.Add(row); Trace.Add(col); Trace.Add(length); };
        foreach (var ((chip, id, channel), volume) in faders) p.Mixer.SetVolume(chip, id, channel, volume);
        try { ChipLevels.Apply(p.Mds); } catch { }   // chip-levels.js, as for a VGM file
        // The channel view and the oscilloscope show the chips that sound.
        ChipLog.Clear();
        p.Log = (command, port, address, value) => { if (vgm == null) { ChipLog.Add((int)frame); ChipLog.Add(command << 24 | (port & 0xff) << 16 | (address & 0xff) << 8 | (value & 0xff)); } };
        Chips = (driver != null || native != null ? "#opl4: " : "") + p.Chips;
        ChipList = p.ChipList;
        visChips.Clear();
        scope = new ChannelScope();
        try
        {
            if (p.Opna != null) scope.AddOpna(p.Opna, 0, p.OpnaAlgo, "");
            // The parts of the song are named as in its text; those of a stream on its own by the chip's channels.
            if (p.Opl4 != null) scope.AddOpl4(p.Opl4, 0, timeline?.Rows ?? p.MmlRows(opl4Positions));
            if (p.Opll != null) scope.AddOpll(p.Opll);
            if (p.Ay != null) scope.AddAy8910(p.Ay, 0, timeline?.SsgOnPsg == true ? new[] { "D", "E", "F" } : null);
            if (p.Scc != null) scope.AddScc(p.Scc);
        }
        catch { /* no scope for chips whose insides are not as expected */ }
        if (driver == null && native == null) { Title = p.Title; Composer = p.Composer; }
        return true;
    }

    // (tests) the times the next stream started is played on, in place of its own ticks
    public static Opl4Mub.Timeline StreamTimeline;

    bool Start(byte[] mub, Func<string, Stream> openFile, MmlDatum[] traced)
    {
        MucEngine.Initialize();
        Stopped = false;
        Error = "";
        frame = 0;
        opl4 = null;
        if (Opl4Mub.IsStream(mub))
        {
            // A #opl4 song's MUB: the register stream itself is played.
            Trace.Clear(); lastPosition.Clear(); ChipLog.Clear(); VisLog.Clear(); visChips.Clear();
            native?.Dispose();
            native = null; packed = null; driver = null; mds = null; msx = null; mapper = null;
            scope = null; opllChip = null; psgChip = null; sccChip = null;
            Opl4Mub.Timeline times = StreamTimeline; StreamTimeline = null;
            return UseOpl4(mub, times);
        }
        Trace.Clear();
        lastPosition.Clear();
        ChipLog.Clear();
        VisLog.Clear();
        visChips.Clear();
        native?.Dispose();
        native = null;
        packed = null;
        driver = null;
        scope = null; opllChip = null; psgChip = null; sccChip = null;
        if (!MucEngine.IsMub(mub)) { Fail("Not a MUB."); return false; }

        try { msx = MsxMubProfile.HasMagic(mub) ? MsxMubProfile.Parse(mub) : null; }
        catch (FormatException e) { Fail(e.Message); return false; }

        bool[] used = msx == null ? GetUsedChips(mub)
            : new[] { msx.UsesOpna || msx.SccSsg, false, false, false, false };
        MDSound.ym2608 ym2608 = opna = new();
        MDSound.ym2610 ym2610 = opnb = new();
        List<MDSound.MDSound.Chip> chips = new();
        List<string> names = new();
        if (used[0]) { chips.Add(Ym2608(ym2608, 0)); names.Add("YM2608"); }
        if (used[1]) { chips.Add(Ym2608(ym2608, 1)); names.Add("YM2608 #2"); }
        if (used[2]) { chips.Add(Ym2610(ym2610, 0)); names.Add("YM2610"); }
        if (used[3]) { chips.Add(Ym2610(ym2610, 1)); names.Add("YM2610 #2"); }
        if (used[4])
        {
            uint clock = GetOpmClock(mub);
            MDSound.ym2151 opm = new();
            chips.Add(new() { type = MDSound.MDSound.enmInstrumentType.YM2151, ID = 0, Instrument = opm,
                Update = opm.Update, Start = opm.Start, Stop = opm.Stop, Reset = opm.Reset,
                SamplingRate = clock / 64, Volume = 0, Clock = clock });
            names.Add("YM2151");
        }
        if (msx != null)
        {
            if (msx.UsesOpll)
            {
                MDSound.emu2413 opll = opllChip = new();
                chips.Add(new() { type = MDSound.MDSound.enmInstrumentType.YM2413emu, ID = 0, Instrument = opll,
                    Update = opll.Update, Start = opll.Start, Stop = opll.Stop, Reset = opll.Reset,
                    SamplingRate = MucEngine.SampleRate, Volume = 0, Clock = 3_579_545 });
                names.Add("YM2413 (MSX-MUSIC)");
            }
            if (msx.UsesPsg)
            {
                MDSound.ay8910 ay = psgChip = new();
                chips.Add(new() { type = MDSound.MDSound.enmInstrumentType.AY8910, ID = 0, Instrument = ay,
                    Update = ay.Update, Start = ay.Start, Stop = ay.Stop, Reset = ay.Reset,
                    SamplingRate = MucEngine.SampleRate, Volume = 0, Clock = 1_789_773 / 2 });
                names.Add("AY8910 (MSX PSG)");
            }
            if (msx.UsesScc)
            {
                MDSound.K051649 scc = sccChip = new();
                chips.Add(new() { type = MDSound.MDSound.enmInstrumentType.K051649, ID = 0, Instrument = scc,
                    Update = scc.Update, Start = scc.Start, Stop = scc.Stop, Reset = scc.Reset,
                    Option = new object[] { "mucom-exact-clock" },
                    SamplingRate = MucEngine.SampleRate, Volume = 0, Clock = 1_789_773 });
                names.Add(msx.UsesSccPlus ? "SCC+" : "SCC");
            }
        }
        if (chips.Count == 0 && msx?.HasOpnaSequence == true)
        {
            chips.Add(Ym2608(ym2608, 0));
            names.Add("YM2608 (timing only)");
        }
        if (chips.Count == 0) { Fail("This MUB uses no supported sound chip."); return false; }

        mds = new MDSound.MDSound(MucEngine.SampleRate, 2048, null);
        mds.Init(MucEngine.SampleRate, 2048, chips.ToArray());
        ChipLevels.Apply(mds);   // chip-levels.js
        scope = new ChannelScope();
        try
        {
            if (used[0]) scope.AddOpna(ym2608, 0, opnaAlgo[0], "");
            if (used[1]) scope.AddOpna(ym2608, 1, opnaAlgo[1], "2");
            if (opllChip != null) scope.AddOpll(opllChip);
            if (psgChip != null) scope.AddAy8910(psgChip);
            if (sccChip != null) scope.AddScc(sccChip);
        }
        catch { /* no scope for chips whose insides are not as expected */ }
        Mixer.Sink(ChannelMixer.Chip.Opna, (id, port, a, v) => mds.WriteYM2608((byte)id, (byte)port, (byte)a, (byte)v));
        Mixer.Sink(ChannelMixer.Chip.Opnb, (id, port, a, v) => mds.WriteYM2610((byte)id, (byte)port, (byte)a, (byte)v));
        Mixer.Sink(ChannelMixer.Chip.Opm, (id, port, a, v) => mds.WriteYM2151((byte)id, (byte)a, (byte)v));
        Mixer.Sink(ChannelMixer.Chip.Opll, (id, port, a, v) => mds.WriteYM2413emu((byte)id, (byte)a, (byte)v));
        Mixer.Sink(ChannelMixer.Chip.Psg, (id, port, a, v) => mds.WriteAY8910((byte)id, (byte)a, (byte)v));
        Mixer.Sink(ChannelMixer.Chip.Scc, (id, port, a, v) => { mds.WriteK051649((byte)id, port * 2, (byte)a); mds.WriteK051649((byte)id, port * 2 + 1, (byte)v); });
        Chips = string.Join(" + ", names);
        foreach (MDSound.MDSound.Chip c in chips)
        {
            if (c.type == MDSound.MDSound.enmInstrumentType.YM2608) visChips.Add((0x56, c.ID));
            if (c.type == MDSound.MDSound.enmInstrumentType.YM2610) visChips.Add((0x58, c.ID));
        }
        ChipList = string.Join(";", chips.Select(c => c.type switch
        {
            MDSound.MDSound.enmInstrumentType.YM2608 => $"YM2608:{c.ID}:{MucEngine.OpnaClock}",
            MDSound.MDSound.enmInstrumentType.YM2610 => $"YM2610:{c.ID}:{MucEngine.OpnbClock}",
            MDSound.MDSound.enmInstrumentType.YM2151 => $"YM2151:{c.ID}:{c.Clock}",
            MDSound.MDSound.enmInstrumentType.YM2413emu => $"YM2413:{c.ID}:{VgmWriter.OplClock}",
            MDSound.MDSound.enmInstrumentType.AY8910 => $"AY8910:{c.ID}:{VgmWriter.PsgClock}",
            MDSound.MDSound.enmInstrumentType.K051649 => $"K051649:{c.ID}:{VgmWriter.SccClock}",
            _ => "",
        }).Where(t => t != ""));
        if (vgm != null)
        {
            foreach (MDSound.MDSound.Chip c in chips)
            {
                switch (c.type)
                {
                    case MDSound.MDSound.enmInstrumentType.YM2608: vgm.Ym2608 = MucEngine.OpnaClock; vgm.SecondYm2608 |= c.ID == 1; break;
                    case MDSound.MDSound.enmInstrumentType.YM2610: vgm.Ym2610 = MucEngine.OpnbClock; vgm.SecondYm2610 |= c.ID == 1; break;
                    case MDSound.MDSound.enmInstrumentType.YM2151: vgm.Ym2151 = c.Clock; break;
                    case MDSound.MDSound.enmInstrumentType.YM2413emu: vgm.Ym2413 = VgmWriter.OplClock; break;
                    case MDSound.MDSound.enmInstrumentType.AY8910: vgm.Ay8910 = VgmWriter.PsgClock; break;
                    case MDSound.MDSound.enmInstrumentType.K051649: vgm.K051649 = VgmWriter.SccClock; vgm.SccPlus = msx?.UsesSccPlus == true; break;
                }
            }
        }

        if (msx?.IsPacked == true)
        {
            // The native core sequences the score (and any OPNA A–K beside it); its chip
            // writes go through the same path as the driver's, so faders and exports work.
            try
            {
                ReadTags(msx.SequencerData);
                native = new NativeMucomSession(mub, (int)MucEngine.SampleRate, WriteNative, openFile,
                    (chip, d, type) => { if (chip == NativeChip.Opnb1) Adpcm(0, d, type); else if (chip == NativeChip.Opnb2) Adpcm(1, d, type); },
                    "song.muc");
                packed = NativePacked?.GetValue(native) as PackedMusicPlayer;
                packedTicks = -1;
                return true;
            }
            catch (Exception e)
            {
                native = null;
                packed = null;
                Fail(e.Message);
                return false;
            }
        }

        try
        {
            byte[] data = mub;
            if (msx != null)
            {
                mapper = new MsxSoundMapper(Opll, Psg, (r, v) => Opna(0, 0, r, v), WriteScc);
                data = msx.SequencerData;
            }
            ReadTags(data);
            driver = new mucomDotNET.Driver.Driver();
            List<ChipAction> actions = new()
            {
                new Action(WriteOpna1, null),
                new Action(WriteOpna2, null),
                new Action(v => { Track(v); if (Ok(v)) Opnb(0, v.port, v.address, v.data); }, (d, t) => Adpcm(0, d, t)),
                new Action(v => { Track(v); if (Ok(v)) Opnb(1, v.port, v.address, v.data); }, (d, t) => Adpcm(1, d, t)),
                new Action(v => { Track(v); if (v != null && v.address >= 0 && v.data >= 0) Opm(v.address, v.data); }, null),
            };
            MmlDatum[] source = data.Select(b => new MmlDatum(b)).ToArray();
            // The traced data where its bytes are the ones played (an msPb container's
            // sequencer copy differs from it in a few header bytes).
            if (traced != null && traced.Length == data.Length)
                for (int i = 0; i < data.Length; i++)
                    if (traced[i] != null && (byte)traced[i].dat == data[i]) source[i] = traced[i];
            driver.Init(actions, source, openFile, new object[] { false, true, false, "song.muc" });
            driver.StartRendering((int)MucEngine.SampleRate, new[]
            {
                Tuple.Create("", (int)MucEngine.OpnaClock),
                Tuple.Create("", (int)MucEngine.OpnaClock),
                Tuple.Create("", (int)MucEngine.OpnbClock),
                Tuple.Create("", (int)MucEngine.OpnbClock),
                Tuple.Create("", (int)GetOpmClock(mub)),
            });
            if (msx != null)
            {
                driver.ConfigureMsx(msx.Capabilities, mapper.Upload, msx.RawFlags.HasValue, (ch, address, value) =>
                {
                    if (traced != null) TrackScc();
                    mapper.WriteSccNative(ch, address, value);
                });
                mapper.Start(msx.NativeGroup, msx.SccSsg, msx.RawFlags, msx.DedicatedScc);
            }
            driver.MusicSTART(0);
            return true;
        }
        catch (Exception e)
        {
            Fail(e.Message);
            return false;
        }
    }

    // Interleaved stereo 16-bit; count is the number of shorts (two per frame).
    public int Render(short[] buffer, int offset, int count)
    {
        if (opl4 != null) return opl4.Mds.Update(buffer, offset, count, OneFrame);
        if (mds == null) return 0;
        if (vgm != null || visChips.Count == 0) return mds.Update(buffer, offset, count, OneFrame);
        // In slices, so the level meters are sampled about every 12 ms.
        int done = 0;
        while (done < count)
        {
            int n = mds.Update(buffer, offset + done, Math.Min(1024, count - done), OneFrame);
            if (n <= 0) break;
            done += n;
            LogLevels();
        }
        return done;
    }

    void LogLevels()
    {
        foreach ((int command, int id) in visChips)
        {
            int[][][] levels = command == 0x56 ? opna.visVolume : opnb.visVolume;
            if (levels == null || id >= levels.Length || levels[id] == null || levels[id].Length < 5) continue;
            int[][] l = levels[id];
            VisLog.Add((int)frame);
            VisLog.Add(command);
            VisLog.Add(id);
            VisLog.Add(command == 0x56 ? opna.GetRhythmKeyMask((byte)id) : opnb.GetAdpcmAKeyMask((byte)id));
            for (int source = 1; source <= 4; source++)
            {
                VisLog.Add(l[source][0]);
                VisLog.Add(l[source][1]);
            }
        }
    }

    int Status => native != null ? native.Status : driver.GetStatus();

    void OneFrame()
    {
        if (Stopped) return;
        if (driver == null && native == null)
        {
            // a stream on its own
            if (opl4 == null) return;
            try
            {
                speedDue += Speed;
                while (speedDue >= 1 && !opl4.Ended) { speedDue -= 1; opl4.Step(); }
                if (ScopeOn) scope?.Capture(frame);
                frame++;
                if (opl4.Ended) { opl4.Silence(); Stopped = true; }
            }
            catch (Exception e) { Fail(e.Message); }
            return;
        }
        try
        {
            speedDue += vgm != null || tape != null ? 1 : Speed;
            while (speedDue >= 1)
            {
                speedDue -= 1;
                if (native != null) native.AdvanceSample(); else driver.Rendering();
                opl4?.Step();
                if (Status < 1) break;
            }
            if (tempoOnce && packed != null) PackedTempo();
            // Ticks counts the ticks played: tick n of the score has just played when it becomes n + 1.
            if (packed != null && packed.Ticks > 0 && packed.Ticks != packedTicks)
            {
                packedTicks = packed.Ticks;
                Trace.Add((int)frame); Trace.Add(-1); Trace.Add((int)Math.Min(int.MaxValue, packedTicks - 1)); Trace.Add(0); Trace.Add(0);
            }
            if (ScopeOn && vgm == null && tape == null) scope?.Capture(frame);
            // The terminal key-offs belong to the sample that ended the sequence.
            // NativeMucomSession also emits its mute writes before advancing the output clock.
            if (Status < 1) { opl4?.Silence(); Silence(); Stopped = true; }
            frame++;
        }
        catch (Exception e)
        {
            Fail(e.Message);
        }
    }

    public void Stop()
    {
        opl4?.Silence();
        if (native != null) { native.Dispose(); Stopped = true; return; }
        if (driver == null) { if (opl4 != null) Stopped = true; return; }
        try { driver.MusicSTOP(); } catch { }
        Silence();
        Stopped = true;
    }

    void Fail(string message)
    {
        Error = message;
        opl4?.Silence();
        Silence();
        Stopped = true;
    }

    MDSound.MDSound.Chip Ym2608(MDSound.ym2608 instrument, int id) => new()
    {
        type = MDSound.MDSound.enmInstrumentType.YM2608, ID = (byte)id, Instrument = instrument,
        Update = instrument.Update, Start = instrument.Start, Stop = instrument.Stop, Reset = instrument.Reset,
        SamplingRate = 55467, Volume = 0, Clock = MucEngine.OpnaClock,
        Option = new object[] { (Func<string, Stream>)MucEngine.OpenRhythm },
    };

    MDSound.MDSound.Chip Ym2610(MDSound.ym2610 instrument, int id) => new()
    {
        type = MDSound.MDSound.enmInstrumentType.YM2610, ID = (byte)id, Instrument = instrument,
        Update = instrument.Update, Start = instrument.Start, Stop = instrument.Stop, Reset = instrument.Reset,
        SamplingRate = 55467, Volume = 0, Clock = MucEngine.OpnbClock,
    };

    static bool Ok(ChipDatum v) => v != null && v.port >= 0 && v.address >= 0 && v.data >= 0;

    // Dedicated SCC parts (msPb0102) write through a callback without the command being
    // played, so read it from the driver's work area.
    static readonly System.Reflection.FieldInfo DriverWork = typeof(mucomDotNET.Driver.Driver)
        .GetField("work", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);

    void TrackScc()
    {
        if (DriverWork?.GetValue(driver) is mucomDotNET.Driver.Work w && w.crntMmlDatum is MmlDatum m) Track(m);
    }

    void Track(ChipDatum v)
    {
        if (v?.addtionalData is MmlDatum m) Track(m);
    }

    void Track(MmlDatum m)
    {
        if (m.linePos == null) return;
        LinePos lp = m.linePos;
        if (lp.row <= 0) return;
        int key = lp.chipNumber * 1000 + lp.ch;
        long position = ((long)lp.row << 20) | ((long)lp.col << 8) | (uint)Math.Min(255, Math.Max(0, lp.length));
        if (lastPosition.TryGetValue(key, out long last) && last == position) return;
        lastPosition[key] = position;
        Trace.Add((int)frame);
        Trace.Add(key);
        Trace.Add(lp.row);
        Trace.Add(lp.col);
        Trace.Add(lp.length);
    }

    // The native core's ordered writes, to the same chips as the driver's.
    void WriteNative(NativeChipWrite w)
    {
        switch (w.Chip)
        {
            case NativeChip.Opna1: Opna(0, w.Port, w.Address, w.Value); break;
            case NativeChip.Opna2: Opna(1, w.Port, w.Address, w.Value); break;
            case NativeChip.Opnb1: Opnb(0, w.Port, w.Address, w.Value); break;
            case NativeChip.Opnb2: Opnb(1, w.Port, w.Address, w.Value); break;
            case NativeChip.Opm: Opm(w.Address, w.Value); break;
            case NativeChip.Psg: Psg(w.Address, w.Value); break;
            case NativeChip.Opll: Opll(w.Address, w.Value); break;
            case NativeChip.Scc: WriteScc(w.Port, w.Address, w.Value); break;
        }
    }

    void WriteOpna1(ChipDatum v)
    {
        Track(v);
        if (!Ok(v)) return;
        if (msx?.SccSsg == true && v.port == 0 && v.address < 14) mapper.WriteSsg(v.address, v.data);
        else Opna(0, v.port, v.address, v.data);
    }

    bool msxTempo, tempoOnce;      // tempoOnce: only a value the timer does not hold yet
    int timerB = -1;
    void WriteOpna2(ChipDatum v)
    {
        Track(v);
        if (!Ok(v)) return;
        if (msx != null)
        {
            if (msx.NativeGroup)
            {
                // t and T on an MSX row of MucoMSX's older grammar are compiled as a write to the timer B
                // of the chip the row is on. The driver counts its ticks by it, so the song plays with it;
                // the write itself reaches no chip and no VGM file. The logs the streams are made from
                // (#opl4, #mucomsx: ExportLog) and an OPL4 MML song's (msxTempo) take it as a write to
                // the first YM2608's timer B, where it changes the tempo.
                if (msxTempo && v.port == 0 && v.address == 0x26 && (!tempoOnce || v.data != timerB)) { Opna(0, 0, 0x26, v.data); return; }
                if (v.port == 0 && v.address == 191 && (v.data & 4) != 0
                    && (!msx.UsesScc || ((v.data & 8) != 0) != msx.UsesSccPlus))
                    throw new FormatException("Raw SCC target differs from the declared transport profile.");
                mapper.WriteNative(v.port, v.address, v.data);
            }
        }
        else Opna(1, v.port, v.address, v.data);
    }

    // The tempo of MucoMSX's packed score (its start value and its tempo commands) goes to the
    // driver's timer alone: no chip is written and no VGM file has it. The logs the streams are made
    // from (LongLog) take it as a write to the YM2608's timer B, in the tick it comes in; without it
    // a stream runs at the last value some part wrote (the driver's own 200, 3 % fast, where the
    // YM2608 parts are SSG alone).
    void PackedTempo()
    {
        if (NativeThreshold?.GetValue(native) is not int now) return;
        int held = timerB < 0 ? packedThreshold : mucomDotNET.Driver.MsxRawTimer.TickSamples(timerB);
        packedThreshold = now;
        if (now == held) return;
        for (int nb = 0; nb < 256; nb++) if (mucomDotNET.Driver.MsxRawTimer.TickSamples(nb) == now) { Opna(0, 0, 0x26, nb); return; }
    }

    // Every chip write passes through here: to the emulators, and to the VGM log when exporting.
    void Opna(int chip, int port, int address, int value)
    {
        if (address >= 0xb0 && address <= 0xb2 && chip < 2) opnaAlgo[chip][port * 3 + address - 0xb0] = value & 7;
        mds.WriteYM2608((byte)chip, (byte)port, (byte)address, (byte)Mixer.Adjust(ChannelMixer.Chip.Opna, chip, port, address, value));
        Mixer.After(ChannelMixer.Chip.Opna, chip, port, address);
        if (chip == 0 && port == 0 && address == 0x26) timerB = value;
        vgm?.Write(frame, chip == 0 ? 0x56 + port : 0xa6 + port, address, value);
        if (tape != null) { if (chip == 0) Tape(port, address, value); else tapeOther = true; }
        if (port == 0 || address != 0x08) Log(chip == 0 ? 0x56 + port : 0xa6 + port, 0, address, value);
    }

    void Opnb(int chip, int port, int address, int value)
    {
        mds.WriteYM2610((byte)chip, (byte)port, (byte)address, (byte)Mixer.Adjust(ChannelMixer.Chip.Opnb, chip, port, address, value));
        Mixer.After(ChannelMixer.Chip.Opnb, chip, port, address);
        vgm?.Write(frame, chip == 0 ? 0x58 + port : 0xa8 + port, address, value);
        if (tape != null) tapeOther = true;
        Log(chip == 0 ? 0x58 + port : 0xa8 + port, 0, address, value);
    }

    void Opm(int address, int value)
    {
        mds.WriteYM2151(0, (byte)address, (byte)Mixer.Adjust(ChannelMixer.Chip.Opm, 0, 0, address, value));
        Mixer.After(ChannelMixer.Chip.Opm, 0, 0, address);
        vgm?.Write(frame, 0x54, address, value);
        if (tape != null) tapeOther = true;
        Log(0x54, 0, address, value);
    }

    void Opll(int address, int value)
    {
        mds.WriteYM2413emu(0, (byte)address, (byte)Mixer.Adjust(ChannelMixer.Chip.Opll, 0, 0, address, value));
        Mixer.After(ChannelMixer.Chip.Opll, 0, 0, address);
        vgm?.Write(frame, 0x51, address, value);
        Tape(2, address, value);
        Log(0x51, 0, address, value);
    }

    void Psg(int address, int value)
    {
        mds.WriteAY8910(0, (byte)address, (byte)Mixer.Adjust(ChannelMixer.Chip.Psg, 0, 0, address, value));
        vgm?.Write(frame, 0xa0, address, value);
        Tape(3, address, value);
        Log(0xa0, 0, address, value);
    }

    void WriteScc(int port, int address, int value)
    {
        mds.WriteK051649(0, port * 2, (byte)address);
        mds.WriteK051649(0, port * 2 + 1, (byte)Mixer.Adjust(ChannelMixer.Chip.Scc, 0, port, address, value));
        vgm?.WriteScc(frame, port, address, value);
        if (port < 6) Tape(4 + port, address, value);
        Log(0xd2, port, address, value);
    }

    void Log(int command, int port, int address, int value)
    {
        if (vgm != null || opl4 != null || tape != null) return;        // (#opl4: the log is the stream's chips')
        ChipLog.Add((int)frame);
        ChipLog.Add(command << 24 | (port & 0xff) << 16 | (address & 0xff) << 8 | (value & 0xff));
    }

    void Adpcm(int chip, byte[] data, int type)
    {
        if (data == null) return;
        if (type == 0) mds.WriteYM2610_SetAdpcmA((byte)chip, data);
        else mds.WriteYM2610_SetAdpcmB((byte)chip, data);
        vgm?.WriteRom(frame, type == 0 ? (byte)0x82 : (byte)0x83, data, chip == 1);
    }

    // Runs the driver without synthesizing audio and logs every chip write as VGM.
    // A looping song is written up to the end of its second pass, with the VGM loop
    // point where the first loop back happens, so the loop section is exactly one pass.
    public static byte[] ExportVgm(byte[] mub, Func<string, Stream> openFile, int maxSeconds, out string error)
    {
        MucPlayer p = new() { vgm = new VgmWriter() };
        if (!p.Start(mub, openFile, null)) { error = p.Error; return null; }
        long limit = (long)maxSeconds * MucEngine.SampleRate;
        bool looped = false;
        while (!p.Stopped && p.frame < limit)
        {
            p.OneFrame();
            int loop = p.LoopCount;
            if (loop >= 2) break;
            // A surviving tempo track can already have repeated many times
            // when the last musical part ends. It has no second pass to mark.
            if (loop == 1 && !looped) { p.vgm.MarkLoop(p.frame); looped = true; }
            p.SkipIdle(limit);
        }
        error = p.Error;
        return p.vgm.Finish(p.frame, p.Title, p.Composer);
    }

    // For the logs: passes over the samples before `until` in which the driver has nothing to do, so that
    // OneFrame is called for the ticks alone (a song's ticks are some hundred samples apart). The next
    // tick comes in the very sample it would have.
    void SkipIdle(long until)
    {
        if (Stopped || opl4 != null || until <= frame) return;
        int max = (int)Math.Min(until - frame, int.MaxValue);
        frame += native != null ? native.Idle(max) : driver?.Idle(max) ?? 0;
    }

    // ExportVgm for the streams (NativeStream.cs, Opl4Stream.cs), with three changes. The log goes on
    // past the engine's first pass (passEnd: the frame its loop count came to 2) for at least `passes`
    // more passes and extraSeconds, so that the period the song really repeats with can be found in it.
    // A song whose MSX parts (MucoMSX's packed score) end without repeating while its YM2608
    // parts still loop counts the YM2608 loops alone (the engine's count is the smaller of the two
    // and stays at 0). The tempo written on the MSX's own rows is in it (WriteOpna2). capped: the song reached maxSeconds without ending or looping.
    internal static byte[] ExportLog(byte[] mub, Func<string, Stream> openFile, int maxSeconds, int extraSeconds, out string error, out bool capped, out long passEnd, int passes = 2)
    {
        LongLog run = new(mub, openFile, maxSeconds, passes);
        byte[] log = run.Until(extraSeconds);
        error = run.Error; capped = run.Capped; passEnd = run.PassEnd;
        return log;
    }

    // The log as a run that can be taken further: Until(600) after Until(30) goes on where that one stopped.
    internal sealed class LongLog
    {
        readonly MucPlayer p = new() { vgm = new VgmWriter(), msxTempo = true, tempoOnce = true };
        readonly bool started; readonly long limit; readonly int passes;
        bool looped; long seqAtEnd = -1, loopFrame = -1;
        public long PassEnd { get; private set; } = -1;
        public bool Capped { get; private set; }
        public string ChipList => p.ChipList;                  // the chips the song is played on
        public string Error => p.Error;
        public bool Over => p.Stopped || p.frame >= limit;      // (no further: it ended, or maxSeconds)

        public LongLog(byte[] mub, Func<string, Stream> openFile, int maxSeconds, int passes)
        {
            limit = (long)maxSeconds * MucEngine.SampleRate; this.passes = passes;
            started = p.Start(mub, openFile, null);
        }

        public byte[] Until(int extraSeconds)
        {
            if (!started) return null;
            while (!p.Stopped && p.frame < limit)
            {
                long stopAt = PassEnd < 0 ? limit : Math.Min(limit, PassEnd + Math.Max(passes * (PassEnd - loopFrame), extraSeconds * (long)MucEngine.SampleRate));
                p.SkipIdle(stopAt);
                if (p.frame >= stopAt) break;
                p.OneFrame();
                int loop = p.LoopCount;
                if (p.packed != null && loop == 0 && p.packed.Ended && p.packed.LoopCounter == 0 && p.msx?.HasOpnaSequence == true && p.native.Sequencer.GetStatus() > 0)
                {
                    long own = p.native.Sequencer.GetNowLoopCounter();
                    if (seqAtEnd < 0) seqAtEnd = own;
                    loop = (int)(own - seqAtEnd);
                }
                if (loop >= 1 && !looped) { p.vgm.MarkLoop(p.frame); looped = true; loopFrame = p.frame; }
                if (loop >= 2 && PassEnd < 0) PassEnd = p.frame;
            }
            Capped = !p.Stopped && !looped && p.frame >= limit;
            return p.vgm.Finish(p.frame, p.Title, p.Composer);
        }
    }

    // ---- OPL4 MML: a song's rows of other chips, as what each of the driver's ticks writes -------
    // (Opl4Other.cs). Sources as Opl4Converter.Tick.In: 0, 1 the YM2608's ports, 2 the YM2413,
    // 3 the MSX PSG, 4-9 the SCC (VGM ports 0-5).
    List<int> tape; bool tapeOther;
    void Tape(int source, int address, int value) => tape?.Add(source << 16 | (address & 255) << 8 | (value & 255));

    internal sealed class TickLog
    {
        public List<List<int>> Ticks = new();
        public List<long> At = new();               // the sample each tick was played at
        public int PassStart = -1, PassEnd = -1;    // the ticks in which the engine's loop count came to 1 and to 2
        public bool Ended;                          // every part ended
        public bool Other;                          // a second YM2608, a YM2610 or a YM2151 was written to
        public bool Opna, Packed, SccPlus;          // YM2608 parts; MucoMSX's packed score alone gives the ticks
        public bool Opll, Psg, Scc;                 // the song has rows for MSX-MUSIC, the MSX PSG, an SCC
        public List<int> Marks = new();             // traced: tick, key, row, column, columns of each place in the text (Trace;
                                                    // key -1 with MucoMSX's packed score: its own tick as the row)
    }

    // Runs the driver without synthesizing audio. A tick is a sample in which the driver wrote
    // (it resets its timer in every tick) or MucoMSX's packed score counted one. A song that
    // repeats is run for two more of the engine's passes and extraSeconds past its first.
    // traced: the compiler's data of the same bytes (CompileResult.Data), for the places in the text.
    // msxTempo: the t and T of MSX rows are played (WriteOpna2).
    internal static TickLog RecordTicks(byte[] mub, Func<string, Stream> openFile, int maxSeconds, int extraSeconds, out string error, MmlDatum[] traced = null, bool msxTempo = false)
    {
        MucPlayer p = new() { tape = new(), msxTempo = msxTempo };
        if (!p.Start(mub, openFile, traced)) { error = p.Error; return null; }
        int traceAt = 0;
        TickLog log = new() { Other = p.ChipList.Contains("YM2610") || p.ChipList.Contains("YM2151") || p.ChipList.Contains("YM2608:1"), Opna = p.msx == null || p.msx.UsesOpna,
            Opll = p.msx?.UsesOpll == true, Psg = p.msx?.UsesPsg == true, Scc = p.msx?.UsesScc == true, SccPlus = p.msx?.UsesSccPlus == true, Packed = p.packed != null && p.msx?.HasOpnaSequence != true };
        long limit = (long)maxSeconds * MucEngine.SampleRate, stopAt = limit, lastTick = -100, loopFrame = -1, counted = p.packed?.Ticks ?? 0, seqAtEnd = -1;
        List<int> cur = null;
        while (!p.Stopped && p.frame < stopAt)
        {
            long f = p.frame;
            p.OneFrame();
            bool ticked = p.tape.Count > 0;
            if (p.packed != null && p.packed.Ticks != counted) { counted = p.packed.Ticks; ticked = true; }
            if (ticked)
            {
                if (cur == null || f - lastTick > 2) { cur = new(); log.Ticks.Add(cur); log.At.Add(f); lastTick = f; }
                cur.AddRange(p.tape); p.tape.Clear();
            }
            // What the driver reported in this frame belongs to the tick being played.
            for (; traceAt + 4 < p.Trace.Count; traceAt += 5)
            {
                log.Marks.Add(Math.Max(0, log.Ticks.Count - 1));
                for (int k = 1; k < 5; k++) log.Marks.Add(p.Trace[traceAt + k]);
            }
            int loop = p.LoopCount;
            // MucoMSX's packed parts ended without repeating and the YM2608 parts go on: the engine's
            // count is the smaller of the two and stays 0, so the YM2608 parts' own count is taken.
            if (p.packed != null && loop == 0 && p.packed.Ended && p.packed.LoopCounter == 0 && p.msx?.HasOpnaSequence == true && p.native.Sequencer.GetStatus() > 0)
            {
                long own = p.native.Sequencer.GetNowLoopCounter();
                if (seqAtEnd < 0) seqAtEnd = own;
                loop = (int)(own - seqAtEnd);
            }
            if (loop >= 1 && log.PassStart < 0) { log.PassStart = log.Ticks.Count - 1; loopFrame = f; }
            if (loop >= 2 && log.PassEnd < 0)
            {
                log.PassEnd = log.Ticks.Count - 1;
                // The count came to 2 in the tick it came to 1 (parts ended in it and the others had
                // repeated before): no pass was seen, so twice the time played so far is played more,
                // in which a repeat no longer than that comes twice.
                long pass = f > loopFrame ? f - loopFrame : f;
                stopAt = Math.Min(limit, f + Math.Max(2 * pass, extraSeconds * (long)MucEngine.SampleRate));
            }
            p.SkipIdle(stopAt);
        }
        log.Ended = p.Stopped && p.Error == "";
        error = p.Error == "" ? null : p.Error;
        if (!p.Stopped) p.Stop();
        return error == null ? log : null;
    }

    void Silence()
    {
        // The native core silences what it played when it is disposed.
        if (native != null) { try { native.Dispose(); } catch { } return; }
        if (mds == null || msx == null || mapper == null) return;
        try
        {
            for (int ch = 0; ch < 6; ch++) Opna(0, 0, 0x28, ch < 3 ? ch : ch + 1);
            Opna(0, 1, 0x00, 0x01);
            Opna(0, 0, 0x10, 0xbf);
            Opna(0, 0, 0x07, 0x3f);
            for (int ch = 0; ch < 3; ch++) Opna(0, 0, 0x08 + ch, 0);
            if (msx.NativeGroup) mapper.StopNative();
            if (msx.UsesScc) mapper.StopScc();
        }
        catch { }
    }

    void ReadTags(byte[] data)
    {
        try
        {
            GD3Tag tag = new mucomDotNET.Driver.Driver().GetGD3TagInfo(data);
            Title = Tag(tag, enmTag.Title);
            Composer = Tag(tag, enmTag.Composer);
        }
        catch { }
    }

    static string Tag(GD3Tag tag, enmTag key)
        => tag?.dicItem != null && tag.dicItem.TryGetValue(key, out string[] v) && v.Length > 0 ? v[0] : "";

    // MUB/MUC8 is one OPNA; muPb keeps the five-target layout OPNA #1/#2, OPNB #1/#2, OPM.
    static bool[] GetUsedChips(byte[] data)
    {
        bool[] result = new bool[5];
        if (!(data[0] == 'm' && data[1] == 'u' && data[2] == 'P' && data[3] == 'b')) { result[0] = true; return result; }
        try
        {
            MmlDatum[] source = data.Select(b => new MmlDatum(b)).ToArray();
            mucomDotNET.Driver.MUBHeader header = new(source, myEncoding.Default);
            if (header.mupb?.chips == null) return result;
            for (int chip = 0; chip < Math.Min(result.Length, header.mupb.chips.Length); chip++)
            {
                var definition = header.mupb.chips[chip];
                result[chip] = definition?.parts?.Any(p => p?.pages?.Any(page => page?.length > 1) == true) == true;
            }
        }
        catch { result[0] = true; }
        return result;
    }

    static uint GetOpmClock(byte[] data)
    {
        try
        {
            string text = MucEngine.ShiftJis.GetString(data);
            if (text.IndexOf("#opmclockmode x68000", StringComparison.OrdinalIgnoreCase) >= 0
                || text.IndexOf("#opmclockmode x68k", StringComparison.OrdinalIgnoreCase) >= 0
                || text.IndexOf("#opmclockmode 4000000", StringComparison.OrdinalIgnoreCase) >= 0)
                return 4_000_000;
        }
        catch { }
        return MucEngine.OpmClock;
    }

    sealed class Action : ChipAction
    {
        readonly Action<ChipDatum> write;
        readonly Action<byte[], int> writePcm;
        public Action(Action<ChipDatum> write, Action<byte[], int> writePcm) => (this.write, this.writePcm) = (write, writePcm);
        public override string GetChipName() => "MUCPlayground";
        public override void WriteRegister(ChipDatum value) => write?.Invoke(value);
        public override void WritePCMData(byte[] data, int startAddress, int endAddress) => writePcm?.Invoke(data, startAddress);
        public override void WaitSend(long elapsed, int size) { }
    }
}

