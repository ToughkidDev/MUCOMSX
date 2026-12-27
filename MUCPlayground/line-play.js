// Playing one line (or a few): the song is rewritten so that only those rows make sound.
//   rows before them   keep their commands (voice, volume, octave, length, tempo …) and
//                      lose their notes, rests, ties, loops and loop points, so the
//                      selected rows start with the settings they have in the song
//   the selected rows  stay as they are, except L and repeat marks without their partner
//                      (a loop that starts or ends outside the rows), which become spaces
//   rows after them    keep only the part name
// Every row stays where it is (and its columns too), so the playing position is shown on
// the editor's own text. Other lines (tags, voices, macros, waves) are kept.

import { readMacro } from './mml-macro.js';

// (The OPL4 MML rows, WAVA–WAVX, OP3A–OP3L, RHTM and ADPB with their pages, are part lines too.)
const PART = /^([ \t]*)(WAV(?:[A-X][0-9]*)+|(?:MSX)?(?:[A-V][0-9]*)+|SCC(?:[A-E][0-9]?)+)(?=[ \t])/;

// The rows of OPL4 MML.
const OWN = /^(?:WAV[A-X]|OP3[A-L]|RHTM|ADPB)/;

// The part line a row holds: { head (indent and name), name, body }, or null.
export function partLine(line) {
  const m = PART.exec(line || '');
  return m ? { head: m[0], name: m[2], body: line.slice(m[0].length) } : null;
}

// Whether a part line has anything that takes time (a note, rest or macro call).
export function playsSomething(line) {
  const p = partLine(line);
  return !!p && /[a-grx]|\*\d/.test(p.body.split(';')[0]);
}

// An "L" that is the loop point, not the last letter of a command's name (ML, yTL, ySL …):
// those follow a capital letter, which no command that could stand before a loop point ends in.
// Nor the first letter of a ? command (?LS, ?LV, ?LA, ?LD of the WAV rows).
const loopPointAt = (body, i) => body[i] === 'L' && !/[A-Z?]/.test(body[i - 1] || '');
// A hexadecimal value ($8a): its digits are not notes.
const hexAt = (body, i) => (body[i] === '$' ? /^\$[0-9a-fA-F]*/.exec(body.slice(i))[0].length : 0);

// MML without what makes sound or takes time; macro calls are expanded the same way.
// shift: what **n adds to the numbers of the macros called after it, kept for the part's next row.
// own: a row of OPL4 MML, where [| a | b |] is a text for each of the row's channels and '…' a memo.
function commandsOnly(body, macros, shift, own, depth = 0) {
  let out = '';
  let i = 0;
  const length = () => {
    if (body[i] === '%') i++;
    while (/[0-9.]/.test(body[i] || '')) i++;
  };
  while (i < body.length) {
    const c = body[i];
    if (c === ';') break;
    const hex = hexAt(body, i);
    if (hex) { out += body.slice(i, i + hex); i += hex; continue; }
    if (c === '"') {   // a voice by name (@"psg003"): its letters are not notes
      const close = body.indexOf('"', i + 1), end = close < 0 ? body.length : close + 1;
      out += body.slice(i, end); i = end; continue;
    }
    if (own && c === "'") {
      const close = body.indexOf("'", i + 1), end = close < 0 ? body.length : close + 1;
      out += body.slice(i, end); i = end; continue;
    }
    if (own && c === '[' && body[i + 1] === '|' && body.indexOf('|]', i + 2) > 0) {
      const close = body.indexOf('|]', i + 2);
      out += `[|${body.slice(i + 2, close).split('|').map((x) => ` ${commandsOnly(x, macros, shift, own, depth)} `).join('|')}|]`;
      i = close + 2; continue;
    }
    if (c === '\\' && !/^\\[ \t]*=/.test(body.slice(i))) { i++; continue; }   // an echo note (\=n,m only sets it)
    const set = c === '*' && /^\*\*(-?\d+)/.exec(body.slice(i));
    if (set) { shift.n = +set[1]; out += set[0] + ' '; i += set[0].length; continue; }
    if (/[a-grx]/.test(c)) {
      i++;
      while (/[+\-#]/.test(body[i] || '')) i++;
      length();
    } else if (c === '^') { i++; length(); }
    else if (c === '{') {
      const close = body.indexOf('}', i);
      i = close < 0 ? body.length : close + 1;
      while (body[i] === ' ' || body[i] === '\t') i++;
      length();
    } else if (c === ']') { i += /^\][ \t]*\d*/.exec(body.slice(i))[0].length; }   // with its count ("] 2" too)
    else if (c === '&' || c === '|' || c === '[' || c === '/' || loopPointAt(body, i)) i++;
    else if (c === '*' && /\d/.test(body[i + 1] || '')) {
      const n = /^\d+/.exec(body.slice(i + 1))[0];
      i += 1 + n.length;
      const id = +n + shift.n;
      if (depth < 8 && macros.has(id)) out += ' ' + commandsOnly(macros.get(id), macros, shift, own, depth + 1) + ' ';
    } else { out += c; i++; }
  }
  return out.replace(/\s+/g, ' ').trim();
}

// The song's macros by number. In a song with rows of OPL4 MML a macro runs to its closing
// brace, over several lines (Opl4Mml.cs).
function songMacros(lines) {
  const macros = new Map(), over = lines.some((l) => OWN.test(partLine(l)?.name || ''));
  lines.forEach((line, k) => {
    const m = readMacro(line);
    if (m) { macros.set(+m.id, m.text); return; }
    const head = over && /^#[ \t]*\*[ \t]*(\d+)[ \t]*\{/.exec(line);
    if (!head) return;
    let text = '', depth = 1;
    for (let at = head[0].length; k < lines.length; k++, at = 0) {
      const l = lines[k].split(';')[0];
      for (let i = at; i < l.length; i++) {
        if (l[i] === '{') depth++;
        if (l[i] === '}' && --depth === 0) { macros.set(+head[1], text + l.slice(at, i)); return; }
      }
      text += l.slice(at) + ' ';
    }
  });
  return macros;
}

// The song rewritten to play rows `from`..`to` (1-based, inclusive).
export function lineSnippet(text, from, to) {
  const lines = text.split('\n');
  const macros = songMacros(lines), shifts = new Map();   // shifts: part name -> its **n so far
  // Repeat marks in the selected rows, per part, to find the ones without a partner.
  const marks = new Map();   // part name -> [{ row, i, kind }]
  const out = lines.map((line, k) => {
    const row = k + 1;
    const p = partLine(line);
    if (!p) return line;
    if (row < from) {
      const shift = shifts.get(p.name) || { n: 0 };
      shifts.set(p.name, shift);
      const kept = commandsOnly(p.body, macros, shift, OWN.test(p.name));
      return `${p.head} ${kept}`;   // a part name needs a space after it
    }
    if (row > to) return `${p.head} `;
    const list = marks.get(p.name) || [];
    marks.set(p.name, list);
    const body = p.body;
    for (let i = 0; i < body.length && body[i] !== ';'; i++) {
      if (body[i] === '{') { const close = body.indexOf('}', i); if (close > 0) i = close; continue; }
      if (body[i] === '"') { const close = body.indexOf('"', i + 1); if (close > 0) i = close; continue; }
      if ('[]/'.includes(body[i]) || loopPointAt(body, i)) list.push({ row, i: p.head.length + i, kind: body[i] });
    }
    return line;
  });
  const blank = (row, i, n = 1) => {
    const s = out[row - 1];
    out[row - 1] = s.slice(0, i) + ' '.repeat(n) + s.slice(i + n);
  };
  for (const list of marks.values()) {
    const open = [];
    for (const m of list) {
      if (m.kind === 'L') blank(m.row, m.i);
      else if (m.kind === '[') open.push(m);
      else if (m.kind === '/') { if (!open.length) blank(m.row, m.i); }
      else if (open.length) open.pop();
      else {
        // "]n" with no "[" before it: the count goes too.
        const digits = /^\](?:[ \t]*\d+)?/.exec(out[m.row - 1].slice(m.i))[0].length;
        blank(m.row, m.i, digits);
      }
    }
    for (const m of open) blank(m.row, m.i);
  }
  return out.join('\n');
}
