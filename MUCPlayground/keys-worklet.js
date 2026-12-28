// The keyboard's synthesizer (keys mode): a few voices played live, in their own low-latency
// AudioContext. Not the chips' emulation: a sketch to try notes with.
//   fm     four OPN operators (phase modulation, OP1 feedback), each following its
//          envelope (AR D1R D1L D2R RR with TL, key scaling) the way fm-preview.js draws it
//   wave   a 32-step wave table (SCC, or the SSG's square), held while the key is down
//   opl    two or four OPL operators (an OP3 row's voice): their eight wave forms, the
//          algorithms of opl-voice.js, and the envelope read as the OPN one above (the same
//          rate steps and 0.75 dB levels); no tremolo or vibrato
//   sample a wave sample (a WAV row's #opl4wav instrument) at the note's rate, with its loop
//   sine   a plain sine
//   noise  a short burst of noise (rhythm parts)
// Messages: { type: 'on', id, freq, inst }, { type: 'off', id }, { type: 'allOff' },
// { type: 'gain', value }, { type: 'sample', key, data } (a sample's Int16Array, sent once;
// inst: { kind: 'sample', key, rate, loopStart, loopEnd, gain }).

import { ALGS, envelope } from './fm-preview.js?h=ce1d503c0d';

// The OPL algorithms, as in opl-voice.js (not imported: that module needs TextEncoder, which
// an audio worklet does not have, and the worklet would not load).
const OPL_ALGS = {
  2: [{ edges: [[0, 1]], out: [1] }, { edges: [], out: [0, 1] }],
  4: [{ edges: [[0, 1], [1, 2], [2, 3]], out: [3] }, { edges: [[1, 2], [2, 3]], out: [0, 3] },
    { edges: [[0, 1], [2, 3]], out: [1, 3] }, { edges: [[1, 2]], out: [0, 2, 3] }],
};

const OPL_MUL = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];
const OPL_KSL = [0, 3, 1.5, 6];  // dB an octave (the register's values 1 and 2 are that way round)
// An OPL operator's wave form at phase p (in turns).
function oplWave(ws, p) {
  p -= Math.floor(p);
  switch (ws) {
    case 1: return p < 0.5 ? Math.sin(2 * Math.PI * p) : 0;
    case 2: return Math.abs(Math.sin(2 * Math.PI * p));
    case 3: return p % 0.5 < 0.25 ? Math.abs(Math.sin(2 * Math.PI * p)) : 0;
    case 4: return p < 0.5 ? Math.sin(4 * Math.PI * p) : 0;
    case 5: return p < 0.5 ? Math.abs(Math.sin(4 * Math.PI * p)) : 0;
    case 6: return p < 0.5 ? 1 : -1;
    case 7: return p < 0.5 ? 2 ** (-32 * p) : -(2 ** (-32 * (1 - p)));
    default: return Math.sin(2 * Math.PI * p);
  }
}

const MAX_VOICES = 12;
const STEP = 32;                 // envelope levels are worked out every STEP samples
const RELEASE = 0.12;            // seconds, for wave / sine

class KeysSynth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = [];
    this.gain = 0.3;
    this.samples = new Map();
    this.port.onmessage = (e) => this.message(e.data);
  }

  message(m) {
    if (m.type === 'on') {
      const v = { id: m.id, freq: m.freq, inst: m.inst, t: 0, off: Infinity, phase: [0, 0, 0, 0], p1: 0, p2: 0, amp: [0, 0, 0, 0], next: [0, 0, 0, 0] };
      if (m.inst.kind === 'fm') {
        const alg = ALGS[m.inst.voice.alg] || ALGS[0];
        v.alg = alg;
        v.into = [[], [], [], []];
        for (const [a, b] of alg.edges) v.into[b].push(a);
        // Key scaling: the note's key code (block and top F-number bits), shifted by KS.
        const kc = Math.max(0, Math.min(31, Math.round(4 * Math.log2(m.freq / 16.35) + 1)));
        v.rks = m.inst.voice.ops.map((o) => kc >> (3 - (o.KS | 0)));
        v.mul = m.inst.voice.ops.map((o) => (o.ML ? o.ML : 0.5));
        v.ops = m.inst.voice.ops;
      } else if (m.inst.kind === 'opl') {
        const vo = m.inst.voice, n = vo.ops === 4 ? 4 : 2;
        const alg = OPL_ALGS[n][vo.alg & (n === 4 ? 3 : 1)];
        v.alg = alg;
        v.into = [[], [], [], []];
        for (const [a, b] of alg.edges) v.into[b].push(a);
        const kc = Math.max(0, Math.min(31, Math.round(4 * Math.log2(m.freq / 16.35) + 1)));
        const oct = Math.max(0, Math.log2(m.freq / 65.4));
        v.rks = vo.op.slice(0, n).map((o) => (o.KSR ? kc >> 1 : kc >> 3));
        v.mul = vo.op.slice(0, n).map((o) => OPL_MUL[o.ML & 15]);
        v.ws = vo.op.slice(0, n).map((o) => o.WS & 7);
        // the OPL envelope as the OPN one: rates in the OPN's steps, the sustain a hold (EGT) or the release rate
        v.ops = vo.op.slice(0, n).map((o) => ({ AR: o.AR >= 15 ? 31 : 2 * o.AR, D1R: 2 * o.DR, D2R: o.EGT ? 0 : 2 * o.RR, RR: o.RR, D1L: o.SL,
          TL: Math.min(127, o.TL + Math.round(OPL_KSL[o.KSL & 3] * oct / 0.75)) }));
        v.fb = vo.fb | 0;
        v.inst = { kind: 'fm' };
        v.opl = true;
      } else if (m.inst.kind === 'sample') {
        v.data = this.samples.get(m.inst.key);
        if (!v.data || !v.data.length) return;
        v.pos = 0;
        v.att = 0; v.stage = 0;          // the envelope (inst.env): dB below full, 0 attack 1 decay to DL 2 decay
      }
      this.voices.push(v);
      if (this.voices.length > MAX_VOICES) this.voices.shift();
    } else if (m.type === 'off') {
      for (const v of this.voices) if (v.id === m.id && v.off === Infinity) v.off = v.t;
    } else if (m.type === 'allOff') {
      for (const v of this.voices) if (v.off === Infinity) v.off = v.t;
    } else if (m.type === 'gain') {
      this.gain = m.value;
    } else if (m.type === 'sample') {
      this.samples.set(m.key, m.data);
    }
  }

  // Attenuation of every operator at time t, as linear levels; also whether all carriers
  // have died away after key off.
  levels(v, t, into) {
    let silent = true;
    const ops = v.ops;
    for (let k = 0; k < ops.length; k++) {
      const db = envelope(ops[k], t, v.off, v.rks[k]);
      into[k] = 10 ** (-db / 20);
      if (v.alg.out.includes(k) && db < 90) silent = false;
    }
    return silent && t > v.off;
  }

  renderFm(v, out, n, dt) {
    const fb = v.opl ? v.fb : v.inst.voice.fb | 0;
    const o = [0, 0, 0, 0], count = v.ops.length;
    let done = false;
    for (let s = 0; s < n; s++) {
      if (s % STEP === 0) {
        done = this.levels(v, v.t, v.amp);
        this.levels(v, v.t + STEP * dt, v.next);
      }
      const f = (s % STEP) / STEP;
      for (let k = 0; k < count; k++) {
        let mod = 0;
        if (k === 0 && fb) mod = 2 * Math.PI * (v.p1 + v.p2) * 2 ** (fb - 7);
        for (const m of v.into[k]) mod += 8 * Math.PI * o[m];
        const level = v.amp[k] + (v.next[k] - v.amp[k]) * f;
        o[k] = level * (v.opl ? oplWave(v.ws[k], v.phase[k] + mod / (2 * Math.PI)) : Math.sin(2 * Math.PI * v.phase[k] + mod));
        v.phase[k] = (v.phase[k] + v.freq * v.mul[k] * dt) % 1;
      }
      v.p2 = v.p1; v.p1 = o[0];
      let sum = 0;
      for (const k of v.alg.out) sum += o[k];
      out[s] += sum / Math.sqrt(v.alg.out.length);
      v.t += dt;
    }
    return done;
  }

  // A wave sample at inst.rate samples a second, between two samples in a line; with a loop it
  // goes on until the key's release has faded, without one it ends with its data.
  // inst.env (a WAV instrument's AR D1R DL D2R RR) shapes the level as a sketch of the wave
  // part's envelope: the attack a straight rise, then down to DL (3 dB a step) at D1R, on at D2R,
  // and after the key at RR. A rate of 15 is at once and 0 holds; between them the time halves
  // with each step (the OPL family's times: 39.28 s through 96 dB at rate 1, 2.826 s for an
  // attack; rate correction is left out). inst.lfoHz with inst.vibCents and inst.amDb: the LFO
  // on the pitch and on the level, as a sine. Without inst.env the sample plays at its level
  // and fades when the key is let go.
  renderSample(v, out, n, dt) {
    const inst = v.inst, d = v.data, step = inst.rate * dt, env = inst.env;
    const loop = inst.loopStart >= 0 && inst.loopEnd > inst.loopStart && inst.loopEnd <= d.length;
    const end = loop ? inst.loopEnd : d.length, gain = (inst.gain ?? 1) * 0.7 / 32768;
    const fall = (r) => (r <= 0 ? 0 : r >= 15 ? 96 / 0.002 : 96 / (39.28 * 2 ** (1 - r)));      // dB a second
    const rise = env ? (env.AR <= 0 ? Infinity : env.AR >= 15 ? 0.001 : 2.826 * 2 ** (1 - env.AR)) : 0;
    const dl = env ? (env.DL >= 15 ? 96 : env.DL * 3) : 0;
    const lfo = inst.lfoHz > 0 && (inst.vibCents > 0 || inst.amDb > 0);
    for (let s = 0; s < n; s++) {
      if (v.pos >= end) {
        if (!loop) return true;
        v.pos = inst.loopStart + (v.pos - end) % (end - inst.loopStart);
      }
      const i = Math.floor(v.pos), f = v.pos - i;
      const a = d[i], b = i + 1 < end ? d[i + 1] : loop ? d[inst.loopStart] : 0;
      let level, bend = 1;
      if (env) {
        const held = v.t <= v.off;
        if (!held) {
          // (let go while it rises: the release starts from where the attack had come to)
          if (v.stage === 0) { v.att = rise === Infinity ? 96 : -20 * Math.log10(Math.max(1e-5, Math.min(1, v.off / rise))); v.stage = 3; }
          v.att += fall(env.RR) * dt + (env.RR <= 0 && v.t > v.off + 4 ? 96 : 0);     // (RR 0 holds: the keys let go of it after 4 s)
        }
        else if (v.stage === 0) { if (v.t >= rise) v.stage = 1; }
        else if (v.stage === 1) { v.att += fall(env.D1R) * dt; if (v.att >= dl) { v.att = dl; v.stage = 2; } }
        else v.att += fall(env.D2R) * dt;
        if (v.att >= 96) return true;
        level = 10 ** (-v.att / 20) * (v.stage === 0 ? (rise === Infinity ? 0 : Math.min(1, v.t / rise)) : 1);
        if (lfo) {
          const w = Math.sin(2 * Math.PI * inst.lfoHz * v.t);
          if (inst.vibCents > 0) bend = 2 ** (inst.vibCents * w / 1200);
          if (inst.amDb > 0) level *= 10 ** (-inst.amDb * (1 - w) / 2 / 20);
        }
      } else {
        level = Math.min(1, v.t / 0.002);
        if (v.t > v.off) level *= Math.max(0, 1 - (v.t - v.off) / RELEASE);
      }
      out[s] += (a + (b - a) * f) * gain * level;
      v.pos += step * bend;
      v.t += dt;
    }
    return env ? false : v.t > v.off + RELEASE;
  }

  renderSimple(v, out, n, dt) {
    const inst = v.inst;
    for (let s = 0; s < n; s++) {
      let level;
      if (inst.kind === 'noise') level = Math.exp(-v.t / 0.07) * (v.t < 0.002 ? v.t / 0.002 : 1);
      else {
        level = Math.min(1, v.t / 0.003);
        if (v.t > v.off) level *= Math.max(0, 1 - (v.t - v.off) / RELEASE);
      }
      let x;
      if (inst.kind === 'wave') x = inst.table[Math.floor(v.phase[0] * inst.table.length) % inst.table.length];
      else if (inst.kind === 'noise') x = Math.random() * 2 - 1;
      else x = Math.sin(2 * Math.PI * v.phase[0]);
      out[s] += x * level * 0.7;
      v.phase[0] = (v.phase[0] + v.freq * dt) % 1;
      v.t += dt;
    }
    if (inst.kind === 'noise') return v.t > 0.5;
    return v.t > v.off + RELEASE;
  }

  process(inputs, outputs) {
    const left = outputs[0][0], right = outputs[0][1];
    const n = left.length, dt = 1 / sampleRate;
    left.fill(0);
    this.voices = this.voices.filter((v) => !(v.inst.kind === 'fm' ? this.renderFm(v, left, n, dt) : v.inst.kind === 'sample' ? this.renderSample(v, left, n, dt) : this.renderSimple(v, left, n, dt)));
    for (let s = 0; s < n; s++) left[s] = Math.max(-1, Math.min(1, left[s] * this.gain));
    if (right) right.set(left);
    return true;
  }
}

registerProcessor('keys-synth', KeysSynth);
