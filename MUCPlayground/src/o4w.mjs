// Packages of OPL4 waves (.o4w, docs/OPL4_MML.TXT 3.5, 3.6) from the command line, with the page's own
// reader and writer (opl4-pack.js, opl4-move.js):
//
//   node o4w.mjs pack drums.o4w kick.wav snare.wav 10=piano.fui samples/     (a folder: its .wav and .fui, by name, and its .txt)
//   node o4w.mjs list drums.o4w
//   node o4w.mjs unpack drums.o4w folder                                     (.wav, or .fui for what a wav cannot hold;
//                                      tables.txt, voices.txt, commands.txt for what else it holds)
//   node o4w.mjs bundle song.muc out.muc                                     (the song's #opl4wav lines, tables and OPL voices into out.o4w)
//   node o4w.mjs unbundle song.muc out.muc                                   (the other way: out_*.wav and .fui next to it)
//   node o4w.mjs tables folder drums.o4w newfolder                           (the tables and OPL voices of the folder's songs that
//                                      name this package into it; all of them written to newfolder)
//   node o4w.mjs outside song.mub drums.o4w out.mub                          (a MUB without the samples the package has)
//   node o4w.mjs inside song.mub drums.o4w out.mub                           (the other way: they go into it again)
//                                      (a #mucomsx song's .mub: with its #pcm bank for the .o4w)
//   node o4w.mjs album newfolder songs/ one.muc two.mub                      (the songs as an album: ALBUM.O4W with the OPL4 waves
//                                      of all of them once, and .MUB files that name theirs; docs/OPL4_STREAM_MUB.TXT 8.3.
//                                      The package has the new folder's name; the .muc files are compiled as they are)
//
// pack: 10=file gives the file number 10; the others take the next free numbers, those of a folder
// where every name begins with a number (001_kick.wav, as unpack writes them) that one. An existing
// package among the files puts what it has at its own numbers where those are free. A name
// after a colon (kick.wav:BassDrum) is the instrument's. A .txt or .muc gives the tables (?VE3={...}) and OPL
// voices (@5:{...}) it defines, a .fui of an OPL voice that voice, commands.txt instruments' commands
// (@5:{?VE1 ?KE2}, or @5,80:{...} with a volume of 80). In a .txt the "; name" line above a table is its name.
// bundle, unbundle and tables compile the song before and after (the page's own engine): one that would
// play another way is not written so. --unchecked: not compiled.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { newPack, readPack, writePack, importWaves, instrumentFile, instrumentSize, packSamples, PACK_SLOTS } from '../opl4-pack.js';
import { freeTable, oplVoiceKey, renumberText, songTables, tableKey, tableRows, voiceDef, voiceItem } from '../opl4-pack-edit.js';
import { lastComment, moveFromPack, moveToPack, op3Voices, sameMub, voiceLines, voiceOf } from '../opl4-move.js';
import { parseVoices, readFui } from '../opl-voice.js';
import { noteName } from '../opl4-wave.js';
import { takeSamplesOut, putSamplesIn, samplesOutside } from '../mub-outside.js';
import { albumFolder } from '../mub-share.js';
import { compiled } from './engine-node.mjs';

const unchecked = process.argv.includes('--unchecked');
const [what, file, ...rest] = process.argv.slice(2).filter((x) => x !== '--unchecked');
const stop = (text) => { console.error(text); process.exit(1); };
if (!['pack', 'list', 'unpack', 'bundle', 'unbundle', 'tables', 'outside', 'inside', 'album'].includes(what) || !file) stop('node o4w.mjs pack out.o4w files...  |  list file.o4w  |  unpack file.o4w folder  |  bundle song.muc out.muc  |  unbundle song.muc out.muc  |  tables folder file.o4w newfolder  |  outside song.mub file.o4w out.mub  |  inside song.mub file.o4w out.mub  |  album newfolder songs...');
const open = () => { try { return readPack(readFileSync(file)); } catch (e) { stop(`${file}: ${e.message}`); } };

// A song is taken one character a byte, so that what is not changed stays byte for byte; what goes into a
// package or comes out of it is read as the song is written, UTF-8 or Shift-JIS.
let sjis = null;
function songText(path) {
  const bytes = readFileSync(path), raw = bytes.toString('latin1');
  let utf8 = true;
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { utf8 = false; }
  const decode = (s) => new TextDecoder(utf8 ? 'utf-8' : 'shift_jis').decode(Buffer.from(s, 'latin1'));
  const encode = (s) => {
    if (utf8 && /[^\x00-\x7f]/.test(raw)) return Buffer.from(s, 'utf8').toString('latin1');
    if (!/[^\x00-\x7f]/.test(s)) return s;
    if (!sjis) {
      sjis = new Map();
      const read = new TextDecoder('shift_jis', { fatal: true }), add = (...b) => { try { const c = read.decode(Uint8Array.from(b)); if (!sjis.has(c)) sjis.set(c, String.fromCharCode(...b)); } catch { /* not a character */ } };
      for (let a = 0xa1; a < 0xe0; a++) add(a);
      for (let a = 0x81; a < 0xfd; a++) if (a < 0xa0 || a > 0xdf) for (let b = 0x40; b < 0xfd; b++) add(a, b);
    }
    return [...s].map((c) => (c < '\x80' ? c : sjis.get(c) ?? '?')).join('');
  };
  return { raw, decode, encode };
}
const unquoted = (s) => s.trim().replace(/^"|"$/g, '');
// Files a song names, from its folder: the name as it is, or in other capitals.
const near = (folder) => {
  const have = new Map(readdirSync(folder).map((f) => [f.toLowerCase(), f]));
  return (name) => { const f = have.get(basename(name.replace(/\\/g, '/')).toLowerCase()); return f && statSync(join(folder, f)).isFile() ? { name: f, bytes: new Uint8Array(readFileSync(join(folder, f))) } : null; };
};
// The files of the folder whose names stand in the text.
const namedIn = (folder, text) => readdirSync(folder).filter((f) => text.toLowerCase().includes(f.toLowerCase()) && statSync(join(folder, f)).isFile()).map((f) => ({ name: f, bytes: new Uint8Array(readFileSync(join(folder, f))) }));

// { alike } when both play the same, else what is not so. before, after: [text, files]
async function differs(before, after) {
  const a = await compiled(...before), b = await compiled(...after);
  if (a.error && b.error) return { unsure: `it does not compile as it is (${a.error.split('\n')[0].slice(0, 160)}): not compared` };
  if (a.error) return { unsure: `it compiles now and did not before (${a.error.split('\n')[0].slice(0, 160)})` };
  if (b.error) return { bad: `it would not compile: ${b.error.split('\n')[0].slice(0, 200)}` };
  const alike = sameMub(a.mub, b.mub);
  return alike ? { alike } : { bad: 'its MUB would play another way' };
}
const WHY = { pick: 'a place takes it with a number that a macro makes', macro: 'a macro that OP3 rows and other rows call takes it', users: "the package's instruments take another one of this number",
  full: 'no number is free in the package', bad: 'it is not right, or defined twice', file: 'a file of it is missing or not one this can read', table: 'its commands take a table that stays in the song', pack: 'it is the package\'s', named: "another line takes the package's own instrument of this number" };
const stays = (list) => { const by = new Map(); for (const x of list) by.set(x.why, [...(by.get(x.why) || []), x.what]); return [...by].map(([why, l]) => `; stays in the song: ${l.join(' ')} (${WHY[why]})`).join(''); };
const changed = (made) => [...made.tables.filter((x) => x.key !== x.to).map((x) => `?${x.key}->?${x.to}`), ...made.voices.filter((x) => x.to !== null && x.n !== x.to).map((x) => `@${x.n}->@${x.to}`)];

// A table or voice into a package: its own number, that of the same one there, or a free one. -> the number | null
function addTable(pack, x) {
  const key = x.kind + x.n, at = tableKey(x), had = pack.tables.get(key);
  if (had && tableKey(had) === at) return x.n;
  const alike = [...pack.tables.values()].find((y) => y.kind === x.kind && tableKey(y) === at);
  if (alike) return alike.n;
  const n = had ? freeTable(pack, x.kind) : x.n;
  if (n < 0) return null;
  pack.tables.set(x.kind + n, { ...x, n });
  return n;
}
function addVoice(pack, x) {
  const at = oplVoiceKey(voiceDef(x)), of = (y) => { const v = voiceDef(y); return v && oplVoiceKey(v); }, had = pack.voices.get(x.n);
  if (had && of(had) === at) return x.n;
  const alike = [...pack.voices.values()].find((y) => of(y) === at);
  if (alike) return alike.n;
  let n = x.n;
  if (had) for (n = 0; n < 256 && pack.voices.has(n); n++);
  if (n > 255) return null;
  pack.voices.set(n, { ...x, n });
  return n;
}

if (what === 'pack') {
  const inputs = [], texts = [];
  for (const arg of rest) {
    const m = /^(?:(\d+)=)?(.*?)(?::([^:\\/]+))?$/.exec(arg);
    // (a drive letter, C:\..., is not a name)
    const whole = existsSync(m[1] ? arg.slice(m[1].length + 1) : arg) ? (m[1] ? arg.slice(m[1].length + 1) : arg) : null;
    const path = whole ?? m[2], name = whole ? undefined : m[3];
    if (!existsSync(path)) stop(`${path}: not there`);
    if (statSync(path).isDirectory()) for (const f of readdirSync(path).filter((x) => /\.(wav|fui)$/i.test(x)).sort()) inputs.push({ path: join(path, f), from: path });
    else if (/\.(txt|muc)$/i.test(path)) texts.push(path);
    else inputs.push({ path, name, n: m[1] ? +m[1] : undefined });
  }
  for (const arg of rest) if (existsSync(arg) && statSync(arg).isDirectory()) texts.push(...readdirSync(arg).filter((x) => /\.txt$/i.test(x)).sort().map((x) => join(arg, x)));
  if (!inputs.length && !texts.length) stop('no files');
  // (a folder as unpack writes it: every name begins with its number, and none twice)
  for (const from of new Set(inputs.map((x) => x.from).filter(Boolean))) {
    const mine = inputs.filter((x) => x.from === from), numbers = mine.map((x) => +(/^(\d{3,4})_/.exec(basename(x.path))?.[1] ?? 0));
    if (numbers.every((n) => n >= 1 && n <= PACK_SLOTS) && new Set(numbers).size === numbers.length) mine.forEach((x, i) => { x.own = numbers[i]; x.short = basename(x.path).replace(/^\d+_/, '').replace(/\.[^.]*$/, ''); });
  }
  const pack = newPack(basename(file).replace(/\.o4w$/i, ''));
  const asked = new Set(inputs.filter((x) => x.n !== undefined).map((x) => x.n));
  let slower = 0;
  const moved = [], put = (what, to, n) => { if (n === null) stop(`${what}: no number is free`); if (n !== to) moved.push(`${what}->${n}`); return n; };
  const items = (list, voices) => {
    const to = new Map(list.map((t) => [t.kind + t.n, put(`?${t.kind}${t.n}`, t.n, addTable(pack, t))]));
    for (const v of voices) put(`@${v.n}`, v.n, addVoice(pack, v));
    return (commands) => renumberText(commands || '', (p) => to.get(p.kind + p.n) ?? p.n);
  };
  for (const x of inputs) {
    const data = new Uint8Array(readFileSync(x.path));
    // An OPL voice's .fui: a voice of the package.
    let voice = null;
    if (/\.fui$/i.test(x.path)) try { voice = readFui(data).voice; } catch { /* a wave's */ }
    if (voice) {
      let n = x.n ?? x.own ?? 1;
      if (x.n === undefined && x.own === undefined) while (n < 256 && pack.voices.has(n)) n++;
      if (n > 255 || (pack.voices.has(n) && x.n !== undefined)) stop(`${x.path}: voice number ${n} is taken or not 0 to 255`);
      items([], [voiceItem(n, x.name ? { ...voice, name: x.name } : voice)]);
      continue;
    }
    let got, follow = null;
    if (/\.o4w$/i.test(x.path)) try { const from = readPack(data); follow = items([...from.tables.values()], [...from.voices.values()]); } catch (e) { stop(`${x.path}: ${e.message}`); }
    try { got = await importWaves(x.path, data); } catch (e) { stop(`${x.path}: ${e.message}`); }
    if (!got.list.length && !follow) stop(`${x.path}: not a wav, .fui or .o4w this can read`);
    slower += got.slower;
    for (const { inst, n: own } of got.list) {
      let n = x.n ?? own ?? x.own;
      if (follow) inst.commands = follow(inst.commands);
      if (x.short && /\.wav$/i.test(x.path)) inst.name = x.short;
      if (x.n !== undefined && (x.n < 1 || x.n > PACK_SLOTS || pack.instruments.has(x.n))) stop(`${x.path}: number ${x.n} is taken or not 1 to ${PACK_SLOTS}`);
      if (n === undefined || pack.instruments.has(n)) for (n = 1; n <= PACK_SLOTS && (pack.instruments.has(n) || asked.has(n)); n++);
      if (n > PACK_SLOTS) stop(`${x.path}: a package holds ${PACK_SLOTS} instruments`);
      if (x.name) inst.name = x.name;
      pack.instruments.set(n, inst);
    }
  }
  for (const path of texts) {
    const { raw, decode } = songText(path), text = decode(raw).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), txt = /\.txt$/i.test(path);
    let any = false;
    if (/commands\.txt$/i.test(path)) {
      for (const m of text.matchAll(/^[ \t]*@(\d+)[ \t]*(?:,[ \t]*(\d+)[ \t]*)?:[ \t]*\{([^}]*)\}/gm)) {
        const inst = pack.instruments.get(+m[1]);
        if (!inst) stop(`${path}: there is no instrument ${m[1]}`);
        inst.commands = m[3].trim(); any = true;
        if (m[2] !== undefined) { if (+m[2] > 100) stop(`${path}: @${m[1]}: a volume is 0 to 100`); inst.volume = +m[2]; }
      }
    } else {
      // (a text of tables has no WAV rows, which make a ?KT one of cents)
      const lines = text.split('\n'), tables = songTables(txt ? [...lines, 'WAVA'] : lines), found = parseVoices(text);
      const wrong = tables.find((d) => !d.item);
      if (wrong) stop(`${path}: line ${wrong.row}: ?${wrong.kind}${wrong.n} is not right`);
      if (txt && found.errors.length) stop(`${path}: line ${found.errors[0].line}: @${found.errors[0].n} is not an OPL voice`);
      const above = (row) => (txt ? /^\s*;\s*(.*\S)/.exec(lines[row - 2] ?? '')?.[1] ?? '' : '');
      items(tables.map((d) => ({ ...d.item, name: lastComment(lines[d.endRow - 1], d.def.stop - d.def.src.lastIndexOf('\n')) || above(d.row) })), found.list.map((v) => voiceOf(lines, v, (s) => s)));
      any = tables.length + found.list.length > 0;
    }
    if (!any) stop(`${path}: no tables, OPL voices or commands in it`);
  }
  let bytes;
  try { bytes = writePack(pack); } catch (e) { stop(e.message); }
  writeFileSync(file, bytes);
  const more = [[pack.tables.size, 'tables'], [pack.voices.size, 'OPL voices']].filter(([n]) => n).map(([n, s]) => `${n} ${s}, `).join('');
  console.log(`${file}: ${pack.instruments.size} instruments, ${packSamples(bytes)} samples, ${more}${bytes.length} bytes${moved.length ? `; other numbers: ${moved.join(' ')}` : ''}${slower ? `; ${slower} sample(s) too long for the OPL4 made slower (a lower rate) to fit` : ''}`);
} else if (what === 'bundle') {
  const out = rest[0];
  if (!out) stop('bundle song.muc out.muc');
  const { raw, decode } = songText(file), find = near(dirname(file) || '.'), getFile = (name) => find(decode(name))?.bytes ?? null;
  const tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(raw), name = basename(out).replace(/\.[^.]*$/, '') + '.o4w';
  const had = tag && getFile(unquoted(tag[1])), pack = had ? readPack(had) : newPack(name.replace(/\.o4w$/, ''));
  if (tag && !had) stop(`${file}: ${decode(unquoted(tag[1]))} is not there`);
  const made = moveToPack(raw, pack, { tables: 'all', voices: 'all', waves: 'all', file: name, getFile, decode });
  if (made.missing.length) stop(`${file}: ${made.missing.join(', ')} is not there, or not one this can read`);
  if (!made.waves.length && !made.tables.length && !made.voices.length) stop(`${file}: nothing in it that can go into a package${stays(made.left)}`);
  let bytes;
  try { bytes = writePack(made.pack); } catch (e) { stop(`${file}: ${e.message}`); }
  const text = made.text.replace(/^#opl4wavs[ \t]+[^;\r\n]+/im, `#opl4wavs ${name}`), files = namedIn(dirname(file) || '.', decode(raw));
  const check = unchecked ? {} : await differs([decode(raw), files], [decode(text), [...files.filter((f) => f.name.toLowerCase() !== name.toLowerCase()), { name, bytes }]]);
  if (check.bad) stop(`${file}: not bundled: ${check.bad}`);
  writeFileSync(out, text, 'latin1');
  writeFileSync(join(dirname(out), name), bytes);
  const parts = [[made.waves.length, 'instruments'], [made.tables.length, 'tables'], [made.voices.length, 'OPL voices']].filter(([n]) => n).map(([n, s]) => `${n} ${s}`).join(', ');
  const waves = made.left.filter((x) => x.what[0] === '#').map((x) => x.what.replace('#opl4wav ', ''));
  console.log(`${out}: ${parts} in ${name} (${bytes.length} bytes)${changed(made).length ? `; other numbers: ${changed(made).join(' ')}` : ''}${waves.length ? `; left as they are: ${waves.join(' ')}` : ''}${stays(made.left.filter((x) => x.what[0] !== '#'))}${check.unsure ? `; ${check.unsure}` : ''}`);
} else if (what === 'tables') {
  const [packPath, to] = rest;
  if (!packPath || !to) stop('tables folder drums.o4w newfolder');
  const packFile = existsSync(packPath) ? packPath : join(file, packPath);
  if (!existsSync(packFile)) stop(`${packPath}: not there`);
  if (existsSync(to) && readdirSync(to).length) stop(`${to}: is not empty`);
  const name = basename(packFile), before = new Uint8Array(readFileSync(packFile)), find = near(file);
  let pack;
  try { pack = readPack(before); } catch (e) { stop(`${packFile}: ${e.message}`); }
  const songs = [], others = [];
  for (const f of readdirSync(file).filter((x) => /\.muc$/i.test(x)).sort()) {
    const s = songText(join(file, f)), tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(s.raw);
    if (tag && basename(s.decode(unquoted(tag[1])).replace(/\\/g, '/')).toLowerCase() === name.toLowerCase()) songs.push({ f, ...s }); else others.push(f);
  }
  if (!songs.length) stop(`${file}: no song with #opl4wavs ${name}`);
  // Numbers that OP3 rows of any of them take for voices of the YM2608.
  const avoid = new Set();
  for (const s of songs) {
    const lines = s.raw.replace(/\r/g, '').split('\n'), used = op3Voices(lines), own = new Set(parseVoices(lines.join('\n')).list.map((x) => x.n));
    for (const n of [...used.picks.map((p) => p.n), ...used.shared]) if (!own.has(n) && !pack.voices.has(n)) avoid.add(n);
  }
  // (there are 16 numbers of ?KT: the tables that most songs have get theirs first)
  const often = new Map();
  for (const s of songs) for (const d of songTables(s.raw.replace(/\r/g, '').split('\n'))) if (d.kind === 'KT' && d.item) { const k = tableKey(d.item), x = often.get(k) || { count: 0, item: { ...d.item, text: s.decode(d.item.text) } }; x.count++; often.set(k, x); }
  for (const x of [...often.values()].filter((y) => y.count > 1).sort((x, y) => y.count - x.count)) addTable(pack, x.item);
  for (const s of songs) { s.made = moveToPack(s.raw, pack, { tables: 'all', voices: 'all', decode: s.decode, avoid }); pack = s.made.pack; }
  let bytes;
  try { bytes = writePack(pack); } catch (e) { stop(e.message); }
  mkdirSync(to, { recursive: true });
  const copy = new Map();
  let unsure = 0;
  const same = { bytes: 0, tags: 0, play: 0 };
  for (const s of songs) {
    const files = namedIn(file, s.decode(s.raw)).filter((f) => f.name.toLowerCase() !== name.toLowerCase()), run = (text) => differs([s.decode(s.raw), [...files, { name, bytes: before }]], [s.decode(text), [...files, { name, bytes }]]);
    let text = s.made.text, note = '', check = unchecked ? {} : await run(text);
    if (check.bad) {
      note = `; NOT changed: ${check.bad}`; text = s.raw;
      const again = await run(text);
      if (again.bad) stop(`${s.f}: with the package's new tables ${again.bad}`);
      s.made = { tables: [], voices: [], left: [], picks: 0 };
    } else if (check.unsure) { unsure++; note = `; ${check.unsure}`; } else if (!unchecked) same[check.alike]++;
    writeFileSync(join(to, s.f), text, 'latin1');
    for (const f of files) copy.set(f.name, f.bytes);
    const m = s.made, other = changed(m);
    console.log(`${s.f}: ${m.tables.length} tables, ${m.voices.length} OPL voices; ${s.raw.length} -> ${text.length} bytes${other.length ? `; ${m.picks} places have other numbers: ${other.join(' ')}` : ''}${stays(m.left)}${note}`);
  }
  for (const [f, b] of copy) writeFileSync(join(to, f), b);
  writeFileSync(join(to, name), bytes);
  console.log(`${join(to, name)}: ${pack.tables.size} tables, ${pack.voices.size} OPL voices, ${pack.instruments.size} instruments, ${bytes.length} bytes (${before.length} before)${unchecked ? '' : `; the MUBs of ${songs.length} songs against those before: ${[[same.bytes, 'the same bytes'], [same.tags, 'the same bytes but for the #opl4wav lines kept in them as text'], [same.play, 'the same writes and sounds'], [unsure, 'not compared']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ')}`}${others.length ? `; not songs of this package: ${others.join(', ')}` : ''}`);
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
} else if (what === 'album') {
  // (a new folder, so that nothing of another album stays among these files)
  if (!rest.length) stop('album newfolder songs... (.muc, .mub, folders)');
  if (existsSync(file) && (!statSync(file).isDirectory() || readdirSync(file).length)) stop(`${file}: there already, and not empty`);
  const paths = rest.flatMap((p) => { if (!existsSync(p)) stop(`${p}: not there`); return statSync(p).isDirectory() ? readdirSync(p).filter((f) => /\.(muc|mub)$/i.test(f)).sort().map((f) => join(p, f)) : [p]; });
  if (!paths.length) stop('no .muc or .mub files');
  const songs = [];
  let failed = 0;
  const leave = (path, why) => { failed++; console.error(`${path}: left out: ${why}`); };
  for (const path of paths) {
    const folder = dirname(path) || '.', find = near(folder);
    let mub = new Uint8Array(readFileSync(path));
    if (/\.muc$/i.test(path)) {
      const { raw, decode } = songText(path), text = decode(raw), files = namedIn(folder, text);
      for (const n of ['voice.dat', 'mucompcm.bin']) { const f = find(n); if (f && !files.some((x) => x.name === f.name)) files.push(f); }
      const made = await compiled(text, files);
      if (made.error) { leave(path, made.error.split('\n')[0].slice(0, 200)); continue; }
      mub = made.mub;
    }
    let need;
    try { need = samplesOutside(mub); } catch (e) { leave(path, e.message); continue; }
    if (need) {
      const pack = find(need.name), made = putSamplesIn(mub, pack ? [pack.bytes] : []);
      if (made.missing) { leave(path, `${made.missing} of its samples are not in ${need.name}`); continue; }
      mub = made.mub;
    }
    songs.push({ name: `${basename(path).replace(/\.[^.]*$/, '')}.mub`, mub });
  }
  if (!songs.length) stop('no song is left');
  const made = albumFolder(songs, basename(file).replace(/\./g, '_'));
  mkdirSync(file, { recursive: true });
  for (const f of made.files) writeFileSync(join(file, f.name), f.data);
  made.songs.forEach((s, i) => console.log(`${made.names[i].padEnd(12)}  ${s.name}: ${songs[i].mub.length} -> ${s.mub.length} bytes, ${s.shared} waves`));
  console.log(`${file}: ${songs.length} songs${made.packs.length ? `, ${made.packs.map((p) => `${p.name} (${p.data.length} bytes)`).join(', ')}: ${made.kept} waves for ${made.waves}, ${made.after} bytes of sound for ${made.before}` : ', none with OPL4 waves: no package'}${made.whole.length ? `; with their waves inside: ${made.whole.join(', ')}` : ''}${failed ? `; ${failed} left out` : ''}`);
  if (failed) process.exitCode = 1;
} else if (what === 'unbundle') {
  const out = rest[0];
  if (!out) stop('unbundle song.muc out.muc');
  const { raw: text, decode, encode } = songText(file), tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(text);
  if (!tag) stop(`${file}: no #opl4wavs`);
  const had = near(dirname(file) || '.')(decode(unquoted(tag[1])));
  if (!had) stop(`${join(dirname(file), decode(unquoted(tag[1])))}: not there`);
  const pack = readPack(had.bytes), stem = basename(out).replace(/\.[^.]*$/, ''), used = new Map();
  for (const x of pack.instruments.values()) if (/[^ -~]/.test(x.name)) x.name = '';      // (the song may be Shift-JIS)
  const made = moveFromPack(text, pack, (n, inst, ext, bytes) => {
    for (const [name, had] of used) if (name.endsWith(ext) && Buffer.compare(had, bytes) === 0) return name;
    for (let k = 1; ; k++) {
      const name = `${stem}_${n}${k > 1 ? `_${k}` : ''}${ext}`;
      if (!used.has(name)) { used.set(name, bytes); return name; }
    }
  }, { encode });
  const files = namedIn(dirname(file) || '.', decode(text)), check = unchecked ? {} : await differs([decode(text), files], [decode(made.text), [...files, ...made.files]]);
  for (const f of made.files) writeFileSync(join(dirname(out), f.name), f.bytes);
  writeFileSync(out, made.text, 'latin1');
  console.log(`${out}: ${made.files.length} files${made.left.length ? `; left as they are (they take one sample of the package): ${made.left.join(' ')}` : ''}${made.tables || made.voices ? `; ${made.tables} tables, ${made.voices} OPL voices` : ''}${check.bad ? `; NOT the same song: ${check.bad}` : check.unsure ? `; ${check.unsure}` : ''}`);
} else {
  const pack = open();
  if (what === 'unpack') { if (!rest[0]) stop('unpack file.o4w folder'); mkdirSync(rest[0], { recursive: true }); }
  const kept = [], volume = (inst) => (inst.volume ?? 100);
  for (const [n, inst] of pack.instruments) {
    if (what === 'unpack') {
      if (inst.commands?.trim() || volume(inst) !== 100) kept.push(`@${n}${volume(inst) !== 100 ? `,${volume(inst)}` : ''}:{${(inst.commands || '').trim().replace(/\}/g, ')')}${/;[^\n]*$/.test((inst.commands || '').trim()) ? '\n' : ''}}`);
      if (!inst.samples.length) continue;
      const { ext, bytes } = instrumentFile(inst), name = `${String(n).padStart(3, '0')}_${(inst.name || 'wave').replace(/[\\/:*?"<>|\s]+/g, '_')}${ext}`;
      writeFileSync(join(rest[0], name), bytes);
      console.log(name);
    } else {
      const map = inst.map ? inst.map.map((r) => `${noteName(r.lo)}-${noteName(r.hi)}`).join(' ') : '';
      console.log(`@${n}\t${inst.name}\t${inst.samples.map((s) => `${s.fileRate} Hz ${s.bits}b ${s.data.length}${s.loopStart >= 0 ? ' loop' : ''} ${noteName(s.unity)}`).join(' | ')}\tvol ${inst.volume}\t${(instrumentSize(inst).bytes / 1024).toFixed(1)} KB${map ? '\t' + map : ''}${inst.commands?.trim() ? `\t{${inst.commands.trim().replace(/\s*\n\s*/g, ' / ')}}` : ''}`);
    }
  }
  const tables = [...pack.tables.values()], voices = [...pack.voices.values()];
  if (what === 'unpack') {
    // (the name on the line above: "; Slow vibrato")
    const save = (name, rows) => { if (rows.length) { writeFileSync(join(rest[0], name), rows.join('\n') + '\n'); console.log(name); } };
    save('tables.txt', tables.flatMap((x) => [...(x.name ? [`; ${x.name}`] : []), ...tableRows(x), '']));
    save('voices.txt', voices.flatMap((x) => [...voiceLines(x), '']));
    save('commands.txt', kept);
  } else {
    for (const x of tables) console.log(`?${x.kind}${x.n}\t${x.name}\t${x.kind === 'KE' && (x.speed !== 100 || x.depth !== 100) ? `speed ${x.speed}, depth ${x.depth}\t` : ''}${x.text.replace(/;[^\n]*/g, '').replace(/\s+/g, ' ').trim().slice(0, 100)}`);
    for (const x of voices) { const v = voiceDef(x); console.log(`OPL @${x.n}\t${x.name}\t${v ? `${v.ops} operators, FB ${v.fb}, ALG ${v.alg}` : 'not right'}`); }
  }
}
