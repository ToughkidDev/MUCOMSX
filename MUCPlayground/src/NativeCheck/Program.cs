using System.Diagnostics;
using MucPlayground;

// usage: NativeCheck <song.muc> <out.wav> [seconds]
//        NativeCheck --album-pack <album.mua> <folder>   (the folder's .mub files, by their path in it)
//        NativeCheck --album-unpack <album.mua> <folder>
if (args.Length == 3 && args[0] == "--album-pack")
{
    string root = Path.GetFullPath(args[2]);
    var songs = Directory.GetFiles(root, "*", SearchOption.AllDirectories)
        .Where(f => f.EndsWith(".mub", StringComparison.OrdinalIgnoreCase))
        .Select(f => Path.GetRelativePath(root, f).Replace('\\', '/')).OrderBy(f => f, StringComparer.Ordinal)
        .Select(f => (f, File.ReadAllBytes(Path.Combine(root, f)))).ToList();
    byte[] album = Opl4Album.Pack(songs);
    File.WriteAllBytes(args[1], album);
    long before = songs.Sum(x => (long)x.Item2.Length);
    Console.WriteLine($"album {songs.Count} songs, {BitConverter.ToUInt16(album, 0x0A)} waves: {before} -> {album.Length} bytes");
    return 0;
}
if (args.Length == 3 && args[0] == "--album-unpack")
{
    byte[] album = File.ReadAllBytes(args[1]);
    if (Opl4Album.Count(album) == 0) { Console.WriteLine("Not an msPa album, or one with no songs."); return 1; }
    for (int i = 0; i < Opl4Album.Count(album); i++)
    {
        byte[] song = Opl4Album.Song(album, i, out string error);
        if (song == null) { Console.WriteLine(error); return 1; }
        // (a name can hold folders; one that leads out of the folder given is not followed)
        string root = Path.GetFullPath(args[2]), to = Path.GetFullPath(Path.Combine(root, Opl4Album.Name(album, i).Replace('\\', '/')));
        if (!to.StartsWith(root.TrimEnd('/') + "/", StringComparison.Ordinal)) { Console.WriteLine($"song {i + 1}: its name leads out of the folder"); return 1; }
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(to)));
        File.WriteAllBytes(to, song);
    }
    Console.WriteLine($"{Opl4Album.Count(album)} songs");
    return 0;
}
string path = args[0];
double seconds = args.Length > 2 ? double.Parse(args[2]) : 60;
string dir = Path.GetDirectoryName(Path.GetFullPath(path));
Stream Open(string name)
{
    string p = Path.Combine(dir, name);
    return File.Exists(p) ? File.OpenRead(p) : null;
}

// (for the tests: the song as it is without the writes of an overfull tick moved on)
if (Environment.GetEnvironmentVariable("OPL4_NOSPREAD") != null) Opl4Mml.SpreadWrites = false;
// OPL4_WHOLEBANK=1: the MUB with every sample ADPB chose and the whole bank as the YM2608's ADPCM block.
if (Environment.GetEnvironmentVariable("OPL4_WHOLEBANK") != null) Opl4Mml.PlayedOnly = false;
var sw = Stopwatch.StartNew();
// A .mub is played as the page plays an opened file (a #opl4 stream MUB too).
bool mubFile = path.EndsWith(".mub", StringComparison.OrdinalIgnoreCase);
CompileResult r = mubFile ? new CompileResult { Mub = File.ReadAllBytes(path) } : MucEngine.Compile(File.ReadAllBytes(path), Open, traceMsx: true);
if (!mubFile)
{
    Console.WriteLine($"compile {sw.ElapsedMilliseconds} ms, ok={r.Ok}, mub={r.Mub?.Length}");
    foreach (var e in r.Errors) Console.WriteLine($"  error [{e.Code}] {e.Row}:{e.Col} {e.Text}");
    foreach (var w in r.Warnings) Console.WriteLine($"  warn  [{w.Code}] {w.Row}:{w.Col} {w.Text}");
    if (!r.Ok) return 1;
    if (r.Info != "") Console.WriteLine("  " + r.Info);
}
if (Environment.GetEnvironmentVariable("SAVE_MUB") is string mubPath) File.WriteAllBytes(mubPath, r.Mub);
// POSITIONS=file: where an OPL4 MML song's rows are in its text (tick, key, row, column, length a line).
if (Environment.GetEnvironmentVariable("POSITIONS") is string posPath && r.Positions != null)
{
    var text = new System.Text.StringBuilder();
    // (first the OP3 rows that play YM2608 voices: their places are their driver's)
    var compat = System.Text.RegularExpressions.Regex.Match(r.Info ?? "", @"YM2608 voices on ([^:]*):");
    text.AppendLine("compat" + string.Concat(System.Text.RegularExpressions.Regex.Matches(compat.Groups[1].Value, @"OP3[A-L]").Select(m => " " + m.Value)));
    for (int k = 0; k + 4 < r.Positions.Length; k += 5) text.AppendLine(string.Join(' ', r.Positions.Skip(k).Take(5)));
    File.WriteAllText(posPath, text.ToString());
}
// TICK_DUMP=file: what the song's driver writes in each tick (as OPL4 MML takes the rows of other chips).
if (Environment.GetEnvironmentVariable("TICK_DUMP") is string tickPath) { File.WriteAllText(tickPath, Opl4Mml.DumpOther(r.Mub, Open)); return 0; }
// OPL4_ROM=file: the OPL4's sample ROM; OPL4_PLAY=1: the song is played as its #opl4 stream sounds;
// OPL4_PLAY_MUTE=bits: stream ports left out (1 FM, 4 wave, 8 PSG, 128 SCC); OPL4_PLAY_LEVEL=a,b,c: the level offsets of its OPL4, PSG and SCC (0.5 dB units).
if (Environment.GetEnvironmentVariable("OPL4_ROM") is string romPath) MucEngine.Opl4Rom = File.ReadAllBytes(romPath);
if (int.TryParse(Environment.GetEnvironmentVariable("OPL4_PLAY_MUTE"), out int playMute)) Opl4Playback.MutePorts = playMute;
if (Environment.GetEnvironmentVariable("OPL4_PLAY_LEVEL") is string playLevel) Opl4Playback.LevelOffset = playLevel.Split(',').Select(int.Parse).ToArray();
bool opl4Play = Environment.GetEnvironmentVariable("OPL4_PLAY") != null;
// The chip levels the page uses (MUCPlayground/chip-levels.js), or CHIP_LEVELS="YM2608 SSG=-4;…"
// ("" for none), so a render here sounds as in the browser.
{
    string levelsFile = Path.Combine(AppContext.BaseDirectory, "chip-levels.js");
    string spec = Environment.GetEnvironmentVariable("CHIP_LEVELS") ?? (File.Exists(levelsFile)
        ? string.Join(";", System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(levelsFile), @"^\s*'([^']+)'\s*:\s*(-?\d+)", System.Text.RegularExpressions.RegexOptions.Multiline).Select(m => m.Groups[1].Value + "=" + m.Groups[2].Value))
        : "");
    Console.WriteLine("chip levels: " + (ChipLevels.Set(spec) is var taken && taken != "" ? taken : "none"));
}
// MUCOMSX_MUB=file: the song as the #mucomsx stream MUB (msPs 0200) as MUCPlayground saves it,
// whether or not it has the tag; MUCOMSX_VGM=file: that stream played back into a VGM;
// MUCOMSX_TIMES: the stream's tick times when opened against the driver's (NativeStream.TimingCheck).
if (Environment.GetEnvironmentVariable("MUCOMSX_MUB") is string ownPath && !mubFile)
{
    // MUCOMSX_FORM=plain|whole|plainwhole: (tests) with the writes that repeat a value, with the whole bank
    string form = Environment.GetEnvironmentVariable("MUCOMSX_FORM") ?? "";
    if (form.Contains("plain")) NativeStream.SaveVariant = "";
    if (form.Contains("whole")) NativeStream.SavePack = "0";
    var osw2 = Stopwatch.StartNew();
    byte[] own = NativeStream.Save(r.Mub, Open, out string ownError, out string ownInfo, mubFile ? null : File.ReadAllBytes(path));
    Console.WriteLine($"mucomsx tag {NativeStream.HasTag(MucEngine.ShiftJis.GetString(File.ReadAllBytes(path)))}, {osw2.ElapsedMilliseconds} ms {ownError}");
    if (own == null) return 1;
    Console.WriteLine("  " + ownInfo);
    File.WriteAllBytes(ownPath, own);
    if (Environment.GetEnvironmentVariable("MUCOMSX_VGM") is string ownVgm)
    {
        byte[] back = Opl4Mub.ToVgm(own, out string backError);
        Console.WriteLine($"  vgm {back?.Length} bytes {backError}");
        if (back != null) File.WriteAllBytes(ownVgm, back);
    }
    if (Environment.GetEnvironmentVariable("MUCOMSX_TIMES") != null) Console.WriteLine("  " + NativeStream.TimingCheck(r.Mub, Open, own));
    if (Environment.GetEnvironmentVariable("MUCOMSX_ONLY") != null) return 0;
    // MUCOMSX_EXACT: what is rendered is the stream, played on the driver's own tick times
    if (Environment.GetEnvironmentVariable("MUCOMSX_EXACT") != null)
    {
        MucPlayer.StreamTimeline = NativeStream.DriverTimeline(r.Mub, Open, own);
        r = new CompileResult { Mub = own }; mubFile = true;
    }
}
// OPL4_MUB=file: the song as the #opl4 stream MUB (msPs), whether or not it has the tag;
// OPL4_VGM=file: that stream played back into a VGM.
if (Environment.GetEnvironmentVariable("OPL4_MUB") is string opl4Path)
{
    // OPL4_MUTE=bits: chips left out (1 YM2608, 2 YM2413, 4 MSX PSG, 8 SCC); OPL4_OPLL_LEVEL=n: the YM2413's level offset.
    if (int.TryParse(Environment.GetEnvironmentVariable("OPL4_MUTE"), out int opl4Mute)) Opl4Converter.Mute = opl4Mute;
    if (int.TryParse(Environment.GetEnvironmentVariable("OPL4_OPLL_LEVEL"), out int opl4Level)) Opl4Converter.OpllLevel = opl4Level;
    var osw = Stopwatch.StartNew();
    byte[] stream = Opl4Mub.Build(r.Mub, Open, 1800, out string opl4Error, out string opl4Info, mubFile ? null : File.ReadAllBytes(path));
    Console.WriteLine($"opl4 tag {Opl4Mub.HasTag(MucEngine.ShiftJis.GetString(File.ReadAllBytes(path)))}, {osw.ElapsedMilliseconds} ms {opl4Error}");
    if (stream == null) return 1;
    Console.WriteLine("  " + opl4Info);
    File.WriteAllBytes(opl4Path, stream);
    if (Environment.GetEnvironmentVariable("OPL4_VGM") is string opl4Vgm)
    {
        byte[] back = Opl4Mub.ToVgm(stream, out string backError);
        Console.WriteLine($"  vgm {back?.Length} bytes {backError}");
        if (back != null) File.WriteAllBytes(opl4Vgm, back);
    }
    if (Environment.GetEnvironmentVariable("OPL4_ONLY") != null) return 0;
}
if (Environment.GetEnvironmentVariable("VGM_OUT") is string vgmPath)
{
    var vsw = Stopwatch.StartNew();
    System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);     // (a stream's title is Shift_JIS)
    string vgmError;
    byte[] vgm = Opl4Mub.IsStream(r.Mub) ? Opl4Mub.ToVgm(r.Mub, out vgmError) : MucPlayer.ExportVgm(r.Mub, Open, 600, out vgmError);
    Console.WriteLine($"vgm {vgm?.Length} bytes in {vsw.ElapsedMilliseconds} ms {vgmError}");
    if (vgm != null) File.WriteAllBytes(vgmPath, vgm);
}

MucPlayer player = new();
if (Environment.GetEnvironmentVariable("SPEED") is string speedText) player.Speed = double.Parse(speedText);
// CHVOL=YM2608:0:0:-192,AY8910:0:1:-24 (chip:id:channel:volume, MDPlayer's mixer units of 0.5 dB, -192 off)
if (Environment.GetEnvironmentVariable("CHVOL") is string chvol)
    foreach (string item in chvol.Split(',', StringSplitOptions.RemoveEmptyEntries))
    {
        string[] fields = item.Split(':');
        if (ChannelMixer.TryParse(fields[0], out var c)) player.SetChannelVolume(c, int.Parse(fields[1]), int.Parse(fields[2]), int.Parse(fields[3]));
    }
player.ScopeOn = Environment.GetEnvironmentVariable("SCOPE") != null;
if (!(mubFile ? player.Start(r.Mub, Open) : player.Start(r, Open, Environment.GetEnvironmentVariable("NO_TRACE") == null, opl4Play))) { Console.WriteLine("start failed: " + player.Error); return 1; }
Console.WriteLine($"chips: {player.Chips}  title: {player.Title}");

sw.Restart();
int total = (int)(seconds * MucEngine.SampleRate) * 2;
short[] pcm = new short[total];
const int chunk = 4096;
int done = 0;
int lastLoop = -2;
while (done < total && !player.Stopped)
{
    int n = Math.Min(chunk, total - done);
    done += player.Render(pcm, done, n);
    if (Environment.GetEnvironmentVariable("SHOW_LOOPS") != null && player.LoopCount != lastLoop)
    {
        lastLoop = player.LoopCount;
        Console.WriteLine($"  loop counter {lastLoop} at {done / 2 / 44100.0:F2}s");
    }
}
double ms = sw.Elapsed.TotalMilliseconds;
// SCOPE=1: each oscilloscope channel's peak and its rising zero crossings per second (SCOPE_RAW=file: the samples, 16-bit, one per channel).
if (player.ScopeOn)
{
    short[] sc = player.TakeScope(out long first);
    string[] names = player.ScopeNames, kinds = player.ScopeChips;
    if (Environment.GetEnvironmentVariable("SCOPE_RAW") is string rawScope) File.WriteAllBytes(rawScope, System.Runtime.InteropServices.MemoryMarshal.AsBytes(sc.AsSpan()).ToArray());
    int n = names.Length, len = n == 0 ? 0 : sc.Length / n;
    for (int c = 0; c < n; c++)
    {
        int peak = 0, cross = 0, prev = 0;
        for (int i = 0; i < len; i++) { int v = sc[i * n + c]; peak = Math.Max(peak, Math.Abs(v)); if (prev < 0 && v >= 0) cross++; prev = v; }
        Console.WriteLine($"  scope {names[c],-5} {kinds[c],-5} peak {peak,6}  crossings/s {cross / (len / 22050.0),7:F1}");
    }
}
// DUMP=file: the trace and the chip writes (frame, value pairs), for checking timings.
if (Environment.GetEnvironmentVariable("DUMP") is string dump)
    File.WriteAllText(dump, "T " + string.Join(',', player.Trace) + "\nC " + string.Join(',', player.ChipLog) + "\n");
if (Environment.GetEnvironmentVariable("SHOW_TRACE") is string show)
{
    string[] lines = File.ReadAllText(path).Replace("\r", "").Split('\n');
    for (int i = 0; i + 4 < player.Trace.Count && i < int.Parse(show) * 5; i += 5)
    {
        int row = player.Trace[i + 2], col = player.Trace[i + 3], len = player.Trace[i + 4];
        if (player.Trace[i + 1] == -1) { Console.WriteLine($"  t={player.Trace[i] / 44100.0,6:F3}s tick={row}"); continue; }
        string line = row - 1 < lines.Length ? lines[row - 1] : "";
        string text = col - 1 < line.Length ? line.Substring(col - 1, Math.Min(Math.Max(len, 1), line.Length - col + 1)) : "?";
        Console.WriteLine($"  t={player.Trace[i] / 44100.0,6:F3}s key={player.Trace[i + 1],5} row={row,3} col={col,3} len={len,2} '{text}'");
    }
    Console.WriteLine($"  trace events: {player.Trace.Count / 5}");
}
Console.WriteLine($"rendered {done / 2 / (double)MucEngine.SampleRate:F2}s in {ms:F0} ms ({done / 2 / (double)MucEngine.SampleRate / (ms / 1000):F1}x realtime), stopped={player.Stopped} {player.Error}");

using var f = File.Create(args[1]);
using var bw = new BinaryWriter(f);
bw.Write("RIFF"u8); bw.Write(36 + done * 2); bw.Write("WAVEfmt "u8); bw.Write(16); bw.Write((short)1); bw.Write((short)2);
bw.Write((int)MucEngine.SampleRate); bw.Write((int)MucEngine.SampleRate * 4); bw.Write((short)4); bw.Write((short)16);
bw.Write("data"u8); bw.Write(done * 2);
for (int i = 0; i < done; i++) bw.Write(pcm[i]);
return 0;
