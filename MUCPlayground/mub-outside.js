// Stream MUBs whose samples stay in a file of their own, as a MUB without its PCM bank does
// (mub-pcm.js):
//   msPs 0103   an OPL4 song's, in the package of its waves (.o4w, #opl4wavs; or one made for an
//               album's songs, mub-share.js); docs/OPL4_STREAM_MUB.TXT section 8
//   msPs 0201   a #mucomsx song's, in its PCM bank (#pcm); docs/MUCOMSX_STREAM_MUB.TXT section 4.2
//   msPs 0104   an OPL4 song's (#opl4, ADPB) waves made from the ADPCM samples of its PCM bank
//   msPs 0105   an OPL4 song's YM2608 ADPCM (a K part) in its PCM bank; OPL4_STREAM_MUB.TXT section 9
//
// As compiled, a MUB holds the samples the song plays, in a block that is the chip's memory as it
// is to be. In these files that block is a list instead: which bytes of the other file go where in
// it, and the bytes the other file does not have (headers, the waves of #opl4wav files, ADPB's).
// Nothing else changes, so putting the samples back gives the compiled file again, byte for byte;
// that is what plays and what the other formats are made from.
//
//   the list:   00h "O4WR" (0103), "PCMR" (0201), "ADPW" (0104), "ADPR" (0105)
//     04h the version the file has with its samples in it ("0101", "0102"; "0200"; an 0105's also "0104")
//     08h bytes of the complete block
//     0Ch pieces out of the other file, 2 bytes   0Eh bytes of its name, 2 bytes
//     10h bytes that are in this file             14h 12 zeros
//     20h the other file's name (UTF-8, zeros up to a multiple of 4)
//     then the pieces, 16 bytes each, by their place in the block:
//       00h place in the block   04h bytes   08h place in the other file as it was   0Ch CRC-32
//       (24 bytes in "ADPW", whose pieces are made out of that file's ADPCM:
//        10h bytes of ADPCM   14h bits of the wave (8, 12)   15h 1: it repeats   16h 0, 0)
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
  '0201': { magic: 'PCMR', of: ['0200'], block: 0x38, silence: 0x80, sounds: samplesOf, pieces: (block, bank, sounds) => samplePieces(block, bank, sounds, 16, 16 + view(block).getUint32(8, true)) },
  '0104': { magic: 'ADPW', of: ['0101', '0102'], block: 0x20, silence: 0, sounds: samplesOf, pieces: madePieces, record: 24, make: (bank, p, at) => waveOf(decode(bank, at, p.source), p) },
  '0105': { magic: 'ADPR', of: ['0102', '0104'], block: 0x38, silence: 0, sounds: samplesOf, pieces: (block, bank, sounds) => samplePieces(block, bank, sounds, 0, block.length) },
};

// The sound data of a package: [{ at, bytes, bits }], or null when these are not a package's bytes.
function wavesOf(pack) {
  if (pack.length < 64 || text(pack, 0, 4) !== 'O4WV' || !(pack[5] >= 1 && pack[5] <= 4)) return null;
  const v = view(pack), table = v.getUint32(0x14, true), count = pack[5] >= 2 ? v.getUint16(6, true) : pack[7], out = [];
  if (table + count * 64 > pack.length) return null;
  for (let k = 0; k < count; k++) {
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

// The waves of an OPL4 memory image (128 headers of 12 bytes, then the sound data), in their order:
// [place, { bits, length, count: samples, repeats }], of those at one place the longest.
const HEADS = 128 * 12, BASE = 0x200000;
function wavesIn(image) {
  const waves = new Map();
  for (let p = 0; p < HEADS; p += 12) {
    const h = image.subarray(p, p + 12);
    if (h.every((x) => !x)) continue;
    const at = (((h[0] & 0x3f) << 16) | (h[1] << 8) | h[2]) - BASE, count = (((h[5] << 8) | h[6]) ^ 0xffff) + 1, bits = [8, 12, 16][h[0] >> 6];
    if (at < HEADS || !bits) continue;
    const length = Math.min(image.length - at, bits === 8 ? count : bits === 16 ? count * 2 : Math.ceil(count / 2) * 3);
    if (length > (waves.get(at)?.length ?? 0)) waves.set(at, { bits, length, count, start: (h[3] << 8) | h[4], repeats: !(h[3] | h[4]) });
  }
  return [...waves].sort((a, b) => a[0] - b[0]);
}
// The waves in a compiled OPL4 MUB (msPs 0101, 0102), as they are in the chip's memory:
// [{ bits, count: samples, start: of the loop, bytes }]; none for any other file. (mub-share.js)
export function wavesOfMub(mub) {
  mub = bytesOf(mub);
  if (mub.length < 64 || !['msPs0101', 'msPs0102'].includes(text(mub, 0, 8))) return [];
  const v = view(mub), at = v.getUint32(0x20, true), size = v.getUint32(0x24, true), out = [];
  if (!at || size <= HEADS || at + size > mub.length) return [];
  const image = mub.subarray(at, at + size);
  let end = HEADS;
  for (const [p, w] of wavesIn(image)) if (p >= end) { out.push({ bits: w.bits, count: w.count, start: w.start, bytes: image.subarray(p, p + w.length) }); end = p + w.length; }
  return out;
}

// Those that the package has.
function wavePieces(image, pack, sounds) {
  const pieces = [];
  let end = HEADS;
  for (const [at, w] of wavesIn(image)) {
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

// The waves that the engine makes out of a bank's ADPCM (Opl4Convert.cs AdpcmWave, Opl4Stream.cs
// SampleBlock), made here the same way: decoded, one of more than 65,534 samples made into fewer,
// as loud as it goes, in 8 or 12 bits.
const MOST = 65534, TAIL = 4;
const SCALE = [57, 57, 57, 57, 77, 102, 128, 153];
function decode(bank, from, bytes) {
  const out = new Float64Array(bytes * 2);
  let x = 0, step = 127;
  for (let i = 0; i < out.length; i++) {
    const b = bank[from + (i >> 1)] || 0, code = i & 1 ? b & 15 : b >> 4, d = Math.trunc((((code & 7) * 2 + 1) * step) / 8);
    x = Math.max(-32768, Math.min(32767, code & 8 ? x - d : x + d));
    step = Math.max(127, Math.min(24576, Math.trunc((step * SCALE[code & 7]) / 64)));
    out[i] = x;
  }
  return out;
}
function fewer(s, m, wrap) {
  const n = s.length, q = n / m, fc = (0.5 / q) * 0.97, half = 16 / (2 * fc), out = new Float64Array(m);
  for (let j = 0; j < m; j++) {
    const c = j * q;
    let sum = 0, all = 0;
    for (let k = Math.ceil(c - half); k <= Math.floor(c + half); k++) {
      const x = k - c, u = x / half, a = 2 * fc * x;
      const h = (a === 0 ? 1 : Math.sin(Math.PI * a) / (Math.PI * a)) * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u));
      let i = k;
      if (i < 0 || i >= n) { if (!wrap) { all += h; continue; } i = ((i % n) + n) % n; }
      sum += s[i] * h; all += h;
    }
    out[j] = all !== 0 ? sum / all : 0;
  }
  return out;
}
const even = (x) => { const r = Math.round(x); return r - x === 0.5 && r % 2 ? r - 1 : r; };     // (a half goes to the even number)
// s: decoded samples; bits, repeats: the wave's; like: bytes it is to be equal to (null as soon as it is not).
function waveOf(s, { bits, repeats }, like = null) {
  const fit = MOST - 1 - (repeats ? 0 : TAIL);
  if (s.length > fit) s = fewer(s, fit, repeats);
  const count = (s.length + (repeats ? 0 : TAIL) + 1) & ~1, out = new Uint8Array(bits === 8 ? count : (count / 2) * 3);
  let peak = 1;
  for (const x of s) peak = Math.max(peak, Math.abs(x));
  const gain = Math.min(32000 / peak, 15.85), pcm = (i) => (i < s.length ? Math.max(-32768, Math.min(32767, even(s[i] * gain))) : 0);
  if (like && like.length !== out.length) return null;
  if (bits === 8) for (let i = 0; i < count; i++) {
    const v = pcm(i);
    out[i] = Math.max(-128, Math.min(127, Math.sign(v) * Math.round(Math.abs(v) / 256)));
    if (like && like[i] !== out[i]) return null;
  }
  else for (let i = 0, j = 0; i < count; i += 2, j += 3) {
    const x = Math.min(2047, (pcm(i) + 8) >> 4), y = Math.min(2047, (pcm(i + 1) + 8) >> 4);
    out[j] = x >> 4; out[j + 1] = ((y & 15) << 4) | (x & 15); out[j + 2] = y >> 4;
    if (like && (like[j] !== out[j] || like[j + 1] !== out[j + 1] || like[j + 2] !== out[j + 2])) return null;
  }
  return out;
}
// The waves of an image that are made of the bank's samples. (The driver plays a unit past a sample's
// length: the bytes after it in the bank, 0 past the bank's end.)
const OVER = 32;
function madePieces(image, bank, sounds) {
  const pieces = [], decoded = new Map(), all = (s) => { if (!decoded.has(s.at)) decoded.set(s.at, decode(bank, s.at, s.bytes + OVER)); return decoded.get(s.at); };
  let end = HEADS;
  for (const [at, w] of wavesIn(image)) {
    if (at < end || w.bits === 16) continue;
    const like = image.subarray(at, at + w.length);
    look: for (const s of sounds) {
      // The bytes of ADPCM: by the wave's length, or (a long sample made into fewer) all the sample's or a unit less.
      const most = w.count >= MOST ? [0, 4, -4, 1, -1, 3, -3].map((d) => s.bytes + d) : [(w.count - (w.repeats ? 0 : TAIL)) / 2];
      for (const n of most) {
        if (!(n > 0) || n > s.bytes + OVER || !Number.isInteger(n)) continue;
        if (!waveOf(all(s).subarray(0, n * 2), w, like)) continue;
        pieces.push({ at, length: w.length, from: s.at, source: n, bits: w.bits, repeats: w.repeats });
        end = at + w.length;
        break look;
      }
    }
  }
  return pieces;
}

// The samples of a YM2608 ADPCM block that the bank has (its data from p to end: in a 0200 file they
// follow a 16-byte head, and the table of pages comes after them). The data are the played samples one after another, ones that overlap or touch in the bank
// joined: a piece ends where the next sample begins, so that each begins as a sample does.
function samplePieces(block, bank, sounds, p, last) {
  const end = Math.min(block.length, last), pieces = [];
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
export function withBlock(file, field, block, version) {
  const v = view(file), at = v.getUint32(field, true), size = v.getUint32(field + 4, true);
  const out = new Uint8Array(file.length - size + block.length), w = view(out);
  out.set(file.subarray(0, at));
  out.set(block, at);
  out.set(file.subarray(at + size), at + block.length);
  for (let i = 0; i < 4; i++) out[4 + i] = version.charCodeAt(i);
  w.setUint32(field + 4, block.length, true);
  // (20h of a #mucomsx song's, 02xx, is no place: two counts)
  for (const p of BLOCKS) if (p !== field && !(p === 0x20 && file[5] === 0x32) && v.getUint32(p, true) >= at + size) w.setUint32(p, v.getUint32(p, true) + block.length - size, true);
  return out;
}

// A compiled MUB and the file it was compiled with (the package, the bank)
// -> { mub, pieces, bytes (what stays out) }, or null when it holds nothing of that file.
// (An OPL4 song can have both kinds of its bank's samples: then an 0104 is in the 0105.)
export function takeSamplesOut(mub, file, fileName) {
  mub = bytesOf(mub); file = bytesOf(file);
  if (mub.length < 64 || text(mub, 0, 4) !== 'msPs') return null;
  let made = null;
  for (const [version, kind] of Object.entries(KINDS)) {
    const next = kind.of.includes(text(mub, 4, 4)) ? takeOut(mub, file, fileName, version, kind) : null;
    if (!next) continue;
    mub = next.mub;
    made = { mub, pieces: (made?.pieces || 0) + next.pieces, bytes: (made?.bytes || 0) + next.bytes };
  }
  return made;
}
function takeOut(mub, file, fileName, version, kind) {
  const v = view(mub), start = v.getUint32(kind.block, true), size = v.getUint32(kind.block + 4, true);
  if (!start || size < 16 || start + size > mub.length) return null;
  const sounds = kind.sounds(file), image = mub.subarray(start, start + size), pieces = sounds ? kind.pieces(image, file, sounds) : [];
  if (!pieces.length) return null;
  const name = new TextEncoder().encode(fileName), named = (name.length + 3) & ~3, taken = pieces.reduce((n, p) => n + p.length, 0);
  const record = kind.record || 16, list = new Uint8Array(32 + named + record * pieces.length + size - taken), b = view(list);
  for (let i = 0; i < 4; i++) list[i] = kind.magic.charCodeAt(i);
  list.set(mub.subarray(4, 8), 4);
  b.setUint32(8, size, true); b.setUint16(0x0c, pieces.length, true); b.setUint16(0x0e, name.length, true); b.setUint32(0x10, size - taken, true);
  list.set(name, 32);
  let q = 32 + named, to = q + record * pieces.length, done = 0;
  for (const p of pieces) {
    b.setUint32(q, p.at, true); b.setUint32(q + 4, p.length, true); b.setUint32(q + 8, p.from, true); b.setUint32(q + 12, crc32(image.subarray(p.at, p.at + p.length)), true);
    if (kind.make) { b.setUint32(q + 16, p.source, true); list[q + 20] = p.bits; list[q + 21] = p.repeats ? 1 : 0; }
    q += record;
    list.set(image.subarray(done, p.at), to); to += p.at - done; done = p.at + p.length;
  }
  list.set(image.subarray(done), to);
  return { mub: withBlock(mub, kind.block, list, version), pieces: pieces.length, bytes: taken };
}

// Of such a MUB: does it leave OPL4 waves to be made out of a bank's ADPCM? (Its 20h is then an "ADPW" list.)
export const madeOfBank = (mub) => mub[5] !== 0x32 && text(mub, view(mub).getUint32(0x20, true), 4) === KINDS['0104'].magic;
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
  const table = start + 32 + ((chars + 3) & ~3), record = kind.record || 16, rest = table + record * count, pieces = [];
  if (rest + inside !== start + length || size > 0x200000) throw bad();
  let end = 0, taken = 0;
  for (let p = table; p < rest; p += record) {
    const x = { at: v.getUint32(p, true), length: v.getUint32(p + 4, true), from: v.getUint32(p + 8, true), crc: v.getUint32(p + 12, true) };
    if (kind.make) Object.assign(x, { source: v.getUint32(p + 16, true), bits: mub[p + 20], repeats: mub[p + 21] !== 0 });
    if (x.at < end || x.at + x.length > size || (kind.make && (![8, 12].includes(x.bits) || x.source > 0x40000))) throw bad();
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
  let missing = 0, pieces = 0;
  for (let need; (need = samplesOutside(mub));) {
    const made = putIn(mub, need, files);
    mub = made.mub; missing += made.missing; pieces += need.pieces.length;
  }
  return { mub, missing, pieces };
}
function putIn(mub, need, files) {
  const image = new Uint8Array(need.size).fill(need.kind.silence), left = new Set(need.pieces);
  let done = 0, from = need.rest;
  for (const p of [...need.pieces, { at: need.size, length: 0 }]) {
    image.set(mub.subarray(from, from + p.at - done), done);
    from += p.at - done; done = p.at + p.length;
  }
  for (const data of files) {
    const file = bytesOf(data), sounds = left.size ? need.kind.sounds(file) : null;
    if (!sounds) continue;
    if (need.kind.make) {
      const made = (p, at) => { const w = need.kind.make(file, p, at); if (w.length !== p.length || crc32(w) !== p.crc) return false; image.set(w, p.at); return left.delete(p); };
      for (const p of [...left]) if (!(p.from < file.length && made(p, p.from))) sounds.some((s) => s.bytes + OVER >= p.source && s.at !== p.from && made(p, s.at));
      continue;
    }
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
  return { mub: withBlock(mub, need.kind.block, image, need.version), missing: left.size };
}
