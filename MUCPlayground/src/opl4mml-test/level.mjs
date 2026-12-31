// u, the short name of ?TL on a WAV row: a song written with either is the same .mub, byte for byte.
//   node level.mjs [songs or folders: their ?TL are written as u]      (with the page's engine)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { compiled } from '../engine-node.mjs';
const W = 'WAVA C96 ?GM0 l8 o4 ';
const SONGS = {
  'the ends': 'u0 c u127 d', 'written together': 'q1u16o2gu13g16u17o5c4', 'a slide': 'u0cu32,24c4u12g', 'its clocks': 'u16,1 e u127,65535 e',
  'both names': '?TL20cu13d?TL16,24e', 'v and V': 'V2v10cu13dv12e)2f', '?LD': '?LD1u13c?LD0u24,12e4', '?VE': '?VE1u10c2u40,30c2u20c4c\n?VE1={255,200,150,100,60}',
  'a slide cut short': 'u0,96c4u60,12d4v10e4u30,48f2v15g', 'repeats': '[u10c/u30,10d]3e', 'the loop': 'u10cLu40,40d4e4u5,20f4', 'ties': 'c4&u30c4&u60,20c2',
  'macros': '*3g\n#*3{*4u20,8c}\n#*4{u5c4}', 'poly': '?PY2u16cu13d', 'an echo of it': 'u16c4\nWAVB ?ECA,10,16', 'pages': 'u13c4e4\nWAVA1 ?GM0o4u40c4u20,20e4', 'several rows': 'u13c4\nWAVBC ?GM10l8o4 u40c4u10,48e4',
};
const long = (text) => text.replace(/u(?=\d)/g, '?TL');
let failed = 0, n = 0;
async function same(name, a, b, files = []) {
  const x = await compiled(a, files), y = await compiled(b, files), ok = a !== b && x.mub && y.mub && Buffer.compare(Buffer.from(x.mub), Buffer.from(y.mub)) === 0;
  n++; if (!ok) { failed++; console.log('FAIL', name, x.error || '', y.error || ''); }
}
for (const [name, mml] of Object.entries(SONGS)) await same(name, long(W + mml), W + mml);
const songs = process.argv.slice(2).flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).map((f) => join(p, f)) : [p])).filter((f) => /\.muc$/i.test(f));
for (const f of songs) {
  // (the letters of a WAV row or a macro, not those of a tag or a comment; the files beside it go with it)
  const text = new TextDecoder('shift_jis').decode(readFileSync(f)), dir = dirname(f);
  const short = text.split('\n').map((l) => (/^(WAV|#\*|[^#])/.test(l) ? l.replace(/^[^;]*/, (s) => s.replace(/\?TL(?=\d)/g, 'u')) : l)).join('\n');
  if (short !== text) await same(f, text, short, readdirSync(dir).filter((q) => /\.(o4w|bin|dat|wav|fui)$/i.test(q)).map((q) => ({ name: q, bytes: readFileSync(join(dir, q)) })));
}
console.log(failed ? `${failed} of ${n} failed` : `all ${n} the same`);
process.exit(failed ? 1 : 0);
