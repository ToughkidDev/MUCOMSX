// A song's MUB with its samples left in the package (mub-outside.js, docs/OPL4_STREAM_MUB.TXT section 8),
// or a #mucomsx song's with them left in its #pcm bank (docs/MUCOMSX_STREAM_MUB.TXT section 4.2):
//
//   node outside.mjs <song.mub> <package.o4w or bank> [<another.mub> <another file> ...]
//
// The samples are taken out and put back: the same file, byte for byte, with the package as it is,
// with its instruments (samples) in another order, and beside a package that has none of them. Without the
// package every one of its samples is missing and silent and the rest of the file is the same; with
// one sample changed only that one is missing; a file cut short or with a damaged list is refused.
import { readFileSync } from 'node:fs';
import { takeSamplesOut, putSamplesIn, samplesOutside } from '../../mub-outside.js';
import { readPack, writePack, newPack } from '../../opl4-pack.js';
import { readPcmBank, writePcmBank } from '../../pcm-bank.js';

const same = (a, b) => Buffer.compare(a, b) === 0;
let bad = 0;
for (let k = 2; k + 1 < process.argv.length; k += 2) {
  const mub = new Uint8Array(readFileSync(process.argv[k])), pack = new Uint8Array(readFileSync(process.argv[k + 1])), wrong = [];
  const own = mub[5] === 0x32, field = own ? 0x38 : 0x20;       // a #mucomsx song's (msPs 0200)
  const test = (what, ok) => { if (!ok) wrong.push(what); };
  const out = takeSamplesOut(mub, pack, 'test wave.o4w');
  if (!out) { console.log(`${process.argv[k]}: holds nothing of the package`); bad++; continue; }
  const need = samplesOutside(out.mub), whole = (r) => !r.missing && same(r.mub, mub);
  test('name', need.name === 'test wave.o4w');
  test('size', out.mub.length < mub.length && samplesOutside(mub) === null && takeSamplesOut(out.mub, pack, 'x') === null);
  test('back', whole(putSamplesIn(out.mub, [pack])));
  if (own) {
    // the counts at 20h (writes to put back, ms of the last sound) are not the place of a block
    const counts = mub.slice(); new DataView(counts.buffer).setUint32(0x20, mub.length - 1, true);
    const r = putSamplesIn(takeSamplesOut(counts, pack, 'x').mub, [pack]);
    test('counts at 20h', !r.missing && same(r.mub, counts));
  }
  const other = [];
  if (own) {
    const bank = readPcmBank(pack), n = bank.entries.length;
    other.push(writePcmBank([{ n: 1, name: 'NONE', volume: 0, adpcm: new Uint8Array(64) }]), writePcmBank(bank.entries.map((e, i) => ({ ...e, n: n - i })), bank.format));
  } else {
    const turned = newPack('turned');
    [...readPack(pack).instruments].reverse().forEach(([, inst], i) => turned.instruments.set(i + 1, inst));
    other.push(writePack(newPack('empty')), writePack(turned));
  }
  test('another order', whole(putSamplesIn(out.mub, other)));
  const none = putSamplesIn(out.mub, []);
  test('without', none.missing === out.pieces && none.mub.length === mub.length);
  const at = new DataView(mub.buffer, mub.byteOffset).getUint32(field, true), pieces = need.pieces;
  test('silent', none.mub.every((x, i) => (pieces.some((p) => i >= at + p.at && i < at + p.at + p.length) ? x === (own ? 0x80 : 0) : x === mub[i])));
  // (everywhere it is in the file: a copy of the sample would do)
  const changed = Buffer.from(pack), first = Buffer.from(pack.subarray(pieces[0].from, pieces[0].from + pieces[0].length)), turnedOver = first.map((x) => x ^ 0x55);
  for (let i; (i = changed.indexOf(first)) >= 0;) changed.set(turnedOver, i);
  const less = putSamplesIn(out.mub, [changed]).missing;
  test('one changed', less >= 1 && less === pieces.filter((p) => p.from < pieces[0].from + pieces[0].length && p.from + p.length > pieces[0].from).length);
  const refused = (b) => { try { putSamplesIn(b, [pack]); return false; } catch { return true; } };
  const start = new DataView(out.mub.buffer, out.mub.byteOffset).getUint32(field, true);
  test('cut short', refused(out.mub.subarray(0, start + 40)));
  for (const p of [0, 9, 0x0c, 0x0e, 0x11]) { const b = out.mub.slice(); b[start + p] ^= 0x15; test(`damaged at ${p}`, refused(b)); }
  console.log(`${process.argv[k]}: ${out.pieces} samples out, ${mub.length} -> ${out.mub.length} bytes${wrong.length ? '; WRONG: ' + wrong.join(', ') : ', and back the same'}`);
  bad += wrong.length ? 1 : 0;
}
process.exit(bad ? 1 : 0);
