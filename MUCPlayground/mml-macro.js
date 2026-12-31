// How many characters an o or v without a number, or a #, takes at i on a row that the compiler of the A–K parts
// reads as it stands: itself, the blanks after it and the character behind them, whatever it is (after a - the next
// too), which is lost: a ; there starts no comment. 0: none of them.
const TAKES = /(?:#|o(?![ \t]*[$\d])|v(?![ \t]*[$\dm]))[ \t]*(?:-.|.)?/y;
export function taken(text, i) {
  TAKES.lastIndex = i;
  return TAKES.exec(text)?.[0].length ?? 0;
}

// Such a row's 'memos' ([from, to) each), where its comment begins (or it ends), and its colons: at a : that compiler
// passes over the rest of the row, or of the macro it is in.
export function readRow(text) {
  const memos = [], colons = [];
  let i = 0;
  while (i < text.length && text[i] !== ';') {
    const c = text[i], close = c === "'" || c === '"' ? text.indexOf(c, i + 1) : -1;
    if (c === "'") { memos.push([i, close < 0 ? text.length : close + 1]); i = memos.at(-1)[1]; }
    else i = close > 0 ? close + 1 : i + (taken(text, i) || 1);
    if (c === ':') colons.push(i - 1);
  }
  return { memos, colons, end: i };
}

// A line of a song with rows of OPL4 MML, its 'memos' blank and its comment cut off (a ; or a brace in a
// memo is the memo's): Opl4Mml.cs's Plain.
export function plain(line) {
  let out = '', memo = false;
  for (const c of line) {
    if (c === "'") { memo = !memo; out += ' '; }
    else if (memo) out += ' '.repeat(c.length);
    else if (c === ';') break;
    else out += c;
  }
  return out;
}

// The head of a macro's definition: { id (its number: 01 is 1), hex, col (where its text begins) }, or null. A number
// may be written $1F, but only for the A–K and plain MSX rows: OPL4 MML and extended MSX rows have no such macro.
export function macroHead(line) {
  const m = /^#[ \t]*\*[ \t]*(?:(\d+)|\$([0-9a-f]+))[ \t]*\{/i.exec(line);
  return m && { id: m[2] ? parseInt(m[2], 16) : +m[1], hex: !!m[2], col: m[0].length };
}
// A macro can itself contain braced slides (or other nested definitions).
// Keep the original body and its column for the tracker and line preview.
export function readMacro(line) {
  const head = macroHead(line);
  if (!head) return null;
  const { col } = head;
  let depth = 1, quoted = false;
  for (let i = col; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === ';') break;
    if (c === "'") { i = line.indexOf("'", i + 1); if (i < 0) break; continue; }
    const n = taken(line, i);
    if (n > 1 && /[;'"{]/.test(line[i + n - 1])) { i += n - 1; continue; }     // (lost: it is none of these)
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return { ...head, text: line.slice(col, i) };
  }
  return null;
}
// The number of a macro after its * (or after **, where it may be below 0): { n, end }, or null. blank: the compiler of
// the A–K rows, which passes over blanks before it and takes $ and a hexadecimal one.
const MACRO_N = /((?<=\*\*)-?\d+|\d+)/y, MACRO_N_BLANK = /[ \t]*(-?(?:\d+|\$[0-9a-f]+))/iy;
export function macroNumber(text, i, blank) {
  const re = blank ? MACRO_N_BLANK : MACRO_N;
  re.lastIndex = i;
  const m = re.exec(text);
  return m && { n: m[1].includes('$') ? parseInt(m[1].replace('$', ''), 16) : +m[1], end: re.lastIndex };
}
