// The OPL4 waves of several songs in one package (mub-share.js, docs/OPL4_STREAM_MUB.TXT section 8.3):
//
//   node share.mjs [<song.mub> ...]
//
// With songs made here (waves in common, of 8, 12 and 16 bits, more than 1024 of them) and with the
// given ones. The chip's memory is put together by a reader of its own that does only what a player on
// an MSX has to: read the list, go to a place in the file, read, send. It has to be the compiled song's.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { albumFolder, dosNames } from '../../mub-share.js';
import { putSamplesIn } from '../../mub-outside.js';
import { readPack } from '../../opl4-pack.js';

let bad = 0;
const test = (what, ok) => { if (!ok) { bad++; console.log(`WRONG: ${what}`); } };
const u32 = (b, at) => Buffer.from(b.buffer, b.byteOffset).readUInt32LE(at), u16 = (b, at) => b[at] | (b[at + 1] << 8);

function load(mub, dir) {
  const at = u32(mub, 0x20), pieces = u16(mub, at + 12), chars = u16(mub, at + 14), ram = new Uint8Array(u32(mub, at + 8));
  const file = dir.get(Buffer.from(mub.subarray(at + 32, at + 32 + chars)).toString('latin1'));
  let p = at + 32 + ((chars + 3) & ~3), rest = p + 16 * pieces, done = 0;
  const own = (to) => { ram.set(mub.subarray(rest, rest + to - done), done); rest += to - done; };
  for (let i = 0; i < pieces; i++, p += 16) { const a = u32(mub, p), n = u32(mub, p + 4), from = u32(mub, p + 8); own(a); ram.set(file.subarray(from, from + n), a); done = a + n; }
  own(ram.length);
  return ram;
}
function album(what, songs, name = 'Test Album') {
  const made = albumFolder(songs, name), dir = new Map(made.files.map((f) => [f.name, f.data])), packs = made.packs.map((p) => p.data);
  test(`${what}: names`, dir.size === made.files.length && [...dir.keys()].every((n) => /^[A-Z0-9_-]{1,8}\.(MUB|O4W|TXT)$/.test(n)));
  test(`${what}: all shared`, !made.whole.length);
  for (const p of made.packs) { const r = readPack(p.data); test(`${what}: ${p.name} opens`, r.instruments.size === p.waves && p.waves <= 1024); }
  songs.forEach((s, i) => {
    const mub = dir.get(made.names[i]), at = u32(s.mub, 0x20);
    if (!at) { test(`${what}: ${s.name} as it is`, Buffer.compare(mub, s.mub) === 0); return; }
    test(`${what}: ${s.name} is an 0103`, Buffer.from(mub.subarray(0, 8)).toString() === 'msPs0103');
    test(`${what}: ${s.name} in the chip`, Buffer.compare(load(mub, dir), s.mub.subarray(at, at + u32(s.mub, 0x24))) === 0);
    const back = putSamplesIn(mub, packs);
    test(`${what}: ${s.name} back`, !back.missing && Buffer.compare(back.mub, s.mub) === 0);
  });
  console.log(`${what}: ${songs.length} songs, ${made.packs.map((p) => `${p.name} ${p.waves} waves`).join(', ') || 'no package'}, ${made.before} -> ${made.after} bytes of sound`);
  return made;
}

// A song with these waves: [{ seed, bits, count, start }]
function song(name, waves) {
  const bodies = waves.map(({ seed, bits, count }) => { const b = new Uint8Array(bits === 8 ? count : bits === 16 ? 2 * count : Math.ceil(count / 2) * 3); let x = seed * 7919 + 1; for (let i = 0; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; } return b; });
  const block = waves.length ? 1536 + bodies.reduce((n, b) => n + b.length, 0) : 0, mub = new Uint8Array(64 + 16 + block), v = new DataView(mub.buffer);
  mub.set(Buffer.from('msPs0101')); v.setUint32(0x18, 64, true); v.setUint32(0x1c, 16, true);
  if (block) { v.setUint32(0x20, 80, true); v.setUint32(0x24, block, true); }
  let at = 1536;
  waves.forEach((w, i) => {
    const h = 80 + i * 12, a = 0x200000 + at, end = (w.count - 1) ^ 0xffff, start = w.start ?? 0;
    mub.set([([8, 12, 16].indexOf(w.bits) << 6) | (a >> 16), a >> 8, a, start >> 8, start, end >> 8, end, 0, 0xff, 0, 0xff, 0], h);
    mub.set(bodies[i], 80 + at); at += bodies[i].length;
  });
  return { name, mub };
}
const w = (seed, bits = 8, count = 200) => ({ seed, bits, count });
const few = album('common waves', [song('01 Opening (Long Name).mub', [w(1), w(2, 12), w(3, 16)]), song('01 Opening (Long Name 2).mub', [w(3, 16), w(1)]), song('オープニング.mub', [w(2, 12), w(4, 12, 201)]), song('no waves.mub', []), song('TRACK05.MUB', [w(4, 8, 201)])]);
test('common waves: each once', few.kept === 5 && few.waves === 8 && few.packs.length === 1 && few.packs[0].name === 'TESTALBU.O4W');
const many = album('1,280 waves', Array.from({ length: 10 }, (_, k) => song(`TRACK${k}.mub`, Array.from({ length: 128 }, (_, i) => w(k * 128 + i, 8, 20)))));
test('1,280 waves: two packages', many.packs.length === 2 && many.packs[0].name !== many.packs[1].name && !many.files.some((f) => f.name === 'LIST.TXT'));
test('no waves', album('no waves', [song('a.mub', [])]).packs.length === 0);
test('names', dosNames(['TRACK01.MUC', 'track01.mub', 'con.muc', '01 é.mub', 'シ.mub', 'a long name.mub', 'a long name too.mub'], 'MUB').join() === 'TRACK01.MUB,TRACK0_2.MUB,CON_.MUB,01E.MUB,SONG05.MUB,ALONGNAM.MUB,ALONGN_2.MUB');
const given = process.argv.slice(2).map((f) => ({ name: basename(f), mub: new Uint8Array(readFileSync(f)) }));
if (given.length) album('the given songs', given, 'ALBUM');
console.log(bad ? `${bad} wrong` : 'OK');
process.exit(bad ? 1 : 0);
