// The macros of a song (#*n{ … }, called with *n): where each is defined and called, the one under
// the caret, and a song that plays a macro alone where it is called. For the macro editor
// (macro-editor.js) and the box at the caret.

import { macroHead, macroNumber, readMacro } from './mml-macro.js';
import { isOwnRow, lineSnippet, partLine } from './line-play.js';

// A song with rows of OPL4 MML: its compiler reads a macro to its closing brace, over several lines, and has 'memos'.
export const longMacros = (lines) => lines.some((l) => isOwnRow(l));

// What of a line is MML: the same line with names in quotes, memos and the comment blank.
function bare(line) {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i], close = c === '"' || c === "'" ? line.indexOf(c, i + 1) : -1;
    if (c === ';') break;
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
  readAs(id) { return this.places(id)[0]?.own ?? (this.def(id)?.hex ? false : this.own); }
  // The macros a macro's text calls, each once.
  inside(body, own = this.own) {
    const out = new Set(), shift = { n: 0 };
    for (const c of body.split('\n').flatMap((l) => callsIn(l, own))) if (c.set !== undefined) shift.n = c.set; else out.add(this.resolve(c.raw + shift.n, own));
    return [...out];
  }
  // How macro `from`, called with `shift` added to its calls, comes to macro `to`: { pre, raw, post } (the texts
  // before and after the call, that call's number), or null. after: what is added when it ends. own: on a row of OPL4 MML.
  way(from, to, shift, own, depth = 0) {
    const key = `${from} ${to} ${shift} ${own}`;
    if (this.memo.has(key)) return this.memo.get(key);
    const d = this.def(from), found = { way: null, after: shift };
    this.memo.set(key, found);
    if (!d || depth > 8) return found;
    const body = d.body.split('\n').map((l) => bare(l).trimEnd()).join(' '), raw = d.body.split('\n').map((l) => l.slice(0, bare(l).trimEnd().length || 0)).join(' ');
    let n = shift;
    for (const c of callsIn(body, own)) {
      if (c.set !== undefined) { n = c.set; continue; }
      const id = this.resolve(c.raw + n, own);
      if (id === to) found.way ||= { pre: [raw.slice(0, c.at)], raw: c.raw, post: [raw.slice(c.end)] };
      const deeper = this.way(id, to, n, own, depth + 1);
      if (deeper.way) found.way ||= { pre: [raw.slice(0, c.at), ...deeper.way.pre], raw: deeper.way.raw, post: [...deeper.way.post, raw.slice(c.end)] };
      n = deeper.after;
    }
    found.after = n;
    return found;
  }
  // Every call on the part rows: { row, at, end, raw, id, part, own }.
  get calls() {
    if (this.list) return this.list;
    const shifts = new Map();
    this.list = [];
    this.lines.forEach((line, k) => {
      const p = partLine(line);
      if (!p || !line.includes('*')) return;
      const own = isOwnRow(line);
      let n = shifts.get(p.name) || 0;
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
  // Where macro id is heard: each call on a part row that is of it, or that comes to it through others.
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
      for (const c of callsIn(d.body.split('\n').map((l) => bare(l).trimEnd()).join(' '), own)) {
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
      const note = /(?<![A-Z?])[a-gr]|\*\d/.exec(bare(line).slice(p.head.length));
      if (!note) return;
      seen.add(p.name);
      const at = p.head.length + note.index;
      out.push({ row: k + 1, at, end: at, raw: n, id, part: p.name, own, pre: [], post: [], trial: true });
    });
    return out;
  }
  // The macro at a place of the text: its call there, or the definition the caret is in.
  // -> { id, def (null: not defined), call: { row, at, end } | null }
  at(row, col) {
    const line = this.lines[row - 1] || '', p = partLine(line);
    if (p) {
      const c = line.includes('*') && this.calls.find((x) => x.row === row && x.at <= col && col <= x.end);
      return c ? { id: c.id, def: this.def(c.id), call: c } : null;
    }
    const d = this.defs.find((x) => x.row <= row && row <= x.endRow);
    if (!d) return null;
    const from = row === d.row ? d.col : 0, to = row === d.endRow ? d.end : line.length;
    const here = (own) => { const c = callsIn(line.slice(0, to), own).find((x) => x.raw !== undefined && x.at >= from && x.at <= col && col <= x.end); return c && { ...c, id: this.resolve(c.raw, own) }; };
    const c = here(this.readAs(d.id)) || here(false);
    if (c) return { id: c.id, def: this.def(c.id), call: { row, at: c.at, end: c.end } };
    return { id: d.id, def: d, call: null };
  }
}

// A macro's text with the macros it calls in place of their calls, as a row of OPL4 MML (own) or another reads it.
function whole(map, body, own, depth = 0) {
  return body.split('\n').map((l) => bare(l).trimEnd()).join(' ')
    .replace(own ? /(?<!\*)\*(\d+)/g : /(?<!\*)\*[ \t]*(\d+|\$[0-9a-f]+)/gi, (x, n) => { const d = depth < 8 && map.def(map.resolve(n[0] === '$' ? parseInt(n.slice(1), 16) : +n, own)); return d ? whole(map, d.body, own, depth + 1) : ' '; });
}
// What a macro's text is by itself: sounds (it has a note), part (of a command or a repeat, and only
// means something in its row: "@*1", a [ without its ]).
export function macroKind(map, body, place = null) {
  const s = whole(map, body, place?.own ?? map.own).replace(/\$[0-9a-fA-F]+/g, ' ').replace(/\[\|.*?\|\]/g, ' ');
  let depth = 0, open = false;
  for (const c of s.replace(/\?[A-Z]{2}/g, ' ')) { if (c === '[') depth++; if (c === ']' && --depth < 0) open = true; if (c === '/' && !depth) open = true; }
  const before = place && !place.trial ? place.pre.length ? place.pre.at(-1).trimEnd().slice(-1) : (map.lines[place.row - 1] || '').slice(0, place.at).trimEnd().slice(-1) : '';
  return { sounds: /[a-g]|\\(?!=)/.test(s), part: open || depth > 0 || (/^[ \t]*[-+%$]?\d/.test(s) && /[A-Za-z@,?%$]/.test(before)) || !!(place && /\[\|/.test(map.lines[place.row - 1] || '')) };
}

// A macro that goes on from the note before it (its first is x, & or ^): where on the row that note is, or null.
function leadIn(map, body, place) {
  if (place.trial || place.alone || place.pre.length) return null;
  const s = whole(map, body, place.own).replace(/\?[A-Z]{2}[-+\d$A-F, ]*/g, (x) => ' '.repeat(x.length)), first = /[a-gx&^{]/.exec(s.replace(/yTL|y[A-Z]{2,3}/g, ' '))?.[0];
  if (!first || !'x&^'.includes(first)) return null;
  let at = null;
  const head = partLine(map.lines[place.row - 1]).head.length;
  for (const m of bare(map.lines[place.row - 1]).slice(head, place.at).matchAll(/\?[A-Z]{2}|\$[0-9a-fA-F]+|\*(\d+)|[a-g]/g)) {
    if (m[1] !== undefined ? /[a-g]/.test(whole(map, map.def(map.resolve(+m[1] + place.shift, place.own))?.body || '', place.own).replace(/\$[0-9a-fA-F]+/g, '')) : /^[a-g]/.test(m[0])) at = head + m.index;
  }
  return at;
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
  const lead = leadIn(now, body ?? map.def(id)?.body ?? '', place), col = lead ?? place.at;
  const put = `${lines[place.row - 1].slice(col, place.at)}*${place.raw}${rest ? place.post.map((x) => ` ${x}`).join('') : ''}${!rest && !kind.sounds ? ' c2' : ''}${rest || place.alone ? '' : ' r4'}`;
  return { text: lineSnippet(text, place.row, place.row, { col, end: rest ? place.end : null, pre: place.pre, put }), at };
}

// The song that says most of a macro at one of its places: it alone, with what follows it on the row where it
// has no note, or its whole row where it is a piece of a command. body as in macroSong. -> { text, at }
export function macroTrial(map, id, place, body = null) {
  const kind = macroKind(map, body ?? map.def(id)?.body ?? '', place), rest = !place.trial && /[a-gx]/.test(map.lines[place.row - 1].slice(place.end).split(';')[0]);
  return macroSong(map, id, place, kind.sounds || !rest ? 'macro' : 'rest', body);
}
