// node notes.mjs <x.vgm>   (streams.py runs it)
// The notes the page's tracker shows for a file (chip-notes.js): a line a track, its name and
// its notes, each a note number or the drums hit.
import { readFileSync } from 'node:fs';
import { chipNotes } from '../../chip-notes.js';
const { tracks } = await chipNotes(new Uint8Array(readFileSync(process.argv[2])));
for (const t of tracks) console.log(t.name + ':', t.events.filter((e) => e.kind === 'note').map((e) => e.label ?? e.midi).join(' '));
