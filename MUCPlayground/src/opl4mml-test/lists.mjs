// ?VLn and ?PLn, and playing a row alone (line-play.js): each note of the rows has the item of the list
// it has in the whole song, and what follows the / of a repeat of one round is left out. The same .mub as the row written out by hand.
//   node --experimental-default-type=module lists.mjs      (with the page's engine)
import { compiled } from '../engine-node.mjs';
import { lineSnippet } from '../../line-play.js';
import { timeline } from '../../mml-timeline.js';
import { numberless } from '../../silence-check.js';
const H = 'WAVA C96?GM0l8o4 ', B = 'WAVB C96?GM0l8o4 ';
const DEFS = '\n?VL1={11,22,33,44,55}\n?VL2={(1,1),(2,2),(3,3)}\n?PL1={-7,0,7}\n#*1{?VL2cd}\n#*2{e[f]3}';
const OP3 = '\n@1:{ 5,0, 15,4,6,3,30,0,1,0,0,1,0,0, 15,2,6,2,0,0,1,0,0,1,0,0,"Bass" }';
// [name, the song's rows, the first row played, the same by hand, more definitions]
const ROWS = [
  ['a row before', [H + '?VL1 ccc', 'WAVA dde'], 2, H + '?TL44d?TL55d?TL11e'],
  ['two rows before', [H + '?VL1?PL1 cc', 'WAVA c', 'WAVA dde'], 3, H + '?TL44?PA-7d?TL55?PA0d?TL11?PA7e'],
  ['a repeat', [H + '?VL1 [cd/e]3', 'WAVA d'], 2, H + '?TL44d'],
  ['macros', [H + '?VL1 *2*1c', 'WAVA d'], 2, H + 'q3?TL3q1?TL1d'],
  ['a macro', [H + '?VL1 *2', 'WAVA d'], 2, H + '?TL55d'],
  ['ties, a slide', [H + '?VL1 c&c^8c&d{e>c}r8', 'WAVA < d'], 2, H + '?TL44d'],
  ['tied into it', [H + '?VL1 cc&', 'WAVA c d'], 2, H + '?TL22c?TL33d'],
  ['ended', [H + '?VL1 cc?VL-c', 'WAVA c d'], 2, H + '?TL22c d'],
  ['ended, then v', [H + '?VL2?PL1 cc?VL-c?PL-v9c', 'WAVA c d'], 2, H + 'q2v9?PA7c d'],
  ['ended in a row after', [H + '?VL2 cc', 'WAVA ?VL-c', 'WAVA c d'], 3, H + 'q2?TL2c d'],
  ['ended, another begun', [H + '?VL1 c?VL-c?VL2c', 'WAVA c'], 2, H + 'q2?TL2c'],
  ['ended in a repeat', [H + '[?VL1 c?VL-c]3', 'WAVA c'], 2, H + '?TL11c'],
  ['levels after pairs', [H + '?VL2 cd?VL1 e', 'WAVA c'], 2, H + 'q2?TL22c'],
  ['v before the end', [H + '?VL2 c v9?VL1?VL-', 'WAVA c'], 2, H + 'q1v9c'],
  ['chosen in a tie', [H + '?VL1 cc&?VL2d', 'WAVA c'], 2, H + 'q1?TL1c'],
  ['[a/b]1', [H + '?VL1?PL1 [c/c]1', 'WAVA d'], 2, H + '?TL22?PA0d'],
  ['[a/b]1, other settings', [H + 'v5p1 [c/v12p2q3?GM40 c]1', 'WAVA d'], 2, H + 'v5p1d'],
  ['[a/b]1, a list chosen in b', [H + '?VL1 [c/c?VL2c?VL-]1c', 'WAVA d'], 2, H + '?TL33d'],
  ['[a/b]1 in a repeat', [H + '?VL1 [c[d/v9e]1/f]3', 'WAVA d'], 2, H + '?TL44d'],
  ['[a/b]1 in a macro', [H + 'v5*3c', 'WAVA d', '#*3{[c/v12 d]1 }'], 2, H + 'v5d'],
  ['[a/b]1 over rows', [H + 'v5 [c', 'WAVA /v12 c', 'WAVA ]1 c', 'WAVA d'], 4, H + 'v5d'],
  ['[a/b]1, the octave in b', [H + 'v5 [c/>v12 c]1', 'WAVA d'], 2, H + 'v5>d'],
  ['[a/b/c]1', [H + '?VL1?PL1 [c/c/c]1', 'WAVA d'], 2, H + '?TL22?PA0d'],
  ['[a/b/c]2', [H + '?VL1 [c/c/c]2', 'WAVA d'], 2, H + '?TL55d'],
  // (K k V C o l s are read once, in the text's order, whatever the repeat plays)
  ['K in b', [H + 'v5 [c/K2c]1', 'WAVA d'], 2, H + 'v5K2d'],
  ['k in b, in a repeat', [H + 'v5 [c[d/k-3e]1]2', 'WAVA d'], 2, H + 'v5k-3d'],
  ['K in a macro in b', [H + 'v5 [c/*3]1', 'WAVA d', '#*3{K1c}'], 2, H + 'v5K1d'],
  ['K twice in a repeat', [H + 'v5 [K1c/K5c]3', 'WAVA d'], 2, H + 'v5K5d'],
  ['V in b', [H + 'v5 [c/V3c]1', 'WAVA dv5d'], 2, H + 'v5dv8d'],
  ['v before and after V', [H + 'V2[v5c/V-1c]2', 'WAVA dv5d'], 2, H + 'v7dv4d'],
  ['C in b', [H + 'v5 [c/C192c]1', 'WAVA dl8d'], 2, H + 'v5d%12d%24'],
  ['C and l in b', [H + 'v5 [c/C192l4c]1', 'WAVA dl8d'], 2, H + 'v5d%48d%24'],
  ['s, an odd number of notes', [H + 'v5 s3 cde', 'WAVA de'], 2, H + 'v5d%9e%15'],
  ['POS POR POL', [H + 'v5 POR-3POL6POS1 c', 'WAVA de'], 2, H + 'v5 PO1,-3,6de'],
  [') past 15', [H + 'v9 [c)]20(', 'WAVA (d'], 2, H + 'v13d'],
  // (?VS is v: V is added to it; a slide starts at the volume before it and leaves its own)
  ['V and ?VS', [H + 'V2?VS5cV-1', 'WAVA dv5d'], 2, H + 'v7dv4d'],
  ['V and ?VS in a repeat', [H + '[V2?VS5c/V-1c]2', 'WAVA dv5d'], 2, H + 'v7dv4d'],
  ['a slide of ?VS', [H + 'v9V2?VS5,6cV-1', 'WAVA dv5d'], 2, H + 'v9?VS7,6dv4d'],
  [') after ?VS', [H + 'v3?VS5)2c', 'WAVA d'], 2, H + 'v7d'],
  [') after a slide', [H + 'v3?VS5,6)2c', 'WAVA d'], 2, H + 'v7d'],
  ['?VS and a slide', [H + '?VS5c?VS9,6c', 'WAVA d'], 2, H + 'v5?VS9,6d'],
  ['two slides on two rows', [H + 'v3?VS5,6c', 'WAVA ?VS9,6c', 'WAVA d'], 3, H + 'v5?VS9,6d'],
  // (numbers: decimal or $ and hexadecimal, blanks before them)
  ['?VL$01', [H + '?VL$01 cc', 'WAVA d'], 2, H + '?TL33d'],
  ['?PL $01', [H + 'v5?PL $01 cc', 'WAVA d'], 2, H + 'v5?PA7d'],
  ['?VL+$01', [H + '?VL1?VL+$01 c', 'WAVA d'], 2, H + '?TL33d'],
  ['?PL+ 1', [H + 'v5?PL1?PL+ 1c', 'WAVA d'], 2, H + 'v5?PA7d'],
  ['s 3', [H + 'v5s 3 c', 'WAVA de'], 2, H + 'v5d%9e%15'],
  ['s-$03', [H + 'v5s-$03 c', 'WAVA de'], 2, H + 'v5d%15e%9'],
  ['lengths', [H + 'v5c$8 c%$C >c% 12l$10 ', 'WAVA d'], 2, H + 'v5>d16'],
  [']$3 and )$2', [H + 'v5[c)$2 ]$3 ', 'WAVA d'], 2, H + 'v11d'],
  ['o alone', [H + 'v5o3>>o c', 'WAVA d'], 2, H + 'v5o3d'],
  ['a row under an echo row', [H + 'v5c', 'WAVB ?ECA,16,21', 'WAVA d'], 3, H + 'v5d\nWAVB ?ECA,16,21'],
  // (^ and & of the rows' first macros, which belong to the note before)
  ['a macro of ^', [H + 'v5c', 'WAVA *4*4d*4', '#*4{^8^8}'], 2, H + 'v5r8^8^8^8d^8^8'],
  ['a macro of settings, then ^', [H + 'v5c', 'WAVA *4^8d*5*5', '#*4{v7*3}', '#*5{&e}', '#*3{q2}'], 2, H + 'v7q2r8d&e&e'],
  ['a macro in a macro of ^', [H + 'v5c', 'WAVA *4d', '#*4{v7*5*5}', '#*5{^4}'], 2, H + 'v7r4^4d'],
  ['a hexadecimal value, then ^', [H + 'v5c', 'WAVA u$a^8d'], 2, H + 'v5u10r8d'],
  ['a hexadecimal value, then a macro of ^', [H + 'v5c', 'WAVA u$a*4d', '#*4{^8}'], 2, H + 'v5u10r8d'],
  ['no free number of one digit', [H + 'v5c', 'WAVA *4 d*4e', ...[0, 3, 4, 5, 6, 7, 8, 9].map((n) => `#*${n}{^8}`)], 2, H + 'v5r8d^8e'],
  ['s$A', [H + 'v5s$A c', 'WAVA de'], 2, H + 'v5d%2e%22'],
  ['s-$a', [H + 'v5s-$a c', 'WAVA de'], 2, H + 'v5d%22e%2'],
  ['D and ?DT', [H + 'v5D5?DT10D$3+c', 'WAVA d'], 2, H + 'v5D13d'],
  ['rows of two letters', ['WAVAB C96?GM0l8o4 ?VL1 cc', 'WAVB ccc', 'WAVAB d'], 3, H + '?TL33d\n' + B + '?TL11d'],
  ['a text for each letter', ['WAVAB C96?GM0l8o4 ?VL1 [|c|cdc|]', 'WAVAB d'], 2, H + '?TL22d\n' + B + '?TL44d'],
  ['?VL+n', [H + '?VL1 c?VL+2c', 'WAVA d'], 2, H + '?TL55d'],
  ['the note again', [H + '?VL1 c\\c', 'WAVA d'], 2, H + '?TL44d'],
  ['an OP3 row beside', ['OP3A C96 @1 l8 cc', H + '?VL1 cc', 'OP3A r8', 'WAVA d'], 4, 'OP3A C96 @1 l8\n' + H + '?TL33d', OP3],
];
let failed = 0;
for (const [name, rows, from, hand, more = ''] of ROWS) {
  const x = await compiled(lineSnippet(rows.join('\n') + DEFS + more, from, rows.length), []), y = await compiled(hand + more, []);
  const ok = x.mub && y.mub && Buffer.compare(Buffer.from(x.mub), Buffer.from(y.mub)) === 0;
  if (!ok) { failed++; console.log('FAIL', name, x.error || '', y.error || ''); }
}
// The page's own reading of the repeats (the tracker, the play marks).
// What the compilers read once ([c/>c]1c: the last c is an octave up) by the length of each note too.
for (const [mml, hand] of [['[c/>c]1c', 'c>c'], ['[c>]3d', 'ccc>d'], ['[c/K2c]1c', 'cd'], ['[c/l4c]1c', 'cc4'], ['s3 c^8c', 'c%24c%15'], ['s3 [c]2c', 'c%15c%15c%9'], ['s3 [c/c]1c', 'c%15c%15'], ['o3>>oc', 'o3c'], ['[d/>e]2\\', 'd>e<d>e']]) {
  for (const part of ['WAVA', 'OP3A', 'A']) {
    if (part === 'A' && mml === 'o3>>oc') continue;     // (below)
    const [got, want] = [mml, hand].map((x) => timeline(`${part} C96l8o4 ${x}`)[0].events.map((e) => `${e.midi}:${e.tick}:${e.len}`).join(' '));
    if (got !== want) { failed++; console.log('FAIL', part, mml, got, want); }
  }
}
for (const [mml, notes] of [['[c/d/e]2f', 'cdecf'], ['[c/d/e]1f', 'cf'], ['[c/d]2f', 'cdcf'], ['[c/d]$1 y3,$4a', 'c'], ['[c]$2 o$4 d', 'ccd']]) {
  const got = timeline(`WAVA ${mml}`)[0].events.map((e) => 'c d ef g a b'[e.midi % 12]).join('');
  if (got !== notes) { failed++; console.log('FAIL', mml, got); }
}
// The lengths of the tracker against the compiler's: long ones, dots after %n, ^ apart from its note, & and macros' ends.
const YM = '\n  @1:{\n 7, 4\n 31,12, 2,15,14, 20, 0, 0, 0\n 31, 8, 2,15, 8, 14, 0, 1, 7\n 31,12, 0,15, 8, 20, 1, 0, 0\n 31, 8, 5,15, 8, 14, 1, 1, 4,"FM"}\n';
for (const mml of ['c%300d', 'C300c1d', 'c%12.d', 'C200c1.d', 'r%300d', 'l%300cd', 'c8 ^8\\d', 'c8v9^8\\d', 'c4\\^8\\d', 'c8r8^8\\d', '[c]&^\\d', 'c%200^%100\\d', 'c %7 c', 'r..d', 's3 c8 ^8\\d', '*1%7d', 'c*2d', 'c8PC1d', 'cMC2ML5d', "c'abc'd", '{ef}16d', '{ef}%8d']) {
  for (const [row, more] of [['WAVA ?GM0', ''], ['OP3A @1', OP3], ['RHTM', ''], ['OP3A @1', YM]]) {
    const song = `${row} C128l8o4 ${row === 'RHTM' ? mml.replace(/[a-g](?=[^\w']|\d|$)/g, 'b') : mml}\n#*1{c}\n#*2{%7}\n#*3{c&}${more}`, x = await compiled(song, []);
    if (!x.mub) continue;       // (a command the row does not have)
    const total = Buffer.from(x.mub).readUInt32LE(12) - 1, end = timeline(song)[0].end;
    if (total !== end) { failed++; console.log('FAIL length', song.split('\n')[0], total, end); }
  }
}
// The same on the A–K and MSX rows, and [| a | b |]: the row is the one written by hand, in the compiler and in the tracker.
for (const [song, hand] of [
  ['D c%300d', 'D c%44d'], ['D r%300d', 'D r%150r%150d'], ['D c %7 c', 'D c l%7c'], ['D *1%4d', 'D c l%4d'], ['D c*2d', 'D c l%7d'], ['D *3d', 'D cd'], ['D *3c', 'D cc'],
  ['MSXD c|%7c', 'MSXD c l%7c'], ['AB [|c|d4|]e', 'A c e\nB d4 e'], ['A01B c[|c|d|*1|]e', 'A0 cc e\nA1 cd e\nB cc e'], ['OP3AB [|c|d4|]e', 'OP3A c e\nOP3B d4 e'],
  ['MSXD c%9.d', 'MSXD c%13d'], ['MSXD l8 c..^8. %7 r d', 'MSXD c%52r%7d%7'],
]) {
  const ext = /^MSXD (c%9|l8)/.test(song), text = (x) => `#driver mucomdotnet\n${x.replace(/^(\w+) /gm, (_, p) => (ext ? `${p} v13?MV0,83 C128l8o4` : `${p} @1C128l8o4v9 `))}\n#*1{c}\n#*2{%7}\n#*3{c&}\n${ext ? 'MSXE v10 c1' : YM}`;
  const [a, b] = [await compiled(text(song), []), await compiled(text(hand), [])];
  const notes = (x) => timeline(text(x)).map((p) => `${p.name} ${p.events.map((e) => `${e.midi}:${e.tick}:${e.len}`).join(' ')}`).join('|');
  if (!a.mub || !b.mub || (notes(song) !== notes(hand) && !/r%150/.test(hand)) || Buffer.compare(Buffer.from(a.mub), Buffer.from(b.mub))) { failed++; console.log('FAIL', song, a.error || '', b.error || '', notes(song), '|', notes(hand)); }
}
// An o or v without a number loses the character after it on the A–K and MSX rows, and at the end of a macro the rows
// down to the macro's; the page warns of each.
for (const [song, hand, lost] of [
  ['D @1l8o4v9 c>>oede', 'D @1l8o4v9 co4de', 'e'], ['D @1l8o4v9 c>>o ede', 'D @1l8o4v9 co4de', 'e'], ['D @1l8o4v9 cv5)v ede', 'D @1l8o4v9 cv5)v5de', 'e'],
  ['D @1l8o4v9 c>>o-ede', 'D @1l8o4v9 co4de', '-e'], ['D @1l8o4v9 c>>o\nD de', 'D @1l8o4v9 co4de', ''], ['D @1l8o4v9 [c>>o/e]2d', 'D @1l8o4v9 [co4e]2d', '/'],
  ['D @1l8o4v9 c>>*3de\nD fg\n#*3{o}\nD ab', 'D @1l8o4v9 co4ab', 'end'], ['WAVA ?GM0l8o4v9 c>>oede', 'WAVA ?GM0l8o4v9 co4ede', ''],
]) {
  const [a, b] = [await compiled(song, []), await compiled(hand, [])];
  const notes = (x) => timeline(x)[0].events.map((e) => `${e.midi}:${e.tick}:${e.len}:${e.vol}`).join(' ');
  const [w, more] = numberless(song), part = song.split(' ')[0];
  const row = [song, hand].map((x) => lineSnippet(`${x}\n${part} e`, x.split('\n').length + 1, x.split('\n').length + 1).split('\n').filter((l) => l.startsWith(part)).join(' ').replaceAll(part, '').replace(/\s+/g, ' '));
  const same = song.includes('\n') || (a.mub && b.mub && !Buffer.compare(Buffer.from(a.mub), Buffer.from(b.mub)));
  if (!same || a.error || b.error || notes(song) !== notes(hand) || row[0] !== row[1] || more || (w.end ? 'end' : w.lost) !== lost) { failed++; console.log('FAIL', song, a.error || '', notes(song), '|', notes(hand), '|', row.join(' | '), JSON.stringify(w)); }
}
if (numberless('A o4v9vm2 v m2 @"vo"; o\n#title o v\nK @1o4vd').length) { failed++; console.log('FAIL a warning too many'); }
console.log(failed ? `${failed} of ${ROWS.length} failed` : `all ${ROWS.length} the same`);
process.exit(failed ? 1 : 0);
