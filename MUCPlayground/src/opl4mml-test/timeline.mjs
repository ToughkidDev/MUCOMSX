// The tracker view's reading of a song (mml-timeline.js) against the compiler's play positions.
//   node timeline.mjs folder name [name ...]
// For each song: folder/name.muc and folder/name.pos (NativeCheck with POSITIONS=file: tick, key,
// row, column, length a line). Every position of an OP3, WAV, RHTM or ADPB row must be a note or a
// rest of that row's track at the same tick, written at the same place (or inside one that is
// still going on, written there); and every note and rest
// the timeline has in the ticks the compiler played must have its position. (The file's first line
// names the OP3 rows that play YM2608 voices.)
// Prints a line a song: "name ok N" or "name FAIL ...".
import { readFileSync } from 'node:fs';
import { timeline } from '../../mml-timeline.js';

const nameOf = (key) => {
  const chip = Math.floor(key / 1000), part = Math.floor((key % 1000) / 10), page = key % 10;
  const base = chip === 7 ? 'OP3' + String.fromCharCode(65 + part) : chip === 8 ? 'WAV' + String.fromCharCode(65 + part) : part ? 'ADPB' : 'RHTM';
  return base + (page || '');
};
const [folder, ...names] = process.argv.slice(2);
for (const name of names) {
  const text = readFileSync(`${folder}/${name}.muc`, 'latin1').replace(/\r/g, '');
  let pos;
  let compat = [];
  try {
    const rows = readFileSync(`${folder}/${name}.pos`, 'utf8').trim().split('\n').filter(Boolean);
    compat = rows[0].split(' ').slice(1);
    pos = rows.slice(1).map((l) => l.split(' ').map(Number));
  } catch { console.log(`${name} none`); continue; }
  // A row with a YM2608 voice is played by that chip's driver: its places are the driver's (a
  // tied note's is the note after the &, a repeat's place is not reported twice). They are looked
  // at as places of the row's notes, not tick by tick.
  const driven = (track) => compat.includes(track.slice(0, 4));
  const tracks = new Map(timeline(text).map((t) => [t.name, t]));
  const bad = [];
  let n = 0, last = 0, others = 0;
  const seen = new Map();
  for (const [tick, key, row, col] of pos) {
    if (key < 7000) { others++; continue; }
    const track = tracks.get(nameOf(key));
    n++; last = Math.max(last, tick);
    if (!track) { bad.push(`${nameOf(key)} is not a track`); continue; }
    if (driven(track.name)) {
      n--; others++;
      if (!track.events.some((e) => e.src.row === row && (e.src.col + 1 === col || e.src.brace + 1 === col))) bad.push(`${nameOf(key)} at ${row}:${col} is no note of the row`);
      continue;
    }
    // (a song that repeats: the compiler goes on, the timeline has one pass)
    let t = tick;
    if (t >= track.end && track.loopTick !== null && track.end > track.loopTick) t = track.loopTick + ((t - track.end) % (track.end - track.loopTick));
    // (a place further on in the row while its note or rest goes on: a ^, a note tied with &, a slide's second step)
    const ev = track.events.find((e) => e.tick === t && e.src.row === row && (e.src.col + 1 === col || e.src.brace + 1 === col))
      || track.events.find((e) => e.tick < t && t < e.tick + e.len && e.src.row === row && col > e.src.col);
    if (!ev) { bad.push(`${nameOf(key)} tick ${tick} at ${row}:${col}`); continue; }
    if (!seen.has(track.name)) seen.set(track.name, new Set());
    seen.get(track.name).add(ev);
  }
  // what the timeline has and the compiler did not report (within the ticks it played)
  for (const [tname, track] of tracks) {
    if (!/^(OP3|WAV|RHTM|ADPB)/.test(tname) || driven(tname)) continue;
    for (const ev of track.events) if (ev.tick <= last && ev.len > 0 && !seen.get(tname)?.has(ev)) bad.push(`${tname} tick ${ev.tick} at ${ev.src.row}:${ev.src.col + 1} is not played`);
  }
  console.log(bad.length ? `${name} FAIL ${bad.length} of ${n}: ${bad.slice(0, 4).join('; ')}` : `${name} ok ${n} ${others}`);
}
