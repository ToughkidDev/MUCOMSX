// The box that explains the word under the mouse, or the word the text caret rests on
// (mml-tips.js has the words). It is over the page, by the word:
//   mouse   a moment after the pointer stops on a word; goes when the pointer leaves the word
//           and the box
//   caret   a moment after the caret stops (longer after typing); goes when the caret moves on, on Esc,
//           on a scroll
// It is above the line where there is room, so that the text under it and the previews there (#wave)
// stay visible.
// opts: { panes (.code), t(key), lang(), lines(), timing(), on() (switched on, text in view), busy() (the
//   suggestion list is open), point(row, index, pane) -> { x, y, lh } in the pane's text area,
//   expand(text), measure (a canvas context), avoid() -> elements not to cover, onOpen(target) }
import { tipAt } from './mml-tips.js';

const MOUSE = 350, MOVE = 450, TYPE = 1300, LEAVE = 180;

export class TipBox {
  constructor(root, opts) {
    Object.assign(this, { root, opts, tip: null, by: '', timers: {}, bye: 0, skip: null, wait: MOVE });
    root.className = 'mml-tip';
    root.setAttribute('role', 'tooltip');
    root.innerHTML = '<p class="tip-head"><button type="button" class="tip-open" tabindex="-1">📖</button><b></b> <span></span></p><p class="tip-form"></p><p class="tip-text"></p><p class="tip-value"></p>';
    root.hidden = true;
    this.$ = (s) => root.querySelector(s);
    const open = this.$('.tip-open');
    open.addEventListener('pointerdown', (e) => e.preventDefault());       // (the caret stays in the text)
    open.addEventListener('click', () => { const { target } = this.tip || {}; this.hide(); if (target) opts.onOpen(target); });
    root.addEventListener('pointerenter', () => clearTimeout(this.bye));
    root.addEventListener('pointerleave', () => { if (this.by === 'mouse') this.leave(); });
    for (const p of opts.panes) {
      p.code.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.hover(p, e); });
      p.code.addEventListener('pointerleave', () => { this.word = null; if (this.by === 'mouse') this.leave(); else this.stop('mouse'); });
      p.code.addEventListener('pointerdown', () => { this.word = null; this.hide(); });
      p.code.addEventListener('scroll', () => { this.word = null; this.hide(); });
      p.code.addEventListener('blur', () => { if (this.by === 'caret') this.hide(); this.stop('caret'); });
    }
    window.addEventListener('resize', () => this.hide());
  }

  // ---------- the mouse ----------
  // The place of the text under the pointer: { row, col } (col as mml-tips.js takes it), or null.
  placeAt(p, e) {
    const { lines, expand, measure, point, avoid } = this.opts, box = p.code.getBoundingClientRect();
    if (avoid().some((el) => { const r = el && !el.hidden && el.offsetParent && el.getBoundingClientRect(); return r && r.left <= e.clientX && e.clientX < r.right && r.top <= e.clientY && e.clientY < r.bottom; })) return null;
    const zero = point(1, 0, p), x = e.clientX - box.left, y = e.clientY - box.top;
    const row = Math.floor((y - zero.y) / zero.lh) + 1, line = lines()[row - 1];
    if (row < 1 || line === undefined || x < zero.x || x > p.code.clientWidth || y > p.code.clientHeight) return null;
    const upTo = (n) => zero.x + measure.measureText(expand(line.slice(0, n))).width;
    if (x >= upTo(line.length)) return null;
    let lo = 0, hi = line.length;                     // the character the pointer is over: upTo(lo) <= x < upTo(lo + 1)
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (upTo(mid) <= x) lo = mid; else hi = mid; }
    return line[lo].trim() ? { row, col: lo + 1 } : null;
  }
  hover(p, e) {
    const at = this.opts.on() && !e.buttons ? this.placeAt(p, e) : null, key = at && `${at.row}:${at.col}`;
    if (key === this.word && (key || !this.tip)) return;
    this.word = key;
    if (this.by === 'mouse' && at && this.tip.row === at.row && this.tip.a < at.col && at.col <= this.tip.b && !this.tip.value) { clearTimeout(this.bye); return; }
    if (!at) { this.stop('mouse'); if (this.by === 'mouse') this.leave(); return; }
    this.later('mouse', () => {
      const tip = this.find(at.row, at.col);
      if (tip) this.show(tip, 'mouse', p); else if (this.by === 'mouse') this.hide();
    }, this.by === 'mouse' ? 120 : MOUSE);
  }
  leave() { clearTimeout(this.bye); this.bye = setTimeout(() => { if (this.by === 'mouse') this.hide(); }, LEAVE); }

  // ---------- the caret ----------
  typed() { this.wait = TYPE; this.skip = null; if (this.by) this.hide(); }
  // The caret of pane p is at row, col now (called whenever it may have moved).
  caret(p, row, col) {
    const key = `${row}:${col}`;
    if (this.by === 'caret' && this.at === key && this.pane === p) return;
    if (this.skip && this.skip.row === row && this.skip.a < col && col <= this.skip.b) return;       // (closed with Esc: not on this word)
    this.skip = null;
    if (this.by === 'caret') this.hide();
    this.at = key;
    const { code } = p;
    this.later('caret', () => {
      this.wait = MOVE;
      if (this.by === 'mouse' || !this.opts.on() || this.opts.busy() || document.activeElement !== code || code.selectionStart !== code.selectionEnd) return;
      const tip = this.find(row, col);
      if (tip) this.show(tip, 'caret', p);
    }, this.wait);
  }
  // Esc: true when it closed the caret's box.
  close() {
    if (!this.tip) return false;
    if (this.by === 'caret') this.skip = this.tip;
    this.hide();
    return true;
  }

  // ---------- both ----------
  later(by, act, ms) { this.stop(by); this.timers[by] = setTimeout(act, ms); }
  stop(by) { clearTimeout(this.timers[by]); }
  find(row, col) {
    const { lines, lang, timing } = this.opts;
    try { return tipAt(lines(), row, col, lang(), timing); } catch (err) { console.warn('tip', err); return null; }
  }
  hide() {
    this.stop('mouse'); this.stop('caret'); clearTimeout(this.bye);
    this.root.hidden = true;
    this.tip = null; this.by = '';
  }
  show(tip, by, p) {
    clearTimeout(this.bye);
    Object.assign(this, { tip, by, pane: p });
    const { root, opts } = this, line = opts.lines()[tip.row - 1] ?? '', word = line.slice(tip.a, tip.b).trim();
    this.$('b').textContent = word.length > 42 ? word.slice(0, 40) + '…' : word;
    this.$('.tip-head span').textContent = tip.title;
    this.$('.tip-form').textContent = tip.form && tip.form !== word ? tip.form : '';
    this.$('.tip-text').textContent = tip.text;
    this.$('.tip-value').textContent = tip.value;
    const open = this.$('.tip-open');
    open.hidden = !tip.target;
    open.title = opts.t('tipOpen');
    open.setAttribute('aria-label', opts.t('tipOpen'));
    root.classList.toggle('by-caret', by === 'caret');
    root.hidden = false;
    this.place(tip, p);
  }
  place({ row, a }, p) {
    const { root, opts } = this, area = p.code.getBoundingClientRect(), at = opts.point(row, a, p), lh = at.lh;
    const w = root.offsetWidth, h = root.offsetHeight, W = innerWidth, H = innerHeight;
    const top = area.top + at.y;
    if (top + lh < area.top || top > area.bottom) { this.hide(); return; }
    const x = Math.max(4, Math.min(Math.max(area.left, area.left + at.x), W - w - 4));
    const avoid = opts.avoid().filter((el) => el && !el.hidden && el.offsetParent).map((el) => el.getBoundingClientRect());
    const hits = (l, t) => avoid.some((r) => l < r.right && l + w > r.left && t < r.bottom && t + h > r.top);
    const above = [x, top - h - 4], below = [x, top + lh + 4];
    const list = [above, below];
    // Else beside, below or above what is in the way.
    for (const r of avoid) list.push([r.right + 4, r.top], [r.left - w - 4, r.top], [x, r.bottom + 4], [x, r.top - h - 4]);
    const fits = ([l, t]) => l >= 2 && l + w <= W - 2 && t >= 2 && t + h <= H - 2;
    const best = list.find((c) => fits(c) && !hits(...c) && (c[1] >= top + lh || c[1] + h <= top || c[0] > area.left + at.x + 60 || c[0] + w < area.left + at.x)) || list.find(fits) || [x, Math.max(2, Math.min(below[1], H - h - 2))];
    root.style.left = `${Math.round(best[0])}px`;
    root.style.top = `${Math.round(best[1])}px`;
  }
}
