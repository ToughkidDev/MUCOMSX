using System.Text;

namespace MucPlayground;

// An album of #opl4 stream MUBs in one file (msPa 0100, docs/OPL4_STREAM_MUB.TXT section 7).
// The songs of an album often load the same samples: each wave's samples are kept once and the
// songs point at them. Every song comes back byte for byte as the .mub it was.
public static class Opl4Album
{
    public const int HeaderSize = 32, SongEntry = 32, WaveEntry = 8;
    const int WaveHeaders = 128 * 12;

    public static bool IsAlbum(byte[] d) => d != null && d.Length >= HeaderSize && d[0] == 'm' && d[1] == 's' && d[2] == 'P' && d[3] == 'a';

    // The waves of a stream MUB's sample block as the pieces of the block they take: where they
    // start in the block, in order, the last running to its end. Null when the block is not
    // 128 headers and then the waves one after another (the file is then kept whole).
    static int[] Pieces(byte[] f, out int blockAt, out int blockSize)
    {
        blockAt = 0; blockSize = 0;
        if (!Opl4Mub.IsStream(f) || Encoding.ASCII.GetString(f, 4, 4) is not ("0100" or "0101")) return null;
        blockAt = BitConverter.ToInt32(f, 0x20); blockSize = BitConverter.ToInt32(f, 0x24);
        if (blockAt <= 0 || blockSize <= WaveHeaders || (long)blockAt + blockSize > f.Length) return null;
        SortedSet<int> starts = new();
        for (int w = 0; w < 128; w++)
        {
            int h = blockAt + w * 12;
            bool used = false;
            for (int i = 0; i < 12; i++) used |= f[h + i] != 0;
            if (!used) continue;
            int start = ((f[h] & 0x3F) << 16 | f[h + 1] << 8 | f[h + 2]) - 0x200000;
            if (start < WaveHeaders || start >= blockSize) return null;
            starts.Add(start);
        }
        if (starts.Count == 0 || starts.Min != WaveHeaders) return null;
        return starts.ToArray();
    }

    // songs: (name, .mub). The name is kept as it is given (a path inside the album: "a/b.mub").
    public static byte[] Pack(IList<(string Name, byte[] Data)> songs)
    {
        if (songs.Count > 65535) throw new ArgumentException("An album holds at most 65,535 songs.");
        List<byte[]> pool = new();
        Dictionary<string, int> found = new();
        List<(byte[] record, int[] ids, int blockAt)> parts = new();
        foreach (var (_, f) in songs)
        {
            int[] starts = Pieces(f, out int blockAt, out int blockSize);
            if (starts == null) { parts.Add((f, Array.Empty<int>(), 0)); continue; }
            int[] ids = new int[starts.Length];
            for (int j = 0; j < starts.Length; j++)
            {
                int from = blockAt + starts[j], to = blockAt + (j + 1 < starts.Length ? starts[j + 1] : blockSize);
                byte[] body = f.AsSpan(from, to - from).ToArray();
                string key = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(body)) + ":" + body.Length;
                if (!found.TryGetValue(key, out int id))
                {
                    id = pool.Count;
                    if (id > 65535) throw new ArgumentException("An album holds at most 65,536 different waves.");
                    pool.Add(body); found[key] = id;
                }
                ids[j] = id;
            }
            int keep = blockAt + WaveHeaders, after = blockAt + blockSize;
            byte[] record = new byte[keep + f.Length - after];
            Array.Copy(f, record, keep);
            Array.Copy(f, after, record, keep, f.Length - after);
            parts.Add((record, ids, blockAt));
        }

        MemoryStream b = new();
        b.Write(new byte[HeaderSize + songs.Count * SongEntry + pool.Count * WaveEntry]);
        byte[] table = new byte[songs.Count * SongEntry];
        for (int s = 0; s < songs.Count; s++)
        {
            var (record, ids, blockAt) = parts[s];
            int e = s * SongEntry;
            void Put(int at, long v) => BitConverter.GetBytes((uint)v).CopyTo(table, e + at);
            byte[] name = Encoding.UTF8.GetBytes(songs[s].Name);
            if (name.Length > 255) throw new ArgumentException($"The name is too long: {songs[s].Name}");
            Put(0x00, b.Length); Put(0x04, record.Length); b.Write(record);
            Put(0x08, songs[s].Data.Length); Put(0x0C, Crc32(songs[s].Data));
            Put(0x10, ids.Length > 0 ? blockAt : 0);
            table[e + 0x14] = (byte)ids.Length; table[e + 0x15] = (byte)(ids.Length >> 8);
            Put(0x18, ids.Length > 0 ? b.Length : 0);
            foreach (int id in ids) { b.WriteByte((byte)id); b.WriteByte((byte)(id >> 8)); }
            Put(0x1C, b.Length); b.WriteByte((byte)name.Length); b.Write(name);
        }
        byte[] waves = new byte[pool.Count * WaveEntry];
        for (int w = 0; w < pool.Count; w++)
        {
            BitConverter.GetBytes((uint)b.Length).CopyTo(waves, w * WaveEntry);
            BitConverter.GetBytes((uint)pool[w].Length).CopyTo(waves, w * WaveEntry + 4);
            b.Write(pool[w]);
        }
        byte[] file = b.ToArray();
        Encoding.ASCII.GetBytes("msPa0100").CopyTo(file, 0);
        file[0x08] = (byte)songs.Count; file[0x09] = (byte)(songs.Count >> 8);
        file[0x0A] = (byte)pool.Count; file[0x0B] = (byte)(pool.Count >> 8);
        BitConverter.GetBytes((uint)HeaderSize).CopyTo(file, 0x0C);
        BitConverter.GetBytes((uint)(HeaderSize + table.Length)).CopyTo(file, 0x10);
        table.CopyTo(file, HeaderSize);
        waves.CopyTo(file, HeaderSize + table.Length);
        return file;
    }

    // (0 for one whose table is not all there: a file cut short)
    public static int Count(byte[] album)
    {
        if (!IsAlbum(album) || album.Length < HeaderSize) return 0;
        int n = BitConverter.ToUInt16(album, 0x08); long at = BitConverter.ToUInt32(album, 0x0C);
        return at >= HeaderSize && at + (long)n * SongEntry <= album.Length ? n : 0;
    }

    public static string Name(byte[] album, int song)
    {
        if (song < 0 || song >= Count(album)) return "";
        int e = BitConverter.ToInt32(album, 0x0C) + song * SongEntry, at = BitConverter.ToInt32(album, e + 0x1C);
        if (at <= 0 || at >= album.Length || at + 1 + album[at] > album.Length) return $"{song + 1}.mub";     // (damaged)
        return Encoding.UTF8.GetString(album, at + 1, album[at]);
    }

    // The song as its .mub; null (and why) when the album is damaged.
    public static byte[] Song(byte[] album, int song, out string error)
    {
        error = null;
        try
        {
            if (!IsAlbum(album) || Encoding.ASCII.GetString(album, 4, 4) != "0100") { error = "Not an msPa 0100 album."; return null; }
            if (song < 0 || song >= Count(album)) { error = "No such song in the album."; return null; }
            int e = BitConverter.ToInt32(album, 0x0C) + song * SongEntry, waves = BitConverter.ToInt32(album, 0x10);
            int at = BitConverter.ToInt32(album, e), size = BitConverter.ToInt32(album, e + 4), full = BitConverter.ToInt32(album, e + 8);
            uint crc = BitConverter.ToUInt32(album, e + 0x0C);
            int blockAt = BitConverter.ToInt32(album, e + 0x10), k = BitConverter.ToUInt16(album, e + 0x14), ids = BitConverter.ToInt32(album, e + 0x18);
            if (full < 0 || full > 64 << 20) { error = $"The album's song {song + 1} does not come back as it was (damaged file)."; return null; }
            byte[] f = new byte[full];
            int keep = k > 0 ? blockAt + WaveHeaders : size, o = keep;
            Array.Copy(album, at, f, 0, keep);
            for (int j = 0; j < k; j++)
            {
                int w = waves + BitConverter.ToUInt16(album, ids + j * 2) * WaveEntry;
                int from = BitConverter.ToInt32(album, w), len = BitConverter.ToInt32(album, w + 4);
                Array.Copy(album, from, f, o, len); o += len;
            }
            Array.Copy(album, at + keep, f, o, size - keep); o += size - keep;
            if (o != full || Crc32(f) != crc) { error = $"The album's song {song + 1} does not come back as it was (damaged file)."; return null; }
            return f;
        }
        catch (Exception x) when (x is ArgumentException or IndexOutOfRangeException or OverflowException)
        {
            error = "The album is damaged."; return null;
        }
    }

    static uint[] crcTable;
    public static uint Crc32(byte[] d)
    {
        if (crcTable == null)
        {
            uint[] t = new uint[256];
            for (uint i = 0; i < 256; i++) { uint c = i; for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1; t[i] = c; }
            crcTable = t;
        }
        uint r = 0xFFFFFFFF;
        foreach (byte x in d) r = crcTable[(r ^ x) & 0xFF] ^ (r >> 8);
        return r ^ 0xFFFFFFFF;
    }
}
