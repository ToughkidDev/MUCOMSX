// Packages of OPL4 waves (.o4w, docs/OPL4_MML.TXT 3.5) from the command line, with the page's own
// reader and writer (opl4-pack.js):
//
//   node o4w.mjs pack drums.o4w kick.wav snare.wav 10=piano.fui samples/     (a folder: its .wav and .fui, by name)
//   node o4w.mjs list drums.o4w
//   node o4w.mjs unpack drums.o4w folder                                     (.wav, or .fui for what a wav cannot hold)
//   node o4w.mjs bundle song.muc out.muc                                     (the song's #opl4wav lines into out.o4w)
//   node o4w.mjs unbundle song.muc out.muc                                   (the other way: out_*.wav and .fui next to it)
//   node o4w.mjs outside song.mub drums.o4w out.mub                          (a MUB without the samples the package has)
//   node o4w.mjs inside song.mub drums.o4w out.mub                           (the other way: they go into it again)
//                                      (a #mucomsx song's .mub: with its #pcm bank for the .o4w)
//
// pack: 10=file gives the file number 10; the others take the next free numbers. An existing
// package among the files puts its instruments at their own numbers where those are free. A name
// after a colon (kick.wav:BassDrum) is the instrument's.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { newPack, readPack, writePack, importWaves, instrumentFile, instrumentSize, bundleSong, unbundleSong, packSamples, PACK_SLOTS } from '../opl4-pack.js';
import { noteName } from '../opl4-wave.js';
import { takeSamplesOut, putSamplesIn } from '../mub-outside.js';

const [what, file, ...rest] = process.argv.slice(2);
const stop = (text) => { console.error(text); process.exit(1); };
if (!['pack', 'list', 'unpack', 'bundle', 'unbundle', 'outside', 'inside'].includes(what) || !file) stop('node o4w.mjs pack out.o4w files...  |  list file.o4w  |  unpack file.o4w folder  |  bundle song.muc out.muc  |  unbundle song.muc out.muc  |  outside song.mub file.o4w out.mub  |  inside song.mub file.o4w out.mub');
const open = () => { try { return readPack(readFileSync(file)); } catch (e) { stop(`${file}: ${e.message}`); } };

if (what === 'pack') {
  const inputs = [];
  for (const arg of rest) {
    const m = /^(?:(\d+)=)?(.*?)(?::([^:\\/]+))?$/.exec(arg);
    // (a drive letter, C:\..., is not a name)
    const whole = existsSync(m[1] ? arg.slice(m[1].length + 1) : arg) ? (m[1] ? arg.slice(m[1].length + 1) : arg) : null;
    const path = whole ?? m[2], name = whole ? undefined : m[3];
    if (!existsSync(path)) stop(`${path}: not there`);
    if (statSync(path).isDirectory()) for (const f of readdirSync(path).filter((x) => /\.(wav|fui)$/i.test(x)).sort()) inputs.push({ path: join(path, f) });
    else inputs.push({ path, name, n: m[1] ? +m[1] : undefined });
  }
  if (!inputs.length) stop('no files');
  const pack = newPack(basename(file).replace(/\.o4w$/i, ''));
  const asked = new Set(inputs.filter((x) => x.n !== undefined).map((x) => x.n));
  let slower = 0;
  for (const x of inputs) {
    let got;
    try { got = await importWaves(x.path, new Uint8Array(readFileSync(x.path))); } catch (e) { stop(`${x.path}: ${e.message}`); }
    if (!got.list.length) stop(`${x.path}: not a wav, .fui or .o4w this can read`);
    slower += got.slower;
    for (const { inst, n: own } of got.list) {
      let n = x.n ?? own;
      if (x.n !== undefined && (x.n < 1 || x.n > PACK_SLOTS || pack.instruments.has(x.n))) stop(`${x.path}: number ${x.n} is taken or not 1 to ${PACK_SLOTS}`);
      if (n === undefined || pack.instruments.has(n)) for (n = 1; n <= PACK_SLOTS && (pack.instruments.has(n) || asked.has(n)); n++);
      if (n > PACK_SLOTS) stop(`${x.path}: a package holds ${PACK_SLOTS} instruments`);
      if (x.name) inst.name = x.name;
      pack.instruments.set(n, inst);
    }
  }
  let bytes;
  try { bytes = writePack(pack); } catch (e) { stop(e.message); }
  writeFileSync(file, bytes);
  console.log(`${file}: ${pack.instruments.size} instruments, ${packSamples(bytes)} samples, ${bytes.length} bytes${slower ? `; ${slower} sample(s) too long for the OPL4 made slower (a lower rate) to fit` : ''}`);
} else if (what === 'bundle') {
  const out = rest[0];
  if (!out) stop('bundle song.muc out.muc');
  // (One character a byte, so that Shift-JIS text stays as it is.)
  const text = readFileSync(file, 'latin1'), at = (name) => join(dirname(file), Buffer.from(name, 'latin1').toString('latin1'));
  const getFile = (name) => (existsSync(at(name)) ? new Uint8Array(readFileSync(at(name))) : null);
  const tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(text), name = basename(out).replace(/\.[^.]*$/, '') + '.o4w';
  const had = tag && getFile(tag[1].trim().replace(/^"|"$/g, '')), pack = had ? readPack(had) : newPack(name.replace(/\.o4w$/, ''));
  const made = bundleSong(text, pack, name, getFile);
  if (!made.moved.length) stop(`${file}: no #opl4wav line that can go into a package`);
  for (const n of made.moved) { const x = pack.instruments.get(n); x.name = new TextDecoder('shift_jis').decode(Buffer.from(x.name, 'latin1')); }
  let bytes;
  try { bytes = writePack(pack); } catch (e) { stop(`${file}: ${e.message}`); }
  writeFileSync(out, made.text.replace(/^#opl4wavs[ \t]+[^;\r\n]+/im, `#opl4wavs ${name}`), 'latin1');
  writeFileSync(join(dirname(out), name), bytes);
  console.log(`${out}: ${made.moved.length} instruments in ${name} (${bytes.length} bytes)${made.left.length ? `; left as they are: ${made.left.join(' ')}` : ''}`);
} else if (what === 'outside' || what === 'inside') {
  const [pack, out] = rest;
  if (!pack || !out) stop(`${what} song.mub drums.o4w out.mub`);
  const mub = new Uint8Array(readFileSync(file)), waves = new Uint8Array(readFileSync(pack));
  let made;
  try { made = what === 'outside' ? takeSamplesOut(mub, waves, basename(pack)) : putSamplesIn(mub, [waves]); } catch (e) { stop(`${file}: ${e.message}`); }
  if (!made) stop(`${file}: not a stream MUB with samples of ${pack}`);
  if (what === 'inside' && !made.pieces) stop(`${file}: its samples are in it`);
  if (made.missing) stop(`${file}: ${made.missing} of its ${made.pieces} samples are not in ${pack}`);
  writeFileSync(out, made.mub);
  console.log(`${out}: ${made.mub.length} bytes (${mub.length} before), ${made.pieces} samples ${what === 'outside' ? `stay in ${basename(pack)}` : `out of ${basename(pack)}`}`);
} else if (what === 'unbundle') {
  const out = rest[0];
  if (!out) stop('unbundle song.muc out.muc');
  const text = readFileSync(file, 'latin1'), tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(text);
  if (!tag) stop(`${file}: no #opl4wavs`);
  const path = join(dirname(file), tag[1].trim().replace(/^"|"$/g, ''));
  if (!existsSync(path)) stop(`${path}: not there`);
  const pack = readPack(readFileSync(path)), stem = basename(out).replace(/\.[^.]*$/, ''), used = new Map();
  for (const x of pack.instruments.values()) if (/[^ -~]/.test(x.name)) x.name = '';      // (the song may be Shift-JIS)
  const made = unbundleSong(text, pack, (n, inst, ext, bytes) => {
    for (const [name, had] of used) if (name.endsWith(ext) && Buffer.compare(had, bytes) === 0) return name;
    for (let k = 1; ; k++) {
      const name = `${stem}_${n}${k > 1 ? `_${k}` : ''}${ext}`;
      if (!used.has(name)) { used.set(name, bytes); return name; }
    }
  });
  for (const f of made.files) writeFileSync(join(dirname(out), f.name), f.bytes);
  writeFileSync(out, made.text, 'latin1');
  console.log(`${out}: ${made.files.length} files${made.left.length ? `; left as they are (they take one sample of the package): ${made.left.join(' ')}` : ''}`);
} else {
  const pack = open();
  if (what === 'unpack') { if (!rest[0]) stop('unpack file.o4w folder'); mkdirSync(rest[0], { recursive: true }); }
  for (const [n, inst] of pack.instruments) {
    if (what === 'unpack') {
      if (!inst.samples.length) continue;
      const { ext, bytes } = instrumentFile(inst), name = `${String(n).padStart(3, '0')}_${(inst.name || 'wave').replace(/[\\/:*?"<>|\s]+/g, '_')}${ext}`;
      writeFileSync(join(rest[0], name), bytes);
      console.log(name);
    } else {
      const map = inst.map ? inst.map.map((r) => `${noteName(r.lo)}-${noteName(r.hi)}`).join(' ') : '';
      console.log(`@${n}\t${inst.name}\t${inst.samples.map((s) => `${s.fileRate} Hz ${s.bits}b ${s.data.length}${s.loopStart >= 0 ? ' loop' : ''} ${noteName(s.unity)}`).join(' | ')}\tvol ${inst.volume}\t${(instrumentSize(inst).bytes / 1024).toFixed(1)} KB${map ? '\t' + map : ''}`);
    }
  }
}
