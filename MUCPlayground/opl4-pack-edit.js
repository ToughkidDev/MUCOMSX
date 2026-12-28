// What the editors do with the tables (?VE ?KE ?PE ?KT), the OPL voices and the instruments'
// {commands} of a package of OPL4 waves (.o4w, format 3.00; docs/OPL4_MML.TXT 3.6): a table or a
// voice as the editors take it and back, who takes a table, new numbers, tables that go along with
// an instrument, and the short song an editor listens to. Nothing here needs the page.
//
// The package's own model is opl4-pack.js's: tables Map("VE3" -> { kind, n, name, text, speed, depth }),
// voices Map(n -> { n, name, text }), instruments Map(n -> instrument), instrument.commands.

import { newPack, TABLE_KINDS, tableTop } from './opl4-pack.js';
import { tableAt, writeTable, centsTable } from './opl4-table.js';
import { parseVoices, formatVoice, cleanName } from './opl-voice.js';

export { TABLE_KINDS, tableTop };
const bare = (s) => s.replace(/;[^\n]*/g, (x) => ' '.repeat(x.length));       // comments as blanks, every place kept

// A row or a macro without its memos ('...', where a ; is no comment), every place kept.
export const noMemos = (l) => (l.includes("'") ? l.replace(/'[^']*(?:'|$)|;.*$/g, (x) => (x[0] === ';' ? x : ' '.repeat(x.length))) : l);

// ---------------------------------------------------------------- tables and voices as texts

// The lines that define a package's table, as they stand in a song.
export function tableRows(x) {
  const base = x.kind === 'KE' && x.depth !== 100 ? `,${x.speed},${x.depth}` : x.kind === 'KE' && x.speed !== 100 ? `,${x.speed}` : '';
  const text = x.text.replace(/\r\n?/g, '\n');
  // (a comment on the last line would take the } with it)
  return `?${x.kind}${x.n}${base}={${text}${/;[^\n]*$/.test(text) ? '\n' : ''}}`.split('\n');
}
// It as tableAt reads one (null: not a table at all). The line after it makes a ?KT one of cents.
const readRows = (rows, kind, n) => { const d = tableAt([...rows, `WAVA ?KT${kind === 'KT' ? n : 0}`], 1); return d && d.kind === kind && d.n === n ? d : null; };
export const tableDef = (x) => readRows(tableRows(x), x.kind, x.n);
// Lines that define a table -> what a package holds of it.
export function tableItem(rows, name = '') {
  const m = /^\?(VE|KE|PE|KT)[ \t]*(\d+)/.exec(rows[0]), d = m && readRows(rows, m[1], +m[2]);
  if (!d || !d.fixed) return null;
  return { kind: d.kind, n: d.n, name, text: rows.join('\n').slice(d.head[0].length, d.stop), speed: d.table.speed, depth: d.table.depth };
}
// The package's table x with the table t in it (comments and layout stay as writeTable keeps them).
export function withTable(x, t, name = x.name) {
  const def = tableDef(x);
  return tableItem(def?.fixed ? writeTable(def, t) : writeTable(tableDef(newTable(x.kind, x.n)), t), name);
}
// A table to begin with: one that changes nothing.
export function newTable(kind, n, name = '') {
  return { kind, n, name, text: kind === 'KT' ? `\n  ${Array(12).fill(0).join(', ')}\n` : kind === 'VE' ? ' 255 ' : ' 0 ', speed: 100, depth: 100 };
}
// The tables a text defines, in its order: [{ n, kind, row, endRow, item, def }]. (A ?KT only when it is one of cents.)
export function songTables(lines) {
  const out = [];
  for (let r = 1; r <= lines.length; r++) {
    if (!/^\?(?:VE|KE|PE|KT)[ \t]*\d/.test(lines[r - 1])) continue;
    const d = tableAt(lines, r);
    if (!d || d.row !== r || d.n > tableTop(d.kind)) continue;
    out.push({ kind: d.kind, n: d.n, row: r, endRow: d.endRow, def: d, item: d.fixed && !d.problems.some((x) => x.key === 'tail') ? tableItem(lines.slice(r - 1, d.endRow)) : null });
    r = d.endRow;
  }
  return out;
}
// Two tables with the same key are the same table: what they do, not how they are written.
export function tableKey(x) {
  const d = tableDef(x);
  if (!d || !d.fixed) return `${x.kind}|text|${x.speed}|${x.depth}|${x.text}`;
  const t = d.table, list = (p) => p.map((v) => `${v.v}%${v.n}`).join(',');
  return `${x.kind}|${t.speed}|${t.depth}|${t.loop}|${list(t.main)}|${list(t.rel)}`;
}

// A package's OPL voice as opl-voice.js has one (null: not right), and back.
export function voiceDef(x) {
  const text = x.text.replace(/\r\n?/g, '\n');
  const hit = parseVoices(`@${x.n}:{${text}${/;[^\n]*$/.test(text) ? '\n' : ''}}`).list[0];
  return hit ? { ...hit.voice, name: x.name || hit.voice.name || '' } : null;
}
export function voiceItem(n, v, name = v.name) {
  const s = formatVoice(n, { ...v, name: '' }, { indent: '' }).join('\n');
  return { n, name: cleanName(name), text: s.slice(s.indexOf('{') + 1, s.lastIndexOf('}')).replace(/,\s*""\s*$/, '') };
}
export const oplVoiceKey = (v) => formatVoice(0, { ...v, name: '' }, { indent: '' }).join('');

// ---------------------------------------------------------------- picks: ?VE3, ?KE2,150,80, ?KT1,24

const PICK = /\?(VE|KE|PE|KT)([ \t\n]*)(-|\$[0-9A-Fa-f]+|\d+)/g;
const ARGS = { KE: /(?:[ \t\n]*,[ \t\n]*-?\d*){1,3}/y, KT: /[ \t\n]*,[ \t\n]*\d+/y };
// The picks of a text: [{ kind, n (null: ?VE-), args: [number | null], from, to, at (the number's place), end (its end) }].
export function picksIn(text) {
  const s = bare(text), out = [];
  for (const m of s.matchAll(PICK)) {
    const at = m.index + 3 + m[2].length, end = m.index + m[0].length;
    const n = m[3] === '-' ? null : m[3][0] === '$' ? parseInt(m[3].slice(1), 16) : +m[3];
    let to = end, args = [];
    if (n !== null && ARGS[m[1]]) {
      const re = ARGS[m[1]];
      re.lastIndex = end;
      const a = re.exec(s);
      if (a) { to = end + a[0].trimEnd().length; args = a[0].split(',').slice(1).map((x) => (x.trim() ? +x : null)); }
    }
    if (/^[ \t]*=/.test(s.slice(to, to + 8))) continue;            // (a definition)
    out.push({ kind: m[1], n, args, from: m.index, to, at, end });
  }
  return out;
}
// The pick a place (0-based) of a line is in.
export const pickAt = (line, col) => picksIn(line).find((p) => p.n !== null && p.from <= col && col <= p.to) || null;

const DEFINES = /^\?(?:VE|KE|PE|KT)[ \t]*\d+[^{};]*=[ \t]*\{/;
// Where a song's lines take tables: [{ row, kind, n, at, end, … }]. (A ?KT of the MSX's rows is not one of these.)
export function songPicks(lines) {
  const out = [], cents = new Map();
  lines.forEach((l, i) => {
    // (a title is not a place)
    if (!l.includes('?') || DEFINES.test(l) || (l[0] === '#' && !/^#(?:[ \t]*\*|opl4wav(?![A-Za-z0-9_]))/i.test(l))) return;
    for (const p of picksIn(/^#opl4wav/i.test(l) ? l : noMemos(l))) {
      if (p.n === null) continue;
      if (p.kind === 'KT') { if (!cents.has(p.n)) cents.set(p.n, centsTable(lines, p.n)); if (!cents.get(p.n)) continue; }
      out.push({ ...p, row: i + 1 });
    }
  });
  return out;
}
// Where the OP3 rows take voices: @n, and both of @a,b.
const OP3_ROW = /^[ \t]*OP3(?:[A-R][0-9]*)+(?=[ \t;]|$)/;
export function voicePicks(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const head = OP3_ROW.exec(l);
    if (!head) return;
    const s = bare(noMemos(l)).replace(/"[^"]*"/g, (x) => ' '.repeat(x.length));
    for (const m of s.slice(head[0].length).matchAll(/@[ \t]*(\d+)(?:([ \t]*,[ \t]*)(\d+))?/g)) {
      const from = head[0].length + m.index, at = from + m[0].indexOf(m[1]);
      out.push({ row: i + 1, n: +m[1], from, to: from + m[0].length, at, end: at + m[1].length });
      if (m[3]) { const b = at + m[1].length + m[2].length; out.push({ row: i + 1, n: +m[3], from, to: from + m[0].length, at: b, end: b + m[3].length }); }
    }
  });
  return out;
}
// What each table is taken with on the rows of OPL4 MML: Map("VE3" -> Set("w5", "o2")), instrument 5 on
// a WAV row, OPL voice 2 on an OP3 row: the @ before it on its row, or the first after it.
export function pickedWith(lines) {
  const out = new Map(), last = new Map();
  for (const l of lines) {
    const head = /^[ \t]*(WAV|OP3)((?:[A-X][0-9]*)+)(?=[ \t;]|$)/.exec(l);
    if (!head) continue;
    const s = bare(l).replace(/"[^"]*"/g, (x) => ' '.repeat(x.length)), mark = head[1] === 'WAV' ? 'w' : 'o', row = head[1] + head[2];
    const ats = [...s.slice(head[0].length).matchAll(/@[ \t]*(\d+)/g)].map((m) => ({ at: head[0].length + m.index, n: +m[1] }));
    for (const p of picksIn(s)) {
      if (p.n === null) continue;
      const n = ats.filter((x) => x.at < p.from).at(-1)?.n ?? last.get(row) ?? ats[0]?.n;
      if (n === undefined) continue;
      const key = p.kind + p.n;
      if (!out.has(key)) out.set(key, new Set());
      out.get(key).add(mark + n);
    }
    if (ats.length) last.set(row, ats.at(-1).n);
  }
  return out;
}
// The lines with the numbers of these picks changed: to(pick) -> the new number.
export function renumberLines(lines, picks, to) {
  const out = lines.slice();
  for (const p of [...picks].sort((a, b) => b.at - a.at)) out[p.row - 1] = out[p.row - 1].slice(0, p.at) + to(p) + out[p.row - 1].slice(p.end);
  return out;
}
export function renumberText(text, to) {
  let s = text;
  for (const p of picksIn(text).reverse()) if (p.n !== null) { const n = to(p); if (n !== p.n) s = s.slice(0, p.at) + n + s.slice(p.end); }
  return s;
}

// ---------------------------------------------------------------- an instrument's {commands}

// What its commands take, for the boxes: { VE: { n }, KE: { n, speed, depth, start }, PE: { n }, KT: { n, start } }, each
// null when not there (speed and depth null: the table's own), and rest: the commands without them.
// Two of a kind: the last counts, as when they are run.
export function commandMoves(commands = '') {
  const out = { VE: null, KE: null, PE: null, KT: null };
  let rest = commands;
  for (const p of picksIn(commands).filter((x) => x.n !== null).reverse()) {
    rest = rest.slice(0, p.from) + rest.slice(p.to);
    out[p.kind] ||= p.kind === 'KE' ? { n: p.n, speed: p.args[0] ?? null, depth: p.args[1] ?? null, start: p.args[2] ?? 0 } : p.kind === 'KT' ? { n: p.n, start: p.args[0] ?? 0 } : { n: p.n };
  }
  out.rest = rest.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
  return out;
}
export function pickText(kind, p) {
  if (kind === 'KT') return `?KT${p.n}${p.start ? `,${p.start}` : ''}`;
  if (kind !== 'KE') return `?${kind}${p.n}`;
  const { speed = null, depth = null, start = 0 } = p;
  return `?KE${p.n}` + (start ? `,${speed ?? ''},${depth ?? ''},${start}` : depth !== null ? `,${speed ?? ''},${depth}` : speed !== null ? `,${speed}` : '');
}
// The commands with another pick of this kind (null: none). One that is there is changed where it
// stands; a new one goes before the rest.
export function withPick(commands, kind, pick) {
  const have = picksIn(commands || '').filter((x) => x.kind === kind && x.n !== null);
  let s = commands || '', put = pick ? pickText(kind, pick) : '';
  for (const p of have.reverse()) { s = s.slice(0, p.from) + put + s.slice(p.to); put = ''; }
  if (put) {
    const last = picksIn(s).at(-1)?.to ?? 0;
    s = last ? `${s.slice(0, last)} ${put}${s.slice(last)}` : `${put} ${s}`;
  }
  return s.split('\n').map((l) => l.replace(/[ \t]{2,}/g, ' ').trim()).filter(Boolean).join('\n');
}
// The commands with another text beside the picks.
export function withRest(commands, rest) {
  const m = commandMoves(commands), text = rest.trim();
  return [...TABLE_KINDS.filter((k) => m[k]).map((k) => pickText(k, m[k])), text].filter(Boolean).join(' ');
}

// The commands on one line, for the { } of a #opl4wav line: without comments, which end only with their line.
export const oneLine = (commands) => bare(commands || '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- changing a package

export const copyPack = (p) => ({ ...p, instruments: new Map(p.instruments), tables: new Map(p.tables), voices: new Map(p.voices) });
// The instruments whose commands take the table.
export const tableUsers = (pack, kind, n) => (pack ? [...pack.instruments].filter(([, x]) => x.commands && picksIn(x.commands).some((p) => p.kind === kind && p.n === n)).map(([k]) => k) : []);
export const freeTable = (pack, kind, more = null) => { for (let n = 0; n <= tableTop(kind); n++) if (!pack.tables.has(kind + n) && !more?.has(kind + n)) return n; return -1; };

// Table a of a kind gets number b (b's table, if there is one, gets a), and the instruments' commands follow.
export function renumberTable(pack, kind, a, b) {
  const out = copyPack(pack), x = pack.tables.get(kind + a), y = pack.tables.get(kind + b);
  out.tables.delete(kind + a);
  out.tables.set(kind + b, { ...x, n: b });
  if (y) out.tables.set(kind + a, { ...y, n: a });
  const to = (p) => (p.kind !== kind ? p.n : p.n === a ? b : p.n === b && y ? a : p.n);
  for (const [n, inst] of pack.instruments) if (inst.commands) { const c = renumberText(inst.commands, to); if (c !== inst.commands) out.instruments.set(n, { ...inst, commands: c }); }
  return out;
}

// The tables an instrument's commands take go into the package with it: find(kind, n) -> the table
// where the instrument comes from. A table the package has under any number is taken as it is
// there; one whose number is free keeps it; else it gets a free one, and the commands say so.
// -> { inst, added: how many went in, short: [key of one that found no number] }. `pack` is changed.
export function carryTables(pack, find, inst) {
  const moved = new Map(), short = [];
  let added = 0;
  if (!inst.commands) return { inst, added, short };
  for (const p of picksIn(inst.commands)) {
    if (p.n === null || moved.has(p.kind + p.n)) continue;
    const x = find(p.kind, p.n), own = pack.tables.get(p.kind + p.n);
    moved.set(p.kind + p.n, p.n);
    if (!x) continue;
    const key = tableKey(x);
    if (own && tableKey(own) === key) continue;
    const same = [...pack.tables.values()].find((y) => y.kind === p.kind && tableKey(y) === key);
    if (same) { moved.set(p.kind + p.n, same.n); continue; }
    const n = own ? freeTable(pack, p.kind) : p.n;
    if (n < 0) { short.push(`?${p.kind}${p.n}`); continue; }
    pack.tables.set(p.kind + n, { ...x, n });
    moved.set(p.kind + p.n, n);
    added++;
  }
  const commands = renumberText(inst.commands, (p) => moved.get(p.kind + p.n));
  return { inst: commands === inst.commands ? inst : { ...inst, commands }, added, short };
}

// ---------------------------------------------------------------- listening

// The timer value (t) whose clock is nearest to ms, and that clock in ms.
export const clockTimer = (ms) => Math.max(1, Math.min(255, Math.round(256 - (ms * 7987.2) / 2304)));
export const timerMs = (t) => ((256 - t) * 2304) / 7987.2;
const NAMES = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'];
const note = (midi) => `o${Math.max(1, Math.min(8, Math.floor(midi / 12) - 1))}${NAMES[((midi % 12) + 12) % 12]}`;

// The short song an editor plays: { text, pack } for the song's own compiler, so what is heard is what
// a song plays. inst (with its commands) or voice (an OPL voice of opl-voice.js); find(kind, n) -> a
// table by its number; pick: commands after the @1 of the row; notes: [{ midi, clocks, gap, at }] (notes
// of the same `at` together, each on a row of its own); ms: a clock's length.
export const LISTEN_FILE = 'listen.o4w';
export function listenSong({ inst = null, voice = null, find = () => null, pick = '', notes, ms = 8.94, tail = 800 }) {
  const pack = newPack('listen');
  if (inst) pack.instruments.set(1, inst); else pack.voices.set(1, voiceItem(1, voice, ''));
  for (const p of picksIn(`${inst?.commands || ''} ${pick}`)) { const x = p.n === null ? null : find(p.kind, p.n); if (x) pack.tables.set(p.kind + p.n, { ...x, n: p.n }); }
  const steps = [];
  for (const x of notes) (steps[x.at ?? steps.length] ||= []).push(x);
  const played = steps.filter(Boolean), many = Math.max(...played.map((s) => s.length)), rows = [`#opl4wavs ${LISTEN_FILE}`], t = clockTimer(ms), end = Math.max(1, Math.round(tail / timerMs(t)));
  for (let k = 0; k < many; k++) {
    let s = `${voice ? 'OP3' : 'WAV'}${'ABCDEFGH'[k]} ${k ? '' : `t${t} `}@1 v15 ${pick}`.trimEnd();
    for (const step of played) {
      const x = step[k], on = Math.max(1, Math.min(65535, Math.round(step[0].clocks))), gap = Math.max(0, Math.round(step[0].gap || 0));
      s += x ? ` ${note(x.midi)}%${on}` : ` r%${on}`;
      if (gap) s += ` r%${gap}`;
    }
    rows.push(`${s} r%${end}`);
  }
  return { text: rows.join('\n') + '\n', pack };
}
