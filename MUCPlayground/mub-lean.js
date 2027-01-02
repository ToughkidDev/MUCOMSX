// The MUB for an MSX ("MSX에 최적화 MUB"): an OPL4 song's stream MUB (msPs 0101, 0102) with fewer
// writes for its wave channels. The file stays in the same format and plays in the same players.
// docs/OPL4_STREAM_MUB.TXT section 10.
//
// As compiled, every step of a volume or pitch curve is a write of its own. Here each note's curves
// are drawn again with what the chip does by itself:
//   volume   the envelope's second decay (D2R) as a straight line down, with the level (TL) where the
//            curve goes up or the line leaves it; steps too small to hear are left out
//   pitch    the channel's LFO for a vibrato; steps too small to hear are left out
// Each stays within a limit of the original curve (TOL); a note that would not become smaller stays
// as it is, and so do the notes that sound over the song's repeat.

const HEADER = 64, SEG = 16384, DEPTH = 4;
// How far a curve may be from the original: dB, cents; for an LFO more with its depth, up to lfoMost.
export const TOL = { db: 0.5, cents: 2, lfoCents: 2.5, lfoPart: 0.2, lfoMost: 5, waitDb: 2, waitCents: 12 };
// A tick is heavy when its writes take the Z80 more than HEAVY of what the song's heaviest tick takes
// (below LIGHT of the time between two interrupts: more than the heaviest itself): what a curve would write in it waits for the next tick (WAIT
// ticks at most, and only as long as the curve is within waitDb and waitCents of what sounds). From
// NEAR of the heaviest on, no tick may take more than in the song. The T-states are OPL4TestPlayer's (3.58 MHz).
const HEAVY = 0.7, NEAR = 0.85, LIGHT = 0.3, WAIT = 2, PASSES = 4, REFERENCE_T = 600, STEP_T = 2736 / 33868800 * 3579545;
function costOf(w) {
  const wave = (x) => x >> 16 === 2, header = (x) => wave(x) && (x >> 8 & 255) >= 8 && (x >> 8 & 255) < 0x20;
  const lastWave = w.findLastIndex(wave);
  let t = w.length ? 878 : 264;
  for (let i = 0; i < w.length;) {
    const port = w[i] >> 16;
    let n = 1;
    while (n < 16 && i + n < w.length && w[i + n] >> 16 === port) n++;
    // (a group that begins while a wave's header is loaded: its own time is part of the wait)
    t += port === 2 ? (i && header(w[i - 1]) ? 0 : 160) + 135 * n : 114 + 59 * n;
    i += n;
  }
  for (let i = 0; i < lastWave; i++) if (header(w[i])) t += 1013;      // (the next wave write waits for the header)
  return t;
}
const TL_DB = 0.375, EG_DB = 0.09375, RATE = 44100, CLOCK = 33868800 / 2736, SILENT = 45;

// ---------- the stream ----------
// -> { ticks: [{ w: [port << 16 | register << 8 | value], f4, f6 }], loop, end, tail: the writes before the jump }
function readStream(s, end, loop) {
  const ticks = Array.from({ length: end }, () => ({ w: [], f4: -1, f6: -1 })), tail = [], stack = [];
  for (let p = 0, t = 0; ;) {
    const c = s[p];
    if (c < 0xe0) {
      const to = t < end ? ticks[t].w : tail, n = (c & 15) + 1;
      for (let i = 0; i < n; i++) to.push((c >> 4) << 16 | s[p + 1 + 2 * i] << 8 | s[p + 2 + 2 * i]);
      p += 1 + 2 * n;
    } else if (c <= 0xf0) {
      t += c === 0xf0 ? s[p + 1] + 1 : c - 0xdf;
      p += c === 0xf0 ? 2 : 1;
      while (stack.length) { const top = stack.at(-1); if (--top[1]) break; p = top[0]; stack.pop(); }
    } else if (c === 0xf1) { stack.push([p + 5, s[p + 4] + 1]); p = s[p + 1] * SEG + s[p + 2] + 256 * s[p + 3]; }
    else if (c === 0xf4) { ticks[t].f4 = s[p + 1] | s[p + 2] << 8; p += 3; }
    else if (c === 0xf6) { ticks[t].f6 = s[p + 1]; p += 2; }
    else if (c === 0xf5) p = ((p >> 14) + 1) * SEG;
    else if (c === 0xf2 || c === 0xf3) return { ticks, loop, end, tail };
    else throw new Error('stream');
  }
}
function groups(out, w) {
  for (let i = 0; i < w.length;) {
    const port = w[i] >> 16;
    let n = 1;
    while (n < 16 && i + n < w.length && w[i + n] >> 16 === port) n++;
    out.push(port << 4 | (n - 1));
    for (let k = 0; k < n; k++) out.push(w[i + k] >> 8 & 255, w[i + k] & 255);
    i += n;
  }
}
// The stream's bytes, as the compiler writes them (Opl4Stream.cs Assemble). plain(t): a tick that no
// reference begins at, ends with or plays (each takes the player some of the tick's time).
function writeStream({ ticks, loop, end, tail }, plain = () => false) {
  const bodies = [];
  let most = 0;
  ticks.forEach((x, t) => {
    if (!x.w.length && x.f4 < 0 && x.f6 < 0 && t && t !== loop) return;
    const b = [];
    groups(b, x.w);
    if (x.f4 >= 0) b.push(0xf4, x.f4 & 255, x.f4 >> 8);
    if (x.f6 >= 0) b.push(0xf6, x.f6);
    if (t) most = Math.max(most, x.w.length + (x.f6 >= 0 ? 1 : 0));
    bodies.push([t, b]);
  });
  const frames = [], ids = new Map(), id = [], alone = new Set();
  let loopFrame = -1;
  bodies.forEach(([t, b], k) => {
    let wait = (bodies[k + 1]?.[0] ?? end) - t;
    if (t === loop) loopFrame = frames.length;
    do {
      const w = Math.min(wait, 256), f = [...b, ...(w <= 16 ? [0xdf + w] : [0xf0, w - 1])], key = (b.length && plain(t) ? t + ' ' : '') + String.fromCharCode(...f);
      if (!ids.has(key)) ids.set(key, ids.size);
      if (b.length && plain(t)) alone.add(frames.length);
      id.push(ids.get(key)); frames.push(f);
      wait -= w; b = [];
    } while (wait > 0);
  });
  // references: a run of earlier units that plays the same frames
  const n = frames.length, units = [], startsWith = new Map(), unitAt = new Int32Array(n + 1).fill(-1);
  let deepest = 0;
  for (let i = 0; i < n;) {
    const limit = loopFrame > i ? loopFrame : n, starts = startsWith.get(id[i]) || [];
    let best = null, saved = 0;
    for (let q = starts.length - 1; q >= 0 && q >= starts.length - 64; q--) {
      let m = 0, bytes = 0, count = 0, depth = 0;
      for (let p = starts[q]; p < units.length && count < 256; p++) {
        const u = units[p];
        if (u.depth >= DEPTH || i + m + u.frames > limit) break;
        let x = 0;
        while (x < u.frames && id[u.start + x] === id[i + m + x]) x++;
        if (x < u.frames) break;
        m += u.frames; bytes += u.size; count++; depth = Math.max(depth, u.depth);
      }
      if (bytes - 5 > saved) { saved = bytes - 5; best = { start: i, frames: m, depth: depth + 1, size: 5, target: starts[q], count }; }
    }
    best ??= { start: i, frames: 1, depth: 0, size: frames[i].length, target: -1 };
    deepest = Math.max(deepest, best.depth);
    unitAt[i] = units.length;
    starts.push(units.length); startsWith.set(id[i], starts);
    units.push(best);
    i += best.frames;
  }
  // 16 KB segments, nothing crosses from one into the next
  const s = [], at = [];
  const room = (size) => { if (s.length % SEG + size <= SEG - 1) return; s.push(0xf5); while (s.length % SEG) s.push(0); };
  const jump = (code, a) => [code, a / SEG | 0, a % SEG & 255, a % SEG >> 8];
  for (const [k, u] of units.entries()) {
    // (the step into the next segment is not left to a tick that is to be short)
    const next = units[k + 1];
    room(u.size + (next && alone.has(next.start) && !alone.has(u.start) ? next.size : 0));
    at.push(s.length);
    for (const b of u.target < 0 ? frames[u.start] : [...jump(0xf1, at[u.target]), u.count - 1]) s.push(b);
  }
  const last = [], back = loopFrame >= 0 ? at[unitAt[loopFrame]] : -1;
  if (back >= 0) { groups(last, tail); last.push(...jump(0xf2, back)); } else last.push(0xf3);
  room(last.length);
  s.push(...last);
  return { bytes: Uint8Array.from(s), back, deepest, most };
}

// ---------- the chip ----------
// dB a second of an envelope rate R (0-15) with the rate correction rc, at the pitch's octave and F-number.
const SLOPE = Array.from({ length: 64 }, (_, r) => {
  const R = r >> 2, f = 4 + (r & 3);
  return R === 0 ? 0 : EG_DB * RATE * (R < 12 ? f / 8 / 2 ** (12 - R) : R === 12 ? f / 8 : R === 13 ? f / 4 : R === 14 ? f / 2 : 4);
});
const slopeOf = (R, rc, oct, fn) => SLOPE[R === 0 ? 0 : R === 15 ? 63 : Math.min(63, 4 * R + (rc === 15 ? 0 : 2 * Math.max(0, Math.min(15, oct + rc)) + (fn >> 9)))];
// The LFO: the steps its counter (of 18 bits) goes on a sample, and what it adds to the F-number in
// each of its 64 steps (ymfm's measured values: bit 9 of the F-number makes it half as much more).
const LFO_STEP = [1, 12, 19, 25, 31, 35, 37, 42], LFO_PART = [0, 3, 2, 3, 2, 4, 4, 4], LFO_SHIFT = [0, 4, 3, 3, 2, 2, 1, 0];
const LFO_ADD = Array.from({ length: 16 }, (_, k) => Int16Array.from({ length: 64 }, (_, i) => {
  let x = i & 15;
  if (i & 16) x ^= 15;
  x = x * LFO_PART[k & 7] >> 2;
  if (k & 8) x += x >> 1;
  x = (x << 2) >> LFO_SHIFT[k & 7];
  return i & 32 ? -x : x;
}));
const LFO_CENTS = [0, 3.4, 5.1, 6.8, 10.1, 20.2, 40.1, 79.3];
const centsOf = (oct, fn) => 1200 * (oct + Math.log2(1 + fn / 1024));
const octOf = (v) => (v >> 4 ^ 8) - 8;

// The first n numbers of the lists, as 106 bits.
function digest(n, ...lists) {
  let a = 0x811c9dc5, b = 0x9e3779b9, c = 0, d = 0;
  for (const l of lists) for (let k = 0; k < n; k++) {
    const x = l[k] | 0;
    a = Math.imul(a ^ x, 0x01000193); a ^= a >>> 15;
    b = Math.imul(b + x, 0x85ebca6b); b ^= b >>> 13;
    c = (c * 31 + x) % 2097143; d = (d * 131 + x) % 2097131;
  }
  return [a, b, c, d].join();
}

// ---------- a note's volume ----------
// n ticks of len seconds each: target[k] = the level register's 0-127; off: the tick of its key off (or n).
// slopes(k) -> dB/s of each R in tick k; R, tl: what the registers hold. -> [[tick, 'R' | 'L', value]]
function drawVolume(n, len, target, off, slopes, R, tl, { db, waitDb }, heavy) {
  const lo = new Float64Array(n), hi = new Float64Array(n), most = new Float64Array(n + 1).fill(1e9), cmds = [];
  let top = 1e9;
  for (let k = 0; k < n; k++) top = Math.min(top, target[k] * TL_DB);
  for (let k = n - 1; k >= 0; k--) {
    const y = target[k] * TL_DB, d = y - top, tol = d > 36 ? 4 * db : d > 27 ? 2 * db : d > 18 ? 1.5 * db : db;
    if (target[k] >= 127 || y > SILENT) { lo[k] = SILENT - tol; hi[k] = 1e9; } else { lo[k] = y - tol; hi[k] = y + tol; }
    most[k] = Math.min(most[k + 1], hi[k]);
  }
  let E = 0, at = 0, waited = 0;
  if (R < 0) { cmds.push([0, 'R', 0]); R = 0; }      // (the register holds something else)
  // How many ticks a line fits from a on, and the levels it does with (tl: the one the register has, or -1).
  const span = { n: 0, a: 0, b: 0 };
  const fit = (r, a, e, tl) => {
    let from = 0, to = 126, k = a;
    for (; k < n; k++) {
      const s = k < off && r ? slopes(k)[r] * len[k] : 0, mid = e + s / 2;
      if (e + s > most[k + 1] && s) break;
      if (tl >= 0) { const y = tl === 127 ? 1e6 : tl * TL_DB + mid; if (y < lo[k] || y > hi[k]) break; }
      else {
        const p = Math.max(from, Math.ceil((lo[k] - mid) / TL_DB - 1e-9)), q = Math.min(to, Math.floor((hi[k] - mid) / TL_DB + 1e-9));
        if (p > q) break;
        from = p; to = q;
      }
      e += s;
    }
    span.n = k - a; span.a = from; span.b = to;
    return k - a;
  };
  for (;;) {
    const same = fit(R, at, E, tl);
    for (let k = at; k < at + same; k++) if (k < off && R) E += slopes(k)[R] * len[k];
    at += same;
    if (at >= n) break;
    if (same) waited = 0;
    const down = at < off && R ? slopes(at)[R] * len[at] : 0, y = tl === 127 ? 1e6 : tl * TL_DB + E + down / 2;
    if (at && heavy[at] && waited < WAIT && y > lo[at] - waitDb && y < hi[at] + waitDb && E + down <= most[at + 1]) { E += down; at++; waited++; continue; }
    waited = 0;
    let best = null;
    const offer = (ticks, cost, r, l) => { const v = ticks / cost; if (ticks && (!best || v > best.v)) best = { v, r, l }; };
    const line = (now) => {
      const cost = now === R ? 0 : 1;
      if (cost) offer(fit(now, at, E, tl), cost, now, tl);
      if (fit(now, at, E, -1)) {
        // nearest to the curve where the line begins, within what fits
        offer(span.n, cost + 1, now, Math.max(span.a, Math.min(span.b, Math.round((span.a + span.b) / 2))));
      }
    };
    // In a heavy first tick the envelope stays what it is, if the curve can begin with it.
    if (!slopes || at >= off || (at === 0 && heavy[0])) line(R);
    if (!best && slopes && at < off) for (let r = 0; r < 15; r++) line(r);
    if (!best) best = { r: R, l: Math.max(0, Math.min(127, target[at] >= 127 ? 127 : Math.round(target[at] - E / TL_DB))) };
    if (best.r !== R) cmds.push([at, 'R', best.r]);
    if (best.l !== tl) cmds.push([at, 'L', best.l]);
    const stuck = best.r === R && best.l === tl;
    R = best.r; tl = best.l;
    if (stuck || !fit(R, at, E, tl)) { if (at < off && R) E += slopes(at)[R] * len[at]; at++; }     // (as near as it gets)
  }
  return { cmds, R, tl };
}

// ---------- a note's pitch ----------
// target[k]: oct << 10 | F-number (oct + 8); now: what the registers hold; lfo: may the LFO be used.
// -> [[tick, 'P', oct << 10 | fn] | [tick, 'V', speed << 3 | depth] | [tick, 'S']]  (S: the LFO begins)
const regs = (p) => [((p >> 10) - 8 & 15) << 4 | p >> 7 & 7, p & 127];
const pitchCost = (a, b) => { const x = regs(a), y = regs(b); return (x[0] !== y[0] ? 1 : 0) + (x[1] !== y[1] ? 1 : 0); };
function drawPitch(n, len, target, now, lfo, tol, heavy) {
  const mid = new Float64Array(n + 1), begin = new Float64Array(n + 1);      // samples from the note's start: a tick's middle, its start
  for (let k = 0; k < n; k++) { mid[k] = begin[k] + len[k] * RATE / 2; begin[k + 1] = begin[k] + len[k] * RATE; }
  const y = Float64Array.from(target, (p) => centsOf((p >> 10) - 8, p & 1023)), cmds = [];
  let speed = 0, depth = 0, start = -1, at = 0, waited = 0;
  const cents = (p, k, s, d, from) => {
    if (!d) return centsOf((p >> 10) - 8, p & 1023);
    const fn = p & 1023, step = Math.floor((mid[k] - begin[from]) * LFO_STEP[s] / 4096) & 63;
    return centsOf((p >> 10) - 8, fn + LFO_ADD[d | (fn >> 9) << 3][step]);
  };
  const limit = (d) => (d ? Math.min(tol.lfoMost, tol.lfoCents + LFO_CENTS[d] * tol.lfoPart) : tol.cents);
  const reach = (p, s, d, from, a) => { const e = limit(d); let k = a; while (k < n && Math.abs(cents(p, k, s, d, from) - y[k]) <= e) k++; return k - a; };
  // The pitch the longest line from a on has: { ticks, p }.
  const centre = (s, d, from, a) => {
    const e = limit(d), held = new Map();
    let lo = -1e9, hi = 1e9, k = a;
    for (; k < n; k++) {
      const add = d ? cents(target[a], k, s, d, from) - y[a] : 0, p = Math.max(lo, y[k] - add - e), q = Math.min(hi, y[k] - add + e);
      if (p > q) break;
      lo = p; hi = q;
      if (!d) held.set(target[k], (held.get(target[k]) || 0) + 1);
    }
    let pick = -1, long = 0;
    for (const [p, c] of held) { const v = centsOf((p >> 10) - 8, p & 1023); if (c > long && v >= lo && v <= hi) { long = c; pick = p; } }
    if (pick < 0) {
      const mid = (lo + hi) / 2, oct = target[a] >> 10, fn = Math.round(1024 * (2 ** (mid / 1200 - (oct - 8)) - 1));
      pick = fn >= 0 && fn < 1024 ? oct << 10 | fn : target[a];
    }
    return { ticks: reach(pick, s, d, from, a), p: pick };
  };
  for (;;) {
    const same = reach(now, speed, depth, start, at);
    at += same;
    if (at >= n) break;
    if (same) waited = 0;
    if (at && heavy[at] && waited < WAIT && Math.abs(cents(now, at, speed, depth, start) - y[at]) < tol.waitCents) { at++; waited++; continue; }
    waited = 0;
    let best = null;
    const offer = (ticks, cost, p, s, d, from) => { if (ticks && (!best || ticks / cost > best.v)) best = { v: ticks / cost, p, s, d, from }; };
    const look = (s, d, from, cost) => {
      if (cost) offer(reach(now, s, d, from, at), cost, now, s, d, from);
      const c = centre(s, d, from, at);
      offer(c.ticks, cost + pitchCost(now, c.p), c.p, s, d, from);
    };
    look(speed, 0, start, depth ? 1 : 0);
    if (lfo && at) {
      if (start >= 0) for (let d = 1; d < 8; d++) look(speed, d, start, d === depth ? 0 : 1);
      for (let s = 1; s < 8; s++) for (let d = 1; d < 8; d++) look(s, d, at, (start < 0 ? 1 : 2) + (s === speed && d === depth ? 0 : 1));
    }
    if (!best) best = { p: target[at], s: speed, d: 0, from: start };
    if (best.s !== speed || best.d !== depth) cmds.push([at, 'V', best.s << 3 | best.d]);
    if (best.from !== start) cmds.push([at, 'S', start < 0 ? 0 : 1]);
    if (best.p !== now) cmds.push([at, 'P', best.p]);
    now = best.p; speed = best.s; depth = best.d; start = best.from;
  }
  return { cmds, now, vib: speed << 3 | depth, used: start >= 0 };
}

// ---------- the song ----------
const WAVE = 2;
// The song's wave channels as notes, a list a channel. heads: the headers of the waves from 384 on.
function notesIn({ ticks, end }, heads, reg, div) {
  const steps = new Uint16Array(end), periods = new Uint16Array(end);
  for (let t = 0; t < end; t++) {
    if (ticks[t].f4 >= 0) { reg = ticks[t].f4 & 255; div = ticks[t].f4 >> 8; }
    steps[t] = (256 - reg) * div;      // a tick's length in steps of the timer, and its interrupts'
    periods[t] = 256 - reg;
  }
  // what the writes of a tick do to a channel, one list a channel
  const own = Array.from({ length: 24 }, () => new Map());
  ticks.forEach((x, t) => x.w.forEach((w) => {
    const r = w >> 8 & 255;
    if (w >> 16 !== WAVE || r < 8 || r >= 0xf8) return;
    const c = (r - 8) % 24;
    if (!own[c].has(t)) own[c].set(t, []);
    own[c].get(t).push([r - c, w & 255]);
  }));
  const loads = (wave) => { const h = wave >= 384 ? heads?.subarray((wave - 384) * 12, (wave - 384) * 12 + 12) : null; return h?.some((v) => v) ? [...h.subarray(7)] : [-1, -1, -1, -1, -1]; };
  const ENV = [0x80, 0x98, 0xb0, 0xc8, 0xe0];
  const notesOf = own.map((mine) => {
    if (!mine.size) return [];
    // The registers after each tick in which they are written, and the key ons and offs.
    const o = { 8: 0, 0x20: 0, 0x38: 0, 0x50: 0, 0x68: 0, 0x80: -1, 0x98: -1, 0xb0: -1, 0xc8: -1, 0xe0: -1 }, notes = [], at = [...mine.keys()].sort((a, b) => a - b);
    let note = null;
    const open = (t) => { if (note) note.to = t; note = { from: t, to: end, off: -1, writes: [], odd: false }; notes.push(note); };
    open(0);
    notes[0].raw = true;
    for (const t of at) {
      const list = mine.get(t);
      let key = o[0x68] & 0x80, began = false;
      for (const [r, v] of list) if (r === 0x68) { if (v & 0x80 && !key) began = true; key = v & 0x80; }
      if (began) { open(t); if (!key) note.raw = true; }
      const was = o[0x68] & 0x80, seen = new Set();
      for (const [r, v] of list) {
        if (r !== 0x68 && seen.has(r)) note.odd = true;
        seen.add(r);
        o[r] = v;
        if (r === 8) { const e = loads(v | (o[0x20] & 1) << 8); ENV.forEach((g, i) => { o[g] = e[i]; }); if (!began) note.odd = true; }
        if (!began && ENV.includes(r)) note.odd = true;
        if (r === 0x68 && v & 0x60) note.odd = true;
      }
      if (!began && was && !key && note.off < 0) note.off = t;
      note.writes.push([t, { ...o }]);
    }
    return notes;
  });
  return { steps, periods, own, loads, notesOf };
}

// The song with its wave channels' curves drawn again.
// heavy: the ticks in which curves are to write nothing; known: notes drawn before.
// keep: notes that stay as the song has them ('channel:tick').
async function draw(song, { steps, own, loads, notesOf }, tol, heavy, known, keep, pause) {
  const { ticks, loop, end } = song, cmds = Array.from({ length: end }, () => null);
  const stats = { notes: 0, drawn: 0, lfo: 0 };
  const hard = new Uint32Array(end + 1);
  for (let t = 0; t < end; t++) hard[t + 1] = hard[t] + heavy[t];
  const spans = Array.from({ length: 24 }, () => []);      // [a note's tick, the one of the note before]
  for (let c = 0; c < 24; c++) {
    if (!own[c].size) continue;
    await pause?.(c / 24);
    // What the registers of the new stream hold, and the original's.
    const now = { 0x20: 0, 0x38: 0, 0x50: 0, 0x80: -1, 0xb0: -1 };
    const put = (t, reg, value, first = false) => { const x = cmds[t] ||= new Map(); if (!x.has(c)) x.set(c, []); const l = x.get(c); if (first) l.unshift([reg, value]); else l.push([reg, value]); };
    let before = null;
    for (const note of notesOf[c]) {
      const { from, to, writes } = note, first = writes[0]?.[1];
      if (keep.has(c + ':' + from)) note.raw = true;
      spans[c].push([from, before]); before = from;
      if (loop >= 0 && (to >= end || from <= loop && to > loop)) note.raw = true;
      if (!writes.length) continue;
      stats.notes++;
      const has08 = own[c].get(writes[0][0]).some(([r]) => r === 8), song = own[c].get(writes[0][0]);
      const header = has08 ? loads(first[8] | (first[0x20] & 1) << 8) : null;
      if (header) { now[0x80] = header[0]; now[0xb0] = header[2]; }
      for (const [r, v] of song) if (r === 0x80 || r === 0xb0) now[r] = v;      // (the song's own stay where they are)
      let plan = null;
      // (drawn before, from the same registers and with the same heavy ticks: those only grow in number)
      const id = c + ':' + from, now0 = Object.values(now).join() + ',' + (hard[Math.min(to, end)] - hard[from]), was = known.get(id);
      if (!note.raw && was?.now0 === now0) plan = was.plan;
      else if (!note.raw && writes[0][0] === from) {
        const all = to - from, R0 = first[0xb0];
        const free = !note.odd && first[0x98] >> 4 === 15 && R0 >= 0 && R0 >> 4 === 0 && (R0 & 15) === 0 && !writes.some(([, r]) => r[0x38] & 8);
        const vib = !note.odd && first[0x80] >= 0 && !(first[0x80] & 7) && first[0xe0] >= 0 && !(first[0xe0] & 7);
        const level = new Uint8Array(all), pitch = new Int32Array(all), len = new Float64Array(all);
        let w = 0;
        for (let k = 0; k < all; k++) {
          while (w + 1 < writes.length && writes[w + 1][0] <= from + k) w++;
          const r = writes[w][1];
          level[k] = r[0x50] >> 1; pitch[k] = octOf(r[0x38]) + 8 << 10 | (r[0x38] & 7) << 7 | r[0x20] >> 1;
          len[k] = steps[from + k] / CLOCK;
        }
        const rc = first[0xc8] >> 4, off = note.off < 0 ? all : note.off - from;
        // After the key off, until the release is over (60 dB); what follows is not heard.
        let heard = all;
        if (note.off >= 0 && first[0xc8] >= 0 && !note.odd) {
          let fall = 0, k = off;
          for (; k < all && fall < 60; k++) fall += slopeOf(first[0xc8] & 15, rc, (pitch[k] >> 10) - 8, pitch[k] & 1023) * len[k];
          heard = Math.min(all, k);
        }
        const memo = new Map();
        const slopes = free && rc >= 0 ? (k) => { const key = rc === 15 ? 0 : (pitch[k] >> 9); let s = memo.get(key); if (!s) memo.set(key, s = Array.from({ length: 16 }, (_, r) => slopeOf(r, rc, (pitch[k] >> 10) - 8, pitch[k] & 1023))); return s; } : null;
        const held = octOf(now[0x38]) + 8 << 10 | (now[0x38] & 7) << 7 | now[0x20] >> 1;
        // (where the envelope or the LFO is not free, theirs must be as the song has it)
        const r0 = slopes ? now[0xb0] & 15 : 0;
        const R = !slopes || now[0xb0] >= 0 && !(now[0xb0] >> 4) ? r0 : -1, tl = now[0x50] >> 1;
        // (the same note again is drawn the same)
        const same = [heard, off, R, tl, held, vib, slopes ? rc : -1, digest(heard, level, pitch, steps.subarray(from), heavy.subarray(from))].join('|');
        let both = known.get(same);
        if (!both) known.set(same, both = { v: drawVolume(heard, len, level, off, slopes, R, tl, tol, heavy.subarray(from, from + heard)), p: drawPitch(heard, len, pitch, held, vib, tol, heavy.subarray(from, from + heard)) });
        const { v, p } = both;
        const old = writes.reduce((m, [t]) => m + own[c].get(t).filter(([r]) => r === 0x50 || r === 0x38 || r === 0x20).length, 0);
        const size = v.cmds.length + p.cmds.reduce((m, [, k, x]) => m + (k === 'S' ? 1 + x : k === 'P' ? 1.1 : 1), 0);
        if (size < old) plan = { v, p, env: !!slopes, vib };
        known.set(id, { now0, plan });
      }
      const settle = (reg, value, t) => { if (now[reg] !== value && value >= 0) { put(t, reg, value); now[reg] = value; } };
      const bit = (r) => r[0x20] & 1;
      if (!plan) {
        // as the song has it, from registers as the song has them
        writes.forEach(([t, r], i) => {
          if (i === 0) { settle(0xb0, r[0xb0], t); settle(0x80, r[0x80], t); settle(0x50, r[0x50], t); }
          for (const g of [0x38, 0x20, 0x50]) settle(g, r[g], t);
          for (const [g, v] of own[c].get(t)) { if (g === 0x80 || g === 0xb0) now[g] = v; }
        });
        continue;
      }
      stats.drawn++;
      if (plan.p.used) stats.lfo++;
      const ld = first[0x50] & 1, prvb = first[0x38] & 8;
      if (!plan.env) settle(0xb0, first[0xb0], from);
      if (now[0x80] !== first[0x80] && (now[0x80] & 7 || !plan.vib)) settle(0x80, first[0x80], from);
      let begins = -1;       // the tick in which the LFO begins
      const list = [...plan.p.cmds, ...plan.v.cmds].sort((a, b) => a[0] - b[0]);
      let wave = first[0x20] & 1;
      if ((now[0x20] & 1) !== wave) { put(from, 0x20, now[0x20] & 0xfe | wave, true); now[0x20] = now[0x20] & 0xfe | wave; }
      for (const [k, what, x] of list) {
        const t = from + k;
        if (what === 'R') settle(0xb0, x, t);
        else if (what === 'L') settle(0x50, x << 1 | ld, t);
        else if (what === 'P') { const [a, b] = regs(x); settle(0x38, a | prvb, t); settle(0x20, b << 1 | wave, t); }
        else if (what === 'V') settle(0x80, x, t);
        else { put(t, 'S', x); if (begins < 0) begins = t; }
      }
      // the LFO is held until it begins
      for (const [t, r] of writes) if (t < begins && r[0x68] & 0x80) put(t, 'H', 0x20);
    }
  }
  // ---- each tick's writes: in the places the song has them; what it does not have goes before the key on
  const key = new Uint8Array(24), last = new Uint8Array(24), out = ticks.map((x, t) => {
    const mine = cmds[t], w = [], done = new Set();
    const list = (c) => mine?.get(c) || [];
    const isKeyOn = (v, c) => v & 0x80 && !key[c];
    const rest = (c) => {
      if (done.has(c)) return;
      done.add(c);
      for (const [r, v] of list(c)) {
        if (r === 'H') continue;
        if (r === 'S') { const k = last[c] & 0xdf; if (v) w.push(WAVE << 16 | 0x68 + c << 8 | k | 0x20); w.push(WAVE << 16 | 0x68 + c << 8 | k); last[c] = k; }
        else if (!sent.has(r + c)) w.push(WAVE << 16 | r + c << 8 | v);
      }
    };
    const sent = new Set();
    let tail = -1;
    for (const z of x.w) {
      const r = z >> 8 & 255;
      if (z >> 16 !== WAVE || r < 8 || r >= 0xf8) { w.push(z); continue; }
      const c = (r - 8) % 24, g = r - c;
      if (g === 0x20 || g === 0x38 || g === 0x50) {
        const cmd = list(c).filter(([q]) => q === g).at(-1);
        if (cmd && !sent.has(r)) { w.push(WAVE << 16 | r << 8 | cmd[1]); sent.add(r); }
      } else if (g === 0x68) {
        const hold = list(c).some(([q]) => q === 'H') ? 0x20 : 0, v = z & 255 | hold;
        if (isKeyOn(v, c)) rest(c);
        last[c] = v; key[c] = v & 0x80;
        w.push(z & 0xffff00 | v);
      } else w.push(z);
      tail = w.length;
    }
    if (mine) {
      const after = w.splice(tail < 0 ? w.length : tail);
      for (const c of mine.keys()) rest(c);
      w.push(...after);
    }
    return { w, f4: x.f4, f6: x.f6 };
  });
  return { song: { ticks: out, loop, end, tail: song.tail }, stats, spans, cmds };
}

// always: the drawn song even when it is not smaller (for tests).
// pause(done): awaited between the channels, so that the page can go on.
// A compiled MUB -> { mub, before, after: bytes of the stream, notes, drawn, lfo }, or null when it is
// no OPL4 stream or does not become smaller.
export async function leanMub(mub, { tol = TOL, pause, always = false } = {}) {
  mub = mub instanceof Uint8Array ? mub : new Uint8Array(mub);
  const id = String.fromCharCode(...mub.subarray(0, 8));
  if (id !== 'msPs0101' && id !== 'msPs0102') return null;
  const v = new DataView(mub.buffer, mub.byteOffset, mub.byteLength), u32 = (a) => v.getUint32(a, true);
  const at = u32(0x18), size = u32(0x1c), sampleAt = u32(0x20), samples = u32(0x24), loop = u32(0x10);
  const song = readStream(mub.subarray(at, at + size), u32(0x0c), loop === 0xffffffff ? -1 : loop);
  const heads = sampleAt && samples >= 1536 ? mub.subarray(sampleAt, sampleAt + 1536) : null, heavy = new Uint8Array(song.end), known = new Map();
  let drawn;
  const keep = new Set();
  const notes = notesIn(song, heads, mub[0x0a], mub[0x0b]);
  const part = (x) => Math.max(Math.min(limit, LIGHT), x * limit);
  let limit;
  for (let pass = 0; ; pass++) {
    drawn = await draw(song, notes, tol, heavy, known, keep, pause && ((done) => pause(Math.min(1, (pass + done) / PASSES))));
    let more = false;
    const share = (w, t) => costOf(w) / (STEP_T * notes.periods[t]);
    limit ??= song.ticks.reduce((m, x, t) => (t && t < song.end ? Math.max(m, share(x.w, t)) : m), 0);
    drawn.song.ticks.forEach((x, t) => {
      const cost = costOf(x.w);
      if (!t || share(x.w, t) <= part(HEAVY)) return;
      if (!heavy[t] && pass < PASSES - 1) { heavy[t] = 1; more = true; }
      if (pass < PASSES - 1 || share(x.w, t) <= part(NEAR) || cost <= costOf(song.ticks[t].w)) return;
      // Still heavier than the song has it: the notes that write here, and the ones before them, stay as they are.
      for (const c of new Set([...drawn.cmds[t]?.keys() || [], ...song.ticks[t].w.filter((z) => z >> 16 === WAVE && (z >> 8 & 255) >= 8 && (z >> 8 & 255) < 0xf8).map((z) => ((z >> 8 & 255) - 8) % 24)])) {
        const [from, before] = drawn.spans[c].findLast(([a]) => a <= t) || [];
        for (const k of [from, before]) if (k != null && !keep.has(c + ':' + k)) { keep.add(c + ':' + k); more = true; }
      }
    });
    if (!more && pass < PASSES - 1) { pass = PASSES - 2; continue; }
    if (!more) break;
  }
  await pause?.(1);
  // Near the song's heaviest tick the references' own time counts too.
  const made = writeStream(drawn.song, (t) => t > 0 && costOf(drawn.song.ticks[t].w) + REFERENCE_T > limit * STEP_T * notes.periods[t]);
  if (made.bytes.length >= size && !always) return null;
  const out = new Uint8Array(mub.length - size + made.bytes.length), w = new DataView(out.buffer);
  out.set(mub.subarray(0, at)); out.set(made.bytes, at); out.set(mub.subarray(at + size), at + made.bytes.length);
  w.setUint32(0x1c, made.bytes.length, true);
  for (const p of [0x20, 0x28, 0x38]) if (u32(p) >= at + size) w.setUint32(p, u32(p) + made.bytes.length - size, true);
  out[0x14] = made.back >= 0 ? made.back / SEG | 0 : 0;
  out[0x15] = Math.ceil(made.bytes.length / SEG);
  w.setUint16(0x16, made.back >= 0 ? made.back % SEG : 0, true);
  w.setUint16(0x30, Math.min(65535, made.most), true); w.setUint16(0x32, Math.min(65535, drawn.song.ticks[0].w.length), true);
  out[0x34] = made.deepest;
  return { mub: out, before: size, after: made.bytes.length, ...drawn.stats };
}
export const _test = { readStream, writeStream, costOf, STEP_T };
