// node mkfui.mjs <folder>: the Furnace instrument files the songs here use, written by the
// page's own writers (opl4-wave.js, opl-voice.js: what its editors save), from formulas.
import { readFileSync, writeFileSync } from 'node:fs';
import { writeFui as writeWave, newInstrument, noiseWav, wavTags, instrumentFromTags, forChip, sampleFromWav } from '../../opl4-wave.js';
import { writeFui as writeVoice, newVoice } from '../../opl-voice.js';
import { newPack, writePack, plainInstrument } from '../../opl4-pack.js';
const out = process.argv[2];
const tone = (n, period, bits) => Int16Array.from({ length: n }, (_, i) => Math.round(12000 * Math.sin(2 * Math.PI * i / period)) & (bits === 8 ? ~255 : bits === 12 ? ~15 : ~0));
const fall = (n, period) => Int16Array.from({ length: n }, (_, i) => Math.round(14000 * Math.exp(-4 * i / n) * Math.sin(2 * Math.PI * i / period)) & ~255);

// A MultiPCM instrument as the wave editor saves it: three samples (16 bits looping, 12 bits
// looping, 8 bits once), a map of three ranges (the top one played a fifth down), an envelope,
// the LFO, pseudo reverb and damp.
const lead = newInstrument('Lead');
lead.samples = [
  { name: 'low', rate: 16744, bits: 16, data: tone(512, 64, 16), loopStart: 448, loopEnd: 512 },     // 261.6 Hz at its rate: o4c
  { name: 'high', rate: 33488, bits: 12, data: tone(480, 32, 12), loopStart: 448, loopEnd: 480 },    // 1046.5 Hz: o6c
  { name: 'once', rate: 11025, bits: 8, data: fall(900, 25), loopStart: -1, loopEnd: -1 },
];
lead.map = [{ lo: 24, hi: 71, sample: 0, shift: 0 }, { lo: 72, hi: 95, sample: 1, shift: -24 }, { lo: 96, hi: 119, sample: 2, shift: -7 }];
lead.env = { AR: 12, D1R: 4, DL: 3, D2R: 2, RR: 9, RC: 6 };
lead.lfo = { LFO: 5, VIB: 3, AM: 2 };
lead.reverb = true; lead.damp = true; lead.levelDirect = false;
writeFileSync(out + '/lead.fui', writeWave(lead));

// One without a map: its one sample for every note, Furnace's defaults (level changes at once).
const bell = newInstrument('Bell');
bell.samples = [{ name: 'bell', rate: 22050, bits: 8, data: fall(1200, 21), loopStart: -1, loopEnd: -1 }];
writeFileSync(out + '/bell.fui', writeWave(bell));

// The LFO held off (Furnace's "LFO Reset").
const still = newInstrument('Still');
still.samples = [lead.samples[0]]; still.lfo = { LFO: 6, VIB: 4, AM: 0 }; still.lfoReset = true;
writeFileSync(out + '/still.fui', writeWave(still));

// What the compiler refuses: a loop played backwards, an instrument without its samples.
const back = newInstrument('Back');
back.samples = [lead.samples[0]];
const b = writeWave(back);
b[b.length - 512 * 2 - 16 - 8 - 3] = 1;       // the SMP2 block's loop direction (the byte after the depth)
writeFileSync(out + '/back.fui', b);
const none = newInstrument('None');
writeFileSync(out + '/none.fui', writeWave(none));

// OPL instruments as the voice editor saves them: 2 operators, and 4 (Furnace keeps those as 1, 3, 2, 4).
const op = (a) => Object.fromEntries(['AR', 'DR', 'RR', 'SL', 'TL', 'KSL', 'ML', 'AM', 'VIB', 'EGT', 'KSR', 'WS'].map((f, i) => [f, a[i]]));
const bass = newVoice(2); bass.name = 'Bass'; bass.fb = 5; bass.alg = 0;
bass.op = [op([15, 4, 6, 3, 30, 0, 1, 0, 0, 1, 0, 0]), op([15, 2, 6, 2, 0, 0, 1, 0, 0, 1, 0, 0])];
writeFileSync(out + '/bass.fui', writeVoice(bass));
const pad = newVoice(4); pad.name = 'Pad'; pad.fb = 3; pad.alg = 2;
pad.op = [op([10, 3, 5, 2, 24, 1, 2, 0, 1, 1, 0, 1]), op([11, 2, 6, 3, 4, 0, 1, 1, 0, 1, 1, 0]), op([12, 4, 7, 4, 28, 2, 3, 0, 0, 0, 0, 2]), op([13, 5, 8, 5, 2, 0, 1, 0, 1, 1, 0, 3])];
writeFileSync(out + '/pad.fui', writeVoice(pad));

// Data the compiler does not use (a macro), Furnace's old format, and a 12-bit sample alone
// (the pitch song's: 32 samples a cycle at 33,488 Hz, o6c, played two octaves down on o4c to o5b).
const b2 = writeWave(bell), en = b2.findIndex((x, i) => x === 69 && b2[i + 1] === 78 && b2[i - 1] === 0 && i > 20 && b2[i + 2] === 83);
const extra = new Uint8Array(b2.length + 6);
extra.set(b2.subarray(0, en)); extra.set([77, 65, 2, 0, 0, 255], en); extra.set(b2.subarray(en), en + 6);
// (the LS feature's pointers are counted from the file's start: the sample block moved by 6)
const ls = extra.findIndex((x, i) => x === 76 && extra[i + 1] === 83 && extra[i + 2] === 8);
extra[ls + 8] += 6;
writeFileSync(out + '/macro.fui', extra);
writeFileSync(out + '/old.fui', new TextEncoder().encode('-Furnace instr.-\0\0\0\0\0\0\0\0'));
const high = newInstrument('High');
high.samples = [lead.samples[1]];
high.map = [{ lo: 0, hi: 71, sample: 0, shift: -24 }, { lo: 72, hi: 127, sample: 0, shift: -31 }];
writeFileSync(out + '/high.fui', writeWave(high));

// The page's noise as a wav file, and a "*noise" instrument as its Save .fui writes it.
writeFileSync(out + '/pnoise.wav', noiseWav());
writeFileSync(out + '/n2.fui', writeWave(forChip((await instrumentFromTags(wavTags('#opl4wav 2, N2, *noise, 60\n'), 2, async () => null)).inst)));

// Packages of waves (.o4w) for #opl4wavs, by the page's own writer (opl4-pack.js).
const wavOf = (name) => sampleFromWav(new Uint8Array(readFileSync(out + '/' + name)), name.replace(/\.wav$/, ''));
const test = newPack('Test');
const put = (n, inst, volume = 100) => test.instruments.set(n, { ...inst, volume });
put(1, plainInstrument(wavOf('pluck8.wav'), 'Pluck'));
put(2, lead, 70);
put(3, plainInstrument(wavOf('tone16.wav'), 'Tone'), 50);
put(7, bell);
const two = plainInstrument(wavOf('tone16.wav'), 'Two');          // two samples, the upper one quieter; @3's sample again
two.samples.push(wavOf('tone16hi.wav'));
two.map = [{ lo: 0, hi: 65, sample: 0, shift: 0 }, { lo: 66, hi: 127, sample: 1, shift: 0, volume: 60 }];
put(128, two);
writeFileSync(out + '/test.o4w', writePack(test));
// 128 instruments of a sample each: 32 samples a cycle, each a little louder than the one before.
const many = newPack('Many');
for (let n = 1; n <= 128; n++) many.instruments.set(n, plainInstrument({ name: `t${n}`, bits: 8, rate: 16744, fileRate: 16744, loopStart: 0, loopEnd: 32, data: Int16Array.from({ length: 32 }, (_, i) => Math.round((n / 2 + 60) * Math.sin(2 * Math.PI * i / 32)) * 256) }));
writeFileSync(out + '/many.o4w', writePack(many));
// More than format 1.00 holds: 1024 instruments of a sample each (2.00), 20 of them of two, the upper one the
// next instrument's, so that a sample past 256 is in a range and as the one outside them.
const thousand = newPack('Thousand'), small = (n) => ({ name: `s${n}`, bits: 8, rate: 16744, fileRate: 16744, loopStart: 0, loopEnd: 32,
  data: Int16Array.from({ length: 32 }, (_, i) => (Math.round((40 + n % 80) * Math.sin(2 * Math.PI * i / 32)) + (i === 0 ? n % 13 : i === 1 ? n >> 7 : 0)) * 256) });
for (let n = 1; n <= 1024; n++) {
  const x = plainInstrument(small(n), `Inst${n}`);
  if (n > 1000 && n <= 1020) { x.samples.push(small(n + 1)); x.map = [{ lo: 0, hi: 71, sample: 0, shift: 0 }, { lo: 72, hi: 127, sample: 1, shift: -12, volume: 50 }]; x.init = 1; }
  thousand.instruments.set(n, x);
}
writeFileSync(out + '/thousand.o4w', writePack(thousand));
// The instruments of a song that plays some of them (thousand.muc), under low numbers in a package of 1.00.
const few = newPack('Few');
[1, 128, 129, 256, 257, 1000, 1001, 1020, 1024].forEach((n, i) => few.instruments.set(i + 1, thousand.instruments.get(n)));
writeFileSync(out + '/few.o4w', writePack(few));
// Damaged ones: cut short, a sample that is not there, a format of the future, an instrument without samples.
const whole = writePack(test), hurt = (name, fn) => { const x = whole.slice(); writeFileSync(out + '/' + name, fn(x) || x); };
hurt('cut.o4w', (x) => x.subarray(0, x.length - 100));
hurt('head.o4w', (x) => x.subarray(0, 40));
hurt('lost.o4w', (x) => { x[64 + 128 * 64 + 2] = 99; });
hurt('later.o4w', (x) => { x[5] = 5; });
const wide = writePack(thousand);
wide[64 + 1024 * 64 + 5] = 7; writeFileSync(out + '/lost2.o4w', wide);
const places = writePack(thousand); places[0x0b] = 5; writeFileSync(out + '/places.o4w', places);
const bare = newPack('None'); bare.instruments.set(1, { ...newInstrument('Empty'), volume: 100 });
writeFileSync(out + '/none.o4w', writePack(bare));

// Tables, OPL voices and commands in a package (format 3.00, 3.6): texts.o4w. texts-plain.o4w has the
// same instruments without them, for the songs that have the same written in themselves.
const texts = newPack('Texts'), plainTexts = newPack('Texts');
const table = (p, kind, n, text, name = '', speed = 100, depth = 100) => p.tables.set(kind + n, { kind, n, text, name, speed, depth });
for (const [n, inst, commands] of [[1, plainInstrument(wavOf('pluck8.wav'), 'Pluck'), '?VE1 ?KE2,150,80 ?PE3 ?KT4 p3'], [2, lead, '?VE5 ; the second'], [3, plainInstrument(wavOf('tone16.wav'), 'Tone'), '?VE7 ?KE7 q2 ?DT12']]) {
  texts.instruments.set(n, { ...inst, volume: 90, commands });
  plainTexts.instruments.set(n, { ...inst, volume: 90 });
}
table(texts, 'VE', 1, ' ; attack \u97f3\n 255%2, 200%20, L 180%10, 200%10\n / 0%30 ', '\uc5b4\ud0dd');
table(texts, 'VE', 5, '0%0,255%12,L 220%6,255%6 / 0%12'.replace('%0,', '%1,'));
table(texts, 'VE', 7, 'this one is not right, and the song has its own');
table(texts, 'VE', 255, '255%4,128%$20');
table(texts, 'KE', 2, '0%12, L 30%6,-30%12,0%6', 'Vibrato', 200, 50);
table(texts, 'KE', 7, '-200%0,0%10');
table(texts, 'KE', 0, '100%0, 0%24');
table(texts, 'PE', 3, 'L -5%20, 5%20');
table(texts, 'KT', 4, '0,5,-5,10,0,0,3,0,0,0,0,-20', 'Tuning');
const two2 = '5, 0,\r\n 15,4,6,3,20,0,1,0,0,1,0,0 ; the modulator }\r\n 15,2,7,2,0,0,1,0,0,1,0,0', four = (tl) => `4,1, 15,3,5,2,${tl},0,2,0,0,1,0,0, 15,3,7,2,0,0,1,0,0,1,0,1, 13,4,5,3,28,0,3,0,1,1,0,0, 15,2,7,1,0,0,1,1,0,1,0,2`;
const voices = [[5, two2, 'Two'], [6, four(20), ''], [7, four('$30'), '\u30d9\u30eb'], [8, 'the song has its own', ''], [255, '0,1,' + Array(2).fill('15,0,7,0,8,0,1,0,0,1,0,0').join(','), '']];
for (const [n, text, name] of voices) texts.voices.set(n, { n, name, text });
writeFileSync(out + '/texts.o4w', writePack(texts));
writeFileSync(out + '/texts-plain.o4w', writePack(plainTexts));
// The same with numbers over those of a song without a package (format 4.00): n + 700, and 1023 for 255.
const far4 = newPack('Texts'), far = (n) => (+n === 255 ? 1023 : +n + 700), moved = (s) => s.replace(/(\?(?:VE|KE|PE|KT))(\d+)/g, (_, k, n) => k + far(n));
for (const [n, inst] of texts.instruments) far4.instruments.set(n, { ...inst, commands: moved(inst.commands) });
for (const x of texts.tables.values()) far4.tables.set(x.kind + far(x.n), { ...x, n: far(x.n) });
for (const x of texts.voices.values()) far4.voices.set(far(x.n), { ...x, n: far(x.n) });
writeFileSync(out + '/high.o4w', writePack(far4));
// The voices and nothing else, and as the file of #opl3voice.
const fmOnly = newPack('FM'); for (const [n, text, name] of voices) if (n !== 8) fmOnly.voices.set(n, { n, name, text });
table(fmOnly, 'VE', 1, '255%4,L 160%8,255%8 / 0%20'); table(fmOnly, 'KE', 1, 'L 40%6,-40%6');
writeFileSync(out + '/fmonly.o4w', writePack(fmOnly));
writeFileSync(out + '/fmonly.voice', voices.filter(([n]) => n !== 8).map(([n, text]) => `@${n}:{${text}\n}\n`).join(''));
// Ones that are not right: what a song says of each is in refused/.
const wrong = newPack('Wrong'); for (const [n, inst] of plainTexts.instruments) wrong.instruments.set(n, { ...inst, commands: n === 1 ? '?VE1' : n === 2 ? '?TL5' : 'p3 ?KT4' });
table(wrong, 'VE', 1, '255%4,\n999%3', 'Loud'); table(wrong, 'KT', 4, '0,0,0,0,0,0,0,0,0,0,0,0'); table(wrong, 'PE', 2, '3%4 }');
wrong.voices.set(1, { n: 1, name: '', text: '1,2,3' }); wrong.voices.set(2, { n: 2, name: 'OPNA', text: Array(38).fill(0).join(',') }); wrong.voices.set(3, { n: 3, name: '', text: '0,0, 15,0,7,0,8,0,1,0,0,1,0,0, 15,0,7,0,8,0,1,0,0,1,0,0 } @4:{' });
writeFileSync(out + '/wrong.o4w', writePack(wrong));
const text3 = writePack(texts), at3 = (x, at) => x[at] | x[at + 1] << 8 | x[at + 2] << 16 | x[at + 3] << 24, hurt3 = (name, fn) => { const x = text3.slice(); writeFileSync(out + '/' + name, fn(x, at3(x, 0x40)) || x); };
hurt3('text-cut.o4w', (x) => x.subarray(0, 70));
hurt3('text-far.o4w', (x, list) => { x[list + 7] = 9; });
hurt3('text-none.o4w', (x, list) => { x.fill(0, list + 8, list + 12); });
hurt3('text-kind.o4w', (x, list) => { x[list] = 6; });
hurt3('text-number.o4w', (x, list) => { x[list + 3] = 1; });
hurt3('text-twice.o4w', (x, list) => { x[list + 64 + 2] = x[list + 2]; });
hurt3('text-base.o4w', (x, list) => { for (let k = 0; k < 9; k++) if (x[list + k * 64] === 2) x.fill(0, list + k * 64 + 12, list + k * 64 + 14); });
hurt3('text-many.o4w', (x) => { x[0x45] = 33; });
hurt3('text-commands.o4w', (x) => { x[80 + 0x33] = 9; });
