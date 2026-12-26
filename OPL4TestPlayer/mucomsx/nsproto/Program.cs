using MucPlayground;
// nsproto <song.muc> <out.mub> [d5|both]: a #mucomsx stream MUB (msPs 0200) from the command line.
// The converter itself is MUCPlayground's (src/Engine/NativeStream.cs, where this prototype's code
// went on 2026-12-26); this only compiles the song, calls it and writes the files and its "OK" lines.
//   third argument: d5 (without the writes that repeat a register's value), both (song.mub and song.d5.mub)
//   NSPACK=0: the ADPCM block as the driver uploaded it; NSPACK=both: that as song.whole.mub
//   (.whole.d5.mub), then the files with only the played samples under their names (packcheck.py)
//   NSDUMP=file: the driver's log as text; NSTAIL: the tail measurement's levels on standard error
//   NSFAULT=n: for packtest.py, see NativeStream.Fault
string path = args[0]; string variant = args.Length > 2 ? args[2] : "";
string dir = Path.GetDirectoryName(Path.GetFullPath(path));
Stream Open(string name) { string p = Path.Combine(dir, name); return File.Exists(p) ? File.OpenRead(p) : null; }
CompileResult r = MucEngine.Compile(File.ReadAllBytes(path), Open, traceMsx: true);
if (!r.Ok) { Console.WriteLine("ERR compile"); return 1; }
if (int.TryParse(Environment.GetEnvironmentVariable("NSFAULT"), out int fault)) NativeStream.Fault = fault;
var made = NativeStream.Build(r.Mub, Open, variant, Environment.GetEnvironmentVariable("NSPACK") ?? "", true, out string error);
if (made == null) { Console.WriteLine("ERR " + error); return 1; }
if (error != null) Console.WriteLine("ERR " + error);
foreach (var m in made)
{
    string name = m.Whole ? args[1].Substring(0, args[1].Length - 4) + ".whole.mub" : args[1];
    if (variant == "both" && m.D5) name = name.Substring(0, name.Length - 4) + ".d5.mub";
    File.WriteAllBytes(name, m.File);
    Console.WriteLine(m.Detail);
}
return 0;
