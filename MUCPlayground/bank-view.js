// Voice bank view: the song's FM voices, SCC waves, ADPCM samples or OPL4 waves as a list next
// to the text (like the tracker view), on tabs. Each list joins the file the song uses (FM: #voice /
// VOICE.DAT, SCC: #sccvoice / SCCVOICE.DAT, PCM: #pcm / mucompcm.bin, OPL4: #opl4wavs and its
// .o4w package) and what the MUC defines itself; where both have a number, the MUC's wins, as in the compilers (PCM: any
// #@pcm line and the compiler ignores the whole #pcm file). The buttons work on the selected
// entries (Ctrl / ⌘ + click adds one, Shift + click a range); new ones go to the file (DAT)
// or into the MUC text, whichever "To" says. Every button has a key (see KEYS).
//
// What differs between the kinds lives in a kind (made by the page):
//   id, label; first / last number; mark ('@' / '@W'); hasNames; defaultFile; accept
//   (import); loadAccept; fileLabel ('DAT'); whole (the MUC's entries replace the file's);
//   fileNote() (shown after the file name);
//   file() -> { name, bytes | null }; setFile(bytes | null, { name, link });
//   read(bytes) -> [{ n, data, name }]; put(bytes, n, data | null, name) -> bytes | null;
//   putAll(bytes, [{ n, data, name }]) where many at once are quicker than one by one;
//   validFile(bytes); muc() -> [{ n, data, row, endRow, editable }]; key(data);
//   usage() -> Map(n | name -> notes); describe(data); drawMini(canvas, data);
//   preview(data); initData(); removeMuc(entry); addMuc(n, data, name); editMuc(entry);
//   editFile(n, data, name); importFile(name, bytes) -> [{ data, name?, n? }] (n: the number it
//   had, kept when it is free; .note on the array: what to say of it)
// and where a kind has them, each with its button: newFile(name) -> bytes (New: an empty file for
//   the song); folder: /pattern/ of the names a whole folder adds; renumber: true (Number);
//   takeOut(entries) (Take out: files of their own); takeText(entries) (as one text file). toFile:
//   new entries go to the file at first. duplicate: true (Copy).
// Kinds with the same group share one tab, with tabs of their own under it, and one file (the OPL4's
// waves, OPL voices and tables in a package): its bytes and its Undo are theirs together. More:
//   sub (the name on the inner tab); numberText(n) -> how number n is written (else mark + n);
//   choices: [[id, text]] a new entry is one of, with range(id) -> [first, last] and initData(id);
//   freeFrom: the number new entries begin at; keep(bytes) / back(kept): what Undo keeps of a file, and the bytes of it, held(kept): its
//   buffers, which several may share, dropFile(name): the file goes again when its making is undone; unsaved() and saved(nothing);
//   usesTip(entry): what uses it, in words; has(n): whether the number is one; usedText(entries): what to ask before a delete; moveIn(entries) ->
//   { text, numbers } (all of →DAT, in its own time); watch() before →MUC -> a check for after it, what it says or ''; renumberTo(from, to) -> what to say, in its own time (all of Number; '': given up); drop: /names/ taken when dropped;
//   importFile's list may have .other: { kind: [entries] } that belong on another tab.
//   dropMuc([entry]) removes several definitions at once (in place of removeMuc). setFile may give true: what it wrote
//   is not the bytes it got (they are not saved yet). namesFile(entry): the definition only names the file's entry, and
//   ownMuc(entry) makes it one of its own. An entry's data.problem: why it cannot move there. nameRoom: what
//   the rename prompt says of a name's room, fitName(name): the name as the file keeps it. pick: a line about the picked entries for the info line.

// Keys in the bank (focus in the list or on its buttons): key -> button.
const KEYS = {
  insert: 'add', n: 'add', delete: 'del', backspace: 'del', enter: 'edit', e: 'edit', f2: 'rename', r: 'rename',
  d: 'toDat', m: 'toMuc', i: 'import', l: 'load', s: 'save', u: 'undo', y: 'redo', ' ': 'listen', p: 'listen',
  v: 'dup', '@': 'write', t: 'target', b: 'empty', '?': 'keys', 1: 'tab1', 2: 'tab2', 3: 'tab3', 4: 'tab4', '#': 'renumber', g: 'renumber', f: 'folder', x: 'takeOut', c: 'newFile',
};
const HISTORY_BYTES = 64 << 20;   // what Undo keeps of a file

import { askFit } from './edit-place.js';

export class BankView {
  // opts: t; kinds: { fm, scc, pcm, wav }; insertAt(text); text() and setText(text): the song; download(name, bytes); onKind(id) (a
  // tab was picked); tip(what, kindId) -> tooltip text for a button / control.
  constructor(root, opts) {
    this.root = root;
    this.o = opts;
    this.kind = 'fm';
    this.state = {};
    // By group (or kind). history and undone: [{ was: what the file held (null: there was none), name, song: null or the
    // song's text { before, after } where the step changed both }], the last one last.
    this.files = {};         // { name, bytes, history, undone, place }
    this.lastStep = null;    // the step written last (together)
    this.last_ = {};         // the inner tab each group showed last
    for (const [id, k] of Object.entries(opts.kinds)) {
      this.state[id] = { entries: [], selected: null, picked: new Set(), anchor: null, target: 'dat', targetChosen: false, message: null, choice: k.choices?.[0][0] };
      this.files[k.group || id] ||= { name: '', bytes: null, history: [], undone: [], place: undefined };
    }
    this.showEmpty = false;
    // On the root, not in build(): build() runs again when the language changes.
    root.addEventListener('keydown', (e) => this.key(e));
    this.build();
  }

  get isOpen() { return !this.root.hidden; }
  get k() { return this.o.kinds[this.kind]; }
  get s() { return this.state[this.kind]; }
  get f() { return this.files[this.k.group || this.kind]; }
  label(n) { return this.k.numberText ? this.k.numberText(n) : this.k.mark + n; }
  // The tabs: one for each kind, or for a group the kind it showed last.
  tabs() {
    const out = [];
    for (const k of Object.values(this.o.kinds)) if (!k.group || !out.some((x) => x.group === k.group)) out.push(k.group ? this.o.kinds[this.last_[k.group]] || k : k);
    return out;
  }
  subs() { const g = this.k.group; return g ? Object.values(this.o.kinds).filter((k) => k.group === g) : []; }
  get entries() { return this.s.entries; }
  get selected() { return this.s.selected; }

  build() {
    const T = this.o.t;
    const btn = (act, label) => `<button type="button" class="btn small" data-act="${act}">${label}</button>`;
    this.root.innerHTML = `
      <div class="bank-bar">
        <b>🎛 ${T('bankTitle')}</b>
        <span class="tool-group bank-tabs" role="tablist">${this.tabs().map((k, i) => `<button type="button" class="btn small" role="tab" data-tab="${i}"></button>`).join('')}</span>
        <span class="tool-group bank-tabs bank-subs" role="tablist"></span>
        <span class="bank-file"></span>
        <label class="bank-to">${T('bankTo')} <select class="bank-target"><option value="dat">DAT</option><option value="muc">MUC</option></select></label>
        <label class="bank-empty"><input type="checkbox"> ${T('bankShowEmpty')}</label>
      </div>
      <div class="bank-tools">
        <span class="tool-group"><select class="bank-choice" aria-label="${T('bankAdd')}"></select>${btn('add', T('bankAdd'))}${btn('dup', T('bankDup'))}${btn('del', T('bankDel'))}${btn('edit', T('bankEdit'))}${btn('rename', T('bankRename'))}${btn('renumber', T('bankRenumber'))}</span>
        <span class="tool-group">${btn('toDat', '→DAT')}${btn('toMuc', '→MUC')}</span>
        <span class="tool-group">${btn('import', T('bankImport'))}${btn('folder', T('bankFolder'))}${btn('takeOut', T('bankTakeOut'))}${btn('takeText', T('bankTakeText'))}</span>
        <span class="tool-group">${btn('newFile', T('bankNewFile'))}${btn('load', T('bankLoad'))}${btn('save', T('bankSave'))}</span>
        <span class="tool-group">${btn('undo', '↶')}${btn('redo', '↷')}<button type="button" class="btn small bank-help" data-act="keys">?</button></span>
      </div>
      <div class="bank-list" tabindex="0" role="listbox" aria-multiselectable="true" aria-label="${T('bankTitle')}"></div>
      <p class="bank-info"></p>
      <input type="file" class="bank-pick" hidden multiple><input type="file" class="bank-pick-folder" hidden multiple webkitdirectory>`;
    const q = (s) => this.root.querySelector(s);
    q('.bank-target').onchange = (e) => { this.s.target = e.target.value; this.s.targetChosen = true; };
    q('.bank-empty input').checked = this.showEmpty;
    q('.bank-empty input').onchange = (e) => { this.showEmpty = e.target.checked; this.render(); };
    this.root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => this.setKind(this.tabs()[+b.dataset.tab].id); });
    q('.bank-subs').onclick = (e) => { const b = e.target.closest('[data-sub]'); if (b) this.setKind(b.dataset.sub); };
    q('.bank-choice').onchange = (e) => { this.s.choice = e.target.value; };
    this.root.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => this.act(b.dataset.act); });
    const list = q('.bank-list');
    list.addEventListener('click', (e) => {
      const r = e.target.closest('.bank-row');
      if (!r) return;
      const range = e.shiftKey, add = (e.ctrlKey || e.metaKey) && !range;
      this.select(+r.dataset.n, { preview: !range && !add, add, range });
    });
    list.addEventListener('dblclick', (e) => { const r = e.target.closest('.bank-row'); if (r && this.entry(+r.dataset.n)) this.o.insertAt(this.written(+r.dataset.n)); });
    this.pick = q('.bank-pick');
    // The rows made for the list, by number (render keeps those that say the same), and those in or near
    // sight: only these have their picture drawn, the others when they come there.
    this.rows = { kind: null, map: new Map(), near: new Set(), time: 0 };
    this.watch?.disconnect();
    this.watch = new IntersectionObserver((seen) => {
      for (const { target: row, isIntersecting } of seen) if (isIntersecting) { this.rows.near.add(row); this.picture(row); } else this.rows.near.delete(row);
    }, { root: list, rootMargin: '300px 0px' });
  }

  // The small picture of a row, once for each time the list is drawn.
  picture(row) {
    const e = this.rows.map.get(+row.dataset.n) === row && this.rows.kind === this.kind && this.entry(+row.dataset.n);
    if (!e || row.drawn === this.rows.time) return;
    row.drawn = this.rows.time;
    this.k.drawMini(row.querySelector('canvas.alg'), e.data);
  }

  // The list's rows: one that says what it said stays as it is, so of a package of thousands of tables
  // only what changed is made and laid out again.
  fill(list, shown) {
    const T = this.o.t, k = this.k, old = this.rows.kind === k.id ? this.rows.map : new Map(), map = new Map(), rows = [];
    for (const e of shown) {
      const src = e.empty ? '' : e.muc && e.file ? 'over' : e.muc ? 'muc' : 'dat';
      const says = [this.label(e.n), e.empty ? '—' : e.name || (e.muc ? T('bankInline') : ''), src];
      if (src) says.push(src === 'dat' && k.fileLabel ? k.fileLabel : T('bankSrc_' + src).replace('DAT', k.fileLabel || 'DAT'), k.describe(e.data), e.uses ? `×${e.uses}` : '', src === 'over' ? T('bankOverTip') : '');
      const key = says.join('\n');
      let row = old.get(e.n);
      if (row?.says !== key) {
        row = document.createElement('div');
        row.says = key;
        row.className = 'bank-row' + (src ? '' : ' empty');
        row.dataset.n = e.n;
        row.setAttribute('role', 'option');
        const cell = (tag, name, text) => { const c = document.createElement(tag); c.className = name; if (text) c.textContent = text; row.appendChild(c); };
        cell('span', 'n', says[0]);
        cell('span', 'name', says[1]);
        if (src) {
          cell('span', 'src ' + src, says[3]);
          cell('canvas', 'alg');
          cell('span', 'fa', says[4]);
          cell('span', 'uses', says[5]);
          if (says[6]) row.title = says[6];
          this.watch.observe(row);
        }
      }
      map.set(e.n, row);
      rows.push(row);
    }
    // Rows that are gone, then the new ones at their places.
    const stay = new Set(rows);
    for (const row of [...list.children]) if (!stay.has(row)) { this.watch.unobserve(row); this.rows.near.delete(row); row.remove(); }
    let at = list.firstChild, some = null;
    const flush = () => { if (some) { list.insertBefore(some, at); some = null; } };
    for (const row of rows) {
      if (row === at) { flush(); at = at.nextSibling; } else (some ||= document.createDocumentFragment()).appendChild(row);
    }
    flush();
    Object.assign(this.rows, { kind: k.id, map });
  }

  written(n) { return this.k.numberText ? this.label(n) : `@${n}`; }

  focus() { this.root.querySelector('.bank-list')?.focus({ preventScroll: true }); }

  // ---------- keys ----------
  key(e) {
    const el = e.target;
    if (e.altKey || el.matches('select, input:not([type=checkbox])')) return;
    const shown = this.shown();
    const i = shown.findIndex((x) => x.n === this.selected);
    const mod = e.ctrlKey || e.metaKey;
    const go = (to) => {
      const next = shown[Math.max(0, Math.min(shown.length - 1, to))];
      if (next) this.select(next.n, { preview: !e.shiftKey, range: e.shiftKey });
    };
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { done(); go(i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)); return; }
    if (e.key === 'PageDown' || e.key === 'PageUp') { done(); go(i + (e.key === 'PageDown' ? 10 : -10)); return; }
    if (e.key === 'Home' || e.key === 'End') { done(); go(e.key === 'Home' ? 0 : shown.length - 1); return; }
    if (mod && e.key.toLowerCase() === 'a') { done(); this.selectAll(); return; }
    if (mod && e.key.toLowerCase() === 'z') { done(); this.act(e.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && e.key.toLowerCase() === 'y') { done(); this.act('redo'); return; }
    if (e.key === 'Escape' && this.s.picked.size > 1) { done(); this.select(this.selected); return; }
    if (mod) return;
    // Space and Enter on a button press the button.
    if ((el.tagName === 'BUTTON' || el.type === 'checkbox') && (e.key === ' ' || e.key === 'Enter')) return;
    const what = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase()] ?? KEYS[e.key];
    if (!what) return;
    done();
    this.act(what);
  }

  setKind(id) {
    if (!this.o.kinds[id]) return;
    this.kind = id;
    this.refresh();
    this.o.onKind?.(id);
  }

  // ---------- the list ----------
  refresh() { this.load(); this.render(); }
  // The song's file as it is now. What Undo keeps is of one file of one song.
  sync() {
    const f = this.f, file = this.k.file(), place = `${this.o.place?.() ?? ''}/${file.name.toLowerCase()}`;
    if (f.place !== place) { f.history = []; f.undone = []; f.place = place; }
    f.name = file.name;
    f.bytes = file.bytes;
  }
  load() {
    const k = this.k, s = this.s, f = this.f;
    this.sync();
    if (k.group) this.last_[k.group] = k.id;
    const byN = new Map();
    for (const d of f.bytes ? k.read(f.bytes) || [] : []) byN.set(d.n, { n: d.n, file: d });
    const muc = k.muc().filter((m) => m.n >= k.first && m.n <= this.last);
    // A kind whose MUC entries replace the file: the file's are not used then.
    s.fileIgnored = !!(k.whole && muc.length && f.bytes);
    if (s.fileIgnored) byN.clear();
    for (const m of muc) {
      const e = byN.get(m.n) || { n: m.n };
      if (!e.muc) e.muc = m;   // the first definition is the one the compiler finds
      byN.set(m.n, e);
    }
    const usage = k.usage();
    for (const e of byN.values()) {
      e.data = (e.muc || e.file).data;
      e.name = (this.k.namesFile && e.muc?.name) || e.file?.name || e.muc?.name || '';   // (OPL4: the song's own wins)
      e.uses = (usage.get(e.n) || 0) + (e.name ? usage.get(e.name) || 0 : 0);
    }
    s.entries = [...byN.values()].sort((a, b) => a.n - b.n);
    for (const n of [...s.picked]) if (!byN.has(n)) s.picked.delete(n);
    if (s.selected !== null && byN.has(s.selected)) s.picked.add(s.selected);
    // To: the file when the song has one, else the MUC, until chosen by hand.
    if (!s.targetChosen) s.target = k.toFile || (f.bytes && !s.fileIgnored) ? 'dat' : 'muc';
  }

  entry(n) {
    const s = this.s;
    if (s.byN?.of !== s.entries) s.byN = { of: s.entries, map: new Map(s.entries.map((e) => [e.n, e])) };
    return s.byN.map.get(n) || null;
  }
  get last() { return this.k.last ?? 255; }

  shown() {
    if (!this.showEmpty) return this.entries;
    const first = this.k.first;
    return Array.from({ length: this.last + 1 - first }, (_, i) => this.entry(i + first) || { n: i + first, empty: true }).filter((e) => !e.empty || !this.k.has || this.k.has(e.n));
  }

  // The entries the buttons work on: the picked ones, in number order.
  pickedEntries() {
    const s = this.s;
    const ns = s.picked.size ? [...s.picked] : s.selected !== null ? [s.selected] : [];
    return ns.map((n) => this.entry(n)).filter(Boolean).sort((a, b) => a.n - b.n);
  }

  tips() {
    const tip = this.o.tip;
    if (!tip) return;
    const id = this.kind;
    this.root.querySelectorAll('[data-act]').forEach((b) => { b.title = tip(b.dataset.act, id); });
    this.root.querySelectorAll('[data-tab]').forEach((b) => { b.title = tip('tab', this.tabs()[+b.dataset.tab].id); });
    this.root.querySelectorAll('[data-sub]').forEach((b) => { b.title = tip('tab', b.dataset.sub); });
    this.root.querySelector('.bank-to').title = tip('target', id);
    this.root.querySelector('.bank-empty').title = tip('empty', id);
    this.root.querySelector('.bank-list').title = tip('list', id);
  }

  render() {
    if (!this.isOpen) return;
    const T = this.o.t, k = this.k, s = this.s, f = this.f, tabs = this.tabs(), subs = this.subs();
    this.root.querySelectorAll('[data-tab]').forEach((b) => {
      const x = tabs[+b.dataset.tab], open = x.unsaved?.();
      b.textContent = x.label + (open ? ' ●' : '');
      b.classList.toggle('unsaved', !!open);
      b.setAttribute('aria-pressed', String(x === k));
    });
    const inner = this.root.querySelector('.bank-subs');
    inner.hidden = !subs.length;
    inner.innerHTML = subs.map((x) => `<button type="button" class="btn small" role="tab" data-sub="${x.id}" aria-pressed="${x === k}">${x.sub}</button>`).join('');
    const choice = this.root.querySelector('.bank-choice');
    choice.hidden = !k.choices;
    choice.innerHTML = (k.choices || []).map(([id, text]) => `<option value="${id}"${id === s.choice ? ' selected' : ''}>${text}</option>`).join('');
    this.root.querySelector('.bank-target option[value="dat"]').textContent = k.fileLabel || 'DAT';
    this.root.querySelector('.bank-target').value = s.target;
    this.root.querySelector('.bank-empty input').checked = this.showEmpty;
    this.root.querySelector('[data-act="rename"]').hidden = !k.hasNames;
    this.root.dataset.kind = k.id;
    for (const [act, has] of [['dup', k.duplicate], ['takeText', k.takeText], ['renumber', k.renumber], ['folder', k.folder], ['takeOut', k.takeOut], ['newFile', k.newFile]]) this.root.querySelector(`[data-act="${act}"]`).hidden = !has;
    this.root.querySelector('[data-act="toDat"]').textContent = '→' + (k.fileLabel || 'DAT');
    this.tips();
    const file = this.root.querySelector('.bank-file');
    const count = this.entries.filter((e) => e.file).length;
    file.textContent = s.fileIgnored ? T('bankFileIgnored', f.name) : f.bytes ? T('bankFile_' + k.id, f.name, count) + (k.fileNote?.(f.bytes) || '') : f.name ? T('bankFileMissing', f.name) : T('bankNoFile_' + k.id);
    file.classList.toggle('missing', !f.bytes || s.fileIgnored);
    const list = this.root.querySelector('.bank-list');
    const keep = list.scrollTop;
    const shown = this.shown();
    this.rows.time++;
    this.fill(list, shown);
    if (!shown.length) {
      const p = document.createElement('p');
      p.className = 'bank-none';
      p.textContent = T('bankEmpty_' + k.id);
      list.appendChild(p);
    }
    if (list.scrollTop !== keep) list.scrollTop = keep;
    for (const row of this.rows.near) this.picture(row);
    this.markPicked(false);
    this.info();
  }

  // The numbers of entries (in order) as text; of many, runs as @1–@40.
  marks(list) {
    const m = (n) => this.label(n), ns = list.map((x) => x.n), kind = (n) => m(n).replace(/\d+$/, '');
    if (ns.length <= 12) return ns.map(m).join(' ');
    const out = [];
    for (let i = 0, j; i < ns.length; i = j) {
      for (j = i + 1; j < ns.length && ns[j] === ns[j - 1] + 1 && kind(ns[j]) === kind(ns[i]);) j++;
      out.push(j - i > 2 ? `${m(ns[i])}–${m(ns[j - 1])}` : ns.slice(i, j).map(m).join(' '));
    }
    return out.length > 40 ? `${out.slice(0, 40).join(' ')} …` : out.join(' ');
  }

  markPicked(scroll = true) {
    const s = this.s;
    for (const r of this.root.querySelectorAll('.bank-row')) {
      const n = +r.dataset.n, on = s.picked.has(n) || n === s.selected;
      r.classList.toggle('sel', on);
      r.classList.toggle('cur', n === s.selected);
      r.setAttribute('aria-selected', String(on));
      if (scroll && n === s.selected) r.scrollIntoView({ block: 'nearest' });
    }
  }

  // A message stays until another entry is picked (the list is redrawn when the file or the
  // text changes, which should not wipe it).
  info(message) {
    const p = this.root.querySelector('.bank-info');
    if (message) this.s.message = message;
    if (this.s.message) { p.textContent = this.s.message; return; }
    const T = this.o.t;
    const list = this.pickedEntries();
    if (list.length > 1) {
      p.textContent = T('bankPicked', list.length, this.marks(list), list.filter((x) => x.uses).length) + (this.k.pick ? ` · ${this.k.pick(list)}` : '');
      return;
    }
    const e = this.entry(this.selected);
    if (!e) { p.textContent = T('bankHint'); return; }
    p.textContent = [
      this.label(e.n) + (e.name ? ` "${e.name}"` : ''),
      e.muc && e.file ? T('bankOverTip') : e.muc ? T('bankInMuc', e.muc.row) : T('bankInDat', this.f.name),
      this.k.usesTip ? this.k.usesTip(e) || T('bankUnused') : e.uses ? T('bankUses', e.uses) : T('bankUnused'),
      ...(this.k.pick ? [this.k.pick([e])] : []),
    ].join(' · ');
  }

  // Picks n: alone, added to / taken from the picked ones (add), or the range from the last
  // one picked alone (range).
  select(n, { preview = false, add = false, range = false } = {}) {
    const s = this.s;
    if (range && s.anchor !== null) {
      const shown = this.shown().map((x) => x.n);
      const a = shown.indexOf(s.anchor), b = shown.indexOf(n);
      if (a >= 0 && b >= 0) s.picked = new Set(shown.slice(Math.min(a, b), Math.max(a, b) + 1).filter((x) => this.entry(x)));
    } else if (add) {
      if (s.selected !== null && this.entry(s.selected)) s.picked.add(s.selected);
      if (s.picked.has(n) && s.picked.size > 1) s.picked.delete(n); else s.picked.add(n);
      s.anchor = n;
    } else {
      s.picked = new Set(this.entry(n) ? [n] : []);
      s.anchor = n;
    }
    s.selected = n;
    s.message = null;
    this.markPicked();
    this.info();
    const e = this.entry(n);
    if (preview && e) this.k.preview?.(e.data, e);
  }

  selectAll() {
    const s = this.s;
    s.picked = new Set(this.entries.map((x) => x.n));
    if (s.selected === null && this.entries.length) s.selected = this.entries[0].n;
    s.message = null;
    this.markPicked(false);
    this.info();
  }

  // ---------- changing the file ----------
  writeFile(bytes, link = false) {
    const f = this.f, k = this.k, before = this.o.text(), keep = f.bytes || k.dropFile;
    const step = { was: this.kept(), name: f.name, song: null };
    f.bytes = bytes;
    const { history, undone } = f;
    k.setFile(bytes, { name: f.name || k.defaultFile, link });
    // (a file that has just been made has its name now)
    this.sync();
    Object.assign(f, { history, undone });
    if (!keep) return;
    const after = this.o.text();
    Object.assign(step, { name: f.name || step.name, song: after === before ? null : { before, after } });
    history.push(step);
    undone.length = 0;
    this.trim();
    this.lastStep = step;
  }

  // The file as Undo keeps it.
  kept() { const { bytes } = this.f; return bytes && this.k.keep ? this.k.keep(bytes) : bytes; }
  // Undo keeps 100 steps, and the oldest go first when they hold too much: each buffer counts once, however many
  // steps share it, and not at all while the file itself has it.
  trim() {
    const f = this.f, k = this.k, held = (x) => (!x ? [] : k.held ? k.held(x) : [x.buffer || x]);
    const now = new Set(held(this.kept())), seen = new Set();
    let bytes = 0, from = f.history.length;
    while (from > 0 && f.history.length - from < 100) {
      for (const b of held(f.history[from - 1].was)) if (!now.has(b) && !seen.has(b)) { seen.add(b); bytes += b.byteLength; }
      if (bytes > HISTORY_BYTES && from < f.history.length) break;
      from--;
    }
    f.history.splice(0, from);
    return bytes;
  }

  // What changes the file and the song's text is one step: Undo takes both back.
  together(change) {
    const before = this.o.text();
    this.lastStep = null;
    const out = change(), after = this.o.text();
    if (this.lastStep) this.lastStep.song = after === before ? null : { before, after };
    return out;
  }

  // Another file came in under this name, or it is gone: what Undo kept was of the one before.
  forget(name) { for (const f of Object.values(this.files)) if (f.name.toLowerCase() === name.toLowerCase()) f.place = undefined; }

  // One step back or forth, the song with it where the step changed both. follow: the text is there already (the
  // text's own Undo went over the step), the file comes after. -> whether there was one.
  step(back, follow = false) {
    const T = this.o.t, k = this.k, f = this.f;
    if (!follow) this.sync();
    const { history, undone } = f, from = back ? history : undone, to = back ? undone : history, step = from.at(-1);
    if (!step) { this.info(T(back ? 'bankNothingToUndo' : 'bankNothingToRedo')); return false; }
    const now = this.o.text(), song = step.song && (back ? { is: step.song.after, put: step.song.before } : { is: step.song.before, put: step.song.after });
    // (typed in since: the text has its own Undo)
    const apart = !!song && now !== song.is && now !== song.put;
    if (apart && !confirm(T('bankStepApart', f.name || step.name))) return false;
    from.pop();
    to.push({ was: this.kept(), name: step.name, song: apart ? null : step.song });
    const name = f.name || step.name;
    if (song && !apart && now !== song.put) this.o.setText(song.put);
    if (step.was) k.setFile(k.back ? k.back(step.was) : step.was, { name, link: false }); else if (k.dropFile) k.dropFile(name); else k.setFile(null, { name, link: false });
    this.sync();
    Object.assign(f, { history, undone });
    this.refresh();
    this.info(T(back ? 'bankUndone' : 'bankRedone', from.length) + (song && !apart ? ' · ' + T('bankStepSong') : ''));
    return true;
  }
  // The text's own Undo (back) or Redo went over a step that changed the file as well: the file follows.
  followText(back) {
    const now = this.o.text(), was = this.kind;
    for (const [id, k] of Object.entries(this.o.kinds)) {
      const f = this.files[k.group || id], step = (back ? f.history : f.undone).at(-1);
      if (!step?.song || (back ? step.song.before : step.song.after) !== now) continue;
      // (the tab that shows is the one that says so)
      this.kind = k.group && this.o.kinds[was].group === k.group ? was : id;
      this.step(back, true);
      this.kind = was;
      if (this.isOpen) this.refresh();
      return true;
    }
    return false;
  }

  // A kind's file written anew by an editor, whether the list shows it or not.
  change(kind, bytes) {
    const was = this.kind;
    this.kind = kind;
    this.sync();
    this.writeFile(bytes, !this.f.bytes);
    this.kind = was;
    if (!this.root.hidden) this.refresh();
  }

  // Writes data as number n (null: removes it) into the file, making one if there is none.
  put(n, data, name) {
    this.sync();       // (an editor writes also when the list was not open)
    const link = !this.f.bytes;
    this.writeFile(this.k.put(this.f.bytes, n, data, name), link);
  }

  // choice: one of the kind's choices, whose numbers it may be.
  freeNumber(taken, choice = null) {
    const [first, last] = this.k.range?.(choice) || [this.k.first, this.last];
    for (let n = this.k.freeFrom ?? first; n <= last; n++) if (!taken.has(n)) return n;
    for (let n = first; n <= last; n++) if (!taken.has(n)) return n;
    return -1;
  }

  // A kind whose MUC entries replace the file: before the first one goes into the MUC, the
  // file's entries are copied there too, so none of them stops being used.
  keepFileInMuc() {
    const k = this.k, s = this.s;
    if (!k.whole || !this.f.bytes || s.fileIgnored || this.entries.some((x) => x.muc)) return 0;
    const list = this.entries.filter((x) => x.file);
    for (const x of list) k.addMuc(x.n, x.file.data, x.name);
    return list.length;
  }

  // Puts entries [{ n, data, name }] (data null: takes n out) into the file's bytes, as one change
  // where the kind can (putAll: a package is written once, not once for each of 1,024 waves). One
  // the file refuses stays out, the others go in. -> { bytes, bad: [{ item, err }] }
  putList(bytes, list) {
    const k = this.k, bad = [];
    const put = (items) => {
      if (!items.length) return;
      try {
        bytes = items.length === 1 || !k.putAll ? items.reduce((b, x) => k.put(b, x.n, x.data, x.name), bytes) : k.putAll(bytes, items);
      } catch (err) {
        if (items.length === 1) { bad.push({ item: items[0], err }); return; }
        const half = items.length >> 1;
        put(items.slice(0, half)); put(items.slice(half));
      }
    };
    put(list);
    return { bytes, bad };
  }

  // Moves MUC entries into the file under their numbers: the file is written first (it can
  // refuse an entry), then the definitions go, bottom up so the rows above stay put.
  moveToFile(list) {
    const s = this.s, f = this.f;
    const link = !f.bytes;
    const { bytes, bad } = this.putList(s.fileIgnored ? null : f.bytes, list.map((x) => ({ n: x.n, data: x.muc.data, name: x.name || (this.k.group ? '' : `muc${x.n}`.slice(0, 6)) })));
    if (bad.length) { this.info(String(bad[0].err.message || bad[0].err)); return false; }
    this.together(() => { this.dropMuc(list.map((x) => x.muc)); this.writeFile(bytes, link); });
    return true;
  }

  // Takes definitions out of the text (bottom up, so the rows above stay put).
  dropMuc(list) {
    if (this.k.dropMuc) this.k.dropMuc(list);
    else for (const m of [...list].sort((a, b) => b.row - a.row)) this.k.removeMuc(m);
  }

  // ---------- the buttons ----------
  async act(what) {
    const T = this.o.t, k = this.k, s = this.s, f = this.f;
    const e = this.entry(this.selected);
    const list = this.pickedEntries();
    const marks = (xs) => this.marks(xs);
    switch (what) {
      case 'add': {
        const n = this.freeNumber(new Set(this.entries.map((x) => x.n)), s.choice), range = k.range?.(s.choice) || [k.first, this.last];
        if (n < 0) { this.info(T('bankFull', range[1] + 1 - range[0])); return; }
        let copied = 0;
        if (s.target === 'dat') { try { this.put(n, k.initData(s.choice, n), k.choices ? '' : `new${n}`.slice(0, 6)); } catch (err) { this.info(String(err.message || err)); return; } }
        else { copied = this.keepFileInMuc(); k.addMuc(n, k.initData(s.choice, n), k.choices ? '' : `new${n}`.slice(0, 6)); }
        s.selected = n;
        s.picked = new Set([n]);
        s.anchor = n;
        this.refresh();
        this.markPicked();
        this.info(T('bankAdded', this.label(n), s.target === 'dat' ? k.fileLabel || 'DAT' : 'MUC') + (copied ? ' · ' + T('bankCopiedAll', copied) : ''));
        return;
      }
      // A copy of each picked entry at a free number, where the entry is (one in the MUC only: there).
      case 'dup': {
        if (!k.duplicate || !list.length) return;
        const taken = new Set(this.entries.map((x) => x.n)), toFile = [], toMuc = [];
        for (const x of list) {
          const n = this.freeNumber(taken, k.choiceOf?.(x.n));
          if (n < 0) continue;
          taken.add(n);
          const from = x.file || x.muc;
          (x.file ? toFile : toMuc).push({ n, data: k.renumbered ? k.renumbered(from.data, n) : from.data, name: x.name });
        }
        if (toFile.length) {
          const { bytes, bad } = this.putList(f.bytes, toFile);
          if (bad.length) { this.info(String(bad[0].err.message || bad[0].err)); return; }
          this.writeFile(bytes);
        }
        for (const x of toMuc) k.addMuc(x.n, x.data, x.name);
        const made = [...toFile, ...toMuc].map((x) => x.n).sort((a, b) => a - b);
        if (!made.length) { this.info(T('bankFull', this.last + 1 - k.first)); return; }
        s.selected = made[0]; s.picked = new Set(made); s.anchor = made[0];
        this.refresh();
        this.markPicked();
        this.info(T('bankDuplicated', this.marks(made.map((n) => ({ n })))));
        return;
      }
      case 'del': {
        if (!list.length) return;
        const used = list.filter((x) => x.uses), asked = k.usedText?.(list);
        if (asked !== undefined ? asked && !confirm(asked) : list.length > 1 ? !confirm(T('bankDelMany', list.length, marks(list), used.length)) : used.length && !confirm(T('bankDelUsed', this.label(list[0].n), list[0].uses))) return;
        // Definitions first (bottom up), then the file in one change (one undo step).
        const muc = list.filter((x) => x.muc), fileOnly = list.filter((x) => !x.muc && x.file);
        const { bytes, bad } = this.putList(f.bytes, fileOnly.map((x) => ({ n: x.n, data: null })));
        if (bad.length) { this.info(String(bad[0].err.message || bad[0].err)); return; }
        this.together(() => { if (muc.length) this.dropMuc(muc.map((x) => x.muc)); if (fileOnly.length) this.writeFile(bytes); });
        s.picked = new Set();
        this.refresh();
        const kept = muc.filter((x) => x.file).length;
        this.info(list.length > 1 ? T('bankDeletedN', list.length) + (kept ? ' · ' + T('bankKeptDat', kept, k.fileLabel || 'DAT') : '')
          : T(list[0].muc && list[0].file ? 'bankDelMucKeepDat' : 'bankDeleted', this.label(list[0].n)));
        return;
      }
      case 'edit':
        if (!e) return;
        if (e.muc) {
          if (!e.muc.editable) { this.info(k.badText?.(e.muc) || T('bankFormText')); return; }
          k.editMuc(e.muc);
        } else k.editFile(e.n, e.data, e.name);
        return;
      case 'rename': {
        if (!k.hasNames) return;
        if (!e || !e.file) { this.info(T('bankRenameDatOnly')); return; }
        let name = prompt(T('bankRenamePrompt', k.nameRoom), e.file.name);
        // (one with no room for all of it: as the file would keep it, to take or to change)
        if (k.fitName) name = askFit(name, k.fitName, (n) => T('bankRenameLong', n, k.nameRoom));
        if (name === null || name.trim() === e.file.name) return;
        try { this.put(e.n, e.file.data, name); } catch (err) { this.info(String(err.message || err)); return; }
        this.refresh();
        this.markPicked();
        return;
      }
      case 'renumber': {
        if (!k.renumber) return;
        if (!e || !e.file) { this.info(T('bankRenumberFileOnly', k.fileLabel || 'DAT')); return; }
        // (the numbers of its own choice: a table stays the kind it is)
        const [first, last] = k.range?.(k.choiceOf?.(e.n)) || [k.first, this.last], base = k.choices && k.choiceOf ? first : 0;
        const text = prompt(T('bankRenumberPrompt', this.label(e.n), first - base, last - base), String(e.n - base));
        if (text === null) return;
        const digits = /^(?:@|\?[A-Z]{2})?[ \t]*(\d+)$/i.exec(text.trim()), to = digits ? +digits[1] + base : NaN;
        if (!(to >= first && to <= last)) { this.info(T('bankRenumberBad', first - base, last - base)); return; }
        if (to === e.n) return;
        if (k.renumberTo) {
          let done;
          try { done = await k.renumberTo(e.n, to); } catch (err) { this.info(String(err.message || err)); return; }
          if (!done) return;
          if (this.k !== k) return;
          s.selected = to; s.picked = new Set([to]); s.anchor = to;
          this.refresh();
          this.markPicked();
          this.info(done);
          return;
        }
        // The two change places when the number is taken in the file.
        const other = this.entry(to)?.file || null;
        const { bytes, bad } = this.putList(f.bytes, [{ n: to, data: e.file.data, name: e.file.name }, { n: e.n, data: other ? other.data : null, name: other?.name }]);
        if (bad.length) { this.info(String(bad[0].err.message || bad[0].err)); return; }
        this.writeFile(bytes);
        const from = e.n;
        s.selected = to; s.picked = new Set([to]); s.anchor = to;
        this.refresh();
        this.markPicked();
        this.info(T(other ? 'bankSwapped' : 'bankRenumbered', this.label(from), this.label(to)));
        return;
      }
      case 'takeOut': {
        if (!k.takeOut || !list.length) return;
        try { this.info(await k.takeOut(list)); } catch (err) { this.info(String(err.message || err)); }
        return;
      }
      case 'takeText': {
        if (!k.takeText || !list.length) return;
        try { this.info(k.takeText(list)); } catch (err) { this.info(String(err.message || err)); }
        return;
      }
      case 'newFile': {
        if (!k.newFile) return;
        const name = prompt(T('bankNewFilePrompt') + (f.bytes ? '\n' + T('bankNewFileKeeps', f.name) : ''), k.defaultFile);
        if (name === null || !name.trim()) return;
        const file = k.fileNameOf(name.trim());
        if (k.taken(file) && !confirm(T('bankNewFileTaken', file))) return;
        const bytes = k.newFile(file);
        s.picked = new Set(); s.selected = null; s.targetChosen = false;
        if (!k.setFile(bytes, { name: file, link: true })) k.saved?.();
        f.place = undefined;
        this.refresh();
        this.info(T('bankNewFileMade', file));
        return;
      }
      case 'toDat': {
        // Every MUC entry for a kind whose MUC entries replace the file (one left behind would
        // keep the file unused), else the picked ones.
        const moving = k.whole ? this.entries.filter((x) => x.muc) : list.filter((x) => x.muc);
        if (!moving.length) { this.info(T('bankToDatNeedsMuc')); return; }
        if (k.moveIn) {
          const { text, numbers } = await k.moveIn(moving);
          if (numbers?.length && this.k === k) { s.picked = new Set(numbers); s.selected = s.anchor = numbers[0]; }
          this.refresh();
          if (this.k === k) this.info(text);
          return;
        }
        if (!this.moveToFile(moving)) return;
        this.refresh();
        const name = f.name || k.defaultFile;
        this.info((k.whole ? T('bankMovedAllToDat', moving.length, name) : moving.length > 1 ? T('bankMovedN', moving.length, name) : T('bankMovedToDat', this.label(moving[0].n), name)));
        return;
      }
      case 'toMuc': {
        if (k.whole) {
          if (!this.entries.some((x) => x.file)) { this.info(T('bankToMucNeedsDat')); return; }
          const copied = this.keepFileInMuc();
          this.refresh();
          this.info(copied ? T('bankCopiedAll', copied) : T('bankAlreadyMuc'));
          return;
        }
        // (a definition that only names the file's entry gives way to one of its own)
        const copying = list.filter((x) => x.file && (!x.muc || k.namesFile?.(x.muc)));
        if (!copying.length) { this.info(T(list.some((x) => x.file) ? 'bankAlreadyMuc' : 'bankToMucNeedsDat')); return; }
        const check = k.watch?.();
        for (const x of copying.sort((a, b) => (b.muc?.row || 0) - (a.muc?.row || 0))) if (x.muc) k.ownMuc(x.muc); else k.addMuc(x.n, x.file.data, x.name);
        this.refresh();
        const done = copying.length > 1 ? T('bankCopiedN', copying.length) : T('bankCopiedToMuc', this.label(copying[0].n));
        this.info(done);
        const said = await check?.();
        if (said && this.k === k) { this.refresh(); this.info(said.undone ? said.text : `${done} · ${said.text}`); }
        return;
      }
      case 'import': {
        const picked = await this.choose(k.accept, true);
        if (picked.length) await this.importFiles(picked);
        return;
      }
      case 'folder': {
        if (!k.folder) return;
        const all = await this.choose('', true, '.bank-pick-folder');
        const path = (f) => f.webkitRelativePath || f.name;
        const found = all.filter((f) => k.folder.test(f.name)).sort((a, b) => path(a).localeCompare(path(b), undefined, { numeric: true }));
        if (!found.length) { this.info(T('bankFolderNone_' + k.id)); return; }
        await this.importFiles(found);
        return;
      }
      case 'load': {
        const [file] = await this.choose(k.loadAccept || '.dat', false);
        if (!file) return;
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (!k.validFile(bytes)) { this.info(T('bankNotDat_' + k.id, file.name)); return; }
        if (k.mayReplace && !(await k.mayReplace(file.name, bytes))) return;
        if (!k.setFile(bytes, { name: file.name, link: true })) k.saved?.();
        s.targetChosen = false;
        f.place = undefined;
        this.refresh();
        this.info(T('bankLoaded_' + k.id, file.name, (k.read(bytes) || []).length));
        return;
      }
      case 'save': {
        if (f.bytes) { this.o.download(f.name || k.defaultFile, f.bytes); if (k.saved) { k.saved(); this.render(); } return; }
        // No file yet: one made from the MUC's entries (same numbers).
        const { bytes, bad } = this.putList(null, this.entries.filter((x) => x.muc).map((x) => ({ n: x.n, data: x.muc.data, name: x.name || (k.group ? '' : `muc${x.n}`.slice(0, 6)) })));
        if (bad.length) { this.info(String(bad[0].err.message || bad[0].err)); return; }
        if (!bytes) { this.info(T('bankEmpty_' + k.id)); return; }
        this.o.download(k.defaultFile, bytes);
        this.info(T('bankSavedFromMuc'));
        return;
      }
      case 'undo': {
        this.step(true);
        return;
      }
      case 'redo': this.step(false); return;
      // Key-only actions.
      case 'listen': if (e) (k.listen || k.preview)(e.data, e); return;
      case 'write': if (e) { this.o.insertAt(this.written(e.n)); this.focus(); } return;
      case 'target': {
        s.target = s.target === 'dat' ? 'muc' : 'dat';
        s.targetChosen = true;
        this.root.querySelector('.bank-target').value = s.target;
        this.info(T('bankTargetNow', s.target === 'dat' ? k.fileLabel || 'DAT' : 'MUC'));
        return;
      }
      case 'empty': this.showEmpty = !this.showEmpty; this.render(); return;
      case 'keys': this.info(T('bankKeys', k.fileLabel || 'DAT')); return;
      case 'tab1': case 'tab2': case 'tab3': case 'tab4': {
        // (a group's key again: its next inner tab)
        const k = this.tabs()[+what.slice(3) - 1], subs = this.subs();
        if (k) { this.setKind(k === this.k && subs.length ? subs[(subs.indexOf(k) + 1) % subs.length].id : k.id); this.focus(); }
        return;
      }
    }
  }

  choose(accept, multiple, from = null) {
    return new Promise((resolve) => {
      const input = from ? this.root.querySelector(from) : this.pick;
      input.accept = accept;
      input.multiple = multiple;
      input.value = '';
      input.onchange = () => resolve([...input.files]);
      input.click();
    });
  }

  // Entries from other files, added after the ones there are (to the file, or as
  // definitions in the MUC); one the bank already has is not added again.
  async importFiles(fileList) {
    const T = this.o.t, k = this.k, id = this.kind;
    const lists = new Map([[id, []]]), none = [], notes = [];
    k.importBegin?.(fileList.length);
    for (const file of fileList) {
      let found;
      try { found = await k.importFile(file.name, new Uint8Array(await file.arrayBuffer())); }
      catch (err) { console.warn(err); found = []; }
      if (found.note) notes.push(found.note);
      if (!found.length && !found.other) { if (!found.note) none.push(file.name); continue; }
      lists.get(id).push(...found);
      for (const [other, list] of Object.entries(found.other || {})) lists.set(other, [...(lists.get(other) || []), ...list]);
    }
    const said = [];
    for (const [other, list] of lists) {
      if (other !== id && !list.length) continue;
      if (other === id && !list.length && [...lists.values()].some((x) => x.length)) continue;
      this.kind = other;
      this.load();
      if (other !== id) this.s.target = 'dat';
      said.push((other !== id ? `${this.k.sub}: ` : '') + this.addEntries(list));
    }
    this.kind = id;
    this.refresh();
    if (this.s.picked.size) this.markPicked();
    if (none.length) said.push(T('bankImportNone_' + k.id, none.join(', ')));
    this.info([...said, ...new Set(notes)].filter(Boolean).join(' · '));
  }

  // -> what to say of it.
  addEntries(found) {
    const T = this.o.t, k = this.k, s = this.s, f = this.f;
    const have = new Set(this.entries.map((x) => k.key(x.data)));
    const taken = new Set(this.entries.map((x) => x.n));
    let added = 0, same = 0, noRoom = 0;
    const notes = [], toMuc = [], toFile = [], fresh = [], moved = [];
    const copied = s.target === 'muc' ? this.keepFileInMuc() : 0;
    for (const v of found) {
      const key = k.key(v.data);
      if (have.has(key)) { same++; continue; }
      const n = v.n !== undefined && v.n !== null && (v.n || k.first === 0) && !taken.has(v.n) && (k.fits?.(v.n) ?? true) ? v.n : this.freeNumber(taken, k.choiceOf && v.n !== undefined ? k.choiceOf(v.n) : null);
      if (n < 0) { noRoom++; continue; }
      const x = { n, data: k.renumbered ? k.renumbered(v.data, n) : v.data, name: v.name, find: v.find };
      (s.target === 'dat' ? toFile : toMuc).push(x);
      if (k.group && v.n !== undefined && v.n !== null && n !== v.n) moved.push(`${this.label(v.n)}→${this.label(n)}`);
      have.add(key);
      taken.add(n);
      fresh.push(n);
      added++;
    }
    if (toFile.length) {
      const link = !f.bytes, made = this.putList(f.bytes, toFile);
      for (const { item, err } of made.bad) { noRoom++; added--; fresh.splice(fresh.indexOf(item.n), 1); notes.push(String(err.message || err)); }
      if (added) this.writeFile(made.bytes, link);
      if (k.note) { notes.push(k.note); k.note = ''; }
    }
    for (const x of toMuc) k.addMuc(x.n, x.data, x.name, x.find);
    // The new ones come out picked, so they can be moved or removed together.
    if (fresh.length) { s.picked = new Set(fresh); s.selected = fresh[0]; s.anchor = fresh[0]; }
    s.message = null;
    return [T('bankImported_' + k.id, added, s.target === 'dat' ? k.fileLabel || 'DAT' : 'MUC'), copied ? T('bankCopiedAll', copied) : '', same ? T('bankImportSame', same) : '', noRoom ? T('bankImportFull', noRoom) : '', moved.length ? T('bankOtherNumbers', moved.slice(0, 12).join(' ') + (moved.length > 12 ? ' …' : '')) : '', ...new Set(notes)].filter(Boolean).join(' · ');
  }
}
