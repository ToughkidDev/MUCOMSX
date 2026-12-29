// The editor of OPL4 MML's tuning tables (?KTn={…}, cents a note; docs/OPL4_MML.TXT 6.9 (6)):
// a bar a semitone over the piano's keys to drag or draw across, the numbers of one note, changes
// of the whole table, tunings to start from, and the scale played with it. The frame, history and
// writing are those of the envelope tables' editor (opl4-table-editor.js).

import { placeText } from './edit-place.js';
import { RANGE, copyTable, drawSteps, entryNote, ktStarts, noteName, tableAt, writeTable } from './opl4-table.js';
import { TableEditor, tableProblem } from './opl4-table-editor.js';
import { clockTimer, pickText, timerMs } from './opl4-pack-edit.js';

const TEXT = {
  hint: { en: 'Drag a bar up or down; drag across to draw over several (Shift: only the first). A click plays the note. Arrow keys: ↑↓ 1 cent (Shift ×10), ←→ previous / next note, Del 0.', ko: '막대를 위아래로 끄세요. 옆으로 그으면 여러 음을 한 번에 그립니다 (Shift: 처음 음만). 클릭하면 그 음이 울립니다. 화살표: ↑↓ 1센트 (Shift 10배), ←→ 앞뒤 음, Del 0으로.', ja: '棒を上下にドラッグ。横になぞると複数の音を描けます（Shift: 最初の音だけ）。クリックでその音が鳴ります。矢印キー: ↑↓ 1セント（Shiftで10倍）、←→ 前後の音、Delで0。' },
  listenTip: { en: 'Plays the scale from the chosen note with this table, on a plain tone. Play in the toolbar plays the song\'s own instrument.', ko: '고른 음부터 음계를 이 표대로 울립니다. 단순한 소리이니 곡의 악기로는 툴바의 재생으로 들으세요.', ja: '選んだ音から音階をこの表で鳴らします。単純な音なので、曲の楽器ではツールバーの再生で聞けます。' },
  both: { en: 'with equal temperament', ko: '평균율과 함께', ja: '平均律と一緒に' },
  bothTip: { en: 'Sounds the untouched note at the same time: the beating shows how far apart they are', ko: '벗어나지 않은 음을 함께 울립니다. 맥놀이가 빠를수록 많이 벗어난 것입니다', ja: 'ずらさない音を同時に鳴らします。うなりが速いほどずれが大きい' },
  note: { en: (i, n, s) => `${s} · ${i} of ${n}`, ko: (i, n, s) => `${s} · ${i} / ${n}`, ja: (i, n, s) => `${s} · ${i} / ${n}` },
  cents: { en: 'Off by (cents)', ko: '벗어나는 양 (센트)', ja: 'ずれ（セント）' },
  start: { en: 'First entry is o1c +', ko: '첫 칸의 음: o1c +', ja: '最初の音: o1c +' },
  startTip: { en: 'The start of ?KTn,start: only to name and play the notes here, taken from the song\'s first use. It is not part of the table and is not written into the song.', ko: '?KTn,시작의 시작입니다. 여기서 음 이름과 듣기에만 쓰며, 곡에서 처음 고른 곳의 값입니다. 표에 들어 있는 것이 아니어서 곡에 쓰지 않습니다.', ja: '?KTn,開始の開始です。ここでの音名と試聴だけに使い、曲で最初に使われた所の値です。表の一部ではないので曲には書きません。' },
  used: { en: 'used in the song', ko: '곡에서 쓰는 시작', ja: '曲で使う開始' },
  count: { en: 'Notes', ko: '음의 수', ja: '音の数' },
  countTip: { en: '12: c to b, the same in every octave. 13 to 128: a value a semitone from the first entry. More notes are added at the end with 0 (from 12: the octave repeated).', ko: '12: c~b, 옥타브마다 같음. 13~128: 첫 칸부터 반음마다 하나. 늘리면 끝에 0이 붙습니다 (12에서 늘리면 옥타브를 되풀이).', ja: '12: c〜b、どのオクターブも同じ。13〜128: 最初から半音ごとに1つ。増やすと終わりに0が付きます（12からはオクターブを繰り返し）。' },
  every: { en: '12 values: the same in every octave', ko: '값 12개: 옥타브마다 되풀이', ja: '値12個: オクターブごとに繰り返し' },
  span: { en: (a, b, n) => `${n} values: ${a} to ${b}, other notes 0`, ko: (a, b, n) => `값 ${n}개: ${a} ~ ${b}, 그 밖의 음은 0`, ja: (a, b, n) => `値${n}個: ${a}〜${b}、その他の音は0` },
  zero: { en: 'All 0', ko: '모두 0', ja: 'すべて0' },
  left: { en: '◀ a semitone', ko: '◀ 반음', ja: '◀ 半音' },
  right: { en: 'a semitone ▶', ko: '반음 ▶', ja: '半音 ▶' },
  moveTip: { en: 'Moves every value one note over (12 values: around the octave; else 0 comes in)', ko: '모든 값을 한 음씩 옆으로 옮깁니다 (값 12개: 옥타브 안에서 돎. 아니면 빈 곳은 0)', ja: 'すべての値を1音ずつ横へ移します（値12個: オクターブ内で回る。他は空いた所が0）' },
  tunings: { en: 'Tuning on c…', ko: 'c 기준 조율…', ja: 'cの調律…' },
  names: {
    en: { just: 'Just intonation', pyth: 'Pythagorean', mean: '1/4-comma meantone', werck: 'Werckmeister III' },
    ko: { just: '순정률', pyth: '피타고라스', mean: '1/4 콤마 중전음률', werck: '베르크마이스터 III' },
    ja: { just: '純正律', pyth: 'ピタゴラス', mean: '1/4コンマ中全音律', werck: 'ヴェルクマイスターIII' },
  },
};
// Cents from equal temperament, c to b, rounded: 5-limit ratios (16/15 9/8 6/5 5/4 4/3 45/32 3/2
// 8/5 5/3 9/5 15/8); pure fifths e- to g+; fifths of 696.58 cents e- to g+; Werckmeister's third.
const TUNINGS = {
  just: [0, 12, 4, 16, -14, -2, -10, 2, 14, -16, 18, -12],
  pyth: [0, 14, 4, -6, 8, -2, 12, 2, 16, 6, -4, 10],
  mean: [0, -24, -7, 10, -14, 3, -21, -3, -27, -10, 7, -17],
  werck: [0, -10, -8, -6, -10, -2, -12, -4, -8, -12, -4, -8],
};
const say = (lang, key, ...args) => { const e = TEXT[key], v = e[lang] ?? e.en; return typeof v === 'function' ? v(...args) : v; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
const [LOW, HIGH] = RANGE.KT;

// "50 values: o3d+ to o7e …", and the starts the song uses.
export function stepsInfo(t, lang, starts) {
  const n = t.main.length, s = starts[0] || 0;
  if (!n) return '';
  if (n === 12) return say(lang, 'every');
  return say(lang, 'span', noteName(n, 0, s), noteName(n, n - 1, s), n) + (starts.some((x) => x) ? ` · ${starts.map((x) => `?KT${t.n}${x ? ',' + x : ''}`).join(' ')}` : '');
}

export class StepsEditor extends TableEditor {
  t(key, ...args) { return key in TEXT ? say(this.lang(), key, ...args) : super.t(key, ...args); }

  open(def, lines, info) {
    this.from(info);
    this.def = def;
    this.table = this.fit(def.table);
    this.history = []; this.future = [];
    this.sel = Math.max(0, def.focus);
    this.zoom = 1; this.snap = 1;
    this.starts = ktStarts(lines, def.n);
    this.start = this.starts[0] || 0;
    this.root.hidden = false;
    this.build(); this.render();
  }
  fit(t) {
    const out = copyTable(t);
    out.loop = -1; out.rel = [];
    while (out.main.length < 12) out.main.push({ v: 0, n: 1 });
    out.main.length = Math.min(128, out.main.length);
    for (const x of out.main) { x.v = clamp(x.v, LOW, HIGH); x.n = 1; }
    return out;
  }
  resize(count) {
    const n = clamp(count, 12, 128);
    this.change((t) => {
      const v = t.main.map((x) => x.v);
      if (n === v.length) return false;
      t.main = Array.from({ length: n }, (_, i) => ({ v: v.length === 12 ? v[(i + this.start) % 12] : v[i] ?? 0, n: 1 }));
    });
  }

  // ---------- listening ----------
  // The notes i… one after another (12 values: up the octave of the box, and its c again).
  play(from = this.sel, count = 0) {
    const ctx = this.audio();
    if (!ctx) return;
    this.stop();
    const n = this.table.main.length, one = count === 1, real = this.with !== 'plain';
    const list = one ? [from] : n === 12 ? Array.from({ length: 13 }, (_, k) => from + k) : Array.from({ length: Math.min(25, n - from) }, (_, k) => from + k);
    if (real) {
      const clocks = Math.max(1, Math.round((one ? 900 : 240) / timerMs(clockTimer(this.ms)))), each = (clocks * timerMs(clockTimer(this.ms))) / 1000;
      const notes = list.map((i) => ({ i, midi: 24 + (n === 12 ? i + (this.octave - 1) * 12 : entryNote(n, i, this.start)), clocks })).filter((x) => x.midi < 120);
      this.playReal({ pick: pickText('KT', { n: this.table.n, start: n === 12 ? 0 : this.start }), notes, tail: 500 }, (at) => { const k = Math.floor(at / each); return k >= 0 && k < notes.length ? notes[k].i % n : undefined; }, one);
      return;
    }
    const len = one ? 0.9 : this.both ? 0.5 : 0.24, t0 = ctx.currentTime + 0.03, out = ctx.createGain(), loud = 0.26 * this.volume();
    const wave = ctx.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, 0.45, 0.3, 0.18, 0.1, 0.07, 0.04, 0.03]));
    out.connect(ctx.destination);
    let osc;
    list.forEach((i, k) => {
      const note = n === 12 ? i + (this.octave - 1) * 12 : entryNote(n, i, this.start), at = t0 + k * len;
      const base = 261.6256 * 2 ** ((note - 36) / 12);                 // o4c is the 36th from o1c
      if (base > ctx.sampleRate / 2.5) return;
      for (const cents of this.both ? [this.table.main[i % n].v, 0] : [this.table.main[i % n].v]) {
        osc = ctx.createOscillator(); const env = ctx.createGain();
        osc.setPeriodicWave(wave); osc.frequency.value = base * 2 ** (cents / 1200);
        env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(loud / (this.both ? 1.6 : 1), at + 0.008);
        env.gain.setValueAtTime(loud / (this.both ? 1.6 : 1), at + len * 0.8); env.gain.linearRampToValueAtTime(0, at + len);
        osc.connect(env).connect(out); osc.start(at); osc.stop(at + len + 0.01);
      }
    });
    if (!osc) { out.disconnect(); return; }
    const mine = { osc: { stop() {} }, pan: out, frame: 0, one }, end = t0 + list.length * len;
    this.playing = mine;
    const show = () => {
      if (this.playing !== mine) return;
      if (ctx.currentTime > end + 0.02) { this.stop(); return; }
      const k = Math.floor((ctx.currentTime - t0) / len);
      this.mark = k >= 0 && k < list.length ? list[k] % n : undefined;
      this.draw();
      mine.frame = requestAnimationFrame(show);
    };
    show();
    this.listenButton();
  }
  // (One note, played by a click, does not turn Listen into Stop.)
  listenButton() {
    const b = this.root.querySelector('[data-act="listen"]'), on = !!this.playing && !this.playing.one;
    if (b) { b.textContent = this.t(on ? 'stop' : 'listen'); b.setAttribute('aria-pressed', String(on)); }
  }
  // (A change while the scale plays: it goes on with the old values; the next Listen has the new.)
  again() {}

  // ---------- UI ----------
  build() {
    if (!this.def) return;
    const T = (k) => this.t(k);
    const btn = (act, label, tip = '', cls = '') => `<button type="button" class="btn small ${cls}" data-act="${act}" title="${tip}">${label}</button>`;
    this.root.innerHTML = `
      <div class="we-bar">
        <b class="we-title"></b>
        <span class="tool-group">${btn('undo', '↶ ' + T('undo'))}${btn('redo', '↷ ' + T('redo'))}</span>
        ${btn('listen', T('listen'), T('listenTip'))}${this.withSelect()}
        <select class="we-oct" aria-label="${placeText(this.lang(), 'octave')}">${[1, 2, 3, 4, 5, 6, 7].map((o) => `<option value="${o}"${o === this.octave ? ' selected' : ''}>o${o}</option>`).join('')}</select>
        <label class="te-in" title="${T('bothTip')}"><input type="checkbox" data-in="both"${this.both ? ' checked' : ''}${this.with !== 'plain' ? ' disabled' : ''}> ${T('both')}</label>
        <label class="te-in" title="${T('snapTip')}">${T('snap')} <select data-in="snap">${[1, 5, 10, 25, 50, 100].map((x) => `<option${x === this.snap ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="te-in">${T('zoom')} <input type="range" min="1" max="6" step="0.5" data-in="zoom" value="${this.zoom}"></label>
        ${this.endButtons(btn)}
      </div>
      ${this.placeLine()}
      <div class="we-main">
        <div class="we-graph">
          <div class="te-scroll"><canvas class="te-canvas" tabindex="0"></canvas></div>
          <p class="we-hint"><span class="we-pos te-length"></span></p>
          <p class="we-hint">${T('hint')}</p>
        </div>
        <div class="we-side te-side">
          <div class="te-box">
            <div class="te-row"><b class="te-point"></b><span class="spacer"></span>${btn('prev', '◀')}${btn('next', '▶')}</div>
            <label class="te-row"><span>${T('cents')}</span><input type="number" data-in="v" min="${LOW}" max="${HIGH}"></label>
          </div>
          <div class="te-box" title="${T('startTip')}">
            <label class="te-row"><span>${T('start')}</span><input type="number" data-in="start" min="0" max="103"></label>
            ${this.starts.length > 1 ? `<div class="te-row"><span>${T('used')}</span>${this.starts.slice(0, 8).map((s) => `<button type="button" class="btn small" data-start="${s}">${s}</button>`).join('')}</div>` : ''}
          </div>
          <div class="te-box">
            <b>${T('whole')}</b>
            <label class="te-row" title="${T('countTip')}"><span>${T('count')}</span><input type="number" data-in="count" min="12" max="128"></label>
            <div class="te-row"><span>${T('scaleV')}</span><input type="number" data-tool="scaleV" value="50" aria-label="${T('scaleV')}">${btn('scaleV', T('go'))}</div>
            <div class="te-row"><span>${T('shiftV')}</span><input type="number" data-tool="shiftV" value="1" aria-label="${T('shiftV')}">${btn('shiftV', T('go'))}</div>
            <div class="te-row">${btn('left', T('left'), T('moveTip'))}${btn('right', T('right'), T('moveTip'))}</div>
            <div class="te-row">${btn('flip', T('flip'))}${btn('zero', T('zero'))}</div>
            <div class="te-row"><select data-in="tuning" aria-label="${T('tunings')}"><option value="">${T('tunings')}</option>${Object.keys(TUNINGS).map((k) => `<option value="${k}">${T('names')[k]}</option>`).join('')}</select></div>
          </div>
        </div>
      </div>
      <div class="we-values">
        <span class="fe-mml-label">${T(this.place?.pack ? 'mmlPack' : 'mml')}:</span>
        <textarea class="fe-text" rows="4" spellcheck="false" aria-label="${T('mml')}" title="${T('textTip')}"></textarea>
        <p class="we-bad"></p>
      </div>`;
    this.wire();
  }

  wire() {
    const q = (s) => this.root.querySelector(s), all = (s) => this.root.querySelectorAll(s);
    const tool = (k) => Number(q(`[data-tool="${k}"]`).value) || 0;
    const each = (fn) => this.change((t) => { t.main.forEach((x, i) => { x.v = fn(x.v, i, t.main.length); }); });
    const move = (d) => this.change((t) => {
      const v = t.main.map((x) => x.v), n = v.length;
      t.main.forEach((x, i) => { x.v = n === 12 ? v[(i - d + 12) % 12] : v[i - d] ?? 0; });
    }, clamp(this.sel + d, 0, this.count - 1));
    const acts = {
      undo: () => this.undo(), redo: () => this.redo(),
      listen: () => ((this.playing && !this.playing.one) || this.pending ? this.stop() : this.play()),
      ...this.endActs(),
      prev: () => this.pick(this.sel - 1), next: () => this.pick(this.sel + 1),
      scaleV: () => { const f = tool('scaleV') / 100; each((v) => Math.sign(v * f) * Math.round(Math.abs(v * f))); },
      shiftV: () => { const d = tool('shiftV'); each((v) => v + d); },
      flip: () => each((v) => -v), zero: () => each(() => 0), left: () => move(-1), right: () => move(1),
    };
    all('[data-act]').forEach((b) => {
      const box = q(`[data-tool="${b.dataset.act}"]`);
      // (an empty box is no number: nothing changes)
      b.onclick = box ? () => { if (box.value.trim() === '') box.focus(); else acts[b.dataset.act](); } : acts[b.dataset.act];
    });
    this.wirePlace();
    all('[data-start]').forEach((b) => { b.onclick = () => { this.start = +b.dataset.start; this.render(); }; });
    q('.we-oct').onchange = (e) => { this.octave = +e.target.value; this.play(); };
    const on = (k, fn) => q(`[data-in="${k}"]`).addEventListener('change', (e) => fn(e.target.value, e.target));
    on('snap', (v) => { this.snap = +v; });
    on('both', (_, el) => { this.both = el.checked; });
    on('v', (v) => this.change((t) => { t.main[this.sel].v = clamp(v, LOW, HIGH); }));
    on('start', (v) => { this.start = clamp(v, 0, 103); this.render(); });
    on('count', (v) => { this.resize(v); this.render(); });
    on('tuning', (k, el) => { el.value = ''; if (TUNINGS[k]) each((_, i, n) => TUNINGS[k][entryNote(n, i, this.start) % 12]); });
    q('[data-in="zoom"]').addEventListener('input', (e) => { this.zoom = +e.target.value; this.draw(); this.reveal(); });
    const text = q('.fe-text');
    text.addEventListener('change', () => {
      // (one of cents, whatever the song around it says)
      const d = tableAt([...text.value.split('\n'), `WAVA ?KT${this.def.n}`, ...(this.def.n > 15 ? ['#opl4wavs'] : [])], 1), first = text.value.split('\n')[0];
      const wrong = !d ? this.t('bad', { text: first.slice(0, 20) }) : d.kind !== 'KT' || d.n !== this.def.n ? this.t('bad', { text: d.head[1].trim() })
        : d.problems.filter((x) => x.key !== 'tail').map((x) => tableProblem(x, this.lang())).join(' ');
      q('.we-bad').textContent = wrong;
      if (!wrong) this.set(d.table);
    });
    this.pointer(q('.te-canvas'));
    new ResizeObserver(() => this.draw()).observe(q('.te-scroll'));
  }

  reveal() {
    const box = this.root.querySelector('.te-scroll');
    if (!this.view || box.scrollWidth <= box.clientWidth) return;
    const x = this.view.x(this.sel);
    if (x < box.scrollLeft + 50 || x > box.scrollLeft + box.clientWidth - 30) box.scrollLeft = x - box.clientWidth / 2;
  }

  pointer(canvas) {
    const pos = (e) => { const r = canvas.getBoundingClientRect(), s = r.width / canvas.clientWidth || 1; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button || !this.view) return;
      const [x0, y0] = pos(e), view = this.view, first = view.index(x0), before = copyTable(this.table), v0 = before.main[first].v;
      let moved = false, last = [x0, y0];
      this.sel = first;
      canvas.setPointerCapture(e.pointerId);
      this.hold_ = { range: view.range };                            // the scale stays while dragging
      const round = (y) => clamp(Math.round(view.value(y) / this.snap) * this.snap, LOW, HIGH);
      const go = (ev) => {
        const [x, y] = pos(ev);
        if (!moved) {
          if (Math.hypot(x - x0, y - y0) < 3) return;
          moved = true;
          this.history.push([before, first]); if (this.history.length > 200) this.history.shift();
          this.future = [];
        }
        const [ax, ay] = last, i = ev.shiftKey ? first : view.index(x), from = ev.shiftKey ? first : view.index(ax);
        last = [x, y];
        // every note between the last place and this one takes the height of the line there
        for (let k = Math.min(from, i); k <= Math.max(from, i); k++) {
          const f = from === i ? 1 : Math.max(0, Math.min(1, (view.x(k) - ax) / (x - ax)));
          this.table.main[k].v = round(ay + (y - ay) * f);
        }
        this.sel = i;
        this.render();
      };
      this.render();
      const up = () => {
        canvas.removeEventListener('pointermove', go); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
        this.hold_ = null; this.render();
        if (!moved || this.table.main[first].v !== v0) this.play(this.sel, 1);
      };
      canvas.addEventListener('pointermove', go); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    });
  }

  key(e) {
    if (e.ctrlKey || e.metaKey || !e.target.classList.contains('te-canvas')) { super.key(e); return; }
    const by = (fn) => this.change((t) => { const x = t.main[this.sel], v = clamp(fn(x.v), LOW, HIGH); if (v === x.v) return false; x.v = v; });
    const big = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowUp') by((v) => v + big); else if (e.key === 'ArrowDown') by((v) => v - big);
    else if (e.key === 'ArrowLeft') this.pick(this.sel - 1); else if (e.key === 'ArrowRight') this.pick(this.sel + 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') by(() => 0);
    else return;
    e.preventDefault();
  }

  render() {
    if (!this.def || this.root.hidden) return;
    const q = (s) => this.root.querySelector(s), t = this.table, n = t.main.length;
    this.sel = clamp(this.sel, 0, n - 1);
    q('.we-title').textContent = `?KT${t.n} · ${super.t('title').KT}${this.title()}`;
    q('[data-act="undo"]').disabled = !this.history.length;
    q('[data-act="redo"]').disabled = !this.future.length;
    q('.te-point').textContent = this.t('note', this.sel + 1, n, noteName(n, this.sel, this.start));
    q('[data-in="v"]').value = t.main[this.sel].v;
    q('[data-in="start"]').value = this.start;
    q('[data-in="start"]').disabled = n === 12;
    q('[data-in="count"]').value = n;
    q('.we-oct').hidden = n !== 12;
    q('[data-in="both"]').disabled = this.with !== 'plain';
    this.root.querySelectorAll('[data-start]').forEach((b) => { b.disabled = n === 12; b.setAttribute('aria-pressed', String(+b.dataset.start === this.start)); });
    q('[data-act="prev"]').disabled = this.sel === 0;
    q('[data-act="next"]').disabled = this.sel === n - 1;
    q('.te-length').textContent = stepsInfo(t, this.lang(), [this.start]);
    const text = q('.fe-text');
    if (document.activeElement !== text) {
      const rows = writeTable(this.def, t);
      text.value = rows.join('\n'); text.rows = Math.max(2, Math.min(8, rows.length));
    }
    this.listenButton();
    this.draw();
  }
  draw() {
    const canvas = this.root.querySelector('.te-canvas');
    if (this.root.hidden || !canvas) return;
    canvas.style.width = `${this.zoom * 100}%`;
    if (!canvas.clientWidth) return;
    this.view = drawSteps(canvas, this.table, this.colors(), { focus: this.sel, handles: true, start: this.start, play: this.mark, range: this.hold_?.range });
  }
}
