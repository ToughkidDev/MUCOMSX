using System.Buffers.Binary;
using MDPlayer.MucoNative;
using mucomDotNET.Common;
using mucomDotNET.Driver;
using musicDriverInterface;

namespace MucPlayground;

// MucoMSX v1.6.0 stores an OPNA song in MUB8 or in one of three muPb
// directories. The upstream compiler gives us MUB8 or a 550-page directory.
// Play the actual export, moving the editor's note locations along with the music.
internal static class OpnaLayout
{
    // Page zero counts too. C0..C9 selects the FM3 layout, a page number
    // on any other part selects the wide layout (AUX_IMPL_PREFIX).
    static int PageCount(byte[] source)
    {
        int count = 11;
        for (int start = 0, end; start < source.Length; start = end + 1)
        {
            end = start;
            while (end < source.Length && source[end] != '\n' && source[end] != '\r') end++;
            int pages = count;
            int p = start;
            while (p < end && source[p] >= 'A' && source[p] <= 'K')
            {
                int part = source[p++];
                if (p >= end || source[p] < '0' || source[p] > '9') continue;
                pages = part == 'C' ? Math.Max(pages, 20) : 110;
                while (p < end && source[p] >= '0' && source[p] <= '9') p++;
            }
            if (p < end && (source[p] == ' ' || source[p] == '\t')) count = pages;
        }
        return count;
    }

    static bool Unused(MupbInfo.PageDefine page) =>
        page.length == 1 && page.data[0].dat == 0 && page.loopPoint == -1;

    // Repack only a five-group directory with music on OPNA 1 alone.
    // Preserve upstream formats that use additional sound chips or banks.
    internal static void Finish(CompileResult result, byte[] original, byte[] source, int tempo)
    {
        byte[] mub = result.Mub;
        MmlDatum[] trace = result.Data;
        bool classic = MucoMsxMubWriter.IsMub8(mub);
        if (!classic && !mub.AsSpan().StartsWith("muPb0100"u8)) return;
        if (!classic && BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(12)) == 550)
        {
            var raw = new MUBHeader(trace, myEncoding.Default);
            var info = raw.mupb;
            if (info == null || info.chips.Length != 5 || info.instruments.Length > 1 ||
                info.pcms.Length > 1 || raw.jumpcount != 0 || info.parts.Length != 55 ||
                info.parts.Any(p => p.pageCount != 10) || info.pages.Skip(110).Any(p => !Unused(p)) ||
                (info.pcms.Length == 1 && info.chips[0].pcmNumber.Length == 0)) return;
            Repack(result, info, original, tempo < 0 ? MucoMsxMubWriter.DefaultTempo : (byte)tempo);
            return;
        }

        // A leading macro definition is both code and part of the saved
        // header. Undo just the length-preserving normalization in that copy.
        if (original != source)
        {
            int offset = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(classic ? 12 : 18));
            byte[] tags = MucoMsxMubWriter.HeaderText(original);
            if (offset > 0 && offset <= mub.Length && mub.AsSpan(offset).StartsWith(MucoMsxMubWriter.HeaderText(source)))
                tags.CopyTo(mub, offset);
        }

        // In the non-paged case the traced compiler result is a MUB8.
        // Classic exports keep the same DATA prefix. Extended exports
        // replace the part table and may prepend one Timer B write to A.
        if (trace.Length < 0x50 || trace[0].dat != 'M') return;
        int Word(int at) => (byte)trace[at].dat | ((byte)trace[at + 1].dat << 8);
        int data = Word(4);
        result.Data = new MmlDatum[mub.Length];
        if (classic)
        {
            int length = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(8)) - 1;
            Array.Copy(trace, data, result.Data, 0x50, Math.Min(length, trace.Length - data));
            return;
        }
        int pages = BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(12));
        const int directory = 218; // 34-byte header + 129 chip bytes + 55 part counts
        int next = directory + 8 * pages + 8;
        int src = data + 5 + Word(data + 6);
        // The first two legacy part offsets wrap at 64 KiB.
        ushort aLength = unchecked((ushort)(Word(data + 10) - Word(data + 6)));
        for (int page = 0; page < pages; page++)
        {
            int size = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(directory + page * 8));
            if (page % (pages / 11) == 0)
            {
                int prefix = page == 0 && unchecked((ushort)(size - aLength)) == 3 ? 3 : 0;
                Array.Copy(trace, src, result.Data, next + prefix, size - prefix);
                src += size - prefix;
            }
            next += size;
        }
    }

    static void Repack(CompileResult result, MupbInfo info, byte[] source, byte tempo)
    {
        int count = PageCount(source);
        var parts = new byte[55];
        Array.Fill(parts, (byte)(count == 110 ? 10 : 1), 0, 11);
        if (count == 20) parts[2] = 10;
        for (int i = 0; i < 110; i++)
            if (i % 10 >= parts[i / 10] && !Unused(info.pages[i])) return;
        var pages = info.pages.Where((page, i) => i % 10 < parts[i / 10]).ToArray();
        var a = pages[0].data;
        byte[] prefix = count != 110 && a.Length >= 3 && a[0].dat == 0xfa && a[1].dat == 0x26 && a[2].dat == tempo
            ? Array.Empty<byte>() : new byte[] { 0xfa, 0x26, tempo };
        byte[] voices = info.instruments.FirstOrDefault()?.data;
        if (voices == null || voices.Length == 0) voices = new byte[] { 0 };
        byte[] pcm = info.pcms.FirstOrDefault()?.data ?? Array.Empty<byte>();
        byte[] tags = MucoMsxMubWriter.ExtendedTags(source);
        int tagStart = 218 + count * 8 + 8 + pages.Sum(p => p.data.Length) + prefix.Length + voices.Length + pcm.Length;
        result.Mub = new byte[tagStart + tags.Length];
        result.Data = new MmlDatum[result.Mub.Length];
        using var stream = new MemoryStream(result.Mub);
        using var w = new BinaryWriter(stream);
        w.Write("muPb0100"u8);
        w.Write((byte)5); w.Write((byte)5);
        w.Write((ushort)55); w.Write((ushort)count);
        w.Write((ushort)1); w.Write((ushort)1);
        w.Write(tagStart); w.Write(tags.Length);
        w.Write(0); w.Write(0);
        foreach (var chip in info.chips)
        {
            w.Write((ushort)chip.indexNumber); w.Write(chip.identifyNumber); w.Write(chip.masterClock);
            w.Write(0); w.Write(1); w.Write(0); w.Write((byte)11);
            for (int bank = 0; bank < 2; bank++)
            {
                w.Write((byte)(chip.indexNumber == 0 ? 1 : 0));
                if (chip.indexNumber == 0) w.Write((ushort)0);
            }
        }
        w.Write(parts);
        foreach (var page in pages)
        {
            int extra = page == pages[0] ? prefix.Length : 0;
            w.Write(page.data.Length + extra);
            w.Write(page.loopPoint < 0 ? -1 : page.loopPoint + extra);
        }
        w.Write(voices.Length); w.Write(pcm.Length);
        w.Write(prefix);
        foreach (var page in pages)
        {
            page.data.CopyTo(result.Data, (int)stream.Position);
            foreach (var d in page.data) w.Write((byte)d.dat);
        }
        w.Write(voices); w.Write(pcm); w.Write(tags);
    }
}
