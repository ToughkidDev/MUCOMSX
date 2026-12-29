using System.Text;

namespace MucPlayground;

// A package of OPL4 wave instruments (.o4w) for #opl4wavs (docs/OPL4_MML.TXT 3.5), as the page
// (opl4-pack.js) writes it. Numbers are little endian, names UTF-8 filled with zeros.
//
//   header, 64 bytes
//     00h  "O4WV"                      04h  version, 2 bytes (0100h: 1.00, 0200h: 2.00, 0300h: 3.00, 0400h: 4.00)
//     06h  1.00: instruments (0-128)   07h  samples (0-128)          08h  ranges, 2 bytes
//          2.00: samples, 2 bytes (0-1024)     0Ah  places for instruments, 2 bytes (0-1024)
//     0Ch  where the instruments are   10h  the ranges   14h  the samples   18h  the sound data
//     1Ch  the file's size             20h  the package's name, 32 bytes
//   instruments: 128 places (2.00: as many as 0Ah says) of 64 bytes, @1 first; an empty one has 0
//     in its first byte
//     00h  bit 0: in use, 1: damp, 2: pseudo reverb, 3: LFO held off, 4: level changes at once
//     01h  volume 0-100   02h  ranges (1-255)   03h  the sample of the notes outside them (for the editors)
//     04h  its first range, 2 bytes    06h  AR D1R   07h  DL D2R   08h  RC RR   09h  LFO VIB   0Ah  AM
//          (the OPL4's registers 98h, B0h, C8h, 80h, E0h)          10h  name, 32 bytes
//     0Bh  2.00: the high byte of 03h
//   ranges, 8 bytes each: lowest and highest note (MIDI; FFh: a sample no note plays), sample,
//     volume 0-100, semitones added to the note (signed), 2.00: the high byte of the sample, 2 zeros
//   samples, 64 bytes each
//     00h  bits 8, 12, 16   01h  bit 0: loops   02h  base note (MIDI)   04h  rate in Hz
//     08h  length in samples   0Ch  loop start   10h  loop end (the sample after its last)
//     14h  where its data are  18h  their bytes                        20h  name, 32 bytes
//   sound data as the OPL4's memory holds them: 8 bits signed; 16 bits high byte first; 12 bits
//   two samples in three bytes. Samples with the same data share them.
// 3.00 (section 3.6) is 2.00 with tables, OPL voices and commands of instruments, as MML text in UTF-8:
//   header, 80 bytes: 40h  where the list of tables and voices is   44h  how many (0-1040), 2 bytes
//   instruments: 30h  where its commands are (0: none)   34h  their bytes, 2 bytes: the inside of {commands}
//   the list, 64 bytes each, by kind and number
//     00h  1 ?VE  2 ?KE  3 ?PE  4 ?KT  5 OPL voice     02h  number, 2 bytes (0-255; ?KT 0-15)
//     04h  where its text is   08h  the text's bytes (1-65535): what is between the braces
//     0Ch  ?KE: base speed, 2 bytes   0Eh  ?KE: base depth, 2 bytes (1-9999)     20h  name, 32 bytes
// 4.00 is 3.00 with up to 1024 of each kind, numbers 0-1023 (the list: 0-5120).
// What 1.00 can hold is written as 1.00, what 2.00 can as 2.00, what 3.00 can as 3.00.
static class Opl4Pack
{
    public const int Slots = 1024, MaxSamples = 1024, Top = 1023, MaxItems = 5 * (Top + 1);     // (tables and voices are numbered 0 to Top)

    public sealed class Sound
    {
        public string Name = ""; public int Bits, Base, Rate, Length, LoopStart = -1, LoopEnd = -1;
        public int At, Bytes;
    }

    // A table (Kind VE, KE, PE, KT) or an OPL voice (@): its MML, a byte a character.
    public sealed class Item { public string Kind, Name = "", Text = ""; public int Number, Speed = 100, Depth = 100; }
    static readonly string[] Kinds = { null, "VE", "KE", "PE", "KT", "@" };

    public sealed class Ins
    {
        public string Name = "", Commands = ""; public int Volume = 100, Outside;
        public bool Damp, Reverb, LfoOff, Direct;
        public byte[] Env = new byte[5];                    // the wave header's bytes 7-11: 80h 98h B0h C8h E0h
        public List<(int Low, int High, int Sample, int Volume, int Shift)> Ranges = new();
    }

    public sealed class Pack
    {
        public string Name = ""; public Ins[] Instruments = new Ins[Slots + 1]; public List<Sound> Samples = new(); public byte[] File;
        public Dictionary<(string Kind, int Number), Item> Items = new();

        // The sample's values in 16 bits.
        public short[] Pcm(Sound s, int count)
        {
            short[] o = new short[count]; int p = s.At; byte[] b = File;
            if (s.Bits == 8) for (int i = 0; i < count; i++) o[i] = (short)(b[p + i] << 8);
            else if (s.Bits == 16) for (int i = 0; i < count; i++) o[i] = (short)(b[p + 2 * i] << 8 | b[p + 2 * i + 1]);
            else
                for (int i = 0; i < count; i += 2, p += 3)
                {
                    o[i] = (short)(b[p] << 8 | (b[p + 1] << 4 & 0xF0));
                    if (i + 1 < count) o[i + 1] = (short)(b[p + 2] << 8 | (b[p + 1] & 0xF0));
                }
            return o;
        }
    }

    static int U16(byte[] b, int at) => b[at] | b[at + 1] << 8;
    static long U32(byte[] b, long at) => (uint)(b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24);
    static string Text(byte[] b, int at)
    {
        int e = at;
        while (e < at + 32 && b[e] != 0) e++;
        return Encoding.UTF8.GetString(b, at, e - at);
    }

    public static Pack Read(byte[] b, out string error)
    {
        error = null;
        if (b.Length < 4 || Encoding.ASCII.GetString(b, 0, 4) != "O4WV") { error = "it is not a package of OPL4 waves (.o4w)"; return null; }
        const string cut = "the file is cut short or damaged";
        if (b.Length < 64) { error = cut; return null; }
        if (b[5] is not (1 or 2 or 3 or 4)) { error = $"its format is version {b[5]}.{b[4]:X2}, and this compiler reads versions 1 to 4"; return null; }
        bool wide = b[5] >= 2, texts = b[5] >= 3; int top = b[5] == 4 ? Top : 255;                              // more than 128 of something
        int samples = wide ? U16(b, 6) : b[7], ranges = U16(b, 8), slots = wide ? U16(b, 0x0A) : 128;
        long insAt = U32(b, 0x0C), rangeAt = U32(b, 0x10), sampleAt = U32(b, 0x14);
        if (samples > MaxSamples) { error = $"it says it holds {samples} samples; a package holds {MaxSamples} at most"; return null; }
        if (slots > Slots) { error = $"it has places for {slots} instruments; a package holds {Slots} at most"; return null; }
        if (insAt + slots * 64L > b.Length || rangeAt + ranges * 8L > b.Length || sampleAt + samples * 64L > b.Length || U32(b, 0x1C) > b.Length) { error = cut; return null; }
        if (texts && b.Length < 80) { error = cut; return null; }
        Pack p = new() { Name = Text(b, 0x20), File = b };
        if (texts)
        {
            long listAt = U32(b, 0x40); int items = U16(b, 0x44);
            if (items > MaxItems) { error = $"it says it holds {items} tables and voices; a package holds {MaxItems} at most"; return null; }
            if (listAt + items * 64L > b.Length) { error = cut; return null; }
            for (int k = 0; k < items; k++)
            {
                int at = (int)listAt + k * 64, kind = b[at], number = U16(b, at + 2); long from = U32(b, at + 4), bytes = U32(b, at + 8);
                if (kind is < 1 or > 5 || number > (kind == 4 && b[5] == 3 ? 15 : top) || bytes is < 1 or > 65535 || from + bytes > b.Length) { error = cut + $" (table {k + 1})"; return null; }
                Item x = new() { Kind = Kinds[kind], Number = number, Name = Text(b, at + 32), Text = Encoding.Latin1.GetString(b, (int)from, (int)bytes) };
                if (kind == 2)
                {
                    x.Speed = U16(b, at + 12); x.Depth = U16(b, at + 14);
                    if (x.Speed is < 1 or > 9999 || x.Depth is < 1 or > 9999) { error = cut + $" (table {k + 1})"; return null; }
                }
                if (!p.Items.TryAdd((x.Kind, number), x)) { error = $"it holds {(kind == 5 ? "OPL voice " : "?" + x.Kind)}{number} twice"; return null; }
            }
        }
        for (int k = 0; k < samples; k++)
        {
            int at = (int)sampleAt + k * 64;
            long rate = U32(b, at + 4), length = U32(b, at + 8), from = U32(b, at + 12), to = U32(b, at + 16), data = U32(b, at + 20), bytes = U32(b, at + 24);
            Sound s = new() { Bits = b[at], Base = b[at + 2], Name = Text(b, at + 32) };
            if (s.Bits is not (8 or 12 or 16)) { error = $"its sample {k + 1} has {s.Bits} bits; the OPL4 plays 8, 12 and 16"; return null; }
            long need = s.Bits == 8 ? length : s.Bits == 16 ? length * 2 : (length + 1) / 2 * 3;
            if (length > 16_000_000 || bytes < need || data + need > b.Length || rate > 1_000_000 || s.Base > 127) { error = cut + $" (sample {k + 1})"; return null; }
            s.Rate = (int)rate; s.Length = (int)length; s.At = (int)data; s.Bytes = (int)need;
            if ((b[at + 1] & 1) != 0)
            {
                if (from >= to || to > length) { error = $"the loop of its sample {k + 1} is not in the sample"; return null; }
                s.LoopStart = (int)from; s.LoopEnd = (int)to;
            }
            p.Samples.Add(s);
        }
        for (int n = 1; n <= slots; n++)
        {
            int at = (int)insAt + (n - 1) * 64;
            if ((b[at] & 1) == 0) continue;
            Ins x = new() { Damp = (b[at] & 2) != 0, Reverb = (b[at] & 4) != 0, LfoOff = (b[at] & 8) != 0, Direct = (b[at] & 16) != 0,
                Volume = Math.Min(100, (int)b[at + 1]), Outside = b[at + 3] | (wide ? b[at + 11] << 8 : 0), Name = Text(b, at + 16) };
            x.Env[0] = (byte)(b[at + 9] & 0x3F); x.Env[1] = b[at + 6]; x.Env[2] = b[at + 7]; x.Env[3] = b[at + 8]; x.Env[4] = (byte)(b[at + 10] & 7);
            if (texts && U32(b, at + 0x30) is long said && (said | (long)U16(b, at + 0x34)) != 0)
            {
                int bytes = U16(b, at + 0x34);
                if (said == 0 || bytes == 0 || said + bytes > b.Length) { error = cut + $" (instrument {n})"; return null; }
                x.Commands = Encoding.Latin1.GetString(b, (int)said, bytes);
            }
            int count = b[at + 2], first = U16(b, at + 4);
            if (first + count > ranges) { error = cut + $" (instrument {n})"; return null; }
            for (int k = 0; k < count; k++)
            {
                int q = (int)rangeAt + (first + k) * 8;
                int sample = b[q + 2] | (wide ? b[q + 5] << 8 : 0);
                if (sample >= samples) { error = $"its instrument {n} names sample {sample + 1}, which it does not hold"; return null; }
                if (b[q] > 127) continue;                   // a sample no note plays
                if (b[q + 1] > 127 || b[q + 1] < b[q]) { error = cut + $" (instrument {n})"; return null; }
                x.Ranges.Add((b[q], b[q + 1], sample, Math.Min(100, (int)b[q + 3]), (sbyte)b[q + 4]));
            }
            x.Ranges.Sort((l, r) => l.Low.CompareTo(r.Low));
            for (int k = 1; k < x.Ranges.Count; k++)
                if (x.Ranges[k].Low <= x.Ranges[k - 1].High) { error = $"two ranges of its instrument {n} overlap"; return null; }
            p.Instruments[n] = x;
        }
        return p;
    }
}
