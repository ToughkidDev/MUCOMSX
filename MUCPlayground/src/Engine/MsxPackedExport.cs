using System.Buffers.Binary;
using System.Text;
using MDPlayer.MucoNative;

namespace MucPlayground;

// Convert the pinned PackedMubContainer writer's output to the muc2mub layout.
// msPb0100..0102 use another directory and must pass through unchanged.
internal static class MsxPackedExport
{
    public static byte[] Adapt(byte[] mub, byte[] originalSource)
    {
        if (mub.Length < 34 || !mub.AsSpan().StartsWith("msPb010"u8)
            || !(mub[7] is >= (byte)'3' and <= (byte)'9' or (byte)'A')) return mub;
        int tags = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(18));
        int tagSize = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(22));
        if (tags < 34 || tags > mub.Length || tagSize != mub.Length - tags) return mub;

        byte[] extra = AdditionalTags(originalSource);
        if (mub.AsSpan(tags).EndsWith(extra)) extra = Array.Empty<byte>();
        var edits = new List<(int Directory, int Position)>(3);
        if ((mub[26] & 32) != 0) FindHeaderTempos(mub, tags, originalSource, edits);
        if (edits.Count == 0 && extra.Length == 0) return mub;

        const int eventBytes = 6;
        int newTags = tags - eventBytes * edits.Count;
        byte[] result = new byte[newTags + tagSize + extra.Length];
        int read = 0, write = 0;
        foreach (var (directory, position) in edits)
        {
            int n = position - read;
            Buffer.BlockCopy(mub, read, result, write, n);
            read = position + eventBytes;
            write += n;
            var entry = result.AsSpan(directory, 8);
            int size = BinaryPrimitives.ReadInt32LittleEndian(entry);
            int loop = BinaryPrimitives.ReadInt32LittleEndian(entry[4..]);
            BinaryPrimitives.WriteInt32LittleEndian(entry, size - eventBytes);
            if (loop >= eventBytes) BinaryPrimitives.WriteInt32LittleEndian(entry[4..], loop - eventBytes);
        }
        Buffer.BlockCopy(mub, read, result, write, mub.Length - read);
        extra.CopyTo(result, newTags + tagSize);
        BinaryPrimitives.WriteInt32LittleEndian(result.AsSpan(18), newTags);
        BinaryPrimitives.WriteInt32LittleEndian(result.AsSpan(22), tagSize + extra.Length);
        return result;
    }

    // PTAG_BOTH emits the original PCM rows first (the player reads a bounded
    // tag prefix), then the descriptive rows in source order. Latin1 is a
    // one-to-one mapping here, so Shift-JIS names are never transcoded.
    private static byte[] AdditionalTags(byte[] source)
    {
        string header = Encoding.Latin1.GetString(MucoMsxMubWriter.HeaderText(source));
        var pcm = new StringBuilder();
        var info = new StringBuilder();
        foreach (string row in header.Split("\r\n", StringSplitOptions.RemoveEmptyEntries))
        {
            int end = row.AsSpan().IndexOfAny(' ', '\t');
            switch ((end < 0 ? row : row[..end]).ToUpperInvariant())
            {
                case "#PCM": pcm.Append(row).Append("\r\n"); break;
                case "#COMPOSER":
                case "#AUTHOR":
                case "#COMMENT": info.Append(row).Append("\r\n"); break;
            }
        }
        return Encoding.Latin1.GetBytes(pcm.Append(info).ToString());
    }

    // PackedMubContainer always forces the DotNet driver. muc2mub instead
    // chooses classic (header only) vs. extended (timed write) as it reaches
    // each SSG t/T. Only fold a literal leading tempo that equals the packed
    // timer, before any extended OPNA part. Never scan events for a byte string:
    // an explicit register write, a later tempo or a loop may look identical.
    private static void FindHeaderTempos(byte[] mub, int tags, byte[] source,
        List<(int Directory, int Position)> edits)
    {
        const int counts = 34 + 5 * 25 + 4; // five chip descriptors + OPNA instrument/PCM IDs
        const int directory = counts + 55;
        if (tags < directory || mub[9] != 5 || mub[10] != 55 || mub[11] != 0) return;
        int pages = BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(12));
        int banks = BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(14))
                  + BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(16));
        int pos = directory + 8 * pages + 4 * banks;
        if (pos > tags - 3 || mub[pos] != 0xfa || mub[pos + 1] != 0x26) return;
        byte timer = mub[pos + 2];
        int? mask = null;
        int index = 0;
        for (int part = 0; part <= 5; part++)
        {
            for (int page = 0; page < mub[counts + part]; page++, index++)
            {
                if (index >= pages) return;
                int entry = directory + 8 * index;
                int size = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(entry));
                if (size < 0 || size > tags - pos) return;
                if (part >= 3 && page == 0 && size > 6 && mub[pos + 5] == timer
                    && mub.AsSpan(pos, 5).SequenceEqual(new byte[] { 0xff, 0xf7, 0, 0, 0x26 }))
                {
                    int loop = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(entry + 4));
                    if (loop == -1 || (loop >= 6 && loop < size))
                    {
                        mask ??= HeaderTempoParts(source);
                        if ((mask.Value & (1 << part)) != 0) edits.Add((entry, pos));
                    }
                }
                pos += size;
            }
        }
    }

    private static int HeaderTempoParts(byte[] source)
    {
        // Only OPNA tracks participate in the legacy pass. Macro definitions
        // are global, but only calls on earlier tracks can force extended mode
        // before a leading t/T (e.g. nesting past four calls in D affects E/F).
        var preceding = new StringBuilder();
        var tracks = new StringBuilder[6];
        for (int i = 0; i < tracks.Length; i++) tracks[i] = new StringBuilder();
        foreach (string raw in Encoding.Latin1.GetString(source).Replace('\r', '\n').Split('\n'))
        {
            int comment = raw.IndexOf(';');
            string row = (comment < 0 ? raw : raw[..comment]).TrimEnd(' ', '\t');
            if (row.Length == 0) continue;
            if (row[0] == '#')
            {
                if (row.StartsWith("#OPNA1RhythmMute", StringComparison.OrdinalIgnoreCase)) return 0;
                var macro = row.AsSpan(1).TrimStart();
                if (macro.StartsWith("*") && !BasicOpna(macro)) return 0;
                preceding.Append(row).Append('\n');
                continue;
            }
            if (row[0] < 'A' || row[0] > 'K') continue;
            int end = row.AsSpan().IndexOfAny(' ', '\t');
            if (end < 1) continue;
            if (end != 1) return 0; // leave page labels and combined parts alone
            if (row[0] <= 'F') tracks[row[0] - 'A'].Append(row).Append('\n');
        }
        int mask = 0;
        for (int part = 0; part <= 5; part++)
        {
            string rows = tracks[part].ToString();
            if (rows.Length == 0) continue;
            if (part >= 3 && rows.AsSpan(1).TrimStart()[0] is 't' or 'T')
            {
                if (!MucomCompileMode.PrefersClassic(Encoding.Latin1.GetBytes(preceding.ToString()))) break;
                mask |= 1 << part;
            }
            if (!BasicOpna(rows.AsSpan())) break;
            preceding.Append(rows);
        }
        return mask;
    }

    // PrefersClassic checks the tags and macro depth. Also require preceding
    // rows to be plain OPNA: commands such as x, l%, four-operand y, ** or
    // a wide macro ID already require extended timed writes. On ambiguous
    // syntax leave the original events in place.
    private static bool BasicOpna(ReadOnlySpan<char> body)
    {
        if (body.Contains("l%", StringComparison.Ordinal)) return false;
        foreach (char c in body)
            if (!" \t\r\n0123456789+-.,%[]<>@&^*{}abcdefglorqtvABCDEFPLT".Contains(c)) return false;
        int p;
        while ((p = body.IndexOf('*')) >= 0)
        {
            body = body[(p + 1)..].TrimStart();
            int end = 0;
            while (end < body.Length && char.IsAsciiDigit(body[end])) end++;
            if (!byte.TryParse(body[..end], out _)) return false;
            body = body[end..];
        }
        return true;
    }
}
