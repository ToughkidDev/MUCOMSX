// The sheet of a song's macros (#*n{ … }), right of the text: every macro by its number, its text edited
// in its cell and heard there. What is written goes into the song's own definitions; the song's text stays
// the only place they are kept, so its Undo takes them back.

import { highlightLine } from './editor-assist.js';
import { faultText, macroFault, macroText, trialError } from './macro-editor.js';

const TEXT = {
  title: { en: 'Macro sheet', ko: '매크로시트', ja: 'マクロシート' },
  count: { en: (n) => `${n} macro${n === 1 ? '' : 's'}`, ko: (n) => `${n}개`, ja: (n) => `${n}個` },
  add: { en: '+ Add', ko: '+ 추가', ja: '+ 追加' }, addTip: { en: 'A new macro, with the next free number', ko: '비어 있는 다음 번호로 새 매크로를 만듭니다', ja: '空いている次の番号で新しいマクロを作ります' },
  undo: { en: 'Undo (the song\'s text)', ko: '되돌리기 (곡의 텍스트)', ja: '元に戻す（曲のテキスト）' }, redo: { en: 'Redo', ko: '다시', ja: 'やり直し' },
  find: { en: 'Number or text', ko: '번호나 내용 찾기', ja: '番号や内容を検索' },
  cols: { en: ['Number', 'Text', 'Calls'], ko: ['번호', '내용', '부름'], ja: ['番号', '内容', '呼出'] },
  close: { en: 'Close the sheet', ko: '시트 닫기', ja: 'シートを閉じる' },
  play: { en: (n) => `Hear *${n} with the settings the song has where it is called`, ko: (n) => `*${n}을(를) 부르는 자리의 음색, 음량, 옥타브로 듣습니다`, ja: (n) => `*${n}を呼び出す場所の音色、音量、オクターブで聴きます` },
  go: { en: (n) => `To the definition of *${n} in the text`, ko: (n) => `텍스트에서 *${n}의 정의로 갑니다`, ja: (n) => `テキストの*${n}の定義へ移動します` },
  uses: { en: (n) => `Called at ${n} place${n === 1 ? '' : 's'}. Click: to the next of them`, ko: (n) => `${n}곳에서 부릅니다. 클릭하면 부르는 곳을 차례로 보여 줍니다`, ja: (n) => `${n}か所で呼び出し。クリックで順に表示します` },
  full: { en: 'Open in the macro editor: the place and the range to hear can be chosen there', ko: '매크로 편집기로 엽니다. 들을 곳과 범위를 고를 수 있습니다', ja: 'マクロエディタで開きます。聴く場所と範囲を選べます' },
  del: { en: 'Delete this definition', ko: '이 정의를 지웁니다', ja: 'この定義を消します' },
  gone: { en: (n, k) => `*${n} is deleted.${k ? ` ${k} place(s) still call it.` : ''} Ctrl/⌘+Z takes it back.`, ko: (n, k) => `*${n}을(를) 지웠습니다.${k ? ` 아직 ${k}곳에서 부릅니다.` : ''} Ctrl/⌘+Z로 되돌립니다.`, ja: (n, k) => `*${n}を消しました。${k ? `まだ${k}か所で呼んでいます。` : ''}Ctrl/⌘+Zで戻せます。` },
  missing: { en: 'not defined (click to write it)', ko: '정의가 없습니다 (클릭해서 적기)', ja: '定義がありません（クリックして書く）' },
  empty: { en: '(empty)', ko: '(비어 있음)', ja: '（空）' },
  over: { en: 'not used: a later line defines this number again', ko: '쓰이지 않음: 뒤에 같은 번호의 정의가 있습니다', ja: '使われません: 後に同じ番号の定義があります' },
  none: { en: 'This song has no macros. + Add makes one: #*1{cdef} is played with *1.', ko: '이 곡에는 매크로가 없습니다. + 추가로 만듭니다. #*1{cdef}는 *1로 연주합니다.', ja: 'この曲にマクロはありません。+ 追加で作ります。#*1{cdef}は*1で演奏します。' },
  nothing: { en: 'Nothing found.', ko: '찾은 것이 없습니다.', ja: '見つかりません。' },
  help: { en: 'Click a text to edit. Enter: write and go down · Esc: cancel · Ctrl/⌘+Enter: hear it unwritten', ko: '내용을 클릭해 고칩니다. Enter: 적고 아래로 · Esc: 취소 · Ctrl/⌘+Enter: 적기 전에 듣기', ja: '内容をクリックして編集。Enter: 書いて下へ · Esc: 取消 · Ctrl/⌘+Enter: 書く前に試聴' },
  long: { en: ' · Shift+Enter: new line', ko: ' · Shift+Enter: 줄바꿈', ja: ' · Shift+Enter: 改行' },
  number: { en: 'Number of the new macro', ko: '새 매크로의 번호', ja: '新しいマクロの番号' },
  taken: { en: (n) => `*${n} is there already.`, ko: (n) => `*${n}은(는) 이미 있습니다.`, ja: (n) => `*${n}はすでにあります。` },
  badNumber: { en: 'The number is 0 to 99999.', ko: '번호는 0~99999입니다.', ja: '番号は0〜99999です。' },
  cell: { en: (n) => `Text of macro ${n}`, ko: (n) => `매크로 ${n}의 내용`, ja: (n) => `マクロ${n}の内容` },
  at: { en: (n, r, c, text) => `*${n}, line ${r}, column ${c}: ${text}`, ko: (n, r, c, text) => `*${n} ${r}행 ${c}칸: ${text}`, ja: (n, r, c, text) => `*${n} ${r}行${c}桁: ${text}` },
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const color = (body) => body.split('\n').map((l) => highlightLine(l, true)).join('\n');

// The rows of the sheet, by number: { id, n (its number), key, def, body, note (the comment after it), uses, over (a later
// definition stands, for every row that could call it), missing (called, not defined) }.
export function sheetRows(map) {
  const uses = map.uses(), seen = new Map(), out = [];
  for (const d of map.defs) {
    const k = seen.get(d.id) || 0;
    seen.set(d.id, k + 1);
    const over = !map.inForce(d);
    out.push({ id: d.id, n: d.n, key: over ? `${d.id} ${k}` : `${d.id}`, def: d, body: d.body, note: /^[ \t]*;[ \t]*(.*)/.exec(map.lines[d.endRow - 1].slice(d.end + 1))?.[1].trim() || '', uses: over ? 0 : uses.get(d.id) || 0, over });
  }
  for (const [id, n] of uses) if (!seen.has(id)) out.push({ id, n: id, key: `${id}`, def: null, body: '', note: '', uses: n, missing: true });
  return out.sort((a, b) => a.n - b.n || (a.def?.row ?? 0) - (b.def?.row ?? 0));
}

export class MacroSheet {
  // song() -> the MacroMap now; write(id, body): into the song; remove(def); hear(id, body (null: the song's),
  // failed(errors, at)) -> whether there is a place to play it at; stop(); goTo(row, col); openFull(id); undo(redo); onClose().
  constructor(root, opts) {
    Object.assign(this, { root, ...opts });
    this.cur = null; this.edit = null; this.find = ''; this.playing = null; this.here = null; this.at = null; this.want = false; this.next = new Map(); this.rows = []; this.els = new Map();
    root.addEventListener('keydown', (e) => this.key(e));
    root.addEventListener('click', (e) => this.click(e));
    // (back in the text at the same place: its macro is shown again)
    root.addEventListener('focusin', () => { this.at = null; });
    // (a button of the sheet leaves the cell being edited as it is: Listen plays what is in it)
    root.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  }
  t(key, ...args) { const e = TEXT[key], v = e[this.lang()] ?? e.en; return typeof v === 'function' ? v(...args) : v; }
  faultText(fault) { return faultText(this.lang(), fault); }
  get isOpen() { return !this.root.hidden; }
  q(s) { return this.root.querySelector(s); }

  open() { this.root.hidden = false; if (!this.list) this.build(); this.refresh(); }
  close() { if (this.edit) this.commit(); this.root.hidden = true; }
  // Another song: what was being edited belongs to the last one.
  reset() { this.edit = null; this.cur = null; this.here = null; this.at = null; this.want = false; this.next.clear(); this.say(''); }
  get dirty() { return !!this.edit && this.edit.body !== this.edit.was; }

  // From the text: on the row of the macro at its caret.
  focus() { if (this.here !== null && this.els.has(`${this.here}`)) this.choose(`${this.here}`); this.list.focus({ preventScroll: true }); }

  build() {
    const cols = this.t('cols'), btn = (act, label, tip) => `<button type="button" class="btn small" data-act="${act}" title="${esc(tip)}" aria-label="${esc(tip)}">${label}</button>`;
    this.root.innerHTML = `
      <div class="ms-bar"><b>${this.t('title')}</b> <span class="ms-count"></span>
        <button type="button" class="btn small" data-act="add" title="${esc(this.t('addTip'))}">${this.t('add')}</button>
        <span class="tool-group ms-undo">${btn('undo', '↶', this.t('undo'))}${btn('redo', '↷', this.t('redo'))}</span>
        <input type="search" class="ms-find" placeholder="${esc(this.t('find'))}" aria-label="${esc(this.t('find'))}">
        <span class="spacer"></span>${btn('close', '✕', this.t('close'))}</div>
      <div class="ms-head" aria-hidden="true"><span></span><span>${cols[0]}</span><span>${cols[1]}</span><span>${cols[2]}</span><span></span></div>
      <div class="ms-list" role="grid" tabindex="0" aria-label="${esc(this.t('title'))}"></div>
      <p class="ms-say" aria-live="polite"></p>`;
    this.list = this.q('.ms-list'); this.els.clear();
    const find = this.q('.ms-find');
    find.value = this.find;
    find.addEventListener('input', () => { this.typed = true; this.find = find.value.trim(); this.extra = null; this.refresh(); });
    this.said = ''; this.say('');
  }
  // (nothing to say: how the sheet is used)
  say(text, bad = false) {
    this.said = text;
    const p = this.q('.ms-say');
    if (!p) return;
    p.textContent = text || this.t('help') + (this.song().own ? this.t('long') : '');
    p.classList.toggle('bad', !!text && bad);
  }

  // ---------- rows ----------
  refresh() {
    if (!this.isOpen || !this.list) return;
    const map = this.song(), ed = this.edit, all = sheetRows(map);
    if (ed?.fresh) { all.push({ id: ed.id, n: ed.id, key: 'new', def: null, body: '', note: '', uses: 0, fresh: true }); all.sort((a, b) => a.n - b.n); }
    const num = /^\*?(\$?)0*([\da-f]+)$/i.exec(this.find), base = num?.[1] ? 16 : 10;
    const match = (r) => !this.find || (num && r.n.toString(base).startsWith(num[2].toLowerCase())) || r.body.includes(this.find) || r.note.toLowerCase().includes(this.find.toLowerCase());
    this.rows = all.filter((r) => match(r) || r.key === ed?.key || r.key === this.extra);
    const els = new Map(), top = this.list.scrollTop, focus = this.root.contains(document.activeElement) && document.activeElement !== this.q('.ms-find');
    const nodes = this.rows.map((r) => {
      const was = this.els.get(r.key), sig = JSON.stringify([r.body, r.note, r.uses, !!r.over, !!r.missing]);
      const el = was && (r.key === ed?.key || was.sig === sig) ? was : { sig, row: this.row(r) };
      el.row.dataset.id = r.id;
      els.set(r.key, el);
      return el.row;
    });
    this.els = els;
    if (nodes.length !== this.list.children.length || nodes.some((n, i) => this.list.children[i] !== n)) {
      // (the cell being edited stays where it is: moved, it would lose the caret)
      const keep = new Set(nodes);
      for (const c of [...this.list.children]) if (!keep.has(c)) c.remove();
      nodes.forEach((n, i) => { if (this.list.children[i] !== n) this.list.insertBefore(n, this.list.children[i] || null); });
      this.list.scrollTop = top;
    }
    if (!nodes.length) this.list.innerHTML = `<p class="ms-none">${this.t(all.length ? 'nothing' : 'none')}</p>`;
    this.q('.ms-count').textContent = this.t('count', map.defs.filter((d) => map.inForce(d)).length);
    if (this.cur !== null && !els.has(this.cur)) this.cur = null;
    if (!this.said) this.say('');
    this.mark();
    this.state(this.playing);
    if (focus && !this.root.contains(document.activeElement)) this.list.focus({ preventScroll: true });
    this.show();
  }
  row(r) {
    const el = document.createElement('div');
    el.className = `ms-row${r.over ? ' over' : ''}${r.missing ? ' missing' : ''}`;
    el.setAttribute('role', 'row');
    el.dataset.key = r.key;
    const text = r.missing ? `<i>${this.t('missing')}</i>` : r.body ? color(r.body) : `<i>${this.t('empty')}</i>`;
    el.innerHTML = `${r.over ? '<span></span>' : `<button type="button" class="ms-play" data-act="play" tabindex="-1" title="${esc(this.t('play', r.id))}">▶</button>`}
      ${r.fresh ? `<input class="ms-new" inputmode="numeric" maxlength="5" value="${r.id}" aria-label="${esc(this.t('number'))}">` : `<button type="button" class="ms-n" data-act="go" tabindex="-1" title="${esc(this.t('go', r.id))}">*${r.id}</button>`}
      <div class="ms-body" role="gridcell"><pre>${text}</pre>${r.note ? `<small>; ${esc(r.note)}</small>` : ''}${r.over ? `<small>${this.t('over')}</small>` : ''}</div>
      ${r.uses ? `<button type="button" class="ms-uses" data-act="uses" tabindex="-1" title="${esc(this.t('uses', r.uses))}">${r.uses}</button>` : '<span class="ms-uses">0</span>'}
      <span class="ms-tools">${r.over || r.fresh ? '' : `<button type="button" data-act="full" tabindex="-1" title="${esc(this.t('full'))}">✎</button>`}${r.def ? `<button type="button" data-act="del" tabindex="-1" title="${esc(this.t('del'))}">✕</button>` : ''}</span>`;
    return el;
  }
  // The row chosen, and the one of the macro at the text's caret.
  mark() {
    for (const [key, { row }] of this.els) {
      row.classList.toggle('sel', key === this.cur);
      row.classList.toggle('here', this.here !== null && key === `${this.here}`);
      row.setAttribute('aria-selected', String(key === this.cur));
    }
  }
  choose(key, scroll = true) {
    this.cur = key;
    this.mark();
    if (scroll) this.els.get(key)?.row.scrollIntoView({ block: 'nearest' });
  }
  // The macro at the caret of the text (null: none; at: where the caret is): its row is chosen and brought to
  // the middle of the list, the focus staying in the text. show: false, only marked (the sheet put the caret there).
  point(id, at, show = true) {
    if (!this.list || (this.here === id && this.at === at)) return;
    this.here = id; this.at = at; this.want = show && id !== null;
    // (one the search leaves out is shown among what it found)
    const extra = this.want && this.find ? `${id}` : null, other = this.extra !== extra;
    this.extra = extra;
    if (other && this.isOpen) this.refresh(); else { this.mark(); this.show(); }
  }
  // (a number just typed has its row at the next refresh; a cell still open is chosen until it is written)
  show() {
    const key = `${this.here}`;
    if (!this.want || !this.els.has(key)) return;
    if (!this.edit) { this.want = false; this.cur = key; this.mark(); }
    this.centre(key);
  }
  // The heights of rows never seen are guesses (content-visibility): looked at again once they are drawn.
  // Only the list scrolls, not the page.
  centre(key, tries = 4) {
    cancelAnimationFrame(this.frame);
    const row = this.els.get(key)?.row, list = this.list;
    if (!row?.isConnected) return;
    const r = row.getBoundingClientRect(), l = list.getBoundingClientRect(), gap = Math.min(32, Math.max(0, (l.height - r.height) / 2));
    if (r.top < l.top + gap || r.bottom > l.bottom - gap) list.scrollTop += r.top - l.top - Math.max(0, (list.clientHeight - r.height) / 2);
    if (tries) this.frame = requestAnimationFrame(() => this.centre(key, tries - 1));
  }
  // Which macro plays now (null: none).
  state(id) {
    this.playing = id;
    for (const { row } of this.els.values()) {
      const b = row.querySelector('.ms-play'), on = id !== null && row.dataset.id === `${id}`;
      if (b && b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.textContent = on ? '■' : '▶'; }
    }
  }

  // ---------- the cell being edited ----------
  start(key, caret = null) {
    if (this.edit?.key === key) return;
    if (this.edit && !this.commit()) return;
    const r = this.rows.find((x) => x.key === key), cell = this.els.get(key)?.row.querySelector('.ms-body');
    if (!r || r.over || !cell) return;
    this.edit = { key, id: r.id, body: r.body, was: r.body, fresh: !!r.fresh };
    this.choose(key);
    this.say('');
    cell.innerHTML = '<div class="ms-edit"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></div>';
    const text = cell.querySelector('textarea'), pre = cell.querySelector('pre'), draw = () => { pre.innerHTML = `${color(text.value)}\n`; };
    text.setAttribute('aria-label', this.t('cell', r.id));
    text.value = r.body;
    draw();
    text.addEventListener('input', () => { this.typed = true; this.edit.body = text.value; draw(); if (this.said) this.say(''); });
    // (written once the focus is where it goes; the window losing it leaves the cell open)
    const left = () => setTimeout(() => { if (this.edit?.key === key && document.hasFocus() && !this.els.get(key)?.row.contains(document.activeElement)) this.commit(false); }, 0);
    text.addEventListener('blur', left);
    const number = this.els.get(key).row.querySelector('.ms-new');
    number?.addEventListener('blur', left);
    number?.addEventListener('input', () => { this.edit.number = number.value; });
    const at = caret ?? text.value.length;
    text.focus({ preventScroll: true });
    text.setSelectionRange(at, at);
    this.els.get(key).row.scrollIntoView({ block: 'nearest' });
  }
  // Leaves the cell without writing.
  cancel() {
    const ed = this.edit;
    if (!ed) return;
    this.edit = null; this.want = false; this.els.delete(ed.key);
    if (ed.fresh) this.cur = null;
    this.say('');
    this.refresh();
  }
  // Writes the cell into the song. -> false: it cannot be, and stays open. focus: back to it then
  commit(focus = true) {
    const ed = this.edit;
    if (!ed) return true;
    const no = (why) => { this.say(why, true); if (focus) this.q('.ms-edit textarea')?.focus(); return false; };
    if (ed.fresh) {
      if (!ed.body.trim()) { this.cancel(); return true; }
      const n = (ed.number ?? `${ed.id}`).trim();
      if (!/^\d{1,5}$/.test(n)) return no(this.t('badNumber'));
      if (this.song().defs.some((d) => d.n === +n)) return no(this.t('taken', +n));
      ed.id = +n;
    }
    const own = this.song().own, fault = macroFault(ed.body, own);
    if (fault) return no(`*${ed.id}: ${this.faultText(fault)}`);
    const text = macroText(ed.body, own), changed = ed.fresh || !this.song().def(ed.id) ? !!ed.body.trim() : text !== ed.was;
    this.edit = null; this.els.delete(ed.key);
    if (changed) this.write(ed.id, ed.body);
    this.cur = `${ed.id}`;
    this.say('');
    const pointed = this.want;   // (the caret of the text went to a macro: that one is shown, not this)
    this.refresh();
    if (ed.fresh && !pointed) this.choose(this.cur);
    return true;
  }
  add() {
    if (this.edit && !this.commit()) return;
    const map = this.song(), id = Math.max(-1, ...sheetRows(map).map((r) => r.n)) + 1;
    this.find = ''; this.q('.ms-find').value = '';
    this.edit = { key: 'new', id: Math.min(id || 1, 99999), body: '', was: '', fresh: true };
    this.refresh();
    this.edit = null;
    this.start('new');
  }
  play(key) {
    const r = this.rows.find((x) => x.key === key), ed = this.edit?.key === key ? this.edit : null;
    if (!r) return;
    if (this.playing === r.id) { this.stop(); return; }
    const own = this.song().own, body = ed && ed.body !== ed.was ? ed.body : null;
    this.choose(key, false);
    if (r.missing && body === null) return;
    const fault = body === null ? '' : macroFault(body, own);
    if (fault) { this.say(`*${r.id}: ${this.faultText(fault)}`, true); return; }
    this.say('');
    this.hear(r.id, body === null ? null : macroText(body, own), (errors, at) => {
      const e = trialError(errors, at, r.id, body ?? r.body);
      if (!e) return;
      this.say(e.inside ? this.t('at', r.id, e.row, e.col, e.text) : e.text, true);
      if (e.inside && this.edit?.key === key && e.caret !== null) { const text = this.q('.ms-edit textarea'); text.focus(); text.setSelectionRange(e.caret, e.caret); }
    });
  }
  del(key) {
    const r = this.rows.find((x) => x.key === key), i = this.rows.indexOf(r);
    if (!r?.def) return;
    if (this.edit?.key === key) { this.edit = null; this.els.delete(key); } else if (this.edit && !this.commit()) return;
    // (as it is in the song now: writing another cell may have moved it)
    const def = sheetRows(this.song()).find((x) => x.key === key)?.def;
    if (!def) return;
    this.remove(def);
    this.refresh();
    this.say(this.t('gone', r.id, this.song().uses().get(r.id) || 0));
    const now = this.rows[Math.min(i, this.rows.length - 1)];
    if (now) this.choose(now.key);
    this.list.focus({ preventScroll: true });
  }

  // ---------- mouse and keys ----------
  click(e) {
    const act = e.target.closest('[data-act]')?.dataset.act, el = e.target.closest('.ms-row'), key = el?.dataset.key, r = this.rows.find((x) => x.key === key);
    if (act === 'add') this.add();
    else if (act === 'undo' || act === 'redo') this.back(act === 'redo');
    else if (act === 'close') { if (!this.edit || this.commit()) this.onClose(); }
    else if (act === 'play') this.play(key);
    else if (act === 'del') this.del(key);
    else if (act && r) {
      if (this.edit && !this.commit()) return;
      this.choose(`${r.key === 'new' ? this.cur : key}`, false);
      const map = this.song();
      if (act === 'full') { this.openFull(r.id); return; }
      const d = r.over ? r.def : map.def(r.id), places = map.places(r.id);
      if (act === 'go' && d) { this.goTo(d.row, d.col); return; }
      if (!places.length) return;
      const n = (this.next.get(r.id) ?? -1) + 1 < places.length ? (this.next.get(r.id) ?? -1) + 1 : 0;
      this.next.set(r.id, n);
      this.goTo(places[n].row, places[n].at);
    } else if (r && !this.els.get(key).row.querySelector('.ms-edit')) {
      if (r.over || !e.target.closest('.ms-body')) { if (this.edit && !this.commit()) return; this.choose(key, false); this.list.focus({ preventScroll: true }); return; }
      this.start(key, r.missing || !r.body ? null : textAt(el.querySelector('.ms-body pre'), e.clientX, e.clientY));
    }
  }
  back(redo) {
    if (this.edit) this.cancel();
    this.undo(redo);
    this.say('');
    this.refresh();
  }
  key(e) {
    if (e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key, done = () => { e.preventDefault(); e.stopPropagation(); };
    const move = (by, from = this.cur) => { const i = this.rows.findIndex((r) => r.key === from), n = this.rows[Math.max(0, Math.min(this.rows.length - 1, (i < 0 ? (by > 0 ? -1 : this.rows.length) : i) + by))]; if (n) this.choose(n.key); };
    if (e.target.matches('.ms-find')) {
      if (k === 'Escape' && this.find) { e.target.value = this.find = ''; this.refresh(); done(); }
      if (k === 'ArrowDown' || k === 'Enter') { this.list.focus(); if (this.cur === null) move(1); done(); }
      return;
    }
    if (this.edit && e.target.closest('.ms-row')) {
      const key = this.edit.key;
      if (k === 'Escape') { this.cancel(); this.list.focus({ preventScroll: true }); done(); }
      else if (k === 'Enter' && mod) { this.play(key); done(); }
      else if (k === 'Enter' && (e.shiftKey || e.altKey) && e.target.matches('textarea')) { if (e.altKey) { document.execCommand('insertText', false, '\n'); done(); } }
      else if (k === 'Enter') { done(); if (this.commit()) { move(1); this.list.focus({ preventScroll: true }); } }
      else if (k === 'Tab' && e.target.matches('textarea')) {
        done();
        if (!this.commit()) return;
        const was = this.cur;
        move(e.shiftKey ? -1 : 1);
        if (this.cur !== was) this.start(this.cur); else this.list.focus({ preventScroll: true });
      }
      return;
    }
    if (e.target !== this.list) return;
    if (mod && /^[zy]$/i.test(k)) { this.back(k.toLowerCase() === 'y' || e.shiftKey); done(); return; }
    if (mod && k === 'Enter') { if (this.cur !== null) this.play(this.cur); done(); return; }
    if (mod || e.altKey) return;
    const page = Math.max(1, Math.floor(this.list.clientHeight / 28) - 1), by = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e6, End: 1e6 }[k];
    if (by) move(by);
    else if (this.cur === null) return;
    else if (k === 'Enter' || k === 'F2') this.start(this.cur);
    else if (k === ' ') this.play(this.cur);
    else if (k === 'Delete' || k === 'Backspace') this.del(this.cur);
    else return;
    done();
  }
}

// The place in a cell's text under the pointer, or null.
function textAt(pre, x, y) {
  const p = document.caretPositionFromPoint?.(x, y), r = p ? null : document.caretRangeFromPoint?.(x, y);
  const node = p?.offsetNode ?? r?.startContainer, off = p?.offset ?? r?.startOffset;
  if (!node || !pre.contains(node)) return null;
  const range = document.createRange();
  range.setStart(pre, 0); range.setEnd(node, off);
  return range.toString().length;
}
