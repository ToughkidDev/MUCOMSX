// Stream MUBs whose samples stay in a file of their own, as a MUB without its PCM bank does
// (mub-pcm.js):
//   msPs 0103   an OPL4 song's, in the package of its waves (.o4w, #opl4wavs);
//               docs/OPL4_STREAM_MUB.TXT section 8
//   msPs 0201   a #mucomsx song's, in its PCM bank (#pcm); docs/MUCOMSX_STREAM_MUB.TXT section 4.2
//
// As compiled, a MUB holds the samples the song plays, in a block that is the chip's memory as it
// is to be. In these files that block is a list instead: which bytes of the other file go where in
// it, and the bytes the other file does not have (headers, the waves of #opl4wav files, ADPB's).
// Nothing else changes, so putting the samples back gives the compiled file again, byte for byte;
// that is what plays and what the other formats are made from.
//
//   the list:   00h "O4WR" (0103) or "PCMR" (0201)
//     04h the version the file has with its samples in it ("0101", "0102"; "0200")
//     08h bytes of the complete block
//     0Ch pieces out of the other file, 2 bytes   0Eh bytes of its name, 2 bytes
//     10h bytes that are in this file             14h 12 zeros
//     20h the other file's name (UTF-8, zeros up to a multiple of 4)
//     then the pieces, 16 bytes each, by their place in the block:
//       00h place in the block   04h bytes   08h place in the other file as it was   0Ch CRC-32
//     then the bytes in this file: the block without the pieces, in order
import { crc32 } from './zip.js';
import { readPcmBank } from './pcm-bank.js';

const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const text = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));
const bytesOf = (d) => (d instanceof Uint8Array ? d : new Uint8Array(d));
const BLOCKS = [0x18, 0x20, 0x28, 0x38];      // where the header says a block is (its size follows)

// version -> the list's magic, the versions it stands for, where the header has the block, what a
// sample that is not there is filled with (silence), the sounds of the other file, and the pieces
// of a block that are in it.
const KINDS = {
  '0103': { magic: 'O4WR', of: ['0101', '0102'], block: 0x20, silence: 0, sounds: wavesOf, pieces: wavePieces },
  '0201': { magic: 'PCMR', of: ['0200'], block: 0x38, silence: 0x80, sounds: samplesOf, pieces: samplePieces },
};

// The sound data of a package: [{ at, bytes, bits }], or null when these are not a package's bytes.
function wavesOf(pack) {
  if (pack.length < 64 || text(pack, 0, 4) !== 'O4WV' || pack[5] !== 1) return null;
  const v = view(pack), table = v.getUint32(0x14, true), out = [];
  if (table + pack[7] * 64 > pack.length) return null;
  for (let k = 0; k < pack[7]; k++) {
    const p = table + k * 64, at = v.getUint32(p + 0x14, true), bytes = v.getUint32(p + 0x18, true);
    if (at + bytes <= pack.length) out.push({ at, bytes, bits: pack[p] });
  }
  return out;
}
// The same of a PCM bank (MUCOM88's or "mda ").
function samplesOf(bank) {
  return readPcmBank(bank)?.entries.map((e) => ({ at: e.at, bytes: Math.min(e.adpcm.length, bank.length - e.at) })).filter((s) => s.bytes > 0) || null;
}
const sameBytes = (a, at, b, from, n) => { let i = 0; while (i < n && a[at + i] === b[from + i]) i++; return i === n; };

// The waves of an OPL4 memory image (128 headers of 12 bytes, then the sound data) that the package has.
function wavePieces(image, pack, sounds) {
  const HEADS = 128 * 12, BASE = 0x200000, waves = new Map(), pieces = [];       // place -> { bits, length }
  for (let p = 0; p < HEADS; p += 12) {
    const h = image.subarray(p, p + 12);
    if (h.every((x) => !x)) continue;
    const at = (((h[0] & 0x3f) << 16) | (h[1] << 8) | h[2]) - BASE, count = (((h[5] << 8) | h[6]) ^ 0xffff) + 1, bits = [8, 12, 16][h[0] >> 6];
    if (at < HEADS || !bits) continue;
    const length = Math.min(image.length - at, bits === 8 ? count : bits === 16 ? count * 2 : Math.ceil(count / 2) * 3);
    if (length > (waves.get(at)?.length ?? 0)) waves.set(at, { bits, length });
  }
  let end = HEADS;
  for (const [at, w] of [...waves].sort((a, b) => a[0] - b[0])) {
    if (at < end) continue;
    // The compiler has a sample's bytes as the package does, up to its loop's end, and a silent
    // sample or two after one that plays once (those stay in the file).
    let best = null;
    for (const s of sounds) {
      const length = Math.min(s.bytes, w.length);
      if (s.bits !== w.bits || length < w.length - 3 || length <= (best?.length ?? 0)) continue;
      if (sameBytes(image, at, pack, s.at, length)) best = { at, length, from: s.at };
    }
    if (best) { pieces.push(best); end = at + best.length; }
  }
  return pieces;
}

// The samples of a YM2608 ADPCM block (a 16-byte head, the data, the table of pages) that the bank
// has. The data are the played samples one after another, ones that overlap or touch in the bank
// joined: a piece ends where the next sample begins, so that each begins as a sample does.
function samplePieces(block, bank, sounds) {
  const end = Math.min(block.length, 16 + view(block).getUint32(8, true)), pieces = [];
  let p = 16;
  while (p < end) {
    const last = pieces.at(-1), on = last && last.at + last.length === p ? last.from + last.length : -1;
    let best = null;
    const look = (at, from, bytes) => {
      const length = Math.min(bytes, end - at);
      if (at + length > (best ? best.at + best.length : p + 15) && sameBytes(block, at, bank, from, length)) best = { at, length, from };
    };
    for (const s of sounds) look(p, s.at, s.bytes);
    // (one that began inside the one before)
    for (const s of sounds) if (s.at > last?.from && s.at < on && on < s.at + s.bytes) look(p - (on - s.at), s.at, s.bytes);
    if (!best) { p += 4; continue; }
    if (best.at < p) last.length = best.at - last.at;
    pieces.push(best);
    p = best.at + best.length;
  }
  return pieces;
}

// The file with a block of it replaced (the blocks after it move).
function withBlock(file, field, block, version) {
  const v = view(file), at = v.getUint32(field, true), size = v.getUint32(field + 4, true);
  const out = new Uint8Array(file.length - size + block.length), w = view(out);
  out.set(file.subarray(0, at));
  out.set(block, at);
  out.set(file.subarray(at + size), at + block.length);
  for (let i = 0; i < 4; i++) out[4 + i] = version.charCodeAt(i);
  w.setUint32(field + 4, block.length, true);
  for (const p of BLOCKS) if (p !== field && v.getUint32(p, true) >= at + size) w.setUint32(p, v.getUint32(p, true) + block.length - size, true);
  return out;
}

// A compiled MUB and the file it was compiled with (the package, the bank)
// -> { mub, pieces, bytes (what stays out) }, or null when it holds nothing of that file.
export function takeSamplesOut(mub, file, fileName) {
  mub = bytesOf(mub); file = bytesOf(file);
  if (mub.length < 64 || text(mub, 0, 4) !== 'msPs') return null;
  const had = text(mub, 4, 4), [version, kind] = Object.entries(KINDS).find(([, k]) => k.of.includes(had)) || [];
  if (!kind) return null;
  const v = view(mub), start = v.getUint32(kind.block, true), size = v.getUint32(kind.block + 4, true);
  if (!start || size < 16 || start + size > mub.length) return null;
  const sounds = kind.sounds(file), image = mub.subarray(start, start + size), pieces = sounds ? kind.pieces(image, file, sounds) : [];
  if (!pieces.length) return null;
  const name = new TextEncoder().encode(fileName), named = (name.length + 3) & ~3, taken = pieces.reduce((n, p) => n + p.length, 0);
  const list = new Uint8Array(32 + named + 16 * pieces.length + size - taken), b = view(list);
  for (let i = 0; i < 4; i++) list[i] = kind.magic.charCodeAt(i);
  list.set(mub.subarray(4, 8), 4);
  b.setUint32(8, size, true); b.setUint16(0x0c, pieces.length, true); b.setUint16(0x0e, name.length, true); b.setUint32(0x10, size - taken, true);
  list.set(name, 32);
  let q = 32 + named, to = q + 16 * pieces.length, done = 0;
  for (const p of pieces) {
    b.setUint32(q, p.at, true); b.setUint32(q + 4, p.length, true); b.setUint32(q + 8, p.from, true); b.setUint32(q + 12, crc32(image.subarray(p.at, p.at + p.length)), true);
    q += 16;
    list.set(image.subarray(done, p.at), to); to += p.at - done; done = p.at + p.length;
  }
  list.set(image.subarray(done), to);
  return { mub: withBlock(mub, kind.block, list, version), pieces: pieces.length, bytes: taken };
}

// What a MUB needs from outside: { name (the other file's), pieces: [{ at, length, from, crc }], ... },
// or null for one that holds its samples. Throws for a damaged one.
export function samplesOutside(mub) {
  mub = bytesOf(mub);
  const kind = mub.length >= 64 && text(mub, 0, 4) === 'msPs' ? KINDS[text(mub, 4, 4)] : null;
  if (!kind) return null;
  const bad = () => new Error('the list of the samples outside the file is damaged');
  const v = view(mub), start = v.getUint32(kind.block, true), length = v.getUint32(kind.block + 4, true);
  if (length < 32 || start + length > mub.length || text(mub, start, 4) !== kind.magic || !kind.of.includes(text(mub, start + 4, 4))) throw bad();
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
  return { kind, name: new TextDecoder().decode(mub.subarray(start + 32, start + 32 + chars)), version: text(mub, start + 4, 4), size, pieces, rest };
}

// The MUB with its samples, out of the files given (bytes; the first that has a sample gives it).
// -> { mub, missing: how many of the samples none of them has (silent), pieces }
// A sample is found where it was, or by its bytes anywhere in the file: samples added, renumbered
// or taken out since do not matter, a sample changed or gone does.
export function putSamplesIn(mub, files) {
  mub = bytesOf(mub);
  const need = samplesOutside(mub);
  if (!need) return { mub, missing: 0, pieces: 0 };
  const image = new Uint8Array(need.size).fill(need.kind.silence), left = new Set(need.pieces);
  let done = 0, from = need.rest;
  for (const p of [...need.pieces, { at: need.size, length: 0 }]) {
    image.set(mub.subarray(from, from + p.at - done), done);
    from += p.at - done; done = p.at + p.length;
  }
  for (const data of files) {
    const file = bytesOf(data), sounds = left.size ? need.kind.sounds(file) : null;
    if (!sounds) continue;
    const put = (p, at) => { image.set(file.subarray(at, at + p.length), p.at); left.delete(p); };
    for (const p of left) if (p.from + p.length <= file.length && crc32(file.subarray(p.from, p.from + p.length)) === p.crc) put(p, p.from);
    // The others by their bytes: each sound is gone through once, looked at where a piece would end.
    for (const s of left.size ? sounds : []) {
      let crc = 0, at = 0;
      for (const p of [...left].sort((a, b) => a.length - b.length)) {
        if (p.length > s.bytes) break;
        crc = crc32(file.subarray(s.at + at, s.at + p.length), crc); at = p.length;
        if (crc === p.crc) put(p, s.at);
      }
    }
  }
  return { mub: withBlock(mub, need.kind.block, image, need.version), missing: left.size, pieces: need.pieces.length };
}
