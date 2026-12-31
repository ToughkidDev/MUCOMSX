// The editor of a macro (#*n{ … }): its text in colour, played where the song calls it, with the voice,
// volume and octave the song has there, before it is written into the song. The frame is that of the
// tables' editor (opl4-table-editor.js); the song it plays is made in macro-use.js.

import { highlightLine } from './editor-assist.js';
import { MacroMap, macroKind, macroSong } from './macro-use.js';

const TEXT = {
  title: { en: 'macro', ko: '매크로', ja: 'マクロ' },
  fresh: { en: 'new macro', ko: '새 매크로', ja: '新しいマクロ' },
  undo: { en: 'Undo', ko: '되돌리기', ja: '元に戻す' }, redo: { en: 'Redo', ko: '다시', ja: 'やり直し' },
  listen: { en: '▶ Listen', ko: '▶ 듣기', ja: '▶ 試聴' }, stop: { en: '■ Stop', ko: '■ 정지', ja: '■ 停止' },
  listenTip: { en: 'Plays what is written here, not applied yet, with the settings the song has at the chosen place. Key: Ctrl+Enter', ko: '아직 적용하지 않은 지금의 내용을, 고른 곳에서 곡이 가진 설정(음색, 음량, 옥타브 등) 그대로 연주합니다. 단축키: Ctrl+Enter', ja: 'まだ適用していない今の内容を、選んだ場所の曲の設定（音色、音量、オクターブなど）のまま演奏します。キー: Ctrl+Enter' },
  mode: { en: 'What Listen plays', ko: '듣기의 범위', ja: '試聴の範囲' },
  modes: {
    en: { macro: 'This macro', test: 'This macro and a c', rest: 'From it to the end of its line', row: 'The whole line' },
    ko: { macro: '이 매크로만', test: '이 매크로와 시험음 c', rest: '여기부터 행 끝까지', row: '행 전체' },
    ja: { macro: 'このマクロだけ', test: 'このマクロと試験音c', rest: 'ここから行末まで', row: '行全体' },
  },
  place: { en: 'Where', ko: '들을 곳', ja: '場所' },
  placeTip: { en: 'The places of the song that call this macro: it is heard with the settings of the one chosen', ko: '이 매크로를 부르는 곳입니다. 고른 곳의 설정으로 듣습니다', ja: 'このマクロを呼ぶ場所です。選んだ場所の設定で聴きます' },
  at: { en: (p, r, via) => `${p} line ${r}${via ? ` (in *${via})` : ''}`, ko: (p, r, via) => `${p} ${r}행${via ? ` (*${via} 안)` : ''}`, ja: (p, r, via) => `${p} ${r}行${via ? `（*${via}の中）` : ''}` },
  trial: { en: (p) => `as if on ${p}`, ko: (p) => `${p}에서 부른 것처럼`, ja: (p) => `${p}で呼んだものとして` },
  used: { en: (n) => (n === 1 ? 'Called at one place.' : `Called at ${n} places: a change is heard at all of them.`), ko: (n) => (n === 1 ? '한 곳에서 부릅니다.' : `${n}곳에서 부릅니다. 고치면 모두 함께 바뀝니다.`), ja: (n) => (n === 1 ? '1か所で呼んでいます。' : `${n}か所で呼んでいます。直すとすべて変わります。`) },
  unused: { en: 'No line calls this macro yet.', ko: '아직 이 매크로를 부르는 곳이 없습니다.', ja: 'まだこのマクロを呼ぶ場所がありません。' },
  length: { en: (n) => `${n} clocks`, ko: (n) => `${n}클럭`, ja: (n) => `${n}クロック` },
  inner: { en: 'Macros it calls:', ko: '안에서 부르는 매크로:', ja: '中で呼ぶマクロ:' },
  innerTip: { en: (n) => `Applies this one and opens *${n}`, ko: (n) => `이 매크로를 적용하고 *${n}을(를) 엽니다`, ja: (n) => `このマクロを適用して*${n}を開きます` },
  part: { en: 'This is a piece of a command or of a repeat, so its whole line is played.', ko: '명령이나 반복의 한 조각이라 행 전체로 듣습니다.', ja: 'コマンドや繰り返しの一部なので、行全体で聴きます。' },
  body: { en: 'The macro\'s text', ko: '매크로의 내용', ja: 'マクロの内容' },
  hintLong: { en: 'It may run over several lines, with comments (; …).', ko: '여러 줄로 나누어 적어도 되고 주석(; …)도 쓸 수 있습니다.', ja: '複数の行に分けて書け、コメント（; …）も使えます。' },
  hintShort: { en: 'In this song a macro stands on one line: line breaks here become spaces.', ko: '이 곡에서는 매크로를 한 줄에 적습니다. 여기서 바꾼 줄은 빈칸이 됩니다.', ja: 'この曲ではマクロは1行に書きます。ここでの改行は空白になります。' },
  apply: { en: 'Apply', ko: '적용', ja: '適用' }, applyTip: { en: 'Write the macro into the song and keep editing', ko: '곡에 적고 편집을 계속합니다', ja: '曲に書き込んで編集を続けます' },
  done: { en: 'Done', ko: '완료', ja: '完了' }, doneTip: { en: 'Write the macro into the song and close', ko: '곡에 적고 닫습니다', ja: '曲に書き込んで閉じます' },
  cancel: { en: 'Cancel', ko: '취소', ja: 'キャンセル' }, cancelTip: { en: 'Close without writing what is not applied', ko: '적용하지 않은 것을 버리고 닫습니다', ja: '適用していないものを捨てて閉じます' },
  open: { en: 'A { has no }: the macro would not end here.', ko: '닫히지 않은 {가 있어 매크로가 끝나지 않습니다.', ja: '閉じていない{があり、マクロが終わりません。' },
  close: { en: 'A } has no {: the macro would end there.', ko: '짝이 없는 }가 있어 매크로가 거기서 끝납니다.', ja: '対のない}があり、マクロがそこで終わります。' },
  comment: { en: 'In this song a comment (;) cannot stand in a macro: its } would be in the comment.', ko: '이 곡에서는 매크로 안에 주석(;)을 쓸 수 없습니다. 닫는 }가 주석이 됩니다.', ja: 'この曲ではマクロの中にコメント（;）は書けません。閉じる}がコメントになります。' },
  error: { en: (r, c, text) => `Line ${r}, column ${c}: ${text}`, ko: (r, c, text) => `${r}행 ${c}칸: ${text}`, ja: (r, c, text) => `${r}行${c}桁: ${text}` },
};
const say = (lang, key, ...args) => { const e = TEXT[key], v = e[lang] ?? e.en; return typeof v === 'function' ? v(...args) : v; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// The text between a macro's braces as it is written into the song. A song without rows of OPL4 MML has
// it on one line; a comment at its end must not take the } with it.
export function macroText(body, own) {
  if (!own) return body.replace(/[ \t]*\n[ \t]*/g, ' ');
  const last = body.split('\n').at(-1);
  return new MacroMap(['WAVA', `#*1{${last}}`]).defs.length || !last.includes(';') ? body : `${body}\n`;
}
// What would keep it from being read back as it is: '' or the name of the problem.
export function macroFault(body, own) {
  const text = macroText(body, own), defs = new MacroMap([...`#*1{${text}}`.split('\n'), ...(own ? ['WAVA c'] : [])]).defs;
  if (defs.length === 1 && defs[0].body === text) return '';
  if (defs.length) return 'close';
  return !own && text.includes(';') ? 'comment' : 'open';
}
export const faultText = (lang, fault) => say(lang, fault);
// The compiler's message on a macro heard alone (macroSong: its text begins on row `at`, 0: as it is in the
// song): { text, row, col, inside (of the macro: row and col are of its text), caret (there, or null) }, or null.
export function trialError(errors, at, id, body) {
  const e = errors.find((x) => at && x.row >= at) || errors[0];
  if (!e) return null;
  if (!at || e.row < at) return { ...e, inside: false, caret: null };
  const row = e.row - at + 1, col = Math.max(1, e.col - (row === 1 ? `#*${id}{`.length : 0)), rows = body.split('\n');
  return { text: e.text, row, col, inside: true, caret: row > rows.length ? null : rows.slice(0, row - 1).reduce((n, l) => n + l.length + 1, 0) + Math.min(col - 1, rows[row - 1].length) };
}
// "WAVA line 12", for a place of macro-use.js.
export const placeName = (lang, p) => (p.trial ? say(lang, 'trial', p.part) : say(lang, 'at', p.part, p.row, p.via));

export class MacroEditor {
  // song() -> the MacroMap of the song now; listen({ text, row, failed(errors) }): plays a song made of it, stopListen();
  // length(text) -> clocks of what it plays, or null; openOther(id).
  constructor(root, opts) {
    Object.assign(this, { root, ...opts });
    this.id = 0; this.body = ''; this.history = []; this.future = []; this.playing = false; this.mode = '';
    root.addEventListener('keydown', (e) => this.key(e));
  }
  t(key, ...args) { return say(this.lang(), key, ...args); }
  get isOpen() { return !this.root.hidden; }

  // at: the row and column of the call it was opened from, if any.
  open(id, at = null) {
    const map = this.song(), d = map.def(id);
    this.id = id; this.fresh = !d; this.body = d?.body ?? '';
    this.history = []; this.future = []; this.typing = 0; this.mode = ''; this.fault = '';
    const list = this.places(map);
    this.place = Math.max(0, at ? list.findIndex((p) => p.row === at.row && p.at === at.at) : 0);
    this.root.hidden = false;
    this.build(); this.render();
  }
  close() { clearTimeout(this.timer); if (this.playing) this.stopListen(); this.root.hidden = true; }
  result() { return { id: this.id, body: this.body }; }
  places(map = this.song()) { const list = map.places(this.id); return list.length ? list : map.trials(this.id); }

  // ---------- history ----------
  // (one step for what is typed without a pause)
  set(body, caret = null, typed = false) {
    if (body === this.body) return;
    const now = Date.now();
    if (!typed || now - this.typing > 700) { this.history.push([this.body, this.caret ?? 0]); if (this.history.length > 200) this.history.shift(); }
    this.typing = typed ? now : 0; this.future = [];
    this.body = body; this.caret = caret;
    this.render();
  }
  step(from, to) {
    if (!from.length) return;
    to.push([this.body, this.caret ?? 0]);
    [this.body, this.caret] = from.pop(); this.typing = 0;
    this.render();
    const el = this.root.querySelector('.me-text'); el.focus(); el.setSelectionRange(this.caret, this.caret);
  }
  undo() { this.step(this.history, this.future); }
  redo() { this.step(this.future, this.history); }

  // ---------- listening ----------
  // The range chosen, or the one that says most: a macro without a note is heard with what follows it.
  now() {
    const map = this.song(), list = this.places(map), place = list[Math.min(this.place, list.length - 1)] || null;
    const kind = macroKind(map, this.body, place), rest = !!place && !place.trial && /[a-gx]/.test((map.lines[place.row - 1] || '').slice(place.end).split(';')[0]);
    const mode = !place ? '' : place.trial ? 'macro' : kind.part ? 'row' : this.mode || (kind.sounds || !rest ? 'macro' : 'rest');
    return { map, list, place, kind, mode };
  }
  listen_() {
    const { map, place, mode } = this.now(), own = map.own;
    this.fault = macroFault(this.body, own);
    this.say(this.fault ? this.t(this.fault) : '');
    if (this.fault || !place) return;
    const { text, at } = macroSong(map, this.id, place, mode, macroText(this.body, own));
    this.listen({ id: this.id, text, row: place.row, failed: (errors) => this.failed(errors, at) });
  }
  // The compiler's messages: a place in the new text, at the song's end, is one in this box.
  failed(errors, at) {
    const e = trialError(errors, at, this.id, this.body);
    if (!e) return;
    this.say(e.row > 0 ? this.t('error', e.row, e.col, e.text) : e.text);
    if (e.caret === null) return;
    const el = this.root.querySelector('.me-text');
    el.focus(); el.setSelectionRange(e.caret, e.caret);
  }
  state(playing) {
    if (this.playing === playing) return;
    this.playing = playing;
    if (this.isOpen) this.button();
  }
  button() {
    const b = this.root.querySelector('[data-act="listen"]');
    if (b) { b.textContent = this.t(this.playing ? 'stop' : 'listen'); b.setAttribute('aria-pressed', String(this.playing)); }
  }
  say(text) { const p = this.root.querySelector('.me-say'); if (p) p.textContent = text; }

  // ---------- UI ----------
  build() {
    const T = (k) => this.t(k);
    const btn = (act, label, tip = '', cls = '') => `<button type="button" class="btn small ${cls}" data-act="${act}" title="${esc(tip)}">${label}</button>`;
    this.root.innerHTML = `
      <div class="we-bar">
        <b class="we-title"></b>
        <span class="tool-group">${btn('undo', '↶ ' + T('undo'))}${btn('redo', '↷ ' + T('redo'))}</span>
        ${btn('listen', T('listen'), T('listenTip'))}
        <select class="me-mode" aria-label="${T('mode')}" title="${T('mode')}"></select>
        <label class="te-in" title="${T('placeTip')}">${T('place')} <select class="me-place"></select></label>
        <span class="spacer"></span>
        ${btn('apply', T('apply'), T('applyTip'))}${btn('done', T('done'), T('doneTip'), 'primary')}${btn('cancel', T('cancel'), T('cancelTip'))}
      </div>
      <p class="me-row" aria-hidden="true"></p>
      <div class="me-box">
        <div class="me-code"><pre class="hl" aria-hidden="true"><code></code></pre><textarea class="me-text" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${T('body')}"></textarea></div>
      </div>
      <div class="we-values">
        <p class="we-bad me-say" aria-live="polite"></p>
        <p class="we-hint me-info"></p>
        <div class="we-buttons me-inner"></div>
        <p class="we-hint me-hint"></p>
      </div>`;
    const q = (s) => this.root.querySelector(s), text = q('.me-text');
    const acts = {
      undo: () => this.undo(), redo: () => this.redo(),
      listen: () => (this.playing ? this.stopListen() : this.listen_()),
      apply: () => this.write(),
      done: () => { if (this.write() === false) return; this.close(); this.onClose(); },
      cancel: () => { this.close(); this.onClose(); },
    };
    this.root.querySelectorAll('[data-act]').forEach((b) => { b.onclick = acts[b.dataset.act]; });
    q('.me-mode').onchange = (e) => { this.mode = e.target.value; this.render(); this.listen_(); };
    q('.me-place').onchange = (e) => { this.place = +e.target.value; this.render(); this.listen_(); };
    q('.me-inner').onclick = (e) => { const b = e.target.closest('[data-macro]'); if (b && this.write() !== false) this.openOther(b.dataset.macro[0] === '$' ? b.dataset.macro : +b.dataset.macro); };
    text.addEventListener('input', () => this.set(text.value, text.selectionStart, true));
    const caret = () => { this.caret = text.selectionStart; };
    for (const ev of ['keyup', 'pointerup', 'focus']) text.addEventListener(ev, caret);
    const scroll = () => { q('.me-code code').style.transform = `translate(${-text.scrollLeft}px, ${-text.scrollTop}px)`; };
    text.addEventListener('scroll', scroll);
    // (the coloured text breaks its lines where the box does, whatever its scroll bar takes)
    this.sizes?.disconnect();
    this.sizes = new ResizeObserver(() => { q('.me-code .hl').style.width = `${text.clientWidth}px`; scroll(); });
    this.sizes.observe(text);
  }
  write() {
    this.fault = macroFault(this.body, this.song().own);
    if (this.fault) { this.say(this.t(this.fault)); return false; }
    if (this.onApply(this.result()) === false) return false;
    this.fresh = false; this.say(''); this.render();
    return true;
  }
  key(e) {
    if (!e.ctrlKey && !e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'enter' && !e.shiftKey) this.listen_();
    else if (k === 'z' && !e.shiftKey) this.undo(); else if (k === 'y' || k === 'z') this.redo(); else return;
    e.preventDefault(); e.stopPropagation();
  }

  render() {
    if (this.root.hidden) return;
    const q = (s) => this.root.querySelector(s), { map, list, place, kind, mode } = this.now(), text = q('.me-text');
    q('.we-title').textContent = `*${this.id} · ${this.t(this.fresh ? 'fresh' : 'title')}`;
    q('[data-act="undo"]').disabled = !this.history.length;
    q('[data-act="redo"]').disabled = !this.future.length;
    q('[data-act="listen"]').disabled = !place;
    if (text.value !== this.body) text.value = this.body;
    q('.me-code code').innerHTML = this.body.split('\n').map((l) => highlightLine(l, true)).join('\n') + '\n';
    const modes = this.t('modes'), can = !place || place.trial ? ['macro'] : kind.part ? ['row'] : ['macro', 'rest', 'row'];
    q('.me-mode').innerHTML = can.map((m) => `<option value="${m}"${m === mode ? ' selected' : ''}>${modes[m === 'macro' && !kind.sounds ? 'test' : m]}</option>`).join('');
    q('.me-place').innerHTML = list.map((p, i) => `<option value="${i}"${p === place ? ' selected' : ''}>${esc(placeName(this.lang(), p))}</option>`).join('');
    q('.me-place').disabled = list.length < 2;
    this.showRow(map, place);
    const inner = map.inside(this.body, place?.own, place?.shift).filter((n) => n !== this.id && map.def(n));
    q('.me-inner').hidden = !inner.length;
    q('.me-inner').innerHTML = `<span class="we-hint">${this.t('inner')}</span>` + inner.map((n) => `<button type="button" class="btn small" data-macro="${n}" title="${esc(this.t('innerTip', n))}">*${n}</button>`).join('');
    q('.me-hint').textContent = [kind.part ? this.t('part') : '', this.t(map.own ? 'hintLong' : 'hintShort')].filter(Boolean).join(' ');
    if (this.fault) { this.fault = macroFault(this.body, map.own); this.say(this.fault ? this.t(this.fault) : ''); }
    const count = place?.trial || !place ? 0 : list.length, info = q('.me-info');
    this.counted = count ? this.t('used', count) : this.t('unused');
    if (!info.textContent.startsWith(this.counted)) info.textContent = this.counted;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.measure(), 250);
    this.button();
  }
  // Its length, worked out after a pause in the typing.
  measure() {
    const { map, place, kind } = this.now(), info = this.root.querySelector('.me-info');
    if (this.root.hidden || !info) return;
    let n = null;
    if (place && kind.sounds && !kind.part && !macroFault(this.body, map.own)) try { n = this.length(macroSong(map, this.id, { ...place, alone: true }, 'macro', macroText(this.body, map.own)).text); } catch { /* not said */ }
    info.textContent = [this.counted, n ? this.t('length', n) : ''].filter(Boolean).join(' · ');
  }
  // The row it is heard in, with its call marked.
  showRow(map, place) {
    const box = this.root.querySelector('.me-row');
    box.hidden = !place || !!place.trial;
    if (box.hidden) return;
    const line = map.lines[place.row - 1], from = line.search(/[ \t]/), a = Math.max(from, place.at - 36);
    const piece = (s) => highlightLine(s, true);
    box.innerHTML = `${highlightLine(line.slice(0, from) + ' ')}${a > from ? '… ' : ''}${piece(line.slice(a, place.at))}<mark>${piece(line.slice(place.at, place.end))}</mark>${piece(line.slice(place.end, place.end + 120))}${line.length > place.end + 120 ? ' …' : ''}`;
  }
}
