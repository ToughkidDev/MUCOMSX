// Listening to an OPL3 voice on the OPL4 the page emulates: the notes are written as a tiny
// #opl4 stream MUB (msPs 0100, docs/OPL4_STREAM_MUB.TXT) and the MUC engine renders it as it
// renders any opened .mub. So the editors hear the chip itself, not an approximation.
import { voiceWrites } from './opl-voice.js';

const TICK_T = 132;                 // timer 1 value: (256 - 132) x 80.78 us = 10.02 ms a tick
const TICK_MS = (256 - TICK_T) * 2736 / 33868.8;
const FM_RATE = 33868800 / 684;     // the OPL4's FM sample rate (49,516 Hz)

// Block and F-number of a MIDI note (69 = A4 = 440 Hz = MUCOM88's o4a).
export function fnum(midi) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  for (let block = 0; block < 8; block++) {
    const f = Math.round(hz * 2 ** (20 - block) / FM_RATE);
    if (f < 1024) return { block, f };
  }
  return { block: 7, f: 1023 };
}

// MUCOM88 note name ("o4a", "o5c+") -> MIDI number; o4c = 60.
export function noteNumber(s) {
  const m = /^o(-?\d)([cdefgab])([+#-]?)$/i.exec(String(s).trim());
  if (!m) return null;
  const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[2].toLowerCase()];
  return 12 * (Number(m[1]) + 1) + pc + (m[3] === '-' ? -1 : m[3] ? 1 : 0);
}

// The stream file. notes: [{ midi, ms, gap, at }] played one after another, each held ms
// and then released for gap ms (the last one's release runs gap + tail ms). Notes with the
// same `at` index sound together, on channels 0, 1, 2 (a 4-operator voice pairs them with
// 3, 4, 5) or, for a 2-operator voice, up to channel 8. Returns a Uint8Array.
export function listenMub(voice, notes, { tail = 800 } = {}) {
  const frames = [];        // { writes: [[port, reg, val]], ticks }
  const four = voice.ops === 4;
  const chans = four ? [0, 1, 2] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const setup = [[1, 0x05, 0x03], [0, 0x01, 0x20], [0, 0x08, 0x00], [1, 0x04, four ? 0x07 : 0x00], [0, 0xbd, 0x00],
    [2, 0xf8, 0x00], [2, 0xf9, 0x00]];
  for (const c of chans) setup.push(...voiceWrites(voice, c));
  const ticks = (ms) => Math.max(1, Math.round(ms / TICK_MS));
  // Group the notes into steps: one step = notes struck together.
  const steps = [];
  for (const n of notes) {
    const at = n.at ?? steps.length;
    (steps[at] ||= []).push(n);
  }
  let first = setup;
  for (const step of steps.filter(Boolean)) {
    const on = [], off = [];
    step.slice(0, chans.length).forEach((n, i) => {
      const { block, f } = fnum(n.midi);
      const c = chans[i];
      on.push([0, 0xa0 + c, f & 255], [0, 0xb0 + c, 0x20 | (block << 2) | (f >> 8)]);
      off.push([0, 0xb0 + c, (block << 2) | (f >> 8)]);
    });
    frames.push({ writes: [...first, ...on], ticks: ticks(step[0].ms ?? 1000) });
    frames.push({ writes: off, ticks: ticks(step[0].gap ?? 300) });
    first = [];
  }
  if (frames.length) frames[frames.length - 1].ticks = ticks((steps.at(-1)?.[0].gap ?? 300) + tail);
  return build(frames);
}

function build(frames) {
  const s = [];
  let total = 0, most = 0;
  for (const fr of frames) {
    // write groups: one port at a time, up to 16 pairs a command
    for (let i = 0; i < fr.writes.length;) {
      const port = fr.writes[i][0];
      let j = i;
      while (j < fr.writes.length && j - i < 16 && fr.writes[j][0] === port) j++;
      s.push((port << 4) | (j - i - 1));
      for (let k = i; k < j; k++) s.push(fr.writes[k][1], fr.writes[k][2]);
      i = j;
    }
    if (frames.indexOf(fr) > 0) most = Math.max(most, fr.writes.length);
    // wait: E0h-EFh for 1-16 ticks, F0h nn for up to 256, repeated beyond
    let left = fr.ticks;
    total += left;
    while (left > 0) {
      const n = Math.min(256, left);
      if (n <= 16) s.push(0xe0 | (n - 1)); else s.push(0xf0, n - 1);
      left -= n;
    }
  }
  s.push(0xf3);
  if (s.length > 16383) throw new Error('listen stream too long');
  const head = new Uint8Array(64);
  const dv = new DataView(head.buffer);
  head.set([...'msPs0100'].map((c) => c.charCodeAt(0)), 0);
  head[0x08] = 0;                     // no loop, no samples
  head[0x09] = 1;                     // OPL4 FM
  head[0x0a] = TICK_T; head[0x0b] = 1;
  dv.setUint32(0x0c, total, true);
  dv.setUint32(0x10, 0xffffffff, true);
  head[0x15] = 1;
  dv.setUint32(0x18, 64, true);
  dv.setUint32(0x1c, s.length, true);
  dv.setUint16(0x30, most, true);
  dv.setUint16(0x32, frames[0]?.writes.length ?? 0, true);
  const file = new Uint8Array(64 + s.length);
  file.set(head, 0);
  file.set(s, 64);
  return file;
}
