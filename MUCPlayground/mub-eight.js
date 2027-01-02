// The samples of a MUB for an MSX, in 8 bits (docs/OPL4_STREAM_MUB.TXT 10.4): smaller to keep, to load
// and in the OPL4's RAM. What they lose is the same as where the page or the compiler makes a sample
// 8-bit (a half goes away from zero), so the MUB has the same bytes as the package made here, and a song
// compiled with that package the same waves.
import { quantize, unpack12 } from './opl4-wave.js';
import { readPack, writePack } from './opl4-pack.js';
import { withBlock } from './mub-outside.js';

const HEADS = 128 * 12, BASE = 0x200000;

// A compiled OPL4 MUB (msPs 0101, 0102) with its waves in 8 bits -> { mub, before, after: bytes of its
// samples }, or null when they are so already (or it has none).
export function eightMub(mub) {
  mub = mub instanceof Uint8Array ? mub : new Uint8Array(mub);
  const id = String.fromCharCode(...mub.subarray(0, 8)), v = new DataView(mub.buffer, mub.byteOffset, mub.byteLength);
  if (id !== 'msPs0101' && id !== 'msPs0102') return null;
  const at = v.getUint32(0x20, true), size = v.getUint32(0x24, true);
  if (!at || size <= HEADS || at + size > mub.length) return null;
  const image = mub.subarray(at, at + size), heads = image.slice(0, HEADS), waves = new Map();
  let wide = false;
  for (let p = 0; p < HEADS; p += 12) {
    const h = heads.subarray(p, p + 12);
    if (h.every((x) => !x)) continue;
    const bits = [8, 12, 16][h[0] >> 6], from = (((h[0] & 0x3f) << 16) | (h[1] << 8) | h[2]) - BASE, count = (((h[5] << 8) | h[6]) ^ 0xffff) + 1;
    const length = bits === 8 ? count : bits === 16 ? count * 2 : Math.ceil(count / 2) * 3;
    if (!bits || from < HEADS || from + length > size) return null;
    wide ||= bits !== 8;
    // (Headers can share a wave, or the start of a longer one.)
    const key = from * 4 + (h[0] >> 6), w = waves.get(key) || waves.set(key, { from, bits, count: 0, heads: [] }).get(key);
    w.count = Math.max(w.count, count); w.heads.push(p);
  }
  if (!wide) return null;
  const bodies = [];
  let end = HEADS;
  for (const w of [...waves.values()].sort((a, b) => a.from - b.from)) {
    const d = image.subarray(w.from), n = w.count;
    let body = d.slice(0, n);
    if (w.bits !== 8) {
      const pcm = w.bits === 12 ? unpack12(d, n) : Int16Array.from({ length: n }, (_, i) => (d[2 * i] << 8) | d[2 * i + 1]);
      body = Uint8Array.from(quantize(pcm, 8), (x) => x >> 8);
    }
    let have = bodies.find((x) => x.body.length >= n && body.every((b, i) => b === x.body[i]));
    if (!have) { bodies.push(have = { at: end, body }); end += n; }
    const to = BASE + have.at;
    for (const p of w.heads) { heads[p] = (to >> 16) & 0x3f; heads[p + 1] = to >> 8; heads[p + 2] = to; }
  }
  const block = new Uint8Array(end);
  block.set(heads);
  for (const x of bodies) block.set(x.body, x.at);
  return { mub: withBlock(mub, 0x20, block, id.slice(4)), before: size, after: end };
}

// A package (.o4w) with its samples in 8 bits, or null when they all are.
export function eightPack(bytes) {
  const pack = readPack(bytes);
  let wide = false;
  for (const inst of pack.instruments.values()) for (const s of inst.samples) if (s.bits !== 8) { s.bits = 8; wide = true; }
  return wide ? writePack(pack) : null;
}
// Its name: another than the package's, which it is not to replace. DG.o4w -> DG8.o4w, and within
// the 8 letters of MSX-DOS: GRADIUS2.o4w -> 8RADIUS2.o4w.
export const eightName = (name) => name.replace(/^(.*?)(\.[^.]*)?$/, (_, stem, ext = '') => (stem.length === 8 ? '8' + stem.slice(1) : stem + '8') + ext);
