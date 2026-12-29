// Packages of OPL4 wave instruments (.o4w) for #opl4wavs (docs/OPL4_MML.TXT 3.5): up to 1024
// instruments, which the song's WAV rows pick as @1 to @1024, made from up to 1024 samples. (A song
// plays 128 of them at most: the wave headers in the OPL4's RAM. Only the played ones count.)
// The bytes are described in the document and in src/Engine/Opl4Pack.cs, the compiler's reader.
//
// A package is { name, instruments: Map(n -> instrument) }; the instruments are those of
// opl4-wave.js (samples, map, env, lfo, switches) with
//   volume       0-100, the whole instrument's
//   map[].volume 0-100, one range's (not there: 100)
//   commands     the inside of its {commands} ("?VE1 ?KE2,150,80"; not there or "": none)
// and, since format 3.00 (3.6), it also holds MML the song takes by number when it has none of its own:
//   tables  Map("VE3" -> { kind: 'VE' | 'KE' | 'PE' | 'KT', n, name, text, speed, depth })
//   voices  Map(n -> { n, name, text })     OPL voices of the OP3 rows
// text is what is between the braces, as it is written; speed and depth are ?KE's base values (100).
// Samples with the same sound are one sample of the file, also when they come from different
// instruments or are played with another base note (the range's shift says it). One that no note plays, and
// the one that fills the notes in no range, have only the sample to say it: they keep a base note of their own.

import { ENV_FIELDS, LFO_FIELDS, LIMIT, newInstrument, cloneInstrument, quantize, sampleLimit, pack12, unpack12, readFui, writeFui, sampleFromWav, forChip,
  mapGaps, wavTagLine, instrumentFromTags } from './opl4-wave.js';
import { resample } from './pcm-bank.js';

export const PACK_SLOTS = 1024, PACK_SAMPLES = 1024;
const SLOTS_1 = 128, SAMPLES_1 = 128;      // what format 1.00 holds; more is written as 2.00, tables, voices and commands as 3.00
export const TABLE_KINDS = ['VE', 'KE', 'PE', 'KT'];
// The numbers of tables and OPL voices are 0 to this: in a song without a package, and in a package and
// the songs that have one (#opl4wavs). More than the first is written as format 4.00.
export const tableTop = (kind) => (kind === 'KT' ? 15 : 255), PACK_TOP = 1023;
const VOICE_KIND = 5, HEADER_3 = 80, ITEM = 64, MAX_ITEMS = 5 * (PACK_TOP + 1);
export const MAX_TEXT = 65535;
export const PACK_EXT = '.o4w';
const HEADER = 64, INS = 64, RANGE = 8, SAMPLE = 64, NAME = 32;
const enc = new TextEncoder(), dec = new TextDecoder('utf-8');
const isBase = (v) => Number.isInteger(v) && v >= 1 && v <= 9999;
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code }, extra);

export const newPack = (name = '') => ({ name, instruments: new Map(), tables: new Map(), voices: new Map() });
export const isPack = (b) => b?.length >= 4 && b[0] === 0x4f && b[1] === 0x34 && b[2] === 0x57 && b[3] === 0x56;   // "O4WV"
// How many samples a package's bytes hold.
export const packSamples = (b) => (b[5] >= 2 ? b[6] | (b[7] << 8) : b[7]);

// ---------------------------------------------------------------- reading

// bytes -> package. Throws an Error with .code: 'format', 'version', 'cut', 'data'.
export function readPack(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isPack(b)) throw fail('format', 'not a package of OPL4 waves (.o4w)');
  const cut = (where = '') => fail('cut', `the file is cut short or damaged${where}`);
  if (b.length < HEADER) throw cut();
  if (![1, 2, 3, 4].includes(b[5])) throw fail('version', `format version ${b[5]}`);
  if (b[5] >= 3 && b.length < HEADER_3) throw cut();
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (at) => dv.getUint16(at, true), u32 = (at) => dv.getUint32(at, true);
  const text = (at) => { let e = at; while (e < at + NAME && b[e]) e++; return dec.decode(b.subarray(at, e)); };
  const wide = b[5] >= 2, samples = packSamples(b), slots = wide ? u16(0x0a) : SLOTS_1, ranges = u16(8), insAt = u32(0x0c), rangeAt = u32(0x10), sampleAt = u32(0x14);
  if (samples > PACK_SAMPLES || slots > PACK_SLOTS || insAt + slots * INS > b.length || rangeAt + ranges * RANGE > b.length || sampleAt + samples * SAMPLE > b.length || u32(0x1c) > b.length) throw cut();
  const list = [];
  for (let k = 0; k < samples; k++) {
    const at = sampleAt + k * SAMPLE, bits = b[at], base = b[at + 2], rate = u32(at + 4), length = u32(at + 8), data = u32(at + 20), stored = u32(at + 24);
    if (![8, 12, 16].includes(bits)) throw fail('data', `sample ${k + 1} has ${bits} bits`);
    const need = bits === 8 ? length : bits === 16 ? length * 2 : Math.ceil(length / 2) * 3;
    if (length > 16_000_000 || rate > 1_000_000 || base > 127 || stored < need || data + need > b.length) throw cut(` (sample ${k + 1})`);
    const loops = !!(b[at + 1] & 1), loopStart = u32(at + 12), loopEnd = u32(at + 16);
    if (loops && (loopStart >= loopEnd || loopEnd > length)) throw fail('data', `the loop of sample ${k + 1} is not in the sample`);
    const d = b.subarray(data, data + need);
    let pcm;
    if (bits === 12) pcm = unpack12(d, length);
    else {
      pcm = new Int16Array(length);
      if (bits === 8) for (let i = 0; i < length; i++) pcm[i] = d[i] << 8;
      else for (let i = 0; i < length; i++) pcm[i] = (d[2 * i] << 8) | d[2 * i + 1];
    }
    encoded.set(pcm, { bits, body: d.slice() });
    list.push({ name: text(at + 32), bits, data: pcm, fileRate: rate, unity: base, rate: rate * 2 ** ((60 - base) / 12), loopStart: loops ? loopStart : -1, loopEnd: loops ? loopEnd : -1 });
  }
  const pack = newPack(text(0x20));
  const mml = (at, bytes, where) => { if (!at || !bytes || at + bytes > b.length) throw cut(where); return dec.decode(b.subarray(at, at + bytes)); };
  if (b[5] >= 3) {
    const listAt = u32(0x40), items = u16(0x44);
    if (items > MAX_ITEMS || listAt + items * ITEM > b.length) throw cut();
    for (let k = 0; k < items; k++) {
      const at = listAt + k * ITEM, where = ` (table ${k + 1})`, voice = b[at] === VOICE_KIND, kind = TABLE_KINDS[b[at] - 1], n = u16(at + 2);
      if ((!voice && !kind) || n > (b[5] === 4 ? PACK_TOP : tableTop(voice ? '@' : kind)) || u32(at + 8) > MAX_TEXT) throw cut(where);
      const x = { n, name: text(at + 32), text: mml(u32(at + 4), u32(at + 8), where) }, to = voice ? pack.voices : pack.tables, key = voice ? n : kind + n;
      if (to.has(key)) throw fail('data', `${voice ? 'OPL voice ' : '?'}${key} is there twice`);
      if (!voice) {
        Object.assign(x, { kind, speed: 100, depth: 100 });
        if (kind === 'KE') { x.speed = u16(at + 12); x.depth = u16(at + 14); if (!isBase(x.speed) || !isBase(x.depth)) throw cut(where); }
      }
      to.set(key, x);
    }
  }
  for (let n = 1; n <= slots; n++) {
    const at = insAt + (n - 1) * INS;
    if (!(b[at] & 1)) continue;
    const inst = { ...newInstrument(text(at + 16)), volume: Math.min(100, b[at + 1]), damp: !!(b[at] & 2), reverb: !!(b[at] & 4), lfoReset: !!(b[at] & 8), levelDirect: !!(b[at] & 16) };
    inst.env = { AR: b[at + 6] >> 4, D1R: b[at + 6] & 15, DL: b[at + 7] >> 4, D2R: b[at + 7] & 15, RC: b[at + 8] >> 4, RR: b[at + 8] & 15 };
    inst.lfo = { LFO: (b[at + 9] >> 3) & 7, VIB: b[at + 9] & 7, AM: b[at + 10] & 7 };
    if (b[5] >= 3 && (u32(at + 0x30) || u16(at + 0x34))) inst.commands = mml(u32(at + 0x30), u16(at + 0x34), ` (instrument ${n})`);
    const count = b[at + 2], first = u16(at + 4);
    if (first + count > ranges) throw cut(` (instrument ${n})`);
    const mine = new Map(), map = [];
    const own = (k) => {
      if (k >= list.length) throw fail('data', `instrument ${n} names sample ${k + 1}, which the package does not hold`);
      if (!mine.has(k)) { mine.set(k, inst.samples.length); inst.samples.push({ ...list[k] }); }
      return mine.get(k);
    };
    for (let k = 0; k < count; k++) {
      const q = rangeAt + (first + k) * RANGE, sample = own(b[q + 2] | (wide ? b[q + 5] << 8 : 0));
      if (b[q] > 127) continue;
      if (b[q + 1] > 127 || b[q + 1] < b[q]) throw cut(` (instrument ${n})`);
      map.push({ lo: b[q], hi: b[q + 1], sample, shift: (b[q + 4] << 24) >> 24, ...(b[q + 3] < 100 ? { volume: b[q + 3] } : {}) });
    }
    if (count) inst.init = own(b[at + 3] | (wide ? b[at + 11] << 8 : 0));
    const r = map[0];
    inst.map = map.length && !(map.length === 1 && r.lo === 0 && r.hi === 127 && !r.shift && r.volume === undefined && r.sample === inst.init) ? map : null;
    pack.instruments.set(n, inst);
  }
  return pack;
}

// ---------------------------------------------------------------- writing

// A sample's data as the OPL4 holds them, kept while its values stay the same array.
const encoded = new WeakMap();   // Int16Array -> { bits, body, hash }
function body(s) {
  let e = encoded.get(s.data);
  if (!e || e.bits !== s.bits) {
    const d = quantize(s.data, s.bits), n = d.length;
    let out;
    if (s.bits === 8) { out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = d[i] >> 8; }
    else if (s.bits === 16) { out = new Uint8Array(2 * n); for (let i = 0; i < n; i++) { out[2 * i] = d[i] >> 8; out[2 * i + 1] = d[i]; } }
    else { out = new Uint8Array(Math.ceil(n / 2) * 3); out.set(pack12(d)); }
    e = { bits: s.bits, body: out };
    encoded.set(s.data, e);
  }
  if (e.hash === undefined) { let h = 0x811c9dc5; for (const x of e.body) h = Math.imul(h ^ x, 0x01000193); e.hash = h >>> 0; }
  return e;
}
const same = (a, b) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));

// The rate as the file has it, in whole Hz on a base note: rate (on o4c) = own x 2^((60 - base) / 12).
function rateOf(s) {
  const own = s.fileRate || s.rate, base = 60 - 12 * Math.log2(s.rate / own), near = Math.round(base);
  if (Number.isInteger(own) && own > 0 && Math.abs(base - near) < 1e-6 && near >= 0 && near <= 127) return { rate: own, base: near };
  return { rate: Math.max(1, Math.round(s.rate)), base: 60 };
}

// The notes 0-127 of an instrument as ranges that do not overlap (the first range of a note wins,
// as when it is played).
function rangesOf(inst) {
  if (!inst.map) return inst.samples.length ? [{ lo: 0, hi: 127, sample: inst.init || 0, shift: 0, volume: 100 }] : [];
  const out = [];
  for (let note = 0; note < 128; note++) {
    const r = inst.map.find((m) => m.lo <= note && note <= m.hi && inst.samples[m.sample]);
    if (!r) continue;
    const last = out.at(-1), volume = r.volume ?? 100;
    if (last && last.hi === note - 1 && last.from === r) last.hi = note;
    else out.push({ lo: note, hi: note, sample: r.sample, shift: r.shift, volume, from: r });
  }
  return out;
}

// package -> bytes. Throws 'samples' (.count) when it has more than 1024 different samples, 'slot'
// (.slot) for an instrument whose number a song could not name, 'table' (.table) for a table or an
// OPL voice that has no text, too much of it, or a number or a base value there is not.
export function writePack(pack) {
  const outside = [...pack.instruments.keys()].find((n) => !(Number.isInteger(n) && n >= 1 && n <= PACK_SLOTS));
  if (outside !== undefined) throw fail('slot', `instrument number ${outside} (1 to ${PACK_SLOTS})`, { slot: outside });
  // The tables and voices in the order of the file, with their texts in bytes; the commands likewise.
  const items = [], bad = (key, why, more) => { throw fail('table', `${key}: ${why}`, { table: key, ...more }); };
  const mml = (key, s) => { const e = enc.encode(s ?? ''); if (!e.length) bad(key, 'no text'); if (e.length > MAX_TEXT) bad(key, `${e.length} bytes of text (at most ${MAX_TEXT})`, { bytes: e.length }); return e; };
  const numbered = (key, n, top) => { if (!(Number.isInteger(n) && n >= 0 && n <= top)) bad(key, `the number is 0 to ${top}`); };
  const tables = [...(pack.tables?.values() || [])].sort((x, y) => TABLE_KINDS.indexOf(x.kind) - TABLE_KINDS.indexOf(y.kind) || x.n - y.n);
  for (const t of tables) {
    const key = `?${t.kind}${t.n}`, ke = t.kind === 'KE', speed = t.speed ?? 100, depth = t.depth ?? 100;
    if (!TABLE_KINDS.includes(t.kind)) bad(key, 'not a kind of table');
    numbered(key, t.n, PACK_TOP);
    if (ke && !(isBase(speed) && isBase(depth))) bad(key, 'a base value is 1 to 9999');
    items.push({ kind: TABLE_KINDS.indexOf(t.kind) + 1, n: t.n, name: t.name, body: mml(key, t.text), speed: ke ? speed : 0, depth: ke ? depth : 0 });
  }
  for (const v of [...(pack.voices?.values() || [])].sort((x, y) => x.n - y.n)) {
    numbered(`@${v.n}`, v.n, PACK_TOP);
    items.push({ kind: VOICE_KIND, n: v.n, name: v.name, body: mml(`@${v.n}`, v.text), speed: 0, depth: 0 });
  }
  items.forEach((x, i) => { if (i && x.kind === items[i - 1].kind && x.n === items[i - 1].n) bad(x.kind === VOICE_KIND ? `@${x.n}` : `?${TABLE_KINDS[x.kind - 1]}${x.n}`, 'twice'); });
  const commands = new Map([...pack.instruments].filter(([, inst]) => inst.commands?.trim()).map(([n, inst]) => [n, mml(`{} of @${n}`, inst.commands.trim())]));
  const texts = items.length > 0 || commands.size > 0, high = items.some((x) => x.n > tableTop(TABLE_KINDS[x.kind - 1]));
  const samples = [], ranges = [], byHash = new Map();
  // The sample's place in the file, and the semitones its base note there differs from its own (own: not at all).
  const place = (s, own = false) => {
    const loop = s.loopStart >= 0 && s.loopEnd > s.loopStart, e = body(s), { rate, base } = rateOf(s);
    const alike = byHash.get(e.hash) || byHash.set(e.hash, []).get(e.hash);
    const at = alike.find((i) => { const x = samples[i]; return x.e.bits === e.bits && x.rate === rate && (!own || x.base === base) && x.length === s.data.length
      && x.loopStart === (loop ? s.loopStart : -1) && x.loopEnd === (loop ? s.loopEnd : -1) && same(x.e.body, e.body); });
    if (at !== undefined) return { at, shift: samples[at].base - base };
    alike.push(samples.length);
    samples.push({ e, rate, base, name: s.name || '', length: s.data.length, loopStart: loop ? s.loopStart : -1, loopEnd: loop ? s.loopEnd : -1 });
    return { at: samples.length - 1, shift: 0 };
  };
  const list = [...pack.instruments].sort((a, b) => a[0] - b[0]);
  const heads = list.map(([n, inst]) => {
    const first = ranges.length, used = new Set(), there = new Set();
    for (const r of rangesOf(inst)) {
      const s = inst.samples[r.sample], p = place(s);
      used.add(r.sample);
      let shift = r.shift + p.shift, at = p.at;
      // (A shift the byte cannot hold: the sample once more, with its own base note.)
      if (shift < -128 || shift > 127) { const { rate, base } = rateOf(s); samples.push({ ...samples[at], rate, base }); at = samples.length - 1; shift = r.shift; }
      there.add(at);
      ranges.push([r.lo, r.hi, at, Math.max(0, Math.min(100, Math.round(r.volume))), shift & 255]);
    }
    const keep = (s) => { const { at } = place(s, true); if (!there.has(at)) { there.add(at); ranges.push([255, 255, at, 100, 0]); } return at; };
    const kept = new Map(inst.samples.flatMap((s, i) => (used.has(i) ? [] : [[i, keep(s)]])));
    // The sample for the notes in no range: where there are such notes it is as the editor has it.
    const init = inst.samples[inst.init] ? inst.init : 0, s = inst.samples[init];
    let outside = 0;
    if (s) { outside = kept.get(init) ?? place(s, mapGaps(inst).length > 0).at; if (!there.has(outside)) keep(s); }
    return { n, inst, first, count: ranges.length - first, outside };
  });
  if (samples.length > PACK_SAMPLES) throw fail('samples', `${samples.length} samples (at most ${PACK_SAMPLES})`, { count: samples.length });
  if (ranges.length > 65535) throw fail('ranges', `${ranges.length} ranges of notes (at most 65535)`);
  const last = list.at(-1)?.[0] || 0, wide = texts || last > SLOTS_1 || samples.length > SAMPLES_1, slots = wide ? last : SLOTS_1;
  // Sound data: once for samples that have the same (a loop, a rate or a base note of their own).
  const bodies = [], stored = new Map();
  const insAt = texts ? HEADER_3 : HEADER, rangeAt = insAt + slots * INS, sampleAt = rangeAt + ranges.length * RANGE, listAt = sampleAt + samples.length * SAMPLE;
  // (The list and the texts come before the sound data.)
  let dataAt = listAt + items.length * ITEM;
  const said = [...items.map((x) => x.body), ...commands.values()].map((text) => { const at = dataAt; dataAt += text.length; return { at, text }; });
  dataAt = (dataAt + 3) & ~3;
  let size = dataAt;
  for (const s of samples) {
    const alike = stored.get(s.e.hash) || stored.set(s.e.hash, []).get(s.e.hash), have = alike.find((x) => same(x.e.body, s.e.body));
    if (have) { s.at = have.at; continue; }
    s.at = size; alike.push({ e: s.e, at: size }); bodies.push(alike.at(-1));
    size += (s.e.body.length + 3) & ~3;
  }
  const b = new Uint8Array(size), dv = new DataView(b.buffer);
  const u32 = (at, v) => dv.setUint32(at, v, true), u16 = (at, v) => dv.setUint16(at, v, true);
  const text = (at, s) => b.set(cutName(s), at);
  b.set([0x4f, 0x34, 0x57, 0x56, 0x00, high ? 4 : texts ? 3 : wide ? 2 : 1, list.length, samples.length], 0);
  if (wide) { u16(6, samples.length); u16(0x0a, slots); }
  u16(8, ranges.length); u32(0x0c, insAt); u32(0x10, rangeAt); u32(0x14, sampleAt); u32(0x18, dataAt); u32(0x1c, size);
  text(0x20, pack.name);
  if (texts) {
    u32(0x40, listAt); u16(0x44, items.length);
    items.forEach((x, i) => { const at = listAt + i * ITEM; b[at] = x.kind; u16(at + 2, x.n); u32(at + 4, said[i].at); u32(at + 8, x.body.length); u16(at + 12, x.speed); u16(at + 14, x.depth); text(at + 32, x.name); });
    [...commands.keys()].forEach((n, i) => { const at = insAt + (n - 1) * INS, c = said[items.length + i]; u32(at + 0x30, c.at); u16(at + 0x34, c.text.length); });
    for (const x of said) b.set(x.text, x.at);
  }
  for (const { n, inst, first, count, outside } of heads) {
    const at = insAt + (n - 1) * INS, v = (f) => Math.max(0, Math.min(LIMIT[f], (ENV_FIELDS.includes(f) ? inst.env : inst.lfo)[f] | 0));
    if (count > 255) throw fail('ranges', `instrument ${n} has ${count} ranges`);
    b[at] = 1 | (inst.damp ? 2 : 0) | (inst.reverb ? 4 : 0) | (inst.lfoReset ? 8 : 0) | (inst.levelDirect ? 16 : 0);
    b[at + 1] = Math.max(0, Math.min(100, Math.round(inst.volume ?? 100))); b[at + 2] = count; b[at + 3] = outside; u16(at + 4, first); b[at + 11] = outside >> 8;
    b[at + 6] = (v('AR') << 4) | v('D1R'); b[at + 7] = (v('DL') << 4) | v('D2R'); b[at + 8] = (v('RC') << 4) | v('RR');
    b[at + 9] = (v('LFO') << 3) | v('VIB'); b[at + 10] = v('AM');
    text(at + 16, inst.name);
  }
  ranges.forEach((r, i) => { b.set(r, rangeAt + i * RANGE); b[rangeAt + i * RANGE + 5] = r[2] >> 8; });
  samples.forEach((s, i) => {
    const at = sampleAt + i * SAMPLE, loop = s.loopStart >= 0;
    b[at] = s.e.bits; b[at + 1] = loop ? 1 : 0; b[at + 2] = s.base;
    u32(at + 4, s.rate); u32(at + 8, s.length); u32(at + 12, loop ? s.loopStart : 0); u32(at + 16, loop ? s.loopEnd : 0); u32(at + 20, s.at); u32(at + 24, s.e.body.length);
    text(at + 32, s.name);
  });
  for (const x of bodies) b.set(x.e.body, x.at);
  return b;
}
// A name in 32 bytes of UTF-8, no character cut in two.
function cutName(name) {
  let s = String(name || '').replace(/[\x00-\x1f]/g, ' ').trim();
  let e = enc.encode(s);
  while (e.length > NAME) { s = [...s].slice(0, -1).join('').trimEnd(); e = enc.encode(s); }
  return e;
}
// A name as it comes back from the file.
export const fitName = (name) => dec.decode(cutName(name));
// The package with every name as the file gives it back (itself when they are). Its maps are changed.
export function fitNames(pack) {
  const over = (s) => !!s && fitName(s) !== s;
  if (over(pack.name)) pack.name = fitName(pack.name);
  for (const map of [pack.tables, pack.voices]) for (const [key, x] of map || []) if (over(x.name)) map.set(key, { ...x, name: fitName(x.name) });
  for (const [n, x] of pack.instruments) if (over(x.name) || x.samples.some((s) => over(s.name))) pack.instruments.set(n, { ...x, name: fitName(x.name), samples: x.samples.map((s) => (over(s.name) ? { ...s, name: fitName(s.name) } : s)) });
  return pack;
}

// ---------------------------------------------------------------- instruments for a package

// An instrument of one wav as a #opl4wav line makes it: no envelope of its own, no switches.
export function plainInstrument(sample, name = sample.name) {
  return { ...newInstrument(name), samples: [sample], levelDirect: false, volume: 100 };
}
// Whether an instrument is a sample and nothing more (then a wav file holds it all). shifted: its one
// range may move it (a line's base note says that).
export function isPlain(inst, shifted = false) {
  const d = newInstrument();
  return inst.samples.length === 1 && (!inst.map || (inst.map.length === 1 && (shifted || !inst.map[0].shift) && inst.map[0].lo <= 0 && inst.map[0].hi >= 127 && (inst.map[0].volume ?? 100) === 100))
    && !inst.damp && !inst.reverb && !inst.lfoReset && ENV_FIELDS.every((f) => inst.env[f] === d.env[f]) && LFO_FIELDS.every((f) => inst.lfo[f] === 0);
}

// A sample the OPL4 can hold: what follows its loop goes, and one that is still too long is made
// slower (a lower rate, the same length in time) until it fits, or cut there (cut: then a loop, which
// ends after that, goes). -> { sample, slower, cut }
export function fitSample(s, cut = false) {
  let x = s;
  if (x.loopStart >= 0 && x.loopEnd < x.data.length) x = { ...x, data: x.data.slice(0, x.loopEnd) };
  const limit = sampleLimit(x), n = x.data.length;
  if (n <= limit) return { sample: x, slower: false, cut: false };
  if (cut) return { sample: { ...x, data: x.data.slice(0, sampleLimit({ loopStart: -1 })), loopStart: -1, loopEnd: -1 }, slower: false, cut: true };
  const own = Number.isInteger(x.fileRate) ? x.fileRate : Math.round(x.rate);
  const to = Math.max(1, Math.floor((own * (limit - 1)) / n));
  const y = resample(Float32Array.from(x.data, (v) => v / 32768), own, to);
  const data = quantize(Int16Array.from(y.subarray(0, limit), (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)))), x.bits);
  const made = { ...x, data, fileRate: to, rate: (x.rate * to) / own };
  if (x.loopStart >= 0) { made.loopEnd = data.length; made.loopStart = Math.min(data.length - 1, Math.round((x.loopStart * to) / own)); }
  return { sample: made, slower: true, cut: false };
}

// Instruments out of a file: a .wav (one instrument), a .fui (one), another package (all of it), or
// sound the caller's `decode` reads (bytes -> { samples: Float32Array, rate }).
// long(sample): asked of one too long for the OPL4: 'fit' (slower, as without it), 'cut', or null (the file is not taken).
// -> { list: [{ inst, name, n? }], slower, cut: how many samples were made slower or cut to fit, left: not taken, notes: [readFui's warnings] }
export async function importWaves(name, bytes, decode = null, long = null) {
  const base = name.split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
  let slower = 0, cut = 0;
  const fit = async (inst) => {
    const samples = [];
    for (const s of inst.samples) {
      let r = fitSample(s);
      if (r.slower && long) { const how = await long(s); if (!how) return null; if (how === 'cut') r = fitSample(s, true); }
      slower += r.slower; cut += r.cut;
      samples.push(r.sample);
    }
    return { ...inst, samples };
  };
  const taken = async (inst, name) => { const x = await fit(inst); return { list: x ? [{ inst: x, name }] : [], slower, cut, left: !x }; };
  if (isPack(bytes)) return { list: await Promise.all([...readPack(bytes).instruments].map(async ([n, inst]) => ({ n, inst: await fit(inst), name: inst.name }))), slower, cut, left: false, notes: [] };
  if (/\.fui$/i.test(name) || String.fromCharCode(...bytes.subarray(0, 3)) === 'FIN') {
    const { inst, warnings } = readFui(bytes, { whole: true });
    if (!inst.name) inst.name = base;
    return { ...await taken({ ...inst, volume: 100 }, inst.name), notes: warnings };
  }
  let s = sampleFromWav(bytes, base);
  if (!s && decode) {
    const { samples, rate } = await decode(bytes);
    s = { name: base, bits: 16, data: Int16Array.from(samples, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)))), rate, fileRate: rate, loopStart: -1, loopEnd: -1 };
  }
  if (!s || !s.data.length) return { list: [], slower, cut, left: false, notes: [] };
  return { ...await taken(plainInstrument(s), s.name), notes: [] };
}

// ---------------------------------------------------------------- taking instruments out

// A sample as a .wav: 8 or 16 bits (12-bit values in 16), a smpl chunk for its base note and loop.
export function writeSampleWav(s) {
  const wide = s.bits !== 8, n = s.data.length, { rate, base } = rateOf(s), loop = s.loopStart >= 0 && s.loopEnd > s.loopStart, smpl = loop || base !== 60;
  const size = n * (wide ? 2 : 1), pad = size & 1, head = 36 + (smpl ? 8 + 36 + (loop ? 24 : 0) : 0) + 8;
  const b = new Uint8Array(head + size + pad), dv = new DataView(b.buffer);
  const id = (at, text) => { for (let i = 0; i < 4; i++) b[at + i] = text.charCodeAt(i); };
  const u32 = (at, v) => dv.setUint32(at, v, true);
  id(0, 'RIFF'); u32(4, b.length - 8); id(8, 'WAVE'); id(12, 'fmt '); u32(16, 16);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); u32(24, rate); u32(28, rate * (wide ? 2 : 1)); dv.setUint16(32, wide ? 2 : 1, true); dv.setUint16(34, wide ? 16 : 8, true);
  let at = 36;
  if (smpl) {
    id(at, 'smpl'); u32(at + 4, 36 + (loop ? 24 : 0));
    u32(at + 16, Math.round(1e9 / rate)); u32(at + 20, base); u32(at + 36, loop ? 1 : 0);
    if (loop) { u32(at + 44 + 8, s.loopStart); u32(at + 44 + 12, s.loopEnd - 1); }
    at += 44 + (loop ? 24 : 0);
  }
  id(at, 'data'); u32(at + 4, size); at += 8;
  if (wide) for (let i = 0; i < n; i++) dv.setInt16(at + 2 * i, s.data[i], true);
  else for (let i = 0; i < n; i++) b[at + i] = (s.data[i] >> 8) + 128;
  return b;
}

// Ranges with volumes of their own, for a .fui, which has no place for them: the quieter ranges get
// samples made quieter (in 16 bits). -> { inst, volume: the loudest range's }
const rangeVolumes = (inst) => { const v = rangesOf(inst).map((r) => r.volume); return v.every((x) => x === v[0]) ? null : v; };
export function quieterRanges(inst) {
  if (!rangeVolumes(inst)) return { inst, volume: 100 };
  const ranges = rangesOf(inst), top = Math.max(1, ...ranges.map((r) => r.volume)), x = { ...cloneInstrument(inst), samples: [], init: 0 };
  x.map = ranges.map((r) => {
    const s = inst.samples[r.sample], less = r.volume / top;
    x.samples.push(less === 1 ? s : { ...s, bits: 16, data: s.data.map((v) => Math.round(v * less)) });
    return { lo: r.lo, hi: r.hi, sample: x.samples.length - 1, shift: r.shift };
  });
  return { inst: x, volume: top };
}

// An instrument as a file of its own: a .wav when it is one plain sample, else a .fui.
export function instrumentFile(inst) {
  inst = quieterRanges(inst).inst;
  return isPlain(inst) ? { ext: '.wav', bytes: writeSampleWav(inst.samples[0]) } : { ext: '.fui', bytes: writeFui(forChip(inst)) };
}

// An instrument as #opl4wav lines of number n and the files they name. One line with a .wav or a
// .fui; when the ranges of notes have volumes of their own (a .fui has no place for them) a line with
// a .wav for each range, and the envelope, LFO and switches as {commands} of the first line.
// name(ext, bytes, sample | null) -> the file name to use; fui: a .fui even where a .wav would do.
// -> { lines: [text], files: [{ name, bytes }] }
export function instrumentLines(n, inst, name, { block = '', fui = false } = {}) {
  const ranges = rangesOf(inst), volume = inst.volume ?? 100, files = [], lines = [], title = (inst.name || '').replace(/[,;{}]/g, ' ').trim();
  const add = (ext, bytes, sample) => { const file = name(ext, bytes, sample); if (!files.some((f) => f.name === file)) files.push({ name: file, bytes }); return file; };
  const inside = block.replace(/^\{|\}$/g, ''), braces = (...list) => { const x = list.filter(Boolean).join(' '); return x ? `{${x}}` : ''; };
  // A range's sample, and the base note its line gives where the range moves it (else the file has it).
  const based = (r) => {
    const s = inst.samples[r.sample], base = rateOf(s).base - r.shift;
    if (!r.shift) return { s, base: null };
    return base >= 24 && base <= 119 ? { s, base } : { s: { ...s, fileRate: s.fileRate || s.rate, rate: s.rate * 2 ** (r.shift / 12) }, base: null };
  };
  const first = ranges[0]?.volume ?? 100, at = (v) => Math.round((volume * v) / 100);
  if (!rangeVolumes(inst)) {
    const wav = !fui && isPlain(inst, true) && !inst.levelDirect, { s, base } = wav ? based(ranges[0]) : { s: null, base: null };
    lines.push(wavTagLine(n, title, wav ? add('.wav', writeSampleWav(s), null) : add('.fui', writeFui(forChip(inst)), null), at(first), base, null, null, braces(inside, wav && s.bits === 12 && '?SB12')));
    return { lines, files };
  }
  if (inst.damp || inst.lfoReset) {
    // (no command for these two)
    const x = quieterRanges(inst);
    lines.push(wavTagLine(n, title, add('.fui', writeFui(forChip(x.inst)), null), at(x.volume), null, null, null, braces(inside)));
    return { lines, files };
  }
  const plain = newInstrument(), e = inst.env, own = [
    ENV_FIELDS.some((f) => e[f] !== plain.env[f]) && `?HE${[e.AR, e.D1R, e.DL, e.D2R, e.RC, e.RR].join(',')}`,
    inst.lfo.LFO && `?LS${inst.lfo.LFO}`, inst.lfo.VIB && `?LV${inst.lfo.VIB}`, inst.lfo.AM && `?LA${inst.lfo.AM}`, inst.reverb && '?RV1', inst.levelDirect && '?LD1'];
  for (const r of ranges) {
    const lo = Math.max(24, r.lo), hi = Math.min(119, r.hi);           // o1c to o8b: what a line can say
    if (lo > hi) continue;
    const { s, base } = based(r);
    lines.push(wavTagLine(n, title, add('.wav', writeSampleWav(s), s), at(r.volume), base, lo, hi, braces(...(lines.length ? [] : [...own, inside]), s.bits === 12 && '?SB12')));
  }
  return { lines, files };
}

// Same sound, same settings: the same text. (What no note plays is not in it.)
const sampleKey = (s) => { const e = body(s), r = rateOf(s); return [e.bits, e.hash, s.data.length, r.rate, r.base, s.loopStart, s.loopEnd].join(':'); };
export function instrumentKey(inst) {
  const smp = sampleKey;
  return [inst.volume ?? 100, ENV_FIELDS.map((f) => inst.env[f]), LFO_FIELDS.map((f) => inst.lfo[f]), +inst.damp, +inst.reverb, +inst.lfoReset, +inst.levelDirect,
    rangesOf(inst).map((r) => [r.lo, r.hi, smp(inst.samples[r.sample]), r.shift, r.volume].join('.')).join('/'), inst.commands?.trim() || ''].join(',');
}

// All of it the package keeps, the samples no note plays and the one its editor shows for the others too.
export function instrumentWhole(inst) {
  const used = new Set(rangesOf(inst).map((r) => r.sample)), pick = inst.samples[inst.init] || inst.samples[0];
  return [instrumentKey(inst), pick ? sampleKey(pick) : '', ...inst.samples.filter((s, i) => !used.has(i)).map(sampleKey).sort()].join('|');
}
// As it is in its editor: names, the order of the samples and the ranges as they were written, too.
export const instrumentState = (inst) => JSON.stringify([inst.name || '', instrumentKey(inst), inst.init || 0, inst.samples.map((s) => [s.name || '', sampleKey(s)]),
  (inst.map || []).map((r) => [r.lo, r.hi, r.sample, r.shift, r.volume ?? 100])]);

// What a .fui or .wav of the instrument leaves out (docs/OPL4_MML.TXT 3.4): its volume, its commands with the
// tables they take, and the volumes of its ranges (put into the samples). null: nothing.
export function leftOut(inst) {
  const volume = inst.volume ?? 100, commands = inst.commands?.trim() || '', ranges = !!rangeVolumes(inst);
  return volume !== 100 || commands || ranges ? { volume, commands, ranges } : null;
}

// What an instrument takes: { samples, bytes (its sound data) }.
export function instrumentSize(inst) {
  return { samples: inst.samples.length, bytes: inst.samples.reduce((n, s) => n + body(s).body.length, 0) };
}

// ---------------------------------------------------------------- a song's own #opl4wav lines

// The {commands} of a number's lines without ?SB (the bits go into the package with the sound).
export function keptBlock(tags) {
  const inside = tags.map((t) => t.block).filter(Boolean).map((x) => x.replace(/^\{|\}$/g, '').replace(/\?SB[ \t]*\d*/g, '').trim()).filter(Boolean);
  return inside.length ? `{${inside.join(' ')}}` : '';
}
// The instrument of the song's #opl4wav lines of number n for a package, or null (a file that is
// not there, a line that is not right).
export function instrumentForPack(tags, n, getFile, getPack) {
  if (tags.some((t) => t.n === n && t.error)) return null;
  const made = instrumentFromTags(tags, n, getFile, { getPack, perRange: true });
  if (made.missing.length || made.bad.length || !made.inst.samples.length) return null;
  return { ...made.inst, volume: made.volume };
}
