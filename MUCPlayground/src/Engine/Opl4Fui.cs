using System.Text;

namespace MucPlayground;

// Furnace instrument files (.fui) for #opl4wav and #opl3voice (docs/OPL4_MML.TXT 3.4), read as
// the page's editors read them (opl4-wave.js, opl-voice.js). The format is that of Furnace's
// papers/newIns.md: "FINS", the format version and the instrument's type (2 bytes each), then
// features (a 2-letter code, a 2-byte length, the data) up to "EN". Only what is listed here is read.
//
//   type 28 (MultiPCM, the OPL4's wave part):
//     NA  the name
//     SM  the first sample, and with bit 0 of the flags a map: for every note the note to play
//         and the sample to play it with
//     MP  AR D1R DL D2R RR RC, LFO rate, vibrato depth, tremolo depth, and a byte of flags:
//         damp, pseudo reverb, LFO reset (the LFO held off), level changes at once
//     LS  the samples the file carries: their numbers, then where each SMP2 block is in the file
//   type 14 (OPL):
//     NA  the name
//     FM  algorithm, feedback, and 2 or 4 operators
static class Opl4Fui
{
    public const int TypeOpl = 14, TypeMultiPcm = 28;

    public sealed class WaveSample
    {
        public short[] Pcm; public int Rate, Bits; public int LoopStart = -1, LoopEnd = -1, LoopMode;
    }

    public sealed class Wave
    {
        public string Name = "";
        public List<WaveSample> Samples = new();
        public int First;                                   // the sample of notes the map does not cover
        public List<(int Low, int High, int Sample, int Shift)> Map;    // MIDI notes; Shift: semitones added to the note played
        public int[] Env = { 15, 15, 0, 0, 15, 15 };        // AR D1R DL D2R RR RC
        public int[] Lfo = { 0, 0, 0 };                     // rate, vibrato, tremolo
        public bool Damp, Reverb, LfoOff, Direct = true;
        public List<string> Ignored = new();
    }

    public sealed class Voice
    {
        public string Name = ""; public int Ops, Fb, Alg; public int[][] Op;    // AR DR RR SL TL KSL ML AM VIB EGT KSR WS
        public List<string> Ignored = new();
    }

    static bool Is(byte[] b, int at, string text) => at + text.Length <= b.Length && Encoding.ASCII.GetString(b, at, text.Length) == text;
    static int U16(byte[] b, int at) => b[at] | b[at + 1] << 8;
    static int S16(byte[] b, int at) => (short)U16(b, at);
    static int S32(byte[] b, int at) => b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24;
    static string CString(byte[] b, ref int at)
    {
        int e = at;
        while (e < b.Length && b[e] != 0) e++;
        string s = Encoding.UTF8.GetString(b, at, e - at);
        at = e + 1;
        return s;
    }

    // The type of a new-format instrument file, or an error text.
    static string Head(byte[] b, out int version, out int type)
    {
        version = type = 0;
        if (Is(b, 0, "-Furnace instr.-")) return "it is in Furnace's old instrument format (save it again with a current Furnace)";
        if (b.Length < 8 || !(Is(b, 0, "FINS") || Is(b, 0, "FINB"))) return "it is not a Furnace instrument file";
        version = U16(b, 4); type = U16(b, 6);
        return null;
    }

    public static Wave ReadWave(byte[] b, out string error)
    {
        error = Head(b, out int version, out int type);
        if (error != null) return null;
        if (type != TypeMultiPcm) { error = $"it is a Furnace instrument of type {type}: #opl4wav takes a MultiPCM instrument (type {TypeMultiPcm})" + (type == TypeOpl ? "; an OPL instrument goes to #opl3voice" : ""); return null; }
        Wave w = new(); int first = 0; (int freq, int map)[] notes = null; List<(int index, int at)> list = null;
        for (int p = 8; p + 4 <= b.Length;)
        {
            string code = Encoding.ASCII.GetString(b, p, 2);
            if (code == "EN") break;
            int len = U16(b, p + 2), q = p + 4;
            if (q + len > b.Length) { error = "the file is cut short"; return null; }
            p = q + len;
            if (code == "NA") { int at = q; w.Name = CString(b, ref at); }
            else if (code == "SM" && len >= 4)
            {
                first = S16(b, q);
                if ((b[q + 2] & 1) != 0)
                {
                    // Version 246 on: 180 entries from note 0; before, 120 from C-0 (Furnace's note 60).
                    notes = new (int, int)[180];
                    for (int i = 0; i < 180; i++) notes[i] = (i, -1);
                    int low = version >= 246 ? 0 : 60;
                    for (int note = low, at = q + 4; note < 180 && at + 4 <= q + len; note++, at += 4)
                    {
                        int freq = S16(b, at);
                        if (version < 246) freq += 60;
                        if (version < 152) freq = note;
                        notes[note] = (freq, S16(b, at + 2));
                    }
                }
            }
            else if (code == "MP" && len >= 9)
            {
                for (int i = 0; i < 6; i++) w.Env[i] = b[q + i] & 15;
                for (int i = 0; i < 3; i++) w.Lfo[i] = b[q + 6 + i] & 7;
                if (version >= 221 && len >= 10)
                {
                    w.Damp = (b[q + 9] & 1) != 0; w.Reverb = (b[q + 9] & 2) != 0; w.LfoOff = (b[q + 9] & 4) != 0; w.Direct = (b[q + 9] & 8) != 0;
                }
            }
            else if (code == "LS" && len >= 2)
            {
                int n = U16(b, q);
                if (len < 2 + 6 * n) { error = "its list of samples is cut short"; return null; }
                list = new();
                for (int i = 0; i < n; i++) list.Add((U16(b, q + 2 + 2 * i), S32(b, q + 2 + 2 * n + 4 * i)));
            }
            else w.Ignored.Add(code);
        }
        if (list == null || list.Count == 0) { error = "it holds no samples (an instrument that uses the samples of a song file: save the instrument from Furnace with its samples)"; return null; }
        Dictionary<int, int> remap = new();
        foreach (var (index, at) in list)
        {
            WaveSample s = Smp2(b, at, out error);
            if (s == null) return null;
            remap[index] = w.Samples.Count;
            w.Samples.Add(s);
        }
        w.First = remap.TryGetValue(first, out int f0) ? f0 : 0;
        if (notes != null)
        {
            // Furnace's note 60 is C-0, MIDI 12: ranges of notes with the same sample and shift.
            w.Map = new();
            for (int note = 0; note < 180; note++)
            {
                var (freq, map) = notes[note];
                if (map < 0 || !remap.TryGetValue(map, out int sample)) continue;
                int midi = note - 48, shift = freq - note;
                if (midi < 0 || midi > 127) continue;
                if (w.Map.Count > 0 && w.Map[^1].High == midi - 1 && w.Map[^1].Sample == sample && w.Map[^1].Shift == shift)
                    w.Map[^1] = (w.Map[^1].Low, midi, sample, shift);
                else w.Map.Add((midi, midi, sample, shift));
            }
            if (w.Map.Count == 0) w.Map = null;
        }
        return w;
    }

    // An SMP2 block: the size, the name, the length in samples, two rates, the depth, the loop's
    // direction, flags, the loop's start and end, 16 bytes of ROM regions, the data.
    static WaveSample Smp2(byte[] b, int p, out string error)
    {
        error = null;
        if (p < 0 || !Is(b, p, "SMP2")) { error = "a sample of the file is not a Furnace sample block (SMP2)"; return null; }
        p += 8;
        CString(b, ref p);
        if (p + 40 > b.Length) { error = "a sample of the file is cut short"; return null; }
        int length = S32(b, p), rate = S32(b, p + 8), depth = b[p + 12], mode = b[p + 13];
        int loopStart = S32(b, p + 16), loopEnd = S32(b, p + 20);
        p += 40;
        if (length < 0 || length > 16_000_000) { error = "a sample of the file is cut short"; return null; }
        WaveSample s = new() { Rate = rate, Pcm = new short[length] };
        long need = depth == 8 ? length : depth == 14 ? (length * 3L + 1) / 2 : depth == 16 ? length * 2L : 0;
        if (need == 0 && length > 0 || depth is not (8 or 14 or 16)) { error = $"a sample of the file is in a format the OPL4 does not play (Furnace depth {depth}): 8, 12 and 16 bits are taken"; return null; }
        if (p + need > b.Length) { error = "a sample of the file is cut short"; return null; }
        if (depth == 8) { s.Bits = 8; for (int i = 0; i < length; i++) s.Pcm[i] = (short)((sbyte)b[p + i] << 8); }
        else if (depth == 16) { s.Bits = 16; for (int i = 0; i < length; i++) s.Pcm[i] = (short)U16(b, p + 2 * i); }
        else
        {
            // 12 bits, two samples in three bytes: the first's high 8 bits, both low nibbles, the second's high 8 bits.
            s.Bits = 12;
            for (int i = 0, j = p; i < length; i += 2, j += 3)
            {
                s.Pcm[i] = (short)(b[j] << 8 | (b[j + 1] << 4 & 0xF0));
                if (i + 1 < length) s.Pcm[i + 1] = (short)(b[j + 2] << 8 | (b[j + 1] & 0xF0));
            }
        }
        if (loopStart >= 0 && loopEnd > loopStart) { s.LoopStart = loopStart; s.LoopEnd = Math.Min(loopEnd, length); s.LoopMode = mode; }
        return s;
    }

    public static Voice ReadVoice(byte[] b, out string error)
    {
        error = Head(b, out int version, out int type);
        if (error != null) return null;
        if (type != TypeOpl) { error = $"it is a Furnace instrument of type {type}: #opl3voice takes an OPL instrument (type {TypeOpl})" + (type == TypeMultiPcm ? "; a MultiPCM instrument goes to #opl4wav" : ""); return null; }
        Voice v = new(); List<int[]> ops = null;
        for (int p = 8; p + 4 <= b.Length;)
        {
            string code = Encoding.ASCII.GetString(b, p, 2);
            if (code == "EN") break;
            int len = U16(b, p + 2), q = p + 4;
            if (q + len > b.Length) { error = "the file is cut short"; return null; }
            p = q + len;
            if (code == "NA") { int at = q; v.Name = CString(b, ref at); }
            else if (code == "FM" && len >= 4)
            {
                int count = b[q] & 15, enabled = b[q] >> 4;
                v.Alg = b[q + 1] >> 4 & 7; v.Fb = b[q + 1] & 7; v.Ops = (b[q + 3] & 32) != 0 ? 4 : 2;
                ops = new();
                for (int i = 0, d = q + (version >= 224 ? 5 : 4); i < count && d + 8 <= q + len; i++, d += 8)
                {
                    bool on = (enabled >> i & 1) != 0;
                    ops.Add(new[]
                    {
                        Math.Min(15, b[d + 2] & 31), Math.Min(15, b[d + 3] & 31), b[d + 5] & 15, b[d + 5] >> 4,
                        on ? Math.Min(63, b[d + 1] & 127) : 63, b[d + 3] >> 5 & 3, b[d] & 15,
                        b[d + 3] >> 7, b[d + 2] >> 5 & 1, b[d + 1] >> 7, b[d] >> 7, b[d + 7] & 7,
                    });
                }
            }
            else if (code != "LD") v.Ignored.Add(code);
        }
        if (ops == null) { error = "it holds no FM data"; return null; }
        if (ops.Count < v.Ops) { error = $"it holds {ops.Count} operator(s) of its {v.Ops}"; return null; }
        v.Alg &= v.Ops == 4 ? 3 : 1;
        // Furnace keeps the operators of a 4-operator voice as 1, 3, 2, 4.
        v.Op = new int[v.Ops][];
        for (int k = 0; k < v.Ops; k++) v.Op[k] = ops[v.Ops == 4 ? new[] { 0, 2, 1, 3 }[k] : k];
        return v;
    }
}
