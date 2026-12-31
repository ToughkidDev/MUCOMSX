// MML as a timeline, for the tracker view: every part's notes and rests with their start
// and length in clocks, pitch, voice (@) and volume (v), and where in the text they are.
// Read the way MUCOM88's compiler reads them (mucomDotNET muc88.cs):
//   defaults        o6 (internal octave 5), length 24 clocks, C128
//   lengths         n = C/n clocks, %n = n clocks, each dot adds half of the last part,
//                   ^len adds a length, & ties to the next note
//   o > < l C @ v ) ( r   as usual; [ … / … ]n repeats (n defaults to 2); *n macros
//                   (#*n{…}); L the loop point; : ends the part; { c4 > c } portamento
//                   (the first note's length)
// A song with the MucoMSX chip extensions (an MSX row with ?, @letter or :n, or a PSGS /
// SCCS / OPLS row) is read the way MDPlayer4Mac's native compiler lays it out
// (MucoNative/MsxMusicalCompiler.cs): each MSX channel's rows, the shared rows of its chip
// (PSGS → MSXD, SCCS → SCCA, OPLS → MSXA) among them, become one run of code in channel
// order, and each channel is played through it from its own start:
//   ?XU n           a compact channel: lengths are units of n ticks (%1–%16, or 192/length),
//                   defaults o4 and one unit; lengths and octaves are fixed where written
//   ?FDn={…}        phrase n (a label; without ?FR / ! / ?FJ it runs on into what follows),
//   :n              a label; ?XDn={…} effects are not played
//   ?FCn ?FR ?FJn   call, return, jump; a jump back to where the channel has been is its loop
//   ?FB0 … ?FBn     back to the mark until played n times; ?FBn,m the same back to label m
//   ?IDmask,len     an MSX-MUSIC drum hit; $hex numbers
// one-letter ? and @ forms included. Ticks are the same on every row and chip.
// Other commands are skipped with their numbers. This is a reading for display and
// editing, not a compiler: what it cannot follow it leaves out.

import { readMacro } from './mml-macro.js';

// The rows of OPL4 MML (OP3A–OP3L, RHTM, ADPB with their pages; WAVA–WAVX never matches) are not
// parts O, P, A …: the engine reads them with its own compiler (Opl4Mml.cs). They are tracks of
// their own names here (OP3A, OP3A1 for page 1, WAVC, RHTM, ADPB), read as MUCOM88 rows with
// their ? commands skipped (?VS4,96  ?ECA,16,21  ?VE-).
const OPL4_PART = /^([ \t]*)(WAV(?:[A-X][0-9]*)+|OP3(?:[A-L][0-9]*)+|RHTM[0-9]*|ADPB[0-9]*)(?=[ \t])/;
const OPL4_NAME = /^(WAV|OP3|RHTM|ADPB)(.*)$/;
const OPL4_KINDS = ['OP3', 'WAV', 'RHTM', 'ADPB'];
const PART = /^([ \t]*)(?!(?:OP3(?:[A-L][0-9]*)+|RHTM[0-9]*|ADPB[0-9]*)[ \t])(PSGS|SCCS|OPLS|(?:MSX)?(?:[A-V][0-9]*)+|SCC(?:[A-E][0-9]?)+)(?=[ \t])/;
const SHARED = { PSGS: 'MSXD', SCCS: 'SCCA', OPLS: 'MSXA' };
const EXTENDED = /^(?:MSX[A-K]|SCC[A-E])[ \t][^;\n]*(?:\?|@[A-Za-z]|:\d)|^(?:PSGS|SCCS|OPLS)[ \t]/m;
// The native compiler's channel order.
const MSX_ORDER = ['MSXD', 'MSXE', 'MSXF', 'SCCA', 'SCCB', 'SCCC', 'SCCD', 'SCCE', 'MSXA', 'MSXB', 'MSXC', 'MSXH', 'MSXI', 'MSXJ', 'MSXG'];
// MucoMSX one-letter forms of the commands that change timing.
const MSX_ALIAS = { u: 'XU', p: 'FC', r: 'FR', j: 'FJ', b: 'FB', D: 'ID', P: 'FD', R: 'XD', k: 'XT', x: 'XM', z: 'XS', f: 'XP' };
const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ROUTE = '\u0001';   // where a channel's own code starts (msxTracks)
const ORDER = 'ABCDEFGHIJKLMNOPQRSTUV';
const ORDER_OPL4 = 'ABCDEFGHIJKLMNOPQRSTUVWX';

// The tracks one part name writes to: 'A', 'A1' (page 1), 'MSXD', 'SCCB' …
export function partTracks(name) {
  const own = OPL4_NAME.exec(name);
  if (own) {
    // a letter with the digits after it: a track for each page (no digit: page 0)
    const out = [];
    const pages = (base, digits) => { for (const d of digits || '0') { const t = d === '0' ? base : base + d; if (!out.includes(t)) out.push(t); } };
    if (own[1].length === 4) pages(own[1], own[2]);
    else for (const m of own[2].matchAll(/([A-X])([0-9]*)/g)) pages(own[1] + m[1], m[2]);
    return out;
  }
  const prefix = name.startsWith('SCC') ? 'SCC' : name.startsWith('MSX') ? 'MSX' : '';
  return (name.slice(prefix.length).match(/[A-V][0-9]?/g) || []).map((p) => prefix + p);
}

function trackOrder(name) {
  const own = OPL4_NAME.exec(name);
  if (own) {
    // after the other chips' rows: OP3A–OP3L, WAVA–WAVX, RHTM, ADPB
    const kind = OPL4_KINDS.indexOf(own[1]), letter = own[1].length === 4 ? 0 : ORDER_OPL4.indexOf(own[2][0]);
    return 3000 + kind * 1000 + letter * 10 + (+own[2].replace(/^[A-X]/, '') || 0);
  }
  const prefix = name.startsWith('SCC') ? 2 : name.startsWith('MSX') ? 1 : 0;
  const rest = name.slice(prefix ? 3 : 0);
  return prefix * 1000 + ORDER.indexOf(rest[0]) * 10 + (+rest.slice(1) || 0);
}

// ---------- reading the text into nodes ----------
// The text of a track is a list of characters with where they came from. Macro calls
// (*n) are replaced by the macro's text, as the compiler does, so a / or ] inside a macro
// belongs to the repeat around the call.
// A row of OPL4 MML (seg.own): **n is added to the numbers of the macros called after it, and a
// macro may run over several lines (macros holds its lines).
// from: the call on the part row whose macro this is (its { row, col, len, macros }), kept with every character of it.
// macros: the numbers of the macros it is in, the one called on the row first.
function streamOf(segments, macros = new Map(), depth = 0, shift = { n: 0 }, from = undefined) {
  const s = [];
  for (const seg of segments) {
    const text = seg.text;
    for (let i = 0; i < text.length; i++) {
      const set = seg.own && text[i] === '*' && /^\*\*(-?\d+)/.exec(text.slice(i));
      if (set) { shift.n = +set[1]; i += set[0].length - 1; continue; }
      const m = text[i] === '*' && /^\*(\d+)/.exec(text.slice(i));
      const id = m && (seg.own ? String(+m[1] + shift.n) : m[1]);
      if (m && macros.has(id)) {
        const body = macros.get(id);
        if (depth < 8) s.push(...streamOf(Array.isArray(body) ? body : [body], macros, depth + 1, shift,
          from ? { ...from, macros: [...from.macros, +id] } : { row: seg.row, col: seg.col + i, len: m[0].length, macros: [+id] }).slice(0, -1));
        i += m[0].length - 1;
        continue;
      }
      s.push({ ch: text[i], row: seg.row, col: seg.col + i, macro: seg.macro, alone: seg.alone !== false, call: from });
    }
    s.push({ ch: ' ', row: 0, col: 0 });   // lines do not run into each other
  }
  return s;
}

// msx: read MucoMSX commands; lex (extended songs): the channel's octave and default
// length as the compiler fixes them where they are written.
// own: a row of OPL4 MML (its ? commands are skipped with their values).
function parse(s, msx = false, lex = null, own = false) {
  let i = 0;
  const peek = (k = 0) => (s[i + k] ? s[i + k].ch : '');
  // A number as the compilers read it: decimal, or $ and hexadecimal; blanks may stand before it.
  const num = () => {
    let k = 0, t = '', hex = false;
    while (peek(k) === ' ' || peek(k) === '\t') k++;
    const sign = /[-+]/.test(peek(k)) && /[$\d]/.test(peek(k + 1)) ? peek(k++) : '';
    if (peek(k) === '$') { hex = true; k++; }
    while ((hex ? /[0-9A-Fa-f]/ : /\d/).test(peek(k))) t += peek(k++);
    if (t === '') return null;
    i += k;
    return (sign === '-' ? -1 : 1) * parseInt(t, hex ? 16 : 10);
  };
  // The values after a command that is not looked at (a hex number's letters are not notes: p$4c, y$4a,$1f).
  const skip = (more = /[-+\d,]/) => { while (peek() === '$' || more.test(peek())) if (peek() === '$') { i++; while (/[0-9A-Fa-f]/.test(peek())) i++; } else i++; };
  // A length: { div } (n), { clocks } (%n) or {} (the default), with dots.
  const length = () => {
    const len = {};
    if (peek() === '%') { i++; len.clocks = num(); }   // (dots after %n do not count)
    else { const n = num(); if (n !== null) len.div = n; }
    len.dots = 0;
    while (peek() === '.') { len.dots++; i++; }
    return len;
  };
  const extend = () => {
    const ties = [];
    while (peek() === '^') { i++; ties.push(length()); }
    return ties;
  };
  // MucoMSX operands: numbers ($hex too) or - (off), separated by commas.
  const operands = () => {
    const args = [];
    for (;;) {
      const back = i;
      while (peek() === ' ' || peek() === '\t') i++;
      if (peek() === '$') {
        i++;
        let t = '';
        while (/[0-9A-Fa-f]/.test(peek())) t += s[i++].ch;
        args.push(parseInt(t || '0', 16));
      } else if (/[+-]?\d/.test(peek() + peek(1)) && (/\d/.test(peek()) || /\d/.test(peek(1)))) {
        let sign = 1;
        if (peek() === '+' || peek() === '-') { sign = peek() === '-' ? -1 : 1; i++; }
        args.push(sign * num());
      } else if (peek() === '-') { i++; args.push('-'); }
      else { i = back; break; }
      const comma = i;
      while (peek() === ' ' || peek() === '\t') i++;
      if (peek() !== ',') { i = comma; break; }
      i++;
    }
    return args;
  };
  // An o or v without a number: the last one written. The compiler of the A–K rows (and of a plain song's MSX rows) has
  // looked at the character after it and goes on behind that one, so it is lost (after a - the next too). At the end of
  // a macro there is none, and it goes on below the row of the macro's definition: without end where that is above.
  const numberless = (t, start) => {
    const node = { t, v: null, bare: { cmd: t, at: s[start], own, end: false } };
    if (numberlessFound) numberlessFound.push(node.bare);
    if (own) return node;
    const here = s[start], row = (x) => x.call?.row ?? x.row;
    const there = (k) => !!s[k] && s[k].row === here.row && s[k].col === here.col + k - start && !s[k].macro === !here.macro;
    let j = i;
    while (there(j) && (s[j].ch === ' ' || s[j].ch === '\t')) j++;
    if (there(j)) i = j + (s[j].ch === '-' && there(j + 1) ? 2 : 1);
    else if (here.macro) {
      node.bare.end = true;
      const below = row(here) < here.row ? s.findIndex((x, k) => k >= i && row(x) > here.row) : -1;
      i = below < 0 ? s.length : below;
    }
    return node;
  };
  // MUCOM88 x repeats the last written pitch class in the current octave.
  // Resolve it while parsing, before the repeat blocks are played.
  let lastPitch = 0;
  const nodes = [];
  const stack = [{ body: nodes }];
  const top = () => stack[stack.length - 1].body;
  while (i < s.length) {
    const start = i, c = peek();
    if (msx && (c === '?' || (c === '@' && /[A-Za-z]/.test(peek(1))))) {
      i++;
      let name = '';
      if (c === '?' && /[A-Z]/.test(peek()) && /[A-Z]/.test(peek(1)) && !/[A-Za-z]/.test(peek(2))) { name = peek() + peek(1); i += 2; }
      else if (/[A-Za-z]/.test(peek())) { name = MSX_ALIAS[peek()] || peek(); i++; }
      const args = operands();
      const n = typeof args[0] === 'number' ? args[0] : null;
      if (name === 'FD' || name === 'XD') {
        while (/[ \t=]/.test(peek())) i++;
        if (peek() === '{') i++;
        if (name === 'FD') { if (n !== null) top().push({ t: 'label', id: n }); }
        else { while (i < s.length && peek() !== '}') i++; i++; }   // effects are not played
      } else if (name === 'XU' && n) top().push({ t: 'unit', v: n });
      // MSX-MUSIC instruments as @n numbers them: ?IRn = @n, ?IU0 = @0, ?IUn = @(16 + n)
      else if (name === 'IR' && n !== null) top().push({ t: '@', v: n });
      else if (name === 'IU' && n !== null) top().push({ t: '@', v: n ? 16 + n : 0 });
      else if (name === 'XT' && n !== null) top().push({ t: 'type', v: n });
      else if (name === 'XM' && n !== null) top().push({ t: 'xm', mode: n, v: typeof args[1] === 'number' ? args[1] : null });
      else if (name === 'XS' && n !== null) top().push({ t: 'step', v: n & 255, src: { at: s[start], letterLen: i - start, len: i - start } });
      else if (name === 'XP') top().push({ t: 'step', v: null });
      else if (name === 'FC' && n !== null) top().push({ t: 'call', id: n });
      else if (name === 'FJ' && n !== null) top().push({ t: 'jump', id: n });
      else if (name === 'FR') top().push({ t: 'ret' });
      else if (name === 'FB' && args.length === 1 && n === 0) top().push({ t: 'mark' });
      else if (name === 'FB' && n) top().push({ t: 'fb', count: n, target: typeof args[1] === 'number' ? args[1] : null });
      else if (name === 'ID' && args.length > 1) {
        const len = { units: typeof args[1] === 'number' ? args[1] : 1 };
        const src = { at: s[start], letterLen: i - start, len: i - start };
        top().push(args[0] === '-' ? { t: 'rest', len, ties: [], src } : { t: 'note', semi: 0, drum: args[0], len, ties: [], src });
      }
      continue;
    }
    if (own && c === '?') {
      // ?XX, the row's letter of ?EC, then numbers, signs and commas
      i++;
      for (let k = 0; k < 2 && /[A-Z]/.test(peek()); k++) i++;
      if (/[A-X]/.test(peek()) && /[\d,]/.test(peek(1))) i++;
      skip();
      continue;
    }
    // (two-letter commands of the rows whose second letter is a command here: ML MC, POL, EXON …)
    if (own && ((c === 'M' && /[FWCLDT]/.test(peek(1))) || (c === 'R' && /[Fm]/.test(peek(1))) || (c === 'K' && peek(1) === 'D'))) {
      i += 2;
      skip();
      continue;
    }
    // K n and k n move the notes that follow by semitones (the two add up), so the tracker shows
    // the notes that sound; shift is what an edit takes off again before it writes the note.
    // (The rows of OPL4 MML, and the parts mucomDotNET's compiler reads: msub.KEYSIFT adds the two
    // to every note it reads. Not the MSX channels of a MucoMSX song, where K is not a command.)
    if ((own || !msx) && (c === 'K' || c === 'k')) {
      i++;
      const v = num();
      if (v !== null) { top().push({ t: c === 'K' ? 'shiftK' : 'shiftk', v }); continue; }
      i--;
    }
    if (own && c === 'P' && peek(1) === 'O') {
      i += 2;
      if (/[SRL]/.test(peek())) i++;
      skip();
      continue;
    }
    if (own && c === 'E' && peek(1) === 'X') {
      i += 2;
      if (peek() === 'O' && /[NF]/.test(peek(1))) i += 2;
      skip();
      continue;
    }
    if (msx && c === ':' && /\d/.test(peek(1))) { i++; top().push({ t: 'label', id: num() }); continue; }
    if (msx && c === '}') { i++; continue; }
    if (c === ROUTE) { i++; top().push({ t: 'route' }); continue; }
    if (lex && (c === 'o' || c === '>' || c === '<')) {
      i++;
      if (c === 'o') { const v = num(); if (v !== null) lex.oct = v; } else lex.oct += c === '>' ? 1 : -1;
      top().push({ t: 'o', v: lex.oct });
      continue;
    }
    if (lex && c === 'l') { i++; lex.def = length(); continue; }
    if (c in SEMI || c === 'x' || c === 'r') {
      i++;
      let semi = c === 'r' ? null : c === 'x' ? lastPitch : SEMI[c];
      while (c !== 'r' && /[+\-#]/.test(peek())) semi += peek() === '-' ? -1 : 1, i++;
      if (semi !== null) lastPitch = (semi + 12) % 12;
      const letterLen = i - start;
      const len = length();
      if (lex && len.div === undefined && (len.clocks === undefined || len.clocks === null)) Object.assign(len, lex.def ? { ...lex.def, l: true } : { deflt: true });
      const ties = extend();
      top().push({ t: c === 'r' ? 'rest' : 'note', semi, len, ties, src: { at: s[start], letterLen, len: i - start } });
    } else if (c === '{') {
      // Portamento: the first note sounds (for its length), the rest only move the octave.
      i++;
      const inner = [];
      let first = null;
      while (i < s.length && peek() !== '}') {
        const k = peek();
        if (k in SEMI) {
          const st = i;
          i++;
          let semi = SEMI[k];
          while (/[+\-#]/.test(peek())) semi += peek() === '-' ? -1 : 1, i++;
          lastPitch = (semi + 12) % 12;
          const letterLen = i - st;
          const len = length();
          // (brace: where the { is; the OPL4 MML compiler's play position of the slide is there)
          const node = { t: 'note', semi, len, ties: [], porta: true, src: { at: s[st], letterLen, len: i - st, brace: s[start] } };
          if (!first) { first = node; inner.push(node); }
        } else if (k === '>' || k === '<') { inner.push({ t: k === '>' ? 'up' : 'down', inPorta: !!first }); i++; }
        else if (k === 'o') { const at = i++, v = num(); inner.push({ ...(v === null && own ? numberless('o', at) : { t: 'o', v }), inPorta: !!first }); }
        else i++;
      }
      i++;
      // The compiler also accepts {c>c}4 and {c>c}%n, including in macros.
      while (peek() === ' ' || peek() === '\t') i++;
      const after = length();
      if (first && (after.div !== undefined || after.clocks !== undefined)) first.len = after;
      top().push({ t: 'porta', inner });
    } else if (msx && (c === '[' || c === '/' || c === ']')) {
      // MSX rows are played by following the code (msxTracks), where a repeat may open on
      // one line and close on another: flat markers instead of a nested loop.
      i++;
      top().push(c === '[' ? { t: 'lstart' } : c === '/' ? { t: 'lexit' } : { t: 'lend', count: num() ?? 2 });
    } else if (c === '[') { i++; const loop = { t: 'loop', body: [], exit: -1, count: 2 }; top().push(loop); stack.push(loop); }
    else if (c === '/') { i++; if (stack.length > 1 && stack[stack.length - 1].exit < 0) stack[stack.length - 1].exit = top().length; }     // (the last round ends at the first one)
    else if (c === ']') {
      i++;
      const n = num();
      if (stack.length > 1) { const loop = stack.pop(); if (n !== null) loop.count = n; }
    } else if (c === '>' || c === '<') { i++; top().push({ t: c === '>' ? 'up' : 'down' }); }
    else if (c === 'o') { i++; const v = num(); top().push(v === null && !msx ? numberless('o', start) : { t: 'o', v }); }
    else if (c === 'l') { i++; top().push({ t: 'l', len: length() }); }
    else if (c === 'C') { i++; top().push({ t: 'C', v: num() }); }
    else if (c === '@') {
      i++;
      const n = /[-+]/.test(peek()) ? null : num();
      if (n !== null) top().push({ t: '@', v: n });
      else if (peek() === '"') {
        // A voice by name: @"name"
        let name = '';
        i++;
        while (i < s.length && peek() !== '"') name += s[i++].ch;
        i++;
        top().push({ t: '@', v: name });
      }
    }
    else if (c === 'v') {
      i++;
      const v = num();
      let k = 0;
      while (peek(k) === ' ' || peek(k) === '\t') k++;
      top().push(v === null && !msx && !own && peek(k) !== 'm' ? numberless('v', start) : { t: 'v', v });      // (vm is a command of its own)
      skip(/[\d,]/);
    }
    else if (c === ')' || c === '(') { i++; const n = num(); top().push({ t: 'vrel', d: (c === ')' ? 1 : -1) * (n ?? 1) }); }
    else if (c === '&') { i++; top().push({ t: 'tie' }); }
    else if (c === 'L') { i++; top().push({ t: 'L' }); }
    else if (c === ':' || c === '!') { i++; top().push({ t: 'end', at: s[start] }); }
    else if (c === '%') { i++; top().push({ t: 'count', v: num() }); }
    else if (c === 's') { i++; top().push({ t: 's', v: num() }); }
    else if (c === '^') { i++; top().push({ t: 'extend', len: length() }); }
    else if (c === '\\') {
      // \=n,v picks the echo (the n-th note back); \ alone plays it for the last note's length.
      const at = s[i];
      i++;
      if (peek() === '=') { i++; top().push({ t: 'echoSet', v: num() }); skip(/[\d,]/); }
      else top().push({ t: 'echo', src: { at, letterLen: 1, len: 1 } });
    }
    else if (own && (c === ' ' || c === '\t')) i++;   // (a blank takes no numbers with it: c %7 c)
    else if (own && c === "'") {
      // 'a memo': not MML
      i++;
      while (i < s.length && peek() !== "'" && s[i].row === s[start].row) i++;
      i++;
    }
    else {
      // A named OPNA register such as yTL,2,14 contains no loop marker.
      i++;
      if (c === 'y' && /[A-Z]/.test(peek()) && /[A-Z]/.test(peek(1)) && peek(2) === ',') i += 2;
      if (c === '$') i--;
      skip(own ? /[-+\d,.]/ : /[-+\d,.%]/);     // (%n after a command of an OPL4 row is the length in clocks)
    }
  }
  return nodes;
}

// ---------- playing the nodes into events ----------
// Lengths the way the compiler counts them (msub.STLIZM, SETRST, SETLIZ):
//   note  %n, or C/n (or the default) with every dot adding half of the last part; a byte
//   rest  the same, but only one dot unless the driver is mucomDotNET (#driver, MSX songs)
//   l     every dot
// In an extended MucoMSX song lengths are fixed where written (the default and l too); on
// a compact channel a length is a number of units (%n, or 192/n) of ?XU ticks.
function extTicks(len, st) {
  if (len.units !== undefined) return len.units * (st.compact ? st.unit : 1);
  if (len.deflt) return st.compact ? st.unit : 24;
  if (st.compact) return (len.clocks ?? (len.div ? Math.max(1, Math.round(192 / len.div)) : 1)) * st.unit;
  return ticksOf(len, st, len.l ? 'l' : 'note');
}
function ticksOf(len, st, kind = 'note') {
  if (len.clocks !== undefined && len.clocks !== null) return len.clocks & 255;
  let t = len.div ? Math.floor(st.clock / len.div) : st.count;
  if (kind === 'rest' && !st.dotnet) return len.dots ? ((t & 255) + ((t & 255) >> 1)) & 255 : t & 255;
  let cnt = t, add = 0;
  for (let d = 0; d < len.dots; d++) { cnt >>= 1; add += cnt; }
  return kind === 'l' ? t + add : (t + add) & 255;
}

// A PSG / SCC track of type 4 (?XT4): its notes start the shared effects ?XD0–?XD9 (the
// note's place in the octave: c = 0, c+ = 1 … a = 9) instead of sounding a pitch.
const fxTrack = (st) => st.ext && st.base && st.type !== null && (st.type & 5) === 4;

// What the compilers of the OPNA and OPL4 rows work out as they read, once and in the order of the text, whatever
// the repeats do ([c/>c]1c: the last c is an octave up): each note's octave, transposition and length, with s.
// c: the state so far. -> true where the row ends (! :).
function read(nodes, c) {
  // (s: added to the length of one note or ^, taken from the next)
  const swung = (len) => { const n = Math.max(0, len + c.shuffle); c.shuffle = -c.shuffle; return n; };
  const shift = () => (c.shiftK || 0) + (c.shiftk || 0);
  for (const node of nodes) {
    switch (node.t) {
      case 'note': case 'rest': {
        const own = (l) => (node.t === 'note' ? swung(ticksOf(l, c, 'note')) : ticksOf(l, c, 'rest'));
        const len = node.ties.reduce((sum, l) => sum + own(l), own(node.len));
        node.at = { len, oct: c.oct, clock: c.clock, shift: shift() };
        if (node.t === 'note') { c.last = len; c.history.unshift(12 * (c.oct + 1) + node.semi + shift()); c.history.length = Math.min(c.history.length, 10); }
        break;
      }
      case 'extend': node.at = { len: swung(ticksOf(node.len, c)) }; break;
      case 'echo': node.at = { len: c.last, midi: c.history[c.echo], oct: c.oct, clock: c.clock }; break;
      case 'echoSet': c.echo = Math.max(0, (node.v || 1) - 1); break;
      case 'count': if (node.v) c.count = node.v; break;
      case 'shiftK': c.shiftK = node.v; break;
      case 'shiftk': c.shiftk = node.v; break;
      case 'up': c.oct = Math.min(8, c.oct + 1); break;
      case 'down': c.oct = Math.max(1, c.oct - 1); break;
      case 'v': if (node.v !== null) c.volSet = node.v; else if (node.bare) node.last = node.bare.last = c.volSet ?? 0; break;
      case 'o': if (node.v !== null) c.octSet = node.v; else if (node.bare) node.bare.last = c.octSet ?? 1; c.oct = Math.max(1, Math.min(8, c.octSet ?? 1)); break;     // (without a number: the last one)
      case 'l': c.count = ticksOf(node.len, c, 'l'); break;
      case 's': c.shuffle = node.v || 0; break;
      case 'C': if (node.v) c.clock = node.v; break;
      case 'end': return true;
      case 'porta': if (read(node.inner, c)) return true; break;
      case 'loop': if (read(node.body, c)) return true; break;
    }
  }
  return false;
}

// (ext: the MSX rows of an extended song work their lengths out as they are played; the others were read above)
function run(nodes, st, out, rep) {
  for (const node of nodes) {
    if (st.ended) return;
    switch (node.t) {
      case 'note': case 'rest': {
        let len = st.ext ? extTicks(node.len, st) + node.ties.reduce((sum, l) => sum + extTicks(l, st), 0) : node.at.len;
        // s n: key-on revise, added to one note and taken from the next.
        if (st.ext && node.t === 'note' && st.shuffle) { len = Math.max(0, len + st.shuffle); st.shuffle = -st.shuffle; }
        const ev = { tick: st.tick, len, kind: node.t, src: node.src, rep, oct: node.at?.oct ?? st.oct, clock: node.at?.clock ?? st.clock, unit: st.compact ? st.unit : 0 };
        if (node.t === 'note') {
          ev.midi = 12 * (ev.oct + 1) + node.semi;
          const shift = node.at ? node.at.shift : (st.shiftK || 0) + (st.shiftk || 0);
          if (shift) { ev.shift = shift; ev.midi += shift; }
          ev.inst = node.drum ?? st.inst;
          if (node.drum !== undefined) ev.drumHit = true;   // ?ID: its own mask order
          if (fxTrack(st)) ev.fx = ((node.semi % 12) + 12) % 12;
          ev.vol = st.vol;
          if (st.tie) ev.tied = true;
          if (node.porta) ev.porta = true;
        }
        st.tie = false;
        out.push(ev);
        st.tick += len;
        if (node.t === 'note') { st.last = len; st.history.unshift(ev.midi); st.history.length = Math.min(st.history.length, 10); }
        break;
      }
      case 'echo': {
        const { midi, len, oct, clock } = node.at || { midi: st.history[st.echo], len: st.last, oct: st.oct, clock: st.clock };
        if (midi === undefined || !len) break;
        out.push({ tick: st.tick, len, kind: 'note', midi, oct, clock, inst: st.inst, vol: st.vol, echo: true, src: node.src, rep });
        st.tick += len;
        break;
      }
      case 'echoSet': st.echo = Math.max(0, (node.v || 1) - 1); break;
      case 'count': if (node.v) st.count = node.v; break;
      case 'extend': {
        // ^len after a gap: the last note (or rest) gets longer.
        const ev = out[out.length - 1];
        const add = node.at ? node.at.len : extTicks(node.len, st);
        if (ev) ev.len += add;
        st.tick += add;
        break;
      }
      case 'porta': run(node.inner, st, out, rep); break;
      case 'shiftK': st.shiftK = node.v; break;
      case 'shiftk': st.shiftk = node.v; break;
      case 'up': st.oct = Math.min(8, st.oct + 1); break;
      case 'down': st.oct = Math.max(1, st.oct - 1); break;
      case 'o': st.oct = Math.max(1, Math.min(8, node.v ?? st.octSet ?? (st.ext ? st.oct : 1))); if (node.v !== null) st.octSet = node.v; break;     // (without a number: the last one)
      case 'l': st.count = ticksOf(node.len, st, 'l'); break;
      case 's': st.shuffle = node.v || 0; break;
      case 'C': if (node.v && !st.compact) st.clock = node.v; break;
      case 'unit': st.unit = node.v; break;
      // PSG / SCC track types: 1 notes, 2 literal steps (?XS, ?XP) of the length ?XM set
      // (?XM0: the next step's own value), 4 notes that start effects.
      case 'type': st.type = node.v; break;
      case 'xm': if (node.mode === 0) st.stepNext = true; else if (node.v !== null) st.stepLen = node.v; break;
      case 'step': {
        if (!st.base) break;
        if (st.stepNext && node.v !== null) { st.stepLen = node.v; st.stepNext = false; }
        const type = st.type ?? 1;
        if (fxTrack(st) && node.v !== null) {
          // a note byte that starts effect ?XD(byte >> 4)
          const len = ((node.v & 15) + 1) * st.unit;
          out.push({ tick: st.tick, len, kind: 'note', midi: 12 * (st.oct + 1) + (node.v >> 4), fx: node.v >> 4, inst: st.inst, vol: st.vol, src: node.src, rep, oct: st.oct, clock: st.clock, unit: st.unit });
          st.tick += len;
        } else if (type & 1 && node.v !== null) {
          // ?XS on a note track is a note byte: pitch (12+ a rest) and length in units.
          const pitch = node.v >> 4, len = ((node.v & 15) + 1) * st.unit;
          const ev = { tick: st.tick, len, kind: pitch >= 12 ? 'rest' : 'note', src: node.src, rep, oct: st.oct, clock: st.clock, unit: st.unit };
          if (pitch < 12) Object.assign(ev, { midi: 12 * (st.oct + 1) + pitch, inst: st.inst, vol: st.vol });
          out.push(ev);
          st.tick += len;
        } else if (type & 2) st.tick += Math.max(1, st.stepLen || 1);
        break;
      }
      case '@': st.inst = node.v; break;
      case 'v': if ((node.v ?? node.last ?? null) !== null) st.vol = node.v ?? node.last; break;
      case 'vrel': st.vol = (st.vol ?? 0) + node.d; break;
      case 'tie': st.tie = true; break;
      case 'L': st.loopTick = st.tick; break;
      case 'end': st.ended = true; st.endAt = node.at; return;
      case 'loop':
        for (let k = 0; k < Math.max(1, node.count); k++) {
          const last = k === node.count - 1;
          run(last && node.exit >= 0 ? node.body.slice(0, node.exit) : node.body, st, out, rep || k > 0);
          if (st.ended || st.tick > 1e7) return;
        }
        break;
    }
  }
}

// Source positions of a track's events, and which of them are written once but played
// more than once (repeats, macros, phrases).
function finish(events) {
  const seen = new Map();
  for (const ev of events) {
    const at = ev.src.at;
    // alone: false when the line is written by several parts (AB c d e): editing it changes them all.
    const brace = ev.src.brace;
    ev.src = { row: at.row, col: at.col, len: ev.src.len, letterLen: ev.src.letterLen, macro: !!at.macro, alone: at.alone !== false, call: at.call };
    if (brace && brace.row === at.row) ev.src.brace = brace.col;
    const key = `${at.row}:${at.col}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const ev of events) ev.shared = seen.get(`${ev.src.row}:${ev.src.col}`) > 1;
}

// Where more notes for a track can be written: after its last line's MML (or on a new line
// after it), at the octave the track ends on; on a compact MucoMSX row, in front of its !.
function tailOf(segs, st, compact) {
  const lastSeg = segs[segs.length - 1];
  const tail = { row: lastSeg.row, col: lastSeg.end, alone: lastSeg.alone, oct: st.oct, shift: (st.shiftK || 0) + (st.shiftk || 0), ended: st.ended };
  if (compact && st.endAt && st.endAt.row === lastSeg.row && st.endAt.col === lastSeg.end - 1) Object.assign(tail, { col: st.endAt.col, before: true, ended: false });
  return tail;
}

// The MSX channels of an extended MucoMSX song: one run of code, laid out as the compiler
// lays it out, and each channel played through it from its start. rows: every MSX row in
// the text's order, { ch, seg } (shared rows under their chip's first channel).
const COMPACT = /(?:\?XU|[?@]u)[ \t]*\d/;
const DEFINITION = /^[ \t]*(?:\?(?:FD|XD)|[?@][PR])[ \t]*[$\d]/;
function msxTracks(rows, macros) {
  const byChannel = new Map();
  for (const r of rows) {
    if (!byChannel.has(r.ch)) byChannel.set(r.ch, []);
    byChannel.get(r.ch).push(r.seg);
  }
  const compact = new Map([...byChannel].map(([ch, segs]) => [ch, segs.some((g) => COMPACT.test(g.text))]));
  // With ordinary (non-?XU) rows the compiler puts each channel's rows together, in channel
  // order, and ends each ordinary channel; otherwise the rows stay in the text's order.
  const grouped = [...compact.values()].some((c) => !c);
  const lex = new Map([...compact].map(([ch, c]) => [ch, { oct: c ? 4 : 6, def: null }]));
  const started = new Set();
  // A channel starts at its first own row that is not a definition.
  const mark = (ch, seg) => {
    if (seg.shared || started.has(ch) || DEFINITION.test(seg.text)) return [seg];
    started.add(ch);
    return [{ text: ROUTE, row: 0, col: 0, ch }, seg];
  };
  const code = [], labels = new Map(), routes = new Map();
  // The shared effects (?XDn={…}), for the tracker: where each is defined and its text.
  const effects = new Map();
  const XD = /(?:\?XD|[?@]R)[ \t]*(\$[0-9A-Fa-f]+|\d+)[ \t]*=?[ \t]*\{[^}]*\}?/g;
  for (const { seg } of rows) {
    for (const m of seg.text.matchAll(XD)) {
      const id = m[1][0] === '$' ? parseInt(m[1].slice(1), 16) : +m[1];
      if (!effects.has(id)) effects.set(id, { row: seg.row, col: seg.col + m.index, len: m[0].length, text: m[0].endsWith('}') ? m[0] : m[0] + ' …' });
    }
  }
  const add = (ch, segs) => {
    for (const node of parse(streamOf(segs, macros), true, lex.get(ch))) {
      if (node.t === 'label' && !labels.has(node.id)) labels.set(node.id, code.length);
      if (node.t === 'route' && !routes.has(ch)) routes.set(ch, code.length);
      code.push(node);
    }
  };
  if (grouped) {
    for (const ch of MSX_ORDER) {
      if (!byChannel.has(ch)) continue;
      add(ch, byChannel.get(ch).flatMap((g) => mark(ch, g)));
      if (!compact.get(ch)) code.push({ t: 'end' });
    }
  } else for (const r of rows) add(r.ch, mark(r.ch, r.seg));
  const tracks = [];
  for (const ch of MSX_ORDER) {
    const own = (byChannel.get(ch) || []).filter((g) => !g.shared);
    if (!own.length) continue;
    const st = { ext: true, compact: compact.get(ch), base: MSX_ORDER.indexOf(ch) < 8, type: null, stepLen: 1, stepNext: false, unit: 1, shuffle: 0, tick: 0,
      oct: compact.get(ch) ? 4 : 6, count: compact.get(ch) ? 1 : 24, clock: 128, inst: null, vol: null, tie: false, loopTick: null, ended: false, last: 0, history: [], echo: 0 };
    const events = [], played = new Map(), counters = new Map(), calls = [], loops = [];
    let pc = routes.has(ch) ? routes.get(ch) + 1 : code.length, mark = pc, steps = 0;
    while (pc < code.length && !st.ended && steps++ < 200000 && st.tick < 1e7) {
      const node = code[pc], again = played.has(pc);
      if (!again) played.set(pc, st.tick);
      if (node.t === 'call') {
        const to = labels.get(node.id);
        if (to !== undefined && calls.length < 8) { calls.push(pc + 1); pc = to; continue; }
      } else if (node.t === 'ret') {
        if (!calls.length) break;
        pc = calls.pop();
        continue;
      } else if (node.t === 'jump') {
        const to = labels.get(node.id);
        if (to === undefined) break;
        // Back to where this channel has been: that is its loop.
        if (played.has(to) && !calls.length) { st.loopTick = played.get(to); break; }
        pc = to;
        continue;
      } else if (node.t === 'lstart') loops.push({ at: pc, pass: 1 });
      else if (node.t === 'lend' || node.t === 'lexit') {
        const loop = loops[loops.length - 1];
        if (loop && node.t === 'lend' && loop.pass < node.count) { loop.pass++; pc = loop.at + 1; continue; }
        if (loop && node.t === 'lexit') {
          // [A / B]n: on the last pass, leave at / (to after the matching ])
          let depth = 0, k = pc + 1, count = null;
          for (; k < code.length; k++) {
            if (code[k].t === 'lstart') depth++;
            else if (code[k].t === 'lend') { if (!depth) { count = code[k].count; break; } depth--; }
          }
          if (count !== null && loop.pass >= count) { loops.pop(); pc = k + 1; continue; }
        } else loops.pop();
      } else if (node.t === 'mark') mark = pc;
      else if (node.t === 'fb') {
        const to = node.target === null ? mark : labels.get(node.target);
        const n = (counters.get(pc) || 0) + 1;
        if (to !== undefined && n < node.count) { counters.set(pc, n); pc = to; continue; }
        counters.delete(pc);
      } else if (node.t !== 'label' && node.t !== 'route') run([node], st, events, again);
      pc++;
    }
    finish(events);
    tracks.push({ name: ch, events, end: st.tick, loopTick: st.loopTick, clock: st.clock, unit: compact.get(ch) ? st.unit : 0, tail: tailOf(own, st, compact.get(ch)),
      effects, fxTail: fxTrack(st) });
  }
  return tracks;
}

// [| a | b |] on a row of several names: the text the pos-th of them plays, the rest of the
// row blanked so that every character stays in its column (Opl4Mml.cs, Chosen).
function chosen(text, pos) {
  const out = new Array(text.length).fill(' ');
  let on = false;
  for (let c = 0; c < text.length; c++) {
    if (!on && text[c] === '[' && text[c + 1] === '|') {
      c += 2; on = true;
      for (let left = pos; left > 0 && on;) {
        if (c >= text.length) { on = false; break; }
        if (text[c++] !== '|') continue;
        if (c < text.length && text[c] === ']') { c++; on = false; } else left--;
      }
      c--;
      continue;
    }
    if (on && text[c] === '|') {
      const end = text.indexOf('|]', c);
      c = end < 0 ? text.length : end + 1;
      on = false;
      continue;
    }
    out[c] = text[c];
  }
  return out.join('');
}

// A line of a song with rows of OPL4 MML, its 'memos' blank and its comment cut off (a ; or a brace in a
// memo is the memo's): Opl4Mml.cs's Plain.
function plain(line) {
  let out = '', memo = false;
  for (const c of line) {
    if (c === "'") { memo = !memo; out += ' '; }
    else if (memo) out += ' '.repeat(c.length);
    else if (c === ';') break;
    else out += c;
  }
  return out;
}

// The o and v without a number of a song: [{ cmd, at: { row, col }, own (a row of OPL4 MML), end (the end of a macro),
// last (the number it takes), part }], in a macro once.
let numberlessFound = null;
export function numberlessIn(text) {
  const all = new Map();
  numberlessFound = [];
  try {
    for (const x of (timeline(text), numberlessFound)) { const key = `${x.at.row}:${x.at.col}`, old = all.get(key); if (!old || (old.own && !x.own)) all.set(key, x); }
  } finally { numberlessFound = null; }
  return [...all.values()].sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col);
}

// The song's tracks: [{ name, events: [{ tick, len, kind, midi, oct, inst, vol, tied,
// porta, rep, shared, src: { row, col, len, letterLen, macro, call } }], end, loopTick, clock }]
export function timeline(text) {
  const lines = text.split('\n');
  const macros = new Map();
  lines.forEach((line, k) => {
    const m = readMacro(line);
    if (m) macros.set(m.id, { text: m.text, row: k + 1, col: m.col, macro: true });
  });
  // A song with rows of OPL4 MML: its compiler reads a macro to its closing brace, over lines.
  const ownSong = lines.some((line) => OPL4_PART.test(line));
  if (ownSong) {
    for (let k = 0; k < lines.length; k++) {
      const head = /^#[ \t]*\*[ \t]*(\d+)[ \t]*\{/.exec(lines[k]);
      if (!head) continue;
      const segs = [];
      let depth = 1, at = head[0].length, closed = false;
      for (; k < lines.length && !closed; k++, at = 0) {
        const l = plain(lines[k]);
        let end = at;
        for (; end < l.length; end++) {
          if (l[end] === '"' && l.indexOf('"', end + 1) > 0) { end = l.indexOf('"', end + 1); continue; }   // (a brace in a voice's name)
          if (l[end] === '{') depth++;
          if (l[end] === '}' && --depth === 0) { closed = true; break; }
        }
        segs.push({ text: l.slice(at, end), row: k + 1, col: at, macro: true, own: true });
        if (closed) break;
      }
      if (closed) macros.set(String(+head[1]), segs);
    }
  }
  const extended = EXTENDED.test(text);
  const segments = new Map();
  const msxRows = [];
  lines.forEach((line, k) => {
    const m = PART.exec(line) || OPL4_PART.exec(line);
    if (!m) return;
    let body = OPL4_PART.test(line) ? plain(line.slice(m[0].length)) : line.slice(m[0].length);
    const semicolon = body.indexOf(';');
    if (semicolon >= 0) body = body.slice(0, semicolon);
    // PSGS / SCCS / OPLS: definitions for the first channel of their chip; not a track.
    const share = SHARED[m[2]];
    if (share) {
      if (extended) msxRows.push({ ch: share, seg: { text: body, row: k + 1, col: m[0].length, shared: true } });
      return;
    }
    const tracksHere = partTracks(m[2]);
    for (const track of tracksHere) {
      if (!segments.has(track) && !(extended && /^(MSX|SCC)/.test(track))) segments.set(track, []);
      // alone: the line writes only to this track, so notes can be added at its end.
      const own = OPL4_NAME.test(track);
      // (a row of OPL4 MML with [| a | b |]: each of its tracks has its own of the texts)
      const seg = { text: own && body.includes('[|') ? chosen(body, tracksHere.indexOf(track)) : body, row: k + 1, col: m[0].length, alone: tracksHere.length === 1, end: m[0].length + body.trimEnd().length, own };
      if (extended && /^(MSX|SCC)/.test(track)) msxRows.push({ ch: track, seg });
      else segments.get(track).push(seg);
    }
  });
  // Rests take every dot under the mucomDotNET driver, which MUCOMSX songs are compiled for.
  const dotnet = /^#driver[ \t]+mucomDotNET/im.test(text) || [...segments.keys()].some((n) => /^(MSX|SCC)/.test(n)) || /^#SSGExtend[ \t]+On/im.test(text);
  const tracks = extended ? msxTracks(msxRows, macros) : [];
  for (const [name, segs] of segments) {
    const own = OPL4_NAME.test(name), found = numberlessFound?.length;
    const nodes = parse(streamOf(segs, macros), false, null, own);
    if (numberlessFound) for (const x of numberlessFound.slice(found)) x.part = name;
    // (the OPL4 MML compiler counts lengths as mucomDotNET's: a rest takes every dot)
    const st = { dotnet: dotnet || own, shuffle: 0, tick: 0, oct: 6, count: 24, clock: 128, inst: null, vol: null, tie: false, loopTick: null, ended: false, last: 0, history: [], echo: 0 };
    const events = [];
    const c = { ...st };
    read(nodes, c);
    run(nodes, st, events, false);
    Object.assign(st, { oct: c.oct, clock: c.clock, shiftK: c.shiftK, shiftk: c.shiftk });      // (what a note written after them gets)
    finish(events);
    // A part with no notes yet still gets a column, to start writing it from the tracker.
    tracks.push({ name, events, end: st.tick, loopTick: st.loopTick, clock: st.clock, unit: 0, tail: tailOf(segs, st, false) });
  }
  tracks.sort((a, b) => trackOrder(a.name) - trackOrder(b.name));
  return tracks;
}

// ---------- writing back ----------
const LETTERS = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];

// A length in clocks as MML: 8, 4., or %12 when no note value fits. On a compact MucoMSX
// row (unit: ticks per unit) it is a number of units, %1–%16.
export function lengthText(ticks, clock = 128, unit = 0) {
  if (unit) return `%${Math.max(1, Math.min(16, Math.round(ticks / unit)))}`;
  for (const dots of [0, 1, 2]) {
    // base + base/2 + base/4 …
    const factor = [1, 1.5, 1.75][dots];
    const base = ticks / factor;
    if (Number.isInteger(base) && base > 0 && clock % base === 0) {
      let cnt = base, add = 0;
      for (let d = 0; d < dots; d++) { cnt >>= 1; add += cnt; }
      if (base + add === ticks) return String(clock / base) + '.'.repeat(dots);
    }
  }
  return `%${ticks}`;
}

// A whole note or rest of any length: pieces of at most a whole note (each length is a
// byte), tied with ^ for a note, separate rests for a rest. letters: 'c+', 'r' …
export function tokenText(letters, ticks, clock = 128, unit = 0) {
  if (unit) {
    // Compact rows have no ties: a long note is played again every 16 units.
    const out = [];
    for (let left = Math.max(1, Math.round(ticks / unit)); left > 0; left -= 16) out.push(`${letters}%${Math.min(16, left)}`);
    return out.join(' ');
  }
  const pieces = [];
  for (let left = ticks; left > 0; left -= Math.min(left, clock)) pieces.push(lengthText(Math.min(left, clock), clock));
  if (!pieces.length) return '';
  return letters === 'r' ? pieces.map((l) => 'r' + l).join(' ') : letters + pieces.join('^');
}

// A note at `midi` written where the octave is `oct`: c+, >d<, <<a>> …
export function noteText(midi, oct, length = '') {
  const want = Math.floor(midi / 12) - 1;
  const d = want - oct;
  const name = LETTERS[((midi % 12) + 12) % 12] + length;
  return d > 0 ? '>'.repeat(d) + name + '<'.repeat(d) : d < 0 ? '<'.repeat(-d) + name + '>'.repeat(-d) : name;
}
