// node --experimental-default-type=module rows.mjs [the page's folder] : what the compiler of the A–K rows takes away
// (after an o or v without a number, after a #), 'memos' and comments. The tracker's length of the part against the
// compiled song's, the last row played alone against the song with the numbers written out, and the songs that the
// compiler never ends, which are not given to it.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PAGE = pathToFileURL(path.resolve(process.argv[2] || path.join(HERE, '../..')) + '/');
const { compiled } = await import(new URL('src/engine-node.mjs', pathToFileURL(path.join(HERE, '../..') + '/')));
const { timeline } = await import(new URL('mml-timeline.js', PAGE)), { lineSnippet } = await import(new URL('line-play.js', PAGE));
const { numberless, endlessMacro } = await import(new URL('silence-check.js', PAGE));
const VOICE = `  @1:{
 7, 4
 31,12, 2,15,14, 20, 0, 0, 0
 31, 8, 2,15, 8, 14, 0, 1, 7
 31,12, 0,15, 8, 20, 1, 0, 0
 31, 8, 5,15, 8, 14, 1, 1, 4,"FM"}
`;
let bad = 0, done = 0;
const say = (ok, ...what) => { done++; if (!ok) { bad++; console.log('DIFFERENT', ...what); } };
const mub = async (text) => { const r = await compiled(text, []); return r.mub ? Buffer.from(r.mub) : null; };

// Lengths: [row, its ticks on A–K and MSX, on an OP3 row with a YM2608 voice (its memos and comment are off it first)]
const LENGTHS = [['c>>o;cd', 48, 16], ['c>>o ;cd', 48, 16], ['c>>o -;cd', 48, 16], ['cv5v;d', 32, 16], ['c>>o;o;cd', 48, 16], ["c'a;b'd", 32, 32], ["c'a;b'd;e", 32, 32],
  ["co'ab'd", 48, 16], ["c'*1'd", 32, 32], ['**2*1d', 32, 32], ['** 2* 1 d*2', 48, null], ['ov*1', 32, 32], ['*5', 32, 32], ['**2c**0*1', 48, 48], ['**-1*4d', 32, 32], ['v**1d', 48, 48], ['c#d e', 32, 32], ['c# -de', 32, 32], ['c#;de', 48, 16], ['c+d', 32, 32], ['*3d', 32, 32], ['*4e', 32, 32]];
for (const part of ['A', 'D', 'MSXD', 'OP3A']) for (const [row, plain, ym] of LENGTHS) {
  const text = `#*1{e8f8}\n#*3{'x;y'c}\n#*4{'}'c}\n#*5{v{c>e}c}\n${part} ${/D$/.test(part) ? '' : '@1 '}l8 o4 v5 ${row}\n${VOICE}WAVX ?GM0 r%1\n`, want = part === 'OP3A' ? ym : plain;
  if (want === null) continue;     // (the OP3 rows take no blanks there)
  const m = await mub(text), made = m && m.readUInt32LE(12) - 1, shown = timeline(text).find((t) => t.name === part).end;
  say(made === want && shown === want, part, row, { compiled: made, tracker: shown, want });
}

// The last row alone: [the row before it, the same with the numbers written and nothing lost, that of the OP3 row]
const ALONE = [['o3>>o>', 'o3'], ['o3 v9 v5 v ;v2', 'o3 v2', 'o3 v5'], ["'intro' o3 v9", 'o3 v9'], ["o3 'v2 o6' v9", 'o3 v9'], ['o3 l8 c#d >', 'o4 l8'], ['*2', 'o3'], ['o5 *3', 'o3'], ['o4 v9 o', 'o4 v9'], ['**1 *2', 'o3'], ['o5 ** -1 *4', 'o3', null]];
for (const part of ['A', 'D', 'OP3A']) for (const [row, plain, ym] of ALONE) {
  const song = (r) => `#*2{'o6;'o3}\n#*3{o3'x'}\n${part} ${part === 'D' ? '@0' : '@1'} v7 ${r}\n${part} c4 d4\n${VOICE}`;
  if (part === 'OP3A' && ym === null) continue;
  const a = await mub(lineSnippet(song(row), 4, 4)), b = await mub(lineSnippet(song((part === 'OP3A' && ym) || plain), 4, 4));
  say(a && b && a.equals(b), part, 'alone', row, lineSnippet(song(row), 4, 4).split('\n')[2]);
}

// Warnings: what is lost, and where the compiler never ends (the row that calls the macro)
const lost = (text) => numberless(text).map((x) => x.cmd + x.lost).join();
for (const [text, want] of [['A @1 v5)Lvc d', 'vc'], ['A @1 >>o ;c', 'o;'], [`OP3A @1 >>o ;c\n${VOICE}`, 'o'], [`OP3A @1 >>o 'ab'd\n${VOICE}`, 'od'], ["A @1 'o ;' c", ''], ['A @1 c#d', '#d'], ['WAVA ?GM0 c#d', ''], ['A @1 ; o c', '']]) say(lost(text) === want, 'warning', text.split('\n')[0], lost(text));
for (const [text, want] of [['#*1{>>o}\nD l8 c*1d', 2], ['#*1{v5v}\nA @1 *1', 2], ['#*1{c;d}\nD *1', 2], ["#*1{o'x'}\nD c*1", 2], ['#*1{c#}\nD *1', 2], ['#*1{c*2}\n#*2{o -}\nD c\nD *1', 4], ['D c*1d\n#*1{>>o}\nD e', null], ['#*1{>>o}\nD c!*1d', null],
  ['#*2{>>o}\nD c**1*1d', 2], ['#*1{>>o}\n#*2{c}\nD c**1*1d', null], ['#*1{>>o}\n#*2{c}\nD c**1', null], ['#*1{r}\n#*2{**1*1}\nD *2 c', 3], ['#*2{e*2}\nD c*2', 2], ['#*2{e!*2}\nD c*2', null], ['#*2{e*1}\n#*1{*3}\n#*3{c}\nD c*2*2', null], ['#*2{e*2}\nD c', null],
  ['#*1{>>o4}\nD c*1d', null], ["#*1{'o'}\nD c*1", null], ['#*1{>>o}\nWAVA ?GM0 c*1', null], ['#*1{>>o}\nD c', null], ['#*1{cvm}\nD c*1', null]]) {
  const got = endlessMacro(text)?.endless ?? null;
  say(got === want, 'never ends', text, got);
}
console.log(bad ? `${bad} of ${done} DIFFERENT` : `all ${done} the same`);
process.exit(bad ? 1 : 0);
