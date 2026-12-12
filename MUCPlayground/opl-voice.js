// OPL3 voices for the OP3 channels of an OPL4 song (docs/OPL4_MML.TXT section 4).
//
// A voice is { ops: 2 | 4, fb, alg, op: [{ AR, DR, RR, SL, TL, KSL, ML, AM, VIB, EGT, KSR, WS }], name }
// with op[] in connection order: OP1, OP2 are the first channel's modulator and carrier,
// OP3, OP4 the paired channel's (4-operator voices only).
//
// Text form, as MUCOM88's brace voice (FB and ALG first, one operator per line, a name last):
//     @1:{
//      5,  1
//     15,  4,  6,  3, 30,  0,  1,  0,  0,  1,  0,  0
//     15,  2,  6,  2,  0,  0,  1,  0,  0,  1,  0,  0,"Bass"}
// 26 numbers make a 2-operator voice, 50 a 4-operator one. Commas and line ends both separate
// values; ; starts a comment.
//
// ALG: 2-operator 0 = 1 -> 2, 1 = 1 + 2 (the CNT bit of register C0h).
//      4-operator 0 = 1 -> 2 -> 3 -> 4, 1 = 1 + (2 -> 3 -> 4), 2 = (1 -> 2) + (3 -> 4),
//      3 = 1 + (2 -> 3) + 4; bit 0 is the first channel's CNT bit, bit 1 the second's.
//
// Furnace instrument files (.fui, instrument type 14 "OPL") are read and written from the
// format description in Furnace's papers/newIns.md and papers/oldIns.md; no Furnace code is
// used. Both the current "FINS" form and the old "-Furnace instr.-" form are read.

export const FIELDS = ['AR', 'DR', 'RR', 'SL', 'TL', 'KSL', 'ML', 'AM', 'VIB', 'EGT', 'KSR', 'WS'];
export const LIMITS = [15, 15, 15, 15, 63, 3, 15, 1, 1, 1, 1, 7];
export const LIMIT = Object.fromEntries(FIELDS.map((f, i) => [f, LIMITS[i]]));

// Which operators feed which, and which are heard, per operator count and ALG.
export const ALGS = {
  2: [
    { edges: [[0, 1]], out: [1] },
    { edges: [], out: [0, 1] },
  ],
  4: [
    { edges: [[0, 1], [1, 2], [2, 3]], out: [3] },
    { edges: [[1, 2], [2, 3]], out: [0, 3] },
    { edges: [[0, 1], [2, 3]], out: [1, 3] },
    { edges: [[1, 2]], out: [0, 2, 3] },
  ],
};
export const carriers = (v) => ALGS[v.ops][v.alg & (v.ops === 4 ? 3 : 1)].out;

const op = (values) => Object.fromEntries(FIELDS.map((f, i) => [f, values[i] | 0]));

// Furnace's default OPL instrument (2 operators: a sine modulator into a sine carrier).
export function newVoice(ops = 2) {
  const v = { ops, fb: 0, alg: 0, name: '', op: [
    op([15, 1, 3, 1, 21, 0, 1, 0, 0, 1, 0, 0]),
    op([15, 1, 4, 2, 0, 0, 1, 0, 0, 1, 0, 0]),
  ] };
  if (ops === 4) v.op.push(op([15, 1, 3, 1, 21, 0, 1, 0, 0, 1, 0, 0]), op([15, 1, 4, 2, 0, 0, 1, 0, 0, 1, 0, 0]));
  return v;
}

export const cloneVoice = (v) => ({ ops: v.ops, fb: v.fb | 0, alg: v.alg | 0, name: v.name || '',
  op: v.op.map((o) => ({ ...o })) });

// Switching between 2 and 4 operators keeps OP1 and OP2; new OP3 and OP4 copy them.
export function withOps(v, ops) {
  const w = cloneVoice(v);
  if (ops === w.ops) return w;
  w.ops = ops;
  if (ops === 2) { w.op = w.op.slice(0, 2); w.alg &= 1; } else w.op.push({ ...w.op[0] }, { ...w.op[1] });
  return w;
}

// Problems as { op (-1 = FB/ALG), field, value, max } in the order they appear.
export function check(v) {
  const out = [];
  if (!(v.fb >= 0 && v.fb <= 7)) out.push({ op: -1, field: 'FB', value: v.fb, max: 7 });
  const maxAlg = v.ops === 4 ? 3 : 1;
  if (!(v.alg >= 0 && v.alg <= maxAlg)) out.push({ op: -1, field: 'ALG', value: v.alg, max: maxAlg });
  v.op.forEach((o, k) => FIELDS.forEach((f, i) => {
    if (!(Number.isInteger(o[f]) && o[f] >= 0 && o[f] <= LIMITS[i])) out.push({ op: k, field: f, value: o[f], max: LIMITS[i] });
  }));
  return out;
}

export const cleanName = (s) => String(s ?? '').replace(/["\x00-\x1f\x7f]/g, '').trim();

// ---------------------------------------------------------------- text

const HEAD = /@(\d+)[ \t]*:[ \t]*\{/g;

// Reads the values between "{" (at index from) and the closing "}". Returns
// { numbers: [{ value, line }], name, end (index after "}"), error }.
function readBody(text, from, lineOf) {
  const numbers = [];
  let name = null, i = from;
  while (i < text.length) {
    const c = text[i];
    if (c === '}') return { numbers, name, end: i + 1 };
    if (c === ';') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '"') {
      const close = text.indexOf('"', i + 1);
      if (close < 0) return { numbers, name, end: text.length, error: 'quote' };
      name = text.slice(i + 1, close);
      i = close + 1;
      continue;
    }
    if (/[\s,]/.test(c)) { i++; continue; }
    const m = /^(?:\$[0-9A-Fa-f]+|-?\d+)/.exec(text.slice(i, i + 12));
    if (!m) {
      const bad = /^[^\s,;}"]+/.exec(text.slice(i))[0];
      numbers.push({ value: NaN, text: bad, line: lineOf(i) });
      i += bad.length;
      continue;
    }
    const s = m[0];
    numbers.push({ value: s[0] === '$' ? parseInt(s.slice(1), 16) : Number(s), line: lineOf(i) });
    i += s.length;
  }
  return { numbers, name, end: text.length, error: 'brace' };
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return (pos) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
}

function toVoice(values, name) {
  const ops = values.length === 50 ? 4 : 2;
  const v = { ops, fb: values[0], alg: values[1], name: name ?? '', op: [] };
  for (let k = 0; k < ops; k++) v.op.push(Object.fromEntries(FIELDS.map((f, i) => [f, values[2 + k * 12 + i]])));
  return v;
}

// All voices of a text (an #opl3voice file, or the brace voices of a MUC).
// Returns { voices: Map(number -> voice), list: [{ n, voice, line, endLine }],
//           errors: [{ line, n, kind, ... }] }.
// kind: 'count' (got, need 26 or 50), 'value' (op, field, value, max), 'number' (text),
//       'brace' (no closing }), 'quote', 'twice' (the number is defined again).
export function parseVoices(text) {
  text = String(text).replace(/\r\n?/g, '\n');
  const lineOf = lineIndex(text);
  const voices = new Map(), list = [], errors = [];
  HEAD.lastIndex = 0;
  let m;
  while ((m = HEAD.exec(text))) {
    // A head inside a comment does not count.
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    if (text.slice(lineStart, m.index).includes(';')) continue;
    const n = Number(m[1]);
    const line = lineOf(m.index);
    const body = readBody(text, HEAD.lastIndex, lineOf);
    HEAD.lastIndex = body.end;
    const endLine = lineOf(Math.max(m.index, body.end - 1));
    if (body.error) { errors.push({ line, n, kind: body.error }); continue; }
    const bad = body.numbers.find((x) => !Number.isFinite(x.value));
    if (bad) { errors.push({ line: bad.line, n, kind: 'number', text: bad.text }); continue; }
    const values = body.numbers.map((x) => x.value);
    if (values.length !== 26 && values.length !== 50) {
      errors.push({ line, n, kind: 'count', got: values.length });
      continue;
    }
    const voice = toVoice(values, body.name);
    const problems = check(voice);
    for (const p of problems) {
      const at = p.op < 0 ? (p.field === 'FB' ? 0 : 1) : 2 + p.op * 12 + FIELDS.indexOf(p.field);
      errors.push({ line: body.numbers[at].line, n, kind: 'value', ...p });
    }
    if (problems.length) continue;
    if (voices.has(n)) errors.push({ line, n, kind: 'twice' });
    voices.set(n, voice);
    list.push({ n, voice, line, endLine });
  }
  return { voices, list, errors };
}

// The voice whose text holds the 1-based row, or null: { n, voice, line, endLine, errors }.
export function voiceAt(text, row) {
  const { list, errors } = parseVoices(text);
  const hit = list.find((x) => x.line <= row && row <= x.endLine);
  if (hit) return { ...hit, errors: [] };
  // A broken voice under the caret still tells the editor where it is.
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  for (let r = row; r >= 1 && r > row - 8; r--) {
    if (/@\d+[ \t]*:[ \t]*\{/.test((lines[r - 1] || '').split(';')[0])) {
      const own = errors.filter((e) => e.line >= r && e.line <= row + 6);
      return { n: Number(/@(\d+)/.exec(lines[r - 1])[1]), voice: null, line: r, endLine: r, errors: own };
    }
    if (r < row && /\}/.test((lines[r - 1] || '').split(';')[0])) break;
  }
  return null;
}

// The text of a voice: a head line, the FB,ALG line, one line per operator.
export function formatVoice(n, v, { indent = '  ' } = {}) {
  const pad = (values) => values.map((x) => String(x).padStart(3)).join(',');
  // As MUCOM88's own voices: "  @7:{", then "   5,  6" and "  31,  0,…" (values three wide).
  const lines = [`${indent}@${n}:{`, ' ' + pad([v.fb, v.alg])];
  v.op.forEach((o, k) => {
    let s = ' ' + pad(FIELDS.map((f) => o[f]));
    if (k === v.op.length - 1) s += `,"${cleanName(v.name)}"}`;
    lines.push(s);
  });
  return lines;
}

// ---------------------------------------------------------------- Furnace .fui

export const FUI_TYPE_OPL = 14;
const FUI_VERSION = 224;        // the oldest version with every field written here (Block byte)
const FILE_ORDER = [0, 2, 1, 3]; // 4-op: Furnace keeps the operators as 1, 3, 2, 4

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

function cString(b, p) {
  let e = p;
  while (e < b.length && b[e]) e++;
  return { s: dec.decode(b.subarray(p, e)), next: e + 1 };
}

// Furnace's operator in OPL terms. Values past the OPL range are clipped (and reported).
function fromFurnace(f, warnings, k) {
  const raw = { AR: f.ar, DR: f.dr, RR: f.rr, SL: f.sl, TL: f.tl, KSL: f.ksl, ML: f.mult, AM: f.am ? 1 : 0,
    VIB: f.vib ? 1 : 0, EGT: f.sus ? 1 : 0, KSR: f.ksr ? 1 : 0, WS: f.ws };
  const o = {};
  for (const [i, name] of FIELDS.entries()) {
    const x = raw[name] | 0;
    o[name] = Math.max(0, Math.min(LIMITS[i], x));
    if (o[name] !== x) warnings.push({ kind: 'clip', op: k, field: name, value: x, max: LIMITS[i] });
  }
  if (f.enable === false) {
    o.TL = 63;
    warnings.push({ kind: 'disabled', op: k });
  }
  return o;
}

function finish(type, fm, name, warnings, ignored) {
  if (type !== FUI_TYPE_OPL) {
    const e = new Error(`not an OPL instrument (Furnace type ${type})`);
    e.code = 'type'; e.type = type;
    throw e;
  }
  if (!fm) { const e = new Error('no FM data'); e.code = 'nofm'; throw e; }
  const ops = fm.ops === 4 ? 4 : 2;
  const v = { ops, fb: fm.fb & 7, alg: fm.alg & (ops === 4 ? 3 : 1), name: name || '', op: [] };
  if ((fm.alg | 0) !== v.alg) warnings.push({ kind: 'clip', op: -1, field: 'ALG', value: fm.alg, max: ops === 4 ? 3 : 1 });
  for (let k = 0; k < ops; k++) {
    const f = fm.op[ops === 4 ? FILE_ORDER[k] : k];
    if (!f) { const e = new Error('operator data missing'); e.code = 'short'; throw e; }
    v.op.push(fromFurnace(f, warnings, k));
  }
  if (ignored.length) warnings.push({ kind: 'ignored', features: ignored });
  return { voice: v, warnings };
}

// "FINS" / "FINB" (features)
function readNew(b, view) {
  const version = view.getUint16(4, true);
  const type = view.getUint16(6, true);
  let p = 8, name = '', fm = null;
  const ignored = [], warnings = [];
  while (p + 2 <= b.length) {
    const code = String.fromCharCode(b[p], b[p + 1]);
    if (code === 'EN') break;
    if (p + 4 > b.length) break;
    const len = view.getUint16(p + 2, true);
    const d = b.subarray(p + 4, p + 4 + len);
    p += 4 + len;
    if (code === 'NA') name = cString(d, 0).s;
    else if (code === 'FM') {
      const count = d[0] & 15;
      const enabled = d[0] >> 4;
      fm = { alg: (d[1] >> 4) & 7, fb: d[1] & 7, ops: (d[3] & 32) ? 4 : 2, op: [] };
      let q = version >= 224 ? 5 : 4;
      for (let i = 0; i < count && q + 8 <= d.length; i++, q += 8) {
        fm.op.push({
          ksr: d[q] >> 7, mult: d[q] & 15,
          sus: d[q + 1] >> 7, tl: d[q + 1] & 127,
          vib: (d[q + 2] >> 5) & 1, ar: d[q + 2] & 31,
          am: d[q + 3] >> 7, ksl: (d[q + 3] >> 5) & 3, dr: d[q + 3] & 31,
          sl: d[q + 5] >> 4, rr: d[q + 5] & 15,
          ws: d[q + 7] & 7,
          enable: ((enabled >> i) & 1) === 1,
        });
      }
    } else if (code !== 'LD') ignored.push(code);
  }
  return finish(type, fm, name, warnings, ignored);
}

// "-Furnace instr.-": a header pointing at an "INST" block with fixed fields.
function readOld(b, view) {
  let p = view.getUint32(20, true);
  if (String.fromCharCode(...b.subarray(p, p + 4)) !== 'INST') { const e = new Error('no INST block'); e.code = 'format'; throw e; }
  p += 4 + 4 + 2;
  const type = b[p]; p += 2;
  const nm = cString(b, p); p = nm.next;
  const fm = { alg: b[p], fb: b[p + 1], ops: b[p + 4], op: [] };
  p += 8;
  const version = view.getUint16(16, true);
  for (let k = 0; k < 4; k++, p += 32) {
    if (p + 32 > b.length) break;
    const r = b.subarray(p, p + 32);
    fm.op.push({ am: r[0], ar: r[1], dr: r[2], mult: r[3], rr: r[4], sl: r[5], tl: r[6],
      ksl: r[15], sus: r[16], vib: r[17], ws: r[18], ksr: r[19], enable: version >= 114 ? r[20] !== 0 : true });
  }
  // The macros and other chips' data follow; an OPL voice does not use them.
  return finish(type, fm, nm.s, [], []);
}

// bytes (Uint8Array) -> { voice, warnings }. Throws an Error with .code on files it cannot use.
// warnings: { kind: 'clip', op, field, value, max } | { kind: 'disabled', op }
//         | { kind: 'ignored', features: ['MA', 'O1', ...] }
export function readFui(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const magic4 = String.fromCharCode(...b.subarray(0, 4));
  if (magic4 === 'FINS' || magic4 === 'FINB') return readNew(b, view);
  if (String.fromCharCode(...b.subarray(0, 16)) === '-Furnace instr.-') return readOld(b, view);
  const e = new Error('not a Furnace instrument');
  e.code = 'format';
  throw e;
}

// voice -> .fui bytes (FINS, type 14, features NA and FM).
export function writeFui(v) {
  const out = [];
  const u8 = (x) => out.push(x & 255);
  const u16 = (x) => { u8(x); u8(x >> 8); };
  const feature = (code, data) => { u8(code.charCodeAt(0)); u8(code.charCodeAt(1)); u16(data.length); out.push(...data); };
  for (const c of 'FINS') u8(c.charCodeAt(0));
  u16(FUI_VERSION);
  u16(FUI_TYPE_OPL);
  const name = cleanName(v.name);
  if (name) feature('NA', [...enc.encode(name), 0]);
  const fm = [0xf0 | v.ops, ((v.alg & 7) << 4) | (v.fb & 7), 0, v.ops === 4 ? 32 : 0, 0];
  for (let i = 0; i < v.ops; i++) {
    const o = v.op[v.ops === 4 ? FILE_ORDER[i] : i];
    fm.push(
      (o.KSR ? 128 : 0) | (o.ML & 15),
      (o.EGT ? 128 : 0) | (o.TL & 63),
      (o.VIB ? 32 : 0) | (o.AR & 15),
      (o.AM ? 128 : 0) | ((o.KSL & 3) << 5) | (o.DR & 15),
      2 << 5,                       // KVS "auto": the volume scales the carriers only
      ((o.SL & 15) << 4) | (o.RR & 15),
      0,
      o.WS & 7,
    );
  }
  feature('FM', fm);
  return new Uint8Array(out);
}

// ---------------------------------------------------------------- registers

// The register writes of a voice on OPL3 channel ch (0-17; a 4-operator voice uses ch and
// ch + 3, ch being 0-2 or 9-11). Returns [[port, reg, value], ...] without key-on, block and
// F-number. TL is the voice's own; the caller adds its volume to the carriers.
const SLOT_OFF = [0, 1, 2, 8, 9, 10, 16, 17, 18];
export function voiceWrites(v, ch, pan = 0x30) {
  const port = ch >= 9 ? 1 : 0, c = ch % 9;
  const chans = v.ops === 4 ? [c, c + 3] : [c];
  const w = [];
  v.op.forEach((o, k) => {
    const cc = chans[k >> 1];
    const slot = SLOT_OFF[cc] + ((k & 1) ? 3 : 0);
    w.push([port, 0x20 + slot, (o.AM << 7) | (o.VIB << 6) | (o.EGT << 5) | (o.KSR << 4) | o.ML]);
    w.push([port, 0x40 + slot, (o.KSL << 6) | o.TL]);
    w.push([port, 0x60 + slot, (o.AR << 4) | o.DR]);
    w.push([port, 0x80 + slot, (o.SL << 4) | o.RR]);
    w.push([port, 0xe0 + slot, o.WS]);
  });
  w.push([port, 0xc0 + chans[0], pan | (v.fb << 1) | (v.alg & 1)]);
  if (v.ops === 4) w.push([port, 0xc0 + chans[1], pan | (v.fb << 1) | ((v.alg >> 1) & 1)]);
  return w;
}
