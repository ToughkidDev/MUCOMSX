// msPa 0100: an album of #opl4 stream MUBs in one file, each wave's samples kept once
// (docs/OPL4_STREAM_MUB.TXT section 7; written by Opl4Album.cs). This reads the songs back,
// each the .mub it was (checked with its CRC-32).

const HEADERS = 128 * 12;

export function isAlbum(data) {
  const b = new Uint8Array(data, 0, Math.min(8, data.byteLength));
  return b.length === 8 && String.fromCharCode(...b) === 'msPa0100';
}

let crcTable = null;
function crc32(b) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let r = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) r = crcTable[(r ^ b[i]) & 0xFF] ^ (r >>> 8);
  return (r ^ 0xFFFFFFFF) >>> 0;
}

// The album's songs: [{ name, size, get() }], get() giving the .mub (an ArrayBuffer), or
// throwing when the song in it is damaged. Null when the data is not an album; throws when its
// table is damaged.
export function albumSongs(data) {
  if (!isAlbum(data)) return null;
  const v = new DataView(data), u = new Uint8Array(data);
  if (u.length < 32 || v.getUint32(12, true) + v.getUint16(8, true) * 32 > u.length) throw new Error('damaged album');
  const count = v.getUint16(8, true), songs = v.getUint32(12, true), waves = v.getUint32(16, true);
  const out = [];
  for (let s = 0; s < count; s++) {
    const e = songs + s * 32;
    const at = v.getUint32(e, true), size = v.getUint32(e + 4, true), full = v.getUint32(e + 8, true), crc = v.getUint32(e + 12, true);
    const block = v.getUint32(e + 16, true), k = v.getUint16(e + 20, true), ids = v.getUint32(e + 24, true), nameAt = v.getUint32(e + 28, true);
    const name = nameAt < u.length ? new TextDecoder().decode(u.subarray(nameAt + 1, nameAt + 1 + u[nameAt])) : `${s + 1}.mub`;
    out.push({
      name, size: full,
      get() {
        if (full > 64 << 20) throw new Error('damaged album');
        const f = new Uint8Array(full), keep = k ? block + HEADERS : size;
        let o = 0;
        const put = (from, len) => { if (len < 0 || o + len > full || from + len > u.length) throw new Error('damaged album'); f.set(u.subarray(from, from + len), o); o += len; };
        put(at, keep);
        if (k && ids + k * 2 > u.length) throw new Error('damaged album');
        for (let j = 0; j < k; j++) {
          const w = waves + v.getUint16(ids + j * 2, true) * 8;
          if (w + 8 > u.length) throw new Error('damaged album');
          put(v.getUint32(w, true), v.getUint32(w + 4, true));
        }
        put(at + keep, size - keep);
        if (o !== full || crc32(f) !== crc) throw new Error('damaged album');
        return f.buffer;
      },
    });
  }
  return out;
}

// The waves of a stream MUB's sample block as the pieces of the block they take (where each
// starts, in order; the last runs to the block's end), as Opl4Album.cs finds them. Null: the
// file is kept whole.
function pieces(f) {
  const v = new DataView(f.buffer, f.byteOffset, f.byteLength);
  if (f.length < 64 || !['msPs0100', 'msPs0101'].includes(String.fromCharCode(...f.subarray(0, 8)))) return null;
  const blockAt = v.getUint32(0x20, true), blockSize = v.getUint32(0x24, true);
  if (blockAt <= 0 || blockSize <= HEADERS || blockAt + blockSize > f.length) return null;
  const starts = new Set();
  for (let w = 0; w < 128; w++) {
    const h = blockAt + w * 12;
    if (!f.subarray(h, h + 12).some((x) => x)) continue;
    const start = ((f[h] & 0x3F) << 16 | f[h + 1] << 8 | f[h + 2]) - 0x200000;
    if (start < HEADERS || start >= blockSize) return null;
    starts.add(start);
  }
  const list = [...starts].sort((a, b) => a - b);
  if (!list.length || list[0] !== HEADERS) return null;
  return { blockAt, blockSize, starts: list };
}

// songs: [{ name, data }] (stream MUBs; any other file is kept whole) -> the album, a Uint8Array.
// The same bytes as Opl4Album.Pack writes for the same songs.
export function packAlbum(songs) {
  if (songs.length > 65535) throw new Error('An album holds at most 65,535 songs.');
  const pool = [], found = new Map(), parts = [];
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  for (const s of songs) {
    const f = s.data instanceof Uint8Array ? s.data : new Uint8Array(s.data);
    const p = pieces(f);
    if (!p) { parts.push({ f, record: f, ids: [], blockAt: 0 }); continue; }
    const ids = p.starts.map((start, j) => {
      const from = p.blockAt + start, to = p.blockAt + (j + 1 < p.starts.length ? p.starts[j + 1] : p.blockSize);
      const body = f.subarray(from, to), key = `${body.length}:${crc32(body)}`;
      const have = (found.get(key) || []).find((id) => same(pool[id], body));
      if (have !== undefined) return have;
      if (pool.length > 65535) throw new Error('An album holds at most 65,536 different waves.');
      pool.push(body);
      found.set(key, [...(found.get(key) || []), pool.length - 1]);
      return pool.length - 1;
    });
    const keep = p.blockAt + HEADERS, after = p.blockAt + p.blockSize;
    const record = new Uint8Array(keep + f.length - after);
    record.set(f.subarray(0, keep));
    record.set(f.subarray(after), keep);
    parts.push({ f, record, ids, blockAt: p.blockAt });
  }
  const names = songs.map((s) => {
    const n = new TextEncoder().encode(s.name);
    if (n.length > 255) throw new Error(`The name is too long: ${s.name}`);
    return n;
  });
  const tableAt = 32, wavesAt = tableAt + songs.length * 32;
  let size = wavesAt + pool.length * 8;
  for (let s = 0; s < songs.length; s++) size += parts[s].record.length + parts[s].ids.length * 2 + 1 + names[s].length;
  for (const b of pool) size += b.length;
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  out.set(new TextEncoder().encode('msPa0100'));
  v.setUint16(8, songs.length, true); v.setUint16(10, pool.length, true);
  v.setUint32(12, tableAt, true); v.setUint32(16, wavesAt, true);
  let o = wavesAt + pool.length * 8;
  parts.forEach((p, s) => {
    const e = tableAt + s * 32;
    v.setUint32(e, o, true); v.setUint32(e + 4, p.record.length, true); out.set(p.record, o); o += p.record.length;
    v.setUint32(e + 8, p.f.length, true); v.setUint32(e + 12, crc32(p.f), true);
    v.setUint32(e + 16, p.ids.length ? p.blockAt : 0, true); v.setUint16(e + 20, p.ids.length, true);
    v.setUint32(e + 24, p.ids.length ? o : 0, true);
    for (const id of p.ids) { v.setUint16(o, id, true); o += 2; }
    v.setUint32(e + 28, o, true); out[o++] = names[s].length; out.set(names[s], o); o += names[s].length;
  });
  pool.forEach((b, w) => {
    v.setUint32(wavesAt + w * 8, o, true); v.setUint32(wavesAt + w * 8 + 4, b.length, true);
    out.set(b, o); o += b.length;
  });
  return out;
}
