// The envelope tables of OPL4 MML (docs/OPL4_MML.TXT 6.9): ?KEn[,speed,depth]={…} pitch in
// cents, ?VEn={…} volume 0-255, ?PEn={…} pan -7 to 7, and ?KTn={…}, the tuning table: cents a
// note. Reads the one the caret is in, runs it clock by clock as the compiler does (Opl4Mml.cs,
// class Env), writes it back keeping the layout and comments of what did not change, and draws
// it. The editors are opl4-table-editor.js and, for ?KT, opl4-steps-editor.js.
//
// A table: { kind, n, speed, depth, main: [{ v, n }], loop: index in main | -1, rel: [{ v, n }] }
// (v the value gone to, n the clocks it takes; 0, ?KE only: the value is the next part's start).
// A ?KT table is the same with every n 1, no L and no /: a value a semitone.

export const RANGE = { KE: [-4800, 4800], VE: [0, 255], PE: [-7, 7], KT: [-1200, 1200] };
export const MAX_CLOCKS = 65535;
const HEAD = /^(\?(VE|KE|PE|KT)[ \t]*(\d+)[ \t]*)(,[^={};]*)?(=[ \t]*\{)/;
const BODY = /^[\s\d,%L/$+\-A-Fa-f]*$/;      // a line with nothing but a table's body on it
const bare = (line) => { const at = line.indexOf(';'); return at < 0 ? line : line.slice(0, at) + ' '.repeat(line.length - at); };

// ?KTn is a name of the MSX rows too, where it holds periods or F-numbers: whether this song's
// ?KTn is one of cents (KtUse in Opl4Mml.cs: a WAV row or an #opl4wav line takes it; taken
// nowhere, it is the WAV rows' in a song that has rows of OPL4 MML).
const WAV_ROW = /^[ \t]*WAV(?:[A-X][0-9]*)+(?=[ \t;]|$)/, WAV_TAG = /^#opl4wav(?![A-Za-z0-9_])/i;
const OPL4_ROW = /^[ \t]*(?:WAV(?:[A-X][0-9]*)+|OP3(?:[A-L][0-9]*)+|(?:RHTM|ADPB)[0-9]*)(?=[ \t;]|$)/;
const ktTaken = (line) => [...bare(line).matchAll(/\?KT[ \t]*(\d+)(?:[ \t]*,[ \t]*(\d+))?/g)].map((m) => ({ n: +m[1], start: +(m[2] || 0) }));
export function centsTable(lines, n) {
  let msx = false, own = false;
  for (const l of lines) {
    if (WAV_ROW.test(l) || WAV_TAG.test(l)) { own = true; if (ktTaken(l).some((x) => x.n === n)) return true; continue; }
    if (OPL4_ROW.test(l)) { own = true; continue; }
    if (!l || /^[?#; \t]/.test(l)) continue;
    if (ktTaken(l).some((x) => x.n === n)) msx = true;
  }
  return own && !msx;
}
// The starts the song takes ?KTn with (?KTn,start), the first use first.
export function ktStarts(lines, n) {
  const out = [];
  for (const l of lines) if (!HEAD.test(l)) for (const x of ktTaken(l)) if (x.n === n && x.start <= 103 && !out.includes(x.start)) out.push(x.start);
  return out;
}
// The note of the entry i, as MML: a table of 12 is c to b of every octave, a longer one starts
// at o1c + start.
export const NOTES = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];
export const isBlack = (k) => [1, 3, 6, 8, 10].includes(k % 12);
export const entryNote = (count, i, start) => (count === 12 ? i : i + start);
export const noteName = (count, i, start) => {
  const k = entryNote(count, i, start);
  return (count === 12 ? '' : `o${Math.floor(k / 12) + 1}`) + NOTES[k % 12];
};

// The lists of ?VLn={…} (levels, or (level,q) pairs) and ?PLn={…} (pans), an item a note, which only
// a song holds: [{ kind, n, row, endRow, head, items: [{ row, a, b, text }] }] (columns 0-based).
const LIST = /^\?(VL|PL)[ \t]*(\d+)[ \t]*=[ \t]*\{/;
export function noteLists(lines, from = 1, one = false) {
  const out = [];
  for (let r = from; r <= lines.length; r++) {
    const m = LIST.exec(lines[r - 1]);
    if (!m) { if (one) break; continue; }
    const d = { kind: m[1], n: +m[2], row: r, endRow: r, head: m[0].length, items: [] };
    for (let at = d.head, k = r; k <= lines.length && k < r + 400; k++, at = 0) {
      const l = bare(lines[k - 1]), close = l.indexOf('}', at), body = close < 0 ? l : l.slice(0, close);
      if (k > r && /^[#?A-Z]/.test(l)) break;
      const item = /\([^()]*\)?|[^\s,()]+/g;
      item.lastIndex = at;
      for (let x; (x = item.exec(body));) d.items.push({ row: k, a: x.index, b: x.index + x[0].length, text: x[0].replace(/\s+/g, '') });
      d.endRow = k;
      if (close >= 0) break;
    }
    out.push(d); r = d.endRow;
    if (one) break;
  }
  return out;
}
// The one the row is in, or null.
export function noteListAt(lines, row) {
  for (let r = row; r >= 1 && r > row - 400; r--) {
    const l = lines[r - 1] ?? '';
    if (LIST.test(l)) { const d = noteLists(lines, r, true)[0]; return d.endRow >= row ? d : null; }
    if (/[^\s\d,()+\-};]/.test(bare(l)) || (r < row && l.includes('}'))) return null;
  }
  return null;
}

// A song with a package (#opl4wavs) numbers its tables and OPL voices 0 to 1023.
export const PACK_ROW = /^#opl4wavs(?![A-Za-z0-9_])/i;
export const hasPack = (lines) => lines.some((l) => PACK_ROW.test(l));

// The table the caret (row 1-based, col 0-based or undefined) is in, or null:
// { kind, n, table, row, endRow, col, focus, problems: [{ key, … }], fixed, … }.
// focus: the value the caret is at (index over main then rel; -1: on the head).
// fixed: false when something in it cannot be read, so the editor must not write it.
export function tableAt(lines, row, col) {
  let r = row;
  for (; r >= 1 && r > row - 400; r--) {
    const l = bare(lines[r - 1] ?? '');
    if (HEAD.test(l)) break;
    const body = r === row ? l.replace(/\}.*$/, '') : l;
    if (!BODY.test(body)) return null;
  }
  const m = HEAD.exec(bare(lines[r - 1] ?? ''));
  if (!m || (m[2] === 'KT' && !centsTable(lines, +m[3]))) return null;
  let end = r, close = -1;
  for (; end <= lines.length; end++) {
    const l = bare(lines[end - 1]), from = end === r ? m[0].length : 0;
    close = l.indexOf('}', from);
    if (close >= 0) break;
    if (end > r && (HEAD.test(l) || !BODY.test(l))) break;
  }
  const open = close < 0;
  if (open) { end = Math.max(r, end - 1); while (end > r && !bare(lines[end - 1]).trim()) end--; }
  if (row > end) return null;
  const src = lines.slice(r - 1, end), starts = [0];
  for (const l of src) starts.push(starts[starts.length - 1] + l.length + 1);
  const text = src.map(bare).join('\n');
  const stop = open ? text.length : starts[end - r] + close;
  const kind = m[2], n = +m[3], problems = [];
  const table = { kind, n, speed: 100, depth: 100, main: [], loop: -1, rel: [] };
  let top = kind === 'KT' ? 15 : 255;
  if (n > top && hasPack(lines)) top = 1023;
  if (n > top) problems.push({ key: 'number', high: top });
  if (m[4] !== undefined) {
    const given = m[4].split(',').slice(1).map((x) => x.trim());
    const good = kind === 'KE' && given.length <= 2
      && given.every((x, i) => (x === '' && i + 1 < given.length) || (/^\d{1,4}$/.test(x) && +x >= 1));
    if (good) { if (given[0]) table.speed = +given[0]; if (given[1]) table.depth = +given[1]; }
    else problems.push({ key: 'bases', fatal: true });
  }
  // The tokens: values, L and /, with their places in the source.
  const tokens = [], [low, high] = RANGE[kind];
  const at = col === undefined ? -1 : starts[row - r] + col;
  let i = m[0].length, slash = false, focus = -1, last = -1;
  const num = /[+-]?(?:\$[0-9A-Fa-f]+|\d+)/y;
  while (i < stop) {
    if (/[\s,]/.test(text[i])) { i++; continue; }
    const from = i, c = kind === 'KT' ? '' : text[i];
    if (c === 'L') {
      i++;
      if (slash) problems.push({ key: 'loopAfter', fatal: true });
      else if (table.loop >= 0) problems.push({ key: 'twoLoops', fatal: true });
      else table.loop = table.main.length;
      tokens.push({ key: 'L', from, to: i });
      continue;
    }
    if (c === '/') {
      i++;
      if (slash) problems.push({ key: 'twoSlashes', fatal: true });
      if (!table.main.length) problems.push({ key: 'slashFirst', fatal: true });
      slash = true;
      tokens.push({ key: '/', from, to: i });
      continue;
    }
    const read = () => {
      num.lastIndex = i;
      const x = num.exec(text);
      if (!x) return null;
      i = num.lastIndex;
      const s = x[0].replace(/^[+-]/, '');
      return (x[0][0] === '-' ? -1 : 1) * (s[0] === '$' ? parseInt(s.slice(1), 16) : +s);
    };
    const v = read();
    if (v === null) {
      while (i < stop && !/[\s,]/.test(text[i])) i++;
      problems.push({ key: 'bad', text: text.slice(from, i), fatal: true });
      continue;
    }
    let k = 1;
    if (text[i] === '%' && kind !== 'KT') {
      i++;
      const given = /[+-]/.test(text[i] ?? '') ? null : read();
      if (given === null) { problems.push({ key: 'bad', text: text.slice(from, i), fatal: true }); continue; }
      k = given;
      if (k < (kind === 'KE' ? 0 : 1) || k > MAX_CLOCKS) problems.push({ key: 'clocks', value: k, low: kind === 'KE' ? 0 : 1 });
    }
    if (kind === 'KT' && i < stop && !/[\s,+-]/.test(text[i])) {
      while (i < stop && !/[\s,]/.test(text[i])) i++;
      problems.push({ key: 'bad', text: text.slice(from, i), fatal: true });
      continue;
    }
    if (v < low || v > high) problems.push({ key: 'range', value: v, low, high });
    last++;
    if (at >= from) focus = last;
    (slash ? table.rel : table.main).push({ v, n: k });
    tokens.push({ key: `${v}%${k}`, from, to: i });
  }
  if (open) problems.push({ key: 'open', fatal: true });
  if (!table.main.length) problems.push({ key: 'empty', fatal: !slash && table.loop < 0 ? false : true });
  else if (kind === 'KT' && table.main.length !== 12 && (table.main.length < 13 || table.main.length > 128)) problems.push({ key: 'count', count: table.main.length });
  else if (table.loop >= table.main.length) problems.push({ key: 'loopEmpty', fatal: true });
  else if (table.loop >= 0 && table.main.slice(table.loop).every((x) => !x.n)) problems.push({ key: 'loopStill' });
  if (slash && !table.rel.length) problems.push({ key: 'slashEmpty', fatal: true });
  if (!open && /\S/.test(bare(src[src.length - 1]).slice(close + 1))) problems.push({ key: 'tail' });
  return {
    kind, n, table, row: r, endRow: end, col: 0, focus, problems, fixed: !problems.some((p) => p.fatal),
    src: src.join('\n'), text, tokens, head: m, stop, comments: src.join('\n') !== text,
  };
}

export const copyTable = (t) => ({ ...t, main: t.main.map((x) => ({ ...x })), rel: t.rel.map((x) => ({ ...x })) });
function keysOf(t) {
  const out = [];
  t.main.forEach((x, i) => { if (i === t.loop) out.push('L'); out.push(`${x.v}%${x.n}`); });
  if (t.rel.length) { out.push('/'); for (const x of t.rel) out.push(`${x.v}%${x.n}`); }
  return out;
}
const written = (key) => key.replace(/%1$/, '');
const gapOf = (comma) => (a, b) => (a === 'L' || a === '/' || b === '/' ? ' ' : comma);

// The definition's lines with the table t in it. Values changed in place leave everything
// else as it is (unless a line gets longer than 78 columns); with values added, taken out or L and / moved, the body is laid out anew in
// lines of 78 columns (only where a comment is in it, what is around the change stays).
export function writeTable(def, t) {
  const { src, text, tokens, head } = def;
  const base = t.depth !== 100 ? `,${t.speed},${t.depth}` : t.speed !== 100 ? `,${t.speed}` : '';
  const top = t.speed === def.table.speed && t.depth === def.table.depth ? head[0] : head[1].trimEnd() + base + head[5];
  // (values packed as 1,2,3 stay packed)
  const comma = /,[^\s,]/.test(text.slice(head[0].length)) && !/,[ \t]+\S/.test(text.slice(head[0].length)) ? ',' : ', ', gap = gapOf(comma);
  const from = head[0].length, want = keysOf(t), had = tokens.map((x) => x.key);
  const kindOf = (k) => (k === 'L' || k === '/' ? k : 'v');
  let body;
  if (want.length === had.length && want.every((k, i) => kindOf(k) === kindOf(had[i]))) {
    let out = '', at = from;
    tokens.forEach((x, i) => { out += src.slice(at, x.from) + (want[i] === x.key ? src.slice(x.from, x.to) : written(want[i])); at = x.to; });
    body = out + src.slice(at);
    // (longer values can make a line too long: then laid out anew)
    const long = (s) => Math.max(...s.split('\n').map((l) => l.length));
    if (!def.comments && long(top + body) > Math.max(78, long(src))) body = undefined;
  }
  if (body !== undefined) return (top + body).split('\n');
  if (def.comments && tokens.length) {
    let p = 0, s = 0;
    while (p < had.length && p < want.length && had[p] === want[p]) p++;
    while (s < had.length - p && s < want.length - p && had[had.length - 1 - s] === want[want.length - 1 - s]) s++;
    const mid = want.slice(p, want.length - s).reduce((o, k, i, a) => o + (i ? gap(a[i - 1], k) : '') + written(k), '');
    const cut = had.length - p - s;
    let a, b, put = mid;
    if (cut) {
      a = tokens[p].from; b = tokens[p + cut - 1].to;
      if (!mid) { if (s) b = tokens[p + cut].from; else if (p) a = tokens[p - 1].to; }
    } else if (p) { a = b = tokens[p - 1].to; put = gap(had[p - 1], want[p]) + mid; }
    else { a = b = tokens[0].from; put = mid + gap(want[want.length - s - 1], had[0]); }
    // (a value after a value has its comma, also where an L between them went)
    const before = want[want.length - s - 1], lone = s && before && gap(before, had[had.length - s]) === comma && !/,/.test(text.slice(cut ? (mid ? b : tokens[p - 1].to) : b, tokens[had.length - s].from));
    if (lone && mid) put += ',';
    body = src.slice(from, a).replace(/[ \t]*$/, (x) => (lone && !mid ? comma : x)) + put + src.slice(b);
  } else {
    const first = tokens[0], end = tokens[tokens.length - 1];
    const lead = first ? src.slice(from, first.from) : '', tail = src.slice(end ? end.to : from);
    let line = lead.includes('\n') ? lead.slice(lead.lastIndexOf('\n') + 1) : top + lead;
    const rows = [];
    want.forEach((k, i) => {
      const add = written(k), sep = i ? gap(want[i - 1], k) : '';
      // (L and / go to the next line with what follows them)
      const next = (k === 'L' || k === '/') && want[i + 1] ? 1 + written(want[i + 1]).length : 0;
      if (i && want[i - 1] !== 'L' && want[i - 1] !== '/' && line.length + sep.length + add.length + next + 1 > 78) { rows.push(line + sep.trimEnd()); line = '  ' + add; }
      else line += sep + add;
    });
    rows.push(line);
    const all = rows.join('\n');
    body = lead.includes('\n') ? lead.slice(0, lead.lastIndexOf('\n') + 1) + all + tail : all.slice(top.length) + tail;
  }
  return (top + body).split('\n');
}

// ---------- the table as a note runs it (Opl4Mml.cs, class Env) ----------
// how: null (the table as it is) or { speed, depth, start }.
export class TableRun {
  constructor(t, how = null) {
    this.t = t; this.part = t.main; this.seg = this.k = 0; this.done = false;
    this.from = this.value = t.main[0].v;
    for (let i = 0; i < t.main.length && !t.main[i].n; i++) this.from = this.value = t.main[i].v;
    if (!how) return;
    this.scaled = this.first = true; this.speed = how.speed; this.depth = how.depth;
    this.at = 0n; this.low = this.now = BigInt(this.from); this.over = this.nowOver = 1n;
    this.move(BigInt(how.start), true);
  }
  around() {
    if (this.seg < this.part.length) return true;
    if (this.part === this.t.main && this.t.loop >= 0) this.seg = this.t.loop; else this.done = true;
    return !this.done;
  }
  next() {
    if (this.done) return;
    if (this.scaled) { if (this.first) this.first = false; else this.move(BigInt(this.speed), false); return; }
    while (!this.part[this.seg].n) { this.from = this.value = this.part[this.seg++].v; if (!this.around()) return; }
    const { v, n } = this.part[this.seg];
    this.k++;
    const step = ((v - this.from) * this.k) / n;
    this.value = this.from + Math.sign(step) * Math.round(Math.abs(step));
    if (this.k < n) return;
    this.from = this.value = v; this.k = 0;
    this.seg++; this.around();
  }
  move(units, start) {
    const { t } = this;
    this.at += units;
    while (!this.done) {
      if (this.at === 0n) break;
      while (!this.part[this.seg].n) {
        this.low = this.now = BigInt(this.part[this.seg++].v); this.over = this.nowOver = 1n;
        if (!this.around()) { this.show(); return; }
      }
      const n = BigInt(this.part[this.seg].n * t.speed);
      if (this.at < n) { this.now = this.low * (n - this.at) + BigInt(this.part[this.seg].v) * this.over * this.at; this.nowOver = this.over * n; break; }
      this.at -= n; this.low = this.now = BigInt(this.part[this.seg++].v); this.over = this.nowOver = 1n;
      if (this.at > 0n) {
        let next = this.seg;
        while (next < this.part.length && !this.part[next].n && !(this.part === t.main && next === t.loop)) next++;
        if (next === this.part.length || (!start && this.part === t.main && next === t.loop)) this.at = 0n;
      }
      if (this.seg === this.part.length) this.around();
    }
    this.show();
  }
  show() {
    const a = this.now * BigInt(this.depth), b = this.nowOver * BigInt(this.t.depth), abs = a < 0n ? -a : a;
    const v = Number((abs * 2n + b) / (b * 2n));
    this.value = Math.max(-4800, Math.min(4800, a < 0n ? -v : v));
  }
  release() {
    if (!this.t.rel.length || this.part === this.t.rel) return;
    this.part = this.t.rel; this.seg = this.k = 0; this.from = this.value; this.done = false;
    if (this.scaled) { this.at = 0n; this.low = this.now; this.over = this.nowOver; this.first = false; }
  }
}

// The speed, depth and start the song's first ?KEn,… of this table is chosen with (null: as it is).
export function howUsed(lines, t) {
  if (t.kind !== 'KE') return null;
  const use = new RegExp(`\\?KE[ \\t]*0*${t.n}(?!\\d)((?:[ \\t]*,[ \\t]*-?\\d*){0,3})(?![ \\t]*[=\\d])`);
  for (const l of lines) {
    if (HEAD.test(l)) continue;
    const m = use.exec(bare(l));
    if (!m) continue;
    const g = m[1].split(',').slice(1).map((x) => x.trim());
    return { speed: +g[0] || t.speed, depth: g[1] ? +g[1] : t.depth, start: +g[2] || 0 };
  }
  return null;
}
// A clock's length in ms from the song's first t (timer B) or T (beats a minute); 8.94: neither.
export function clockMs(lines) {
  let whole = 128;
  for (const l of lines) {
    const row = /^[ \t]*(?:WAV|OP3|RHTM|ADPB|MSX|SCC|PSGS|[A-V][0-9]?[ \t])/.exec(l);
    if (!row) continue;
    const s = bare(l).slice(row[0].length);
    for (const m of s.matchAll(/(?<![?A-Za-z*#])(C|t|T)(\d+)/g)) {
      const v = +m[2];
      if (m[1] === 'C' && v) whole = v;
      else if (m[1] === 't' && v < 256) return (256 - v) * 2304 / 7987.2;
      else if (m[1] === 'T' && v) return 60000 / (v * whole / 4);
    }
  }
  return 31 * 2304 / 7987.2;
}

// ---------- drawing ----------
const nice = (steps, min) => steps.find((s) => s >= min) ?? steps[steps.length - 1];
const lengthOf = (part) => part.reduce((s, x) => s + x.n, 0);

// Where everything of the table is, in clocks: points [{ i, x, v, part: 'main'|'rel', jump }],
// (i over main then rel), the lines through them, and the repeats after L.
export function layout(t) {
  const points = [], line = [], ghosts = [];
  let from = t.main[0]?.v ?? 0;
  for (let i = 0; i < t.main.length && !t.main[i].n; i++) from = t.main[i].v;
  let x = 0, loopX = -1;
  line.push([0, from]);
  t.main.forEach((p, i) => {
    if (i === t.loop) loopX = x;
    x += p.n;
    points.push({ i, x, v: p.v, part: 'main', jump: !p.n });
    line.push([x, p.v]);
  });
  const end = x, around = t.loop >= 0 ? lengthOf(t.main.slice(t.loop)) : 0;
  let v = t.main[t.main.length - 1]?.v ?? 0;
  if (around > 0) {
    const times = Math.max(1, Math.min(4, Math.floor(end / around / 2)));
    for (let k = 0; k < times; k++) {
      const g = [[x, v]];
      for (const p of t.main.slice(t.loop)) { x += p.n; g.push([x, p.v]); v = p.v; }
      ghosts.push(g);
    }
  } else { const stay = Math.max(1, end * 0.06); ghosts.push([[x, v], [x + stay, v]]); x += stay; }
  const off = x, rel = [[x, v]];
  t.rel.forEach((p, k) => { x += p.n; points.push({ i: t.main.length + k, x, v: p.v, part: 'rel', jump: !p.n }); rel.push([x, p.v]); });
  return { points, line, ghosts, rel, loopX, end, off, total: Math.max(1, x) };
}
export function valueRange(t) {
  if (t.kind !== 'KE') return RANGE[t.kind];
  const all = [0, ...t.main.map((x) => x.v), ...t.rel.map((x) => x.v)];
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = Math.max(10, (hi - lo) * 0.12);
  if (hi - lo < 100) { lo -= (100 - hi + lo) / 2; hi = lo + 100; }
  return [Math.max(-4800, lo - pad), Math.min(4800, hi + pad)];
}
// Draws t on the canvas; the view it used, for the editor's pointer: { x(clock), y(value), clock(px), value(px), map }.
// opts: { focus, handles, range, total, play } (play: [clock, value] of the listening mark).
export function drawTable(canvas, t, colors, opts = {}) {
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '11px ui-monospace, Menlo, Consolas, monospace';
  const map = layout(t), [lo, hi] = opts.range || valueRange(t), total = opts.total || map.total;
  const left = 42, right = 12, top = 18, bottom = 20, w = W - left - right, h = H - top - bottom;
  const X = (c) => left + (c / total) * w, Y = (v) => top + ((hi - v) / (hi - lo)) * h;
  // the values' lines
  const step = nice(t.kind === 'KE' ? [1, 2, 5, 10, 25, 50, 100, 200, 300, 600, 1200] : t.kind === 'VE' ? [16, 32, 64, 128] : [1, 2, 7], (hi - lo) / (h / 24));
  g.textBaseline = 'middle'; g.textAlign = 'right'; g.lineWidth = 1;
  const marks = t.kind === 'VE' ? [0, ...Array.from({ length: Math.floor(256 / step) }, (_, k) => (k + 1) * step - 1)]
    : Array.from({ length: Math.floor((hi - lo) / step) + 2 }, (_, k) => (Math.ceil(lo / step) + k) * step).filter((v) => v <= hi);
  for (const v of marks) {
    const y = Math.round(Y(v)) + .5;
    g.strokeStyle = v === 0 && t.kind !== 'VE' ? colors.muted : colors.grid;
    g.beginPath(); g.moveTo(left, y); g.lineTo(W - right, y); g.stroke();
    g.fillStyle = colors.muted;
    g.fillText(v > 0 && t.kind !== 'VE' ? `+${v}` : String(v), left - 5, y);
  }
  // the clocks
  const cs = nice([1, 2, 4, 8, 12, 24, 48, 96, 192, 384, 768, 1536, 3072, 6144, 12288, 24576, 65536], total / (w / 46));
  g.textAlign = 'center';
  for (let c = 0; c <= total; c += cs) {
    const x = Math.round(X(c)) + .5;
    g.strokeStyle = colors.grid; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + h); g.stroke();
    // (past the end of the main part the clocks are the repeats', not the table's)
    if (c <= map.end) { g.fillStyle = colors.muted; g.fillText(String(c), x, H - 9); }
  }
  g.save();
  g.beginPath(); g.rect(left - 6, top - 6, w + 12, h + 12); g.clip();
  if (map.loopX >= 0) { g.fillStyle = colors.loop; g.fillRect(X(map.loopX), top, X(map.end) - X(map.loopX), h); }
  const run = (pts, color, width, dash = []) => {
    g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
    pts.forEach(([c, v], i) => (i ? g.lineTo(X(c), Y(v)) : g.moveTo(X(c), Y(v))));
    g.stroke(); g.setLineDash([]);
  };
  for (const s of map.ghosts) run(s, colors.ghost, 1.5, [4, 3]);
  run(map.line, colors.line, 2);
  if (t.rel.length) {
    run([[map.off, lo], [map.off, hi]], colors.muted, 1, [3, 3]);
    run(map.rel, colors.rel, 2);
  }
  const wide = w / Math.max(1, map.points.length), size = opts.handles ? (wide < 9 ? 2.5 : 4.5) : (wide < 9 ? 0 : 2.5);
  for (const p of map.points) {
    const on = p.i === opts.focus, r = on ? 6 : size;
    if (!r) continue;
    g.beginPath();
    // (a jump, %0: a square)
    if (p.jump) g.rect(X(p.x) - r, Y(p.v) - r, r * 2, r * 2); else g.arc(X(p.x), Y(p.v), r, 0, Math.PI * 2);
    g.fillStyle = on ? colors.accent : colors.bg; g.fill();
    g.strokeStyle = on ? colors.accent : p.part === 'rel' ? colors.rel : colors.line; g.lineWidth = 1.5; g.stroke();
  }
  if (opts.play) { g.strokeStyle = colors.accent; g.lineWidth = 1.5; g.beginPath(); g.moveTo(left, Y(opts.play)); g.lineTo(W - right, Y(opts.play)); g.stroke(); }
  g.restore();
  g.textAlign = 'left'; g.fillStyle = colors.accent;
  if (map.loopX >= 0) g.fillText('L ⟲', Math.min(X(map.loopX) + 2, W - 30), 9);
  if (t.rel.length) { g.fillStyle = colors.muted; g.fillText('/ key off', Math.min(X(map.off) + 2, W - 62), 9); }
  return { map, x: X, y: Y, clock: (px) => ((px - left) / w) * total, value: (py) => hi - ((py - top) / h) * (hi - lo), range: [lo, hi], total };
}

// A ?KT table as a bar a note over the piano's keys: { x(i), y(v), index(px), value(px), range }.
// opts: { start, focus, handles, range, play (the entry sounding) }.
export function drawSteps(canvas, t, colors, opts = {}) {
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.font = '11px ui-monospace, Menlo, Consolas, monospace';
  const vals = t.main.map((x) => x.v), n = vals.length, start = opts.start || 0;
  const most = Math.max(0, ...vals), least = Math.min(0, ...vals), pad = Math.max(3, (most - least) * 0.12);
  let [lo, hi] = opts.range || [least - pad, most + pad];
  if (!opts.range && hi - lo < 20) { const more = (20 - hi + lo) / 2; lo -= more; hi += more; }
  const left = 42, right = 10, top = 16, bottom = 34, w = W - left - right, h = H - top - bottom, cell = w / n;
  const X = (i) => left + i * cell, Y = (v) => top + ((hi - v) / (hi - lo)) * h;
  // the keys: the black ones darker, down to the names
  for (let i = 0; i < n; i++) {
    const k = entryNote(n, i, start);
    if (isBlack(k)) { g.fillStyle = colors.key; g.fillRect(X(i), top, cell, h + 14); }
    if (i && k % 12 === 0) { g.strokeStyle = colors.muted; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(X(i)) + .5, top); g.lineTo(Math.round(X(i)) + .5, top + h + 14); g.stroke(); }
  }
  const step = nice([1, 2, 5, 10, 25, 50, 100, 200, 400], (hi - lo) / (h / 22));
  g.textBaseline = 'middle'; g.textAlign = 'right'; g.lineWidth = 1;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    const y = Math.round(Y(v)) + .5;
    g.strokeStyle = v ? colors.grid : colors.muted;
    g.beginPath(); g.moveTo(left, y); g.lineTo(W - right, y); g.stroke();
    g.fillStyle = colors.muted; g.fillText(v > 0 ? `+${v}` : String(v), left - 5, y);
  }
  g.save();
  g.beginPath(); g.rect(left, top - 4, w, h + 8); g.clip();
  const gap = cell > 5 ? 1 : 0;
  vals.forEach((v, i) => {
    const on = i === opts.focus, sounding = i === opts.play, y0 = Y(0), y = Y(v), x = X(i) + gap;
    if (on || sounding) { g.fillStyle = colors.loop; g.fillRect(X(i), top, cell, h); }
    g.fillStyle = sounding || on ? colors.accent : colors.line;
    if (v) g.fillRect(x, Math.min(y, y0), cell - gap * 2, Math.abs(y - y0));
    g.fillRect(x, y - 1, cell - gap * 2, 2.5);
  });
  g.restore();
  // names: every note where they fit, else each c; the octaves below
  g.textAlign = 'center';
  let last = -99;
  for (let i = 0; i < n; i++) {
    const k = entryNote(n, i, start), x = X(i) + cell / 2;
    if (cell >= 17 || (cell >= 9 && !isBlack(k))) { g.fillStyle = i === opts.focus ? colors.accent : colors.muted; g.fillText(NOTES[k % 12], x, top + h + 8); }
    if (n !== 12 && (k % 12 === 0 || (i === 0 && k % 12 < 9)) && x - last > 24) { g.fillStyle = colors.muted; g.textAlign = 'left'; g.fillText(`o${Math.floor(k / 12) + 1}`, X(i) + 1, H - 8); g.textAlign = 'center'; last = x; }
    if (opts.handles && cell >= 26 && vals[i]) { g.fillStyle = colors.muted; g.fillText(vals[i] > 0 ? `+${vals[i]}` : String(vals[i]), x, vals[i] > 0 ? Math.max(8, Y(vals[i]) - 8) : Math.min(top + h - 4, Y(vals[i]) + 9)); }
  }
  return { x: (i) => X(i) + cell / 2, y: Y, index: (px) => Math.max(0, Math.min(n - 1, Math.floor((px - left) / cell))), value: (py) => hi - ((py - top) / h) * (hi - lo), range: [lo, hi] };
}
