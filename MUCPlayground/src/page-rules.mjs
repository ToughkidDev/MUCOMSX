// node page-rules.mjs : rules of the page's modules that need neither the engine nor a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyLines } from '../editor-assist.js';
import { timeline } from '../mml-timeline.js';
import { lineSnippet } from '../line-play.js';
import { MacroMap, macroKind, macroSong, macroTrial } from '../macro-use.js';
import { macroFault, macroText, trialError } from '../macro-editor.js';
import { sheetRows } from '../macro-sheet.js';
import { silentParts } from '../silence-check.js';
import { fitName, fitNames, fitSample, instrumentState, instrumentWhole, leftOut, newPack, writePack, readPack, packSamples } from '../opl4-pack.js';
import { carryTables, commandMoves, copyPack, freeTable, listenSong, oneLine, pickedWith, renumberLines, renumberTable, songPicks, songTables,
  tableItem, tableKey, tableUsers, voiceDef, voiceItem, withPick, withRest } from '../opl4-pack-edit.js';
import { formatVoice, newVoice } from '../opl-voice.js';
import { moveFromPack, moveToPack, op3Voices, rowPicks, sameMub, tagPicks } from '../opl4-move.js';
import { BankView } from '../bank-view.js';
import { importMap } from './import-map.mjs';
import { mapGaps, newInstrument, noteSample, typedNote } from '../opl4-wave.js';
import { opl4RomFault, isFreeOpl4Rom } from '../opl4-rom.js';

// A macro over several lines ends at its own brace: not at one in a voice's name, nor in a comment.
const lines = (text) => bodyLines(text.split('\n')).join('');
assert.equal(lines('#*2{ {g4 c}\n r {e2 g} }\nWAVA *2 c'), '010');
assert.equal(lines('#*1{c ; } \n d\n e}\nWAVA *1'), '0110');
assert.equal(lines('#*1{ c\n#*2{x}\nWAVA *2'), '000');
for (const name of ['{ab}4', '}', '{']) assert.equal(lines(`#*7{@"${name}" v10\n c}`), '01', name);
assert.equal(lines('?KE1={0%12,\nL 20%3,-20%6,\n0%3}\nOP3A @1 c'), '0110');
for (const name of ['}', '{', 'a']) {
  const song = `#*7{v9\n@"${name}" q2 e}\nWAVA @1 l4 *7 c\nWAVA f`;
  assert.deepEqual(timeline(song)[0].events.map((e) => e.midi % 12), [4, 0, 5], name);
  assert.ok(lineSnippet(song, 4, 4).includes(`@"${name}" q2`), name);
}

// What a macro sets counts for the warning of a part without sound, over several lines too (in a
// song with OPL4 rows; mucom88's compiler reads a macro on one line).
const psg = (macro, more = '') => silentParts(`#*7{${macro}}\nD *7 o4 c\n${more}`).length;
assert.equal(psg('E255,255,0,0,0,255 v12'), 0);
assert.equal(psg('E255,255,0,0,0,255 ; {\n v12', 'WAVA ?GM0 c'), 0);
assert.equal(psg('E255,255,0,0,0,255\n v12'), 1);
assert.equal(psg('o4\n', 'WAVA ?GM0 c'), 1);

// So does what MucoMSX's extensions set before the first note (heard on the engine: ?XT1 rows
// need v only, ?EP8 and ?EP0 not even that), in a phrase too, however many rows it takes; the
// notes of a definition are not the row's own.
const missing = (song) => silentParts(song).map((s) => `${s.part} ${s.row} ${s.missing.join('+')}`).join();
const P = 'PSGS ?FD1={?EN2 ?XS15 ?XS10 ?FR}\n';
assert.equal(missing('MSXD ?XU1 ?XT1 o4 c%4 !'), 'MSXD 1 vol');
assert.equal(missing('MSXD ?XU1 ?XT1 v12 o4 c%4 !'), '');
assert.equal(missing(P + 'MSXD ?XU1 ?XT1 ?EP8,1,2,0,0 ?EL10 o4 c%4 !'), '');
assert.equal(missing(P + 'MSXD ?XU1 ?XT1 ?FC1 ?EL10 o4 c%4 !'), 'MSXD 2 vol');
assert.equal(missing(P + 'PSGS ?FD2={?EP8,1,2,0,0 ?FR}\nMSXE ?XU1 ?XT1 ?FC2 o4 c%4 !'), '');
assert.equal(missing(P + 'PSGS ?FD2={?EP8,1,2,0,0 ; }\nPSGS o4 c%4 ?FR}\nMSXE ?XU1 ?XT1 ?FC2 !'), '');
assert.equal(missing('PSGS ?FD2={o4 c%4 ?FR}\nMSXD ?XU1 ?XT1 ?FC2 v12 !'), 'MSXD 2 vol');
assert.equal(missing('MSXD ?FD1={c8 d8 ?FR}\nMSXD ?EP2,41,112 v12 o4 l8 ?FC1 !'), '');
assert.equal(missing('MSXD ?FD1={c8 ?FC1 ?FR}\nMSXD ?EP2,41,112 o4 ?FC1 !'), 'MSXD 2 vol');
assert.equal(missing('MSXD ?EP0,$81,$38 o4 c\nMSXE ?EP0,0,0 o4 c\nMSXF o4 c'), 'MSXE 2 vol,MSXF 3 env+vol');
// The rows a macro goes on over are its own, not a part's (D41 is a detune there).
assert.equal(missing('#*1{o3 c\nD41 <f+ D4 c}\nWAVA @1 v9 *1'), '');
assert.equal(missing('#*1{o3 c\nD41 <f+ D4 c}\nWAVA @1 v9 *1\nD o4 c'), 'D 4 env+vol');
assert.equal(missing('SCCA @0 ?XU1 ?XT1 ?EL10 o4 c%4 !'), 'SCCA 1 vol');

// A package keeps every instrument it is given, or says which it cannot number.
const wave = newInstrument('a'); wave.samples = [{ name: 's', data: Int16Array.from({ length: 64 }, (_, i) => (i % 9) * 900), bits: 16, rate: 22050, loopStart: 0, loopEnd: 64 }];
const pack = newPack('p'); pack.instruments.set(1024, wave);
assert.deepEqual([...readPack(writePack(pack)).instruments.keys()], [1024]);
for (const n of [0, 1025, 1.5]) {
  const bad = newPack('p'); bad.instruments.set(1, wave); bad.instruments.set(n, wave);
  assert.throws(() => writePack(bad), (e) => e.code === 'slot' && e.slot === n);
}

// Its tables, OPL voices and commands (format 3.00, docs/OPL4_MML.TXT 3.6) come back as they were given,
// in the file's order; without any the file is the 1.00 or 2.00 it was; what a song could not take is refused.
{
  const p = newPack('t'); p.instruments.set(2, { ...wave, commands: ' ?VE1 ?KE255,150 ' }); p.instruments.set(3, wave);
  const table = (kind, n, more = {}) => p.tables.set(kind + n, { kind, n, name: `${kind} 이름`, text: ` 1%2,\r\n 3 ; 주석 ${n}`, speed: 100, depth: 100, ...more });
  table('KT', 15); table('KE', 255, { speed: 9999, depth: 1 }); table('VE', 10); table('VE', 2); table('PE', 0);
  p.voices.set(255, { n: 255, name: 'ベル', text: '0,0' }); p.voices.set(0, { n: 0, name: '', text: '1' });
  const bytes = writePack(p), back = readPack(bytes);
  assert.equal(bytes[5], 3); assert.equal(packSamples(bytes), 1);
  assert.deepEqual([...back.tables.keys()], ['VE2', 'VE10', 'KE255', 'PE0', 'KT15']);
  for (const [key, x] of back.tables) assert.deepEqual(x, p.tables.get(key), key);
  assert.deepEqual([...back.voices.values()], [p.voices.get(0), p.voices.get(255)]);
  assert.deepEqual([back.instruments.get(2).commands, back.instruments.get(3).commands], ['?VE1 ?KE255,150', undefined]);
  assert.deepEqual(writePack(back), bytes);
  for (let n = 64; n < bytes.length; n += 7) assert.throws(() => readPack(bytes.subarray(0, n)), undefined, `cut at ${n}`);
  p.tables.clear(); p.voices.clear(); p.instruments.get(2).commands = ' ';
  assert.equal(writePack(p)[5], 1);
  const only = newPack('o'); only.tables.set('VE1', { kind: 'VE', n: 1, name: '', text: '255' });
  assert.equal(readPack(writePack(only)).tables.get('VE1').text, '255');
  for (const x of [{ kind: 'KT', n: 1024, text: '0' }, { kind: 'VE', n: 1024, text: '0' }, { kind: 'VE', n: -1, text: '0' }, { kind: 'VE', n: 1, text: '' }, { kind: 'VE', n: 1, text: '1'.repeat(65536) }, { kind: 'KE', n: 1, text: '0', speed: 0 }, { kind: 'XX', n: 1, text: '0' }]) {
    const bad = newPack('b'); bad.tables.set('x', x);
    assert.throws(() => writePack(bad), (e) => e.code === 'table', JSON.stringify(x).slice(0, 60));
  }
  const bad = newPack('b'); bad.voices.set(1024, { n: 1024, text: '0' });
  assert.throws(() => writePack(bad), (e) => e.code === 'table' && e.table === '@1024');
  // Format 4.00: numbers over 255 (?KT over 15), 1,024 of each kind. A 3.00 file with such a number is refused.
  const all = newPack('all'); for (let n = 0; n < 1024; n++) { for (const kind of ['VE', 'KE', 'PE', 'KT']) all.tables.set(kind + n, { kind, n, name: `${kind}${n}`, text: `${n % 8}`, speed: 100, depth: 100 }); all.voices.set(n, { n, name: '', text: `${n}` }); }
  const full = writePack(all), whole = readPack(full);
  assert.equal(full[5], 4); assert.deepEqual([whole.tables.size, whole.voices.size], [4096, 1024]); assert.deepEqual(whole.tables, all.tables); assert.deepEqual(writePack(whole), full);
  for (const [kind, n, v] of [['KT', 15, 3], ['KT', 16, 4], ['VE', 255, 3], ['PE', 256, 4], ['@', 255, 3], ['@', 256, 4]]) {
    const x = newPack('x'); if (kind === '@') x.voices.set(n, { n, name: '', text: '0' }); else x.tables.set(kind + n, { kind, n, name: '', text: '0', speed: 100, depth: 100 });
    const b = writePack(x); assert.equal(b[5], v, `${kind}${n}`);
    if (v === 4) { b[5] = 3; assert.throws(() => readPack(b), (e) => e.code === 'cut'); }
  }
  // A song numbers its own tables so high only with a package.
  const defs = ['?VE300={ 9 }', '?KT99={ 0,0,0,0,0,0,0,0,0,0,0,0 }', 'WAVA @1 ?VE300 ?KT99 c'];
  assert.deepEqual(songTables(defs).map((y) => y.kind + y.n), []);
  assert.deepEqual(songTables(['#opl4wavs a.o4w', ...defs]).map((y) => y.kind + y.n), ['VE300', 'KT99']);
}

// The OPL4's sample ROM: a whole one is taken, damaged ones are not.
const file = readFileSync(new URL('../opl4/opl4-gm-free.rom', import.meta.url)), rom = Uint8Array.from(file);
const buffer = (n, from = rom) => { const b = new Uint8Array(n); b.set(from.subarray(0, n)); return b.buffer; };
assert.equal(opl4RomFault(rom.buffer), null);
assert.ok(isFreeOpl4Rom(rom.buffer), 'FREE_CRC in opl4-rom.js is the wave set\'s');
assert.equal(opl4RomFault(buffer(0x400000)), null);                         // (a dump that goes on)
for (const n of [0, 4096, 0x100000, 0x1fffff, 0x400001]) assert.equal(opl4RomFault(buffer(n)), 'size', n);
assert.equal(opl4RomFault(new ArrayBuffer(0x200000)), 'data');              // zeros
assert.equal(opl4RomFault(new Uint8Array(0x200000).fill(255).buffer), 'data');
assert.equal(opl4RomFault(buffer(0x200000, new TextEncoder().encode('<!DOCTYPE html><title>502</title>'.repeat(70000)))), 'data');
assert.equal(opl4RomFault(buffer(0x200000, rom.subarray(0, 0x180000))), 'data');   // its end missing, filled up
assert.equal(opl4RomFault(buffer(0x200000, rom.subarray(1))), 'data');      // shifted
const one = Uint8Array.from(rom); one[0x1ffff0] ^= 1;
assert.ok(!isFreeOpl4Rom(one.buffer));
if (process.env.OPL4_ROM) assert.equal(opl4RomFault(readFileSync(process.env.OPL4_ROM)), null);
// What a song and a package's commands take, and their numbers changed.
const mml = ['?VE1={ 255%2 }', '?KE2,50={0%3, 5%4} ; ?VE1', 'WAVA @5 ?VE1 c ?KE2,150,,3 d ?VE- ?PE 3 ?KT4,24 ; ?VE1', 'OP3A @7 c ?VE1 d @8,7,6', 'D ?KT5 c', '#*1{ ?VE1 c }', '#opl4wav 3, a, @1, 90 {?VE1}'];
assert.deepEqual(songPicks(mml).filter((p) => p.n !== null).map((p) => `${p.row}${p.kind}${p.n}`), ['3VE1', '3KE2', '3PE3', '3KT4', '4VE1', '6VE1', '7VE1']);
assert.deepEqual(op3Voices(mml).picks.map((p) => `${p.row}@${p.n}`), ['4@7', '4@8', '4@7']);
assert.equal(renumberLines(mml, songPicks(mml).filter((p) => p.kind === 'VE' && p.n === 1), () => 12)[2], 'WAVA @5 ?VE12 c ?KE2,150,,3 d ?VE- ?PE 3 ?KT4,24 ; ?VE1');
assert.equal(renumberLines(mml, op3Voices(mml).picks.filter((p) => p.n === 7), () => 100)[3], 'OP3A @100 c ?VE1 d @8,100,6');
// Every way to write a voice's number: $hex, both of @a,b, in a macro; one of a macro that other rows call stays apart,
// and so do the rows where a macro makes the number.
const at = (list) => list.map((p) => `${p.row}@${p.n}:${p.at}-${p.end}`), odd = ["#*1{ @$01 }", '#*2{ @1 c }', 'OP3A @$01 c *1 @2,$1,6 "@1" \'@1\' ; @1', 'OP3B *2 c', 'WAVA *2 @1 d @$1', 'OP3C @*3 c'];
assert.deepEqual([at(op3Voices(odd).picks), at(op3Voices(odd).stuck), op3Voices(odd).openRows], [['3@1:6-9', '3@2:16-17', '3@1:18-20', '1@1:6-9'], ['2@1:6-7'], [6]]);
assert.deepEqual([at(rowPicks(odd, 'WAV').picks), at(rowPicks(odd, 'WAV').stuck)], [['5@1:9-10', '5@1:14-16'], ['2@1:6-7']]);
assert.equal(renumberLines(odd, op3Voices(odd).picks.filter((p) => p.n === 1), () => 5)[2], 'OP3A @5 c *1 @2,5,6 "@1" \'@1\' ; @1');
assert.deepEqual(at(tagPicks(['#opl4wav 3, a, @1, 90 {?VE1}', '#opl4wav 4, , "@1024"', '#opl4wav 5, @7, x.wav', '#opl4wav 6, x, @12x'])), ['1@1:16-17', '2@1024:16-20']);
assert.equal(timeline('OP3A @$1F c')[0].events[0].inst, 31);
assert.deepEqual([...pickedWith(mml)].map(([k, v]) => `${k}:${[...v]}`), ['VE1:w5,o7', 'KE2:w5', 'PE3:w5', 'KT4:w5']);
assert.deepEqual(songTables(mml).map((x) => `${x.kind}${x.n}:${x.row}-${x.endRow}`), ['VE1:1-1', 'KE2:2-2']);
// An instrument's commands: the boxes and the text beside them are one text.
const cmds = '?VE1 ?KE2,150,,3 p3 ; loud\n?DT12';
assert.deepEqual([commandMoves(cmds).VE.n, commandMoves(cmds).KE.speed, commandMoves(cmds).KE.start, commandMoves(cmds).PE], [1, 150, 3, null]);
assert.equal(withPick(cmds, 'KE', null), '?VE1 p3 ; loud\n?DT12');
assert.equal(commandMoves(withRest(cmds, 'q2')).rest, 'q2');
assert.equal(commandMoves(withRest(cmds, 'q2')).KE.speed, 150);
assert.ok(!oneLine(cmds).includes('\n') && !oneLine(cmds).includes(';'));
// The same table is one that does the same, however it is written.
const ve = (rows) => tableItem(rows.split('\n'));
assert.equal(tableKey(ve('?VE1={ 255%2, ; x\n 10%3 }')), tableKey(ve('?VE9={255%2,10%3}')));
assert.notEqual(tableKey(ve('?VE1={255%2}')), tableKey(ve('?VE1={254%2}')));
// Into another package its tables come along: the same one is not doubled, another under its number gets a free one.
const from = newPack('from'), into = newPack('into'), inst = { ...wave, commands: '?VE1 ?KE2 p3' };
from.tables.set('VE1', ve('?VE1={ 1%1 }')); from.tables.set('KE2', ve('?KE2={ 5%5 }'));
into.tables.set('VE1', ve('?VE1={ 2%2 }')); into.tables.set('KE7', ve('?KE7={5%5}'));
const came = carryTables(into, (k, n) => from.tables.get(k + n), inst);
assert.deepEqual([came.inst.commands, came.added, came.short.length, [...into.tables.keys()].sort().join()], ['?VE0 ?KE7 p3', 1, 0, 'KE7,VE0,VE1']);
for (let n = 0; n < 1024; n++) into.tables.set('KT' + n, { ...ve('?KT0={0,0,0,0,0,0,0,0,0,0,0,0}'), n });
assert.equal(freeTable(into, 'KT'), -1);
// (a song without a package has fewer numbers: a table whose number is over them gets another)
{
  const far = newPack('far'), song = newPack(), top = (k) => (k === 'KT' ? 15 : 255); far.tables.set('VE300', { ...ve('?VE1={ 7%7 }'), n: 300 });
  assert.equal(carryTables(song, (k, n) => far.tables.get(k + n), { ...wave, commands: '?VE300' }, top).inst.commands, '?VE0');
  assert.equal(carryTables(newPack(), (k, n) => far.tables.get(k + n), { ...wave, commands: '?VE300' }).inst.commands, '?VE300');
}
// A number changed: the commands follow; the one that had it gets the old one.
const two = newPack('two'); two.instruments.set(1, inst); two.tables.set('VE1', from.tables.get('VE1')); two.tables.set('VE3', { ...into.tables.get('VE1'), n: 3 });
const swapped = renumberTable(copyPack(two), 'VE', 1, 3);
assert.deepEqual([swapped.instruments.get(1).commands, tableKey(swapped.tables.get('VE3')) === tableKey(two.tables.get('VE1')), swapped.tables.get('VE1').n], ['?VE3 ?KE2 p3', true, 1]);
assert.equal(two.instruments.get(1).commands, inst.commands);
assert.equal(tableUsers(two, 'VE', 1).length, 1);
const opl = newVoice(4); assert.equal(voiceDef(voiceItem(9, opl, 'n')).ops, 4);
assert.match(listenSong({ voice: opl, notes: [{ midi: 60, clocks: 48 }] }).text, /^#opl4wavs .+\nOP3A t\d+ @1 v15 o4 ?c%48 r%\d+\n$/);
// Into a package: a number it has for something else becomes a free one, there and wherever the song takes it; the same
// table joins the one that is there; a number a macro makes, or a macro of two kinds of row, keeps it in the song.
const there = newPack('there'); there.tables.set('VE1', ve('?VE1={ 1%1 }')); there.tables.set('KE9', ve('?KE9={0%3,5%3}')); there.voices.set(3, voiceItem(3, { ...opl, fb: 7 }));
const own3 = formatVoice(3, newVoice(2)).join('\n');
const song = ['#title ?VE1', '#opl4wavs there.o4w', '?VE1={ 255%4, 9%4 } ; strong', '?KE2={ 0%3, 5%3 }', own3, "#*1{ ?VE1 c 'a ; {memo} ?VE1' }", '#*2{ @3 d }', '#opl4wav 4, x, @9, 90 {?VE1 ?KE2,120}', 'OP3A @3 ?VE1 c @3,7 *1 *2 r @"x3"', 'WAVA @3 ?KE2 c *1'].join('\r\n');
const gone = moveToPack(song, there, { tables: 'all', voices: 'all' });
assert.deepEqual([gone.tables.map((x) => `${x.key}>${x.to}`), gone.voices.map((x) => `${x.n}>${x.to}`), gone.left, gone.tagged], [['VE1>VE0', 'KE2>KE9'], ['3>1'], [], false]);
assert.equal(gone.text, ['#title ?VE1', '#opl4wavs there.o4w', "#*1{ ?VE0 c 'a ; {memo} ?VE1' }", '#*2{ @1 d }', '#opl4wav 4, x, @9, 90 {?VE0 ?KE9,120}', 'OP3A @1 ?VE0 c @1,7 *1 *2 r @"x3"', 'WAVA @3 ?KE9 c *1'].join('\r\n'));
assert.deepEqual([gone.pack.tables.get('VE0').name, there.tables.size, gone.pack.tables.size, gone.pack.voices.size], ['strong', 2, 3, 2]);
assert.deepEqual(moveToPack(song.replace('?VE1 c @3,7', '?VE*5 c @3,7').replace('WAVA @3', 'WAVA *2 @3'), there, { tables: 'all', voices: 'all' }).left, [{ what: '?VE1', why: 'pick' }, { what: '@3', why: 'macro' }]);
const fills = copyPack(there); for (let n = 0; n < 1024; n++) fills.tables.set('KT' + n, { ...ve(`?KT0={${n < 16 ? Array(12).fill(n + 1) : [n % 100, ...Array(11).fill(50 + Math.floor(n / 100))]}}`), n });
assert.deepEqual(moveToPack('#opl4wavs a\n?KT1={9,8,7,6,5,4,3,2,1,0,1,2}\n?KT2={5,5,5,5,5,5,5,5,5,5,5,5}\nWAVA ?KT1 c ?KT2', fills, { tables: 'all' }).left, [{ what: '?KT1', why: 'full' }]);
// (a ?KT of the MSX's rows is not one of these, and its number is not given to another)
const msx = moveToPack('#opl4wavs a\n?KT2={1,2,3,4,5,6,7,8,9,10,11,12}\n?KT1={9,8,7,6,5,4,3,2,1,0,1,2}\nD ?KT2 c\nWAVA ?KT1 c', (() => { const p = newPack('p'); for (const n of [0, 1]) p.tables.set('KT' + n, { ...ve(`?KT${n}={${Array(12).fill(n + 1)}}`), n }); return p; })(), { tables: 'all' });
assert.deepEqual([msx.tables[0].to, msx.left.length, /^\?KT2=/m.test(msx.text)], ['KT3', 0, true]);
// The first package takes the voices of #opl3voice's files along; a number that YM2608 voices are taken by is not used.
const voiceFile = new TextEncoder().encode(formatVoice(3, opl).join('\n') + '\n' + formatVoice(4, newVoice(2)).join('\n'));
const first = moveToPack('#title a\n#opl3voice f.txt\n?VE1={ 5%5 }\nOP3A @3 ?VE1 c\nOP3B @1 c', newPack('n'), { tables: 'all', file: 'n.o4w', getFile: () => voiceFile });
assert.deepEqual([first.text, [...first.pack.voices.keys()]], ['#title a\n#opl4wavs n.o4w\nOP3A @3 ?VE1 c\nOP3B @1 c', [3, 4]]);
const taken = newPack('n'); taken.voices.set(3, voiceItem(3, { ...opl, fb: 7 }));
assert.deepEqual(moveToPack('#opl3voice f.txt\nOP3A @3 c\nOP3B @1 c', taken, { file: 'n.o4w', getFile: () => voiceFile }).text.split('\n').slice(1), ['OP3A @2 c', 'OP3B @1 c']);
// And out again: the definitions as they are in it, #opl4wavs gone.
const out = moveFromPack(gone.text.replace(/.*#opl4wav 4.*\r\n/, ''), gone.pack, () => 'x.wav').text;
assert.ok(/^\?VE0=\{ 255%4, 9%4 \} ; strong\r$/m.test(out) && /^\?VE1=/m.test(out) && /^@3:\{/m.test(out) && !/opl4wavs/.test(out), out);
// Two MUBs with other passes of their own do not play the same (docs/OPL4_STREAM_MUB.TXT 2.1); other tags are only tags.
{
  const mub = (first, each, tags = 'a', flag = 1) => { const b = new Uint8Array(0x48 + 4 + tags.length), v = new DataView(b.buffer); b.set(new TextEncoder().encode('msPs0101')); b[8] = 1; b[0x37] = flag; v.setUint32(0x0c, 128, true); v.setUint32(0x18, 0x48 + tags.length, true); v.setUint32(0x1c, 4, true); v.setUint32(0x40, first, true); v.setUint32(0x44, each, true);
    v.setUint32(0x28, 0x48, true); v.setUint32(0x2c, tags.length, true); b.set(new TextEncoder().encode(tags), 0x48); b.set([0xe0, 0xe0, 0xf2, 0], 0x48 + tags.length); return b; };
  assert.deepEqual([sameMub(mub(128, 128), mub(128, 128)), sameMub(mub(128, 128), mub(128, 128, 'bcd')), sameMub(mub(128, 128), mub(192, 128)), sameMub(mub(128, 128), mub(128, 192)), sameMub(mub(128, 128), mub(192, 128, 'bcd')), sameMub(mub(128, 128), mub(128, 128, 'a', 0))], ['bytes', 'tags', '', '', '', '']);
}
// A name is what the file gives back: 32 bytes of UTF-8, no character cut in two.
assert.deepEqual([fitName('박'.repeat(14)), fitName('a'.repeat(32)), fitName('a'.repeat(33)).length, fitName('ab ' + '음'.repeat(9)), fitName('a'.repeat(31) + ' b')], ['박'.repeat(10), 'a'.repeat(32), 32, 'ab ' + '음'.repeat(9), 'a'.repeat(31)]);
{
  const p = newPack('긴'.repeat(12)), long = '박'.repeat(14); p.instruments.set(1, { ...wave, name: long }); p.voices.set(1, { n: 1, name: long, text: '1' }); p.tables.set('VE1', { kind: 'VE', n: 1, name: long, text: '1', speed: 100, depth: 100 });
  const back = readPack(writePack(fitNames(p)));
  assert.deepEqual([p.name, p.instruments.get(1).name, p.voices.get(1).name, p.tables.get('VE1').name], [back.name, back.instruments.get(1).name, back.voices.get(1).name, back.tables.get('VE1').name]);
}
// The bank's Undo: 100 steps; those that share their samples hold them once, and those with others of their own go
// at 64 MB. The song's text goes back with the file where a step changed both.
{
  const view = (texts = { now: 'a' }) => {
    const v = Object.create(BankView.prototype), f = { name: 'x.o4w', bytes: {}, history: [], undone: [], place: 'p' };
    let file = newPack('x');
    Object.assign(v, { root: { hidden: true }, kind: 'wav', files: { wav: f }, lastStep: null, o: { t: (k) => k, text: () => texts.now, setText: (s) => { texts.now = s; }, kinds: { wav: { id: 'wav', keep: (b) => b.pack || file, back: (p) => ({ pack: p }), held: (p) => [...p.instruments.values()].flatMap((i) => i.samples.map((s) => s.data.buffer)),
      setFile: (b) => { file = b.pack; }, dropFile: () => { file = null; } } } } });
    v.sync = () => { f.bytes = file && { pack: file }; f.name = file ? 'x.o4w' : ''; }; v.refresh = () => {}; v.info = (m) => { v.said = m; };
    return { v, f, file: () => file, write: (p) => v.writeFile({ pack: p }), sync: v.sync };
  };
  const big = (n) => { const p = newPack('b'); p.instruments.set(1, { ...wave, samples: [{ ...wave.samples[0], data: new Int16Array(n) }] }); return p; }, MB = 1 << 20;
  let x = view(); x.sync(); const shared = big(4 * MB);
  x.write(shared); for (let i = 0; i < 130; i++) x.write({ ...copyPack(shared), name: `n${i}` });
  assert.deepEqual([x.f.history.length, x.v.trim()], [100, 0]);
  x = view(); x.sync(); for (let i = 0; i < 12; i++) x.write(big(4 * MB));
  assert.deepEqual([x.f.history.length, x.v.trim()], [8, 64 * MB]);
  const texts = { now: '@1' }; x = view(texts); x.sync(); const one = newPack('1'), five = newPack('5'); x.write(one);
  x.v.together(() => { texts.now = '@5'; x.write(five); });
  x.v.step(true); assert.deepEqual([texts.now, x.file().name], ['@1', '1']);
  x.v.step(false); assert.deepEqual([texts.now, x.file().name], ['@5', '5']);
  texts.now = '@1'; assert.ok(x.v.followText(true)); assert.equal(x.file().name, '1');
  texts.now = '@5'; assert.ok(x.v.followText(false)); assert.equal(x.file().name, '5');
  texts.now = 'z'; assert.ok(!x.v.followText(true));
  // (its making, too)
  const y = view(texts); y.f.bytes = null; y.f.name = ''; y.v.o.kinds.wav.keep = (b) => b?.pack ?? null;
  y.v.together(() => { texts.now = 'tag'; y.write(one); }); y.v.step(true);
  assert.deepEqual([texts.now, y.file()], ['z', null]); y.v.step(false); assert.deepEqual([texts.now, y.file()], ['tag', one]);
}
// The page's modules have the versions that index.html gives them.
assert.deepEqual(importMap(true).wrong, [], 'run node src/import-map.mjs');
// A note no range holds plays the nearest range, the lower of two as near (Opl4Mml.cs ZoneFor), its shift and volume with it.
{
  const smp = (name, k) => ({ name, bits: 16, rate: 22000, fileRate: 22000, loopStart: -1, loopEnd: -1, data: Int16Array.from({ length: 64 }, (_, i) => ((i * k) % 64) * 256) });
  const x = { ...newInstrument('m'), samples: [smp('a', 1), smp('b', 3), smp('c', 5)], init: 0, map: [{ lo: 72, hi: 83, sample: 2, shift: 12, volume: 50 }, { lo: 60, hi: 63, sample: 1, shift: 0 }] };
  assert.deepEqual([0, 59, 60, 67, 68, 72, 127].map((n) => noteSample(x, n).index), [1, 1, 1, 1, 2, 2, 2]);
  assert.equal(noteSample(x, 90).volume, 50); assert.equal(noteSample(x, 90).rate, 22000 * 2 ** (42 / 12));
  assert.deepEqual(mapGaps(x), [{ lo: 0, hi: 59 }, { lo: 64, hi: 71 }, { lo: 84, hi: 127 }]);
  assert.equal(noteSample({ ...x, map: null }, 5).index, 0); assert.deepEqual(mapGaps({ ...x, map: null }), []);
  const p = newPack('p'), back = () => readPack(writePack(p)).instruments.get(1); p.instruments.set(1, x);
  for (let n = 0; n < 128; n++) { const a = noteSample(x, n), b = noteSample(back(), n); assert.ok(a.sample.name === b.sample.name && Math.abs(a.rate - b.rate) < 1e-9 && a.volume === b.volume, `note ${n}`); }
  // What no note plays is kept, and is a change: a sample added, the one for the other notes, a name.
  const plain = { ...newInstrument('m'), samples: [smp('a', 1)] }, more = { ...plain, samples: [...plain.samples, smp('b', 3)] };
  assert.notEqual(instrumentState(plain), instrumentState(more)); assert.notEqual(instrumentWhole(plain), instrumentWhole(more));
  assert.notEqual(instrumentState(x), instrumentState({ ...x, init: 2 })); assert.equal(instrumentState(x), instrumentState({ ...x, samples: x.samples.map((s) => ({ ...s, data: s.data.slice() })) }));
  p.instruments.set(1, more); assert.deepEqual(back().samples.map((s) => s.name), ['a', 'b']);
  p.instruments.set(1, { ...x, init: 2 }); assert.equal(back().samples[back().init].name, 'c');
  // A long sample: its length kept at a lower rate, its loop too, or cut.
  const long = { ...smp('l', 7), data: new Int16Array(88000).fill(900), loopStart: 66000, loopEnd: 88000 }, fit = fitSample(long), cut = fitSample(long, true);
  assert.ok(fit.slower && Math.abs(fit.sample.data.length / fit.sample.fileRate - 4) < 0.001 && fit.sample.loopEnd === fit.sample.data.length && Math.abs(fit.sample.loopStart / fit.sample.fileRate - 3) < 0.001);
  assert.ok(cut.cut && cut.sample.data.length === 65534 && cut.sample.loopStart === -1 && cut.sample.fileRate === 22000);
  assert.equal(leftOut(plain), null); assert.equal(leftOut({ ...plain, volume: 80 }).volume, 80); assert.equal(leftOut(x).ranges, true); assert.equal(leftOut({ ...plain, commands: ' ?VE1 ' }).commands, '?VE1');
}
// The same sound with another base note: one sample of the file where notes play it (the range's shift says it), and one of
// its own where only the sample can say it: unplayed, or for the notes in no range. Filling those sounds the same after a save.
{
  const smp = (name, base, k = 1) => ({ name, bits: 16, fileRate: 22000, rate: 22000 * 2 ** ((60 - base) / 12), loopStart: -1, loopEnd: -1, data: Int16Array.from({ length: 64 }, (_, i) => ((i * k) % 64) * 256) });
  const save = (...list) => { const p = newPack('p'); list.forEach((x, i) => p.instruments.set(i + 1, x)); const b = writePack(p), q = readPack(b); assert.deepEqual(writePack(q), b, 'written again: the same'); return { b, q, get: (n) => q.instruments.get(n) }; };
  const fill = (x) => ({ ...x, map: [...x.map, ...mapGaps(x).map((g) => ({ ...g, sample: x.init, shift: 0 }))] }), hear = (x) => Array.from({ length: 128 }, (_, n) => { const h = noteSample(x, n); return `${h.sample.data[1]} ${h.rate.toFixed(4)}`; });
  const two = { ...newInstrument('m'), samples: [smp('a', 60), smp('b', 60, 3), smp('c', 69)], init: 2, map: [{ lo: 60, hi: 71, sample: 0, shift: 0 }] };
  let r = save(two); assert.deepEqual([packSamples(r.b), r.get(1).samples.map((s) => s.unity)], [3, [60, 60, 69]]); assert.deepEqual(hear(fill(r.get(1))), hear(fill(two)));
  const both = { ...two, map: [...two.map, { lo: 48, hi: 59, sample: 2, shift: 0 }] };      // (played as well)
  r = save(both); assert.deepEqual(hear(r.get(1)), hear(both)); assert.deepEqual(hear(fill(r.get(1))), hear(fill(both))); assert.equal(r.get(1).samples[r.get(1).init].unity, 69);
  const other = { ...two, samples: [smp('a', 69)], init: 0 };                                  // (another instrument has it first)
  r = save(two, other); assert.deepEqual(hear(fill(r.get(2))), hear(fill(other)));
  const all = { ...newInstrument('m'), samples: [smp('a', 60)] }; r = save(all, { ...all, samples: [smp('a', 69)] });
  assert.deepEqual([packSamples(r.b), r.get(2).samples.length], [1, 1]);                         // (every note in a range: one sample)
  let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 65521 % n;
  for (let k = 0; k < 300; k++) {
    const one = () => { const samples = Array.from({ length: 1 + rnd(4) }, (_, i) => smp(`s${i}`, 48 + rnd(3) * 12, 1 + 2 * rnd(2))), map = Array.from({ length: rnd(4) }, () => { const lo = rnd(110); return { lo, hi: lo + rnd(18), sample: rnd(samples.length), shift: rnd(25) - 12 }; });
      return { ...newInstrument('r'), samples, init: rnd(samples.length), map: map.length ? map : null }; };
    const list = [one(), one(), one()], got = save(...list);
    list.forEach((x, i) => { const y = got.get(i + 1); assert.deepEqual(hear(y), hear(x)); if (x.map) assert.deepEqual(hear(fill(y)), hear(fill(x))); });
  }
}
// The notes a field takes (a #opl4wav line keeps to o4a).
assert.deepEqual(['o4a', 'A4', 'a4', 'C-4', 'c#4', 'Bb3', 'o4b-', 'C4'].map(typedNote), [69, 69, 69, 60, 61, 58, 70, 60]);
assert.deepEqual(['440', '69', '', 'H4', 'A44', 'o9b'].map(typedNote), [null, null, null, null, null, null]);
// A macro at the caret: which one, where it is called, and the song made to hear it there.
{
  const song = ['#opl4wavs a.o4w', '#*38{D0 o4 aag', ' g8 ; tail', '}', '#*5{g4}', '#*3{c8 *5}', '#*7{v9 p1}', '#*105{e4}', 'WAVA @1 v12 l8 o5 c *38 >c+4 *3 *95 ; *5', 'WAVB @1 v11 *7 e **100 *5'];
  const map = new MacroMap(song), row = (r) => song[r - 1], at = (r, text, add = 1) => map.at(r, row(r).indexOf(text) + add);
  assert.equal(map.own, true); assert.equal(map.def(38).body, 'D0 o4 aag\n g8 ; tail\n');
  assert.deepEqual([at(9, '*38').id, at(9, '*95').id, at(9, '*95').def, at(9, '>c+'), at(9, '; *5', 3)], [38, 95, null, null, null]);
  assert.deepEqual([at(10, '*5').id, at(6, '*5').id, at(3, 'g8').id, at(3, 'g8').call], [105, 5, 38, null]);        // (**100 adds to it; in a definition)
  assert.deepEqual(map.places(5).map((p) => [p.row, p.part, p.via]), [[9, 'WAVA', 3]]);
  assert.deepEqual([macroKind(map, 'c', map.places(5)[0]).sounds, macroKind(map, 'v9 p1', map.places(7)[0]).sounds], [true, false]);
  const heard = (id, mode, body = null) => { const s = macroSong(map, id, map.places(id)[0], mode, body); return { ...s, notes: timeline(s.text).flatMap((x) => x.events.filter((e) => e.kind === 'note').map((e) => [e.midi, e.len])) }; };
  const whole = heard(38, 'macro'), edited = heard(38, 'macro', 'o3 b2');
  assert.equal(whole.notes.length, 4); assert.deepEqual(edited.notes.map((e) => e[1]), [64]);
  assert.equal(edited.text.split('\n')[edited.at - 1], '#*38{o3 b2}');                                          // (its rows are those the compiler names)
  assert.equal(edited.text.split('\n').length, song.length + 1); assert.equal(heard(7, 'macro').notes.length, 1);          // (a c after what has no note)
  assert.ok(/v12/.test(whole.text.split('\n')[8]) && /@1/.test(whole.text.split('\n')[8]) && !/c\+4/.test(whole.text.split('\n')[8]));
  assert.deepEqual([macroFault('c { d', true), macroFault('c } d', true), macroFault('c ; {', true), macroFault('c\nd', false), macroFault('c ; d', false), macroFault('', true)], ['open', 'close', '', '', 'comment', '']);
  // The sheet: by number, the ones a later line stands for and the ones only called among them.
  const sheet = sheetRows(new MacroMap(['#*9{c}', '#*2{*9} ; two', '#*2{*9 *4}', 'WAVA *2 *2 **7 *2']));
  assert.deepEqual(sheet.map((r) => [r.key, r.body, r.note, r.uses, !!r.over, !!r.missing]), [['2 0', '*9', 'two', 0, true, false], ['2', '*9 *4', '', 2, false, false], ['4', '', '', 2, false, true], ['9', 'c', '', 3, false, false]]);
  for (const id of [38, 5, 3, 7, 105, 95]) assert.equal(map.uses().get(id) || 0, map.places(id).length);
  // Numbers moved by **n: what a call in a macro calls there, what is heard, and the sheet's search.
  {
    const song = ['#*2{*3}', '#*3{o3c}', '#*4{o4d}', '#*5{^4}', '#*6{o5e}'], play = (row, id) => { const m = new MacroMap([...song, row]); return timeline(macroTrial(m, id, m.places(id)[0] || m.trials(id)[0]).text).flatMap((x) => x.events.filter((e) => e.kind === 'note').map((e) => [e.midi, e.len])); };
    const at = (row) => { const m = new MacroMap([...song, row]), x = m.at(1, 5); return [x.id, x.also, m.inside('*3', m.places(2)[0]?.own, m.places(2)[0]?.shift)]; };
    assert.deepEqual([at('D @0 l8 **1*1'), at('D @0 l8 *2'), at('D @0 l8 *2 **1*1'), at('D @0 l8 c')], [[4, [], [4]], [3, [], [3]], [3, [4], [3]], [3, [], [3]]]);
    for (const row of ['D C96 @0 l8 **1*1', 'WAVA C96 ?GM0 l8 **1*1', 'MSXD C96 @0 l8 **1*1']) assert.deepEqual(play(row, 2), [[62, 12]]);
    for (const row of ['D C96 @0 l8 **1 c', 'D C96 @0 l8 **1*1 c', 'WAVA C96 ?GM0 l8 **1 c']) assert.deepEqual(play(row, 6), [[76, 12]]);      // (nothing calls it)
    assert.deepEqual([play('D C96 @0 l8 o4 c**1*4', 5), play('D C96 @0 l8 *$4*5', 5), play('D C96 @0 l8 * 4*5', 5)], [60, 62, 62].map((n) => [[n, 36], [60, 48]]));      // (goes on from the note before it; a c after it)
    // (that note in the macros the call comes through, in one before it, or on a row above: heard as in the song)
    const song5 = ['#*5{^4}', '#*2{d*4}', '#*7{o4 l16 c d}', '#*8{r8 *5}'], goes = (...rows) => { const m = new MacroMap([...song5, ...rows]); return timeline(macroTrial(m, 5, m.places(5)[0]).text)[0].events.filter((e) => e.kind === 'note').map((e) => [e.midi, e.len]); };
    for (const head of ['D @0', 'MSXD @0', 'WAVA ?GM0']) {
      const part = head.split(' ')[0];
      for (const rows of [['o4 l8 **1*1'], ['o4 l8 c d', '**1*4'], ['o4 l8 c d', ' ; -', '**1*4'], ['o4 l8 **1*1 c'], ['o4 l8 [c d]2 **1*4']]) assert.deepEqual(goes(`${part} C96`, `${head} ${rows[0]}`, ...rows.slice(1).map((r) => `${part} ${r}`))[0], [62, 36], `${part} ${rows}`);
      assert.deepEqual(goes(`${head} C96 *7*5`)[0], [62, 30]); assert.deepEqual(goes(`${head} C96 *7`, `${part} *5`)[0], [62, 30]);
      assert.deepEqual(goes(`${head} C96 o4 c*8 e4`)[0], [64, 24]);                    // (it makes the rest longer)
    }
    const round = (...rows) => new MacroMap(rows).circle();
    assert.deepEqual([round('#*1{c*2}', '#*2{*1}', 'WAVA *1'), round('#*1{c*1}', 'D c'), round('#*2{c*1}', 'D **1*1'), round('#*1{c}', '#*2{*1*1}', 'D *2')], [[1, 2, 1], null, [2, 2], null]);
  }
  assert.deepEqual(trialError([{ row: 12, col: 3, text: 'x' }], 11, 38, 'c4\nd e'), { row: 2, col: 3, text: 'x', inside: true, caret: 5 });
  assert.deepEqual([macroText('c ; d', true), macroText('c\n d', false)], ['c ; d\n', 'c d']);
}
console.log('page rules OK');
