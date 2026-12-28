// node mub-pcm.mjs <song.mub> [<song.mub> ...]     (each with its PCM bank inside)
//
// The bank is taken out and put back (mub-pcm.js): the same file, byte for byte. Without it the
// MUB names its bank; with it, or with a K part without notes, it wants none. Without
// arguments: made-up MUBs of both layouts, for the K part's data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mubPcm, mubPcmName, mubWithPcm } from '../mub-pcm.js';

const le = (n, v) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255), str = (s) => [...s].map((c) => c.charCodeAt(0));
// a MUB of one YM2608 whose K part is k, with a tag block
function made(kind, k, tags) {
  const t = str(tags);
  if (kind === 'MUB8') {
    const parts = Array.from({ length: 11 }, (_, i) => (i === 10 ? k : [0])), data = [0, 0, 0, 0, 0, 200];
    let at = 1 + 11 * 4; const bodies = [];
    for (const p of parts) { data.push(...le(2, at), 0, 0); bodies.push(...p); at += p.length; }
    data.push(...bodies);
    return new Uint8Array([...str(kind), ...le(4, 0x50), ...le(4, data.length), ...le(4, 0x50 + data.length), ...le(4, t.length), ...Array(0x50 - 20).fill(0), ...data, ...t]);
  }
  const chip = [0, 0, ...Array(20).fill(0), 11, 1, 0, 0, 1, 0, 0], pages = Array.from({ length: 11 }, (_, i) => (i === 10 ? k : [0]));
  const head = [...chip, ...Array(11).fill(1), ...pages.flatMap((p) => [...le(4, p.length), ...le(4, 0)]), ...le(4, 3), ...le(4, 0)];
  const body = [...pages.flat(), 7, 7, 7], tagAt = 0x22 + head.length + body.length;
  return new Uint8Array([...str(kind), ...str('0100'), 5, 1, ...le(2, 11), ...le(2, 11), ...le(2, 1), ...le(2, 1), ...le(4, tagAt), ...le(4, t.length), ...Array(8).fill(0), ...head, ...body, ...t]);
}
const note = [0xf1, 200, 0xf0, 1, 24, 0x40, 0], none = [0xf1, 200, 0xf0, 1, 0xf5, 3, 0, 0x98, 0xf6, 2, 2, 5, 0, 0xfa, 0x26, 200, 0];
for (const kind of ['MUB8', 'muPb', 'msPb']) {
  const want = (k, tags) => mubPcmName(made(kind, k, tags));
  assert.equal(want(note, '#title A\r\n#pcm BANK.BIN\r\n'), 'BANK.BIN', kind);
  assert.equal(want(note, '#pcm\r\n'), 'MUCOMPCM.BIN');
  assert.equal(want(note, '#pcm DRUMS\\BANK.BIN\r\n\0own'), 'BANK.BIN');
  assert.equal(want(note, '#title A\r\n#pcm_2nd X.BIN\r\n'), null);
  assert.equal(want([0], '#pcm BANK.BIN\r\n'), null, kind + ': no K part');
  assert.equal(want(none, '#pcm BANK.BIN\r\n'), null, kind + ': a K part of commands and rests');
  assert.equal(want([0xf4, 1, 2, 3, 0], '#pcm BANK.BIN\r\n'), 'BANK.BIN', kind + ': a command whose size is not known');
  const mub = made(kind, note, '#pcm BANK.BIN\r\n'), bank = Uint8Array.from({ length: 777 }, (_, i) => i * 7), full = mubWithPcm(mub, bank);
  assert.deepEqual(mubPcm(full).pcm, bank); assert.deepEqual(mubPcm(full).withoutPcm(), mub); assert.equal(mubPcmName(full), null);
  assert.equal(mubWithPcm(full, bank), null); assert.equal(mubWithPcm(mub, new Uint8Array(0)), null);
}
for (const junk of [null, new Uint8Array(3), Uint8Array.from(str('muPb0100')), new Uint8Array(40).fill(255), Uint8Array.from([...str('msPb'), ...Array(60).fill(255)])]) assert.equal(mubPcmName(junk), null);

let bad = 0;
for (const f of process.argv.slice(2)) {
  const mub = new Uint8Array(readFileSync(f)), has = mubPcm(mub);
  if (!has) { console.log(`${f}: no PCM inside, wants ${mubPcmName(mub)}`); continue; }
  const out = has.withoutPcm(), back = mubWithPcm(out, has.pcm), ok = !!mubPcmName(out) && !!back && Buffer.compare(back, mub) === 0;
  if (!ok) { bad++; console.log(`${f}: WRONG`, mubPcmName(out)); }
}
console.log(bad ? `${bad} wrong` : 'mub-pcm: OK');
process.exit(bad ? 1 : 0);
