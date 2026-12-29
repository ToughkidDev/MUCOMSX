// The editor of OPL4 MML's envelope tables (?KE pitch, ?VE volume, ?PE pan; docs/OPL4_MML.TXT
// 6.9): the shape as points to drag, L and /, the numbers of one point, changes of the whole
// table, and a listening tone that follows it clock by clock as the compiler runs it
// (opl4-table.js), or one of the song's instruments played with the table by the song's own compiler
// and the emulated OPL4. Apply writes the {…} of the definition, in the song or in its package (.o4w).

import { RANGE, MAX_CLOCKS, TableRun, clockMs, copyTable, drawTable, howUsed, layout, tableAt, valueRange, writeTable } from './opl4-table.js';
import { clockTimer, pickText, timerMs } from './opl4-pack-edit.js';
import { onlyButton, placeLine, placeText, placeTitle, wireName } from './edit-place.js';

const TEXT = {
  title: { en: { KE: 'pitch envelope (cents)', VE: 'volume envelope (0-255)', PE: 'pan envelope (-7 left, 7 right)', KT: 'tuning table (cents a note)' }, ko: { KE: '피치 엔벨로프 (센트)', VE: '음량 엔벨로프 (0~255)', PE: '팬 엔벨로프 (-7 왼쪽, 7 오른쪽)', KT: '음높이 표 (음마다 센트)' }, ja: { KE: 'ピッチエンベロープ（セント）', VE: '音量エンベロープ（0〜255）', PE: 'パンエンベロープ（-7左、7右）', KT: '音高の表（音ごとのセント）' } },
  undo: { en: 'Undo', ko: '되돌리기', ja: '元に戻す' },
  redo: { en: 'Redo', ko: '다시 하기', ja: 'やり直し' },
  listen: { en: '▶ Listen', ko: '▶ 듣기', ja: '▶ 試聴' },
  stop: { en: '■ Stop', ko: '■ 멈춤', ja: '■ 停止' },
  listenTip: { en: 'A plain tone that follows this table clock by clock. Play in the toolbar plays the song\'s own instrument.', ko: '이 표를 클럭마다 따라가는 단순한 소리입니다. 곡의 악기로는 툴바의 재생으로 들으세요.', ja: 'この表をクロックごとにたどる単純な音です。曲の楽器ではツールバーの再生で聞けます。' },
  plain: { en: 'plain tone', ko: '단순한 소리', ja: '単純な音' },
  withTip: { en: 'What to listen with: a plain tone, or an instrument the song\'s compiler plays with this table on the emulated OPL4 (so it sounds as in a song)', ko: '무엇으로 들을지: 단순한 소리, 또는 이 표를 건 악기(곡의 컴파일러와 에뮬레이트한 OPL4로 울리므로 곡에서 나는 소리와 같음)', ja: '試聴に使うもの: 単純な音、またはこの表をかけた楽器（曲のコンパイラとエミュレートしたOPL4で鳴らすので曲と同じ音）' },
  withUses: { en: 'taking this table', ko: '이 표를 쓰는 것', ja: 'この表を使うもの' },
  withWav: { en: 'wave instruments', ko: '웨이브 악기', ja: 'ウェーブ楽器' },
  withOpl: { en: 'OPL voices', ko: 'OPL 음색', ja: 'OPL音色' },
  making: { en: 'The OPL4 is playing it…', ko: 'OPL4로 만드는 중…', ja: 'OPL4で生成中…' },
  failed: { en: 'Could not play: ', ko: '울리지 못함: ', ja: '再生できません: ' },
  drag: { en: 'Drag', ko: '끌기', ja: 'ドラッグ' },
  dragTip: { en: 'Drag a point: up and down its value, sideways its time (the points after it stay; with Shift they move too)', ko: '점을 끕니다: 위아래는 값, 좌우는 시간 (뒤의 점들은 제자리. Shift를 누르면 함께 옮겨짐)', ja: '点をドラッグ: 上下で値、左右で時間（後の点はそのまま。Shiftで一緒に動く）' },
  draw: { en: 'Draw', ko: '그리기', ja: '描く' },
  drawTip: { en: 'Draw across the points: each takes the height the pointer passes at (for tables with a value a clock)', ko: '점들 위로 그으면 지나간 높이가 값이 됩니다 (클럭마다 값을 적은 표에 편함)', ja: '点の上をなぞると通った高さが値になります（クロックごとの表に便利）' },
  snap: { en: 'Step', ko: '눈금', ja: '刻み' },
  snapTip: { en: 'Dragged values stop at multiples of this many cents', ko: '끌 때 값이 이 센트의 배수에 멈춥니다', ja: 'ドラッグした値はこのセントの倍数に止まります' },
  zoom: { en: 'Zoom', ko: '확대', ja: '拡大' },
  apply: { en: 'Apply', ko: '적용', ja: '適用' },
  applyTip: { en: 'Write the table into the song and keep editing', ko: '곡에 표를 쓰고 편집을 계속합니다', ja: '表を曲に書き込んで編集を続けます' },
  done: { en: 'Done', ko: '완료', ja: '完了' },
  doneTip: { en: 'Write the table into the song and close', ko: '곡에 표를 쓰고 닫습니다', ja: '表を曲に書き込んで閉じます' },
  cancel: { en: 'Cancel', ko: '취소', ja: 'キャンセル' },
  cancelTip: { en: 'Close without writing the changes', ko: '바꾼 것을 쓰지 않고 닫습니다', ja: '変更を書き込まずに閉じます' },
  hint: { en: 'Drag points. Double-click an empty place to add one. Arrow keys: ↑↓ value (Shift ×10), ←→ previous / next, Alt+←→ clocks, Del removes.', ko: '점을 끄세요. 빈 곳을 두 번 클릭하면 점이 생깁니다. 화살표: ↑↓ 값 (Shift 10배), ←→ 앞뒤 점, Alt+←→ 클럭, Del 삭제.', ja: '点をドラッグ。空いた所をダブルクリックで追加。矢印キー: ↑↓ 値（Shiftで10倍）、←→ 前後の点、Alt+←→ クロック、Delで削除。' },
  point: { en: (i, n) => `Point ${i} of ${n}`, ko: (i, n) => `점 ${i} / ${n}`, ja: (i, n) => `点 ${i} / ${n}` },
  value: { en: { KE: 'Value (cents)', VE: 'Value', PE: 'Value' }, ko: { KE: '값 (센트)', VE: '값', PE: '값' }, ja: { KE: '値（セント）', VE: '値', PE: '値' } },
  clocks: { en: 'Clocks to it (%)', ko: '가는 클럭 (%)', ja: '届くまでのクロック（%）' },
  jump: { en: '0: takes no time, the next part starts here', ko: '0: 시간을 쓰지 않고 다음 구간의 출발점만 옮김', ja: '0: 時間を使わず、次の区間の出発点だけを移す' },
  add: { en: '+ Point', ko: '+ 점', ja: '+ 点' },
  addTip: { en: 'Add a point after this one', ko: '이 점 뒤에 점을 하나 더합니다', ja: 'この点の後に点を追加します' },
  del: { en: 'Delete', ko: '삭제', ja: '削除' },
  loop: { en: 'L from here', ko: '여기부터 되풀이 (L)', ja: 'ここから繰り返し（L）' },
  loopTip: { en: 'At the end the table comes back to the part that leads to this point; press again to stop at the last value', ko: '끝에 닿으면 이 점으로 가는 구간부터 되풀이합니다. 다시 누르면 마지막 값에서 멈춥니다', ja: '終わりに着くとこの点へ向かう区間から繰り返します。もう一度押すと最後の値で止まります' },
  off: { en: 'After key off (/)', ko: '키오프 뒤 (/)', ja: 'キーオフ後（/）' },
  offTip: { en: 'From this point on it is what follows the key off; press again to take the / out', ko: '이 점부터는 키오프 뒤에 가는 구간입니다. 다시 누르면 /를 없앱니다', ja: 'この点からはキーオフ後の区間です。もう一度押すと/を外します' },
  whole: { en: 'Whole table', ko: '표 전체', ja: '表全体' },
  scaleV: { en: 'Values ×%', ko: '값 ×%', ja: '値 ×%' },
  shiftV: { en: 'Values +', ko: '값 +', ja: '値 +' },
  scaleT: { en: 'Clocks ×%', ko: '클럭 ×%', ja: 'クロック ×%' },
  go: { en: 'Do', ko: '실행', ja: '実行' },
  flip: { en: 'Upside down', ko: '위아래 뒤집기', ja: '上下反転' },
  shapes: { en: 'Start from…', ko: '모양에서 시작…', ja: '形から始める…' },
  names: {
    en: { vib: 'Vibrato', late: 'Vibrato after a wait', up: 'Slide up into the note', fall: 'Fall', saw: 'Saw (jumps back)', trill: 'Step up and down', decay: 'Decay', trem: 'Tremolo', swell: 'Swell', lr: 'Left to right', rl: 'Right to left', wave: 'Left and right' },
    ko: { vib: '비브라토', late: '기다렸다가 비브라토', up: '아래에서 올라오기', fall: '떨어지기', saw: '톱니 (튀어 돌아옴)', trill: '계단으로 오르내리기', decay: '줄어들기', trem: '트레몰로', swell: '커지기', lr: '왼쪽에서 오른쪽', rl: '오른쪽에서 왼쪽', wave: '좌우로 되풀이' },
    ja: { vib: 'ビブラート', late: '待ってからビブラート', up: '下から上がる', fall: '落ちる', saw: 'のこぎり（跳んで戻る）', trill: '段で上下', decay: '減衰', trem: 'トレモロ', swell: 'だんだん大きく', lr: '左から右', rl: '右から左', wave: '左右に繰り返し' },
  },
  base: { en: 'Base speed / depth', ko: '기준 속도 / 깊이', ja: '基準の速度 / 深さ' },
  baseTip: { en: 'What a row\'s ?KEn,speed,depth is measured by (?KEn,speed,depth={…}): 100 makes them percents, 256 is as many game drivers count', ko: '줄의 ?KEn,속도,깊이를 재는 기준 (?KEn,속도,깊이={…}). 100이면 퍼센트, 256이면 여러 게임 드라이버의 단위', ja: '行の?KEn,速度,深さを測る基準（?KEn,速度,深さ={…}）。100ならパーセント、256は多くのゲームドライバの単位' },
  trial: { en: 'Listen with', ko: '들을 때', ja: '試聴の条件' },
  how: { en: 'speed, depth, start', ko: '속도, 깊이, 시작', ja: '速度、深さ、開始' },
  howTip: { en: 'As in ?KEn,speed,depth,start of a row. Only for listening: the first use in the song to begin with. Not written into the song. The start is counted in the base speed: with a base of 100, 3200 is 32 clocks in.', ko: '줄의 ?KEn,속도,깊이,시작과 같습니다. 듣기에만 쓰고 곡에는 쓰지 않습니다. 처음 값은 곡에서 이 표를 처음 고른 곳의 것입니다. 시작은 기준속도로 잰 값입니다: 기준속도가 100이면 3200이 32클럭 위치입니다.', ja: '行の?KEn,速度,深さ,開始と同じです。試聴だけに使い、曲には書きません。最初は曲で最初に使われた所の値です。開始は基準速度で数えます: 基準速度が100なら3200が32クロックの位置です。' },
  clock: { en: 'a clock (ms)', ko: '한 클럭 (ms)', ja: '1クロック（ms）' },
  clockTip: { en: 'From the song\'s first t or T. Only for listening.', ko: '곡의 첫 t나 T에서 계산합니다. 듣기에만 씁니다.', ja: '曲の最初のtかTから計算します。試聴だけに使います。' },
  hold: { en: 'key on (clocks)', ko: '누르는 클럭', ja: 'キーオン（クロック）' },
  length: { en: (a, l, r, ms) => `${a} clock${a === 1 ? '' : 's'}` + (l ? `, repeats every ${l}` : '') + (r ? `, ${r} after key off` : '') + ` · ${ms} ms as written`, ko: (a, l, r, ms) => `${a}클럭` + (l ? `, 되풀이 ${l}클럭` : '') + (r ? `, 키오프 뒤 ${r}클럭` : '') + ` · 적힌 그대로 ${ms} ms`, ja: (a, l, r, ms) => `${a}クロック` + (l ? `、繰り返し${l}クロック` : '') + (r ? `、キーオフ後${r}クロック` : '') + ` · 書いたまま${ms} ms` },
  mml: { en: 'In the song', ko: '곡에 쓰이는 형태', ja: '曲に書かれる形' },
  mmlPack: { en: 'As MML', ko: 'MML로', ja: 'MMLで' },
  textTip: { en: 'Edit the text directly, then leave the box', ko: '글을 직접 고치고 칸을 벗어나면 반영됩니다', ja: '直接編集して欄を離れると反映されます' },
  // what is wrong with a table (shown by the preview too)
  number: { en: (p) => `The number is 0 to ${p.high}.`, ko: (p) => `번호는 0~${p.high}입니다.`, ja: (p) => `番号は0〜${p.high}です。` },
  count: { en: (p) => `${p.count} value${p.count === 1 ? '' : 's'}: a table has 12 (c to b, for every octave) or 13 to 128 (a value a semitone).`, ko: (p) => `값이 ${p.count}개입니다: 12개(c~b, 옥타브마다 되풀이)나 13~128개(반음마다 하나)여야 합니다.`, ja: (p) => `値が${p.count}個です: 12個（c〜b、オクターブごとに繰り返し）か13〜128個（半音ごとに1つ）です。` },
  bases: { en: 'Only ?KE takes base values: speed, depth, each 1 to 9999.', ko: '기준값은 ?KE에만, 속도와 깊이 둘까지, 각각 1~9999입니다.', ja: '基準値は?KEだけ、速度と深さの2つまで、各1〜9999です。' },
  bad: { en: (p) => `"${p.text}" is not a value.`, ko: (p) => `"${p.text}"는 값이 아닙니다.`, ja: (p) => `「${p.text}」は値ではありません。` },
  range: { en: (p) => `${p.value} is out of range (${p.low} to ${p.high}).`, ko: (p) => `${p.value}은(는) 범위(${p.low}~${p.high})를 벗어났습니다.`, ja: (p) => `${p.value}は範囲（${p.low}〜${p.high}）の外です。` },
  clocksBad: { en: (p) => `%${p.value}: clocks are ${p.low} to 65535.`, ko: (p) => `%${p.value}: 클럭은 ${p.low}~65535입니다.`, ja: (p) => `%${p.value}: クロックは${p.low}〜65535です。` },
  open: { en: 'The closing } is missing.', ko: '닫는 }가 없습니다.', ja: '閉じる}がありません。' },
  empty: { en: 'The table has no values.', ko: '표에 값이 없습니다.', ja: '表に値がありません。' },
  loopAfter: { en: 'L is written before the /.', ko: 'L은 / 앞에 적습니다.', ja: 'Lは/の前に書きます。' },
  twoLoops: { en: 'A table has one L.', ko: 'L은 표에 하나입니다.', ja: 'Lは表に1つです。' },
  twoSlashes: { en: 'A table has one /.', ko: '/는 표에 하나입니다.', ja: '/は表に1つです。' },
  slashFirst: { en: 'A value comes before the /.', ko: '/ 앞에 값이 있어야 합니다.', ja: '/の前に値が必要です。' },
  loopEmpty: { en: 'Nothing follows the L.', ko: 'L 뒤에 값이 없습니다.', ja: 'Lの後に値がありません。' },
  slashEmpty: { en: 'Nothing follows the /.', ko: '/ 뒤에 값이 없습니다.', ja: '/の後に値がありません。' },
  loopStill: { en: 'Every value after the L has %0: it takes no time.', ko: 'L 뒤가 모두 %0이라 시간이 흐르지 않습니다.', ja: 'Lの後がすべて%0で、時間が進みません。' },
  tail: { en: 'Only a comment may follow the closing }.', ko: '닫는 } 뒤에는 주석만 올 수 있습니다.', ja: '閉じる}の後にはコメントしか書けません。' },
};
const say = (lang, key, ...args) => { const e = TEXT[key], v = e[lang] ?? e.en; return typeof v === 'function' ? v(...args) : v; };
export const tableTitle = (kind, lang) => say(lang, 'title')[kind];
export const tableProblem = (p, lang) => say(lang, p.key === 'clocks' ? 'clocksBad' : p.key, p);
export const tableLength = (t, lang, ms) => {
  const m = layout(t);
  return say(lang, 'length', m.end, t.loop >= 0 ? m.end - m.loopX : 0, t.rel.reduce((s, x) => s + x.n, 0), Math.round(m.end * ms));
};

const p = (...v) => v.map(([a, n = 1]) => ({ v: a, n }));
const SHAPES = {
  KE: { vib: [p([0, 0], [20, 3], [-20, 6], [0, 3]), 1], late: [p([0, 24], [20, 3], [-20, 6], [0, 3]), 1], up: [p([-200, 0], [0, 12]), -1], fall: [p([0, 12], [-1200, 24]), -1], saw: [p([0, 0], [100, 12], [0, 0]), 1], trill: [p([0, 4], [100, 0], [100, 4], [0, 0]), 0] },
  VE: { decay: [p([255], [160, 12], [90, 48]), -1], trem: [p([255], [180, 6], [255, 6]), 1], swell: [p([40], [255, 48]), -1] },
  PE: { lr: [p([-7], [7, 48]), -1], rl: [p([7], [-7, 48]), -1], wave: [p([0], [7, 12], [-7, 24], [0, 12]), 1] },
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));

export class TableEditor {
  // onApply({ table, name }), onOnly({ table }): into the song only (a table of the package);
  // listen({ with, table, pick, notes: [{ midi, clocks }], ms, tail }) -> { pcm } | throws.
  constructor(root, { lang, onApply, onOnly, onClose, audio, volume, colors, listen }) {
    Object.assign(this, { root, lang, onApply, onOnly, onClose, audio, volume, colors, listen });
    this.history = []; this.future = [];
    this.sel = 0; this.mode = 'drag'; this.snap = 1; this.zoom = 1; this.octave = 4;
    this.how = { speed: 100, depth: 100, start: 0 }; this.ms = 8.94; this.hold = 96;
    this.playing = null; this.def = null;
    this.place = null; this.instruments = []; this.with = 'plain'; this.listenId = 0; this.pending = false;
    root.addEventListener('keydown', (e) => this.key(e));
  }
  t(key, ...args) { return say(this.lang(), key, ...args); }
  get isOpen() { return !this.root.hidden; }

  // Where the table is and what it can be heard with: place as edit-place.js has it, instruments
  // [{ id, label, opl, uses }]. The first that takes the table is the one to begin with.
  from({ place = null, instruments = [] } = {}) {
    this.place = place; this.name = place?.name || ''; this.instruments = instruments;
    this.with = instruments.find((x) => x.uses)?.id ?? 'plain';
  }
  result() { return { table: copyTable(this.table), name: this.name.trim() }; }
  // def: a tableAt() result that is `fixed`; lines: the song, for the listening tone's settings.
  open(def, lines, info) {
    this.from(info);
    this.def = def;
    this.table = this.fit(def.table);
    this.history = []; this.future = [];
    this.sel = Math.max(0, def.focus);
    this.zoom = 1; this.mode = 'drag';
    this.how = howUsed(lines, def.table) || { speed: this.table.speed, depth: this.table.depth, start: 0 };
    this.plain = !howUsed(lines, def.table);
    this.ms = Math.round(clockMs(lines) * 100) / 100;
    const m = layout(this.table), loop = this.table.loop >= 0 ? m.end - m.loopX : 0;
    const pace = def.kind === 'KE' && !this.plain ? this.table.speed / this.how.speed : 1;
    this.hold = clamp(Math.min((m.end + (loop ? Math.max(loop * 2, 700 / this.ms) : 200 / this.ms)) * pace, 6000 / this.ms), 1, 9999);
    this.root.hidden = false;
    this.build(); this.render();
  }
  close() { this.stop(); this.root.hidden = true; }
  // Values, clocks and L as the compiler takes them.
  fit(t) {
    const [lo, hi] = RANGE[t.kind], least = t.kind === 'KE' ? 0 : 1, out = copyTable(t);
    if (!out.main.length) out.main.push({ v: t.kind === 'VE' ? 255 : 0, n: 1 });
    for (const x of [...out.main, ...out.rel]) { x.v = clamp(x.v, lo, hi); x.n = clamp(x.n, least, MAX_CLOCKS); }
    if (out.loop >= out.main.length) out.loop = -1;
    if (out.loop >= 0 && out.main.slice(out.loop).every((x) => !x.n)) out.main[out.main.length - 1].n = 1;
    return out;
  }

  // ---------- history ----------
  snapshot() { this.history.push([copyTable(this.table), this.sel]); if (this.history.length > 200) this.history.shift(); this.future = []; }
  step(from, to) { if (!from.length) return; to.push([this.table, this.sel]); [this.table, this.sel] = from.pop(); this.render(); this.again(); }
  undo() { this.step(this.history, this.future); }
  redo() { this.step(this.future, this.history); }
  set(t, sel = this.sel) {
    this.snapshot(); this.table = this.fit(t);
    this.sel = clamp(sel, 0, this.count - 1);
    this.render(); this.again();
  }
  change(fn, sel) { const t = copyTable(this.table); if (fn(t) === false) return; this.set(t, sel); }
  get count() { return this.table.main.length + this.table.rel.length; }
  // The point i as its list and place in it.
  where(t, i) { return i < t.main.length ? [t.main, i] : [t.rel, i - t.main.length]; }
  at(i) { const [l, k] = this.where(this.table, i); return l[k]; }

  add(i = this.sel) {
    this.change((t) => { const [l, k] = this.where(t, i); l.splice(k + 1, 0, { v: l[k].v, n: Math.max(1, l[k].n) }); if (l === t.main && t.loop > k) t.loop++; }, i + 1);
  }
  // Takes the point out; its clocks go to the next one, so the others stay where they are.
  remove(i = this.sel) {
    this.change((t) => {
      const [l, k] = this.where(t, i);
      if (l === t.main && l.length === 1) return false;
      if (l[k + 1] && (l[k + 1].n || !l[k].n)) l[k + 1].n = Math.min(MAX_CLOCKS, l[k + 1].n + l[k].n);
      l.splice(k, 1);
      if (l === t.main && t.loop >= 0 && (t.loop > k || t.loop === l.length)) t.loop--;
    }, Math.max(0, i - (i === this.count - 1 ? 1 : 0)));
  }
  toggleLoop() { this.change((t) => { if (this.sel >= t.main.length) return false; t.loop = t.loop === this.sel ? -1 : this.sel; }); }
  toggleOff() {
    this.change((t) => {
      const all = [...t.main, ...t.rel];
      if (t.rel.length && this.sel === t.main.length) { t.main = all; t.rel = []; }
      else if (this.sel === 0) return false;
      else { t.main = all.slice(0, this.sel); t.rel = all.slice(this.sel); if (t.loop >= t.main.length) t.loop = -1; }
    });
  }

  // ---------- listening ----------
  // The table's value at every clock of a note of `hold` clocks and what follows its key off.
  values() {
    const run = new TableRun(this.table, this.table.kind === 'KE' && !this.plain ? this.how : null), out = [];
    for (let i = 0; i < this.hold; i++) { run.next(); out.push(run.value); }
    if (this.table.rel.length) { run.release(); for (let i = 0; i < 6000 && !run.done; i++) { run.next(); out.push(run.value); } }
    return out;
  }
  play() {
    if (this.with !== 'plain') { this.playNote(); return; }
    const ctx = this.audio();
    if (!ctx) return;
    this.stop();
    const vals = this.values(), dt = this.ms / 1000, t0 = ctx.currentTime + 0.03, len = vals.length * dt, kind = this.table.kind;
    const osc = ctx.createOscillator(), env = ctx.createGain(), pan = ctx.createStereoPanner();
    const wave = ctx.createPeriodicWave(new Float32Array(9), new Float32Array([0, 1, 0.45, 0.3, 0.18, 0.1, 0.07, 0.04, 0.03]));
    osc.setPeriodicWave(wave);
    const freq = 261.6256 * 2 ** (this.octave - 4), loud = 0.3 * this.volume();
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, t0 - 0.02);
    env.gain.linearRampToValueAtTime(kind === 'VE' ? loud * vals[0] / 255 : loud, t0);
    let was = null;
    vals.forEach((v, i) => {
      if (v === was) return;
      was = v;
      const at = t0 + i * dt;
      if (kind === 'KE') osc.frequency.setValueAtTime(freq * 2 ** (v / 1200), at);
      else if (kind === 'VE') env.gain.setTargetAtTime(loud * v / 255, at, 0.002);
      else pan.pan.setValueAtTime(v / 7, at);
    });
    env.gain.setTargetAtTime(0, t0 + len, 0.03);
    osc.connect(env).connect(pan).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + len + 0.2);
    const mine = { osc, pan, frame: 0 };
    osc.onended = () => { if (this.playing === mine) this.stop(); };
    this.playing = mine;
    const show = () => {
      if (this.playing !== mine) return;
      const i = Math.floor((ctx.currentTime - t0) / dt);
      this.mark = i >= 0 && i < vals.length ? vals[i] : undefined;
      this.draw();
      mine.frame = requestAnimationFrame(show);
    };
    show();
    this.listenButton();
  }
  // The note with the instrument chosen: its marker runs over the table as the plain tone's does.
  playNote() {
    const t = this.table, vals = this.values(), dt = timerMs(clockTimer(this.ms)) / 1000;
    const how = t.kind === 'KE' && !this.plain ? { ...this.how } : {};
    this.playReal({ pick: pickText(t.kind, { n: t.n, ...how }), notes: [{ midi: 12 * (this.octave + 1), clocks: this.hold }], tail: t.rel.reduce((s, x) => s + x.n, 0) * dt * 1000 + 700 },
      (at) => { const i = Math.floor(at / dt); return i >= 0 && i < vals.length ? vals[i] : undefined; });
  }
  // what: the pick and the notes for `listen`; mark(seconds) -> what draw() marks.
  async playReal(what, mark, one = false) {
    const ctx = this.audio();
    if (!ctx || !this.listen) return;
    this.stop();
    const id = ++this.listenId;
    this.pending = true;
    this.say(this.t('making'));
    let pcm;
    try { ({ pcm } = await this.listen({ with: this.with, table: copyTable(this.table), ms: this.ms, ...what })); }
    catch (e) { if (id === this.listenId) { this.pending = false; this.say(this.t('failed') + (e.message || e)); } return; }
    if (id !== this.listenId || this.root.hidden) return;
    this.pending = false;
    this.say('');
    const frames = pcm.length >> 1, buffer = ctx.createBuffer(2, Math.max(1, frames), 44100), L = buffer.getChannelData(0), R = buffer.getChannelData(1);
    for (let i = 0; i < frames; i++) { L[i] = pcm[2 * i] / 32768; R[i] = pcm[2 * i + 1] / 32768; }
    const src = ctx.createBufferSource(), gain = ctx.createGain(), t0 = ctx.currentTime + 0.02;
    gain.gain.value = this.volume();
    src.buffer = buffer; src.connect(gain).connect(ctx.destination); src.start(t0);
    const mine = { osc: src, pan: gain, frame: 0, one };
    src.onended = () => { if (this.playing === mine) this.stop(); };
    this.playing = mine;
    const show = () => {
      if (this.playing !== mine) return;
      this.mark = mark(ctx.currentTime - t0);
      this.draw();
      mine.frame = requestAnimationFrame(show);
    };
    show();
    this.listenButton();
  }
  say(text) { const el = this.root.querySelector('.te-say'); if (el) el.textContent = text; }
  stop() {
    this.listenId++; this.pending = false; this.say('');
    if (!this.playing) return;
    const { osc, pan, frame } = this.playing;
    this.playing = null; this.mark = undefined;
    cancelAnimationFrame(frame);
    try { osc.stop(); } catch { /* already ended */ }
    pan.disconnect();
    this.listenButton(); this.draw();
  }
  again() { if (this.playing || this.pending) this.play(); }
  listenButton() {
    const b = this.root.querySelector('[data-act="listen"]');
    if (b) { b.textContent = this.t(this.playing ? 'stop' : 'listen'); b.setAttribute('aria-pressed', String(!!this.playing)); }
  }

  // ---------- UI ----------
  // What ?KE and ?KT tables have in common: the choice of what to listen with, the line that says
  // where the table is, and the buttons that write it.
  withSelect() {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), list = this.instruments;
    if (!this.listen || !list.length) return '';
    const group = (label, xs) => (xs.length ? `<optgroup label="${esc(label)}">${xs.map((x) => `<option value="${esc(x.id)}"${x.id === this.with ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</optgroup>` : '');
    return `<select class="te-with" title="${esc(this.t('withTip'))}" aria-label="${esc(this.t('withTip'))}"><option value="plain">${this.t('plain')}</option>${group(this.t('withUses'), list.filter((x) => x.uses))}${group(this.t('withWav'), list.filter((x) => !x.uses && !x.opl))}${group(this.t('withOpl'), list.filter((x) => !x.uses && x.opl))}</select>`;
  }
  endButtons(btn) {
    const pack = this.place?.pack, P = (k) => placeText(this.lang(), k);
    return `<span class="te-say" aria-live="polite"></span><span class="spacer"></span>
        ${onlyButton(this.lang(), this.place)}${btn('apply', this.t('apply'), pack ? P('applyPack') : this.t('applyTip'))}${btn('done', this.t('done'), pack ? P('donePack') : this.t('doneTip'), 'primary')}${btn('cancel', this.t('cancel'), this.t('cancelTip'))}`;
  }
  placeLine() { return placeLine(this.lang(), this.place, this.name); }
  title() { const w = placeTitle(this.lang(), this.place); return w ? ` · ${w}` : ''; }
  endActs() {
    return {
      apply: () => this.onApply(this.result()),
      done: () => { if (this.onApply(this.result()) === false) return; this.close(); this.onClose(); },
      cancel: () => { this.close(); this.onClose(); },
      only: () => { const r = this.result(); this.close(); this.onOnly(r); },
    };
  }
  wirePlace() {
    const name = this.root.querySelector('.ep-name'), sel = this.root.querySelector('.te-with');
    // (this.name is the one entered last: what is only typed, or given up in the question, is not the table's)
    if (name) wireName(name, { lang: this.lang, get: () => this.name, set: (v) => { this.name = v; } });
    if (sel) sel.onchange = () => { this.with = sel.value; this.stop(); this.render(); this.play(); };
  }

  build() {
    if (!this.def) return;
    const T = (k) => this.t(k), kind = this.table.kind, [lo, hi] = RANGE[kind], ke = kind === 'KE';
    const btn = (act, label, tip = '', cls = '') => `<button type="button" class="btn small ${cls}" data-act="${act}" title="${tip}">${label}</button>`;
    this.root.innerHTML = `
      <div class="we-bar">
        <b class="we-title"></b>
        <span class="tool-group">${btn('undo', '↶ ' + T('undo'))}${btn('redo', '↷ ' + T('redo'))}</span>
        ${btn('listen', T('listen'), T('listenTip'))}${this.withSelect()}
        <select class="we-oct" aria-label="${placeText(this.lang(), 'octave')}">${[2, 3, 4, 5, 6].map((o) => `<option value="${o}"${o === this.octave ? ' selected' : ''}>o${o} C</option>`).join('')}</select>
        <span class="tool-group" role="group"><button type="button" class="btn small" data-mode="drag" title="${T('dragTip')}">${T('drag')}</button><button type="button" class="btn small" data-mode="draw" title="${T('drawTip')}">${T('draw')}</button></span>
        ${ke ? `<label class="te-in" title="${T('snapTip')}">${T('snap')} <select data-in="snap">${[1, 5, 10, 25, 50, 100].map((x) => `<option${x === this.snap ? ' selected' : ''}>${x}</option>`).join('')}</select></label>` : ''}
        <label class="te-in">${T('zoom')} <input type="range" min="1" max="12" step="0.5" data-in="zoom" value="${this.zoom}"></label>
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
            <label class="te-row"><span>${T('value')[kind]}</span><input type="number" data-in="v" min="${lo}" max="${hi}"></label>
            <label class="te-row"><span>${T('clocks')}</span><input type="number" data-in="n" min="${ke ? 0 : 1}" max="${MAX_CLOCKS}"${ke ? ` title="${T('jump')}"` : ''}></label>
            <div class="te-row">${btn('add', T('add'), T('addTip'))}${btn('del', T('del'))}</div>
            <div class="te-row">${btn('loop', T('loop'), T('loopTip'))}${btn('off', T('off'), T('offTip'))}</div>
          </div>
          <div class="te-box">
            <b>${T('whole')}</b>
            <div class="te-row"><span>${T('scaleV')}</span><input type="number" data-tool="scaleV" value="50" aria-label="${T('scaleV')}">${btn('scaleV', T('go'))}</div>
            <div class="te-row"><span>${T('shiftV')}</span><input type="number" data-tool="shiftV" value="${ke ? 10 : 1}" aria-label="${T('shiftV')}">${btn('shiftV', T('go'))}</div>
            <div class="te-row"><span>${T('scaleT')}</span><input type="number" data-tool="scaleT" min="1" value="200" aria-label="${T('scaleT')}">${btn('scaleT', T('go'))}</div>
            <div class="te-row">${btn('flip', T('flip'))}<select data-in="shape" aria-label="${T('shapes')}"><option value="">${T('shapes')}</option>${Object.keys(SHAPES[kind]).map((k) => `<option value="${k}">${T('names')[k]}</option>`).join('')}</select></div>
            ${ke ? `<div class="te-row" title="${T('baseTip')}"><span>${T('base')}</span><input type="number" data-in="speed" min="1" max="9999" aria-label="${T('base')} 1"><input type="number" data-in="depth" min="1" max="9999" aria-label="${T('base')} 2"></div>` : ''}
          </div>
          <div class="te-box">
            <b>${T('trial')}</b>
            ${ke ? `<div class="te-row" title="${T('howTip')}"><span>${T('how')}</span><input type="number" data-how="speed" min="1" max="9999" aria-label="${T('how')} 1"><input type="number" data-how="depth" min="-9999" max="9999" aria-label="${T('how')} 2"><input type="number" data-how="start" min="0" max="9999" aria-label="${T('how')} 3"><output class="ow-clocks"></output></div>` : ''}
            <label class="te-row"><span>${T('hold')}</span><input type="number" data-in="hold" min="1" max="9999"></label>
            <label class="te-row" title="${T('clockTip')}"><span>${T('clock')}</span><input type="number" data-in="ms" min="0.3" max="1000" step="0.01"></label>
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
    const [lo, hi] = RANGE[this.table.kind];
    const tool = (k) => Number(q(`[data-tool="${k}"]`).value) || 0;
    const each = (fn) => this.change((t) => { for (const x of [...t.main, ...t.rel]) fn(x); });
    const acts = {
      undo: () => this.undo(), redo: () => this.redo(),
      listen: () => (this.playing || this.pending ? this.stop() : this.play()),
      ...this.endActs(),
      prev: () => this.pick(this.sel - 1), next: () => this.pick(this.sel + 1),
      add: () => this.add(), del: () => this.remove(), loop: () => this.toggleLoop(), off: () => this.toggleOff(),
      scaleV: () => { const f = tool('scaleV') / 100; each((x) => { x.v = Math.sign(x.v * f) * Math.round(Math.abs(x.v * f)); }); },
      shiftV: () => { const d = tool('shiftV'); each((x) => { x.v += d; }); },
      scaleT: () => { const f = tool('scaleT') / 100; if (f > 0) each((x) => { if (x.n) x.n = Math.max(1, Math.round(x.n * f)); }); },
      flip: () => each((x) => { x.v = this.table.kind === 'VE' ? 255 - x.v : -x.v; }),
    };
    all('[data-act]').forEach((b) => {
      const box = q(`[data-tool="${b.dataset.act}"]`);
      // (an empty box is no number: nothing changes)
      b.onclick = box ? () => { if (box.value.trim() === '') box.focus(); else acts[b.dataset.act](); } : acts[b.dataset.act];
    });
    this.wirePlace();
    all('[data-mode]').forEach((b) => { b.onclick = () => { this.mode = b.dataset.mode; this.render(); }; });
    q('.we-oct').onchange = (e) => { this.octave = +e.target.value; this.play(); };
    const on = (k, fn) => { const el = q(`[data-in="${k}"]`); if (el) el.addEventListener('change', () => fn(el.value, el)); };
    on('snap', (v) => { this.snap = +v; });
    q('[data-in="zoom"]').addEventListener('input', (e) => { this.zoom = +e.target.value; this.draw(); this.reveal(); });
    on('v', (v) => this.change((t) => { const [l, k] = this.where(t, this.sel); l[k].v = clamp(v, lo, hi); }));
    on('n', (v) => this.change((t) => { const [l, k] = this.where(t, this.sel); l[k].n = clamp(v, 0, MAX_CLOCKS); }));
    for (const k of ['speed', 'depth']) on(k, (v) => this.change((t) => { t[k] = clamp(v, 1, 9999); }));
    on('hold', (v) => { this.hold = clamp(v, 1, 9999); this.render(); this.again(); });
    on('ms', (v) => { this.ms = Math.max(0.3, Math.min(1000, Number(v) || 8.94)); this.render(); this.again(); });
    on('shape', (v, el) => {
      el.value = '';
      const s = SHAPES[this.table.kind][v];
      if (s) this.change((t) => { t.main = s[0].map((x) => ({ ...x })); t.loop = s[1]; t.rel = []; }, 0);
    });
    all('[data-how]').forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.how;
      this.how = { ...(this.plain ? { speed: this.table.speed, depth: this.table.depth, start: 0 } : this.how) };
      this.how[k] = k === 'speed' ? clamp(el.value, 1, 9999) : k === 'depth' ? clamp(el.value, -9999, 9999) : clamp(el.value, 0, 9999);
      this.plain = this.how.speed === this.table.speed && this.how.depth === this.table.depth && !this.how.start;
      this.render(); this.again();
    }));
    const text = q('.fe-text');
    text.addEventListener('change', () => {
      const d = tableAt([...text.value.split('\n'), ...(this.def.n > 255 ? ['#opl4wavs'] : [])], 1);
      const wrong = !d ? this.t('bad', { text: text.value.split('\n')[0].slice(0, 20) }) : d.kind !== this.def.kind || d.n !== this.def.n ? this.t('bad', { text: d.head[1].trim() })
        : d.problems.filter((x) => x.key !== 'tail').map((x) => tableProblem(x, this.lang())).join(' ');
      q('.we-bad').textContent = wrong;
      if (!wrong) this.set(d.table);
    });
    this.pointer(q('.te-canvas'));
    new ResizeObserver(() => this.draw()).observe(q('.te-scroll'));
  }

  pick(i) { this.sel = clamp(i, 0, this.count - 1); this.render(); this.reveal(); }
  // Scrolls the zoomed graph to the point chosen.
  reveal() {
    const box = this.root.querySelector('.te-scroll'), pt = this.view?.map.points[this.sel];
    if (!pt || box.scrollWidth <= box.clientWidth) return;
    const x = this.view.x(pt.x);
    if (x < box.scrollLeft + 50 || x > box.scrollLeft + box.clientWidth - 30) box.scrollLeft = x - box.clientWidth / 2;
  }

  pointer(canvas) {
    const pos = (e) => { const r = canvas.getBoundingClientRect(), s = r.width / canvas.clientWidth || 1; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
    const near = (x, y) => {
      let best = -1, d = 14 * 14;
      for (const pt of this.view.map.points) {
        const k = (this.view.x(pt.x) - x) ** 2 + (this.view.y(pt.v) - y) ** 2;
        if (k < d || (k === d && pt.i === this.sel)) { d = k; best = pt.i; }
      }
      return best;
    };
    const round = (v) => clamp(Math.round(v / this.snap) * this.snap, ...RANGE[this.table.kind]);
    if (this.table.kind !== 'KE') this.snap = 1;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button || !this.view) return;
      const [x0, y0] = pos(e), view = this.view, before = copyTable(this.table), i = near(x0, y0);
      let moved = false;
      const start = () => { if (!moved) { moved = true; this.history.push([before, this.sel]); if (this.history.length > 200) this.history.shift(); this.future = []; } };
      let move;
      if (this.mode === 'draw') {
        let last = null;
        move = (x, y) => {
          // every point between the last place and this one takes the height of the line there
          const [ax, ay] = last || [x, y], from = Math.min(ax, x), to = Math.max(ax, x);
          last = [x, y];
          let hits = view.map.points.filter((pt) => view.x(pt.x) >= from && view.x(pt.x) <= to);
          if (!hits.length) { const c = view.map.points.reduce((a, b) => (Math.abs(view.x(b.x) - x) < Math.abs(view.x(a.x) - x) ? b : a)); if (Math.abs(view.x(c.x) - x) < 6) hits = [c]; }
          if (!hits.length) return;
          start();
          for (const pt of hits) {
            const px = view.x(pt.x), f = ax === x ? 1 : Math.max(0, Math.min(1, (px - ax) / (x - ax)));
            this.at(pt.i).v = round(view.value(ay + (y - ay) * f));
            this.sel = pt.i;
          }
        };
      } else {
        if (i < 0) return;
        this.sel = i;
        const pt = view.map.points[i], [l, k] = this.where(before, i), n0 = l[k].n, after = l[k + 1]?.n;
        const least = this.table.kind === 'KE' ? (n0 ? 1 : 0) : 1;
        move = (x, y, shift) => {
          if (!moved && Math.hypot(x - x0, y - y0) < 3) return;
          start();
          const t = this.table = copyTable(before), [m, j] = this.where(t, i);
          // (what was only nudged sideways keeps its value, and the other way round)
          m[j].v = Math.abs(y - y0) < 3 ? l[k].v : round(pt.v + view.value(y) - view.value(y0));
          let d = Math.abs(x - x0) < 4 ? 0 : Math.round(view.clock(x) - view.clock(x0));
          d = Math.max(d, least - n0);
          const stay = !shift && after;
          if (stay) d = Math.min(d, after - 1);
          m[j].n = Math.min(MAX_CLOCKS, n0 + d);
          if (stay) m[j + 1].n = after - (m[j].n - n0);
        };
      }
      canvas.setPointerCapture(e.pointerId);
      this.hold_ = { range: view.range, total: view.total };       // the scale stays while dragging
      const go = (ev) => { const [x, y] = pos(ev); move(x, y, ev.shiftKey); this.render(); };
      if (this.mode === 'draw') go(e); else this.render();
      const up = () => {
        canvas.removeEventListener('pointermove', go); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
        this.hold_ = null; this.render(); if (moved) this.again();
      };
      canvas.addEventListener('pointermove', go); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    });
    canvas.addEventListener('dblclick', (e) => {
      const [x, y] = pos(e), view = this.view;
      if (this.mode === 'draw' || !view || near(x, y) >= 0) return;
      const c = Math.round(view.clock(x)), v = round(view.value(y)), { map } = view;
      if (c < 0) return;
      // into the part the clock falls in; past the end of the values, after the last one
      const rel = this.table.rel.length && c > map.off;
      const list = map.points.filter((pt) => (pt.part === 'rel') === !!rel), base = rel ? map.off : 0;
      const next = list.find((pt) => pt.x > c);
      if (next) {
        this.change((t) => {
          const [l, k] = this.where(t, next.i), from = next.x - l[k].n, n = Math.max(1, c - from);
          if (l[k].n - n < 1) return false;
          l[k].n -= n; l.splice(k, 0, { v, n });
          if (l === t.main && t.loop > k) t.loop++;
        }, next.i);
      } else {
        const tail = list[list.length - 1], n = Math.max(1, c - (tail ? tail.x : base));
        this.change((t) => { (rel ? t.rel : t.main).push({ v, n }); }, tail.i + 1);
      }
    });
  }

  key(e) {
    const field = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
    if (field) return;
    const k = e.key, z = k.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (z === 'z' && !e.shiftKey) this.undo(); else if (z === 'y' || z === 'z') this.redo(); else return;
      e.preventDefault(); return;
    }
    if (!e.target.classList.contains('te-canvas')) return;
    const [lo, hi] = RANGE[this.table.kind], big = e.shiftKey ? 10 : 1;
    const by = (key, d, a, b) => this.change((t) => { const [l, j] = this.where(t, this.sel), was = l[j][key]; l[j][key] = clamp(was + d, a, b); return l[j][key] !== was; });
    if (k === 'ArrowUp') by('v', big, lo, hi); else if (k === 'ArrowDown') by('v', -big, lo, hi);
    else if (k === 'ArrowLeft') { if (e.altKey) by('n', -big, this.table.kind === 'KE' ? 0 : 1, MAX_CLOCKS); else this.pick(this.sel - 1); }
    else if (k === 'ArrowRight') { if (e.altKey) by('n', big, 0, MAX_CLOCKS); else this.pick(this.sel + 1); }
    else if (k === 'Delete' || k === 'Backspace') this.remove();
    else return;
    e.preventDefault();
  }

  render() {
    if (!this.def || this.root.hidden) return;
    const q = (s) => this.root.querySelector(s), t = this.table, busy = document.activeElement;
    this.sel = clamp(this.sel, 0, this.count - 1);
    const x = this.at(this.sel), put = (s, v) => { const el = q(s); if (el && (el !== busy || el.type === 'number')) el.value = v; };
    q('.we-title').textContent = `?${t.kind}${t.n} · ${this.t('title')[t.kind]}${this.title()}`;
    q('[data-act="undo"]').disabled = !this.history.length;
    q('[data-act="redo"]').disabled = !this.future.length;
    this.root.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === this.mode)));
    q('.te-point').textContent = this.t('point', this.sel + 1, this.count);
    put('[data-in="v"]', x.v); put('[data-in="n"]', x.n);
    put('[data-in="speed"]', t.speed); put('[data-in="depth"]', t.depth);
    const how = this.plain ? { speed: t.speed, depth: t.depth, start: 0 } : this.how;
    for (const k of ['speed', 'depth', 'start']) put(`[data-how="${k}"]`, how[k]);
    const at = q('.ow-clocks');
    if (at) at.textContent = placeText(this.lang(), 'clocks', how.start, this.table.speed);
    put('[data-in="hold"]', this.hold); put('[data-in="ms"]', this.ms);
    q('[data-act="prev"]').disabled = this.sel === 0;
    q('[data-act="next"]').disabled = this.sel === this.count - 1;
    q('[data-act="del"]').disabled = this.sel < t.main.length && t.main.length === 1;
    const loop = q('[data-act="loop"]'), off = q('[data-act="off"]');
    loop.disabled = this.sel >= t.main.length; loop.setAttribute('aria-pressed', String(t.loop === this.sel));
    off.disabled = this.sel === 0; off.setAttribute('aria-pressed', String(t.rel.length > 0 && this.sel === t.main.length));
    q('.te-length').textContent = tableLength(t, this.lang(), this.ms);
    const text = q('.fe-text');
    if (busy !== text) {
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
    this.view = drawTable(canvas, this.table, this.colors(), { focus: this.sel, handles: true, play: this.mark, range: this.hold_?.range, total: this.hold_?.total });
  }
}
