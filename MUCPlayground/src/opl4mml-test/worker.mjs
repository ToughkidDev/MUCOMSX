// node worker.mjs <folder with the wavs, songs and their .mub files> <song names...>   (check.py --worker runs it)
// The shipping worker and WASM (MUCPlayground/engine): each song exported there must be the
// MUB the desktop build gave, byte for byte, and the first one must play to its end. The OP3
// song fm must play too, and its VGM must hold its FM writes; the VGM of kit must hold the
// key-ons of its drums and its ADPCM. Songs with rows of other chips, and OP3 rows with YM2608
// voices: see below.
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
for (const f of readdirSync(dir).filter(f => /\.(wav|voice|BIN|MDA|dat|fui|o4w)$/.test(f) && !/\.out\.wav$/.test(f))) await send({ type: 'setFile', name: f, data: readFileSync(dir + '/' + f) });
let same = 0;
for (const name of names) {
  const text = readFileSync(`${dir}/${name}.muc`, 'latin1');
  const mub = Buffer.from((await run({ type: 'export', id: 1, kind: 'mub', text }, 'exported')).data);
  assert.ok(mub.equals(readFileSync(`${dir}/${name}.mub`)), name + ': the worker gives another MUB than the desktop build');
  same++;
}
// (check.py --part: the part that has the song plays it.)
let played = null;
if (names.includes('commands')) {
  played = await run({ type: 'compile', play: true, text: readFileSync(`${dir}/commands.muc`, 'latin1') }, 'end');
  assert.ok(played.peak > 0.01, 'the song is silent');
}
let fmNote = '';
if (names.includes('fm')) {
  // An OP3 song: it plays to its end, and its VGM holds the FM writes of songs/fm.txt (YMF278B ports 0 and 1).
  const text = readFileSync(`${dir}/fm.muc`, 'latin1');
  const fm = await run({ type: 'compile', play: true, text }, 'end');
  assert.ok(fm.peak > 0.01, 'the OP3 song is silent');
  const vgm = Buffer.from((await run({ type: 'export', id: 2, kind: 'vgm', text }, 'exported')).data);
  assert.equal(vgm.toString('latin1', 0, 4), 'Vgm ');
  let writes = 0;
  for (let i = 0x34 + vgm.readUInt32LE(0x34); i < vgm.length;) {
    const c = vgm[i];
    if (c === 0xd0) { if (vgm[i + 1] < 2) writes++; i += 4; }
    else if (c === 0x61) i += 3;
    else if (c === 0x62 || c === 0x63 || (c & 0xf0) === 0x70) i += 1;
    else if (c === 0x67) i += 7 + vgm.readUInt32LE(i + 3);
    else if (c === 0x66) break;
    else assert.fail('the VGM has a command this check does not know: ' + c.toString(16));
  }
  const want = readFileSync(new URL('./songs/fm.txt', import.meta.url), 'latin1').split(/\s+/).filter(t => /^(0:|f)[0-9A-F]{2}=/.test(t)).length;
  assert.equal(writes, want, 'the VGM of fm.muc does not hold the FM writes of fm.txt');
  fmNote = `; fm plays to its end (${(fm.frames / 44100).toFixed(1)} s) and its VGM holds its ${writes} FM writes`;
}
let kitNote = '';
if (names.includes('kit')) {
  // OP3, WAV, RHTM and ADPB together (a repeating song: it is exported, not played to an end).
  const text = readFileSync(`${dir}/kit.muc`, 'latin1');
  const vgm = Buffer.from((await run({ type: 'export', id: 3, kind: 'vgm', text }, 'exported')).data);
  assert.equal(vgm.toString('latin1', 0, 4), 'Vgm ');
  // The VGM holds the drums' key-ons (wave registers 79h to 7Eh, bit 7) and the ADPCM's (7Fh).
  let drums = 0, adpcm = 0;
  for (let i = 0x34 + vgm.readUInt32LE(0x34); i < vgm.length;) {
    const c = vgm[i];
    if (c === 0xd0) {
      if (vgm[i + 1] === 2 && vgm[i + 3] & 0x80) { if (vgm[i + 2] >= 0x79 && vgm[i + 2] <= 0x7e) drums++; else if (vgm[i + 2] === 0x7f) adpcm++; }
      i += 4;
    }
    else if (c === 0x61) i += 3;
    else if (c === 0x62 || c === 0x63 || (c & 0xf0) === 0x70) i += 1;
    else if (c === 0x67) i += 7 + vgm.readUInt32LE(i + 3);
    else if (c === 0x66) break;
    else assert.fail('the VGM has a command this check does not know: ' + c.toString(16));
  }
  assert.ok(drums > 0 && adpcm > 0, 'the VGM of kit.muc has no drum or ADPCM key-on');
  kitNote = `; the VGM of kit holds ${drums} drum key-ons and ${adpcm} of the ADPCM`;
}
let otherNote = '';
if (names.includes('with-opna') && names.includes('with-msx') && names.includes('with-ends')) {
  // Rows of other chips: the VGM of with-opna holds the YM2608's writes of with-opna.txt (ports 4
  // and 5 there) and its ADPCM memory as a data block, the VGM of with-msx those of MSX-MUSIC
  // (port 6) and the PSG (port 3); with-ends (a YM2608 row and a WAV row, both ending) plays to its end.
  const count = (name, kinds) => {
    const vgm = Buffer.from(exported[name]);
    assert.equal(vgm.toString('latin1', 0, 4), 'Vgm ');
    const n = {}; let block = 0;
    for (let i = 0x34 + vgm.readUInt32LE(0x34); i < vgm.length;) {
      const c = vgm[i];
      if (c === 0xd0 || c === 0xd2) i += 4;
      else if (c === 0x51 || c === 0x56 || c === 0x57 || c === 0xa0) { n[c] = (n[c] ?? 0) + 1; i += 3; }
      else if (c === 0x61) i += 3;
      else if (c === 0x62 || c === 0x63 || (c & 0xf0) === 0x70) i += 1;
      else if (c === 0x67) { if (vgm[i + 2] === 0x81) block = vgm.readUInt32LE(i + 3) - 8; i += 7 + vgm.readUInt32LE(i + 3); }
      else if (c === 0x66) break;
      else assert.fail('the VGM has a command this check does not know: ' + c.toString(16));
    }
    const text = readFileSync(new URL(`./songs/${name}.txt`, import.meta.url), 'latin1');
    const want = port => text.split(/\s+/).filter(t => t.startsWith(port + ':') && /^[0-9]:[0-9A-F]{2}=/.test(t)).length;
    for (const [command, port] of kinds) assert.equal(n[command] ?? 0, want(port), `the VGM of ${name}.muc does not hold the port ${port} writes of ${name}.txt`);
    return { n, block, text };
  };
  const exported = {};
  for (const name of ['with-opna', 'with-msx'])
    exported[name] = (await run({ type: 'export', id: 4, kind: 'vgm', text: readFileSync(`${dir}/${name}.muc`, 'latin1') }, 'exported')).data;
  const opna = count('with-opna', [[0x56, 4], [0x57, 5]]);
  const blockWant = +(/YM2608 ADPCM block (\d+) bytes/.exec(opna.text) ?? [0, -1])[1];
  assert.equal(opna.block, blockWant, 'the VGM of with-opna.muc does not hold the ADPCM memory');
  const msx = count('with-msx', [[0x51, 6], [0xa0, 3]]);
  const ends = await run({ type: 'compile', play: true, text: readFileSync(`${dir}/with-ends.muc`, 'latin1') }, 'end');
  assert.ok(ends.peak > 0.01, 'with-ends is silent');
  otherNote = `; the VGM of with-opna holds ${opna.n[0x56] + opna.n[0x57]} YM2608 writes and ${opna.block} bytes of ADPCM memory, that of with-msx ${msx.n[0x51]} MSX-MUSIC and ${msx.n[0xa0]} PSG writes; with-ends plays to its end (${(ends.frames / 44100).toFixed(1)} s)`;
}
let compatNote = '';
if (names.includes('compat')) {
  // OP3 rows with YM2608 voices (the worker runs the YM2608's driver for them and converts what
  // it writes): the VGM of compat holds the FM writes of songs/compat.txt.
  const text = readFileSync(`${dir}/compat.muc`, 'latin1');
  const began = Date.now();
  const vgm = Buffer.from((await run({ type: 'export', id: 5, kind: 'vgm', text }, 'exported')).data);
  const took = Date.now() - began;
  assert.equal(vgm.toString('latin1', 0, 4), 'Vgm ');
  let writes = 0;
  for (let i = 0x34 + vgm.readUInt32LE(0x34); i < vgm.length;) {
    const c = vgm[i];
    if (c === 0xd0) { if (vgm[i + 1] < 2) writes++; i += 4; }
    else if (c === 0x61) i += 3;
    else if (c === 0x62 || c === 0x63 || (c & 0xf0) === 0x70) i += 1;
    else if (c === 0x67) i += 7 + vgm.readUInt32LE(i + 3);
    else if (c === 0x66) break;
    else assert.fail('the VGM has a command this check does not know: ' + c.toString(16));
  }
  const want = readFileSync(new URL('./songs/compat.txt', import.meta.url), 'latin1').split(/\s+/).filter(t => /^(0:|f)[0-9A-F]{2}=/.test(t)).length;
  assert.equal(writes, want, 'the VGM of compat.muc does not hold the FM writes of compat.txt');
  compatNote = `; the VGM of compat (YM2608 voices on OP3 rows) holds its ${writes} FM writes (made in ${took} ms)`;
}
console.log(`ok   the page's worker: ${same} MUBs the same as the desktop build's${played ? `; commands plays to its end (${(played.frames / 44100).toFixed(1)} s)` : ''}${fmNote}${kitNote}${otherNote}${compatNote}`);
process.exit(0);
