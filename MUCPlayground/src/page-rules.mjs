// node page-rules.mjs : rules of the page's modules that need neither the engine nor a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyLines } from '../editor-assist.js';
import { timeline } from '../mml-timeline.js';
import { lineSnippet } from '../line-play.js';
import { silentParts } from '../silence-check.js';
import { newPack, writePack, readPack, packSamples } from '../opl4-pack.js';
import { carryTables, commandMoves, copyPack, freeTable, listenSong, oneLine, pickedWith, renumberLines, renumberTable, songPicks, songTables,
  tableItem, tableKey, tableUsers, voiceDef, voiceItem, voicePicks, withPick, withRest } from '../opl4-pack-edit.js';
import { newVoice } from '../opl-voice.js';
import { newInstrument } from '../opl4-wave.js';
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
  for (const x of [{ kind: 'KT', n: 16, text: '0' }, { kind: 'VE', n: 256, text: '0' }, { kind: 'VE', n: 1, text: '' }, { kind: 'VE', n: 1, text: '1'.repeat(65536) }, { kind: 'KE', n: 1, text: '0', speed: 0 }, { kind: 'XX', n: 1, text: '0' }]) {
    const bad = newPack('b'); bad.tables.set('x', x);
    assert.throws(() => writePack(bad), (e) => e.code === 'table', JSON.stringify(x).slice(0, 60));
  }
  const bad = newPack('b'); bad.voices.set(256, { n: 256, text: '0' });
  assert.throws(() => writePack(bad), (e) => e.code === 'table' && e.table === '@256');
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
assert.deepEqual(voicePicks(mml).map((p) => `${p.row}@${p.n}`), ['4@7', '4@8', '4@7']);
assert.equal(renumberLines(mml, songPicks(mml).filter((p) => p.kind === 'VE' && p.n === 1), () => 12)[2], 'WAVA @5 ?VE12 c ?KE2,150,,3 d ?VE- ?PE 3 ?KT4,24 ; ?VE1');
assert.equal(renumberLines(mml, voicePicks(mml).filter((p) => p.n === 7), () => 100)[3], 'OP3A @100 c ?VE1 d @8,100,6');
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
for (let n = 0; n < 16; n++) into.tables.set('KT' + n, { ...ve('?KT0={0,0,0,0,0,0,0,0,0,0,0,0}'), n });
assert.equal(freeTable(into, 'KT'), -1);
// A number changed: the commands follow; the one that had it gets the old one.
const two = newPack('two'); two.instruments.set(1, inst); two.tables.set('VE1', from.tables.get('VE1')); two.tables.set('VE3', { ...into.tables.get('VE1'), n: 3 });
const swapped = renumberTable(copyPack(two), 'VE', 1, 3);
assert.deepEqual([swapped.instruments.get(1).commands, tableKey(swapped.tables.get('VE3')) === tableKey(two.tables.get('VE1')), swapped.tables.get('VE1').n], ['?VE3 ?KE2 p3', true, 1]);
assert.equal(two.instruments.get(1).commands, inst.commands);
assert.equal(tableUsers(two, 'VE', 1).length, 1);
const opl = newVoice(4); assert.equal(voiceDef(voiceItem(9, opl, 'n')).ops, 4);
assert.match(listenSong({ voice: opl, notes: [{ midi: 60, clocks: 48 }] }).text, /^#opl4wavs .+\nOP3A t\d+ @1 v15 o4 ?c%48 r%\d+\n$/);
console.log('page rules OK');
