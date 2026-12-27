// A stream MUB whose samples stay in the song's package (.o4w, #opl4wavs): what mub-pcm.js is to a
// MUB and its #pcm file (docs/OPL4_STREAM_MUB.TXT section 8, msPs 0103).
//
// As compiled, a MUB holds its samples: the OPL4's memory as it is to be, the wave headers first.
// In a 0103 file that block is a list instead: which bytes of the package go where in the memory,
// and the bytes the package does not have (the headers, the waves of #opl4wav files, ADPB's).
// Nothing else changes, so putting the package's bytes back gives the compiled file again, byte
// for byte; that is what plays and what the other formats are made from.
//
//   the block:  00h "O4WR"   04h the version the file has with its samples in it ("0101", "0102")
//     08h bytes of the complete sample block (the OPL4 memory the song takes)
//     0Ch pieces out of the package, 2 bytes   0Eh bytes of the package's name, 2 bytes
//     10h bytes that are in this file          14h 12 zeros
//     20h the package's file name (UTF-8, zeros up to a multiple of 4)
//     then the pieces, 16 bytes each, by their place in the memory:
//       00h place in the block   04h bytes   08h place in the .o4w as it was   0Ch CRC-32
//     then the bytes in this file: the block without the pieces, in order
import { crc32 } from './zip.js';

const HEADS = 128 * 12, BASE = 0x200000;
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const text = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const bytesOf = (d) => (d instanceof Uint8Array ? d : new Uint8Array(d));
const BLOCKS = [0x18, 0x20, 0x28, 0x38];      // where the header says a block is (its size follows)

// The sound data of a package: [{ at, bytes, bits }], or null when these are not a package's bytes.
function soundsOf(pack) {
  if (pack.length < 64 || text(pack, 0, 4) !== 'O4WV' || pack[5] !== 1) return null;
  const v = view(pack), table = v.getUint32(0x14, true), out = [];
  if (table + pack[7] * 64 > pack.length) return null;
  for (let k = 0; k < pack[7]; k++) {
    const p = table + k * 64, at = v.getUint32(p + 0x14, true), bytes = v.getUint32(p + 0x18, true);
    if (at + bytes <= pack.length) out.push({ at, bytes, bits: pack[p] });
  }
  return out;
}

// The file with its sample block replaced (the blocks after it move).
function withBlock(file, block, version) {
  const v = view(file), at = v.getUint32(0x20, true), size = v.getUint32(0x24, true);
  const out = new Uint8Array(file.length - size + block.length), w = view(out);
  out.set(file.subarray(0, at));
  out.set(block, at);
  out.set(file.subarray(at + size), at + block.length);
  for (let i = 0; i < 4; i++) out[4 + i] = version.charCodeAt(i);
  w.setUint32(0x24, block.length, true);
  for (const p of BLOCKS) if (p !== 0x20 && v.getUint32(p, true) >= at + size) w.setUint32(p, v.getUint32(p, true) + block.length - size, true);
  return out;
}

// A compiled MUB and the package it was compiled with -> { mub, pieces, bytes (what stays out) },
// or null when it holds nothing of the package (no OPL4 waves, or none of the package's).
export function takeWavesOut(mub, pack, packName) {
  mub = bytesOf(mub); pack = bytesOf(pack);
  if (mub.length < 64 || !['msPs0101', 'msPs0102'].includes(text(mub, 0, 8))) return null;
  const v = view(mub), start = v.getUint32(0x20, true), size = v.getUint32(0x24, true), sounds = soundsOf(pack);
  if (!sounds || !start || size < HEADS || start + size > mub.length) return null;
  const image = mub.subarray(start, start + size), waves = new Map();       // place -> { bits, length }
  for (let p = 0; p < HEADS; p += 12) {
    const h = image.subarray(p, p + 12);
    if (h.every((x) => !x)) continue;
    const at = (((h[0] & 0x3f) << 16) | (h[1] << 8) | h[2]) - BASE, count = (((h[5] << 8) | h[6]) ^ 0xffff) + 1, bits = [8, 12, 16][h[0] >> 6];
    if (at < HEADS || !bits) continue;
    const length = Math.min(size - at, bits === 8 ? count : bits === 16 ? count * 2 : Math.ceil(count / 2) * 3);
    if (length > (waves.get(at)?.length ?? 0)) waves.set(at, { bits, length });
  }
  const pieces = [];
  let end = HEADS;
  for (const [at, w] of [...waves].sort((a, b) => a[0] - b[0])) {
    if (at < end) continue;
    // The compiler has a sample's bytes as the package does, up to its loop's end, and a silent
    // sample or two after one that plays once (those stay in the file).
    let best = null;
    for (const s of sounds) {
      const length = Math.min(s.bytes, w.length);
      if (s.bits !== w.bits || length < w.length - 3 || length <= (best?.length ?? 0)) continue;
      let i = 0;
      while (i < length && image[at + i] === pack[s.at + i]) i++;
      if (i === length) best = { at, length, from: s.at };
    }
    if (best) { pieces.push(best); end = at + best.length; }
  }
  if (!pieces.length) return null;
  const name = new TextEncoder().encode(packName), named = (name.length + 3) & ~3, taken = pieces.reduce((n, p) => n + p.length, 0);
  const block = new Uint8Array(32 + named + 16 * pieces.length + size - taken), b = view(block);
  block.set([0x4f, 0x34, 0x57, 0x52]);
  block.set(mub.subarray(4, 8), 4);
  b.setUint32(8, size, true); b.setUint16(0x0c, pieces.length, true); b.setUint16(0x0e, name.length, true); b.setUint32(0x10, size - taken, true);
  block.set(name, 32);
  let q = 32 + named, to = q + 16 * pieces.length, had = 0;
  for (const p of pieces) {
    b.setUint32(q, p.at, true); b.setUint32(q + 4, p.length, true); b.setUint32(q + 8, p.from, true); b.setUint32(q + 12, crc32(image.subarray(p.at, p.at + p.length)), true);
    q += 16;
    block.set(image.subarray(had, p.at), to); to += p.at - had; had = p.at + p.length;
  }
  block.set(image.subarray(had), to);
  return { mub: withBlock(mub, block, '0103'), pieces: pieces.length, bytes: taken };
}

// What a MUB needs from outside: { name (the package's), pieces: [{ at, length, from, crc }], ... },
// or null for one that holds its samples. Throws for a damaged one.
export function wavesOutside(mub) {
  mub = bytesOf(mub);
  if (mub.length < 64 || text(mub, 0, 8) !== 'msPs0103') return null;
  const bad = () => new Error('the list of the samples in the .o4w is damaged');
  const v = view(mub), start = v.getUint32(0x20, true), length = v.getUint32(0x24, true);
  if (length < 32 || start + length > mub.length || text(mub, start, 4) !== 'O4WR') throw bad();
  const size = v.getUint32(start + 8, true), count = v.getUint16(start + 0x0c, true), chars = v.getUint16(start + 0x0e, true), inside = v.getUint32(start + 0x10, true);
  const table = start + 32 + ((chars + 3) & ~3), rest = table + 16 * count, pieces = [];
  if (rest + inside !== start + length || size > 0x200000) throw bad();
  let end = 0, taken = 0;
  for (let p = table; p < rest; p += 16) {
    const x = { at: v.getUint32(p, true), length: v.getUint32(p + 4, true), from: v.getUint32(p + 8, true), crc: v.getUint32(p + 12, true) };
    if (x.at < end || x.at + x.length > size) throw bad();
    end = x.at + x.length; taken += x.length;
    pieces.push(x);
  }
  if (inside + taken !== size) throw bad();
  return { name: new TextDecoder().decode(mub.subarray(start + 32, start + 32 + chars)), version: text(mub, start + 4, 4), size, pieces, rest };
}

// The MUB with its samples, out of the packages given (bytes; the first that has a sample gives it).
// -> { mub, missing: how many of the package's samples none of them has (silent), pieces }
// A sample is found where it was, or by its bytes anywhere in the package: instruments added,
// renumbered or taken out since do not matter, a sample changed or gone does.
export function putWavesIn(mub, packs) {
  mub = bytesOf(mub);
  const need = wavesOutside(mub);
  if (!need) return { mub, missing: 0, pieces: 0 };
  const image = new Uint8Array(need.size), left = new Set(need.pieces);
  let had = 0, from = need.rest;
  for (const p of [...need.pieces, { at: need.size, length: 0 }]) {
    image.set(mub.subarray(from, from + p.at - had), had);
    from += p.at - had; had = p.at + p.length;
  }
  for (const data of packs) {
    const pack = bytesOf(data), sounds = left.size ? soundsOf(pack) : null;
    if (!sounds) continue;
    const put = (p, at) => { image.set(pack.subarray(at, at + p.length), p.at); left.delete(p); };
    for (const p of left) if (p.from + p.length <= pack.length && crc32(pack.subarray(p.from, p.from + p.length)) === p.crc) put(p, p.from);
    // The others by their bytes: each sound is gone through once, looked at where a piece would end.
    for (const s of left.size ? sounds : []) {
      let crc = 0, at = 0;
      for (const p of [...left].sort((a, b) => a.length - b.length)) {
        if (p.length > s.bytes) break;
        crc = crc32(pack.subarray(s.at + at, s.at + p.length), crc); at = p.length;
        if (crc === p.crc) put(p, s.at);
      }
    }
  }
  return { mub: withBlock(mub, image, need.version), missing: left.size, pieces: need.pieces.length };
}
