// OPL4 wave instruments for the WAV channels of an OPL4 song (docs/OPL4_MML.TXT section 3.2).
//
// An instrument is
//   { name, samples: [sample], init: index, map: [{ lo, hi, sample, shift }] | null,
//     env: { AR, D1R, DL, D2R, RR, RC }, lfo: { LFO, VIB, AM },
//     damp, reverb, lfoReset, levelDirect }
// and a sample
//   { name, rate, bits: 8 | 12 | 16, data: Int16Array, loopStart, loopEnd }
// rate is the rate the sample plays at on o4c (MIDI 60; Furnace's "C-4 rate"). Data are
// 16-bit values; an 8-bit sample keeps its low byte 0 and a 12-bit one its low 4 bits.
// loopStart..loopEnd-1 repeats; loopEnd -1: no loop (the sample plays once).
// map: notes lo..hi (MIDI numbers) play `sample`, shifted by `shift` semitones (Furnace's
// sample map: "note to play" minus the note); notes outside every range use `init`.
//
// Furnace instrument files (.fui, instrument type 28 "MultiPCM", the instrument Furnace
// uses for the OPL4's PCM part) are read and written from papers/newIns.md and
// papers/format.md; no Furnace code is used. Samples are stored in the file (LS feature,
// Furnace's SMP2 sample blocks).

export const ENV_FIELDS = ['AR', 'D1R', 'DL', 'D2R', 'RR', 'RC'];
export const LFO_FIELDS = ['LFO', 'VIB', 'AM'];
export const LIMIT = { AR: 15, D1R: 15, DL: 15, D2R: 15, RR: 15, RC: 15, LFO: 7, VIB: 7, AM: 7 };
export const MAX_SAMPLE = 65535;       // the last sample at most 65534: at 65535 the OPL4's 16-bit position runs over to 0 before it meets the end
// One that plays once ends on a silent sample of its own, so it is one shorter.
export const sampleLimit = (s) => (s.loopStart >= 0 && s.loopEnd > s.loopStart ? MAX_SAMPLE : MAX_SAMPLE - 1);
export const LFO_HZ = [0.168, 2.019, 3.196, 4.206, 5.215, 5.888, 6.224, 7.066];
export const VIB_CENTS = [0, 3.4, 5.1, 6.8, 10.1, 20.2, 40.1, 79.3];
export const AM_DB = [0, 1.78, 2.91, 3.66, 4.41, 5.91, 7.41, 11.91];
export const FUI_TYPE_MULTIPCM = 28;

// Furnace's defaults for a MultiPCM instrument.
export function newInstrument(name = '') {
  return { name, samples: [], init: 0, map: null,
    env: { AR: 15, D1R: 15, DL: 0, D2R: 0, RR: 15, RC: 15 }, lfo: { LFO: 0, VIB: 0, AM: 0 },
    damp: false, reverb: false, lfoReset: false, levelDirect: true };
}

export const cloneSample = (s) => ({ ...s, data: s.data.slice() });
export const cloneInstrument = (x) => ({ ...x, samples: x.samples.map(cloneSample), map: x.map ? x.map.map((r) => ({ ...r })) : null,
  env: { ...x.env }, lfo: { ...x.lfo } });

// The range a note plays with (null: the instrument has none, one sample plays every note): the first
// that holds it, else the nearest, the lower one of two as near (Opl4Mml.cs ZoneFor).
export function rangeFor(inst, midi) {
  const at = (note) => (note < 0 || note > 127 ? null : inst.map.find((m) => m.lo <= note && note <= m.hi && inst.samples[m.sample]) || null);
  if (!inst.map) return null;
  let r = at(midi);
  for (let d = 1; d < 128 && !r; d++) r = at(midi - d) || at(midi + d);
  return r;
}
// The notes no range holds, as ranges of their own. -> [{ lo, hi }]
export function mapGaps(inst) {
  const out = [];
  if (inst.map) for (let note = 0; note < 128; note++) {
    if (inst.map.some((m) => m.lo <= note && note <= m.hi && inst.samples[m.sample])) continue;
    if (out.at(-1)?.hi === note - 1) out.at(-1).hi = note; else out.push({ lo: note, hi: note });
  }
  return out;
}
// The sample a note plays and the rate it plays at (Hz), as the compiler has it.
export function noteSample(inst, midi) {
  const r = rangeFor(inst, midi);
  const index = r ? r.sample : inst.init;
  const s = inst.samples[index];
  if (!s) return null;
  const note = midi + (r ? r.shift : 0);
  return { index, sample: s, rate: s.rate * 2 ** ((note - 60) / 12), volume: r?.volume ?? 100 };
}

// A volume of 0-100 as total level steps of 0.375 dB (Opl4Mml.cs Level).
export const volumeTl = (volume) => (volume <= 0 ? 127 : Math.min(127, Math.round((-20 * Math.log10(Math.min(100, volume) / 100)) / 0.375)));

// OPL4 wave pitch: rate = 22050 x 2^OCT x (1024 + FN) / 1024, OCT -7..7 (OCT 1, FN 0 is
// 44.1 kHz; so openMSX, ymfm and MDSound compute it, and Opl4Convert.cs writes it).
export function pitchRegs(rate) {
  let oct = Math.floor(Math.log2(rate / 22050));
  let fn = Math.round((rate / 22050 / 2 ** oct - 1) * 1024);
  if (fn >= 1024) { fn -= 1024; oct++; }
  if (oct < -7) { oct = -7; fn = 0; }
  if (oct > 7) { oct = 7; fn = 1023; }
  return { oct, fn };
}

// Keeps the precision the sample is stored at: to the nearest step, as the compiler does it
// (Opl4Stream.cs To8, To12). Values that are at a step already stay as they are.
export function quantize(data, bits) {
  if (bits !== 8 && bits !== 12) return Int16Array.from(data);
  const step = bits === 8 ? 256 : 16, top = 32768 - step;
  const out = new Int16Array(data.length);
  // (8 bits: a half goes away from zero, as there.)
  for (let i = 0; i < data.length; i++) out[i] = Math.min(top, (data[i] + step / 2 - (bits === 8 && data[i] < 0 ? 1 : 0)) & -step);
  return out;
}

// ---------------------------------------------------------------- WAV

// A .wav as a sample: 8-bit files stay 8-bit, the rest become 16-bit; several channels are
// mixed. The smpl chunk gives the loop (its first one) and the note the file sounds at
// (unity note); without it the file plays at its own rate on `base` (default o4c).
export function sampleFromWav(bytes, name = '', { base = 60 } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const s4 = (at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  if (b.length < 12 || s4(0) !== 'RIFF' || s4(8) !== 'WAVE') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fmt = null, data = null, smpl = null;
  for (let p = 12; p + 8 <= b.length;) {
    const id = s4(p), size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') {
      let format = dv.getUint16(p + 8, true);
      if (format === 0xfffe && size >= 26) format = dv.getUint16(p + 32, true);
      fmt = { format, channels: dv.getUint16(p + 10, true), rate: dv.getUint32(p + 12, true), align: dv.getUint16(p + 20, true), bits: dv.getUint16(p + 22, true) };
    } else if (id === 'data') data = { at: p + 8, size: Math.min(size, b.length - p - 8) };
    else if (id === 'smpl' && size >= 36) {
      const loops = dv.getUint32(p + 8 + 28, true);
      smpl = { unity: dv.getUint32(p + 8 + 12, true) };
      if (loops > 0 && size >= 36 + 24) smpl.loop = { type: dv.getUint32(p + 8 + 36 + 4, true), start: dv.getUint32(p + 8 + 36 + 8, true), end: dv.getUint32(p + 8 + 36 + 12, true) };
    }
    p += 8 + size + (size & 1);
  }
  if (!fmt || !data || !fmt.channels || !fmt.rate) return null;
  const { format, channels, bits } = fmt;
  if (!((format === 1 && [8, 16, 24, 32].includes(bits)) || (format === 3 && (bits === 32 || bits === 64)))) return null;
  const width = bits >> 3, frame = Math.max(fmt.align, width * channels);
  const frames = Math.floor(data.size / frame);
  const read = (at) => {
    if (format === 3) return bits === 32 ? dv.getFloat32(at, true) : dv.getFloat64(at, true);
    if (bits === 8) return (b[at] - 128) / 128;
    if (bits === 16) return dv.getInt16(at, true) / 32768;
    if (bits === 24) return (((b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) << 8) >> 8) / 8388608;
    return dv.getInt32(at, true) / 2147483648;
  };
  const out = new Int16Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += read(data.at + i * frame + c * width);
    out[i] = Math.max(-32768, Math.min(32767, Math.round((sum / channels) * 32768)));
  }
  const depth = format === 1 && bits === 8 ? 8 : 16;
  const unity = smpl && smpl.unity > 0 && smpl.unity < 128 ? smpl.unity : base;
  const loop = smpl?.loop && smpl.loop.type === 0 && smpl.loop.end >= smpl.loop.start && smpl.loop.end < frames ? smpl.loop : null;
  return {
    name, bits: depth, data: quantize(out, depth),
    rate: fmt.rate * 2 ** ((60 - unity) / 12),
    loopStart: loop ? loop.start : -1, loopEnd: loop ? loop.end + 1 : -1,
    fileRate: fmt.rate, unity,
  };
}

// ---------------------------------------------------------------- Furnace .fui

const dec = new TextDecoder('utf-8');
const enc = new TextEncoder();
const cString = (b, p) => { let e = p; while (e < b.length && b[e]) e++; return { s: dec.decode(b.subarray(p, e)), next: e + 1 }; };
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code }, extra);

// Furnace's 12-bit layout (DIV_SAMPLE_DEPTH_12BIT): per pair of samples a, b
//   byte 0 = a bits 15-8, byte 1 = a bits 7-4 (low nibble) | b bits 7-4 (high nibble), byte 2 = b bits 15-8
// which is also how openMSX and ymfm read the OPL4's 12-bit waves.
export function unpack12(d, n) {
  const out = new Int16Array(n);
  for (let i = 0, j = 0; i < n; i += 2, j += 3) {
    out[i] = (d[j] << 8) | ((d[j + 1] << 4) & 0xf0);
    if (i + 1 < n) out[i + 1] = (d[j + 2] << 8) | (d[j + 1] & 0xf0);
  }
  return out;
}
export function pack12(s) {
  const out = new Uint8Array(((s.length * 3) + 1) >> 1);
  for (let i = 0, j = 0; i < s.length; i += 2, j += 3) {
    out[j] = (s[i] >> 8) & 255;
    out[j + 1] = ((s[i] >> 4) & 15) | ((i + 1 < s.length ? (s[i + 1] >> 4) & 15 : 0) << 4);
    if (j + 2 < out.length) out[j + 2] = i + 1 < s.length ? (s[i + 1] >> 8) & 255 : 0;
  }
  return out;
}

// An SMP2 block at p -> sample (or throws).
function readSmp2(b, dv, p) {
  if (String.fromCharCode(...b.subarray(p, p + 4)) !== 'SMP2') throw fail('sample', 'not a Furnace sample block');
  p += 8;
  const nm = cString(b, p); p = nm.next;
  const length = dv.getUint32(p, true);
  const rate = dv.getUint32(p + 8, true);
  const depth = b[p + 12], loopMode = b[p + 13];
  const loopStart = dv.getInt32(p + 16, true), loopEnd = dv.getInt32(p + 20, true);
  p += 24 + 16;
  let data, bits;
  if (depth === 8) { bits = 8; data = new Int16Array(length); for (let i = 0; i < length; i++) data[i] = (b[p + i] << 24) >> 16; }
  else if (depth === 14) { bits = 12; data = unpack12(b.subarray(p, p + (((length * 3) + 1) >> 1)), length); }
  else if (depth === 16) { bits = 16; data = new Int16Array(length); for (let i = 0; i < length; i++) data[i] = dv.getInt16(p + 2 * i, true); }
  else throw fail('depth', `sample depth ${depth}`, { depth });
  const loop = loopStart >= 0 && loopEnd > loopStart;
  return { name: nm.s, rate, bits, data, loopStart: loop ? loopStart : -1, loopEnd: loop ? Math.min(loopEnd, length) : -1, loopMode: loop ? loopMode : 0 };
}

// bytes -> { inst, warnings }. Throws an Error with .code on files it cannot use:
// 'format' (not a Furnace instrument), 'type' (.type: another instrument type), 'old'
// (the old instrument format: it holds no samples), 'nosamples', 'depth' (.depth: a sample
// kind the OPL4 cannot play).
// warnings: { kind: 'loop', sample, mode } (backward / ping-pong loops play forward),
//           { kind: 'long', sample, length } (cut to 65,536 samples),
//           { kind: 'ignored', features }
// whole: leaves a long sample as it is (no 'long' warning).
export function readFui(bytes, { whole = false } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const magic = String.fromCharCode(...b.subarray(0, 4));
  if (String.fromCharCode(...b.subarray(0, 16)) === '-Furnace instr.-') throw fail('old', 'old Furnace instrument format (no samples in it)');
  if (magic !== 'FINS' && magic !== 'FINB') throw fail('format', 'not a Furnace instrument');
  const version = dv.getUint16(4, true), type = dv.getUint16(6, true);
  if (type !== FUI_TYPE_MULTIPCM) throw fail('type', `Furnace instrument type ${type}`, { type });
  const inst = newInstrument();
  const warnings = [], ignored = [];
  let init = 0, noteMap = null, list = null;
  let p = 8;
  while (p + 2 <= b.length) {
    const code = String.fromCharCode(b[p], b[p + 1]);
    if (code === 'EN' || p + 4 > b.length) break;
    const len = dv.getUint16(p + 2, true);
    const d = b.subarray(p + 4, p + 4 + len), q = p + 4;
    p += 4 + len;
    if (code === 'NA') inst.name = cString(d, 0).s;
    else if (code === 'SM') {
      init = dv.getInt16(q, true);
      if (d[2] & 1) {
        noteMap = new Array(180).fill(null);
        const low = version >= 246 ? 0 : 60;
        for (let note = low, at = q + 4; note < 180 && at + 4 <= q + len; note++, at += 4) {
          let freq = dv.getInt16(at, true);
          if (version < 246) freq += 60;
          if (version < 152) freq = note;
          noteMap[note] = { freq, map: dv.getInt16(at + 2, true) };
        }
      }
    } else if (code === 'MP') {
      ENV_FIELDS.forEach((f, i) => { inst.env[f] = d[i] & 15; });
      LFO_FIELDS.forEach((f, i) => { inst.lfo[f] = d[6 + i] & 7; });
      if (version >= 221 && len >= 10) {
        inst.damp = !!(d[9] & 1); inst.reverb = !!(d[9] & 2); inst.lfoReset = !!(d[9] & 4); inst.levelDirect = !!(d[9] & 8);
      }
    } else if (code === 'LS') {
      const n = dv.getUint16(q, true);
      list = [];
      for (let i = 0; i < n; i++) list.push({ index: dv.getUint16(q + 2 + 2 * i, true), at: dv.getUint32(q + 2 + 2 * n + 4 * i, true) });
    } else ignored.push(code);
  }
  if (!list || !list.length) throw fail('nosamples', 'the instrument holds no samples');
  const remap = new Map();
  for (const { index, at } of list) {
    const s = readSmp2(b, dv, at);
    if (s.loopMode) warnings.push({ kind: 'loop', sample: inst.samples.length, mode: s.loopMode });
    delete s.loopMode;
    if (!whole && s.data.length > MAX_SAMPLE) {
      warnings.push({ kind: 'long', sample: inst.samples.length, length: s.data.length });
      s.data = s.data.slice(0, MAX_SAMPLE);
      if (s.loopEnd > MAX_SAMPLE) s.loopEnd = MAX_SAMPLE;
      if (s.loopStart >= s.loopEnd) s.loopStart = s.loopEnd = -1;
    }
    remap.set(index, inst.samples.length);
    inst.samples.push(s);
  }
  inst.init = remap.get(init) ?? 0;
  if (noteMap) {
    // Furnace note n (60 = C-0 = MIDI 12) -> ranges of notes with the same sample and shift.
    const ranges = [];
    for (let note = 0; note < 180; note++) {
      const e = noteMap[note];
      if (!e || e.map < 0 || !remap.has(e.map)) continue;
      const midi = note - 48, sample = remap.get(e.map), shift = e.freq - note;
      const last = ranges.at(-1);
      if (last && last.hi === midi - 1 && last.sample === sample && last.shift === shift) last.hi = midi;
      else ranges.push({ lo: midi, hi: midi, sample, shift });
    }
    inst.map = ranges.length ? ranges : null;
  }
  if (ignored.length) warnings.push({ kind: 'ignored', features: ignored });
  return { inst, warnings };
}

const FUI_VERSION = 246;   // 180-entry sample map, MP flags, LS sample list

// inst -> .fui bytes (FINS, type 28: NA SM MP LS EN, then the SMP2 blocks).
// The instrument as the chip takes it (and as a .fui holds it): each sample cut at the longest
// the OPL4 plays, in the bits it is stored with.
export function forChip(inst) {
  const x = cloneInstrument(inst);
  for (const s of x.samples) {
    if (s.loopStart >= 0 && s.loopEnd > MAX_SAMPLE) s.loopStart = s.loopEnd = -1;
    if (s.data.length > sampleLimit(s)) s.data = s.data.slice(0, sampleLimit(s));
    s.data = quantize(s.data, s.bits);
  }
  return x;
}

export function writeFui(inst) {
  const out = [];
  const u8 = (x) => out.push(x & 255);
  const u16 = (x) => { u8(x); u8(x >> 8); };
  const u32 = (x) => { u16(x & 0xffff); u16((x >>> 16) & 0xffff); };
  const feature = (code, data) => { u8(code.charCodeAt(0)); u8(code.charCodeAt(1)); u16(data.length); for (const x of data) out.push(x & 255); };
  for (const c of 'FINS') u8(c.charCodeAt(0));
  u16(FUI_VERSION);
  u16(FUI_TYPE_MULTIPCM);
  if (inst.name) feature('NA', [...enc.encode(inst.name), 0]);
  const sm = [inst.init & 255, (inst.init >> 8) & 255, 2 | (inst.map ? 1 : 0), 0];
  if (inst.map) {
    for (let note = 0; note < 180; note++) {
      const midi = note - 48;
      const r = inst.map.find((m) => m.lo <= midi && midi <= m.hi);
      const freq = r ? note + r.shift : note, map = r ? r.sample : -1;
      sm.push(freq & 255, (freq >> 8) & 255, map & 255, (map >> 8) & 255);
    }
  }
  feature('SM', sm);
  feature('MP', [...ENV_FIELDS.map((f) => inst.env[f]), ...LFO_FIELDS.map((f) => inst.lfo[f]),
    (inst.damp ? 1 : 0) | (inst.reverb ? 2 : 0) | (inst.lfoReset ? 4 : 0) | (inst.levelDirect ? 8 : 0)]);
  // LS: indexes 0..n-1, pointers filled in below
  const n = inst.samples.length;
  const ls = [n & 255, n >> 8];
  for (let i = 0; i < n; i++) ls.push(i & 255, i >> 8);
  for (let i = 0; i < n; i++) ls.push(0, 0, 0, 0);
  const lsAt = out.length + 4 + 2 + 2 * n;
  feature('LS', ls);
  u8(69); u8(78);                     // EN
  const ptrs = [];
  for (const s of inst.samples) {
    ptrs.push(out.length);
    for (const c of 'SMP2') u8(c.charCodeAt(0));
    const sizeAt = out.length;
    u32(0);
    for (const x of enc.encode(s.name || '')) u8(x);
    u8(0);
    u32(s.data.length);
    u32(Math.round(s.rate));
    u32(Math.round(s.rate));
    u8(s.bits === 8 ? 8 : s.bits === 12 ? 14 : 16);
    u8(0); u8(0); u8(0);
    const loop = s.loopStart >= 0 && s.loopEnd > s.loopStart;
    u32(loop ? s.loopStart : -1); u32(loop ? s.loopEnd : -1);
    for (let i = 0; i < 4; i++) u32(0xffffffff);
    if (s.bits === 8) for (const x of s.data) u8(x >> 8);
    else if (s.bits === 12) for (const x of pack12(s.data)) u8(x);
    else for (const x of s.data) u16(x);
    const size = out.length - sizeAt - 4;
    out[sizeAt] = size & 255; out[sizeAt + 1] = (size >> 8) & 255; out[sizeAt + 2] = (size >> 16) & 255; out[sizeAt + 3] = (size >>> 24) & 255;
  }
  ptrs.forEach((at, i) => { for (let k = 0; k < 4; k++) out[lsAt + 4 * i + k] = (at >>> (8 * k)) & 255; });
  return new Uint8Array(out);
}

// ---------------------------------------------------------------- listening

// The notes on the emulated OPL4: a #opl4 stream MUB (msPs 0100) whose sample block puts
// the instrument's samples into the OPL4's RAM as waves 384 and up. 12-bit samples go in as
// 16-bit (the same values): the layout question of 12-bit RAM data stays out of listening.
// notes: [{ midi, ms, gap, at }], one after another, each held ms and then released for gap ms (the last
// one's release runs gap + tail ms); those with the same `at` sound together. tl: 0-127.
export function listenWaveMub(inst, notes, { tl = 0, pan = 0, tail = 1500 } = {}) {
  if (inst.samples.length > 128) throw new Error('more than 128 samples');
  // sample block
  const heads = new Uint8Array(128 * 12);
  const chunks = [];
  let at = 0x600;
  inst.samples.forEach((s, i) => {
    const bits = s.bits === 8 ? 8 : 16;
    const loop = s.loopStart >= 0 && s.loopEnd > s.loopStart;
    const len = Math.min(s.data.length, loop ? MAX_SAMPLE : MAX_SAMPLE - 1);
    // once through: a silent sample after the end loops on itself
    const end = loop ? Math.min(s.loopEnd, len) : len + 1;
    const loopAt = loop ? s.loopStart : len;
    const addr = 0x200000 + at;
    const bytes = new Uint8Array((len + 1) * (bits === 8 ? 1 : 2));
    for (let k = 0; k < len; k++) {
      if (bits === 8) bytes[k] = (s.data[k] >> 8) & 255;
      else { bytes[2 * k] = (s.data[k] >> 8) & 255; bytes[2 * k + 1] = s.data[k] & 255; }
    }
    heads.set([((bits === 8 ? 0 : 2) << 6) | ((addr >> 16) & 0x3f), (addr >> 8) & 255, addr & 255,
      (loopAt >> 8) & 255, loopAt & 255, ((end - 1) ^ 0xffff) >> 8, ((end - 1) ^ 0xffff) & 255,
      0, 0xf0, 0x00, 0x0f, 0x00], i * 12);
    chunks.push(bytes);
    at += bytes.length;
  });
  const block = new Uint8Array(at);
  block.set(heads, 0);
  let put = 0x600;
  for (const c of chunks) { block.set(c, put); put += c.length; }

  const TICK_T = 132, TICK_MS = (256 - TICK_T) * 2736 / 33868.8;
  const ticks = (ms) => Math.max(1, Math.round(ms / TICK_MS));
  const frames = [];
  const setup = [[1, 0x05, 0x03], [2, 0x02, 0x10], [2, 0xf8, 0x00], [2, 0xf9, 0x00]];
  const steps = [];
  for (const nt of notes) (steps[nt.at ?? steps.length] ||= []).push(nt);
  let first = setup;
  for (const step of steps.filter(Boolean)) {
    const on = [], off = [];
    step.slice(0, 24).forEach((nt, ch) => {
      const hit = noteSample(inst, nt.midi);
      if (!hit) return;
      const { oct, fn } = pitchRegs(hit.rate);
      const wave = 384 + hit.index;
      on.push([2, 0x68 + ch, 0x40], [2, 0x20 + ch, ((fn & 0x7f) << 1) | (wave >> 8)], [2, 0x38 + ch, ((oct & 15) << 4) | (inst.reverb ? 8 : 0) | (fn >> 7)],
        [2, 0x08 + ch, wave & 255],
        [2, 0x80 + ch, (inst.lfo.LFO << 3) | inst.lfo.VIB], [2, 0x98 + ch, (inst.env.AR << 4) | inst.env.D1R],
        [2, 0xb0 + ch, (inst.env.DL << 4) | inst.env.D2R], [2, 0xc8 + ch, (inst.env.RC << 4) | inst.env.RR],
        [2, 0xe0 + ch, inst.lfo.AM], [2, 0x50 + ch, (Math.min(127, tl + volumeTl(hit.volume)) << 1) | (inst.levelDirect ? 1 : 0)],
        [2, 0x68 + ch, 0x80 | (inst.lfoReset ? 0x20 : 0) | (pan & 15)]);
      off.push([2, 0x68 + ch, (inst.damp ? 0x40 : 0) | (pan & 15)]);
    });
    frames.push({ writes: [...first, ...on], ticks: ticks(step[0].ms ?? 1000) });
    frames.push({ writes: off, ticks: ticks(step[0].gap ?? 300) });
    first = [];
  }
  if (frames.length) frames[frames.length - 1].ticks = ticks((steps.at(-1)?.[0].gap ?? 300) + tail);

  const s = [];
  let total = 0, most = 0;
  frames.forEach((fr, f) => {
    for (let i = 0; i < fr.writes.length;) {
      const port = fr.writes[i][0];
      let j = i;
      while (j < fr.writes.length && j - i < 16 && fr.writes[j][0] === port) j++;
      s.push((port << 4) | (j - i - 1));
      for (let k = i; k < j; k++) s.push(fr.writes[k][1], fr.writes[k][2]);
      i = j;
    }
    if (f > 0) most = Math.max(most, fr.writes.length);
    let left = fr.ticks;
    total += left;
    while (left > 0) { const n = Math.min(256, left); if (n <= 16) s.push(0xe0 | (n - 1)); else s.push(0xf0, n - 1); left -= n; }
  });
  s.push(0xf3);
  if (s.length > 16383) throw new Error('listen stream too long');
  const file = new Uint8Array(64 + s.length + block.length);
  const dv = new DataView(file.buffer);
  file.set([...'msPs0100'].map((c) => c.charCodeAt(0)), 0);
  file[0x08] = 2;                  // sample block
  file[0x09] = 2;                  // OPL4 wave
  file[0x0a] = TICK_T; file[0x0b] = 1;
  dv.setUint32(0x0c, total, true);
  dv.setUint32(0x10, 0xffffffff, true);
  file[0x15] = 1;
  dv.setUint32(0x18, 64, true); dv.setUint32(0x1c, s.length, true);
  dv.setUint32(0x20, 64 + s.length, true); dv.setUint32(0x24, block.length, true);
  dv.setUint16(0x30, most, true); dv.setUint16(0x32, frames[0]?.writes.length ?? 0, true);
  file[0x35] = inst.samples.length;
  file.set(s, 64);
  file.set(block, 64 + s.length);
  return file;
}

// ---------------------------------------------------------------- #opl4wav lines

const NAMES = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];
export const noteName = (midi) => `o${Math.floor(midi / 12) - 1}${NAMES[((midi % 12) + 12) % 12]}`;
export function noteNumber(s) {
  const m = /^o(-?\d)([cdefgab])([+#-]?)$/i.exec(String(s).trim());
  if (!m) return null;
  const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[2].toLowerCase()];
  return 12 * (Number(m[1]) + 1) + pc + (m[3] === '-' ? -1 : m[3] ? 1 : 0);
}

// A note as it is typed into a field: o4a as in MML, or A4, C#4, Bb3 and the C-4 of Furnace and the
// tracker (its - is no flat). -> 0 to 127, null: none of these.
export function typedNote(s) {
  const text = String(s).trim(), m = /^([a-g])([#+b-]?)(\d)$/i.exec(text);
  const n = m ? noteNumber(`o${m[3]}${m[1]}${m[2] === 'b' || m[2] === 'B' ? '-' : m[2] === '-' ? '' : m[2]}`) : noteNumber(text);
  return n !== null && n >= 0 && n <= 127 ? n : null;
}

// The #opl4wav lines of a text: [{ n, name, file, volume, base, lo, hi, line, error }]
//   #opl4wav 번호, 이름, 파일, 음량[, 기준음[, 음역]] [{명령}]   (음역: o1c-o4b)
// block: its {commands}, braces and all ('': none). pack: n when the file is "@n", instrument n
// of the package of #opl4wavs. error: 'count' | 'number' | 'volume' | 'base' | 'range'.
export function wavTags(text) {
  const out = [];
  String(text).replace(/\r\n?/g, '\n').split('\n').forEach((raw, i) => {
    const m = /^#opl4wav[ \t]+(.*)$/i.exec(raw);
    if (!m) return;
    const text = m[1].split(';')[0], brace = text.indexOf('{');
    const parts = (brace < 0 ? text : text.slice(0, brace)).split(',').map((x) => x.trim());
    const e = { line: i + 1, n: Number(parts[0]), name: parts[1] ?? '', file: (parts[2] ?? '').replace(/^"|"$/g, ''),
      volume: parts[3] === undefined || parts[3] === '' ? 100 : Number(parts[3]), base: null, lo: null, hi: null,
      block: brace < 0 ? '' : text.slice(brace).trim() };
    if (/^@\d{1,4}$/.test(e.file)) e.pack = +e.file.slice(1);
    if (parts.length < 3 || !e.file) e.error = 'count';
    else if (!Number.isInteger(e.n) || e.n < 1 || e.n > 1024) e.error = 'number';
    else if (!(e.volume >= 0 && e.volume <= 100)) e.error = 'volume';
    if (!e.error && parts[4]) { e.base = noteNumber(parts[4]); if (e.base === null) e.error = 'base'; }
    if (!e.error && parts[5]) {
      const r = /^(\S+?)\s*-\s*(\S+)$/.exec(parts[5]);
      e.lo = r ? noteNumber(r[1]) : null; e.hi = r ? noteNumber(r[2]) : null;
      if (e.lo === null || e.hi === null || e.lo > e.hi) e.error = 'range';
    }
    out.push(e);
  });
  return out;
}

// One #opl4wav line.
export function wavTagLine(n, name, file, volume = 100, base = null, lo = null, hi = null, block = '') {
  let s = `#opl4wav ${n}, ${name || ''}, ${file}, ${volume}`;
  if (base !== null || lo !== null) s += `, ${base !== null ? noteName(base) : ''}`;
  if (lo !== null) s += `, ${noteName(lo)}-${noteName(hi)}`;
  return block ? s + ' ' + block : s;
}

// "*noise" in place of a wav file's name: white noise the compiler makes itself (Opl4Mml.cs
// NoiseWav: the same samples, from the same numbers). 32,768 samples of 8 bits at 44,100 Hz,
// played round and round, its unity note o4c.
export const NOISE_NAME = '*noise';
export const isNoiseName = (name) => String(name).trim().toLowerCase() === NOISE_NAME;
let noiseBytes = null;
export function noiseWav() {
  if (noiseBytes) return noiseBytes;
  const N = 32768, b = new Uint8Array(12 + 24 + 68 + 8 + N), dv = new DataView(b.buffer);
  const id = (at, text) => { for (let i = 0; i < 4; i++) b[at + i] = text.charCodeAt(i); };
  id(0, 'RIFF'); dv.setUint32(4, 4 + 24 + 68 + 8 + N, true); id(8, 'WAVE');
  id(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, 44100, true); dv.setUint32(28, 44100, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  id(36, 'smpl'); dv.setUint32(40, 60, true);
  dv.setUint32(44 + 8, 22676, true); dv.setUint32(44 + 12, 60, true); dv.setUint32(44 + 28, 1, true);
  dv.setUint32(44 + 36 + 12, N - 1, true);           // the loop: sample 0 to the last
  id(104, 'data'); dv.setUint32(108, N, true);
  let x = 0x2545F491;                                // xorshift32
  for (let k = 0; k < N; k++) {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    b[112 + k] = x >>> 24;
  }
  return (noiseBytes = b);
}

// The instrument the lines of number n make; without a line of its own, instrument n of the
// package. getFile(name) -> Uint8Array | null; getPack(n) -> instrument n of the package of
// #opl4wavs or null. perRange: lines of different volumes keep them, as the volumes of the ranges
// (else the first line's is the instrument's, as a .fui has one).
// Returns { inst, volume, missing: [file], bad: [file], fui: file | null, pack: n | null }.
export function instrumentFromTags(tags, n, getFile, { getPack = () => null, perRange = false } = {}) {
  const mine = tags.filter((t) => t.n === n && !t.error);
  const theirs = getFile;
  getFile = (name) => (isNoiseName(name) ? noiseWav() : theirs(name));
  const res = { inst: newInstrument(mine[0]?.name || ''), volume: mine[0]?.volume ?? 100, missing: [], bad: [], fui: null, pack: null };
  if (!mine.length || (mine.length === 1 && mine[0].pack !== undefined && mine[0].base === null && mine[0].lo === null)) {
    const k = mine.length ? mine[0].pack : n, x = getPack(k);
    if (!x) { if (mine.length) res.missing.push(mine[0].file); return res; }
    res.pack = k;
    res.inst = cloneInstrument(x);
    res.volume = Math.round((res.volume * (x.volume ?? 100)) / 100);
    delete res.inst.volume;
    if (mine[0]?.name) res.inst.name = mine[0].name;
    return res;
  }
  if (mine.length === 1 && /\.fui$/i.test(mine[0].file)) {
    const bytes = getFile(mine[0].file);
    res.fui = mine[0].file;
    if (!bytes) { res.missing.push(mine[0].file); return res; }
    try { res.inst = readFui(bytes).inst; if (mine[0].name) res.inst.name = mine[0].name; } catch { res.bad.push(mine[0].file); }
    return res;
  }
  // (The compiler plays a wav's instrument with level changes as the chip glides them.)
  res.inst.levelDirect = false;
  const ranges = [], volumes = [];
  for (const t of mine) {
    let s, volume = t.volume;
    if (t.pack !== undefined) {
      // One sample of the package, with the base note the line gives.
      const x = getPack(t.pack);
      if (!x) { res.missing.push(t.file); continue; }
      if (x.map?.length > 1 || !x.samples.length) { res.bad.push(t.file); continue; }
      const r = x.map?.[0];
      s = cloneSample(x.samples[r ? r.sample : x.init] || x.samples[0]);
      if (r?.shift) s.rate *= 2 ** (r.shift / 12);
      volume = Math.round((volume * (x.volume ?? 100) * (r?.volume ?? 100)) / 10000);
      if (!res.inst.samples.length) Object.assign(res.inst, { env: { ...x.env }, lfo: { ...x.lfo }, damp: x.damp, reverb: x.reverb, lfoReset: x.lfoReset, levelDirect: x.levelDirect });
    } else {
      const bytes = getFile(t.file);
      if (!bytes) { res.missing.push(t.file); continue; }
      s = sampleFromWav(bytes, t.file.replace(/\.[^.]*$/, ''), { base: t.base ?? 60 });
      if (!s) { res.bad.push(t.file); continue; }
      const store = /\?SB[ \t]*(8|12)\b/.exec(t.block || '');
      if (store && +store[1] < s.bits) { s.bits = +store[1]; s.data = quantize(s.data, s.bits); }
    }
    // a base note written on the line wins over the file's own unity note
    if (t.base !== null) s.rate = (s.fileRate || s.rate) * 2 ** ((60 - t.base) / 12);
    if (s.loopStart >= 0 && s.loopEnd > MAX_SAMPLE) s.loopStart = s.loopEnd = -1;
    if (s.data.length > sampleLimit(s)) s.data = s.data.slice(0, sampleLimit(s));
    const index = res.inst.samples.length;
    res.inst.samples.push(s);
    volumes.push(volume);
    if (t.lo !== null) ranges.push({ lo: t.lo, hi: t.hi, sample: index, shift: 0 });
  }
  if (volumes.length) res.volume = volumes[0];
  if (ranges.length) {
    // Notes no line covers play the nearest range's wav: the ranges grow to meet halfway.
    ranges.sort((a, b) => a.lo - b.lo);
    ranges[0].lo = Math.min(ranges[0].lo, 0);
    ranges.at(-1).hi = Math.max(ranges.at(-1).hi, 127);
    for (let i = 1; i < ranges.length; i++) {
      const a = ranges[i - 1], b = ranges[i];
      if (b.lo > a.hi + 1) { const mid = Math.floor((a.hi + b.lo) / 2); a.hi = mid; b.lo = mid + 1; }
    }
    if (perRange && ranges.some((r) => volumes[r.sample] !== volumes[0])) {
      for (const r of ranges) r.volume = volumes[r.sample];
      res.volume = 100;
    }
    res.inst.map = ranges;
    res.inst.init = ranges[0].sample;
  }
  return res;
}
