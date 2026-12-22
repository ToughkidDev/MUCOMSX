// Parts that compile but cannot make a sound with MUCOM88's defaults. The compiler does
// not warn about these, so the page does:
//   SSG / MSX PSG (D E F, MSXD-F)  start with a silent envelope and volume 0: they need
//                                   @ (a preset) or E (an envelope), and v; or S
//                                   (the hardware envelope)
//   SCC (SCCA-E), MSX-MUSIC drums   start at volume 0: they need v
//   (MSXG)
// Only what comes before a part's first note counts; macros (*n) are followed.

import { readMacro } from './mml-macro.js';

const PART = /^((?:MSX)?[A-K][A-K0-9]*|SCC(?:[A-E][0-9]?)+)[ \t]/;

// The parts one part line writes to: 'D', 'MSXD', 'SCCA' … (page digits ignored).
function partsOf(name) {
  if (name.startsWith('SCC')) return [...name.slice(3).replace(/[0-9]/g, '')].map((l) => 'SCC' + l);
  if (name.startsWith('MSX')) return [...name.slice(3).replace(/[0-9]/g, '')].map((l) => 'MSX' + l);
  return [...name.replace(/[0-9]/g, '')];
}

function needs(part, ssgExtend) {
  if (/^(MSX)?[DEF]$/.test(part)) return part.startsWith('MSX') || !ssgExtend ? { env: true, vol: true } : null;
  if (part.startsWith('SCC') || part === 'MSXG') return { env: false, vol: true };
  return null;
}

// Shift-JIS byte column, the way compiler messages count it.
function byteColumn(line, index) {
  let b = 0;
  for (let i = 0; i < index; i++) {
    const c = line.charCodeAt(i);
    b += c < 0x80 || (c >= 0xff61 && c <= 0xff9f) ? 1 : 2;
  }
  return b + 1;
}

// Returns [{ part, row, col, missing: ['env' | 'vol', …] }].
export function silentParts(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const ssgExtend = /^#SSGExtend[ \t]+On\b/im.test(text);
  const macros = new Map();
  for (const line of lines) {
    const m = readMacro(line);
    if (m) macros.set(m.id, m.text);
  }
  const state = new Map();   // part -> { env, vol, done, need }
  const found = [];

  // Walks MML up to the first note and returns its index (or that of the macro call that
  // plays it), or -1. Flags in st what it passed on the way.
  const walk = (s, st, depth) => {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const digit = /\d/.test(s[i + 1] || '');
      if (c === ';') break;
      if (c === '?' && /[A-Z]{2}/.test(s.slice(i + 1, i + 3))) {
        // MucoMSX chip extensions: ?EP / ?EA / ?ET shape the level, like E; on a ?XT4 track
        // the notes start ?XD effects, which set the level themselves.
        if (/^(EP|EA|ET)$/.test(s.slice(i + 1, i + 3)) || /^XT4(?!\d)/.test(s.slice(i + 1, i + 5))) st.env = true;
        i += 2;
        while (/[\d,\-$A-Fa-f]/.test(s[i + 1] || '') && !/[a-g]/.test(s[i + 1])) i++;
        continue;
      }
      if (c === '*' && digit) {
        const n = /^\d+/.exec(s.slice(i + 1))[0];
        if (depth < 8 && macros.has(n) && walk(macros.get(n), st, depth + 1) >= 0) return i;
        i += n.length;
      } else if ((c === '@' || c === 'E' || c === 'v' || c === 'S') && digit) {
        // S (hardware envelope) drives the level itself, so it stands for both.
        if (c !== 'v') st.env = true;
        if (c === 'v' || c === 'S') st.vol = true;
        while (/[\d,]/.test(s[i + 1] || '')) i++;
      } else if ((c >= 'a' && c <= 'g') || c === 'x') return i;
    }
    return -1;
  };

  lines.forEach((line, row) => {
    const m = PART.exec(line);
    if (!m) return;
    const body = line.slice(m[0].length);
    for (const part of partsOf(m[1])) {
      if (!state.has(part)) {
        const need = needs(part, ssgExtend);
        state.set(part, { env: false, vol: false, done: !need, need });
      }
      const st = state.get(part);
      if (st.done) continue;
      const at = walk(body, st, 0);
      if (at < 0) continue;
      st.done = true;
      const missing = [];
      if (st.need.env && !st.env) missing.push('env');
      if (st.need.vol && !st.vol) missing.push('vol');
      if (missing.length) found.push({ part, row: row + 1, col: byteColumn(line, m[0].length + at), missing });
    }
  });
  return found;
}

// ?WMn,rate morphs read 32 samples from wave n on with a step that grows to 31 bytes, so
// they walk through about 31 waves after n (Konami's effect). With fewer defined, the
// reading wraps to the first waves. [{ row, col, wave, have }] for each such ?WM.
export function shortMorphs(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const waves = new Set();
  for (const line of lines) {
    const m = /^[ \t]*\?WD[ \t]*(\d+)[ \t]*=/.exec(line) || /^[ \t]*\?WS[ \t]*(\d+)[ \t]*,/.exec(line) || /^[ \t]+@W(\d+)/.exec(line);
    if (m) waves.add(+m[1]);
  }
  const count = waves.size ? Math.max(...waves) + 1 : 0;
  const found = [];
  lines.forEach((line, row) => {
    if (!/^(?:SCC[A-E]|SCCS)[ \t]/.test(line)) return;
    const code = line.split(';')[0];
    for (const m of code.matchAll(/\?WM[ \t]*(\d+)[ \t]*,[ \t]*(\d+)/g)) {
      const wave = +m[1], rate = +m[2];
      if (rate > 0 && count - wave < 31) found.push({ row: row + 1, col: m.index + 1, wave, have: Math.max(0, count - wave) });
    }
  });
  return found;
}
