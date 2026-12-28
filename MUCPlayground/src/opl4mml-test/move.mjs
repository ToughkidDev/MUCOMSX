// Songs moved into a package and out of it (opl4-move.js, docs/OPL4_MML.TXT 3.6 (6)), as the page's bank and o4w.mjs do it:
//
//   node move.mjs <folder with the wavs, songs and their files> [--part=1/4] [name ...]
//
// Every song's tables, OPL voices and #opl4wav lines go into a package that has other tables and voices
// under the numbers the song has them at, so each gets another number; then all of it comes out into the text again.
// The MUBs of the page's engine must play the same each time (sameMub).
import { readFileSync, readdirSync } from 'node:fs';
import { moveToPack, moveFromPack, sameMub } from '../../opl4-move.js';
import { newPack, readPack, writePack } from '../../opl4-pack.js';
import { newTable, songTables, voiceItem } from '../../opl4-pack-edit.js';
import { newVoice, parseVoices } from '../../opl-voice.js';
import { compiled } from '../engine-node.mjs';
const [dir, ...rest] = process.argv.slice(2), part = /--part=(\d+)\/(\d+)/.exec(rest.join(' ')) || [0, 1, 1], names = rest.filter((x) => !x.startsWith('--'));
const all = readdirSync(dir), near = new Map(all.map((f) => [f.toLowerCase(), f])), read = (f) => ({ name: f, bytes: new Uint8Array(readFileSync(`${dir}/${f}`)) });
const files = all.filter((f) => /\.(wav|voice|BIN|MDA|dat|fui|o4w)$/i.test(f) && !/\.out\.wav$/.test(f)).map(read);
const songs = (names.length ? names.map((n) => (/\.muc$/i.test(n) ? n : `${n}.muc`)) : all.filter((f) => /\.muc$/i.test(f) && !/^pack-(back-)?.*\.muc$/.test(f)).sort()).filter((_, i) => i % part[2] === part[1] - 1);
const getFile = (name) => { const f = near.get(name.split(/[\\/]/).pop().toLowerCase()); return f ? read(f).bytes : null; };
let good = 0, none = 0, bad = 0, renumbered = 0, left = 0;
for (const f of songs) {
  const text = readFileSync(`${dir}/${f}`, 'latin1'), tag = /^#opl4wavs[ \t]+([^;\r\n]+)/im.exec(text), had = tag && getFile(tag[1].trim());
  const lines = text.replace(/\r/g, '').split('\n'), pack = had ? readPack(had) : newPack('p');
  for (const d of songTables(lines)) if (!pack.tables.has(d.kind + d.n)) pack.tables.set(d.kind + d.n, { ...newTable(d.kind, d.n), text: d.kind === 'KT' ? Array(12).fill(7).join() : d.kind === 'VE' ? '3%3' : '1%3' });
  for (const v of parseVoices(lines.join('\n')).list) if (!pack.voices.has(v.n)) pack.voices.set(v.n, voiceItem(v.n, { ...newVoice(2), fb: 5 }));
  const made = moveToPack(text, pack, { tables: 'all', voices: 'all', waves: 'all', file: 'moved.o4w', getFile });
  if (!made.tables.length && !made.voices.length && !made.waves.length) { none++; continue; }
  const moved = made.text.replace(/^#opl4wavs[ \t]+[^;\r\n]+/im, '#opl4wavs moved.o4w'), bytes = writePack(made.pack);
  // (each file a name of its own)
  const said = [];
  let k = 0; const own = new Map(), again = moveFromPack(moved, readPack(bytes), (n, inst, ext, b) => { const key = `${b.length}:${b.reduce((h, x) => (h * 31 + x) | 0, 0)}`; if (!own.has(key)) own.set(key, `out_${n}_${k++}${ext}`); return own.get(key); });
  const a = await compiled(text, files), b = await compiled(moved, [...files, { name: 'moved.o4w', bytes }]), c = await compiled(again.text, [...files, ...again.files, { name: 'moved.o4w', bytes }]);
  if (a.error) { said.push(`does not compile as it is: ${a.error.slice(0, 80)}`); none++; }
  else {
    const one = b.error ? '' : sameMub(a.mub, b.mub), two = c.error ? '' : sameMub(a.mub, c.mub), waves = made.waves.length > 0;
    if (!one || (one === 'play' && !waves)) said.push(`FAIL into the package: ${b.error || one || 'plays another way'}`);
    if (!two && !(c.error && /at most/.test(c.error))) said.push(`FAIL out of it: ${c.error || 'plays another way'}`);
    if (said.length) bad++; else good++;
  }
  renumbered += made.picks; left += made.left.length;
  if (said.length || made.left.length) console.log(f, said.join('; '), made.left.map((x) => `${x.what}: ${x.why}`).join(', '));
}
console.log(`${good} songs play the same in and out of a package (${renumbered} places with other numbers, ${left} things stayed), ${none} with nothing to move or not compiling, ${bad} DIFFER`);
process.exit(bad ? 1 : 0);
