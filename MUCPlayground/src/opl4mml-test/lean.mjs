// node --no-warnings --experimental-default-type=module lean.mjs [--part=1/4] [folder with .MUC and their files | song.mub ...]
// The MUB for an MSX (mub-lean.js) against the one as compiled: both are played on a small model of the
// OPL4's wave channels, written apart from mub-lean.js, twice through the repeat. Every note, wave and
// pan must come in the same tick, every other chip's writes must be the same, and the level and pitch
// of what sounds must stay within the limits. Without folders: the songs of samples/draft/ver2.
// The heaviest tick for the Z80 may not become heavier, nor any tick near it (85% of it).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { compiled } from '../engine-node.mjs';
import { leanMub, TOL, _test } from '../../mub-lean.js';

const SCALE = [0, 3, 2, 3, 2, 4, 4, 4], SHIFT = [0, 4, 3, 3, 2, 2, 1, 0], STEP = [1, 12, 19, 25, 31, 35, 37, 42];
function play(mub) {
  const v = new DataView(mub.buffer, mub.byteOffset, mub.byteLength), u32 = (a) => v.getUint32(a, true), at = u32(0x18), loop = u32(0x10) === 0xffffffff ? -1 : u32(0x10);
  const song = _test.readStream(mub.subarray(at, at + u32(0x1c)), u32(0x0c), loop), heads = u32(0x20) ? mub.subarray(u32(0x20), u32(0x20) + 1536) : null;
  const order = song.ticks.slice();
  if (loop >= 0) for (let t = loop; t < song.end; t++) order.push(t === loop ? { ...song.ticks[t], w: [...song.tail, ...song.ticks[t].w] } : song.ticks[t]);
  const r = new Uint8Array(256), ch = Array.from({ length: 24 }, () => ({ env: 0, state: 0, lfo: 0, pan: -1 }));
  let reg = mub[10], div = mub[11];
  return order.map((x) => {
    if (x.f4 >= 0) { reg = x.f4 & 255; div = x.f4 >> 8; }
    const half = (256 - reg) * div * 2736 / 33868800 / 2, events = [], level = new Float64Array(24), pitch = new Float64Array(24);
    for (const w of x.w) {
      const g = w >> 8 & 255, z = w & 255;
      if (w >> 16 !== 2 || g < 8 || g >= 0xf8) { events.push(w); continue; }
      const c = (g - 8) % 24, k = ch[c], kind = g - c;
      if (kind === 8) {
        const wave = z | (r[0x20 + c] & 1) << 8, h = wave >= 384 && heads ? heads.subarray((wave - 384) * 12 + 7, (wave - 384) * 12 + 12) : [0, 0xf0, 0, 0x0f, 0];
        [0x80, 0x98, 0xb0, 0xc8, 0xe0].forEach((q, i) => { r[q + c] = h[i]; });
        events.push(w, r[0x20 + c] & 1);
      }
      if (kind === 0x68) {
        if (z & 0x80 && !(r[g] & 0x80)) { k.env = 0; k.state = r[0xb0 + c] >> 4 ? 1 : 2; events.push(w & ~0x20); k.pan = z & 0xdf; }
        else if ((z & 0xdf) !== k.pan) { events.push(w & ~0x20); k.pan = z & 0xdf; }
        if (!(z & 0x80) && r[g] & 0x80 && k.state) k.state = 3;
        if (z & 0x20) k.lfo = 0;
      }
      r[g] = z;
    }
    for (let c = 0; c < 24; c++) {
      const k = ch[c], tl = r[0x50 + c] >> 1, oct = (r[0x38 + c] >> 4 ^ 8) - 8, fn = (r[0x38 + c] & 7) << 7 | r[0x20 + c] >> 1, rc = r[0xc8 + c] >> 4;
      const slope = (R) => {
        if (!R) return 0;
        const q = R === 15 ? 63 : Math.min(63, 4 * R + (rc === 15 ? 0 : 2 * Math.max(0, Math.min(15, oct + rc)) + (fn >> 9))), hi = q >> 2, lo = q & 3;
        return 0.09375 * 44100 * (hi < 13 ? (4 + lo) / 8 : hi === 13 ? 1 + lo / 4 : hi === 14 ? 2 + lo / 2 : 4) / (hi < 12 ? 2 ** (12 - hi) : 1);
      };
      const run = (s) => {
        if (k.state === 1) {
          const dl = r[0xb0 + c] >> 4 === 15 ? 93 : 3 * (r[0xb0 + c] >> 4), v1 = slope(r[0x98 + c] & 15), need = v1 ? Math.max(0, (dl - k.env) / v1) : 1e9;
          if (need > s) { k.env += v1 * s; return; }
          k.env = dl; k.state = 2; s -= need;
        }
        k.env += s * (k.state === 2 ? slope(r[0xb0 + c] & 15) : k.state === 3 ? slope(r[0xc8 + c] & 15) : 0);
        if (k.env >= 60) { k.env = 96; k.state = 0; }
      };
      const on = !(r[0x68 + c] & 0x20), turn = () => { if (on) k.lfo = (k.lfo + half * 44100 * STEP[r[0x80 + c] >> 3 & 7]) % 262144; };
      run(half); turn();
      const depth = r[0x80 + c] & 7, i = Math.floor(k.lfo / 4096) & 63;
      let add = i & 16 ? i & 15 ^ 15 : i & 15;
      add = add * SCALE[depth] >> 2; if (fn >> 9) add += add >> 1;
      add = on && depth ? (add << 2) >> SHIFT[depth] : 0;
      level[c] = k.state === 0 ? 99 : (tl === 127 ? 99 : tl * 0.375) + k.env;
      pitch[c] = 1200 * (oct + Math.log2((1024 + fn + (i & 32 ? -add : add)) / 1024));
      run(half); turn();
    }
    return { events: events.join(), level, pitch, n: x.w.length, load: _test.costOf(x.w) / ((256 - reg) * _test.STEP_T) };
  });
}

let bad = 0, before = 0, after = 0, songs = 0;
const fail = (name, what) => { bad++; console.log(`${name}: ${what}`); };
async function check(name, mub) {
  const r = await leanMub(mub, { always: true });
  if (!r) return;
  const a = play(mub), b = play(r.mub);
  let writes = 0, less = 0, db = 0, cents = 0, n = 0, most = 0, now = 0;
  songs++; before += r.before; after += Math.min(r.before, r.after);
  if (a.length !== b.length) return fail(name, 'another length');
  for (let t = 1; t < a.length; t++) { most = Math.max(most, a[t].load); now = Math.max(now, b[t].load); }
  if (now > most + 1e-9) return fail(name, `the heaviest tick went from ${(100 * most).toFixed(1)}% to ${(100 * now).toFixed(1)}%`);
  for (let t = 0; t < a.length; t++) {
    writes += a[t].n; less += b[t].n;
    if (t && b[t].load > Math.max(Math.min(most, 0.3), 0.85 * most) + 1e-9 && b[t].load > a[t].load + 1e-9) return fail(name, `tick ${t}: ${(100 * a[t].load).toFixed(1)}% of the Z80's time became ${(100 * b[t].load).toFixed(1)}%`);
    if (a[t].events !== b[t].events) return fail(name, `tick ${t}: ${a[t].events} became ${b[t].events}`);
    for (let c = 0; c < 24; c++) {
      const x = a[t].level[c], y = b[t].level[c];
      if (x > 44 && y > 42) continue;             // not heard
      n++; db += (x - y) ** 2; cents += (a[t].pitch[c] - b[t].pitch[c]) ** 2;
      if (Math.abs(x - y) > 4 * TOL.db + TOL.waitDb + 0.6) return fail(name, `tick ${t} channel ${c}: ${x.toFixed(1)} dB became ${y.toFixed(1)}`);
      if (Math.abs(a[t].pitch[c] - b[t].pitch[c]) > TOL.waitCents + 1) return fail(name, `tick ${t} channel ${c}: ${a[t].pitch[c].toFixed(0)} cents became ${b[t].pitch[c].toFixed(0)}`);
    }
  }
  console.log(`${name}: ${r.before} -> ${r.after} bytes, writes ${writes} -> ${less}, heaviest tick ${(100 * most).toFixed(1)} -> ${(100 * now).toFixed(1)}%, level ${Math.sqrt(db / (n || 1)).toFixed(2)} dB, pitch ${Math.sqrt(cents / (n || 1)).toFixed(2)} cents`);
}
const args = process.argv.slice(2), part = args.find((x) => x.startsWith('--part='))?.slice(7).split('/').map(Number) || [1, 1];
const given = args.filter((x) => !x.startsWith('--')), draft = new URL('../../samples/draft/ver2/', import.meta.url).pathname;
let no = 0;
for (const where of given.length ? given : ['AfterBurner2', 'MetalHawk'].map((d) => draft + d)) {
  if (!statSync(where).isDirectory()) { await check(where, new Uint8Array(readFileSync(where))); continue; }
  const all = readdirSync(where).sort(), files = all.filter((f) => /\.(o4w|wav|bin|mda|mdb|fui|dat|voice)$/i.test(f)).map((f) => ({ name: f, bytes: readFileSync(`${where}/${f}`) }));
  for (const f of all.filter((x) => /\.muc$/i.test(x))) {
    if (no++ % part[1] !== part[0] - 1) continue;
    const raw = readFileSync(`${where}/${f}`);
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { text = new TextDecoder('shift_jis').decode(raw); }
    const r = await compiled(text, files);
    if (r.mub) await check(f, r.mub);       // (songs that are to be refused are in the tests' folder too)
  }
}
console.log(`${songs} songs, ${before} -> ${after} bytes (${Math.round(100 * after / (before || 1))}%), ${bad} bad`);
process.exit(bad ? 1 : 0);
