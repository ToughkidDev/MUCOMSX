// Between a song and its package of OPL4 waves (.o4w; docs/OPL4_MML.TXT 3.6 (6)): the song's tables,
// OPL voices and #opl4wav instruments into the package, with the numbers the song takes them by,
// and out of it again. Used by the page's bank and by src/o4w.mjs; nothing here needs the page.
//
// A text is handled line by line with the line ends it has. One read a character a byte (latin1, so
// that Shift-JIS stays as it is) goes with decode / encode for what goes into the package and comes out.

import { copyPack, noMemos, oplVoiceKey, picksIn, renumberLines, renumberText, songPicks, songTables, tableKey, tableRows, PACK_TOP, tableTop,
  tableUsers, voiceDef, voiceItem } from './opl4-pack-edit.js';
import { instrumentForPack, instrumentLines, keptBlock, PACK_SLOTS } from './opl4-pack.js';
import { parseVoices, formatVoice, readFui } from './opl-voice.js';
import { wavTags, wavTagLine } from './opl4-wave.js';

const same = (s) => s;
const split = (text) => { const raw = String(text).split('\n'); return { rows: raw.map((l) => l.replace(/\r$/, '')), ends: raw.map((l) => (l.endsWith('\r') ? '\r' : '')) }; };
const blank = (s) => ' '.repeat(s.length);
// Memos, comments and quoted names as blanks, every place kept.
const plain = (l) => noMemos(l).replace(/;.*$/, blank).replace(/"[^"]*"/g, blank);
const TAG = /^#opl4wavs(?![A-Za-z0-9_])/i, VOICE_TAG = /^#opl3voice(?![A-Za-z0-9_])/i;
const ROW = { OP3: /^[ \t]*OP3(?:[A-R][0-9]*)+(?=[ \t;]|$)/, WAV: /^[ \t]*WAV(?:[A-X][0-9]*)+(?=[ \t;]|$)/ };

// ---------------------------------------------------------------- where a song takes its voices

// The macros of a song: [{ n, from, to, rows: [{ row, text }] }], text with all but the macro's own blank.
export function songMacros(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^#[ \t]*\*[ \t]*(\d+)[ \t]*\{/.exec(lines[i]);
    if (!m) continue;
    const macro = { n: +m[1], from: i + 1, to: i + 1, rows: [] };
    let at = m[0].length, depth = 1;
    for (; i < lines.length && depth; i++, at = 0) {
      const l = plain(lines[i]), from = at;
      for (; at < l.length && depth; at++) { if (l[at] === '{') depth++; else if (l[at] === '}') depth--; }
      macro.rows.push({ row: i + 1, text: blank(l.slice(0, from)) + l.slice(from, depth ? at : at - 1) });
      macro.to = i + 1;
    }
    i--;
    out.push(macro);
  }
  return out;
}
// Whether the digits before a place go on in a macro called there: @1*2 with #*2{3}.
const goesOn = (text, at, macros) => { const m = /^\*[ \t]*(\*?)[ \t]*(\d*)/.exec(text.slice(at)); return !!m && macros.some((x) => (m[1] || x.n === +m[2]) && /^\d/.test(x.rows[0].text.trimStart())); };
const VOICE = /@[ \t]*(?:(\$[0-9A-Fa-f]+|\d+)(?:([ \t]*,[ \t]*)(\$[0-9A-Fa-f]+|\d+))?|(?=(")|(.)|$))/g;
const number = (s) => (s[0] === '$' ? parseInt(s.slice(1), 16) : +s);
// Where the rows of a kind ('OP3': its voices, 'WAV': its instruments) take them, in their macros too:
// { picks: [{ row, n, from, to (the command), at, end (its number) }], stuck: those in a macro that other rows call
// as well (a number changed there would change for them too), shared: Set of their numbers, open: whether a @ is
// written whose number a macro makes, openRows: where }.
export function rowPicks(lines, kind) {
  const macros = songMacros(lines), reach = new Map(macros.map((m) => [m, new Set()])), byNumber = new Map();
  for (const m of macros) byNumber.set(m.n, [...(byNumber.get(m.n) || []), m]);
  const inside = new Set(macros.flatMap((m) => m.rows.map((r) => r.row)));
  const visit = (text, who) => {
    // (** adds to the numbers after it: then any macro may be called)
    const called = /\*[ \t]*\*/.test(text) ? macros : [...text.matchAll(/\*[ \t]*(\d+)/g)].flatMap((m) => byNumber.get(+m[1]) || []);
    for (const m of called) if (!reach.get(m).has(who)) { reach.get(m).add(who); for (const r of m.rows) visit(r.text, who); }
  };
  const mine = [];
  lines.forEach((l, i) => {
    if (inside.has(i + 1) || !l || /^[#;?]/.test(l)) return;
    const head = ROW[kind].exec(l), text = plain(l);
    if (head) { const s = blank(head[0]) + text.slice(head[0].length); mine.push({ row: i + 1, text: s }); visit(s, 'own'); }
    else visit(text, 'other');
  });
  const out = { picks: [], stuck: [], shared: new Set(), open: false, openRows: [] };
  const opened = (row) => { out.open = true; if (out.openRows.at(-1) !== row) out.openRows.push(row); };
  const scan = ({ row, text }, shared) => {
    for (const m of text.matchAll(VOICE)) {
      if (!m[1]) { if (!/^@[ \t]*"/.test(lines[row - 1].slice(m.index))) opened(row); continue; }
      if (goesOn(text, m.index + m[0].length, macros)) opened(row);
      const from = m.index, to = from + m[0].length, at = from + m[0].indexOf(m[1], 1), put = [{ row, n: number(m[1]), from, to, at, end: at + m[1].length }];
      // (@a,b: an OPL voice that moves to another)
      if (m[3] && kind === 'OP3') { const b = at + m[1].length + m[2].length; put.push({ row, n: number(m[3]), from, to, at: b, end: b + m[3].length }); }
      if (shared) for (const p of put) { out.shared.add(p.n); out.stuck.push(p); } else out.picks.push(...put);
    }
  };
  for (const r of mine) scan(r, false);
  for (const [m, who] of reach) if (who.has('own')) for (const r of m.rows) scan(r, who.has('other'));
  return out;
}
export const op3Voices = (lines) => rowPicks(lines, 'OP3');
// Where #opl4wav lines name an instrument of the package: #opl4wav 4, x, @3, 90.
export function tagPicks(lines) {
  return lines.flatMap((l, i) => {
    const m = /^(#opl4wav[ \t]+[^,;{]*,[^,;{]*,[ \t]*"?@)(\d{1,4})(?="?[ \t]*(?:[,;{]|$))/i.exec(l);
    return m ? [{ row: i + 1, n: +m[2], from: m[1].length - 1, to: m[1].length + m[2].length, at: m[1].length, end: m[1].length + m[2].length }] : [];
  });
}
// The kinds of table a text takes with a number that is not written out (?VE*3: a macro's).
export function openKinds(lines, seen = null) {
  const out = new Set(), macros = songMacros(lines), found = (kind, row) => { out.add(kind); seen?.push({ kind, row }); };
  for (const [i, l] of lines.entries()) if (l.includes('?') && !(l[0] === '#' && !/^#(?:[ \t]*\*|opl4wav(?![A-Za-z0-9_]))/i.test(l))) {
    for (const m of plain(l).matchAll(/\?(VE|KE|PE|KT)[ \t]*(?![ \t\d$-])/g)) found(m[1], i + 1);
    for (const p of picksIn(plain(l))) if (p.n !== null && goesOn(plain(l), p.to, macros)) found(p.kind, i + 1);
  }
  return out;
}

// ---------------------------------------------------------------- the song's texts as items

// A voice of a text as a package holds it: its values as they are written, with their comments.
export function voiceOf(rows, x, decode) {
  const text = rows.slice(x.line - 1, x.endLine).join('\n'), open = /@\d+[ \t]*:[ \t]*\{/.exec(text), from = open.index + open[0].length;
  let to = from;
  for (; to < text.length && text[to] !== '}'; to++) {
    if (text[to] === ';') while (to + 1 < text.length && text[to + 1] !== '\n') to++;
    else if (text[to] === '"') to = text.indexOf('"', to + 1);
  }
  const name = decode(x.voice.name || ''), body = decode(text.slice(from, to).replace(/(;[^\n]*)|(?:,[ \t]*)?"[^"\n]*"/g, (all, comment) => comment ?? '')).replace(/[ \t]+$/, '');
  const made = { ...voiceItem(x.n, x.voice, name), text: body }, back = body.trim() && voiceDef(made);
  return back && oplVoiceKey(back) === oplVoiceKey(x.voice) ? made : voiceItem(x.n, x.voice, name);
}
// The voices of #opl3voice's files, for a song that gets its first package: { rows: the tags', list:
// [{ n, item }], missing: [file] }.
export function voiceFiles(text, getFile, decode = same) {
  const { rows } = split(text), out = { rows: [], list: [], missing: [] };
  rows.forEach((l, i) => {
    if (!VOICE_TAG.test(l)) return;
    const given = decode(l.replace(VOICE_TAG, '').split(';')[0]).split(',').map((x) => x.trim().replace(/^"|"$/g, '')), name = given.at(-1);
    if (!name) return;
    out.rows.push(i + 1);
    const bytes = getFile(name);
    if (!bytes) { out.missing.push(name); return; }
    if (given.length > 1) { try { const { voice } = readFui(bytes); out.list.push({ n: +given[0], item: voiceItem(+given[0], voice) }); } catch { out.missing.push(name); } return; }
    let s;
    try { s = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { s = new TextDecoder('shift_jis').decode(bytes); }
    const own = s.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), lines = own.split('\n');
    for (const x of parseVoices(own).list) out.list.push({ n: x.n, item: voiceOf(lines, x, same) });
  });
  return out;
}
export const lastComment = (row, to) => /^\s*;\s*(.*\S)/.exec(row.slice(to))?.[1] ?? '';

// ---------------------------------------------------------------- into the package

// Which number each of these gets in the package. list: [{ key, n, x (the item), at (its key's content), fixed: why
// its picks cannot be changed | '', users: the package's own instruments take the number }]; have(n) ->
// the content of the package's n | null; find(content) -> its numbers there; stay: numbers the song
// keeps a definition of; free(taken) -> a number. -> Map(entry -> { to, put } | { why }).
function allot(list, { have, find, stay, avoid, free }) {
  const left = new Map();
  for (;;) {
    const kept = new Set([...stay, ...[...left.keys()].map((e) => e.n)]), made = new Map(), put = new Map(), wait = [], before = left.size;
    const content = (n) => put.get(n) ?? have(n), change = (e, to) => made.set(e, { to, put: false });
    for (const e of list) {
      if (left.has(e)) continue;
      const own = have(e.n);
      if (own === e.at) { change(e, e.n); continue; }
      const alike = find(e.at).find((n) => !kept.has(n));
      if (own === null && !avoid.has(e.n) && (alike === undefined || e.fixed || e.users)) { put.set(e.n, e.at); made.set(e, { to: e.n, put: true }); }
      else if (e.users) left.set(e, 'users');
      else if (e.fixed) left.set(e, e.fixed);
      else if (alike !== undefined) change(e, alike);
      else wait.push(e);
    }
    for (const e of wait) {
      const alike = [...put].find(([, at]) => at === e.at)?.[0];
      if (alike !== undefined) { change(e, alike); continue; }
      const taken = new Set([...kept, ...avoid, ...wait.map((x) => x.n)]), n = free((k) => content(k) !== null || taken.has(k)) ?? free((k) => content(k) !== null || kept.has(k) || avoid.has(k));
      if (n === undefined) { left.set(e, 'full'); continue; }
      put.set(n, e.at); made.set(e, { to: n, put: true });
    }
    if (left.size === before) return new Map([...made, ...[...left].map(([e, why]) => [e, { why }])]);
  }
}

// The song's own definitions into the package. tables: 'all' or a Set of "VE3", voices and waves: 'all' or
// a Set of numbers (null: none; 'all' of the waves are those with files of their own); the tables that the
// commands of a wave take go with it. file: the package's name for the tag of a song without one, whose
// #opl3voice files (getFile(name) -> Uint8Array | null) then go into it too, unless keepFiles.
// avoid: numbers of OPL voices not to use (other songs take YM2608 voices by them).
// -> { text, pack: another one, tables: [{ key, to, put }], voices: [{ n, to, put }] (to null: a file's voice that found no
// place, now one of the song), waves: [n], picks: how many places have another number now, left: [{ what: '?VE3' | '@5' |
// '#opl4wav 5', why }], missing: [file of #opl3voice], tagged: whether the tag is new }. why:
//   pick   a place takes it with a number that a macro makes
//   macro  a macro that OP3 rows and others call takes it
//   users  instruments of the package take the package's own of this number
//   full   no number is free
//   bad    it is not right, or defined twice
//   file   a file is missing, or not one this can read
//   pack   it is the package's already
//   named  another line of the song takes the package's own of this number
//   table  its commands take a table that stays in the song
export function moveToPack(text, pack, { tables = null, voices = null, waves = null, file = 'waves.o4w', getFile = () => null, keepFiles = false, avoid = new Set(), decode = same } = {}) {
  let { rows, ends } = split(text);
  const out = copyPack(pack), left = [], tags = wavTags(rows.join('\n')), wants = (which, x) => which === 'all' || !!which?.has(x);
  const ownTables = songTables(rows), ownVoices = parseVoices(rows.join('\n')), tagged = !rows.some((l) => TAG.test(l));
  // The waves first: what they take goes along.
  const inst = new Map(), along = new Set(), before = (n) => pack.instruments.get(n) || null;
  for (const n of new Set(tags.map((x) => x.n))) {
    if (!wants(waves, n)) continue;
    const mine = tags.filter((x) => x.n === n), theirs = mine.every((x) => x.pack !== undefined);
    // (a line of the package's own instrument n: its commands go into it)
    if (theirs && !(mine.length === 1 && mine[0].pack === n && mine[0].block && mine[0].base === null && mine[0].lo === null)) { if (waves !== 'all') left.push({ what: `#opl4wav ${n}`, why: 'pack' }); continue; }
    // (a line that stays takes the package's own instrument of this number)
    if (!theirs && pack.instruments.has(n) && tags.some((x) => x.pack === n && x.n !== n)) { left.push({ what: `#opl4wav ${n}`, why: 'named' }); continue; }
    const made = instrumentForPack(tags, n, getFile, before);
    if (!made || !(n >= 1 && n <= PACK_SLOTS)) { left.push({ what: `#opl4wav ${n}`, why: 'file' }); continue; }
    const own = theirs ? made.commands : '', commands = [own, decode(keptBlock(mine).slice(1, -1))].filter(Boolean).join(/[;\n]/.test(own) ? '\n' : ' ');
    inst.set(n, { ...made, name: decode(made.name), commands });
    for (const p of picksIn(commands)) if (p.n !== null) along.add(p.kind + p.n);
  }
  // The tables.
  const count = (list, n) => list.filter((x) => x === n).length, keys = ownTables.map((x) => x.kind + x.n), open = openKinds(rows), map = new Map(), gone = [], result = { tables: [], voices: [] };
  for (const kind of ['VE', 'KE', 'PE', 'KT']) {
    // (a ?KT of the MSX's rows stays, and keeps its number)
    const list = [], stay = new Set(rows.flatMap((l) => { const m = /^\?(VE|KE|PE|KT)[ \t]*(\d+)[^{};]*=[ \t]*\{/.exec(l); return m && m[1] === kind && !keys.includes(kind + +m[2]) ? [+m[2]] : []; }));
    for (const d of ownTables.filter((x) => x.kind === kind)) {
      const key = kind + d.n, asked = wants(tables, key);
      if (!asked && !along.has(key)) { stay.add(d.n); continue; }
      if (!d.item || count(keys, key) > 1) { stay.add(d.n); if (!left.some((x) => x.what === `?${key}`)) left.push({ what: `?${key}`, why: 'bad' }); continue; }
      const last = rows[d.endRow - 1], close = d.def.stop - (d.def.src.lastIndexOf('\n') + 1);
      const item = { ...d.item, text: decode(d.item.text), name: d.item.name || decode(lastComment(last, close + 1)).slice(0, 32) };
      list.push({ n: d.n, d, x: item, at: tableKey(d.item), fixed: open.has(kind) ? 'pick' : '', users: tableUsers(pack, kind, d.n).some((n) => !inst.has(n)) });
    }
    const there = [...pack.tables.values()].filter((x) => x.kind === kind).map((x) => [x.n, tableKey(x)]);
    const plan = allot(list, { stay, avoid: new Set(), have: (n) => there.find(([k]) => k === n)?.[1] ?? null, find: (at) => there.filter(([, a]) => a === at).map(([n]) => n),
      free: (taken) => { for (let n = 0; n <= PACK_TOP; n++) if (!taken(n)) return n; } });
    for (const [e, { to, put, why }] of plan) {
      const key = kind + e.n;
      if (why) { left.push({ what: `?${key}`, why }); continue; }
      if (put) out.tables.set(kind + to, { ...e.x, kind, n: to });
      map.set(key, to); gone.push([e.d.row, e.d.endRow]);
      result.tables.push({ key, to: kind + to, put });
    }
  }
  // The OPL voices: the song's, and those of its files.
  const taken = op3Voices(rows), brace = new Set([...rows.join('\n').matchAll(/^[ \t]*@(\d+)[ \t]*:[ \t]*\{/gm)].map((m) => +m[1])), opl = new Set(ownVoices.list.map((x) => x.n));
  const files = tagged && !keepFiles ? voiceFiles(rows.join('\n'), getFile, decode) : { rows: [], list: [], missing: [] }, list = [], stay = new Set([...brace].filter((n) => !opl.has(n))), add = [];
  const fixed = (n) => (taken.open ? 'pick' : taken.shared.has(n) ? 'macro' : '');
  for (const x of ownVoices.list) {
    if (!wants(voices, x.n)) { stay.add(x.n); continue; }
    if (count(ownVoices.list.map((y) => y.n), x.n) > 1 || x.n > PACK_TOP) { stay.add(x.n); if (!left.some((y) => y.what === `@${x.n}`)) left.push({ what: `@${x.n}`, why: 'bad' }); continue; }
    list.push({ n: x.n, d: x, x: voiceOf(rows, x, decode), at: oplVoiceKey(x.voice), fixed: fixed(x.n), users: false });
  }
  for (const x of files.list) if (x.n >= 0 && x.n < 256 && !brace.has(x.n) && !list.some((y) => y.n === x.n)) list.push({ n: x.n, d: null, x: x.item, at: oplVoiceKey(voiceDef(x.item)), fixed: fixed(x.n), users: false });
  const mine = new Set(list.map((x) => x.n)), others = new Set([...avoid, ...[...taken.picks.map((p) => p.n), ...taken.shared].filter((n) => !mine.has(n) && !pack.voices.has(n))]);
  const known = [...pack.voices.values()].map((x) => { const v = voiceDef(x); return [x.n, v ? oplVoiceKey(v) : '?']; }), numbers = new Map();
  const plan = allot(list, { stay, avoid: others, have: (n) => known.find(([k]) => k === n)?.[1] ?? null, find: (at) => known.filter(([, a]) => a === at).map(([n]) => n),
    free: (no) => { for (let n = 1; n <= PACK_TOP + 1; n++) if (!no(n & PACK_TOP)) return n & PACK_TOP; } });
  for (const [e, { to, put, why }] of plan) {
    // (a file's voice that finds no place in it is written in the song: its file is read no more)
    if (why && !e.d) { add.push(e.x); result.voices.push({ n: e.n, to: null, put: false }); continue; }
    if (why) { left.push({ what: `@${e.n}`, why }); continue; }
    if (put) out.voices.set(to, { ...e.x, n: to });
    numbers.set(e.n, to);
    if (e.d) gone.push([e.d.line, e.d.endLine]);
    result.voices.push({ n: e.n, to, put });
  }
  // The song: other numbers where it takes them, and the definitions gone.
  const picks = [...songPicks(rows).filter((p) => (map.get(p.kind + p.n) ?? p.n) !== p.n).map((p) => ({ ...p, to: map.get(p.kind + p.n) })),
    ...taken.picks.filter((p) => (numbers.get(p.n) ?? p.n) !== p.n).map((p) => ({ ...p, to: numbers.get(p.n) }))];
  rows = renumberLines(rows, picks, (p) => p.to);
  const drop = new Set(), put = new Map(), moved = [], now = wavTags(rows.join('\n'));
  for (const [n, x] of inst) {
    const own = tags.filter((y) => y.n === n), needs = picksIn(x.commands).filter((p) => p.n !== null).map((p) => p.kind + p.n);
    // (a table that stays in the song is not the package's: the commands stay with it, on a line of the song)
    const stays = needs.some((k) => keys.includes(k) && !map.has(k));
    if (stays && own[0].pack !== undefined) { left.push({ what: `#opl4wav ${n}`, why: 'table' }); continue; }
    out.instruments.set(n, { ...x, commands: stays ? '' : renumberText(x.commands, (p) => map.get(p.kind + p.n) ?? p.n) });
    own.forEach((y, i) => { if (stays && !i) put.set(y.line, wavTagLine(n, y.name, `@${n}`, 100, null, null, null, keptBlock(now.filter((z) => z.n === n)))); else drop.add(y.line); });
    moved.push(n);
  }
  for (const [a, b] of gone.sort((x, y) => x[0] - y[0])) { for (let r = a; r <= b; r++) drop.add(r); if (rows[b] === '' && (a === 1 || rows[a - 2] === '' || drop.has(a - 1))) drop.add(b + 1); }
  for (const r of files.rows) if (!files.missing.length) drop.add(r);
  const some = result.tables.length + result.voices.length + moved.length > 0;
  let at = 0;
  if (tagged && some && moved.length) at = tags.find((x) => moved.includes(x.n)).line - 1;
  else if (tagged && some) while (at < rows.length && /^#/.test(rows[at]) && !/^#[ \t]*\*/.test(rows[at])) at++;
  const text2 = [], put2 = (l, r) => text2.push(l + (ends[Math.min(r, ends.length - 1)] || (ends[0] ?? '')));
  rows.forEach((l, i) => {
    if (tagged && some && i === at) put2(`#opl4wavs ${file}`, i);
    if (put.has(i + 1)) put2(put.get(i + 1), i); else if (!drop.has(i + 1)) text2.push(l + ends[i]);
  });
  if (tagged && some && at >= rows.length) put2(`#opl4wavs ${file}`, 0);
  let made = text2.join('\n');
  if (add.length) made += (made.endsWith('\n') ? '' : '\n') + add.flatMap((x) => formatVoice(x.n, { ...voiceDef(x), name: decode === same ? x.name : x.name.replace(/[^ -~]/g, '') })).join('\n') + '\n';
  return { text: some ? made : String(text), pack: out, ...result, waves: moved, picks: picks.length, left, missing: files.missing, tagged: tagged && some };
}

// ---------------------------------------------------------------- out of the package

// The rows of a package's table and voice in a song.
export const tableLines = (x) => { const rows = tableRows(x); return x.name ? [...rows.slice(0, -1), `${rows.at(-1)} ; ${x.name}`] : rows; };
// All that the song's package holds becomes the song's own: #opl4wav lines with files (fileFor(n, inst, ext,
// bytes, sample | null) -> the name to use), tables and voices. A line that takes one sample of the
// package (with a base note or a range) stays, and with it #opl4wavs.
// So does one with a table or a voice of a number that only a song with #opl4wavs has.
// -> { text, files: [{ name, bytes }], left: [n], tables, voices: how many }
export function moveFromPack(text, pack, fileFor, { encode = same } = {}) {
  const { rows, ends } = split(text), tags = wavTags(rows.join('\n')), files = [], left = [], put = new Map(), own = new Set(tags.map((t) => t.n));
  const write = (n, inst, block = '') => {
    const inside = [encode((inst.commands || '').replace(/;[^\n]*/g, '').replace(/\s+/g, ' ').trim()), block.replace(/^\{|\}$/g, '').trim()].filter(Boolean).join(' ');
    const made = instrumentLines(n, { ...inst, commands: '' }, (ext, bytes, sample) => fileFor(n, inst, ext, bytes, sample), { block: inside ? `{${inside}}` : '' });
    for (const f of made.files) if (!files.some((x) => x.name === f.name)) files.push(f);
    return made.lines;
  };
  for (const t of tags) {
    if (t.error || t.pack === undefined) continue;
    const inst = pack.instruments.get(t.pack);
    if (!inst || t.base !== null || t.lo !== null) { left.push(t.n); continue; }
    put.set(t.line, write(t.n, { ...inst, name: t.name || inst.name, volume: (t.volume * (inst.volume ?? 100)) / 100 }, t.block));
  }
  const rest = [...pack.instruments].filter(([n, inst]) => !own.has(n) && inst.samples.length).flatMap(([n, inst]) => write(n, inst));
  // (a ?KT the MSX's rows take, or one the song defines, is not the package's)
  const have = new Set([...rows.join('\n').matchAll(/^\?(VE|KE|PE|KT)[ \t]*(\d+)[^\n{=]*=/gm)].map((m) => m[1] + +m[2])), spoken = new Set([...rows.join('\n').matchAll(/^[ \t]*@(\d+)[ \t]*:[ \t]*\{/gm)].map((m) => +m[1]));
  const tables = [...pack.tables.values()].filter((x) => !have.has(x.kind + x.n)), voices = [...pack.voices.values()].filter((x) => !spoken.has(x.n));
  const items = [...tables.flatMap((x) => encode(tableLines(x).join('\n')).split('\n')), ...voices.flatMap((x) => encode(voiceLines(x).join('\n')).split('\n'))], out = [];
  const stays = left.length > 0 || tables.some((x) => x.n > tableTop(x.kind)) || voices.some((x) => x.n > tableTop('@')) || [...have].some((k) => +k.slice(2) > tableTop(k.slice(0, 2))) || [...spoken].some((n) => n > tableTop('@'));
  rows.forEach((l, i) => {
    if (TAG.test(l)) { out.push(...[...rest, ...items].map((x) => x + ends[i])); if (stays) out.push(l + ends[i]); }
    else if (put.has(i + 1)) out.push(...put.get(i + 1).map((x) => x + ends[i]));
    // (its files are not read in a song with a package; without one they would be again)
    else if (!VOICE_TAG.test(l) || stays) out.push(l + ends[i]);
  });
  return { text: out.join('\n'), files, left, tables: tables.length, voices: voices.length };
}
// A package's voice as a song has it: its own rows, with the name.
export function voiceLines(x) {
  const text = x.text.replace(/\r\n?/g, '\n').replace(/\s+$/, ''), name = (x.name || '').replace(/"/g, '');
  return `@${x.n}:{${text}${name ? `${/;[^\n]*$/.test(text) ? '\n' : ''}, "${name}"` : ''}${/;[^\n]*$/.test(text) && !name ? '\n' : ''}}`.split('\n');
}

// ---------------------------------------------------------------- the same song

// Whether two .mub play the same: 'bytes' the same file; or, for stream MUBs of the OPL4, 'tags' all but the song's
// tags, which are in it as text with its #opl4wav lines (other numbers, or none), or 'play' the same writes at the
// same ticks, each wave chosen standing for the same sound (a wave gets its number when it is first played, and one of
// a line's own file may have another). '': they play another way.
export function sameMub(a, b) {
  const equal = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  if (equal(a, b)) return 'bytes';
  const x = blocks(a), y = blocks(b);
  if (!x || !y) return '';
  if (x.every((v, i) => equal(v, y[i]))) return 'tags';
  const p = played(a), q = played(b);
  return p && q && equal(p, q) ? 'play' : '';
}
// The song's own passes, where a stream MUB has them (docs/OPL4_STREAM_MUB.TXT 2.1): how long it plays goes by them.
const passes = (d) => ((d[0x37] & 1) && (d[8] & 1) ? d.subarray(0x40, 0x48) : d.subarray(0, 0));
// What a stream MUB is made of besides its tags: header fields, stream, samples and ADPCM.
function blocks(d) {
  if (!/^msPs01/.test(String.fromCharCode(...d.subarray(0, 8)))) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), part = (at) => d.subarray(v.getUint32(at, true), v.getUint32(at, true) + v.getUint32(at + 4, true));
  return [d.subarray(0, 0x18), d.subarray(0x30, 0x38), passes(d), part(0x18), part(0x20), d[7] === 0x32 ? part(0x38) : d.subarray(0, 0)];
}
function played(d) {
  if (!/^msPs01/.test(String.fromCharCode(...d.subarray(0, 8)))) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), at = v.getUint32(0x18, true), s = d.subarray(at, at + v.getUint32(0x1c, true)), wavesAt = v.getUint32(0x20, true), sounds = new Map();
  const wave = (n) => {
    if (sounds.has(n)) return sounds.get(n);
    const h = d.subarray(wavesAt + (n - 384) * 12, wavesAt + (n - 384) * 12 + 12), form = h[0] >> 6, from = ((h[0] & 0x3f) << 16) | (h[1] << 8) | h[2], last = ((h[5] << 8) | h[6]) ^ 0xffff;
    const size = form === 0 ? last + 1 : form === 2 ? (last + 1) * 2 : ((last + 2) >> 1) * 3, body = d.subarray(wavesAt + from - 0x200000, wavesAt + from - 0x200000 + size);
    let k = 0x811c9dc5, q = 0;
    for (const z of body) { k = Math.imul(k ^ z, 0x01000193); q = (Math.imul(q, 31) + z) | 0; }
    const id = `w${form}.${h.subarray(3, 12).join('.')}.${size}.${k}.${q}`;
    sounds.set(n, id);
    return id;
  };
  const rom = d[7] === 0x32 ? v.getUint32(0x38, true) : 0, out = [[...d.subarray(8, 0x14)].join('.'), [...passes(d)].join('.'), rom ? [...d.subarray(rom, rom + v.getUint32(0x3c, true))].join('.') : ''], high = new Array(24).fill(0), now = new Array(24).fill(''), stack = [];
  let pos = 0, tick = 0;
  const write = (p, r, x) => {
    if (p === 2 && r >= 0x20 && r <= 0x37) high[r - 0x20] = x & 1;
    if (p === 2 && r >= 8 && r <= 0x1f) {
      const w = high[r - 8] && x >= 0x80 ? wave(256 + x) : `r${high[r - 8]}.${x}`;
      // (two waves of one sound may be one in the other)
      if (w[0] === 'w' && w === now[r - 8]) return;
      now[r - 8] = w; out.push(`${tick}:${r}=${w}`); return;
    }
    out.push(`${tick}:${p}.${r}=${x}`);
  };
  while (pos < s.length && out.length < 2e7) {
    const c = s[pos];
    if (c < 0xe0) { const k = (c & 15) + 1; for (let i = 0; i < k; i++) write(c >> 4, s[pos + 1 + 2 * i], s[pos + 2 + 2 * i]); pos += 1 + 2 * k; }
    else if (c <= 0xf0) {
      if (c === 0xf0) { tick += s[pos + 1] + 1; pos += 2; } else { tick += c - 0xdf; pos += 1; }
      while (stack.length) { if (--stack.at(-1)[1]) break; pos = stack.pop()[0]; }
    } else if (c === 0xf1) { stack.push([pos + 5, s[pos + 4] + 1]); pos = s[pos + 1] * 16384 + s[pos + 2] + 256 * s[pos + 3]; }
    else if (c === 0xf2 || c === 0xf3) { out.push(`${tick}:end${c}`); return out; }
    else if (c === 0xf4) { out.push(`${tick}:t${s[pos + 1]}.${s[pos + 2]}`); pos += 3; }
    else if (c === 0xf5) pos = (Math.floor(pos / 16384) + 1) * 16384;
    else if (c === 0xf6) { out.push(`${tick}:n${s[pos + 1]}`); pos += 2; }
    else if (c === 0xf7) { out.push(`${tick}:m${s[pos + 1]}`); pos += 2; }
    else return null;
  }
  return out;
}
