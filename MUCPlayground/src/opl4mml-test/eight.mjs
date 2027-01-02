// node --no-warnings --experimental-default-type=module eight.mjs [--part=1/4] [folder with .MUC and their files ...]
// The samples of a MUB for an MSX in 8 bits (mub-eight.js; docs/OPL4_STREAM_MUB.TXT 10.4): every wave is
// the same one rounded to 8 bits (worked out here on its own), all of the package's leave the .mub for the
// package in 8 bits and come back the same, and nothing else of the file changes. A song compiled with
// that package has the same waves. Without folders: the songs of samples/draft/ver2.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { compiled } from '../engine-node.mjs';
import { eightMub, eightPack, eightName } from '../../mub-eight.js';
import { takeSamplesOut, putSamplesIn } from '../../mub-outside.js';
import { readPack } from '../../opl4-pack.js';

for (const [a, b] of [['DG.o4w', 'DG8.o4w'], ['MARIO64.O4W', 'MARIO648.O4W'], ['GRADIUS2.o4w', '8RADIUS2.o4w'], ['a long name.v2.o4w', 'a long name.v28.o4w'], ['X', 'X8']]) assert.equal(eightName(a), b);

const u32 = (m, at) => new DataView(m.buffer, m.byteOffset, m.byteLength).getUint32(at, true);
// Every wave of a MUB as 16-bit values, and its header without the format and the place.
function waves(mub) {
  const b = mub.subarray(u32(mub, 0x20), u32(mub, 0x20) + u32(mub, 0x24)), out = [];
  for (let p = 0; p < 1536 && b.length; p += 12) {
    const h = b.subarray(p, p + 12), bits = [8, 12, 16][h[0] >> 6], at = ((h[0] & 0x1f) << 16) | (h[1] << 8) | h[2], n = 65536 - ((h[5] << 8) | h[6]), v = [];
    if (h.every((x) => !x)) { out.push(null); continue; }
    for (let i = 0; i < n; i++) {
      const q = at + (i >> 1) * 3;
      v.push(((bits === 8 ? b[at + i] << 8 : bits === 16 ? b[at + 2 * i] << 8 | b[at + 2 * i + 1] : i & 1 ? b[q + 2] << 8 | b[q + 1] & 0xf0 : b[q] << 8 | (b[q + 1] & 15) << 4) << 16) >> 16);
    }
    out.push({ bits, v, head: [...h.subarray(3)].join() });
  }
  return out;
}
const round = (v) => Math.max(-128, Math.min(127, Math.sign(v) * Math.round(Math.abs(v) / 256))) * 256;
// The file without its samples, and without the places that move with them.
function rest(mub) {
  const at = u32(mub, 0x20), size = u32(mub, 0x24), out = new Uint8Array(mub.length - size);
  out.set(mub.subarray(0, at)); out.set(mub.subarray(at + size), at);
  for (const p of [0x18, 0x20, 0x28, 0x38]) if (u32(mub, p) >= at + size) new DataView(out.buffer).setUint32(p, u32(mub, p) - size, true);
  out.fill(0, 0x24, 0x28);
  return out;
}

const args = process.argv.slice(2), part = (args.find((x) => x.startsWith('--part='))?.slice(7) || '1/1').split('/').map(Number), given = args.filter((x) => !x.startsWith('--'));
const draft = new URL('../../samples/draft/ver2/', import.meta.url).pathname;
let no = 0, songs = 0, before = 0, after = 0;
for (const where of given.length ? given : ['AfterBurner2', 'MetalHawk'].map((d) => draft + d)) {
  const all = readdirSync(where).sort(), files = all.filter((f) => /\.(o4w|wav|bin|mda|mdb|fui|dat|voice)$/i.test(f)).map((f) => ({ name: f, bytes: readFileSync(`${where}/${f}`) }));
  const packs = files.filter((f) => /\.o4w$/i.test(f.name)).map((f) => ({ ...f, eight: eightPack(f.bytes) || new Uint8Array(f.bytes) }));
  for (const p of packs) {
    assert.equal(eightPack(p.eight), null, p.name);
    const a = readPack(p.bytes), b = readPack(p.eight);
    const list = (x) => [...x.instruments].map(([n, i]) => [n, { ...i, samples: i.samples.map((s) => ({ ...s, data: s.data.length, bits: 0 })) }]);
    assert.deepEqual(list(b), list(a), p.name);
    assert.deepEqual([b.tables, b.voices], [a.tables, a.voices], p.name);
    for (const [n, i] of b.instruments) i.samples.forEach((s, k) => assert.ok(s.bits === 8 && s.data.every((v, j) => v === round(a.instruments.get(n).samples[k].data[j])), `${p.name} ${n}`));
  }
  for (const f of all.filter((x) => /\.muc$/i.test(x))) {
    if (no++ % part[1] !== part[0] - 1) continue;
    const raw = readFileSync(`${where}/${f}`);
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { text = new TextDecoder('shift_jis').decode(raw); }
    const { mub } = await compiled(text, files);
    if (!mub || !u32(mub, 0x24)) continue;
    const made = eightMub(mub), less = made?.mub || mub, a = waves(mub), b = waves(less);
    assert.equal(!made, a.every((x) => !x || x.bits === 8), f);
    assert.equal(eightMub(less), null, f);
    a.forEach((x, i) => { if (!x) assert.equal(b[i], null); else assert.ok(b[i].bits === 8 && b[i].head === x.head && b[i].v.every((v, j) => v === round(x.v[j])), `${f} wave ${384 + i}`); });
    assert.deepEqual(rest(less), rest(mub), f);
    for (const p of packs) {
      const was = takeSamplesOut(mub, p.bytes, p.name), out = takeSamplesOut(less, p.eight, eightName(p.name));
      assert.ok(!was || out?.pieces >= was.pieces, f);
      if (out) { const back = putSamplesIn(out.mub, [p.eight]); assert.ok(!back.missing && Buffer.compare(back.mub, less) === 0, f); }
    }
    // (12 bits are stored in pairs: a wave that ends by itself can have a silent sample more there.)
    const again = waves((await compiled(text, files.map((x) => ({ name: x.name, bytes: packs.find((p) => p.name === x.name)?.eight || x.bytes })))).mub);
    again.forEach((x, i) => { if (b[i]?.v && a[i].bits !== 8 && x.bits === 8) assert.ok(x.v.every((v, j) => v === b[i].v[j]) && b[i].v.slice(x.v.length).every((v) => !v) && b[i].v.length - x.v.length <= 1, `${f} wave ${384 + i} compiled`); });
    songs++; before += mub.length; after += less.length;
  }
}
console.log(`${songs} songs, ${before} -> ${after} bytes (${Math.round(100 * after / (before || 1))}%), ok`);
process.exit(0);
