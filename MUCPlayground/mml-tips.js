// What the word at a place in the text means, for the box that explains it (playground.js): every
// command, note, tag, part name, and number of a voice, wave or table.
//   tipAt(lines, row, col, lang, timing) -> { row, a, b, form, title, text, value, target } or null
// row is 1-based, col is the index of the caret (or of the character pointed at, plus 1); the word
// is [a, b) of the line. value: what it comes to as written here (the note and its length, which of
// a command's values the place is at). target: its entry in the guide, or null.
// timing(): the tracks of the text (mml-timeline.js), asked only for notes; may be null.
import { wordAt } from './manual-lookup.js';
import { findEntry } from './manual.js';
import { WORDS, TAGS, UNKNOWN_TAG, PARTS, SAY, VOICE, ARGS } from './mml-tips-data.js';
import { TAGS as TAG_LINES } from './mml-reference.js';
import { FIELDS as FM_FIELDS, voiceAt } from './fm-preview.js';
import { FIELDS as OPL_FIELDS } from './opl-voice.js';
import { FIELD_TEXT as FM_TEXT } from './fm-editor.js';
import { FIELD_TEXT as OPL_TEXT } from './opl-editor.js';
import { lengthText } from './mml-timeline.js';
import { macroNumber } from './mml-macro.js';
import { MacroMap } from './macro-use.js';
import { waveAt } from './wave-preview.js';
import { noteLists, tableAt } from './opl4-table.js';

const fill = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o[k] ?? m);
const LONG = 230;
// The first sentences of a text, up to about LONG characters.
export function shorten(text, max = LONG) {
  if (text.length <= max) return text;
  let end = 0;
  for (const m of text.matchAll(/[.!?](?=\s)|[。！？]/g)) { if (m.index + 1 > max && end) break; end = m.index + 1; }
  return end ? text.slice(0, end) : text;
}

let memo = { lines: null };
const macros = (lines) => { if (memo.lines !== lines) memo = { lines, map: new MacroMap(lines) }; return memo.map; };

// Text that is no row, tag or definition: all of it.
const strayAt = (line = '') => (line.trim() && line[0] !== '#' ? { a: line.search(/\S/), b: line.trimEnd().length, t: null, part: 'stray' } : null);
// A place of a row with nothing explained there: a letter that is no command of the row's part, or (null) a blank.
// Of a line where nothing at all is explained: not a row of the song.
function unknownAt(lines, row, col) {
  const line = lines[row - 1] || '';
  let known = false;
  for (let c = 1; c <= line.length && !known; c++) known = !!wordAt(lines, row, c);
  if (!known) return strayAt(line);
  for (const m of line.matchAll(/[A-Za-z?@][-+\d,$]*|\S/g)) if (m.index < col && col <= m.index + m[0].length) return { a: m.index, b: m.index + m[0].length, t: null, part: 'unknown' };
  return null;
}

export function tipAt(lines, row, col, lang = 'en', timing = null) {
  const k = wordAt(lines, row, col) || unknownAt(lines, row, col);
  if (!k || k.a >= k.b) return null;
  const L = (o) => (o ? o[lang] ?? o.en : '');
  const line = lines[row - 1], word = line.slice(k.a, k.b), say = (key, o = {}) => fill(L(SAY[key]), o);
  const tip = (o) => ({ row, a: k.a, b: k.b, target: k.t, form: '', title: '', text: '', value: '', ...o });
  const guide = (t, o = {}) => {
    const e = t && findEntry(t);
    return e && tip({ form: (typeof e.s === 'string' ? e.s : L(e.s)).trim().replace(/\s*\n\s*/g, '  '), title: L(e.t), text: shorten(L(e.d)), ...o });
  };
  // The value the place is in, of values parted by commas from `from` on; -1: before them.
  const valueAt = (s, from, at) => { const p = at - k.a - 1; return p < from ? -1 : s.slice(from, p).split(',').length - 1; };
  if (word[0] === ';') return guide(k.t);
  if (k.part === 'stray') return tip({ title: say('stray'), text: say('strayText') });
  if (k.part === 'unknown') return tip({ form: word, title: say('unknown'), text: say('unknownText') });
  if (k.part === 'name') return part(k, word, col - k.a, L, say, tip);
  if (k.part === 'macroEnd') return tip({ form: '#*n{ … }', title: say('macroEnd'), text: say('macroEndText') });
  if (k.part === 'phraseEnd') return tip({ form: '?FDn={ … }  ?XDn={ … }', title: say('phraseEnd'), text: say('phraseEndText') });
  if (k.part === 'macro') return guide(k.t, { value: calls(lines, k.id, say) });
  if (k.part === 'tag') return tag(lines, row, col, k, L, say, tip, guide, lang);
  if (k.part === 'voice') return voice(lines, row, col, k, L, say, tip, guide, lang);
  if (k.part === 'wave' || k.part === 'table' || k.part === 'resource') return numbers(lines, row, col, k, L, say, tip, guide);

  // MML. An MSX row's command that is not one there: the guide's note on those.
  const kind = k.own || (k.chip === 'PSG' ? 'ssg' : k.chip === 'SCC' ? 'scc' : k.kind), fits = (on) => !on || on.split(' ').includes(kind);
  const none = k.t?.book === 'msx' && k.t.c === 'p K s y';
  // (the last of WORDS is for a ? command that is none, or not all there yet)
  const own = !none && WORDS.find(([re, on, form]) => re.test(word) && fits(on) && !(form === '?XX' && k.t));
  const out = own ? tip({ form: own[2], title: L(own[3]), text: L(own[4]) }) : guide(k.t);
  if (!out) return null;
  if (none) return { ...out, form: word };
  out.value = valueOf(lines, row, k, word, kind, L, say, timing);
  // Which of the values the place is at, with its name.
  const args = word.includes(',') && ARGS.find(([re, on]) => re.test(word) && fits(on));
  if (args) {
    const from = /^(?:[@\\]?[A-Za-z?]*=?)/.exec(word)[0].length + (args[0].source.startsWith('^@\\d+=') ? word.indexOf('=') + 1 - /^@/.exec(word)[0].length : 0);
    const i = valueAt(word, from + (/^y[A-Z]{2},/.test(word) ? 1 : 0), col);
    if (i >= 0 && args[2][i]) out.value = say('argOf', { i: i + 1, n: L(args[2][i]) });
  }
  return out;
}

// ---------- parts ----------
const ORDER = { fm: 'ABCHIJ', ssg: 'DEF', opll: 'ABCHIJ', psg: 'DEF' };
function part(k, word, at, L, say, tip) {
  const prefix = /^(?:WAV|OP3|RHTM|ADPB|MSX|SCC(?=[A-E]))/.exec(word)?.[0] || '';
  if (/^(PSGS|SCCS|OPLS)$/.test(word)) {
    return tip({ form: word, title: L(PARTS.shared[0]), text: fill(L(PARTS.shared[1]), { chip: { P: 'PSG', S: 'SCC', O: 'MSX-MUSIC' }[word[0]] }) });
  }
  // The letter the place is at, with its page digits.
  const list = prefix.length === 4 ? [{ 0: word, letter: '', digits: word.slice(4), index: 0 }]
    : [...word.slice(prefix.length).matchAll(/([A-Z])(\d*)/g)].map((m) => ({ 0: m[0], letter: m[1], digits: m[2], index: m.index + prefix.length }));
  const x = list.findLast((m) => m.index < Math.max(at, prefix.length + 1)) || list[0], c = x.letter;
  let key, n;
  if (prefix === 'RHTM') key = 'rhtm';
  else if (prefix === 'ADPB') key = 'adpb';
  else if (prefix === 'WAV') { key = 'wav'; n = c.charCodeAt(0) - 64; } else if (prefix === 'OP3') { key = c < 'G' ? 'op3a' : 'op3g'; n = c.charCodeAt(0) - 64; } else if (prefix === 'SCC') { key = 'scc'; n = c.charCodeAt(0) - 64; } else {
    const base = c > 'K' ? String.fromCharCode(c.charCodeAt(0) - 11) : c;
    key = prefix === 'MSX' ? (base === 'G' ? 'opllg' : ORDER.psg.includes(base) ? 'psg' : 'opll')
      : base === 'G' ? 'rhythm' : base === 'K' ? 'pcm' : base === 'C' && c === 'C' ? 'fm3' : ORDER.ssg.includes(base) ? 'ssg' : 'fm';
    n = key === 'fm3' ? 3 : ORDER[key] ? ORDER[key].indexOf(base) + 1 : undefined;
  }
  const name = prefix.length === 4 ? prefix : prefix + c, page = x.digits ? x.digits[Math.max(0, Math.min(x.digits.length - 1, at - x.index - (prefix.length === 4 ? 5 : 2)))] : '';
  let title = L(PARTS[key][0]) + (n ? ' ' + n : ''), text = fill(L(PARTS[key][1]), { n });
  if (!prefix && c > 'K') title += ` (${say('second')})`;
  const value = [page !== '' && say('page', { p: page }), list.length > 1 && say('several', { list: list.map((m) => prefix + m[0]).join(', ') })].filter(Boolean).join(' ');
  return tip({ form: name + page, title, text, value });
}

// ---------- tags ----------
function tag(lines, row, col, k, L, say, tip, guide, lang) {
  const own = TAGS[k.tag], line = TAG_LINES.find((x) => x.label.toLowerCase() === k.tag);
  const out = own ? tip({ form: own[0], title: L(own[1]), text: L(own[2]) }) : guide(k.t) || (line ? tip({ form: line.label, title: line.label, text: line[lang] ?? line.en }) : tip({ form: k.tag, title: L(UNKNOWN_TAG[1]), text: L(UNKNOWN_TAG[2]) }));
  // The values of a tag that has several.
  if (col > k.b) {
    const args = ARGS.find(([re, on]) => on === 'tag' && re.test(k.tag)), rest = lines[row - 1].slice(k.b, k.end), at = col - k.b;
    out.b = k.b + rest.trimEnd().length;
    if (args) {
      const brace = rest.indexOf('{'), i = rest.slice(0, Math.max(0, at - 1)).split(',').length - 1;
      if (args[2][i] && (brace < 0 || at <= brace)) out.value = say('argOf', { i: i + 1, n: L(args[2][i]) });
    }
  }
  return out;
}

// ---------- voices ----------
// The numbers of the braces the row is in: [{ row, at, end, text }] up to and past it, or null.
function braceNumbers(lines, row) {
  let r = row;
  for (; r >= 1 && r > row - 48; r--) if (/@%?\d+[ \t]*:[ \t]*\{/.test((lines[r - 1] || '').split(';')[0])) break;
  const m = /@(%?)(\d+)[ \t]*:[ \t]*\{/.exec(lines[r - 1] || '');
  if (!m) return null;
  const list = [];
  let i = m.index + m[0].length, end = false;
  for (let q = r; q <= lines.length && q < r + 48 && !end; q++, i = 0) {
    const l = lines[q - 1];
    for (; i < l.length; i++) {
      if (l[i] === ';') break;
      if (l[i] === '}') { end = true; break; }
      if (l[i] === '"') { const e = l.indexOf('"', i + 1), to = e < 0 ? l.length : e + 1; list.push({ row: q, at: i, end: to, name: true }); i = to - 1; continue; }
      const t = /^[^\s,;}"]+/.exec(l.slice(i))?.[0];
      if (t) { list.push({ row: q, at: i, end: i + t.length }); i += t.length - 1; }
    }
  }
  return { n: +m[2], raw: !!m[1], row: r, head: m.index + m[0].length, list };
}
// The number at the place; at a comma or a space, the one before it.
const under = (list, row, col) => list.find((x) => x.row === row && x.at < col && col <= x.end) || list.find((x) => x.row === row && x.at === col) || list.findLast((x) => x.row === row && x.end < col);
function voice(lines, row, col, k, L, say, tip, guide) {
  const line = lines[row - 1], semi = line.indexOf(';');
  const field = (at, end, form, title, text, value) => tip({ a: at, b: end, form, title, text, value });
  const fm = (j, k9, x, id) => field(x.at, x.end, FM_FIELDS[j], say('op', { k: k9 }), L(FM_TEXT[FM_FIELDS[j]]), say('head', { n: id }));
  const first = (j, x, id, alg) => field(x.at, x.end, j ? 'ALG' : 'FB', say('head', { n: id }), L(j ? alg : VOICE.FB), '');
  const code = semi >= 0 && col > semi ? null : braceNumbers(lines, row), v = code ? null : voiceAt(lines, row);
  if (code) {
    const x = line[col - 1] === '}' ? undefined : under(code.list, row, col), nums = code.list.filter((y) => !y.name), i = nums.indexOf(x), n = nums.length;
    if (x?.name) return field(x.at, x.end, '"…"', say('name'), say('nameText'), say('head', { n: code.n }));
    if (x && code.raw) return field(x.at, x.end, '@%n:{ … }', say('head', { n: code.n }), say('byte', { k: i + 1 }), '');
    if (x && i < 2) return first(i, x, code.n, n === 26 || n === 50 ? VOICE.ALG2 : VOICE.ALG);
    if (x && (n === 26 || n === 50)) { const f = OPL_FIELDS[(i - 2) % 12]; return field(x.at, x.end, f, say('op', { k: 1 + Math.floor((i - 2) / 12) }), L(OPL_TEXT[f]), say('head', { n: code.n })); }
    // (at the comma after a number: that number)
    if (x) return fm((i - 2) % 9, 1 + Math.floor((i - 2) / 9), x, code.n);
    return guide(k.t, { value: say('head', { n: code.n }), ...(row === code.row ? {} : { a: line.search(/\S/) }) });
  }
  if (v && !(semi >= 0 && col > semi)) {
    if (row === v.row) {
      const m = /@%?\d+/.exec(line);
      return guide(k.t, { a: m ? m.index : k.a, b: m ? m.index + m[0].length : k.b, value: say('head', { n: v.id }) });
    }
    const list = [...line.slice(0, semi < 0 ? undefined : semi).matchAll(/\$?[0-9A-Fa-f]+/g)].map((m) => ({ row, at: m.index, end: m.index + m[0].length })), x = under(list, row, col), i = list.indexOf(x);
    const raw = /@%\d/.test(lines[v.row - 1]);
    if (x && raw) return field(x.at, x.end, '@%n', say('head', { n: v.id }), say('byte', { k: [...lines.slice(v.row, row - 1).join('\n').matchAll(/\$?[0-9A-Fa-f]+/g)].length + i + 1 }), '');
    if (x && row === v.row + 1 && i < 2) return first(i, x, v.id, VOICE.ALG);
    if (x && row > v.row + 1 && i < 9) return fm(i, row - v.row - 1, x, v.id);
    return guide(k.t, { value: say('head', { n: v.id }) });
  }
  if (semi >= 0 && col > semi) return { ...guide({ book: 'mucom88', c: ';' }), a: semi };
  return guide(k.t);
}

// ---------- waves, tables, resources ----------
function numbers(lines, row, col, k, L, say, tip, guide) {
  const line = lines[row - 1], semi = line.indexOf(';');
  if (semi >= 0 && col > semi) return { ...guide({ book: 'mucom88', c: ';' }), a: semi };
  const out = guide(k.t) || tip({ form: line.slice(k.a, k.b) });
  if (k.list) {
    // ?VL ?PL: the item at the place, as the commands it stands for.
    const i = k.list.items.findIndex((x) => x.row === row && x.a < col && col <= x.b), x = k.list.items[i];
    return x ? { ...out, a: x.a, b: x.b, value: `${say('note', { k: i + 1, n: k.list.items.length })} · ${listItem(k.two, x.text)}` } : out;
  }
  const m = [...line.slice(0, semi < 0 ? undefined : semi).matchAll(/\$[0-9A-Fa-f]+|[+-]?\d+|[L/]/g)].filter((x) => x.index >= (k.head || 0)).find((x) => x.index < col && col <= x.index + x[0].length);
  if (!m) return out;
  const at = { a: m.index, b: m.index + m[0].length };
  if (k.part === 'table') {
    if (m[0] === 'L') return { ...out, ...at, value: say('loop') };
    if (m[0] === '/') return { ...out, ...at, value: say('release') };
    if (/%\s*$/.test(line.slice(0, m.index))) return { ...out, ...at, value: say('over', { n: m[0] }) };
    const t = tableAt(lines, row, m.index);
    return { ...out, ...at, value: t?.focus >= 0 ? say('point', { k: t.focus + 1 }) : '' };
  }
  const w = k.part === 'wave' || k.two === 'WD' ? waveAt(lines, row, lines.join('\n')) : null;
  if (w && !w.form && w.row <= row || w?.form === 'wd') {
    let n = 0;
    for (let r = w.row; r <= row; r++) {
      const l = lines[r - 1].split(';')[0], from = r === w.row ? /^.*?(?:@W\d+[ \t]*[:=]?|\?WD[ \t]*\d+[ \t]*=?)/.exec(l)?.[0].length ?? 0 : 0;
      for (const x of l.slice(from).matchAll(/\$[0-9A-Fa-f]+|[+-]?\d+/g)) { n++; if (r === row && x.index + from === m.index) return { ...out, ...at, value: say('wave', { k: n, n: w.expected || 32 }) }; }
    }
  }
  return out;
}

// An item of ?VL or ?PL as the commands it stands for: (13,1) is ?TL13 q1.
function listItem(kind, text) {
  const m = /^\(?([-+]?\d+)(?:,(\d+)\))?$/.exec(text);
  return !m ? text : kind === 'PL' ? '?PA' + +m[1] : `?TL${m[1]}${m[2] === undefined ? '' : ' q' + m[2]}`;
}

// ---------- what a word comes to ----------
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = { 1: 'D♭', 3: 'E♭', 6: 'G♭', 8: 'A♭', 10: 'B♭' };
function lengthSay(ticks, clock, say) {
  const s = lengthText(ticks, clock), m = /^(\d+)(\.*)$/.exec(s), clocks = say('clocks', { n: ticks });
  if (!m) return clocks;
  const name = m[1] === '1' ? say('whole') : m[1] === '2' ? say('half') : m[1] === '4' ? say('quarter') : say('nth', { n: m[1] });
  return `${m[2] ? say('dotted').repeat(m[2].length) : ''}${name} (${clocks})`;
}
function calls(lines, id, say) {
  const n = macros(lines).uses().get(id) || 0;
  return n ? say('calls', { n }) : macros(lines).places(id).length ? '' : say('noCalls');
}
function valueOf(lines, row, k, word, kind, L, say, timing) {
  const num = /^\D*?(-?\d+)/.exec(word), n = num ? +num[1] : null;
  const drums = kind === 'rhythm' || kind === 'RHTM';
  if (/^[a-grx]/.test(word)) {
    // The first time it is played, in the first part of the row.
    const ev = (timing?.() || []).flatMap((t) => t.events.filter((e) => e.src && !e.echo && e.src.row === row && e.src.col <= k.a && k.a < e.src.col + Math.max(1, e.src.len))).sort((a, b) => b.src.col - a.src.col)[0];
    if (!ev) return drums && word[0] !== 'r' ? say('strike') : '';
    const long = lengthSay(ev.len, ev.clock || 128, say);
    if (ev.kind === 'rest') return `${say('rest')}, ${long}`;
    if (drums) return `${say('strike')}, ${long}`;
    const semi = ((ev.midi % 12) + 12) % 12, flat = /^[a-g]-/.test(word) && FLATS[semi];
    return `${flat || NAMES[semi]}${Math.floor(ev.midi / 12) - 1} · ${long}`;
  }
  const clock = () => { const l = lines.slice(0, row).findLast((x) => /^[A-Z]+\d*[ \t][^;]*C\d/.test(x)); return l ? +/C(\d+)/.exec(l.replace(/^\S+/, ''))[1] || 128 : 128; };
  if (/^l%?\d/.test(word)) { const c = clock(), dots = (word.match(/\./g) || []).length; let t = word[1] === '%' ? n : c / n; for (let d = 0, a = t; d < dots; d++) t += a = Math.floor(a / 2); return n ? lengthSay(Math.floor(t), c, say) : ''; }
  if (/^%\d/.test(word)) return lengthSay(n, clock(), say);
  if (/^\]\d/.test(word)) return say('times', { n });
  if (/^T\d+$/.test(word)) return say('bpm', { n });
  if (/^p\d$/.test(word) && !drums) return L(SAY.pan[n]);
  if (/^P\d$/.test(word) && kind === 'ssg') return L(SAY.mix[n]);
  if (/^@\d+$/.test(word) && drums) return SAY.drums.filter((_, i) => n & (1 << i)).map(L).join(' + ');
  if (/^(MF|RF|POS|vm|MT|\?RV)[01]$/.test(word) && !(word.startsWith('vm') && !drums && !/^(pcm|ADPB)$/.test(kind))) return L(SAY.onOff[n]);
  if (/^\?[VP]L\d/.test(word) && kind === 'WAV') {
    const d = noteLists(lines).find((x) => x.kind === word.slice(1, 3) && x.n === n), all = d?.items.map((x) => x.text) || [];
    return d ? say('list', { n: all.length, x: all.slice(0, 12).join(' ') + (all.length > 12 ? ' …' : '') }) : say('undefinedMacro');
  }
  if (/^\*[ \t]*[\d$]/.test(word)) {
    const map = macros(lines), n = macroNumber(word, 1, true)?.n, at = map.calls.find((c) => c.row === row && c.at <= k.a && k.a < c.end), id = at?.id ?? n, d = map.def(id);
    const body = d && d.body.replace(/\s+/g, ' ').trim();
    return (id !== n ? `*${id}: ` : '') + (d ? say('body', { x: body.length > 60 ? body.slice(0, 60) + '…' : body }) : say('undefinedMacro'));
  }
  return '';
}
