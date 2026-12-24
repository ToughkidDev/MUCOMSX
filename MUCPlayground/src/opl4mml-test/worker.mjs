// node worker.mjs <folder with the wavs, songs and their .mub files> <song names...>   (check.py --worker runs it)
// The shipping worker and WASM (MUCPlayground/engine): each song exported there must be the
// MUB the desktop build gave, byte for byte, and the first one must play to its end.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const [, , dir, ...names] = process.argv;
const send = data => globalThis.onmessage({ data });
let finish, fail, type, session, frames, peak;
const port = {
  postMessage(m) {
    if (m.type === 'reset') { session = m.session; frames = 0; }
    if (m.type === 'pcm') {
      frames += m.data.length / 2;
      for (const x of m.data) peak = Math.max(peak, Math.abs(x));
      this.onmessage({ data: { type: 'played', session, frames } });
    }
    if (m.type === 'end') finish({ frames, peak });
  },
};
globalThis.onmessage = null;
globalThis.postMessage = m => {
  if (m.type === 'error' || m.error) fail(new Error(m.message || m.error));
  else if (m.type === type) finish(m);
};
await import('../../engine-worker.js');
async function run(message, expect) {
  type = expect; frames = 0; peak = 0;
  const result = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  await send(message);
  return result;
}
await run({ type: 'boot', language: 'en' }, 'ready');
await send({ type: 'audioPort', port });
for (const f of readdirSync(dir).filter(f => /\.wav$/.test(f) && !/\.out\.wav$/.test(f))) await send({ type: 'setFile', name: f, data: readFileSync(dir + '/' + f) });
let same = 0;
for (const name of names) {
  const text = readFileSync(`${dir}/${name}.muc`, 'latin1');
  const mub = Buffer.from((await run({ type: 'export', id: 1, kind: 'mub', text }, 'exported')).data);
  assert.ok(mub.equals(readFileSync(`${dir}/${name}.mub`)), name + ': the worker gives another MUB than the desktop build');
  same++;
}
const ending = names.find(n => n === 'commands') ?? names[0];
const played = await run({ type: 'compile', play: true, text: readFileSync(`${dir}/${ending}.muc`, 'latin1') }, 'end');
assert.ok(played.peak > 0.01, 'the song is silent');
console.log(`ok   the page's worker: ${same} MUBs the same as the desktop build's; ${ending} plays to its end (${(played.frames / 44100).toFixed(1)} s)`);
process.exit(0);
