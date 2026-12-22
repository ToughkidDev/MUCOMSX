// Node 22+: node MUCPlayground/src/playback-boundaries.mjs [--long]
// Exercise the shipping worker and WASM. The audio port consumes each block immediately.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const rate = 44100, block = 2048, fade = rate * 3;
const samples = new URL('../../Samples/Muc/', import.meta.url);
const send = data => globalThis.onmessage({ data });
let finish, fail, type, session, lastWrite, frames, hash, progressLoop;
let frameLimit = Infinity;
const loops = [];
const port = {
  postMessage(m) {
    if (m.type === 'reset') { session = m.session; frames = 0; }
    if (m.type === 'pcm') {
      frames += m.data.length / 2;
      assert.ok(frames <= frameLimit, 'one-shot never stopped');
      hash.update(Int16Array.from(m.data, x => Math.round(x * 32768)));
      this.onmessage({ data: { type: 'played', session, frames } });
    }
    if (m.type === 'end') finish({ frames, lastWrite, hash: hash.digest('hex') });
  },
};

globalThis.onmessage = null;
globalThis.postMessage = m => {
  if (m.type === 'error' || m.error || m.result?.ok === false) {
    fail(new Error(m.message || m.error || JSON.stringify(m.result.errors)));
  } else if (m.type === 'chips') {
    lastWrite = m.events.at(-2);
  } else if (m.type === 'loop') {
    assert.equal(m.session, session);
    loops.push(m);
  } else if (m.type === 'pcm') {
    frames += m.data.byteLength / 4;
    progressLoop = Math.max(progressLoop, m.loop);
    hash.update(new Uint8Array(m.data));
  } else if (m.type === type) {
    finish(m);
  }
};
await import('../engine-worker.js');
async function run(message, expect) {
  type = expect;
  const result = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  frames = lastWrite = progressLoop = 0;
  loops.length = 0;
  hash = createHash('sha256');
  await send(message);
  return result;
}
await run({ type: 'boot', language: 'en' }, 'ready');
await send({ type: 'audioPort', port });

// Only the first tempo goes in the header. A second, identical timed write
// must survive the native writer and the editor export.
async function packedTempo(tempo) {
  const text = 'D ' + tempo + ' v12 o4 c4\nMSXD ?XU1 ?XT1 ?EP0,$81,$38 v12 o4 c%4 !\n';
  const message = await run({ type: 'export', id: 6, kind: 'mub', text }, 'exported');
  return Buffer.from(message.data);
}
const single = await packedTempo('t197');
const repeated = await packedTempo('t197 t197');
assert.equal(repeated.length, single.length + 6);
assert.ok(repeated.includes(Buffer.from([0xff, 0xf7, 0, 0, 0x26, 197])));

async function source(name) {
  const dir = new URL(name.slice(0, name.lastIndexOf('/') + 1), samples);
  await send({ type: 'clearFiles' });
  for (const f of readdirSync(dir).filter(f => /\.(dat|bin|pcm)$/i.test(f))) {
    await send({ type: 'setFile', name: f, data: readFileSync(new URL(f, dir)) });
  }
  return new TextDecoder('shift_jis').decode(readFileSync(new URL(name, samples)));
}

const title = await source('Arcade/HauntedCastle_AkumajouDracula/01 The Resurrection of Dracula (Title BGM).MUC');
const ended = await run({ type: 'compile', play: true, text: title }, 'end');
// MDPlayer4Mac with the exact SCC divider, including the terminal mute on the last sequenced frame.
assert.equal(ended.lastWrite, 237452);
assert.equal(ended.hash, 'c484f68cb3d9f80eb3c6fb452495fda1b596473ee77ae3e98c2d1c073494d805');
const capped = await run({ type: 'renderSong', text: title, id: 1, maxSeconds: 4 }, 'renderDone');
assert.equal(capped.capped, true);
assert.equal(frames, 4 * rate);
console.log('Natural end, final mute and explicit export limit passed.');

const demo = await source('Arcade/FantasyZone2DX/02 10 Years After ~ Cama-Ternya [Demo].MUC');
const once = await run({ type: 'export', kind: 'vgm', text: demo, id: 5 }, 'exported');
const onceHeader = new DataView(once.data);
assert.ok(onceHeader.getUint32(0x18, true) / rate < 60);
assert.equal(onceHeader.getUint32(0x1c, true), 0);
assert.equal(onceHeader.getUint32(0x20, true), 0);
console.log('A repeating tempo track does not create a zero-length VGM loop.');

// The tempo part can repeat before the music ends. Its previous count
// must not appear as a musical loop or strand a playlist on silence.
for (const [name, end] of [
  ['Arcade/FantasyZone2DX/07 Coin! Coin!.MUC', 302284],
  ['Arcade/FantasyZone2DX/25 Seeloose [Game Over].MUC', 441548],
  ['YuzoKoshiro/BARE2_MML/bare12.muc', 478412], // MUB8 with silent 'Lr' tails
]) {
  const text = await source(name);
  const { data } = await run({ type: 'export', id: 9, kind: 'mub', text }, 'exported');
  frameLimit = end;
  await send({ type: 'loops', value: 0 });
  for (const direct of [false, true]) {
    const live = await run(direct ? { type: 'playFile', data } : { type: 'compile', text, play: true }, 'end');
    assert.equal(live.frames, end, name);
    assert.ok(loops.every(m => m.loop === 0), name);
    const saved = await run(direct ? { type: 'renderFile', id: 10, data } :
      { type: 'renderSong', id: 10, text }, 'renderDone');
    assert.equal(saved.loops, 0, name);
    assert.equal(progressLoop, 0, name);
    assert.equal(frames, live.frames, name);
    assert.equal(saved.capped, false);
  }
}
frameLimit = Infinity;
await send({ type: 'loops', value: 2 });
const quick = '#driver mucomDotNET\nD t250 @0 v12 C128 o4 L c%1\n';
const burst = await run({ type: 'compile', text: quick, play: true }, 'end');
assert.ok(loops[0].loop > 2);
assert.equal(burst.frames, block + fade);
const burstSaved = await run({ type: 'renderSong', id: 11, text: quick }, 'renderDone');
assert.ok(burstSaved.loops > 2 && progressLoop === burstSaved.loops);
console.log('Silent tails and genuine sub-block loops are distinguished.');

// Keep the packed header's tempo when starting the accompanying OPNA.
for (const [name, end, repeat] of [
  ['02 Starting Point (Start).MUC', 259808, 0],
  ['07 Red Diamond (Ancient Planet Theme).MUC', 1695744, 847872],
  ['17 The War is Over (Game Over).MUC', 195040, 0],
]) {
  const text = await source('MucoMSXChipExtension(msPb)Format/Gradius2_2xPSG/' + name);
  const result = await run({ type: 'export', kind: 'vgm', text, id: 8 }, 'exported');
  const header = new DataView(result.data);
  assert.equal(header.getUint32(0x18, true), end, name);
  assert.equal(header.getUint32(0x20, true), repeat, name);
}
console.log('Packed tempo and OPNA stay together through both loop and natural endings.');

// A fast page cannot accumulate repeats during a longer page's intro.
// The v1.6 playback pass covers 385 ticks including a 34,568-frame repeat.
const jackpot = await source('MucoMSXChipExtension(msPb)Format/BlackKnight2000/09 Pre-Jackpot.MUC');
const phase = await run({ type: 'export', kind: 'vgm', text: jackpot, id: 7 }, 'exported');
const phaseHeader = new DataView(phase.data);
assert.equal(phaseHeader.getUint32(0x18, true), 457728);
assert.equal(phaseHeader.getUint32(0x20, true), 34568);
console.log('Unequal loop lengths retain both passes.');

const boss = await source('Arcade/FantasyZone2DX/18 Su-Ki-Da [Boss Nenon].MUC');
// The MSX part ends early. The OPNA still has a musical loop.
const saved = await run({ type: 'renderSong', text: boss, id: 2, maxSeconds: 70 }, 'renderDone');
assert.equal(saved.capped, false);
assert.ok(saved.loops >= 2);
const savedFrames = frames;
assert.equal(savedFrames, Math.ceil(2209320 / block) * block + fade);
const live = await run({ type: 'compile', text: boss, play: true }, 'end');
assert.equal(live.frames, savedFrames);
assert.equal(loops.find(m => m.loop >= 2).at, savedFrames - fade);
console.log('Live and saved mixed 1+1 playback agree at', savedFrames, 'frames.');

if (process.argv.includes('--long')) {
  // MSX v1.6 1+1 checks. Counting the longer musical parts, rather than
  // waiting for all internal states to line up, shortens The Tower of Gears.
  // Cold River really does exceed the former ten-minute file limit.
  for (const [name, expected] of [
    ['X68000/Akumajou_Dracula/11 The Tower of Gears (Stage 5).MUC', 6142636],
    ['MucoMSXChipExtension(msPb)Format/PenguinAdventure/09 Cold River.MUC', 36367968],
  ]) {
    const text = await source(name);
    const result = await run({ type: 'renderSong', text, id: 3 }, 'renderDone');
    assert.equal(result.capped, false);
    assert.equal(result.loops, 2);
    const pcmFrames = frames;
    const vgm = await run({ type: 'export', id: 4, kind: 'vgm', text }, 'exported');
    const header = new DataView(vgm.data);
    const ticks = header.getUint32(0x18, true);
    assert.equal(ticks, expected, name);
    assert.ok(header.getUint32(0x20, true) > 0);
    assert.equal(pcmFrames, Math.ceil(ticks / block) * block + fade);
    console.log(name, ticks, 'VGM frames and', pcmFrames, 'PCM frames.');
  }
}
