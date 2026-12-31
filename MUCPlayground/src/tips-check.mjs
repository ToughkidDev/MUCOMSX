// Every command, tag and part name has an explanation at the caret (mml-tips.js), in every language:
//   node src/tips-check.mjs [song.muc ...]
// Without songs: a line of every kind of row with all the commands its compiler takes (msub.cs FCOMS,
// muc88.cs, Opl4Mml.cs, MsxMmlSyntax.cs), the tags, the voices, waves and tables. Each character that is
// no space must be on a word with a title and a text, of its own command.
import { readFileSync } from 'node:fs';
import { tipAt } from '../mml-tips.js';
import { timeline } from '../mml-timeline.js';

const songs = process.argv.slice(2);
let bad = 0, places = 0;
const LANGS = ['en', 'ko', 'ja'];
export function check(name, lines) {
  let tl = null;
  const tm = () => (tl ||= timeline(lines.join('\n')));
  lines.forEach((l, k) => {
    for (let c = 0; c < l.length; c++) {
      if (!l[c].trim()) continue;
      places++;
      for (const lang of LANGS) {
        const t = tipAt(lines, k + 1, c + 1, lang, tm);
        const why = !t ? 'no explanation' : !t.form || !t.title || !t.text ? 'something is empty' : lang === 'ko' && !/[가-힣]/.test(t.text) ? 'not Korean' : lang === 'ja' && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(t.text) ? 'not Japanese' : lang === 'en' && /[가-힣\u3040-\u30ff]/.test(t.title + t.text) ? 'not English' : null;
        if (!why && t.form !== '?XX') continue;
        if (bad++ < 40) console.log(`${name}:${k + 1}:${c + 1} (${lang}) ${why || 'taken for an unknown command'}: ${l.slice(Math.max(0, c - 15), c)}▮${l.slice(c, c + 15)}`);
        break;
      }
    }
  });
}
// [row, word, what the title must match in Korean]
const FM = ['c4', 'd+8.', 'e-%12', 'r4', 'x8', 'o4', '>', '<', 'l8', 'l%12', 'T120', 't200', 'C128', 'v12', ')', '(2', 'V3', 'q2', '&', '^8', '[', ']2', '/', '{', '}', 'D5', 'D+5', 'K3', 'k-1', 's2',
  'M12,1,2,4', 'MF0', 'MW3', 'MC2', 'ML4', 'MD6', 'R3', 'Rm1', 'RF0', 'L', 'J', '!', '|', ':', '*1', '**10', '@5', '@"name"', 'y$28,0', 'y0,1,2,3', '\\', '\\=2,3', "'memo'", '#5', 'PC3', '[|', '|]', 'PO1,2,3', 'POS1', 'POR3', 'POL4', '_', '__', '; words'];
const ROWS = {
  A: [...FM, 'H1,2,3', 'S1', 'p1', 'p4,12', '@1,2,3,1', 'vm2', 'MT3,20', 'KD1,2,3,4', 'EXON', 'yDM,1,20', 'yTL,1,20', 'yKA,1,2', 'yDR,1,2', 'ySR,1,2', 'ySL,1,2', 'ySE,1,2'],
  C: [...FM, 'S10,20,30,40', 'S2102,0,0,-1285', 'EXON', 'EXOF', 'EX12'],
  D: [...FM, 'E255,0,5,3,0,5', 'P3', 'w12', 'S9', 'm464', 'MT1', '@3=1,2,3,4,5,6', '@I3', '@W2', 'peL12,3'.replace('L', '')],
  G: ['c4', 'r8', '@9', 'v63,1,2,3,4,5,6', 'v20', 'vm1', 'pm1', 'p1', ')', '(', '[', ']2', 'L'],
  K: [...FM, 'p3', 'E255,0,5,3,0,5', 'vm1'],
  MSXD: ['c4', '@3', 'v12', 'l%2', '?EP2,$41,$31', '?EP-', '?EA1,2', '?ET3', '?EN4', '?EL5', '?DB3', '?DW-4', '?DR', '?DS1,2', '?MV0,$48', '?MW7', '?KT0', '?QR', '?NP3,1', '?GS$09,1', '?GH$01', '?GL$A0', '?XU1', '?FC1', '?FR', '?FJ1', '?FB2,1', '?XM1,2', '?XI1', '?XS$07', '?XP110,9', '?XT2', '?IM0', '?XH1', '?XC', '?XR', '?VF1,2,3,4', ':3', 'E255,0,5,3,0,5', 'M1,2,3,4', 'P1', 'w3', '?u1', '@n3'],
  SCCA: ['c4', '@3', 'v12', '?WP1', '?WM1,2,1', '?WI1,2,3,4,5', '?WF1,2', '?WE1,2,3,4', '?WG3', 'D-3', 'l%2'],
  MSXA: ['c4', '@3', 'v12', '?QP240', '?QE1', '?IR3', '?IU1', '?IS1', 'l%2'],
  MSXG: ['c4', '@3', 'v63,1,2,3,4,5,6', '?ID16,2', '?ID-,1', '?IT1,2', '?IB'],
  PSGS: ['?FD0={', 'c4', '?FR', '}', '?XD1={', '?XS3', '}'],
  OP3A: ['c4', 'd+8.', '@3', '@1,2,3', 'v12', 'vm2', 'V2', 'D5', 'M12,1,2,4', 'MF1', 'MT3,20', '{', '}', 'PO1,2,3', 'R3', 'Rm1', 'H1,2,3', '?OW1,2,3,4', '?VE3', '?KE2,150,80', '?VS4,96', '?QF3', '?QR', '?QD4', '?DT5+', 'y5,1,2,3', 'yTL,1,20', 't200,96', 'T120', 'p1', 'q255', '*1', "'memo'", 'L', '!'],
  WAVA: ['c4', '@3', 'v12', '?TL20,30', 'u13', 'u32,24', '?VL1', '?VL-', '?VL+2', '?PL3', '?PL-', '?PL+1', '?VS4,96', '?PA-7,20', '?GM5,2', '?WT30', '?HE15,0,0,0,0,8', '?HE-', '?VE3', '?VE-', '?KE2,150,80,3', '?KE-', '?PE1', '?PE-', '?KT1,3', '?KT-', '?QF3', '?QR', '?QD4', '?PY3', '?ECA,16,21,3,1', '?ES0', '?LS3', '?LV3', '?LA3', '?RV1', '?LD1', '?DT-30', 'p4,12', 'E255,0,5,3,0,5', 'M1,2,3,4', '{', '}', 'PO1,2,3'],
  RHTM: ['c4', '@9', 'v63,1,2,3,4,5,6', 'p$31', 'pm1', 'p1', 'vm1'],
  ADPB: ['c4', '@3', 'v200', 'E255,0,5,3,0,5', 'vm1', 'p4,12', 'M1,2,3,4', 'PO1,2,3'],
};
if (songs.length) for (const f of songs) check(f, readFileSync(f, 'utf8').replace(/\r\n?/g, '\n').split('\n'));
else {
  const old = Object.keys(ROWS).filter((n) => !/^(OP3|WAV|RHTM|ADPB)/.test(n)), own = Object.keys(ROWS).filter((n) => !old.includes(n));
  const put = (n) => ROWS[n].flatMap((w) => (/^['"]|^:$|^; /.test(w) ? [`${n} ${w}`] : `${n} ${w}`));
  const tags = ['#title a song', '#composer x', '#author x', '#comment x', '#date x', '#mucom88 1.7', '#voice VOICE.DAT', '#pcm P.BIN', '#driver mucomDotNET', '#artwork a.png', '#invert On', '#PCMInvert On', '#CarrierCorrection Yes', '#OPMClockMode X68000', '#SSGExtend On', '#OPMPanReverse On',
    '#OPNA1RhythmMute SB', '#OPNA2RhythmMute SB', '#OPNB1ADPCMAMute 12', '#OPNB2ADPCMAMute 12', '#pcm_2nd a', '#pcm_3rd_a a', '#pcm_3rd_b a', '#pcm_4th_a a', '#pcm_4th_b a', '#@pcm 1,"kick","k.wav",100,R', '#@pcm_2nd 1,"a","a.wav",100', '#@pcm_3rd_b 1,"a","a.wav",100', '#sccvoice W.DAT', '#mucomsx', '#opl4', '#opl4bits 8', '#opl4psg 6', '#opl4scc 6', '#opl3voice o.txt', '#nosuchtag x', '; a comment'];
  const voices = ['  @1', '   7,4', '   31,8,4,6,8,36,0,1,0', '   31,8,4,6,8,36,0,1,0 ; op', '   31,8,4,6,8,36,0,1,0', '   31,8,4,6,8,36,0,1,0', '', '  @2:{ 7,4,', '   31,8,4,6,8,36,0,1,0,', '   31,8,4,6,8,36,0,1,0,', '   31,8,4,6,8,36,0,1,0,', '   31,8,4,6,8,36,0,1,0,"a" }', ''];
  check('MUCOM88', [...tags, '#*1{ c4 [d8]2 MF0 }', '#*300{e}', ...voices, `  @W2:{ ${Array.from({ length: 32 }, (_, i) => i).join(',')} }`, '?WD1={1,2,3}', '?WS1,2,1', '?IU0={1,2,3,4,5,6,7,8}', '?IT1={1,2,3,4,5,6}', '?KT0={1,2}', '?IM1={1,2}', ...old.flatMap(put),
    'ABC c4', 'A1 c4', 'C0C1 c4', 'L c4', 'O c4', 'R c4', 'V c4', 'MSXDEF c4', 'MSXH c4', 'SCCABCDE c4', 'SCCS ?FD1={ c4 ?FR}', 'OPLS ?XD1={ c4 }']);
  check('OPL4 MML', ['#opl4wavs P.o4w', '#opl4wav 1, bass, b.wav, 100, o4c, o1c-o4b {?VE1 ?KE2,150,80 p1 D5}', '#*1{ c4', ' d8 ?VE1', '}', '?VE1={255, 160%12 L 3, 4 / 0%24}', '?KE2,150,80={0%4, -50}', '?PE3={L -7%32, 7%32}', '?VL1={(13,1), (16,2),', '  (12,4) }  ; q', '?PL3={-7, 0, 7}', '?KT1={0,-1,-16,-13,0,-13,0,-16,0,0,0,0}',
    '  @1:{ 7,0,', '   1,2,3,4,5,1,7,0,1,0,1,3,', '   1,2,3,4,5,1,7,0,1,0,1,3,"lead" }', ...own.flatMap(put), 'WAVAB c4', 'WAVA1 c4', 'OP3G c4', 'OP3AB c4', 'RHTM1 c4', 'ADPB1 c4']);
}
if (bad) { console.log(`${bad} of ${places} places have no explanation`); process.exitCode = 1; }
else console.log(`ok: ${places} places explained`);
