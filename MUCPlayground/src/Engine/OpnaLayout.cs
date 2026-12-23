using System.Buffers.Binary;
using MDPlayer.MucoNative;
using mucomDotNET.Common;
using mucomDotNET.Driver;
using musicDriverInterface;

namespace MucPlayground;

// The shared compiler owns all MUB bytes, tags and tempo writes. Only the
// editor needs the positions of the played events in the original source.
internal static class OpnaLayout
{
    internal static void AlignTrace(CompileResult result)
    {
        byte[] mub = result.Mub;
        MmlDatum[] trace = result.Data;
        bool classic = MucoMsxMubWriter.IsMub8(mub);
        if (!classic && !mub.AsSpan().StartsWith("muPb0100"u8)) return;
        if (!classic && trace.Length >= 8 && trace[0].dat == 'm')
        {
            // The trace compiler uses ten pages per part. The exported
            // directory can retain only 11, 20 (FM3) or 110 OPNA pages.
            int count = BinaryPrimitives.ReadUInt16LittleEndian(mub.AsSpan(12));
            if (count is not (11 or 20 or 110)) return;
            var info = new MUBHeader(trace, myEncoding.Default).mupb;
            if (info?.pages.Length != 550) return;
            const int counts = 163, entries = counts + 55;
            int entry = 0, offset = entries + 8 * count + 8;
            var mapped = new MmlDatum[mub.Length];
            for (int part = 0; part < 11; part++)
            {
                for (int i = 0; i < mub[counts + part]; i++, entry++)
                {
                    var notes = info.pages[part * 10 + i].data;
                    int size = BinaryPrimitives.ReadInt32LittleEndian(mub.AsSpan(entries + 8 * entry));
                    // A Timer B prefix inserted by the writer has no source location.
                    int prefix = size - notes.Length;
                    if (prefix != 0 && (entry != 0 || prefix != 3)) return;
                    notes.CopyTo(mapped, offset + prefix);
                    offset += size;
                }
            }
            result.Data = mapped;
            return;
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
}
