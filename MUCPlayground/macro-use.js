// The macros of a song (#*n{ … }, called with *n): where each is defined and called, the one under
// the caret, and a song that plays a macro alone where it is called. For the macro editor
// (macro-editor.js) and the box at the caret.

import { macroHead, macroNumber, readMacro } from './mml-macro.js';
import { isOwnRow, lineSnippet, partLine } from './line-play.js';

// A song with rows of OPL4 MML: its compiler reads a macro to its closing brace, over several lines, and has 'memos'.
export const longMacros = (lines) => lines.some((l) => isOwnRow(l));

// What of a line is MML: the same line with names in quotes, memos and the comment blank. own false: read by the compiler
// of the A–K rows, which passes over what is behind a : (:n is a label of an extended MSX row).
function bare(line, own = true) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i], close = c === '"' || c === "'" ? line.indexOf(c, i + 1) : -1;
    if (c === ';' || (c === ':' && !own && !/\d/.test(line[i + 1] || ''))) break;
    if (close < 0) { out += c; continue; }
    out += ' '.repeat(close + 1 - i); i = close;
  }
  return out.padEnd(line.length);
}

// The definitions, in the text's order: { id, row, col (the body's first character), endRow, end (its
// closing brace), body (as written, its lines joined by \n), n (its number), hex (written #*$1F) }. id is the number,
// and the last of an id is the one in force. In a song with rows of OPL4 MML a hexadecimal one has the id '$1F': those
// rows do not have it, and the others may have it and a #*31, of which they play the later one (MacroMap.resolve).
export function macroDefs(lines, own = longMacros(lines)) {
  const out = [];
  for (let k = 0; k < lines.length; k++) {
    if (lines[k][0] !== '#') continue;
    const head = macroHead(lines[k]);
    if (!own || head?.hex) {
      const m = readMacro(lines[k]);
      if (m) out.push({ id: own ? `$${m.id.toString(16).toUpperCase()}` : m.id, n: m.id, hex: m.hex, row: k + 1, col: m.col, endRow: k + 1, end: m.col + m.text.length, body: m.text });
      continue;
    }
    if (!head) continue;
    let depth = 1;
    for (let r = k, at = head.col; r < lines.length && depth; r++, at = 0) {
      const l = bare(lines[r]);
      for (let i = at; i < l.length; i++) {
        if (l[i] === '{') depth++;
        if (l[i] !== '}' || --depth) continue;
        const body = r === k ? lines[r].slice(at, i) : [lines[k].slice(head.col), ...lines.slice(k + 1, r), lines[r].slice(0, i)].join('\n');
        out.push({ id: head.id, n: head.id, hex: false, row: k + 1, col: head.col, endRow: r + 1, end: i, body });
        k = r;
        break;
      }
    }
  }
  return out;
}
// The definitions that a later one of the same number replaces: { row, col, n (as written: 1, $1F), used (the row of the
// one in force) }. Those with the same text are left out: it makes no difference which is played.
export function replacedMacros(lines) {
  if (lines.filter((l) => l[0] === '#' && macroHead(l)).length < 2) return [];
  const last = new Map(), defs = macroDefs(lines);
  for (const d of defs) last.set(d.id, d);
  const text = (d) => d.body.split('\n').map((l) => bare(l).trim()).join(' ');
  return defs.filter((d) => last.get(d.id) !== d && text(last.get(d.id)) !== text(d))
    .map((d) => ({ row: d.row, col: 1, n: d.hex ? `$${d.n.toString(16).toUpperCase()}` : `${d.n}`, used: last.get(d.id).row }));
}
export const macroOf = (defs, id) => defs.findLast((d) => d.id === id) || null;

// The macro calls of a piece of text: { raw (the number written), set (the number of a **n: added to
// those after it), at, end }. own: read by the compiler of OPL4 MML, which takes no blanks and no $ there.
function callsIn(text, own) {
  const out = [], s = bare(text);
  for (let i = s.indexOf('*'); i >= 0; i = s.indexOf('*', i)) {
    const set = s[i + 1] === '*', m = macroNumber(s, i + (set ? 2 : 1), !own);
    if (!m) { i++; continue; }
    if (set) out.push({ set: m.n, at: i, end: m.end }); else if (m.n >= 0) out.push({ raw: m.n, at: i, end: m.end });
    i = m.end;
  }
  return out;
}

export class MacroMap {
  constructor(lines) {
    this.lines = lines;
    this.own = longMacros(lines);
    this.defs = macroDefs(lines, this.own);
    this.memo = new Map();
  }
  def(id) { return macroOf(this.defs, id); }
  // The id of the macro that number n calls on a row; own: the row is one of OPL4 MML.
  resolve(n, own) { return !own && this.own ? this.defs.findLast((d) => d.n === n)?.id ?? n : n; }
  // Whether some row can call this definition.
  inForce(d) { return this.def(d.id) === d && (!d.hex || this.resolve(d.n, false) === d.id); }
  // How a macro's text is read: as the first row that plays it is.
  readAs(id) { return this.ways(id)[0]?.[0] ?? (this.def(id)?.hex ? false : this.own); }
  // The calls in a macro's text, itself called with `shift` added to its calls: { line (of the text, from 0), at, end, shift, id }.
  within(body, own = this.own, shift = 0) {
    const out = [];
    let n = shift;
    body.split('\n').forEach((l, line) => {
      for (const c of callsIn(l, own)) {
        if (c.set !== undefined) { n = c.set; continue; }
        const id = this.resolve(c.raw + n, own);
        out.push({ line, at: c.at, end: c.end, shift: n, id });
        n = this.way(id, -1, n, own).after;
      }
    });
    return out;
  }
  // The macros it calls, each once.
  inside(body, own = this.own, shift = 0) { return [...new Set(this.within(body, own, shift).map((c) => c.id))]; }
  // How the rows come to macro id: [[own, shift]], each once, the first played first.
  ways(id) {
    if (!this.known) {
      this.known = new Map();
      const seen = new Set(), from = (i, shift, own) => {
        const key = `${i} ${shift} ${own}`;
        if (seen.has(key)) return;
        seen.add(key);
        if (!this.known.has(i)) this.known.set(i, []);
        this.known.get(i).push([own, shift]);
        for (const c of this.within(this.def(i)?.body || '', own, shift)) from(c.id, c.shift, own);
      };
      for (const c of this.calls) from(c.id, c.shift, c.own);
    }
    return this.known.get(id) || [];
  }
  // A macro the rows play that comes to itself: the ids from it to it ([1, 2, 1]), or null.
  circle() {
    const done = new Set(), open = [];
    const from = (id, shift, own) => {
      const key = `${id} ${shift} ${own}`, was = open.findIndex((x) => x.key === key);
      if (was >= 0) return [...open.slice(was).map((x) => x.id), id];
      if (done.has(key)) return null;
      done.add(key); open.push({ key, id });
      let found = null;
      for (const c of this.within(this.def(id)?.body || '', own, shift)) if ((found = from(c.id, c.shift, own))) break;
      open.pop();
      return found;
    };
    for (const c of this.calls) { const found = from(c.id, c.shift, c.own); if (found) return found; }
    return null;
  }
  // How macro `from`, called with `shift` added to its calls, comes to macro `to`: { pre, raw, post, shift } (the texts
  // before and after the call, that call's number, what is added to it), or null. after: what is added when it ends. own: on a row of OPL4 MML.
  way(from, to, shift, own, depth = 0) {
    const key = `${from} ${to} ${shift} ${own}`;
    if (this.memo.has(key)) return this.memo.get(key);
    const d = this.def(from), found = { way: null, after: shift };
    this.memo.set(key, found);
    if (!d || depth > 8) return found;
    const body = d.body.split('\n').map((l) => bare(l, own).trimEnd()).join(' '), raw = d.body.split('\n').map((l) => l.slice(0, bare(l, own).trimEnd().length || 0)).join(' ');
    let n = shift;
    for (const c of callsIn(body, own)) {
      if (c.set !== undefined) { n = c.set; continue; }
      const id = this.resolve(c.raw + n, own);
      if (id === to) found.way ||= { pre: [raw.slice(0, c.at)], raw: c.raw, post: [raw.slice(c.end)], shift: n };
      const deeper = this.way(id, to, n, own, depth + 1);
      if (deeper.way) found.way ||= { ...deeper.way, pre: [raw.slice(0, c.at), ...deeper.way.pre], post: [...deeper.way.post, raw.slice(c.end)] };
      n = deeper.after;
    }
    found.after = n;
    return found;
  }
  // Every call on the part rows: { row, at, end, raw, id, part, own, shift (what a **n before it adds to it) }.
  get calls() {
    if (this.list) return this.list;
    const shifts = new Map();
    this.list = [];
    this.begins = new Map();   // what is added to the calls where a row begins
    this.lines.forEach((line, k) => {
      const p = partLine(line);
      if (!p || !line.includes('*')) return;
      const own = isOwnRow(line);
      let n = shifts.get(p.name) || 0;
      this.begins.set(k + 1, n);
      for (const c of callsIn(line.slice(p.head.length), own)) {
        if (c.set !== undefined) { n = c.set; continue; }
        const id = this.resolve(c.raw + n, own);
        this.list.push({ row: k + 1, at: p.head.length + c.at, end: p.head.length + c.end, raw: c.raw, id, part: p.name, own, shift: n });
        if (this.lines.some((l) => l.includes('**'))) n = this.way(id, -1, n, own).after;
      }
      shifts.set(p.name, n);
    });
    return this.list;
  }
  // Where macro id is heard: each call on a part row that is of it, or that comes to it through others (raw and shift are
  // then those of the call of it).
  places(id) {
    return this.calls.flatMap((c) => {
      if (c.id === id) return [{ ...c, pre: [], post: [] }];
      const { way } = this.way(c.id, id, c.shift, c.own);
      return way ? [{ ...c, ...way, via: c.id }] : [];
    });
  }
  // How many calls on the part rows come to each macro, those through other macros too: the lengths of places().
  uses() {
    if (this.used) return this.used;
    const memo = new Map(), reach = (id, shift, own, depth) => {
      const key = `${id} ${shift} ${own}`;
      if (memo.has(key)) return memo.get(key);
      const found = { ids: new Set([id]), after: shift }, d = this.def(id);
      memo.set(key, found);
      if (!d || depth > 8) return found;
      let n = shift;
      for (const c of callsIn(d.body.split('\n').map((l) => bare(l, own).trimEnd()).join(' '), own)) {
        if (c.set !== undefined) { n = c.set; continue; }
        const x = reach(this.resolve(c.raw + n, own), n, own, depth + 1);
        for (const i of x.ids) found.ids.add(i);
        n = x.after;
      }
      found.after = n;
      return found;
    };
    this.used = new Map();
    for (const c of this.calls) for (const id of reach(c.id, c.shift, c.own, 0).ids) this.used.set(id, (this.used.get(id) || 0) + 1);
    return this.used;
  }
  // For a macro nothing calls: the places it can be tried at, the first note of each part.
  trials(id) {
    const out = [], seen = new Set(), n = this.def(id)?.n ?? id;
    this.lines.forEach((line, k) => {
      const p = partLine(line);
      if (!p || seen.has(p.name)) return;
      const own = isOwnRow(line);
      if (this.resolve(n, own) !== id) return;     // (such a row does not have it)
      const body = line.slice(p.head.length), first = Math.min(notesIn(body, own)[0] ?? Infinity, callsIn(body, own).find((c) => c.raw !== undefined)?.at ?? Infinity);
      if (first === Infinity) return;
      seen.add(p.name);
      const at = p.head.length + first;
      out.push({ row: k + 1, at, end: at, raw: n, id, part: p.name, own, shift: 0, pre: [], post: [], trial: true });
    });
    return out;
  }
  // The macro at a place of the text: its call there, or the definition the caret is in.
  // -> { id, def (null: not defined), call: { row, at, end } | null, also: a call in a macro played with several **n: what
  // it calls the other times }
  at(row, col) {
    const line = this.lines[row - 1] || '', p = partLine(line);
    if (p) {
      const c = line.includes('*') && this.calls.find((x) => x.row === row && x.at <= col && col <= x.end);
      return c ? { id: c.id, def: this.def(c.id), call: c } : null;
    }
    const d = this.defs.find((x) => x.row <= row && row <= x.endRow);
    if (!d) return null;
    const from = row === d.row ? d.col : 0, to = row === d.endRow ? d.end : line.length;
    if (from <= col && col <= to && line.slice(from, to).includes('*')) {
      const ways = this.ways(d.id), found = [];
      for (const [own, shift] of ways.length ? ways : [[this.readAs(d.id), 0], [false, 0]]) {
        const c = this.within(d.body, own, shift).find((x) => x.line === row - d.row && x.at + from <= col && col <= x.end + from);
        if (c && !found.some((x) => x.id === c.id)) found.push(c);
      }
      const [c, ...also] = found;
      if (c) return { id: c.id, def: this.def(c.id), call: { row, at: c.at + from, end: c.end + from }, also: ways.length ? also.map((x) => x.id) : [] };
    }
    return { id: d.id, def: d, call: null };
  }
}

// The places of a row's own notes and rests, those of the macros it calls apart.
function notesIn(text, own) {
  let s = bare(text);
  for (const c of callsIn(s, own)) s = s.slice(0, c.at) + ' '.repeat(c.end - c.at) + s.slice(c.end);
  return [...s.matchAll(/\?[A-Z]{2}|\$[0-9a-fA-F]+|(?<![A-Z?])[a-gr]/g)].filter((m) => /[a-gr]/.test(m[0][0])).map((m) => m.index);
}

// A macro's text with the macros it calls in place of their calls, as a row of OPL4 MML (own) or another reads it.
// add: { n }, what the **n so far add to its calls.
function whole(map, body, own, add = { n: 0 }, depth = 0) {
  const text = body.split('\n').map((l) => bare(l, own).trimEnd()).join(' ');
  let out = '', from = 0;
  for (const c of callsIn(text, own)) {
    out += text.slice(from, c.at); from = c.end;
    if (c.set !== undefined) { add.n = c.set; continue; }
    const d = depth < 8 && map.def(map.resolve(c.raw + add.n, own));
    out += d ? whole(map, d.body, own, add, depth + 1) : ' ';
  }
  return out + text.slice(from);
}
// What a macro's text is by itself: sounds (it has a note), part (of a command or a repeat, and only
// means something in its row: "@*1", a [ without its ]).
export function macroKind(map, body, place = null) {
  const s = whole(map, body, place?.own ?? map.own, { n: place?.shift ?? 0 }).replace(/\$[0-9a-fA-F]+/g, ' ').replace(/\[\|.*?\|\]/g, ' ');
  let depth = 0, open = false;
  for (const c of s.replace(/\?[A-Z]{2}/g, ' ')) { if (c === '[') depth++; if (c === ']' && --depth < 0) open = true; if (c === '/' && !depth) open = true; }
  const before = place && !place.trial ? place.pre.length ? place.pre.at(-1).trimEnd().slice(-1) : (map.lines[place.row - 1] || '').slice(0, place.at).trimEnd().slice(-1) : '';
  return { sounds: /[a-g]|\\(?!=)/.test(s), part: open || depth > 0 || (/^[ \t]*[-+%$]?\d/.test(s) && /[A-Za-z@,?%$]/.test(before)) || !!(place && /\[\|/.test(map.lines[place.row - 1] || '')) };
}

// The last note of a piece of MML (rests: or rest), in the macros it calls too: { pre: the texts before it, tail: it and
// what follows }, or null. shift: what is added to the calls where the text begins.
function lastNote(map, text, own, shift, rests, depth = 0) {
  const s = bare(text, own).trimEnd(), notes = notesIn(s, own).filter((k) => rests || s[k] !== 'r'), calls = map.within(s, own, shift);
  const body = (c) => (map.def(c.id)?.body || '').split('\n').map((l) => l.slice(0, bare(l, own).trimEnd().length)).join(' ');
  const sounds = (c) => { const x = whole(map, body(c), own, { n: c.shift }); return notesIn(x, own).some((k) => rests || x[k] !== 'r'); };
  const note = notes.at(-1) ?? -1, call = calls.findLast((c) => c.at > note && sounds(c)), at = (k) => ({ pre: [text.slice(0, k)], tail: text.slice(k, s.length) });
  if (!call) {
    if (note < 0) return null;
    const open = s.lastIndexOf('{', note);          // (a note of a slide: the slide)
    return at(open >= 0 && !s.slice(open, note).includes('}') ? open : note);
  }
  const last = depth < 8 && lastNote(map, body(call), own, call.shift, rests, depth + 1), after = text.slice(call.end, s.length);
  // (whole where what follows the call would be read as the note's, or a tie ends with the macro)
  if (!last || /^[ \t]*[\d.,%$]/.test(after) || /&[ \t]*$/.test(last.tail)) return at(call.at);
  return { pre: [text.slice(0, call.at), ...last.pre], tail: `${last.tail} ${after}` };
}

// A macro that goes on from the note before it (its first is x, & or ^): where that note is, or null. It may be on the
// row, in the macros the call comes through, or on a row of the part above.
// -> { row, pre (the texts of the part's row before the note), tail (from the note to the macro's call) }
function leadIn(map, body, place) {
  if (place.trial || place.alone) return null;
  const own = place.own, s = whole(map, body, own, { n: place.shift }).replace(/\?[A-Z]{2}[-+\d$A-F, ]*/g, (x) => ' '.repeat(x.length)), first = /[a-grx&^{]/.exec(s.replace(/yTL|y[A-Z]{2,3}/g, ' '))?.[0];
  if (!first || !'x&^'.includes(first)) return null;
  const rests = first === '^', call = map.calls.find((c) => c.row === place.row && c.at === place.at);
  // The texts the part plays before it on this row, with what is added to the calls where each begins.
  const add = { n: map.begins.get(place.row) ?? 0 }, texts = [map.lines[place.row - 1].slice(partLine(map.lines[place.row - 1]).head.length, place.at), ...place.pre];
  const at = texts.map((text, k) => { if (k === 1) add.n = call.shift; const n = add.n; whole(map, text, own, add); return n; });
  for (let k = texts.length - 1; k >= 0; k--) {
    const x = lastNote(map, texts[k], own, at[k], rests);
    if (x) return { row: place.row, pre: [...texts.slice(0, k), ...x.pre], tail: [x.tail, ...texts.slice(k + 1)].join(' ') };
  }
  const later = [texts.join(' ')];
  for (let r = place.row - 1; r > 0; r--) {
    const p = partLine(map.lines[r - 1]);
    if (p?.name !== place.part) continue;
    if (/\?[A-Z]{2}[^{;]*=[ \t]*\{/.test(p.body)) return null;         // (a definition on the part's row stays where it is)
    const text = p.body.slice(0, bare(p.body, own).trimEnd().length), x = lastNote(map, text, own, map.begins.get(r) ?? 0, rests);
    if (x) return { row: r, pre: x.pre, tail: [x.tail, ...later].join(' ') };
    later.unshift(text);
  }
  return null;
}

// The song that plays macro id at one of its places. mode: 'macro' (it alone; one without a note
// sets a c; a rest after it lets the last note ring out), 'rest' (from it to its row's end), 'row' (the row). body: its text, when it is not the one in the
// song (null: as it is). -> { text, at: the row the new text begins on, 0: none }
export function macroSong(map, id, place, mode, body = null) {
  const lines = map.lines.slice();
  let at = 0;
  if (body !== null) {
    // The new text at the song's end, the old one's rows blank: every other row keeps its number.
    for (const d of map.defs) if (d.id === id) for (let r = d.row; r <= d.endRow; r++) lines[r - 1] = '';
    at = lines.length + 1;
    lines.push(...`#*${id}{${body}}`.split('\n'));
  }
  const text = lines.join('\n'), now = body === null ? map : new MacroMap(lines);
  if (!place) return { text, at };
  const kind = macroKind(now, body ?? map.def(id)?.body ?? '', place);
  if (mode === 'row' || (kind.part && !place.trial)) return { text: lineSnippet(text, place.row, place.row), at };
  const rest = mode === 'rest' && !place.trial;
  const lead = leadIn(now, body ?? map.def(id)?.body ?? '', place), head = partLine(lines[place.row - 1]).head.length;
  // (a note on a row above: that row ends before it, and the rest of it plays on this one)
  if (lead && lead.row < place.row) for (let r = lead.row; r < place.row; r++) {
    const p = partLine(lines[r - 1]);
    if (p?.name === place.part) lines[r - 1] = `${p.head}${r === lead.row ? lead.pre.join(' ') : ' '}`;
  }
  const here = lead?.row === place.row, col = !lead ? place.at : here ? head + lead.pre[0].length : head, pre = !lead ? place.pre : here ? lead.pre.slice(1) : [];
  const put = `${lead?.tail ?? ''}${place.trial && text.includes('**') ? '**0' : ''}*${place.raw}${rest ? place.post.map((x) => ` ${x}`).join('') : ''}${!rest && !kind.sounds ? ' c2' : ''}${rest || place.alone ? '' : ' r4'}`;
  return { text: lineSnippet(lead ? lines.join('\n') : text, place.row, place.row, { col, end: rest ? place.end : null, pre, put }), at };
}

// The song that says most of a macro at one of its places: it alone, with what follows it on the row where it
// has no note, or its whole row where it is a piece of a command. body as in macroSong. -> { text, at }
export function macroTrial(map, id, place, body = null) {
  const kind = macroKind(map, body ?? map.def(id)?.body ?? '', place), rest = !place.trial && /[a-gx]/.test(map.lines[place.row - 1].slice(place.end).split(';')[0]);
  return macroSong(map, id, place, kind.sounds || !rest ? 'macro' : 'rest', body);
}
