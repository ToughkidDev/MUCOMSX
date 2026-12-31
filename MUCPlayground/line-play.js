// Playing one line (or a few): the song is rewritten so that only those rows make sound.
//   rows before them   keep the settings they leave behind (voice, volume, octave, length,
//                      tempo …), with every repeat run, and lose their notes, rests and
//                      ties, so the selected rows start with the settings they have in the song
//   the selected rows  stay as they are, except L and repeat marks without their partner
//                      (a loop that starts or ends outside the rows), which become spaces
//   rows after them    keep only the part name
// Every row stays where it is (and its columns too), so the playing position is shown on
// the editor's own text. Other lines (tags, voices, macros, waves) are kept.

import { plain, macroHead, readMacro, readRow, taken, macroNumber } from './mml-macro.js';
import { extendedSong, ymNames } from './mml-timeline.js';
import { noteLists } from './opl4-table.js';

// (The OPL4 MML rows, WAVA–WAVX, OP3A–OP3L, RHTM and ADPB with their pages, are part lines too.)
// (OPLS, PSGS and SCCS rows hold MucoMSX's shared definitions, ?FD… over several lines, not a part.)
const PART = /^([ \t]*)(?!(?:OPL|PSG|SCC)S[ \t])(WAV(?:[A-X][0-9]*)+|(?:MSX)?(?:[A-V][0-9]*)+|SCC(?:[A-E][0-9]?)+)(?=[ \t])/;

// The rows of OPL4 MML.
const OWN = /^(?:WAV[A-X]|OP3[A-L]|RHTM|ADPB)/;

// The part line a row holds: { head (indent and name), name, body }, or null.
export function partLine(line) {
  const m = PART.exec(line || '');
  return m ? { head: m[0], name: m[2], body: line.slice(m[0].length) } : null;
}
export const isOwnRow = (line) => OWN.test(partLine(line)?.name || '');

// Whether a part line has anything that takes time (a note, rest or macro call).
export function playsSomething(line) {
  const p = partLine(line);
  if (!p) return false;
  const own = OWN.test(p.name), body = own ? plain(p.body) : p.body, { memos, colons, end } = readRow(body);
  const last = own || /^(?:MSX|SCC|PSG|OPL)/.test(p.name) ? end : colons[0] ?? end;       // (:n is a label of an extended MSX row)
  return /[a-grx]|\*\d/.test(memos.reduceRight((s, [a, b]) => (a < last ? s.slice(0, a) + s.slice(b) : s), body.slice(0, last)));
}

// An "L" that is the loop point, not the last letter of a command's name (ML, yTL, ySL …):
// those follow a capital letter, which no command that could stand before a loop point ends in.
// Nor the first letter of a ? command (?LS, ?LV, ?LA, ?LD of the WAV rows).
const loopPointAt = (body, i) => body[i] === 'L' && !/[A-Z?]/.test(body[i - 1] || '');
// A hexadecimal value ($8a): its digits are not notes.
const hexAt = (body, i) => (body[i] === '$' ? /^\$[0-9a-fA-F]*/.exec(body.slice(i))[0].length : 0);

// ---------- the rows before: their settings ----------
// What the rows before the selected ones leave behind is worked out rather than copied: every
// repeat is run as often as it says ("[c)]3" leaves the volume three higher; what the
// compilers work out as they read, the octave, l, K, k, C, V, s ..., goes by the text alone), macros are expanded, and
// a setting that a later one of its kind replaces is left out, so a row stays short (the
// compilers take 1,023 bytes). An effect is a list of { key, abs, rel } or { key, text }, in the
// order the settings were made; one without a key is kept where it is, and what is before it too.
// ?VSn,clocks is { key: 'v', abs: ?VSn, slide: its text, from: the volume it starts at }; what comes after it goes on
// from where it went (still).
const still = ({ slide, from, ...item }) => item;
const more = (old, item) => ({ ...still(old), rel: old.rel + item.rel, ...(item.ends && { top: item.top, ends: (old.ends || [0, item.top]).map((x) => level(x + item.rel, item.ends)) }) });
function push(list, item) {
  if (/^\?[VP]L/.test(item.key || '')) { pushList(list, item); return; }
  if (item.key) {
    for (let i = list.length - 1; i >= 0 && list[i].key; i--) {
      const old = list[i];
      if (old.key !== item.key) continue;
      if (item.key === '?XU') { list[i] = item; return; }   // (makes the row one of MucoMSX's compact ones: stays first)
      list.splice(i, 1);
      if (item.abs === undefined && item.text === undefined) item = more(old, item);
      else if (item.slide && item.from?.abs === undefined) item = { ...item, from: item.from ? more(old, item.from) : still(old) };
      break;
    }
  } else if (list.length && !list.at(-1).key && list.at(-1).text === item.text) return;
  list.push(item);
}
// ?VL and ?PL: { key, abs: ?VLn or ?VL-, pair: its items have a q, rel: the notes since }. When another
// is chosen, or none, what the last note left (its level, and its q of a pair) stays in its place, under
// a key of its own: ?VL=true, ?VL=false (?VL= where the list is not known: chosen before a repeat's start).
function pushList(list, item) {
  const name = item.key.slice(0, 3), start = list.findLastIndex((x) => !x.key) + 1;
  const find = (key) => list.findIndex((x, i) => i >= start && x.key === key);
  const at = find(name), old = list[at];
  if (item.key !== name && item.key !== name + '=') {
    const was = find(item.key);
    if (was >= 0) list.splice(was, 1);
    list.push(item);
    return;
  }
  if (item.abs === undefined) {          // so many notes
    if (old?.abs?.endsWith('-')) return;
    if (old) list.splice(at, 1);
    list.push({ key: name, abs: old?.abs, pair: old?.pair, rel: (old?.rel || 0) + item.rel });
    if (item.key !== name) leave(list.length - 1, 0);
    return;
  }
  if (old) leave(at, item.tied || 0);
  list.push({ key: name, abs: item.abs, pair: item.pair, rel: item.rel });
  function leave(i, more) {
    const { abs, pair, rel } = list[i], key = name + '=' + (abs === undefined ? '' : !!pair), other = find(key);
    if (abs?.endsWith('-') || rel + more <= 0 || other > i) { list.splice(i, 1); return; }
    list[i] = { key, abs, pair, rel: rel + more };
    if (other >= 0) list.splice(other, 1);
  }
}
// ) and ( of the WAV and OP3 rows stop at 0 and at top (15; after vm2 and vm3 127), so many of them are not their
// sum. An item of them has what 0 and top come to (ends): what is between moves by rel and stops there. steps: the
// same in three of them at most.
const level = (x, [low, high]) => Math.max(low, Math.min(high, x));
function steps(rel, [low, high], top) {
  const by = (n) => (n > 0 ? ')' : '(') + Math.min(top, Math.abs(n));
  const all = low === level(rel, [0, top]) && high === level(top + rel, [0, top]) ? [rel]
    : low >= rel ? [rel - low, top + low - high, high - top] : [top + rel - high, high - low - top, low];
  return all.filter(Boolean).map(by);
}
function pushAll(list, more, times = 1) {
  if (more.some((x) => !x.key)) times = Math.min(times, 1);
  for (let k = 0; k < times; k++) for (const x of more) push(list, x);
}
// from, to: C and V as they are before the list and after it. A volume, a length or T stands for what it was
// under the V or C it was read with (item.V, item.C), which is written before it where another is in force.
const SCALES = { C: 'C128', V: 'V0' };
function written(list, from = {}, to = {}) {
  const now = { ...from }, scale = (x, all) => Object.keys(SCALES).map((k) => {
    if ((!all && !(k in x)) || x[k] === now[k]) return '';
    now[k] = x[k];
    return x[k]?.text ?? SCALES[k];
  });
  const each = list.flatMap((x) => (x.slide ? [...(x.from ? [x.from] : []), { text: x.slide, V: x.V }] : [x]));
  return [...each.flatMap((x) => (x.scale ? scale({ [x.key]: x.scale }) : [...scale(x), one(x)])), ...scale(to, true)].filter(Boolean).join(' ');
  function one({ key, abs, rel, text, ends, top }) {
    if (text !== undefined) return text;
    const out = abs === undefined ? [] : [abs];
    if (/^\?[VP]L/.test(key)) { if (rel > 0) out.push(`${key.slice(0, 3)}+${rel}`); return out.join(' '); }   // (so many of the list's items on)
    if (rel && key === 'o') out.push((rel > 0 ? '>' : '<').repeat(Math.abs(rel)));
    else if (ends) out.push(...steps(rel, ends, top));
    else if (key === 'v') { if (rel % 256) out.push((rel > 0 ? ')' : '(') + Math.abs(rel % 256)); }     // (a byte: ADPB's goes round)
    else if (rel) out.push(`${key}${rel}+`);          // D5+, ?DT5+
    return out.join(' ');
  }
}

// A number as the compilers read it: decimal, or $ and hexadecimal; blanks may stand before it (and after a %).
const DIGITS = String.raw`(?:\$[0-9a-fA-F]+|\d+)`, NUM = String.raw`[-+]?(?:%[ \t]*)?${DIGITS}`;
const value = (text) => { const m = /([-+]?)[ \t]*(?:\$([0-9a-fA-F]+)|(\d+))/.exec(text); return m ? (m[1] === '-' ? -1 : 1) * (m[2] ? parseInt(m[2], 16) : +m[3]) : 0; };
const LENGTH = new RegExp(String.raw`^(?:%?[ \t]*${DIGITS})?\.*`), COUNT = new RegExp(String.raw`^[\])(](?:[ \t]*(${DIGITS}))?`);
const LIST_USE = new RegExp(String.raw`^\?[VP]L[ \t]*(\+?)[ \t]*${DIGITS}`);
const ARGS = new RegExp(String.raw`^(?:[ \t]*${NUM}(?:[ \t]*,[ \t]*(?:${NUM})?)*)?`);
// The commands' names: a ? command, one of two or more letters, or a letter.
const NAME = /^(?:\?[A-Z]{2}|yTL|y[A-Z]{2,3}|EXON|EXOF|EX|KD|PO[SRL]?|PC|RF|Rm|MF|MW|MC|ML|MD|MT|vm|pm|[a-zA-Z@])/;

// The lists a WAV row of the song takes an item a note of (?VL, ?PL): the notes that are lost are counted for them.
const listsOf = (name, lines) => (/^WAV/.test(name) ? ['?VL', '?PL'].filter((k) => lines.some((l) => l[0] !== '?' && new RegExp(`\\${k}[ \\t]*[$\\d]`).test(l.split(';')[0]))) : []);

// What the compilers keep as they read, once and in the order of the text, whatever a repeat does (also after
// the / of its last round, which is not played): octave, length, transposition, the scales of lengths (C) and
// volumes (V), and on the OPL4 rows the lengths' swing. The other commands are played, as often as the repeat says.
const READ = new Set(['o', 'l', 'K', 'k', 'C', 'V', 's', '\\=', '**', 'PO', 'POS', 'POR', 'POL']);

// The settings of a piece of MML. ctx: { n, frames, mask, over, lists } of the part so far (over: after
// a jump); add: the effect list the row is written from.
function settle(body, song, ctx, add, own, drums, depth = 0) {
  const put = (item) => { if (ctx.mute && !READ.has(item.key)) return; push(add, item); if (!READ.has(item.key)) for (const f of ctx.frames) push(f.body, item); };
  const putAll = (list, times) => { if (ctx.mute) return; pushAll(add, list, times); for (const f of ctx.frames) pushAll(f.body, list, times); };
  let i = 0;
  const length = () => { i += LENGTH.exec(body.slice(i))[0].length; };
  // (a note after & takes no item: it has the one of the note before it, which & gives back till then)
  const step = (by) => { ctx.tie = by < 0; for (const key of ctx.lists || []) put({ key, rel: by }); };
  // (s: the sign of what it adds to a length turns with every note and ^ the compiler reads)
  const turn = () => { if (ctx.swing) { ctx.swing = -ctx.swing; put({ key: 's', text: `s${ctx.swing}` }); } };
  // (o without a number: the last one written with one)
  const octave = (text) => { if (/[$\d]/.test(text)) ctx.octave = `o${value(text)}`; ctx.oct = +(ctx.octave || 'o1').slice(1); put({ key: 'o', abs: ctx.octave || 'o1', rel: 0 }); };
  // (> at o8 and < at o1 change nothing for the compiler of the A–K rows; in a slide it goes on, to the other end's notes)
  const shift = (c, slide) => {
    const by = (c === '>') !== ctx.turned ? 1 : -1;
    if (ctx.sharp && !slide && ctx.oct === (by > 0 ? 8 : 1)) return;
    ctx.oct += by;
    put(ctx.sharp && (ctx.oct < 1 || ctx.oct > 8 || ctx.oct === (by > 0 ? 1 : 8)) ? { key: 'o', abs: `o${((ctx.oct + 7) & 7) + 1}`, rel: 0 } : { key: 'o', rel: ctx.turned ? -by : by });
  };
  // (after an o or v without a number, or a #, the compiler of the A–K and MSX rows loses a character; at the end of a
  // macro it goes on below the macro's row: mml-timeline.js, numberless)
  const lose = () => {
    if (own) return;
    const m = /^[ \t]*(?:-.|.)?/.exec(body.slice(i))[0];
    if (depth && /^-?$/.test(m.trimStart())) ctx.lost = true; else i += m.length;
  };
  while (i < body.length && !ctx.lost) {
    const c = body[i], rest = body.slice(i);
    if (c === ';') break;
    if (c === ':' && ctx.sharp) break;          // (the rest of the row, or of the macro, is not read)
    if (c === '#' && ctx.sharp) { i++; lose(); continue; }
    if (c === "'") { const close = body.indexOf("'", i + 1); i = close < 0 ? body.length : close + 1; if (close < 0 && depth && !own) ctx.lost = true; continue; }
    if (c === '[' && body[i + 1] === '|' && body.indexOf('|]', i + 2) > 0) {   // a text for each part or channel
      const close = body.indexOf('|]', i + 2);
      put({ text: `[|${body.slice(i + 2, close).split('|').map((x) => {
        ctx.each = true;               // (which may set C and V for some of the letters alone)
        const list = [], now = { ...ctx, frames: [], read: { ...ctx.read }, mute: null };
        settle(x, song, now, list, own, drums, depth);
        return ` ${written(list, ctx.read, now.read)} `;
      }).join('|')}|]` });
      ctx.oct = NaN;                   // (each letter's own from here to the next o)
      i = close + 2; continue;
    }
    let m = /^\\=/.exec(rest);
    if (m) { const text = m[0] + ARGS.exec(rest.slice(2))[0]; put({ key: '\\=', text }); i += text.length; continue; }   // (an echo note is a note: \ alone goes)
    if (c === '*' && body[i + 1] === '*' && (m = macroNumber(body, i + 2, !own))) { ctx.n = m.n; put({ key: '**', text: body.slice(i, m.end) }); i = m.end; continue; }
    if (c === '*' && (m = macroNumber(body, i + 1, !own))) {
      i = m.end;
      const id = m.n + ctx.n, open = own ? undefined : song.open.get(id), text = open?.text ?? (ctx.decimal ? song.decimal : song.macros).get(id);
      if (depth < 8 && text !== undefined) settle(text, song, ctx, add, own, drums, depth + 1);
      if (ctx.lost === true || (open?.loose && ctx.lost === undefined)) ctx.lost = song.rows.get(id) || 0;
      continue;
    }
    if ((m = /^\?F([CJ])[ \t]*(\d+)/.exec(rest))) {   // MucoMSX's shared phrases: what they set
      i += m[0].length;
      const text = song.phrases.get(+m[2]);
      // (one that only sets something is called as it is: "?FD253={w0 ?FR}", which the row may not hold)
      if (text !== undefined && /^(?:[ \t]*(?:[wP]\d+|\?(?!F[CJB]|ID)[A-Z]{2}[-\d$a-fA-F,]*))*[ \t]*$/.test(text)) put({ key: `?FC${/w/.test(text) ? 'w' : m[2]}`, text: `?FC${m[2]}` });
      else if (depth < 8 && text !== undefined) {
        const list = [];
        settle(text, song, { n: ctx.n, frames: [], mask: ctx.mask, vm: ctx.vm, read: {}, once: ctx.once }, list, own, drums, depth + 1);
        putAll(list.filter((x) => !READ.has(x.key)).map(({ C, V, ...x }) => x), 1);
      }
      continue;
    }
    // a drum hit, a label, phrases' ends and repeats, the end of the part, "start here"
    if ((m = /^(?:\?ID[-\d$a-fA-F, \t]*|\?FB[\d, \t]*|\?FR|:\d+|!|J)/.exec(rest))) { i += m[0].length; continue; }
    if (/[a-grx]/.test(c)) { if (c !== 'r') { step(1); turn(); } ctx.tie = false; i++; while ((ctx.sharp ? /[+-]/ : /[+\-#]/).test(body[i] || '')) i++; length(); continue; }
    if (c === '^') { turn(); i++; length(); continue; }
    if (c === '&' || c === '\\') { step(c === '&' ? -1 : 1); i++; continue; }
    if (c === '{') {
      step(1); turn();
      const close = body.indexOf('}', i), end = close < 0 ? body.length : close + 1;
      for (const x of body.slice(i, end).match(/o[ \t]*(?:\$[0-9a-fA-F]+|\d*)|[<>]/g) || []) if (x[0] === 'o') octave(x); else shift(x, true);
      i = end;
      while (body[i] === ' ' || body[i] === '\t') i++;
      length(); continue;
    }
    if (c === '[') { ctx.frames.push({ body: [], exit: null }); i++; continue; }
    if (c === '/') {
      const f = ctx.frames.at(-1);
      if (f && !f.exit) {              // (the last round ends at the first one)
        f.exit = f.body.slice(); f.slash = ctx.once.n++;
        if (!ctx.mute && ctx.once.dead.has(f.slash)) ctx.mute = { f, mask: ctx.mask, vm: ctx.vm, tie: ctx.tie };
      }
      i++; continue;
    }
    if (c === ']') {
      m = COUNT.exec(rest); i += m[0].length;
      const f = ctx.frames.pop(), times = m[1] ? value(m[1]) : 2;
      if (f?.exit && times === 1) ctx.once.seen.add(f.slash);
      if (f && ctx.mute?.f === f) { ctx.mask = ctx.mute.mask; ctx.vm = ctx.mute.vm; ctx.tie = ctx.mute.tie; ctx.mute = null; }
      if (f && times > 1) { putAll(f.body, times - 2); putAll(f.exit || f.body, 1); }
      continue;
    }
    if (c === '>' || c === '<') { shift(c); i++; continue; }
    if (c === ')' || c === '(') {
      m = COUNT.exec(rest); i += m[0].length;
      if (drums) put({ text: m[0].trim() });
      else {
        const rel = (c === ')' ? 1 : -1) * (m[1] ? value(m[1]) : 1), top = [2, 3].includes(value(ctx.vm)) ? 127 : 15;
        put({ key: 'v', rel, ...((ctx.wav || ctx.op3) && { top, ends: [0, top].map((x) => level(x + rel, [0, top])) }) });
      }
      continue;
    }
    if (loopPointAt(body, i)) { i++; continue; }
    if ((m = /^%[ \t]*(?:\$[0-9a-fA-F]+|\d+)/.exec(rest))) { put({ key: 'l', text: m[0] }); i += m[0].length; continue; }   // a length in clocks alone
    // (an echo row: its row's letter)
    if (own && (m = /^\?EC[A-X]/.exec(rest))) { const text = m[0] + /^(?:[ \t]*,[-+\d$a-fA-F \t]*)*/.exec(rest.slice(4))[0]; put({ key: '?EC', text: text.trim() }); i += text.length; continue; }
    if (own && (m = LIST_USE.exec(rest))) {
      const name = rest.slice(0, 3), n = value(m[0].slice(3)), abs = name + n;
      i += m[0].length;
      put(m[1] ? { key: name, rel: n } : { key: name, abs, pair: ctx.pairs?.has(abs), rel: ctx.tie ? -1 : 0, tied: ctx.tie ? 1 : 0 });
      continue;
    }
    if ((m = NAME.exec(rest))) {
      const name = m[0], cents = name === '?DT' && ctx.wav ? 'D' : name;   // (a WAV row's ?DT is its D)
      let j = name.length;
      if (name === '@' && (m = /^@[ \t]*"[^"]*"?/.exec(rest))) j = m[0].length;   // a voice by name
      else if (name === '@' && (m = /^@[ \t]*[%W$][0-9a-fA-F]*/.exec(rest))) j = m[0].length;
      if (name[0] === 'y' && name.length > 1 && rest[j] === ',') j++;     // yTL,1,20
      j += ARGS.exec(rest.slice(j))[0].length;
      if (/^[ \t]*-(?![\d$%])/.test(rest.slice(j)) && name[0] === '?') j = rest.indexOf('-', j) + 1 + /^(?:[ \t]*,[ \t]*\d+)*/.exec(rest.slice(rest.indexOf('-', j) + 1))[0].length;   // ?EP-
      if (name === 'l') while (rest[j] === '.') j++;
      const plus = (name === 'D' || name === '?DT') && rest[j] === '+' && !/\d/.test(rest[j + 1] || '');
      const text = rest.slice(0, j).trim();
      i += j + (plus ? 1 : 0);
      if (SCALES[name]) { if (ctx.each || ctx.read[name]?.text !== text) ctx.read[name] = { text }; put({ key: name, scale: ctx.read[name] }); }
      else if (name === 's' && /[$\d]/.test(text)) { ctx.swing = value(text); put({ key: 's', text: `s${ctx.swing}` }); }
      else if (plus) put({ key: cents, rel: value(text) });
      else if (own && (name === '?VL' || name === '?PL')) put({ key: name, abs: text, rel: ctx.tie ? -1 : 0, tied: ctx.tie ? 1 : 0 });     // (?VL-)
      else if (name === 'o') { octave(text); if (!/[$\d]/.test(text)) lose(); }
      else if (name === 'v' && !own && !/[$\d]/.test(text) && !/^[ \t]*m/.test(body.slice(i))) { if (!drums) put({ key: 'v', abs: ctx.volume || 'v0', rel: 0, V: ctx.read.V }); lose(); }
      else if (name === 'D' || name === '?DT') put({ key: cents, abs: text, rel: 0 });
      else if (name === '?VS') put({ key: 'v', abs: `?VS${value(text)}`, rel: 0, V: ctx.read.V, ...(text.includes(',') && { slide: text }) });
      else if (drums && name === '@') { ctx.mask = text; put({ key: '@', text }); }
      else if (drums && ['v', 'vm', 'p', 'pm'].includes(name)) {
        // what the drums chosen by the last @ get
        if (text.includes(',') || !ctx.mask) put({ key: name + ',', text, ...(name === 'v' && { V: ctx.read.V }) });
        else { put({ key: `${ctx.mask} ${name}`, text: `${ctx.mask} ${text}`, ...(name === 'v' && { V: ctx.read.V }) }); put({ key: '@', text: ctx.mask }); }
      } else if (name === 'v') { ctx.volume = `v${value(text)}`; put({ key: 'v', abs: text, rel: 0, V: ctx.read.V }); }
      else if (name === 'vm') { if (ctx.vm !== text) { ctx.vm = text; put({ text }); } }   // (a volume is read by the mode in force)
      else if (name[0] === 'y') put({ key: text.slice(0, text.lastIndexOf(',')), text });
      else put({ key: name, text, ...((name === 'l' && !text.includes('%') || name === 'T') && { C: ctx.read.C }) });
      continue;
    }
    if (!/[\s&|\\]/.test(c) && !(c === '-' && ctx.sharp)) put({ text: c });      // (a - alone there is a sign without its number)
    i++;
  }
}

// The places of the definitions written on part lines (?FDn={ … }, over several rows of the part):
// row -> [{ from, to, def }] with def { id, first, last, text }; and phrases: n -> the text of ?FDn.
export function definitions(lines) {
  const at = new Map(), open = new Map(), phrases = new Map();
  lines.forEach((line, k) => {
    const shared = /^[ \t]*(OPLS|PSGS|SCCS)[ \t]/.exec(line), p = shared ? { head: shared[0], name: shared[1] } : partLine(line);
    if (!p) return;
    const row = k + 1, comment = line.indexOf(';'), end = comment < 0 ? line.length : comment;
    let i = p.head.length, now = open.get(p.name), from = i;
    const spans = [];
    while (i < end) {
      if (!now) {
        const m = /\?([A-Z]{2})[ \t]*(\d+)[\d, \t]*=[ \t]*\{/.exec(line.slice(i, end));
        if (!m) break;
        from = i + m.index; i = from + m[0].length;
        now = { def: { kind: m[1], id: +m[2], first: row, last: row, text: '' }, depth: 1 };
      }
      const start = i;
      for (; i < end && now.depth; i++) { if (line[i] === '{') now.depth++; if (line[i] === '}') now.depth--; }
      now.def.text += line.slice(start, now.depth ? i : i - 1) + ' '; now.def.last = row;
      spans.push({ from, to: i, def: now.def });
      if (now.depth) break;
      if (now.def.kind === 'FD') phrases.set(now.def.id, now.def.text);
      now = null; from = i;
    }
    if (now) open.set(p.name, now); else open.delete(p.name);
    if (spans.length && !shared) at.set(row, spans);
  });
  return { at, phrases };
}

// The song's macros by number. In a song with rows of OPL4 MML a macro runs to its closing
// brace, over several lines (Opl4Mml.cs); below, if given, gets the indices of the lines below its first.
// decimal: only those that rows of OPL4 MML can call (macroHead).
export function songMacros(lines, below = null, decimal = false) {
  const macros = new Map(), over = lines.some((l) => OWN.test(partLine(l)?.name || ''));
  lines.forEach((line, k) => {
    if (below?.has(k)) return;
    const m = readMacro(line);
    if (m) { if (!decimal || !m.hex) macros.set(m.id, m.text); return; }
    const head = over && macroHead(line);
    if (!head || head.hex) return;
    let text = '', depth = 1;
    for (let at = head.col, first = k; k < lines.length; k++, at = 0) {
      if (k > first) below?.add(k);
      const l = plain(lines[k]);
      for (let i = at; i < l.length; i++) {
        if (l[i] === '"' && l.indexOf('"', i + 1) > 0) { i = l.indexOf('"', i + 1); continue; }   // (a brace in a voice's name)
        if (l[i] === '{') depth++;
        if (l[i] === '}' && --depth === 0) { macros.set(head.id, text + l.slice(at, i)); return; }
      }
      text += l.slice(at) + ' ';
    }
  });
  return macros;
}

// An OPL4 row's macro as its rows' first text: a ^ or & before its first note, which belongs to a note before the
// rows, becomes a rest or nothing. -> { text, moved: there was one, note: it has a note or a rest }; null: not known (**).
function opening(text, macros, n, depth = 0) {
  let out = '', moved = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], rest = text.slice(i);
    let m = /^(?:"[^"]*"|'[^']*'|\?[A-Z]{2}|\$[0-9a-fA-F]+)/.exec(rest);
    if (m) { out += m[0]; i += m[0].length - 1; continue; }
    if (/[a-grx{]/.test(c)) return { text: out + rest, moved, note: true };
    if (c === '^') return { text: `${out}r${rest.slice(1)}`, moved: true, note: true };
    if (c === '&') { moved = true; out += ' '; continue; }
    if (rest.startsWith('**')) return null;
    if ((m = /^\*(\d+)/.exec(rest))) {
      const body = macros.get(+m[1] + n), inside = body === undefined || depth > 7 ? null : opening(body, macros, n, depth + 1);
      if (!inside) return null;
      moved ||= inside.moved; i += m[0].length - 1;
      if (inside.note) return { text: out + (inside.moved ? inside.text : m[0]) + text.slice(i + 1), moved, note: true };
      out += inside.moved ? inside.text : m[0];
      continue;
    }
    out += c;
  }
  return { text: out, moved, note: false };
}

// The song rewritten to play rows `from`..`to` (1-based, inclusive).
// at: only a piece of row `from`, as a macro there: { col (where it starts: what is before it on the row, and then
// the texts of pre, count as the rows before), put (what plays in its place), end (the row goes on from here; null: it does not) }.
export function lineSnippet(text, from, to, at = null) {
  // The rows named as OPL4 MML's that play voices of the YM2608 are read by the compiler of the A–K rows, once their
  // memos and comments are off them.
  const ym = ymNames(text), ownRow = (name) => OWN.test(name) && !ym(name), ext = extendedSong(text);
  const lines = text.split('\n').map((line) => { const p = partLine(line); return p && ym(p.name) ? p.head + plain(p.body) : line; });
  const below = new Set(), defs = definitions(lines), song = { macros: songMacros(lines, below), decimal: songMacros(lines, null, true), phrases: new Map(defs.phrases), rows: new Map(), open: new Map() };
  // open: a macro whose } the compiler of the A–K rows does not find on its line (a memo or a comment hides it); loose:
  // it does not come back from there (a : before that sends it back).
  lines.forEach((line, k) => {
    const head = !below.has(k) && macroHead(line);
    if (!head) return;
    song.rows.set(head.id, k + 1);
    if (!readMacro(line) && !below.has(k + 1)) { const body = line.slice(head.col); const { end, colons } = readRow(body); song.open.set(head.id, { text: body.slice(0, end), loose: !colons.length }); }
    else song.open.delete(head.id);
  });
  const parts = new Map();   // part name -> what settle() keeps of it
  const isDrums = (name) => /^(?:MSX)?(?:[A-V]\d*)*G/.test(name) || /^RHTM/.test(name);
  // A definition the selected rows are part of is played as if it stood on the part itself.
  const cut = (def) => def.first <= to && def.last >= from;
  // Repeat marks in the selected rows, per part, to find the ones without a partner.
  const marks = new Map();   // part name -> [{ row, i, kind }]
  const begun = new Set();   // the parts with a note in the selected rows so far
  const shifts = new Map(); // the **n of the parts there
  const volumes = new Set(); // the parts with a v there
  for (const spans of defs.at.values()) for (const { def } of spans) if (def.kind === 'FD' && cut(def)) song.phrases.delete(def.id);
  const before = new Map();  // part name -> [{ row, add }], what its rows before were turned into
  const stubs = new Map();   // such a definition's place, for what else calls it: row -> text
  for (const [row, spans] of defs.at) {
    for (const { def } of spans) if (def.kind === 'FD' && def.first === row && cut(def)) {
      const at = def.first < from ? def.first : def.last;
      stubs.set(at, `${stubs.get(at) || ''} ?FD${def.id}={ r%1 ?FR }`);
    }
  }
  const pairs = new Set(noteLists(lines).filter((d) => d.items[0]?.text[0] === '(').map((d) => `?${d.kind}${d.n}`));
  // once: the /s of each part's rows by number, and those in a repeat of one round ([a/b]1), whose rest is not
  // played. Its ] comes later, so the rows are read twice where there is one.
  const dead = new Map();
  const turned = (name) => lines.some((l) => /^#invert[ \t]+on[ \t\r]*$/i.test(l)) || (name === 'K' && lines.some((l) => /^#pcminvert[ \t]+on[ \t\r]*$/i.test(l)));     // (> and < the other way round)
  const newCtx = (name) => ({ n: 0, oct: 6, turned: !ownRow(name) && turned(name), frames: [], mask: '', vm: '', read: {}, lists: listsOf(name, lines), wav: /^WAV/.test(name), op3: /^OP3/.test(name) && !ym(name), decimal: OWN.test(name) || (ext && /^(?:MSX|SCC)/.test(name)), sharp: !ownRow(name) && !(ext && /^(?:MSX|SCC)/.test(name)), pairs, once: { n: 0, seen: new Set(), dead: dead.get(name) || new Set() } });
  // (a slide of the volume starts where one of a row above went: the rows before all pass at once)
  const slides = (add, ctx) => {
    const at = add.findIndex((x) => !x.key || x.key === 'v'), first = add[at], last = add.findLast((x) => x.key === 'v');
    if (first?.slide && !first.from && ctx.went) add[at] = { ...first, from: ctx.went };
    if (last) ctx.went = last.slide ? still(last) : null;
  };
  // (-> the settings of a row, as text)
  const settleRow = (line, p, spans, ctx, row) => {
    let body = line;
    for (const s of [...spans].reverse()) {
      body = body.slice(0, s.from) + (cut(s.def) ? line.slice(s.from, s.to).replace(/^\?[A-Z]{2}[^{]*=[ \t]*\{/, '') : '') + body.slice(s.to);
    }
    const add = [], was = { ...ctx.read };
    if (ctx.lost < row) ctx.lost = undefined;      // (the rows down to the macro's: the compiler passes them)
    settle(body.slice(p.head.length), song, ctx, add, ownRow(p.name), isDrums(p.name));
    slides(add, ctx);
    return { list: add, was, now: { ...ctx.read } };
  };
  const settleAt = (line, p, ctx) => {
    const add = [], was = { ...ctx.read };
    ctx.lost = undefined;
    for (const x of [line.slice(p.head.length, at.col), ...at.pre]) settle(x, song, ctx, add, ownRow(p.name), isDrums(p.name));
    slides(add, ctx);
    return written(add, was, ctx.read);
  };
  if (/\/[^]*\][ \t]*(?:0*1(?!\d)|\$0*1(?![\da-fA-F]))/.test(text)) {
    const read = new Map();
    lines.slice(0, at ? from : from - 1).forEach((line, k) => {
      const p = partLine(line), spans = defs.at.get(k + 1) || [];
      if (!p) return;
      const ctx = read.get(p.name) || newCtx(p.name);
      read.set(p.name, ctx);
      if (k + 1 < from) settleRow(line, p, spans, ctx, k + 1); else if (!spans.length) settleAt(line, p, ctx);
    });
    for (const [name, ctx] of read) dead.set(name, ctx.once.seen);
  }
  const added = [];          // the macros made for the first notes (opening): a free number of as many digits calls each, or a longer one
  const copyOf = (digits, n, body) => {
    for (let size = digits.length; size <= 5; size++) {
      for (let id = 10 ** size - 1; id >= 0 && id + n >= 0; id--) {
        if (id + n > 99999 || song.macros.has(id + n)) continue;
        song.macros.set(id + n, body); song.decimal.set(id + n, body); added.push(`#*${id + n}{${body}}`);
        return String(id).padStart(size, '0');
      }
    }
    return null;
  };
  const out = lines.map((line, k) => {
    const row = k + 1;
    const p = partLine(line);
    if (!p) return line;
    const spans = defs.at.get(row) || [];
    const kept = spans.filter((s) => !cut(s.def)).map((s) => line.slice(s.from, s.to)).join(' ') + (stubs.get(row) || '');
    if (row > to) return `${p.head} ${kept}`;   // a part name needs a space after it
    if (row < from) {
      const ctx = parts.get(p.name) || newCtx(p.name);
      parts.set(p.name, ctx);
      const add = settleRow(line, p, spans, ctx, row);
      before.set(p.name, [...(before.get(p.name) || []), { row, add, kept, head: p.head }]);
      return `${p.head} ${kept}${kept ? ' ' : ''}${written(add.list, add.was, add.now)}`;
    }
    let s = line;
    if (at && row === from && !spans.length) {
      const add = settleAt(line, p, parts.get(p.name) || newCtx(p.name));
      // (what plays keeps its column where the settings have room before it)
      s = `${`${p.head} ${add} `.padEnd(at.col)}${at.put}${at.end === null ? '' : line.slice(at.end)}`;
    }
    const wipe = (i, n) => { s = s.slice(0, i) + ' '.repeat(n) + s.slice(i + n); };
    for (const { from: a, to: b, def } of spans) {
      const head = /^\?[A-Z]{2}[^{]*=[ \t]*\{/.exec(line.slice(a, b));
      if (head) wipe(a, head[0].length);
      if (line[b - 1] === '}' && row === def.last) wipe(b - 1, 1);
      for (const m of line.slice(a, b).matchAll(/\?FR|\?FB[\d, \t]*|:\d+/g)) wipe(a + m.index, m[0].length);
    }
    const list = marks.get(p.name) || [];
    marks.set(p.name, list);
    (list.rows ||= []).push(row);
    const own = ownRow(p.name), msx = ext && /^(?:MSX|SCC)/.test(p.name);
    for (let i = p.head.length; i < s.length && s[i] !== ';'; i++) {
      if (s[i] === '"' || s[i] === "'") { const close = s.indexOf(s[i], i + 1); if (close > 0) i = close; continue; }
      if (s[i] === ':' && !own && !msx) break;
      if (s[i] === '?') { i += 2; continue; }
      if (s[i] === '$') { i += hexAt(s, i) - 1; continue; }
      if (!own && !msx && s[i] !== 'v' && taken(s, i)) { i += taken(s, i) - 1; continue; }     // (o without a number, #: what is lost)
      // (a v without a number, on an A–K or MSX row: the last one written, which need not be the one the rows before end with)
      if (!own && !volumes.has(p.name) && !isDrums(p.name)) {
        const m = /^v([ \t]*[$\d])?[ \t]*(?!m)(?:-.|.)?/.exec(s.slice(i)), set = s[i] === '*' && s[i + 1] === '*' && macroNumber(s, i + 2, !msx);
        if (set) { shifts.set(p.name, set.n); i = set.end - 1; continue; }
        const call = s[i] === '*' && macroNumber(s, i + 1, !msx);
        if (m || (call && /v[ \t]*[$\d]/.test(song.macros.get(call.n + (shifts.get(p.name) ?? parts.get(p.name)?.n ?? 0)) || ''))) volumes.add(p.name);
        if (m && !m[1] && parts.has(p.name)) s = s.slice(0, i) + (parts.get(p.name).volume || 'v0').padEnd(m[0].length) + s.slice(i + m[0].length);
      }
      if (!own && !msx && taken(s, i)) { i += taken(s, i) - 1; continue; }
      if (own && s[i] === '*' && !begun.has(p.name)) {
        const m = /^\*(\d+)/.exec(s.slice(i)), n = parts.get(p.name)?.n || 0;
        const body = m && !s.slice(p.head.length, i).includes('**') && song.decimal.get(+m[1] + n);
        const first = typeof body === 'string' ? opening(body, song.decimal, n) : null;
        const id = first?.moved ? copyOf(m[1], n, first.text) : null;
        if (id) {                    // (a longer number takes the blanks after it, so that what follows keeps its column)
          const room = /^ */.exec(s.slice(i + m[0].length))[0].length, more = id.length - m[1].length;
          s = s.slice(0, i + 1) + id + s.slice(i + m[0].length + Math.min(room, more));
        }
        if (first && !first.note) { i += m[0].length - 1; continue; }
      }
      if (!begun.has(p.name)) {
        // a tie or an added length with its note before the selected rows
        if (s[i] === '&') wipe(i, 1);
        else if (s[i] === '^') { s = s.slice(0, i) + 'r' + s.slice(i + 1); }
        else if (/[a-grx{*]/.test(s[i])) begun.add(p.name);
      }
      if (s[i] === '{') { const close = s.indexOf('}', i); if (close > 0) i = close; continue; }
      if ('[]/'.includes(s[i]) || loopPointAt(s, i)) list.push({ row, i, kind: s[i] });
    }
    return stubs.has(row) ? s.split(';')[0] + stubs.get(row) : s;
  });
  const blank = (row, i, n = 1) => {
    const s = out[row - 1];
    out[row - 1] = s.slice(0, i) + ' '.repeat(n) + s.slice(i + n);
  };
  for (const list of marks.values()) {
    const open = [];
    for (const m of list) {
      if (m.kind === 'L') blank(m.row, m.i);
      else if (m.kind === '[') open.push([m]);
      else if (m.kind === '/') { if (open.length) open.at(-1).push(m); else blank(m.row, m.i); }
      else if (open.length) open.pop();
      else {
        // "]n" with no "[" before it: the count goes too.
        const digits = COUNT.exec(out[m.row - 1].slice(m.i))[0].length;
        blank(m.row, m.i, digits);
      }
    }
    for (const group of open) for (const m of group) blank(m.row, m.i);   // (with its "/")
  }
  // MucoMSX's compact parts (?XU) run on into what follows them: each needs an end. In one with
  // definitions on its own rows, which must not be run into either, the rows before are gathered
  // in its first and the selected rows made a phrase of their own, which that jumps to.
  const compact = new Map();
  lines.forEach((line, k) => {
    const p = /^[ \t]*(?:MSX|SCC)/.test(line) && partLine(line);
    if (!p) return;
    const row = k + 1, c = compact.get(p.name) || { is: false, defs: false, first: row, head: p.head, last: row, chosen: 0 };
    c.is ||= /\?XU/.test(p.body); c.defs ||= defs.at.has(row); c.last = row;
    if (row >= from && row <= to) c.chosen = row;
    compact.set(p.name, c);
  });
  const close = (row, text) => { out[row - 1] = `${out[row - 1].split(';')[0]} ${text}`; };
  const ended = (row) => /!/.test(out[row - 1].split(';')[0].replace(/\{[^}]*\}/g, ''));
  let free = 255;
  for (const [name, { is, defs: own, first, head, last, chosen }] of compact) {
    if (!is) continue;
    // (a part with nothing to play stays a compact one: the shared phrases may count on it)
    if (first > to) { out[first - 1] = `${head} ?XU1 !${out[first - 1].slice(head.length)}`; continue; }
    if (!own) { if (!ended(last)) close(last, '!'); continue; }
    const rows = before.get(name) || [];
    if (!rows.length) { if (chosen) close(chosen, '!'); continue; }
    const all = [];
    for (const { add } of rows) pushAll(all, add.list);
    rows.forEach(({ row, kept, head }) => { out[row - 1] = `${head} ${kept}`; });
    if (chosen) while (defs.phrases.has(free)) free--;
    out[rows[0].row - 1] = `${rows[0].head} ${written(all, rows[0].add.was, rows.at(-1).add.now)} ${chosen ? `?FJ${free}` : '!'} ${rows[0].kept}`;
    if (chosen) {
      // Its opening goes on the row above, so that the selected row keeps its columns; a definition's
      // row of another part there joins the one above it first.
      const at = Math.min(...marks.get(name).rows), above = at - 1, last = rows.at(-1).row;
      const shared = /^[ \t]*(OPLS|PSGS|SCCS)(?=[ \t])/;
      let open = last;
      if (lines.slice(last, above).some((l) => l.trim() && !l.trim().startsWith(';'))) {
        const a = shared.exec(out[above - 1] || ''), b = shared.exec(out[above - 2] || '');
        if (a && b && a[1] === b[1]) {
          out[above - 2] = `${out[above - 2].split(';')[0]} ${out[above - 1].slice(a[0].length)}`;
          out[above - 1] = rows[0].head; open = above;
        } else open = 0;
      }
      if (open) out[open - 1] += ` ?FD${free}={`;
      else out[at - 1] = out[at - 1].replace(partLine(lines[at - 1]).head, `$& ?FD${free}={`);
      const stub = stubs.get(chosen) || '';           // (a definition may not stand in this one)
      if (stub) out[chosen - 1] = out[chosen - 1].slice(0, -stub.length);
      close(chosen, `! }${stub}`); free--;
    }
  }
  return [...out, ...added].join('\n');
}
