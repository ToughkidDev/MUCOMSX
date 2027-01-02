// node --experimental-default-type=module rows.mjs [the page's folder] : what the compiler of the A–K rows takes away
// (after an o or v without a number, after a #), 'memos' and comments. The tracker's length of the part against the
// compiled song's, the last row played alone against the song with the numbers written out, and the songs that the
// compiler never ends, which are not given to it.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), PAGE = pathToFileURL(path.resolve(process.argv[2] || path.join(HERE, '../..')) + '/');
const { compiled } = await import(new URL('src/engine-node.mjs', pathToFileURL(path.join(HERE, '../..') + '/')));
const { timeline } = await import(new URL('mml-timeline.js', PAGE)), { lineSnippet, playsSomething } = await import(new URL('line-play.js', PAGE));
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
// Two songs' MUBs. A song of A–K rows with a **n or a macro above 255 is written in the extended format, so a silent row
// with one goes under both.
const mubs = async (a, b) => {
  const more = /\*\*|\*256|\*\$100/.test(a) && /^(?:[AD]|OP3A) /m.test(a) ? '\nC **0' : '';
  return [await mub(a + more), await mub(b + more)];
};

// Lengths: [row, its ticks on A–K and MSX, on an OP3 row with a YM2608 voice (its memos and comment are off it first)]
const LENGTHS = [['c>>o;cd', 48, 16], ['c>>o ;cd', 48, 16], ['c>>o -;cd', 48, 16], ['cv5v;d', 32, 16], ['c>>o;o;cd', 48, 16], ["c'a;b'd", 32, 32], ["c'a:b'd", 32, 32], ["c'a;b'd;e", 32, 32],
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
  const [a, b] = await mubs(lineSnippet(song(row), 4, 4), lineSnippet(song((part === 'OP3A' && ym) || plain), 4, 4));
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
// The number of a macro's definition: 01 is 1, and $1F is a number too, but for the A–K and plain MSX rows alone.
// [definitions, call, what the call plays (null: an error there)]
const midi = (text, name) => timeline(text).find((t) => t.name === name).events.map((e) => e.midi % 12).join();
for (const part of ['A', 'D', 'MSXD', 'WAVA']) for (const [defs, call, want] of [['#*01{e}', '*1', 'e'], ['#*01{e}', '*01', 'e'], ['#*1{e}', '*001', 'e'], ['#* 0010{e}', '*10', 'e'], ['#*00{e}', '*0', 'e'], ['#*01{e}', '**-1*2', 'e'],
  ['#*0255{e}', '**0254*01', 'e'], ['#*1{g}\n#*01{e}', '*1', 'e'], ['#*01{e}\n#*1{g}', '*01', 'g'], ['#*$1{e}', '*1', 'e', 1], ['#*$0a{e}', '*10', 'e', 1], ['#*$100{e}', '*256', 'e', 1], ['#* $1{e}', '*$1', 'e', 1], ['#*1{g}\n#*$1{e}', '*1', 'e', 1]]) {
  const wav = part === 'WAVA';
  if (wav && defs.includes('$')) continue;
  const song = (x) => `${defs}\n${part} C96l8o3${wav ? '?GM0' : 'v8'}${x}\n${part} d\n${part} ${call === '**-1*2' || call.startsWith('**0') ? 'c' : call}`, [a, b] = await mubs(song(call), song(want));
  say(a && b && a.equals(b) && midi(song(call), part) === midi(song(want), part), part, defs, call);
  const [c, d] = await mubs(lineSnippet(song(call), 2, 2 + defs.split('\n').length - 1), lineSnippet(song(want), 2, 2 + defs.split('\n').length - 1));
  say(c && d && c.equals(d), part, 'alone', defs, call);
}
for (const [defs, wav, d] of [['#*1{g}\n#*$1{e}', '7', '4'], ['#*$1{e}\n#*1{g}', '7', '7'], ['#*$1{e}', '', '4']]) {
  const text = `${defs}\nWAVA ?GM0 C96l8o3*1\nD C96l8o3v8*1\n`;
  say(midi(text, 'WAVA') === wav && midi(text, 'D') === d, 'both', defs);
  const m = await mub(text), n = await mub(text.replace(/(WAVA.*)\*1/, '$1g').replace(/(D .*)\*1/, d === '4' ? '$1e' : '$1g'));
  say(wav ? m && n && m.equals(n) : !m, 'both, compiled', defs);
}
// The same in a song with rows of OPL4 MML too: what the other rows' compiler gets of the macros (Opl4Mml.cs, TextFor),
// and which definition the sheet counts for a row (macro-use.js). [definitions, call, what it plays, which row's macro]
const { MacroMap } = await import(new URL('macro-use.js', PAGE));
for (const part of ['A', 'D', 'MSXD', 'OP3A']) for (const [defs, call, want, row] of [['#*1{o3c}\n#*01{o4d}', '*1', 'o4d', 2], ['#*31{o4d}', '*031', 'o4d', 1], ['#*031{o4d}', '*31', 'o4d', 1], ['#*31{o4d}', '*$1F', 'o4d', 1], ['#*31{o4d}', '* 31', 'o4d', 1], ['#*31{o4d}', '**1*030', 'o4d', 1],
  ['#*1{*031}\n#*31{o4d}', '*1', 'o4d', 1], ['#*1{*$1F}\n#*$1F{o4d}', '*1', 'o4d', 1], ['#*31{o4g}\n#*$1F{o5e}', '*31', 'o5e', 2], ['#*$1F{o5e}\n#*31{o4g}', '*31', 'o4g', 2], ['#*1{o3c\n  e}\n#*1{o4d\n  f}', '*1', 'o4d f', 3], ['#*1{*2}\n#*01{*3}\n#*2{o3c}\n#*3{o4d}', '*1', 'o4d', 2]]) {
  const ym = part === 'OP3A', plays = ym && defs === '#*31{o4g}\n#*$1F{o5e}' ? 'o4g' : want, at = plays === want ? row : 1;
  if (ym && /[$]|\* /.test(call + (defs.startsWith('#*1{*$') ? '$' : ''))) continue;      // (an error there)
  const rows = defs.split('\n').length, song = (x) => `${defs}\nWAVA ?GM0 C96l8o3r2\n${part} ${/D$/.test(part) ? '@0' : '@1'} C96l8o3v8${x}\n${part} e\n${VOICE}`, [a, b] = await mubs(song(call), song(plays));
  say(a && b && a.equals(b) && midi(song(call), part) === midi(song(plays), part), part, 'with a WAV row', defs, call);
  const [c, d] = await mubs(lineSnippet(song(call), rows + 3, rows + 3), lineSnippet(song(plays), rows + 3, rows + 3));
  say(c && d && c.equals(d), part, 'with a WAV row, alone', defs, call);
  const map = new MacroMap(song(call).split('\n')), x = map.calls[0], def = map.def(x.id), used = map.uses();
  say(def?.row === at && used.get(x.id) === 1 && map.places(x.id).length === 1 && map.defs.filter((y) => map.inForce(y)).every((y) => used.get(y.id) || y !== def), part, 'its macro', defs, call, def?.row);
}
{
  const map = new MacroMap(['#*31{g}', '#*$1F{e}', '#*1{*31}', 'WAVA ?GM0 o3*31 *1', 'D @0 o3*31 *1']);
  say(JSON.stringify(map.calls.map((c) => map.def(c.id).row)) === '[1,3,2,3]' && map.uses().get(31) === 2 && map.uses().get('$1F') === 2 && map.uses().get(1) === 2, 'one number, two macros');
}
for (const id of ['01', '$1']) for (const [body, want] of [['o', 2], ['v', 2], ['c#', 2], ['c;', 2], ['c*1', 2], ['c*$1', 2], ['c!*1', null], ['o4c', null]]) say((endlessMacro(`#*${id}{${body}}\nD *1d`)?.endless ?? null) === want, 'never ends', id, body);
for (const id of ['01', '$1']) say(lost(`#*${id}{c#d}\nD *1`) === '#d', 'lost', id);
// A : on those rows passes over the rest of the row, and in a macro over the rest of the macro (as MUC2MUB does): [definitions,
// the row, the same without it]. The part goes on with its next row; !, and a : on a row of OPL4 MML, end the part.
const DEFS = '#*1{e:f}\n#*2{*1g}\n#*3{:f}\n#*4{e:f;}\n#*5{o4:o5}\n#*6{e :*1}\n';
for (const wav of [false, true]) for (const part of ['A', 'D', 'MSXD', 'OP3A']) for (const [row, same] of [['c:e', 'c'], [':c', ''], ['c :;e', 'c'], ['c*1g', 'ceg'], ['*2 c', 'e g c'], ['c*3d', 'c d'], ['c*4g', 'ceg'], ['*5 c', 'o4 c'], ['*1:*1', 'e'], ['c&:e', 'c&'], ['c:!', 'c'],
  ['c4:8', 'c4'], ['[c*1]2', '[ce]2'], ['c:]2', 'c'], ['l4:l16', 'l4'], ['*6 c', 'e c'], ['o5:', 'o5'], ['v4c:v9', 'v4c']]) {
  if ((wav || part === 'OP3A') && row.includes('*4')) continue;      // (an error there)
  if (part === 'MSXD' && row === 'c4:8') continue;     // (:8 is a label there, and makes the song an extended one)
  const text = (x) => `${wav || part === 'OP3A' ? DEFS.replace(/#\*4.*\n/, '\n') : DEFS}${wav ? 'WAVA ?GM0 C96 r2\n' : ''}${part} ${/D$/.test(part) ? '@0' : '@1'} C96l8o3v8 ${x}\n${part} d\n${VOICE}`, at = DEFS.split('\n').length + wav;
  const [a, b] = [await mub(text(row)), await mub(text(same))], notes = (x) => JSON.stringify((({ events, end }) => [events.map((e) => [e.tick, e.kind, e.midi, e.len, e.vol]), end])(timeline(x).find((t) => t.name === part)));
  say(a && b && a.equals(b), part, wav ? 'with a WAV row' : '', 'skipped', row);
  say(notes(text(row)) === notes(text(same)), part, 'skipped, tracker', row);
  for (const k of [at, at + 1]) {
    const [c, d] = [await mub(lineSnippet(text(row), k, k)), await mub(lineSnippet(text(same), k, k))];
    say(c && d ? c.equals(d) : !c === !d && !playsSomething(text(row).split('\n')[k - 1]), part, 'skipped, alone', k - at, row);
  }
}
for (const [row, end] of [['D @0 l8 c!e\nD g', 16], ['WAVA ?GM0 l8 c:e\nWAVA g', 16], ['D @0 l8 c:e\nD g', 32]]) say(timeline(row)[0].end === end, 'ends', row);
{ // (a note added at the end of the part goes in front of it)
  const t = timeline('D @0 l8 c :e')[0].tail;
  say(t.col === 10 && t.before && !t.ended, 'added before', t);
}
say(lost('D @0 c:o;e') === '' && lost('#*1{c:o}\nD *1') === '' && endlessMacro('#*1{c:o}\nD *1') === null && endlessMacro('#*1{c:;}\nD *1') === null && endlessMacro('#*1{c;:}\nD *1')?.endless === 2, 'skipped, no warning');
// At the ends of the octaves (as MUC2MUB): < at o1 and > at o8 change nothing, and in a slide the octave goes on beyond
// them, to the notes of the other end. [the row, the notes' octaves (a slide: of its two notes), the same row written out]
for (const part of ['A', 'D', 'MSXD', 'OP3A']) for (const [row, octaves, same] of [['o1<c<c>c', '112', 'o1cc>c'], ['o8>>c<c', '87', 'o8c<c'], ['>>>>c', '8', 'o8c'], ['o1{c<c}4 c', '188', 'o1{c<c}4 o8c'], ['o1{c<c}4 >c', '181', 'o1{c<c}4 o1c'],
  ['o1{c<c}4 <c', '187', 'o1{c<c}4 o7c'], ['o8{c>c}4 <c', '818', 'o8{c>c}4 o8c'], ['o8{c>c}4 >>c', '813', 'o8{c>c}4 o3c'], ['o8{c>c}4 o8>c', '818', 'o8{c>c}4 o8c'], ['o1{c<c}4 >>>c', '183', 'o1{c<c}4 o3c'], ['*1c', '1', 'o1c'], ['o7[c>]3 c', '7778', 'o7[c>]3 o8c']]) {
  const text = (x, more = '') => `#*1{o1<<}\n${part} ${/D$/.test(part) ? '@0' : '@1'} l8v8 ${x}\n${part} ${more}d\n${VOICE}`;
  const a = await mub(text(row)), b = await mub(text(same)), notes = timeline(text(row)).find((t) => t.name === part).events.filter((e) => e.kind === 'note');
  if (!row.startsWith('o7[')) say(a && b && a.length === b.length, part, 'octave ends', row);
  const heard = notes.slice(0, -1).map((e) => Math.floor(e.midi / 12) - 1).join('');
  say(/\{/.test(row) ? heard.at(-1) === octaves.at(-1) : heard === octaves, part, 'octave ends, tracker', row, heard);
  const alone = lineSnippet(text(row), 3, 3), c = await mub(alone), last = timeline(alone).find((t) => t.name === part).events.at(-1);
  say(c && Math.floor(last.midi / 12) - 1 === +octaves.at(-1), part, 'octave ends, alone', row);
  if (part !== 'OP3A') say(c.includes(Buffer.from([16, octaves.at(-1) * 16 - 14])), part, 'octave ends, alone', row);
}
// The & right before a macro's } leaves no tie, whatever is before it (as MUC2MUB).
for (const part of ['A', 'D', 'MSXD', 'OP3A']) for (const [body, same] of [['r&', 'r'], ['c&', 'c'], ['c v9& ', 'c v9'], ['c&&', 'c&|&'], ['[c]2&', '[c]2'], ['&', '']]) {
  const text = (n) => `#*1{${body}}\n#*2{${same}}\n${part} ${/D$/.test(part) ? '@0' : '@1'} l8v8 r*${n} d\n${VOICE}`, a = await mub(text(1)), b = await mub(text(2));
  say(a && b && a.equals(b), part, 'tie at a macro\'s end', body);
}
// A ! leaves the part's L (as MUC2MUB); on a row of OPL4 MML it takes the L away, and a : does not.
for (const [row, tick] of [['D @0 l8 c L d !', 16], ['A @1 l8 c L d ! e', 16], ['D @0 l8 c ! L d', null], ['WAVA ?GM0 l8 c L d !', null], ['WAVA ?GM0 l8 c L d :', 16]]) say(timeline(`${row}\n${VOICE}`)[0].loopTick === tick, 'L and !', row);
for (const part of ['A', 'D', 'MSXD', 'OP3A']) {
  const text = (x) => `${part} ${/D$/.test(part) ? '@0' : '@1'} l8v8 c L d${x}\n${VOICE}`, [a, b] = [await mub(text(' !')), await mub(text(''))];
  say(a && b && a.equals(b), part, 'L and !');
}
// A number defined twice with different texts: the earlier ones, and the row of the one in force.
const { replacedMacros } = await import(new URL('macro-use.js', PAGE));
for (const [rows, want] of [[['#*1{c}', '#*1{d}', 'D *1'], '1>2'], [['#*1{c}', '#*1{c} ; again', 'D *1'], ''], [['#*1{c}', '#*2{c}', 'D *1'], ''], [['#*1{c}', '#*01{d}', '#*$1{e}', 'D *1'], '1>3,1>3'], [['#*1{c}', '#*1{d}', '#*1{c}'], '1>3'],
  [['#*31{c}', '#*$1F{d}', 'WAVA *31'], ''], [['#*$1F{c}', '#*$1f{d}', 'WAVA c'], '$1F>2'], [['#*1{c', ' d}', '#*1{e}', 'WAVA *1'], '1>3'], [['; #*1{c}', '#*1{d}', 'D *1'], '']]) {
  const got = replacedMacros(rows).map((x) => `${x.n}>${x.used}`).join();
  say(got === want, 'defined twice', rows, got);
}
// A part holds 65,535 bytes: one note more is an error that names the part and the row, for every part (not the last alone).
const notes = (part, n) => { let t = ''; for (let i = 0; i < n; i += 100) t += `${part} l16 ${'cdefgab'.repeat(15).slice(0, Math.min(100, n - i))}\n`; return t; };
for (const [head, part, most] of [['', 'D', 32765], ['#opl4\n', 'D', 32765], ['#mucomsx\n', 'D', 32765], ['OP3A @2 c\n', 'D', 32765], ['', 'A', 32765], ['', 'OP3D', 32765], ['', 'L', 40000]]) {
  const text = (n) => `${head}${part} ${part === 'D' ? 'v8' : '@1'} o4\n${notes(part, n)}E v8 c\n${VOICE}  @2:{ 0,0 ${Array(24).fill(1).join(',')} }\n`, over = await compiled(text(most + 200), []);
  const said = /^\[row:(\d+) column:\d+\].*65535.*Ch\.(\w+): \d+byte/.exec(String(over.error)), rows = text(0).split('\n').findIndex((l) => l.startsWith(part)) + 1;
  say(!over.mub && said?.[2] === part && +said[1] > rows + 300, head.trim(), part, 'over 65,535 bytes', String(over.error).slice(0, 200));
  if (part === 'D') say((await compiled(text(most), [])).mub, head.trim(), part, 'up to 65,535 bytes');
}
console.log(bad ? `${bad} of ${done} DIFFERENT` : `all ${done} the same`);
process.exit(bad ? 1 : 0);
