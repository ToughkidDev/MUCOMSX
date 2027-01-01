// Tracker, View: MML. The MML the song plays now, a line for each part that plays: the row of the text it is in
// (its number, the part, the row's commands in colours), with the note it plays on yellow and a rest on blue.
//   which      a part with no note in the song has no line, and neither has one that has ended while others play.
//              Stopped, every part with notes is there, at the place the song stopped or the caret is at
//   macros     a note in a macro is shown where the part's row calls it (*n), as in the text's play positions
//   layout     numbers, part names and the rows' text each start in a column of their own; a thin line between the
//              chips. All lines have one size of text, about the editor's up to twice that, as the pane has room for;
//              a row too long for it moves sideways under its part's name, to keep the place that plays in sight
//   head       the song's title, the bar and beat of its longest part, and the bars as a row of marks
//   keys       stopped: ← → a beat (with Shift a bar), Home the start; a click on a note shows it in the text

import { highlightLine, PART_LINE, OPL4_LINE } from './editor-assist.js';
import { readRow } from './mml-macro.js';

const MARKS = 64;            // the most marks of bars there are (then each is for more bars than one)
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Columns a text takes: a Japanese or Korean character (in a 'memo') has two.
const columns = (s) => [...s].reduce((n, c) => n + (c.codePointAt(0) > 0x2e7f && !(c >= '\uff61' && c <= '\uff9f') ? 2 : 1), 0);

// A row as it is shown: where its text begins after the part's name and blanks, and the text without its comment.
export function rowText(line) {
  const own = OPL4_LINE.exec(line), part = own ? own[0] : PART_LINE.exec(line)?.[0] ?? '';
  const from = part.length + /^[ \t]*/.exec(line.slice(part.length))[0].length, body = line.slice(from);
  return { from, text: body.slice(0, readRow(body).end).trimEnd() };
}

// The event of a track at a tick of the song: { index, ended }. A part that is past its end goes round from its L.
export function eventAt(track, tick) {
  const evs = track.events, loops = track.loopTick !== null && track.loopTick !== undefined && track.end > track.loopTick;
  if (tick >= track.end && loops) tick = track.loopTick + ((tick - track.end) % (track.end - track.loopTick));
  let lo = 0, hi = evs.length - 1, index = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (evs[mid].tick <= tick) { index = mid; lo = mid + 1; } else hi = mid - 1; }
  return { index, ended: tick >= track.end };
}

export class MmlView {
  // opts: t(key, …args); colors(name), chip(name): a part's colour and chip; reveal(src): show a place in the text.
  constructor(root, opts) {
    this.root = root;
    this.o = opts;
    this.tracks = [];        // of the song, with notes: { track, k (its number in the tracker) }
    this.lines = [];
    this.tick = 0;           // the place shown while stopped
    this.playing = false;
    this.fontSize = 13;
    this.rows = new Map();   // track number -> its line on the page: { el, num, body, code, row, mark, … }
    root.innerHTML = '<div class="tm-head"><b class="tm-title"></b><span class="tm-where"></span></div><div class="tm-bars" aria-hidden="true"></div>'
      + `<div class="tm-rows"></div><div class="tm-foot"><span>${opts.t('trkMmlColumns')}</span><span><i class="tm-note">${opts.t('trkMmlNote')}</i> · <i class="tm-rest">${opts.t('trkMmlRest')}</i></span></div>`;
    const q = (s) => root.querySelector(s);
    this.title = q('.tm-title'); this.where = q('.tm-where'); this.bars = q('.tm-bars'); this.list = q('.tm-rows');
    this.list.addEventListener('click', (e) => this.click(e));
    root.addEventListener('keydown', (e) => this.key(e));
    // A row moved by hand stays there for a moment.
    for (const type of ['wheel', 'pointerdown', 'touchmove']) this.list.addEventListener(type, (e) => {
      const row = this.rowOf(e.target);
      if (row && (type !== 'wheel' || Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) row.hold = performance.now() + 2500;
    }, { passive: true });
    new ResizeObserver(() => this.layout()).observe(root);
  }

  get shown() { return !this.root.hidden; }
  get clock() { return this.tracks[0]?.track.clock || 128; }
  rowOf(el) { const k = el.closest?.('.tm-row')?.dataset.k; return k === undefined ? null : this.rows.get(+k); }

  // tracks: of the tracker (mml-timeline.js); text: null for a playing file, which has no MML.
  setSong(tracks, text) {
    this.lines = text === null ? [] : text.split('\n');
    this.file = text === null;
    this.tracks = this.file ? [] : tracks.map((track, k) => ({ track, k })).filter(({ track }) => track.events.some((e) => e.kind === 'note'));
    const was = this.name;
    this.name = (/^#title[ \t]+(.*)$/im.exec(text || '')?.[1] || '').trim();
    if (this.name !== was) this.tick = 0;      // (another song)
    this.end = Math.max(0, ...this.tracks.map(({ track }) => track.end));
    this.rows.clear();
    this.list.textContent = '';
    // the length most rows that play are within, for the size of the text
    const long = [...new Set(this.tracks.flatMap(({ track }) => track.events.map((e) => (e.src.call || e.src).row)))].map((r) => columns(rowText(this.lines[r - 1] || '').text)).sort((a, b) => a - b);
    this.cols = Math.max(24, long[Math.floor((long.length - 1) * 0.9)] || 0);
    this.numCols = Math.max(2, String(this.lines.length).length);
    this.nameCols = Math.max(1, ...this.tracks.map(({ track }) => track.name.length));
    this.list.dataset.empty = this.tracks.length ? '' : this.o.t(this.file ? 'trkMmlFile' : 'trkMmlEmpty');
    this.drawBars();
    this.layout();
    if (!this.playing) this.stopped();
  }

  setFontSize(px) { this.fontSize = px; this.layout(); }

  layout() {
    if (!this.shown) return;
    const { clientWidth: W, clientHeight: H } = this.root, n = Math.max(1, this.tracks.length), base = this.fontSize;
    this.root.classList.toggle('tm-low', H < 300);           // (no room for the title and the foot)
    const room = Math.max(40, H - (H < 300 ? 40 : 128)), wide = Math.max(80, W - 64);
    const size = Math.max(10, base * 0.85, Math.min(base * 2, room / n / 1.9, wide / (this.cols + this.numCols + this.nameCols + 4) / 0.602));
    this.root.style.setProperty('--tm-size', `${Math.floor(size * 2) / 2}px`);
    this.root.style.setProperty('--tm-row', `${Math.round(Math.max(size * 1.75, Math.min(size * 2.5, room / n)))}px`);
    this.root.style.setProperty('--tm-num', `${this.numCols}ch`);
    this.root.style.setProperty('--tm-name', `${this.nameCols}ch`);
    for (const row of this.rows.values()) this.keepInSight(row, true);
  }

  // ---------- where the song is ----------
  // parts: [{ track (its number), index, tick, len, at }] the engine has come to, at the time `now` (s), with `rate`
  // clocks a second. all: the whole song plays (not some rows alone), so that a part not heard of yet is shown too.
  play(parts, now, rate, all) {
    this.playing = true;
    const heard = new Map(), live = [];
    for (const p of parts) heard.set(p.track, p);
    let lead = null;
    for (const { track, k } of this.tracks) {
      const p = heard.get(k);
      if (p && track.events[p.index]) {
        const evs = track.events, tick = p.tick + Math.max(0, now - p.at) * rate;
        let i = p.index;
        // (rests in a row are one to the engine, and so is a note with what is tied on to it)
        while (evs[i + 1] && evs[i + 1].tick <= tick && (evs[i + 1].tied || (evs[i].kind === 'rest' && evs[i + 1].kind === 'rest'))) i++;
        const ended = rate > 0 && i === evs.length - 1 && track.loopTick === null && tick > track.end + 2;
        live.push({ k, track, index: i, ended });
        if (!ended && (!lead || track.end > lead.end)) lead = { end: track.end, tick: Math.min(tick, evs[i].tick + evs[i].len) };
      } else live.push({ k, track, index: -1 });
    }
    if (!lead) return;                 // (nothing heard yet, or the song is over: what is there stays)
    this.tick = lead.tick;
    this.show(live.map((x) => (x.index >= 0 ? x : all ? { ...x, ...eventAt(x.track, lead.tick) } : { ...x, ended: true })).filter((x) => !x.ended));
    this.showWhere();
  }

  // Stopped, or another song: every part with notes, at this.tick.
  stopped(tick = this.tick) {
    this.playing = false;
    this.tick = Math.max(0, Math.min(tick, Math.max(0, this.end - 1)));
    this.show(this.tracks.map(({ track, k }) => ({ track, k, ...eventAt(track, this.tick) })));
    this.showWhere();
  }

  // ---------- the lines ----------
  show(parts) {
    if (!this.shown) return;
    this.root.classList.toggle('tm-stopped', !this.playing);
    const now = new Set(parts.map((p) => p.k));
    let changed = false;
    for (const [k, row] of this.rows) if (!now.has(k)) { row.el.remove(); this.rows.delete(k); changed = true; }
    for (const p of parts) {
      let row = this.rows.get(p.k);
      if (!row) {
        const el = document.createElement('div'), chip = this.o.chip(p.track.name);
        el.className = 'tm-row'; el.dataset.k = p.k; el.dataset.chip = chip;
        el.innerHTML = `<span class="tm-num"></span><span class="tm-part" title="${esc(chip)}">${esc(p.track.name)}</span><div class="tm-mml"><code></code></div>`;
        row = { el, num: el.children[0], body: el.children[2], code: el.querySelector('code'), key: '', hold: 0 };
        el.children[1].style.color = this.o.colors(p.track.name);
        row.body.addEventListener('scroll', () => this.edges(row), { passive: true });
        const next = [...this.rows].filter(([k]) => k > p.k).sort((a, b) => a[0] - b[0])[0];
        this.list.insertBefore(el, next?.[1].el || null);
        this.rows.set(p.k, row);
        changed = true;
      }
      this.fill(row, p);
    }
    if (changed) {
      let chip = null;
      for (const el of this.list.children) { el.classList.toggle('tm-sep', chip !== null && el.dataset.chip !== chip); chip = el.dataset.chip; }
    }
  }

  fill(row, { track, index, ended }) {
    const ev = track.events[index], at = ev.src.call || ev.src, key = `${at.row}:${at.col}:${ended ? 'over' : ev.kind}`;
    const again = row.index !== index;
    row.index = index; row.ev = ev;
    if (key !== row.key) {
      row.key = key;
      const other = row.row !== at.row;
      if (other) { row.row = at.row; row.num.textContent = at.row; Object.assign(row, rowText(this.lines[at.row - 1] || '')); row.hold = 0; }
      const a = Math.max(0, at.col - row.from), b = Math.max(a, Math.min(row.text.length, a + at.len)), part = (from, to) => highlightLine(row.text.slice(from, to), true);
      row.code.innerHTML = ended ? part(0) : `${part(0, a)}<mark class="${ev.kind === 'rest' ? 'tm-rest' : 'tm-note'}">${part(a, b)}</mark>${part(b)}`;
      row.mark = row.code.querySelector('mark');
      this.keepInSight(row, other);
      this.edges(row);
    } else if (again && row.mark && ev.kind === 'note' && !ev.tied && this.playing) {      // (the same note once more: it lights up again)
      row.mark.getAnimations?.().forEach((x) => { x.currentTime = 0; x.play(); });
    }
  }

  // The place that plays, in the part of a long row that is in sight.
  keepInSight(row, jump = false) {
    const { body, mark } = row, most = body.scrollWidth - body.clientWidth;
    if (!mark) { if (jump) body.scrollLeft = 0; return; }
    if (most <= 1 || performance.now() < row.hold) return;
    const x = mark.offsetLeft - row.code.offsetLeft, w = mark.offsetWidth, W = body.clientWidth, left = row.to ?? body.scrollLeft;
    if (!jump && x >= left + W * 0.08 && x + w <= left + W * 0.8) return;
    row.to = x + w <= W * 0.8 ? 0 : Math.min(most, Math.max(0, x - W * 0.25));
    const calm = jump || matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollTo({ left: row.to, behavior: calm ? 'auto' : 'smooth' });
  }
  // (a row that goes on beyond its sides fades out there)
  edges(row) {
    const { body } = row;
    if (performance.now() < row.hold) row.to = undefined;
    body.classList.toggle('tm-more-l', body.scrollLeft > 1);
    body.classList.toggle('tm-more-r', body.scrollLeft < body.scrollWidth - body.clientWidth - 1);
  }

  // ---------- title, bar and beat ----------
  drawBars() {
    this.title.textContent = this.name || '';
    this.total = Math.ceil(this.end / this.clock);
    this.each = Math.max(1, Math.ceil(this.total / MARKS));
    this.bars.innerHTML = Array.from({ length: Math.ceil(this.total / this.each) }, (_, i) => `<i${i && i % 8 === 0 ? ' class="tm-gap"' : ''}></i>`).join('');
    this.bar = -1;
    this.where.textContent = '';
  }
  showWhere() {
    if (!this.total) return;
    const bar = Math.min(this.total - 1, Math.floor(this.tick / this.clock)), beat = Math.floor((this.tick % this.clock) / (this.clock / 4)) + 1;
    const text = this.o.t('trkMmlWhere', String(bar + 1).padStart(String(this.total).length, '0'), this.total, beat);
    if (text !== this.where.textContent) this.where.textContent = text;
    const mark = Math.floor(bar / this.each);
    if (mark === this.bar) return;
    this.bar = mark;
    [...this.bars.children].forEach((el, i) => { el.classList.toggle('tm-done', i < mark); el.classList.toggle('tm-now', i === mark); });
  }

  // ---------- looking around ----------
  key(e) {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if ((!d && e.key !== 'Home') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (this.playing) return;
    const step = e.shiftKey ? this.clock : this.clock / 4;
    this.stopped(d ? (Math.round(this.tick / step) + d) * step : 0);
  }
  // A click: the note or rest written there (or else the one that plays) in the text.
  click(e) {
    const row = this.rowOf(e.target);
    if (!row) return;
    let at = row.ev.src.call || row.ev.src;
    const spot = document.caretPositionFromPoint?.(e.clientX, e.clientY), range = spot ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = spot?.offsetNode || range?.startContainer;
    if (node && row.code.contains(node)) {
      const before = document.createRange();
      before.setStart(row.code, 0); before.setEnd(node, spot ? spot.offset : range.startOffset);
      const col = row.from + before.toString().length, track = this.tracks.find((x) => x.k === +row.el.dataset.k).track;
      const places = track.events.map((ev) => ev.src.call || ev.src).filter((x) => x.row === row.row);
      at = places.find((x) => col > x.col && col < x.col + x.len) || places.find((x) => col >= x.col && col <= x.col + x.len) || at;
    }
    this.o.reveal({ row: at.row, col: at.col, len: at.len });
  }
}
