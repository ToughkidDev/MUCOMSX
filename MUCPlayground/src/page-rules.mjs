// node page-rules.mjs : rules of the page's modules that need neither the engine nor a browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyLines } from '../editor-assist.js';
import { timeline } from '../mml-timeline.js';
import { lineSnippet } from '../line-play.js';
import { silentParts } from '../silence-check.js';
import { newPack, writePack, readPack } from '../opl4-pack.js';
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
console.log('page rules OK');
