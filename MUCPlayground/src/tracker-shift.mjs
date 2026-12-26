// K n and k n in the tracker's reading (mml-timeline.js): the notes it shows are the notes that
// sound, on the rows of OPL4 MML and on the parts mucomDotNET's compiler reads (the two add up;
// KD is another command).   node MUCPlayground/src/tracker-shift.mjs
import { timeline } from '../mml-timeline.js';
const notes = (text) => Object.fromEntries(timeline(text).map((t) => [t.name, t.events.filter((e) => e.kind === 'note').map((e) => `${e.midi}${e.shift ? `(${e.shift})` : ''}`).join(' ')]));
let failed = 0;
const want = (what, got, expected) => { const ok = JSON.stringify(got) === JSON.stringify(expected); if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(got)); };
want('K and k add up on a part of the YM2608; G has none', notes('#title x\nA K2 o4 l4 c d k-1 e K0 f k0 g\nD o4 K12 c\nG @1 c\nK K3 o2 c\n'),
  { A: '62(2) 64(2) 65(1) 64(-1) 67', D: '72(12)', G: '84', K: '39(3)' });
want('KD (key-on delay) is not a shift', notes('#title x\n#driver mucomdotnet\nA o4 l4 K-3 c KD1,2,3,4 d\n'), { A: '57(-3) 59(-3)' });
want('a row of OPL4 MML', notes('#title x\n#opl4wav 1, T, t.wav, 100\nWAVA @1 o4 l4 K2 c k1 d\n'), { WAVA: '62(2) 65(3)' });
process.exit(failed ? 1 : 0);
