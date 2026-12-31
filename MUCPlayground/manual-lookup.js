// What the caret is on, as an entry of the MML guide (manual-data.js): the command or
// keyword under (or just before) the caret, read in the context of its line, so that @ on
// an FM part and @ on the rhythm part lead to different entries.
//   targetAt(lines, row, col) -> { book, c, on? } or null
//   wordAt(lines, row, col)   -> { a, b, t, kind, own, chip, … } or null: the same, with where the word is in
//     the line and what it is on, for the box that explains it (mml-tips.js); t is null for one the guide has no entry of
// row is 1-based, col is the caret's index in the line (0 = before the first character).
import { voiceAt } from './fm-preview.js';
import { noteListAt, tableAt } from './opl4-table.js';
import { BOOKS } from './manual-data.js';
import { MacroMap, longMacros } from './macro-use.js';
import { waveAt } from './wave-preview.js';

const T = (book, c, on) => ({ book, c, on });
const M88 = (c, on) => T('mucom88', c, on);
const EXT = (c, on) => T('ext', c, on);
const MSX = (c, on) => T('msx', c, on);
const OPL4 = (c, on) => T('opl4', c, on);
// The rows of OPL4 MML (WAVA–WAVX, OP3A–OP3L, RHTM, ADPB, with their pages) and the entries of the
// opl4 book for their ? commands. What the book has no entry for is looked up as on the YM2608's
// FM, rhythm or ADPCM part (the rows take those commands).
// (its compiler takes a row with blanks before the name too)
const OPL4_ROW = /^[ \t]*(WAV(?:[A-X][0-9]*)+|OP3(?:[A-L][0-9]*)+|RHTM[0-9]*|ADPB[0-9]*)([ \t])/;
const OPL4_CMD = { '?GM': '?GM', '?WT': '?GM', '?TL': 'v', '?VS': 'v', '?PA': 'p', '?HE': '?HE', '?VE': '?VE', '?KE': '?KE', '?PE': '?PE', '?DT': '?DT', '?VL': '?VL', '?PL': '?PL',
  '?KT': '?KT', '?QF': '?QF', '?QR': '?QF', '?QD': '?QD', '?PY': '?PY', '?EC': '?EC', '?ES': '?EC', '?LS': '?LS', '?LV': '?LS', '?LA': '?LS', '?RV': '?LS', '?OW': '?OW' };
const OPL4_PART = { WAV: 'WAVA', OP3: 'OP3A', RHTM: 'RHTM', ADPB: 'ADPB' };
const ownKind = (name) => (/^(WAV|OP3)/.test(name) ? name.slice(0, 3) : name.slice(0, 4));
// The entry of a ? command on such a row (an OP3 row's ?VE ?VS ?QF ?QR have one entry of their own).
function opl4Command(kind, two) {
  if (kind === 'OP3' && /^(VE|VS|QF|QR)$/.test(two)) return OPL4('?VE', 'OP3');
  return OPL4_CMD['?' + two] ? OPL4(OPL4_CMD['?' + two], two === 'OW' ? 'OP3' : two === 'QD' ? undefined : 'WAV') : null;
}
// Entries of the other books under their opl4-book names.
function toOpl4(t, kind) {
  if (!t || t.book === 'msx') return null;
  if (t.book === 'opl4') return t;
  if (t.c === 'y' || t.c === 'y0,') return OPL4('y');
  if (kind === 'WAV') {
    if (t.c === '@') return OPL4('@', 'WAV');
    if (t.c === 'v' || t.c === ') (' || t.c === 'V') return OPL4('v', 'WAV');
    if (t.c === 'p' || t.c === 'p4–6') return OPL4('p', 'WAV');
    if (t.c === 'D' || t.c === 'M') return OPL4('D', 'WAV');
  }
  if (kind === 'OP3' && (t.c === 'v' || t.c === 'vm')) return OPL4('v', 'OP3');
  if (kind === 'OP3' && t.c === '@') return OPL4('@n', 'OP3');
  if (kind === 'OP3' && t.c === '@a,b') return OPL4('@', 'OP3');
  if (kind === 'OP3' && t.c === 'H') return OPL4('M', 'OP3');
  if (kind === 'RHTM' && (t.c === 'G @' || t.c === 'G v')) return OPL4('RHTM');
  if (kind === 'RHTM' && (t.c === 'p' || t.c === 'G vn')) return OPL4('p$');
  if (kind === 'ADPB' && (t.c === 'K @' || t.c === 'v')) return OPL4('ADPB');
  if (kind === 'ADPB' && t.c === 'E') return OPL4('E', 'ADPB');
  return t;
}
// The MucoMSX ? commands the msx book explains.
const MSX_ENTRIES = BOOKS.msx.sections.flatMap((s) => s.e);
const MSX_CMDS = new Set(MSX_ENTRIES.map((e) => e.c));

// MUCOM88 and the mucomDotNET extensions have no MSX channels, so on an MSX channel line
// (MSXA–MSXK, SCCA–SCCE, PSGS/SCCS/OPLS) every command is looked up in the msx book,
// which also covers the MUCOM88 commands those channels accept.
function msxChip(prefix) {
  if (/^SCC/.test(prefix)) return 'SCC';
  if (prefix === 'PSGS') return 'PSG';
  if (prefix === 'OPLS') return 'OPLL';
  const m = /^MSX([A-K])/.exec(prefix);
  if (!m) return null;
  return m[1] === 'G' ? 'MSXG' : 'DEF'.includes(m[1]) ? 'PSG' : 'OPLL';
}
// The one-letter forms of the ? commands on MSX rows (MsxMmlSyntax.cs): ?x and @x.
const MSX_LETTER = { d: 'DB', g: 'DS', h: 'MW', q: 'QP', n: 'NP', H: 'GH', L: 'GL', w: 'WM', I: 'IR', O: 'IU', T: 'IT', s: 'IS', D: 'ID', B: 'IB',
  p: 'FC', r: 'FR', j: 'FJ', b: 'FB', x: 'XM', i: 'XI', z: 'XS', f: 'XP', k: 'XT', u: 'XU' };
// Entries of the other books under their msx-book names.
const MSX_ALIAS = { 'G @': '@', 'K @': '@', SCCA: '@', '@n': '@', 'G v': 'v', 'G vn': 'v', '> <': 'o', t: 'T', '%': 'c–b', 'l%': 'l', '*n': '*', '**': '*' };
// OPNA-only commands, explained together as not available on MSX channels.
const MSX_NONE = new Set(['p', 'K', 's', 'V', 'H', 'R', 'y', 'J', '{ }', 'x', 'S', 'm', 'vm', 'KD', 'MT', 'EX', 'PO', '_', 'y0,', '@a,b', '@n=', 'p4–6', '[| |]']);
function toMsx(t, chip) {
  if (!t || t.book === 'msx') return t;
  const c = MSX_ALIAS[t.c] || t.c;
  if (MSX_ENTRIES.some((e) => e.c === c && (!e.on || e.on.split(' ').includes(chip)))) return MSX(c, chip);
  if (MSX_NONE.has(t.c)) return MSX('p K s y', chip);
  return t;
}

const TAGS = {
  '#opl4': M88('#opl4'), '#mucomsx': M88('#mucomsx'), '#@pcm': EXT('#@pcm'),
  '#mucom88': M88('#mucom88'), '#title': M88('#title'), '#composer': M88('#composer'), '#author': M88('#composer'),
  '#date': M88('#composer'), '#comment': M88('#composer'), '#voice': M88('#voice'), '#pcm': M88('#pcm'),
  '#driver': EXT('#driver'), '#carriercorrection': EXT('#CarrierCorrection'), '#opna1rhythmmute': EXT('#OPNA1RhythmMute'),
  '#ssgextend': EXT('#SSGExtend'), '#pcminvert': EXT('#PCMInvert'), '#sccvoice': EXT('@W'),
  '#opl4wav': OPL4('#opl4wav'), '#opl4wavs': OPL4('#opl4wavs'), '#opl3voice': OPL4('#opl3voice'), '#opl4bits': OPL4('#opl4bits'),
  '#opl4psg': OPL4('#opl4psg'), '#opl4scc': OPL4('#opl4scc'),
};

// The kind of sound a part line drives.
function partKind(prefix) {
  if (prefix === 'PSGS') return 'ssg';
  if (prefix === 'OPLS') return 'fm';
  if (/^SCC/.test(prefix)) return 'scc';
  const msx = /^MSX/.test(prefix);
  const name = prefix.replace(/^(MSX|SCC)/, '')[0], letter = name > 'K' ? String.fromCharCode(name.charCodeAt(0) - 11) : name;   // (L–V: the second YM2608)
  if (msx) return letter === 'G' ? 'rhythm' : 'DEF'.includes(letter) ? 'ssg' : 'fm';
  if (letter === 'G') return 'rhythm';
  if (letter === 'K') return 'pcm';
  if ('DEF'.includes(letter)) return 'ssg';
  return letter === 'C' ? 'fm3' : 'fm';
}

function partTarget(prefix) {
  if (/^(PSGS|SCCS|OPLS)$/.test(prefix)) return MSX('PSGS');
  const chip = msxChip(prefix);
  if (chip) return MSX({ PSG: 'MSXD', SCC: 'SCCA', OPLL: 'MSXA', MSXG: 'MSXG' }[chip], chip);
  if (/^SCC/.test(prefix)) return EXT('SCCA');
  if (/^MSX/.test(prefix)) {
    const kind = partKind(prefix);
    return kind === 'rhythm' ? EXT('MSXG') : kind === 'ssg' ? EXT('MSXD') : EXT('MSXA');
  }
  if (/\d/.test(prefix)) return EXT('A0–A9');
  return prefix.length > 1 ? M88('AB') : M88('A–K');
}

// The MML tokens of `s` (a part line's body, or a macro's), each { a, b, t }: [a, b) in
// s and its entry, already resolved for the part kind. own: the kind of an OPL4 MML row (null: none).
// branch: a | between [| and |] says so.
function tokens(s, kind, own = null, chip = null) {
  const out = [];
  const fm = kind === 'fm' || kind === 'fm3';
  let i = 0, inBranch = false;
  const push = (len, t) => { out.push({ a: i, b: i + len, t }); i += len; };
  while (i < s.length) {
    const r = s.slice(i);
    const ch = s[i];
    let m;
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === ';') { push(s.length - i, M88(';')); continue; }
    // OPL4 MML: a ? command with its values (?VS4,96  ?ECA,16,21  ?HE-), and y with an operator's name
    // (yTL,1,20: its letters are not T and L).
    if (own && (m = /^\?([A-Z]{2})[A-X]?(?:[-+]?\d*(?:,[-+]?\d*)*)\+?/.exec(r))) { push(m[0].length, opl4Command(own, m[1])); continue; }
    if (own === 'WAV' && (m = /^u[ \t]*\d*(?:,\d*)?/.exec(r))) { push(m[0].length, opl4Command(own, 'TL')); continue; }   // (?TL by its short name)
    if ((m = /^y(?:DM|TL|KA|DR|SR|SL|SE)(?:[-+\d,]|\$[0-9A-Fa-f]+)*/.exec(r))) { push(m[0].length, own ? OPL4('y') : M88('y')); continue; }
    // MucoMSX ?XX commands (?EP2,129,115  ?MV0,$64  ?FD1=  ?EP-)
    if ((m = /^\?[A-Z]{2}/.exec(r))) {
      const op = /^(?:[-+]?(?:\$[0-9A-Fa-f]+|\d*)(?:,[-+]?(?:\$[0-9A-Fa-f]+|\d*))*)=?/.exec(s.slice(i + 3))[0];
      if (MSX_CMDS.has(m[0])) { push(3 + op.length + (/^\?[FX]D/.test(r) && s[i + 3 + op.length] === '{' ? 1 : 0), MSX(m[0])); continue; }
    }
    if (chip && (m = /^[?@]([A-Za-z])(?![A-Z])(?:[-+]?(?:\$[0-9A-Fa-f]+|\d*)(?:,[-+]?(?:\$[0-9A-Fa-f]+|\d*))*)/.exec(r)) && MSX_LETTER[m[1]]) { push(m[0].length, MSX('?' + MSX_LETTER[m[1]])); continue; }
    if ((m = /^:\d+/.exec(r))) { push(m[0].length, MSX(':')); continue; }
    // a ? command still being typed, or a one-letter ? form: no entry (not the letter's)
    if ((m = /^\?[A-Za-z]{0,2}/.exec(r))) { push(m[0].length, null); continue; }
    if ((m = /^\[\||^\|\]/.exec(r))) { inBranch = m[0] === '[|'; push(2, EXT('[| |]')); continue; }
    if (ch === '|') { push(1, inBranch ? EXT('[| |]') : M88('|')); continue; }
    if (ch === ':') { push(1, M88(':')); continue; }
    if ((m = /^\\(?:=\d*(?:,\d*)?)?/.exec(r))) { push(m[0].length, M88('\\')); continue; }
    if ((m = /^'[^']*'?/.exec(r))) { push(m[0].length, EXT("'")); continue; }
    if ((m = /^PC\d*/.exec(r))) { push(m[0].length, EXT('PC')); continue; }
    if ((m = /^#\d*/.exec(r))) { push(m[0].length, null); continue; }
    if (ch === '[') { push(1, M88('[ ]')); continue; }
    if ((m = /^\]\d*/.exec(r))) { push(m[0].length, M88('[ ]')); continue; }
    if (ch === '/') { push(1, M88('/')); continue; }
    if (ch === '{' || ch === '}') { push(1, M88('{ }')); continue; }
    if (ch === '&') { push(1, M88('&')); continue; }
    if ((m = /^\^\d*\.*/.exec(r))) { push(m[0].length, M88('^')); continue; }
    if ((m = /^%\d*/.exec(r))) { push(m[0].length, M88('%')); continue; }
    if (ch === '>' || ch === '<') { push(1, M88('> <')); continue; }
    if ((m = /^[)(]\d*/.exec(r))) { push(m[0].length, M88(') (')); continue; }
    if ((m = /^\*\*-?\d*/.exec(r))) { push(m[0].length, EXT('**')); continue; }
    if ((m = /^\*\d*/.exec(r))) { push(m[0].length, Number(m[0].slice(1)) > 255 ? EXT('*n') : M88('*')); continue; }
    if ((m = /^__?/.exec(r))) { push(m[0].length, EXT('_')); continue; }
    if (ch === '!') { push(1, M88('!')); continue; }
    if (ch === 'L') { push(1, M88('L')); continue; }
    if (ch === 'J') { push(1, M88('J')); continue; }
    if (ch === '@') {
      if ((m = /^@"[^"]*"?/.exec(r))) { push(m[0].length, kind === 'pcm' ? M88('K @') : M88('@', 'FM')); continue; }
      if ((m = /^@\d+,\d+(?:,\d+){0,2}/.exec(r)) && fm) { push(m[0].length, EXT('@a,b')); continue; }
      if ((m = /^@\d+=[\d,]*/.exec(r))) { push(m[0].length, EXT('@n=')); continue; }
      if ((m = /^@[IW]\d*/.exec(r)) && kind === 'ssg') { push(m[0].length, EXT('#SSGExtend')); continue; }
      m = /^@\d*/.exec(r);
      push(m[0].length, kind === 'rhythm' ? M88('G @') : kind === 'pcm' ? M88('K @') : kind === 'scc' ? EXT('SCCA')
        : kind === 'ssg' ? M88('@', 'SSG') : M88('@', 'FM'));
      continue;
    }
    const arg = (re) => { const a = re.exec(s.slice(i + m[0].length)); return a ? a[0] : ''; };
    // (o5a is o5 and the note a: only after $ are the letters a number's)
    const NUM = /^[-+]?(?:\$[0-9A-Fa-f]+|\d*)(?:,[-+]?(?:\$[0-9A-Fa-f]+|\d*))*/;
    // Commands of more than one letter first.
    if ((m = /^(EXON|EXOF|EX)/.exec(r)) && (kind === 'fm3' || kind === 'fm')) { push(m[0].length + arg(/^\d*/).length, EXT('EX')); continue; }
    if ((m = /^PO[SRL]?/.exec(r))) { push(m[0].length + arg(NUM).length, EXT('PO')); continue; }
    if ((m = /^(M[FWCLD]|MT|KD|vm|pm|pe|Rm|RF|l%)/.exec(r))) {
      const t = m[1][0] === 'M' && m[1] !== 'MT' ? M88('M') : { MT: EXT('MT'), KD: EXT('KD'), vm: kind === 'rhythm' ? EXT('G vn') : EXT('vm'), pm: EXT('G vn'),
        pe: EXT('#SSGExtend'), Rm: M88('R'), RF: M88('R'), 'l%': EXT('l%') }[m[1]];
      push(m[0].length + arg(NUM).length, t);
      continue;
    }
    if ((m = /^[a-gx][+\-#]?/.exec(r))) {
      push(m[0].length + arg(/^\d*\.*/).length, ch === 'x' ? EXT('x') : M88('c–b'));
      continue;
    }
    if ((m = /^r/.exec(r))) { push(1 + arg(/^\d*\.*/).length, M88('r')); continue; }
    if ((m = /^[TtCDKkVsqPwESmMHRyolvp]/.exec(r))) {
      const a = arg(NUM);
      let t;
      switch (ch) {
        case 'v': t = kind === 'rhythm' ? (a.includes(',') ? M88('G v') : EXT('G vn')) : M88('v'); break;
        case 'p': t = /^[456]/.test(a) ? EXT('p4–6') : M88('p'); break;
        case 'S': t = kind === 'ssg' ? EXT('S', 'SSG') : kind === 'fm3' && /^-?\d+(,-?\d+){3}$/.test(a) && a.split(',').some((x) => Math.abs(x) > 127) ? EXT('S', 'C') : M88('S'); break;
        case 'y': t = /^0,[^,]+,[^,]+,/.test(a) ? EXT('y0,') : M88('y'); break;
        case 'm': t = EXT('m'); break;
        case 'k': t = M88('K'); break;
        case 'E': t = M88('E'); break;
        default: t = M88(ch);
      }
      push(1 + a.length, t);
      continue;
    }
    // A number, a dot or a sign apart from its command (M 12, 1, 2, 4  l8.) is that command's.
    if ((m = /^(?:\$[0-9A-Fa-f]+|[-+\d.,=]+)/.exec(r)) && out.length && !s.slice(out.at(-1).b, i).trim()) { out.at(-1).b = i += m[0].length; continue; }
    i++;   // a character with no entry of its own
  }
  return own ? out.map((k) => ({ ...k, t: toOpl4(k.t, own) })) : out;
}

export const targetAt = (lines, row, col) => wordAt(lines, row, col)?.t ?? null;

// The macros of the text last asked about.
let memo = null;
const mapOf = (lines) => (memo?.lines === lines ? memo : (memo = new MacroMap(lines)));
// What a part's name says of its row: the kind of sound, the kind of OPL4 row, the MSX chip.
function context(name) {
  if (OPL4_ROW.test(name + ' ')) {
    const own = ownKind(name);
    return { name, own, chip: null, kind: own === 'RHTM' ? 'rhythm' : own === 'ADPB' ? 'pcm' : 'fm' };
  }
  return { name, own: null, chip: msxChip(name), kind: partKind(name) };
}
// The part a macro is played on first; with no call, a WAV row in a song of such rows, else an FM part.
function macroContext(lines, id) {
  const map = mapOf(lines), row = map.places(id)[0]?.row, name = row && (OPL4_ROW.exec(lines[row - 1]) || PART_ROW.exec(lines[row - 1]) || SCC_ROW.exec(lines[row - 1]))?.[1];
  return context(name || (map.own ? 'WAVA' : 'A'));
}
const PART_ROW = /^((?:MSX|SCC)?[A-V][A-V0-9]*|PSGS|SCCS|OPLS)([ \t])/, SCC_ROW = /^(SCC(?:[A-E][0-9]?)+)([ \t])/;
const TAG_ROW = /^#@?[A-Za-z][^\s;]*/;

export function wordAt(lines, row, col) {
  const line = lines[row - 1];
  if (line === undefined) return null;
  // MML from `from` on, of a part or a macro played on one.
  const mml = (cx, from) => {
    const k = pick(tokens(line.slice(from), cx.kind, cx.own, cx.chip), col - from);
    // (on an MSX row a } with no { before it ends a phrase or an effect: ?FD0={ … }, over several lines)
    const phrase = k && cx.chip && line[k.a + from] === '}' && !/\{[^}]*$/.test(line.slice(from, k.a + from).replace(/\?[FX]D[ \t]*\d*[ \t]*=?[ \t]*\{/g, ''));
    return k && { ...cx, a: k.a + from, b: k.b + from, t: phrase ? MSX('?FD') : cx.chip ? toMsx(k.t, cx.chip) : k.t, ...(phrase ? { part: 'phraseEnd' } : {}) };
  };
  const whole = (t, part, more) => { const a = line.search(/\S/); return { a: Math.max(0, a), b: line.length, t, part, ...more }; };
  if (line[0] === ';') return { a: 0, b: line.length, t: M88(';') };
  // Macro definitions (their body is MML), over several lines in a song of OPL4 MML.
  const head = /^#[ \t]*\*[ \t]*(\d+|\$[0-9a-f]+)[ \t]*\{?/i.exec(line);
  if (head) {
    const n = head[1][0] === '$' ? parseInt(head[1].slice(1), 16) : +head[1], id = mapOf(lines).defs.find((d) => d.row === row)?.id ?? n, cx = macroContext(lines, id);
    if (col <= head[0].length) return { a: 0, b: head[0].length, t: n > 255 ? EXT('*n') : M88('#*'), part: 'macro', id };
    return closing(mml(cx, head[0].length), line, row, lines);
  }
  if (line[0] !== '#' && longMacros(lines)) {
    const d = mapOf(lines).defs.find((x) => x.row < row && row <= x.endRow);
    if (d) return closing(mml(macroContext(lines, d.id), 0), line, row, lines);
  }
  if (line[0] === '#') {
    const word = TAG_ROW.exec(line)?.[0];
    if (!word) return null;
    const tag = word.toLowerCase(), semi = line.indexOf(';', word.length), brace = tag === '#opl4wav' ? line.indexOf('{') : -1;
    if (brace >= 0 && col > brace && (semi < 0 || semi > brace)) {
      const k = mml(context('WAVA'), brace + 1);
      if (k && k.t?.c !== '{ }') return k;
    }
    if (semi >= 0 && col > semi) return { a: semi, b: line.length, t: M88(';') };
    return { a: 0, b: word.length, end: semi < 0 ? line.length : semi, t: TAGS[tag] || null, part: 'tag', tag };
  }
  // OPL4 MML: its rows, the tables of the WAV rows (?VE1={…}) and, in a song with such rows, braced voices (@1:{…}).
  const own = OPL4_ROW.exec(line);
  if (own) {
    const cx = context(own[1]), end = own[0].length - 1, a = end - own[1].length;
    if (col <= end) return { ...cx, a, b: end, t: OPL4(/\d/.test(own[1]) ? 'OP3A0' : OPL4_PART[cx.own]), part: 'name' };
    return mml(cx, end);
  }
  const table = /^\?(VE|KE|PE)[ \t]*\d*[ \t]*(?:,[ \t\d,]*)?=/.exec(line);
  if (table) return whole(OPL4('?' + table[1]), 'table', { two: table[1], head: table[0].length });
  const list = noteListAt(lines, row);
  if (list) return whole(OPL4('?' + list.kind), 'table', { two: list.kind, list, head: list.row === row ? list.head : 0 });
  // (a table's later lines, and ?KT where it is one of cents)
  const within = tableAt(lines, row);
  if (within) return whole(OPL4('?' + within.kind), 'table', { two: within.kind, head: within.row === row ? line.indexOf('=') + 1 : 0 });
  // (the lines inside the braces of a YM2608 voice as its first one)
  const voice = voiceAt(lines, row), braced = voice?.format === 'brace';
  if ((braced || /^[ \t]*@\d+[ \t]*:[ \t]*\{/.test(line)) && lines.some((l) => OPL4_ROW.test(l) || /^#opl(4wavs?|3voice)\b/i.test(l))) return whole(OPL4('@n:{'), 'voice');
  // MucoMSX global resources (?WD0={…}, ?IU0={…} …) and braced FM voices (@1:{…}).
  const res = /^\?(WD|WS|IU|IT|KT|IM)[ \t]*\d*[ \t]*=?/.exec(line);
  if (res) return whole(MSX(/^W/.test(res[1]) ? '?' + res[1] : `?${res[1]}=`), 'resource', { two: res[1], head: res[0].length });
  if (braced || /^[ \t]+@%?\d+[ \t]*:[ \t]*\{/.test(line)) return whole(MSX('@n:{ }'), 'voice');
  // FM voice and SCC wave definitions.
  if (/^[ \t]+@W\d/.test(line)) return whole(EXT('@W'), 'wave', { head: /^[ \t]+@W\d+[ \t]*[:=]?/.exec(line)[0].length });
  // (only on indented lines: a part line right below a voice is music)
  if (/^[ \t]/.test(line) && voice) return whole(M88('@n', 'FM'), 'voice');
  // Part lines: the part prefix, then MML.
  const p = PART_ROW.exec(line) || SCC_ROW.exec(line);
  if (p) {
    const cx = context(p[1]);
    if (col <= p[1].length) return { ...cx, a: 0, b: p[1].length, t: partTarget(p[1]), part: 'name' };
    return mml(cx, p[1].length);
  }
  // (a wave of 64 samples goes on over the lines under its head; an OPL voice's lines are of no other form)
  if (/^[ \t]*[-$\d}]/.test(line) && waveAt(lines, row)) return whole(EXT('@W'), 'wave', { head: 0 });
  if (/^[ \t]*[\d$"}]/.test(line) && inBraces(lines, row)) return whole(OPL4('@n:{'), 'voice');
  // A name with nothing after it yet: as its row (tried with a blank after it).
  if (/^[A-Za-z]+\d*$/.test(line)) {
    const row1 = line + ' ', own1 = OPL4_ROW.exec(row1), p1 = !own1 && (PART_ROW.exec(row1) || SCC_ROW.exec(row1)), name = (own1 || p1)?.[1];
    if (name === line) return { ...context(name), a: 0, b: line.length, t: own1 ? OPL4(/\d/.test(name) ? 'OP3A0' : OPL4_PART[context(name).own]) : partTarget(name), part: 'name' };
  }
  // A comment on a line of its own, or after one that is nothing else.
  const semi = line.indexOf(';');
  return semi >= 0 && col >= semi && !line.slice(0, semi).trim() ? { a: semi, b: line.length, t: M88(';') } : null;
}
// The } that ends a macro is not a slide's.
function closing(k, line, row, lines) {
  return k && line[k.a] === '}' && mapOf(lines).defs.some((d) => d.endRow === row && d.end === k.a) ? { ...k, t: M88('#*'), part: 'macroEnd' } : k;
}
// Whether the row is inside the braces of a voice begun on a line above.
function inBraces(lines, row) {
  for (let r = row - 1; r >= 1 && r > row - 48; r--) {
    const l = (lines[r - 1] || '').split(';')[0];
    if (/@\d+[ \t]*:[ \t]*\{/.test(l)) return !l.includes('}');
    if (l.includes('}')) return false;
  }
  return false;
}

// The token at the caret, or the one just before it (the caret usually sits after what
// was typed).
function pick(list, col) {
  let best = null;
  for (const k of list) {
    if (k.a < col && col <= k.b) best = k;          // inside it, or right after it
    else if (k.a === col && !best) best = k;        // right before it
  }
  return best;
}
