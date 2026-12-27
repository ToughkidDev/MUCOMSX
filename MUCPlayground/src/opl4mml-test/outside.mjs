// A song's MUB with its samples left in the package (mub-o4w.js, docs/OPL4_STREAM_MUB.TXT section 8):
//
//   node outside.mjs <song.mub> <package.o4w> [<another.mub> <another.o4w> ...]
//
// The samples are taken out and put back: the same file, byte for byte, with the package as it is,
// with its instruments in another order, and beside a package that has none of them. Without the
// package every one of its samples is missing and silent and the rest of the file is the same; with
// one sample changed only that one is missing; a file cut short or with a damaged list is refused.
import { readFileSync } from 'node:fs';
import { takeWavesOut, putWavesIn, wavesOutside } from '../../mub-o4w.js';
import { readPack, writePack, newPack } from '../../opl4-pack.js';

const same = (a, b) => Buffer.compare(a, b) === 0;
let bad = 0;
for (let k = 2; k + 1 < process.argv.length; k += 2) {
  const mub = new Uint8Array(readFileSync(process.argv[k])), pack = new Uint8Array(readFileSync(process.argv[k + 1])), wrong = [];
  const test = (what, ok) => { if (!ok) wrong.push(what); };
  const out = takeWavesOut(mub, pack, 'test wave.o4w');
  if (!out) { console.log(`${process.argv[k]}: holds nothing of the package`); bad++; continue; }
  const need = wavesOutside(out.mub), whole = (r) => !r.missing && same(r.mub, mub);
  test('name', need.name === 'test wave.o4w');
  test('size', out.mub.length < mub.length && wavesOutside(mub) === null && takeWavesOut(out.mub, pack, 'x') === null);
  test('back', whole(putWavesIn(out.mub, [pack])));
  const turned = newPack('turned');
  [...readPack(pack).instruments].reverse().forEach(([, inst], i) => turned.instruments.set(i + 1, inst));
  test('another order', whole(putWavesIn(out.mub, [writePack(newPack('empty')), writePack(turned)])));
  const none = putWavesIn(out.mub, []);
  test('without', none.missing === out.pieces && none.mub.length === mub.length);
  const at = new DataView(mub.buffer, mub.byteOffset).getUint32(0x20, true), pieces = need.pieces;
  test('silent', none.mub.every((x, i) => (pieces.some((p) => i >= at + p.at && i < at + p.at + p.length) ? x === 0 : x === mub[i])));
  const changed = pack.slice();
  for (let i = 0; i < pieces[0].length; i++) changed[pieces[0].from + i] ^= 0x55;
  const less = putWavesIn(out.mub, [changed]).missing;
  test('one changed', less >= 1 && less === pieces.filter((p) => p.from < pieces[0].from + pieces[0].length && p.from + p.length > pieces[0].from).length);
  const refused = (b) => { try { putWavesIn(b, [pack]); return false; } catch { return true; } };
  const start = new DataView(out.mub.buffer, out.mub.byteOffset).getUint32(0x20, true);
  test('cut short', refused(out.mub.subarray(0, start + 40)));
  for (const p of [0, 9, 0x0c, 0x0e, 0x11]) { const b = out.mub.slice(); b[start + p] ^= 0x15; test(`damaged at ${p}`, refused(b)); }
  console.log(`${process.argv[k]}: ${out.pieces} samples out, ${mub.length} -> ${out.mub.length} bytes${wrong.length ? '; WRONG: ' + wrong.join(', ') : ', and back the same'}`);
  bad += wrong.length ? 1 : 0;
}
process.exit(bad ? 1 : 0);
