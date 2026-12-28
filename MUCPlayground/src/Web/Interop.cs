using System.Runtime.InteropServices.JavaScript;
using System.Text;
using System.Text.Json;

namespace MucPlayground;

// The JavaScript-facing surface. Results are JSON strings so the worker gets plain objects.
public static partial class Interop
{
    static readonly Dictionary<string, byte[]> files = new(StringComparer.OrdinalIgnoreCase);
    static CompileResult compiled;
    static MucPlayer player;
    static double speed = 1;
    // The channel view's faders, kept for every song played after they were set.
    static readonly Dictionary<(string chip, int id, int channel), int> channelVolumes = new();
    static string exportError = "";
    static short[] pcm = new short[0];

    public static void Main() { }

    [JSExport]
    public static void Init(string language) => MucEngine.Initialize(language);

    // Companion files the song asks for by name (#voice, #pcm, ...).
    [JSExport]
    public static void SetFile(string name, byte[] data) => files[Path.GetFileName(name)] = data;

    [JSExport]
    public static void RemoveFile(string name) => files.Remove(Path.GetFileName(name));

    [JSExport]
    public static void ClearFiles() => files.Clear();

    // For saving: MUCOMSX on the MSX reads Shift-JIS (plain ASCII is unchanged).
    [JSExport]
    public static byte[] EncodeShiftJis(string text) => MucEngine.ShiftJis.GetBytes(text ?? "");

    // A file the song names, by name in any letter case, else by the name MSX-DOS would
    // read (8.3: bosco_pcm.bin -> BOSCO_PC.BIN), as MDPlayer4Mac 0.3.2 finds companions.
    static Stream Open(string name)
    {
        if (name == null) return null;
        string file = Path.GetFileName(name.Replace('\\', '/'));
        // Not for the driver's own default bank names of the other chips (mucompcm_2nd.bin …):
        // cut to 8.3 they read MUCOMPCM.BIN, the first OPNA's bank, which is not theirs.
        bool driverDefault = file.StartsWith("mucompcm_", StringComparison.OrdinalIgnoreCase);
        if (files.TryGetValue(file, out byte[] d) || (!driverDefault && ShortName(file) is string s83 && files.TryGetValue(s83, out d)))
            return new MemoryStream(d, false);
        return null;
    }

    static string ShortName(string name)
    {
        int dot = name.IndexOf('.');
        string stem = dot < 0 ? name : name[..dot], ext = dot < 0 ? "" : name[(dot + 1)..];
        int next = ext.IndexOf('.');
        if (next >= 0) ext = ext[..next];
        if (stem.Length <= 8 && ext.Length <= 3 && next < 0) return null;
        stem = stem.Length > 8 ? stem[..8] : stem;
        ext = ext.Length > 3 ? ext[..3] : ext;
        return ext.Length == 0 ? stem : stem + "." + ext;
    }

    // MUC text from the editor. MUCOM88 reads Shift-JIS, so encode before compiling.
    [JSExport]
    public static string Compile(string text)
    {
        player?.Stop();
        player = null;
        CompileResult r = MucEngine.Compile(MucEngine.ShiftJis.GetBytes(text ?? ""), Open, traceMsx: true);
        compiled = r.Ok ? r : null;
        compiledOpl4 = r.Ok && Opl4Mub.HasTag(text);
        compiledSource = compiledOpl4 ? MucEngine.ShiftJis.GetBytes(text) : null;
        return Describe(r, text);
    }

    // The compiled song has #opl4: it is played as its stream MUB sounds (MucPlayer.Start).
    static bool compiledOpl4;
    static byte[] compiledSource;

    // Whether playing this needs the OPL4's sample ROM set first (SetOpl4Rom): a MUC text with
    // #opl4, or a stream MUB. (Only songs with ROM drum tones read it, known once converted.)
    // An OPL4 MML song wants it when it has a RHTM row, ?GM or ?WT.
    [JSExport]
    public static bool WantsOpl4Rom(string text, byte[] file)
        => MucEngine.Opl4Rom == null && (file != null && file.Length > 0 ? Opl4Mub.IsStream(file) && !Opl4Mub.IsNative(file) : Opl4Mub.HasTag(text ?? "") || Opl4Mml.WantsRom(text ?? ""));

    // Compiles for errors and warnings only, while typing. Leaves the playing song alone.
    [JSExport]
    public static string Check(string text)
    {
        CompileResult r = MucEngine.Compile(MucEngine.ShiftJis.GetBytes(text ?? ""), Open);
        return Describe(r, text);
    }

    // When no error says where it happened, find the line that causes the first one.
    // (A missing voice file is about the #voice tag, not a line, so it is left alone.)
    static string Describe(CompileResult r, string text)
    {
        int located = 0;
        CompileMessage first = r.Errors.FirstOrDefault();
        if (first != null && first.Code != "E0519" && r.Errors.All(e => e.Row <= 0 && !HasPosition(e.Text)))
            located = MucEngine.LocateFailure(text, first.Text, Open);
        return Json(w =>
        {
            w.WriteBoolean("ok", r.Ok);
            w.WriteNumber("size", r.Mub?.Length ?? 0);
            w.WriteNumber("locatedRow", located);
            Messages(w, "errors", r.Errors);
            Messages(w, "warnings", r.Warnings);
            if (r.Ok && r.Opl4 != null)
            {
                // An OPL4 MML song: what its stream is like (the page says it under the messages).
                Opl4Facts f = r.Opl4;
                w.WriteStartObject("opl4");
                w.WriteNumber("bytes", f.Bytes); w.WriteNumber("ticks", f.Ticks); w.WriteNumber("loopTick", f.LoopTick); w.WriteNumber("notes", f.Notes);
                w.WriteStartArray("inPlace"); foreach (var (table, instrument) in f.InPlace) { w.WriteStartObject(); w.WriteString("table", table); w.WriteNumber("instrument", instrument); w.WriteEndObject(); } w.WriteEndArray();
                w.WriteNumber("heaviest", f.Heaviest); w.WriteNumber("heaviestTick", f.HeaviestTick); w.WriteNumber("over", f.Over); w.WriteNumber("moved", f.Moved); w.WriteNumber("movedTicks", f.MovedTicks);
                w.WriteNumber("fmMix", f.FmMix); w.WriteNumber("fmShort", f.FmShort);
                w.WriteNumber("silentEnd", f.SilentEnd); w.WriteNumber("adpcm", f.Adpcm); w.WriteNumber("adpcmWhole", f.AdpcmWhole); w.WriteBoolean("adpcmNotFollowed", f.AdpcmNotFollowed);
                w.WriteStartArray("echoes");
                foreach (var e in f.Echoes)
                {
                    w.WriteStartObject();
                    w.WriteString("row", e.row); w.WriteString("source", e.source); w.WriteNumber("clocks", e.clocks); w.WriteNumber("ms", e.ms); w.WriteBoolean("firstTempo", e.firstTempo);
                    w.WriteEndObject();
                }
                w.WriteEndArray();
                w.WriteEndObject();
            }
        });
    }

    static bool HasPosition(string text)
    {
        var m = System.Text.RegularExpressions.Regex.Match(text ?? "", @"(?:row|行):\s*(-?\d+)");
        return m.Success && int.Parse(m.Groups[1].Value) > 0;
    }

    // Plays a compiled .mub file directly (no source, so no position trace).
    [JSExport]
    public static string StartFile(byte[] data)
    {
        player?.Stop();
        compiled = null;
        player = new MucPlayer { Speed = speed, ScopeOn = scopeOn };
        ApplyChannelVolumes(player);
        bool ok = player.Start(data, Open);
        return Json(w =>
        {
            w.WriteBoolean("ok", ok);
            w.WriteString("error", ok ? "" : player.Error);
            w.WriteString("chips", player.Chips);
            w.WriteString("chipList", player.ChipList);
            w.WriteBoolean("msx", player.Msx);
            w.WriteString("title", player.Title);
            w.WriteString("composer", player.Composer);
            w.WriteString("missingPcm", ok ? player.Notice : "");
            w.WriteBoolean("opl4", ok && player.Opl4);
            w.WriteBoolean("opl4RomTones", ok && player.Opl4RomTones);
            w.WriteBoolean("opl4RomMissing", ok && player.Opl4RomMissing);
        });
    }

    [JSExport]
    public static string Start()
    {
        player = new MucPlayer { Speed = speed, ScopeOn = scopeOn };
        ApplyChannelVolumes(player);
        bool ok = compiled != null && player.Start(compiled, Open, true, compiledOpl4, compiledSource);
        return Json(w =>
        {
            w.WriteBoolean("ok", ok);
            w.WriteString("error", compiled == null ? "Nothing compiled." : player.Error);
            w.WriteString("chips", player.Chips);
            w.WriteString("chipList", player.ChipList);
            w.WriteBoolean("msx", player.Msx);
            w.WriteString("title", player.Title);
            w.WriteString("composer", player.Composer);
            w.WriteString("missingPcm", ok ? player.Notice : "");
            w.WriteBoolean("opl4", ok && player.Opl4);
            w.WriteBoolean("opl4RomTones", ok && player.Opl4RomTones);
            w.WriteBoolean("opl4RomMissing", ok && player.Opl4RomMissing);
        });
    }

    // Playback speed for this song and the next ones (1 = as written).
    [JSExport]
    public static void SetSpeed(double value)
    {
        speed = Math.Clamp(value, 0.25, 2);
        if (player != null) player.Speed = speed;
    }

    // The OPL4's sample ROM (yrw801.rom) the page keeps (opl4-rom.js); empty removes it.
    [JSExport]
    public static int SetOpl4Rom(byte[] data)
    {
        MucEngine.Opl4Rom = data == null || data.Length == 0 ? null : data;
        return MucEngine.Opl4Rom?.Length ?? 0;
    }

    // Chip levels from chip-levels.js ("YM2608 SSG=-4;…"), applied to every song opened
    // after this; returns the entries taken.
    [JSExport]
    public static string SetChipLevels(string spec) => ChipLevels.Set(spec);

    // A channel fader on MDPlayer4Mac's mixer scale: -192 (off) to +20, 0.5 dB steps
    // (ChannelMixer lists the channels).
    [JSExport]
    public static void SetChannelVolume(string chip, int id, int channel, int volume)
    {
        channelVolumes[(chip, id, channel)] = volume;
        if (player != null && ChannelMixer.TryParse(chip, out var c)) player.SetChannelVolume(c, id, channel, volume);
    }

    static void ApplyChannelVolumes(MucPlayer p)
    {
        foreach (var ((chip, id, channel), att) in channelVolumes)
            if (ChannelMixer.TryParse(chip, out var c)) p.SetChannelVolume(c, id, channel, att);
    }

    // Renders up to `frames` stereo frames as little-endian 16-bit PCM. An empty result means the song ended.
    [JSExport]
    public static byte[] Render(int frames)
    {
        if (player == null || player.Stopped) return new byte[0];
        if (pcm.Length < frames * 2) pcm = new short[frames * 2];
        int n = player.Render(pcm, 0, frames * 2);
        byte[] bytes = new byte[n * 2];
        Buffer.BlockCopy(pcm, 0, bytes, 0, bytes.Length);
        return bytes;
    }

    // Source positions reached since the last call: groups of frame, channel key, row,
    // column, length. Frames count from the start of the song, like the PCM.
    [JSExport]
    public static int[] TakeTrace()
    {
        if (player == null || player.Trace.Count == 0) return new int[0];
        int[] events = player.Trace.ToArray();
        player.Trace.Clear();
        return events;
    }

    // The per-channel oscilloscope: on while the page shows it (only then are samples kept).
    static bool scopeOn;
    [JSExport]
    public static void SetScope(bool on) { scopeOn = on; if (player != null) player.ScopeOn = on; }

    // Its channels for the song playing: [{ name, chip }].
    [JSExport]
    public static string ScopeChannels()
    {
        if (player == null) return "[]";
        string[] names = player.ScopeNames, chips = player.ScopeChips;
        return "[" + string.Join(",", names.Select((n, i) => $"{{\"name\":\"{n}\",\"chip\":\"{chips[i]}\"}}")) + "]";
    }

    // The samples kept since the last call: the output frame of the first (int32), then for
    // each kept sample (22,050 Hz) one 16-bit value per channel, little-endian.
    [JSExport]
    public static byte[] TakeScope()
    {
        if (player == null) return new byte[0];
        short[] s = player.TakeScope(out long frame);
        if (s.Length == 0) return new byte[0];
        byte[] bytes = new byte[4 + s.Length * 2];
        BitConverter.TryWriteBytes(bytes.AsSpan(0, 4), (int)frame);
        Buffer.BlockCopy(s, 0, bytes, 4, s.Length * 2);
        return bytes;
    }

    // Chip writes since the last call: pairs of frame and packed write (see MucPlayer.ChipLog).
    [JSExport]
    public static int[] TakeChipLog()
    {
        if (player == null || player.ChipLog.Count == 0) return new int[0];
        int[] events = player.ChipLog.ToArray();
        player.ChipLog.Clear();
        return events;
    }

    // Live level samples since the last call (see MucPlayer.VisLog).
    [JSExport]
    public static int[] TakeLevels()
    {
        if (player == null || player.VisLog.Count == 0) return new int[0];
        int[] events = player.VisLog.ToArray();
        player.VisLog.Clear();
        return events;
    }

    // Exports compile the given text on their own, leaving the song that is playing alone.
    // Null means it failed; ExportError says why.
    [JSExport]
    public static byte[] ExportMub(string text)
    {
        CompileResult r = MucEngine.Compile(MucEngine.ShiftJis.GetBytes(text ?? ""), Open);
        exportError = r.Ok ? "" : string.Join("\n", r.Errors.Select(e => e.Text));
        if (!r.Ok) return null;
        if (NativeStream.HasTag(text))
        {
            // #mucomsx: the MUB is the register stream of the song's own chips (msPs 0200).
            byte[] own = NativeStream.Save(r.Mub, Open, out string ownError, out _, MucEngine.ShiftJis.GetBytes(text));
            exportError = ownError ?? "";
            return own;
        }
        if (!Opl4Mub.HasTag(text)) return r.Mub;
        // #opl4: the MUB is the register stream for the OPL4, the PSG and the SCC (msPs).
        byte[] stream = Opl4Mub.Build(r.Mub, Open, Opl4Seconds, out string error, out _, MucEngine.ShiftJis.GetBytes(text));
        exportError = error ?? "";
        return stream;
    }

    // How much of a #opl4 song that neither repeats nor ends is kept.
    const int Opl4Seconds = 1800;

    [JSExport]
    public static byte[] ExportVgm(string text, int maxSeconds)
    {
        CompileResult r = MucEngine.Compile(MucEngine.ShiftJis.GetBytes(text ?? ""), Open);
        if (!r.Ok) { exportError = string.Join("\n", r.Errors.Select(e => e.Text)); return null; }
        if (Opl4Mub.HasTag(text))
        {
            // #opl4: the VGM is what the song's MUB plays, on a YMF278B, an AY-3-8910 and an SCC.
            byte[] stream = Opl4Mub.Build(r.Mub, Open, Opl4Seconds, out string streamError, out _, MucEngine.ShiftJis.GetBytes(text));
            byte[] opl4 = stream == null ? null : Opl4Mub.ToVgm(stream, out streamError);
            exportError = streamError ?? "";
            return opl4;
        }
        // (An OPL4 MML song is compiled into its stream MUB: the VGM is what that plays.)
        byte[] vgm = Opl4Mub.IsStream(r.Mub) ? Opl4Mub.ToVgm(r.Mub, out string error) : MucPlayer.ExportVgm(r.Mub, Open, maxSeconds, out error);
        exportError = error ?? "";
        return vgm;
    }

    // The chip writes of a compiled .mub file as VGM (no sound made), for the views that read
    // notes from the registers (chip-notes.js).
    [JSExport]
    public static byte[] ExportVgmFile(byte[] mub, int maxSeconds)
    {
        string error;
        // (a #opl4 stream MUB: what it plays)
        byte[] vgm = Opl4Mub.IsStream(mub) ? Opl4Mub.ToVgm(mub, out error) : MucPlayer.ExportVgm(mub, Open, maxSeconds, out error);
        exportError = error ?? "";
        return vgm;
    }

    // A #opl4 song's MUB (msPs) as the VGM of what it plays (YMF278B + AY-3-8910).
    [JSExport]
    public static byte[] Opl4StreamVgm(byte[] mub)
    {
        byte[] vgm = Opl4Mub.IsStream(mub) ? Opl4Mub.ToVgm(mub, out string error) : null;
        exportError = vgm == null ? "Not a #opl4 stream MUB." : "";
        return vgm;
    }

    [JSExport]
    public static string ExportError() => exportError;

    [JSExport]
    public static string Status()
        => Json(w =>
        {
            w.WriteBoolean("stopped", player?.Stopped ?? true);
            w.WriteNumber("loop", player?.LoopCount ?? 0);
            w.WriteString("error", player?.Error ?? "");
        });

    [JSExport]
    public static void Stop() { player?.Stop(); player = null; }

    // Trimmed WebAssembly builds disable reflection-based JsonSerializer, so write by hand.
    static string Json(Action<Utf8JsonWriter> body)
    {
        using MemoryStream ms = new();
        using (Utf8JsonWriter w = new(ms))
        {
            w.WriteStartObject();
            body(w);
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    static void Messages(Utf8JsonWriter w, string name, List<CompileMessage> list)
    {
        w.WriteStartArray(name);
        foreach (CompileMessage m in list)
        {
            w.WriteStartObject();
            w.WriteNumber("row", m.Row);
            w.WriteNumber("col", m.Col);
            w.WriteString("text", m.Text);
            w.WriteString("code", m.Code);
            w.WriteEndObject();
        }
        w.WriteEndArray();
    }
}
