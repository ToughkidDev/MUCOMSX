// The keys' synthesizer (keys-worklet.js) run outside a browser: an OPL voice and a wave
// sample must sound at the note's pitch and end after the key is let go.
//   node src/keys-synth.mjs
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { newVoice } from '../opl-voice.js';

const RATE = 48000;
let Synth = null;
globalThis.sampleRate = RATE;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = {}; } };
globalThis.registerProcessor = (name, c) => { Synth = c; };
await import(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'keys-worklet.js'));

// Plays the messages; at `off` seconds the key is let go. -> Float32Array of `seconds`.
function play(messages, seconds, off) {
  const s = new Synth();
  for (const m of messages) s.port.onmessage({ data: m });
  s.port.onmessage({ data: { type: 'gain', value: 0.3 } });
  const out = new Float32Array(Math.ceil(seconds * RATE / 128) * 128);
  let sent = false;
  for (let at = 0; at < out.length; at += 128) {
    if (!sent && at / RATE >= off) { s.port.onmessage({ data: { type: 'off', id: 1 } }); sent = true; }
    const left = new Float32Array(128), right = new Float32Array(128);
    s.process([], [[left, right]]);
    out.set(left, at);
  }
  return { out, voices: s.voices.length };
}
// The pitch of a stretch, from its autocorrelation.
function pitch(x, from, to) {
  const a = Float64Array.from(x.subarray(Math.round(from * RATE), Math.round(to * RATE)));
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  for (let i = 0; i < a.length; i++) a[i] -= mean;
  const n = a.length - 1200;
  const c = (l) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * a[i + l]; return s; };
  // the first peak as high as the highest, after the fall from lag 0
  const all = Array.from({ length: 1200 }, (_, l) => c(l));
  let l0 = 1;
  while (l0 < 1199 && all[l0] > 0) l0++;
  const top = Math.max(...all.slice(l0));
  let lag = l0;
  while (lag < 1198 && !(all[lag] >= 0.98 * top && all[lag] >= all[lag - 1] && all[lag] >= all[lag + 1])) lag++;
  // between the lags, by a parabola through the peak
  const y0 = c(lag - 1), y1 = c(lag), y2 = c(lag + 1);
  return RATE / (lag + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2));
}
const rms = (x, from, to) => { const a = x.subarray(Math.round(from * RATE), Math.round(to * RATE)); return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length); };
const cents = (f, want) => 1200 * Math.log2(f / want);

let failed = 0;
const check = (name, ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + text); if (!ok) failed++; };

// OPL voices: Furnace's default 2-operator voice, a 4-operator one, and each wave form on a lone carrier.
const quick = (v) => { for (const o of v.op) o.RR = 15; return v; };       // (Furnace's default releases slowly)
for (const [name, voice, want = 220] of [['2 operators', quick(newVoice(2))], ['4 operators', quick(newVoice(4))],
  // (wave forms 2 and 3 repeat every half period, as the chip's do: an octave up)
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((ws) => { const v = quick(newVoice(2)); v.alg = 1; v.op[0].TL = 63; v.op[1].WS = ws; return [`wave form ${ws}`, v, ws === 2 || ws === 3 ? 440 : 220]; }),
  // no decay and no sustain level to fall to: the voice holds
  ['held voice (DR 0, SL 0)', (() => { const v = quick(newVoice(2)); for (const o of v.op) { o.DR = 0; o.SL = 0; } return v; })()]]) {
  const r = play([{ type: 'on', id: 1, freq: 220, inst: { kind: 'opl', voice } }], 1.5, 0.5);
  const f = pitch(r.out, 0.1, 0.4);
  const c = cents(f, want);
  check('OPL ' + name, Math.abs(c) < 3 && rms(r.out, 0.1, 0.4) > 0.01 && rms(r.out, 1.3, 1.5) < 1e-4 && r.voices === 0,
    `${f.toFixed(2)} Hz (${c.toFixed(1)} cents), level ${rms(r.out, 0.1, 0.4).toFixed(3)}, after the release ${rms(r.out, 1.3, 1.5).toExponential(1)}, voices left ${r.voices}`);
}
// A looped sample: one 64-sample sine cycle, played at 14080 samples a second = 220 Hz.
{
  const data = Int16Array.from({ length: 640 }, (_, i) => Math.round(20000 * Math.sin(2 * Math.PI * i / 64)));
  const r = play([{ type: 'sample', key: 1, data }, { type: 'on', id: 1, freq: 0, inst: { kind: 'sample', key: 1, rate: 14080, loopStart: 576, loopEnd: 640, gain: 1 } }], 1, 0.5);
  const f = pitch(r.out, 0.1, 0.4), c = cents(f, 220);
  check('looped sample', Math.abs(c) < 3 && rms(r.out, 0.1, 0.4) > 0.05 && rms(r.out, 0.8, 1) < 1e-4 && r.voices === 0,
    `${f.toFixed(2)} Hz (${c.toFixed(1)} cents), level ${rms(r.out, 0.1, 0.4).toFixed(3)}, voices left ${r.voices}`);
}
// A sample without a loop ends with its data (4800 samples at 48000 a second: 0.1 s).
{
  const data = Int16Array.from({ length: 4800 }, (_, i) => Math.round(20000 * Math.sin(2 * Math.PI * i / 100)));
  const r = play([{ type: 'sample', key: 2, data }, { type: 'on', id: 1, freq: 0, inst: { kind: 'sample', key: 2, rate: 48000, loopStart: -1, loopEnd: -1, gain: 1 } }], 0.5, 9);
  check('one-shot sample', rms(r.out, 0.02, 0.09) > 0.05 && rms(r.out, 0.11, 0.5) === 0 && r.voices === 0, `level ${rms(r.out, 0.02, 0.09).toFixed(3)}, after its end ${rms(r.out, 0.11, 0.5)}, voices left ${r.voices}`);
}
// The OPN voices as before: a note sounds and ends.
{
  const op = { AR: 31, D1R: 0, D2R: 0, RR: 15, D1L: 0, TL: 0, KS: 0, ML: 1, DT: 0 };
  const r = play([{ type: 'on', id: 1, freq: 220, inst: { kind: 'fm', voice: { fb: 0, alg: 7, ops: [op, { ...op, TL: 127 }, { ...op, TL: 127 }, { ...op, TL: 127 }] } } }], 1, 0.5);
  const f = pitch(r.out, 0.1, 0.4);
  check('OPN voice', Math.abs(cents(f, 220)) < 3 && r.voices === 0, `${f.toFixed(2)} Hz, voices left ${r.voices}`);
}
// The worklet's own copy of the OPL algorithms is the table of opl-voice.js, and the worklet
// imports nothing but fm-preview.js (an audio worklet has no TextEncoder, which opl-voice.js needs).
{
  const { ALGS } = await import('../opl-voice.js');
  const { readFileSync } = await import('node:fs');
  const text = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'keys-worklet.js'), 'utf8');
  const own = new Function(/const OPL_ALGS = (\{[\s\S]*?\n\});/.exec(text)[1].replace(/^/, 'return '))();
  const same = JSON.stringify(own) === JSON.stringify(ALGS);
  const imports = [...text.matchAll(/^import .* from '(.*)';/gm)].map((m) => m[1]);
  check('algorithm table and imports', same && imports.join() === './fm-preview.js', `table as opl-voice.js: ${same}, imports: ${imports.join(', ')}`);
}
console.log(failed ? `failed: ${failed}` : 'all passed');
process.exit(failed ? 1 : 0);
