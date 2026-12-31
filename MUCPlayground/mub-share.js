// The .mub files of an album with the waves of all its songs once, in one package beside them
// (docs/OPL4_STREAM_MUB.TXT section 8.3):
//
//   ALBUM.O4W   TRACK01.MUB   TRACK02.MUB ...
//
// A compiled OPL4 MUB (msPs 0101, 0102) holds its waves as the OPL4's RAM is to have them: the #pcm
// bank's ADPCM decoded, made louder and put in 8 or 12 bits by the compiler. Those bytes go into a
// package as they are, and the .mub becomes an msPs 0103 (mub-outside.js) that names the ones it plays.
// So who opens it reads bytes and sends them; nothing is left to decode. Every .mub is checked: with
// its samples put in again it is the compiled one, byte for byte, or it stays as compiled.
import { crc32 } from './zip.js';
import { takeSamplesOut, putSamplesIn, wavesOfMub } from './mub-outside.js';
import { PACK_SAMPLES, newPack, plainInstrument, writePack } from './opl4-pack.js';
import { unpack12 } from './opl4-wave.js';

// ---------------------------------------------------------------- names as MSX-DOS has them (8.3)
const DEVICES = /^(CON|AUX|NUL|PRN|LST|CRT|CLOCK\$|COM\d|LPT\d)$/;
const plainStem = (name) => {
  const s = name.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').normalize('NFKD').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 8);
  return DEVICES.test(s) ? s.slice(0, 7) + '_' : s;
};
// Names -> as many 8.3 names with this ending, none twice (taken: a Set of stems that are gone, added to).
// One that is 8.3 already stays; of the others the letters and digits, and _2, _3 ... where two are alike.
export function dosNames(names, ext, taken = new Set()) {
  const stems = names.map((n) => { const s = plainStem(n); return s && s === n.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').toUpperCase() && !taken.has(s) && taken.add(s) ? s : null; });
  return names.map((n, i) => {
    let s = stems[i] || plainStem(n) || `SONG${String(i + 1).padStart(2, '0')}`;
    if (!stems[i]) {
      for (let k = 2, stem = s; taken.has(s); k++) s = `${stem.slice(0, 7 - String(k).length)}_${k}`;
      taken.add(s);
    }
    return `${s}.${ext}`;
  });
}

// ---------------------------------------------------------------- the package
// A wave's sound as a sample of a package. Its rate is not in a MUB (the notes set the chip's pitch):
// 16 kHz is written, which only counts when the package is opened as one of instruments.
const RATE = 16000;
function sampleOf(w, name) {
  const n = w.count, b = w.bytes;
  let data;
  if (w.bits === 12) data = Int16Array.from(unpack12(b, n));
  else { data = new Int16Array(n); for (let i = 0; i < n; i++) data[i] = w.bits === 8 ? b[i] << 8 : (b[2 * i] << 8) | b[2 * i + 1]; }
  // (What plays once has the chip repeat the silence at its end.)
  const loops = w.start < n && data.subarray(w.start).some((x) => x);
  return { name, bits: w.bits, data, fileRate: RATE, unity: 60, rate: RATE, loopStart: loops ? w.start : -1, loopEnd: loops ? n : -1 };
}
const alike = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// songs: [{ name, mub }] (any .mub; one without OPL4 waves of its own stays as it is), name: the package's, without its ending.
// -> { packs: [{ name, data, waves }], songs: [{ name, mub, shared: how many of its waves are in a package }],
//      waves: of all songs together, kept: different ones, before, after: bytes of the sound data, whole: names of songs that did not come back the same, and hold their waves }
// More than 1024 different waves go on in a second package (a song has at most 128).
// (taken: names, without their ending, that a package beside these has.)
export function shareWaves(songs, name, taken = new Set()) {
  const groups = [], made = [];
  let group = null, waves = 0, before = 0;
  for (const song of songs) {
    const mine = wavesOfMub(song.mub).map((w) => ({ ...w, key: `${w.bits}/${w.bytes.length}/${crc32(w.bytes)}` }));
    // (the same key and other bytes: told apart by a number)
    const find = (g, w) => { for (let k = 0; ; k++) { const key = `${w.key}/${k}`, had = g.waves.get(key); if (!had || alike(had.bytes, w.bytes)) return [key, had]; } };
    let fresh = group ? new Set(mine.map((w) => find(group, w)).filter(([, had]) => !had).map(([key]) => key)).size : 0;
    if (mine.length && (!group || group.waves.size + fresh > PACK_SAMPLES)) groups.push(group = { waves: new Map(), songs: [] });
    for (const w of mine) {
      const [key, had] = find(group, w);
      if (!had) group.waves.set(key, { ...w, name: `${song.name.replace(/\.[^.]*$/, '')} ${group.waves.size + 1}` });
      waves++; before += w.bytes.length;
    }
    const x = { name: song.name, mub: song.mub, shared: 0 };
    made.push(x);
    if (mine.length) group.songs.push(x);
  }
  const packs = [], whole = [];
  const names = dosNames(groups.map((_, i) => (i ? `${plainStem(name).slice(0, 7 - String(i + 1).length) || 'ALBUM'}_${i + 1}` : plainStem(name) || 'ALBUM')), 'O4W', taken);
  groups.forEach((g, i) => {
    const pack = newPack(names[i].replace(/\.O4W$/, ''));
    [...g.waves.values()].forEach((w, k) => pack.instruments.set(k + 1, plainInstrument(sampleOf(w, w.name))));
    const data = writePack(pack);
    let used = 0;
    for (const x of g.songs) {
      const out = takeSamplesOut(x.mub, data, names[i]);
      const back = out && putSamplesIn(out.mub, [data]);
      if (!back || back.missing || !alike(back.mub, x.mub)) { whole.push(x.name); continue; }
      x.mub = out.mub; x.shared = out.pieces; used++;
    }
    if (used) packs.push({ name: names[i], data, waves: g.waves.size });
  });
  return { packs, songs: made.map(({ name, mub, shared }) => ({ name, mub, shared })), waves, kept: groups.reduce((n, g) => n + g.waves.size, 0), before,
    after: groups.reduce((n, g) => n + [...g.waves.values()].reduce((m, w) => m + w.bytes.length, 0), 0), whole };
}

// The album's folder: [{ name, data }] with 8.3 names, and LIST.TXT saying which song is which
// where a name had to change. songs: [{ name, mub }]
export function albumFolder(songs, name) {
  const made = shareWaves(songs, name), names = dosNames(songs.map((s) => s.name), 'MUB');
  const files = [...made.packs.map((p) => ({ name: p.name, data: p.data })), ...made.songs.map((s, i) => ({ name: names[i], data: s.mub }))];
  if (songs.some((s, i) => s.name.toUpperCase() !== names[i])) files.push({ name: 'LIST.TXT', data: new TextEncoder().encode(`\uFEFF${songs.map((s, i) => `${names[i].padEnd(12)}  ${s.name}`).join('\r\n')}\r\n`) });
  return { ...made, files, names };
}
