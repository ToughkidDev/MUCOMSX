// OPL3 voice editor for the OP3 channels of an OPL4 song, modelled on Furnace's OPL FM
// instrument editor (doc/4-instrument/fm-opl.md): 2 or 4 operators, the algorithm and
// feedback, each operator's envelope (AR DR SL RR), level (TL KSL), tuning (MULT), wave
// (WS) and switches (AM VIB SUS KSR). Listen plays the voice on the OPL4 the page emulates
// (as an OP3 row of a short song), so it is the chip's own sound. Furnace instrument files (.fui) open and
// save here. Apply writes the brace voice (opl-voice.js, docs/OPL4_MML.TXT section 4).

import { ALGS, LIMIT, carriers, check, cleanName, cloneVoice, formatVoice, newVoice, parseVoices,
  readFui, withOps, writeFui } from './opl-voice.js';
import { noteNumber } from './opl4-wave.js';
import { countName, nameRoom, onlyButton, placeLine, placeText, placeTitle, wireName } from './edit-place.js';

export const OP_COLORS = ['#d1495b', '#e09f3e', '#2a9d8f', '#577fd8'];

const TEXT = {
  title: { en: 'OPL FM voice editor (OP3 channels)', ko: 'OPL FM 음색 편집 (OP3 채널)', ja: 'OPL FM音色エディタ（OP3チャンネル）' },
  undo: { en: 'Undo', ko: '되돌리기', ja: '元に戻す' },
  redo: { en: 'Redo', ko: '다시 하기', ja: 'やり直し' },
  listen: { en: '▶ Listen', ko: '▶ 듣기', ja: '▶ 試聴' },
  stop: { en: '■ Stop', ko: '■ 멈춤', ja: '■ 停止' },
  listenTip: { en: 'Play this voice on the emulated OPL4 (the chip itself, not an approximation)', ko: '에뮬레이트한 OPL4로 이 음색을 울립니다 (근사가 아닌 칩 소리)', ja: 'エミュレートしたOPL4でこの音色を鳴らします（近似ではなくチップの音）' },
  rendering: { en: 'The OPL4 is playing it…', ko: 'OPL4로 만드는 중…', ja: 'OPL4で生成中…' },
  listenFailed: { en: 'Could not play: ', ko: '울리지 못함: ', ja: '再生できません: ' },
  patNote: { en: 'one note', ko: '음 하나', ja: '1音' },
  patChord: { en: 'chord', ko: '화음', ja: '和音' },
  patArp: { en: 'arpeggio', ko: '아르페지오', ja: 'アルペジオ' },
  patShort: { en: 'short notes', ko: '짧은 음', ja: '短い音' },
  ops2: { en: '2-op', ko: '2오퍼레이터', ja: '2オペ' },
  ops4: { en: '4-op', ko: '4오퍼레이터', ja: '4オペ' },
  opsTip: { en: 'Operators: 4-operator voices play on OP3A-F only (each takes two OPL channels)', ko: '오퍼레이터 수: 4오퍼레이터 음색은 OP3A~F에서만 (OPL 채널 둘을 씀)', ja: 'オペレータ数: 4オペ音色はOP3A〜Fのみ（OPLチャンネルを2つ使う）' },
  init: { en: 'Init', ko: '초기화', ja: '初期化' },
  initTip: { en: 'Start over from Furnace\'s default OPL voice', ko: 'Furnace의 기본 OPL 음색에서 다시 시작', ja: 'Furnaceの初期OPL音色からやり直す' },
  openFui: { en: 'Open .fui', ko: '.fui 열기', ja: '.fuiを開く' },
  openFuiTip: { en: 'Load a Furnace OPL instrument (.fui) into this voice', ko: 'Furnace의 OPL 악기(.fui)를 이 음색으로 불러오기', ja: 'FurnaceのOPL楽器（.fui）をこの音色に読み込む' },
  saveFui: { en: 'Save .fui', ko: '.fui 저장', ja: '.fui保存' },
  saveFuiTip: { en: 'Save this voice as a Furnace OPL instrument (.fui)', ko: '이 음색을 Furnace의 OPL 악기(.fui)로 저장', ja: 'この音色をFurnaceのOPL楽器（.fui）として保存' },
  fuiLoaded: { en: (f) => `Loaded ${f}.`, ko: (f) => `${f}을(를) 불러왔습니다.`, ja: (f) => `${f}を読み込みました。` },
  fuiBad: { en: (f, m) => `${f}: ${m}`, ko: (f, m) => `${f}: ${m}`, ja: (f, m) => `${f}: ${m}` },
  fuiType: { en: (n) => `not an OPL instrument (Furnace instrument type ${n}${n === 32 ? ', OPL drums' : n === 1 ? ', OPN' : n === 28 ? ', MultiPCM: open it as an OPL4 wave instrument' : ''})`, ko: (n) => `OPL 악기가 아닙니다 (Furnace 악기 종류 ${n}${n === 32 ? ', OPL 드럼' : n === 1 ? ', OPN' : n === 28 ? ', MultiPCM: OPL4 웨이브 악기로 여세요' : ''})`, ja: (n) => `OPL楽器ではありません（Furnace楽器タイプ ${n}${n === 32 ? '、OPLドラム' : n === 1 ? '、OPN' : n === 28 ? '、MultiPCM: OPL4ウェーブ楽器として開いてください' : ''}）` },
  fuiNotFurnace: { en: 'not a Furnace instrument file', ko: 'Furnace 악기 파일이 아닙니다', ja: 'Furnaceの楽器ファイルではありません' },
  fuiIgnored: { en: (l) => `Macros (${l}) are not used: an OP3 channel plays the voice as it is.`, ko: (l) => `매크로(${l})는 쓰지 않습니다: OP3 채널은 음색을 그대로 울립니다.`, ja: (l) => `マクロ（${l}）は使いません: OP3チャンネルは音色をそのまま鳴らします。` },
  fuiClip: { en: (l) => `Values out of OPL range were clipped: ${l}.`, ko: (l) => `OPL 범위를 넘는 값을 잘랐습니다: ${l}.`, ja: (l) => `OPLの範囲外の値を切り詰めました: ${l}。` },
  fuiOff: { en: (l) => `Operators switched off in Furnace are made silent (TL 63): ${l}.`, ko: (l) => `Furnace에서 꺼 둔 오퍼레이터는 무음(TL 63)으로 했습니다: ${l}.`, ja: (l) => `Furnaceでオフのオペレータは無音（TL 63）にしました: ${l}。` },
  apply: { en: 'Apply', ko: '적용', ja: '適用' },
  applyTip: { en: 'Write the voice into the text and keep editing', ko: '음색을 텍스트에 쓰고 계속 편집', ja: '音色をテキストに書き込んで編集を続ける' },
  done: { en: 'Done', ko: '완료', ja: '完了' },
  doneTip: { en: 'Write the voice into the text and return to it', ko: '음색을 텍스트에 쓰고 돌아가기', ja: '音色をテキストに書き込んで戻る' },
  cancel: { en: 'Cancel', ko: '취소', ja: 'キャンセル' },
  cancelTip: { en: 'Return to the text without writing (changes already applied stay)', ko: '쓰지 않고 텍스트로 돌아가기 (이미 적용한 것은 남음)', ja: '書き込まずにテキストへ戻る（適用済みの変更は残る）' },
  alg: { en: 'Algorithm', ko: '알고리즘', ja: 'アルゴリズム' },
  fb: { en: 'Feedback (OP1)', ko: '피드백 (OP1)', ja: 'フィードバック（OP1）' },
  name: { en: 'Name', ko: '이름', ja: '名前' },
  carrier: { en: 'carrier', ko: '캐리어', ja: 'キャリア' },
  modulator: { en: 'modulator', ko: '모듈레이터', ja: 'モジュレータ' },
  carrierNote: { en: 'Heard directly: TL is its loudness; v in the song lowers it further.', ko: '직접 들리는 오퍼레이터: TL이 음량이고, 곡의 v가 여기서 더 줄입니다.', ja: '直接聞こえるオペレータ: TLが音量で、曲のvがさらに下げます。' },
  modulatorNote: { en: 'Shapes the tone: higher TL = less brightness.', ko: '음색을 만드는 오퍼레이터: TL이 클수록 덜 밝아집니다.', ja: '音色を作るオペレータ: TLが大きいほど明るさが減ります。' },
  copy: { en: 'Copy', ko: '복사', ja: 'コピー' },
  paste: { en: 'Paste', ko: '붙여넣기', ja: '貼り付け' },
  copyTip: { en: 'Copy this operator', ko: '이 오퍼레이터 복사', ja: 'このオペレータをコピー' },
  pasteTip: { en: 'Paste the copied operator here', ko: '복사한 오퍼레이터를 여기에 붙여넣기', ja: 'コピーしたオペレータをここに貼り付け' },
  wave: { en: 'Wave (WS)', ko: '파형 (WS)', ja: '波形（WS）' },
  mml: { en: 'In the text', ko: '텍스트에 쓰이는 형태', ja: 'テキストに書かれる形' },
  textTip: { en: 'Edit the numbers directly (FB,ALG then 12 per operator), then leave the box', ko: '숫자를 직접 고친 뒤 칸을 벗어나세요 (FB,ALG 다음 오퍼레이터마다 12개)', ja: '数値を直接編集して欄を離れます（FB,ALGの後に各オペレータ12個）' },
  badText: { en: 'Needs @n:{ FB,ALG and 12 numbers for each of 2 or 4 operators, in range }.', ko: '@n:{ FB,ALG와 오퍼레이터 2개 또는 4개마다 범위 안의 숫자 12개 }가 필요합니다.', ja: '@n:{ FB,ALGと2個または4個の各オペレータの範囲内の数値12個 }が必要です。' },
  approx: { en: 'The drawn wave is computed (full level, no LFO); after Listen the OPL4\'s own wave is drawn over it.', ko: '그린 파형은 계산한 것입니다 (최대 음량, LFO 없음). 듣기를 하면 OPL4가 낸 파형을 겹쳐 그립니다.', ja: '描いた波形は計算値です（最大音量・LFOなし）。試聴するとOPL4が出した波形を重ねて描きます。' },
  computed: { en: 'computed', ko: '계산', ja: '計算' },
  chip: { en: 'OPL4 (emulated)', ko: 'OPL4 (에뮬레이트)', ja: 'OPL4（エミュレート）' },
  AR: { en: 'Attack rate (0-15): how fast the sound rises; 0 = never sounds', ko: '어택 레이트 (0-15): 소리가 올라오는 속도. 0이면 소리가 안 남', ja: 'アタックレート（0-15）: 立ち上がりの速さ。0は鳴らない' },
  DR: { en: 'Decay rate (0-15): fall from the peak to SL', ko: '디케이 레이트 (0-15): 정점에서 SL까지 내려가는 속도', ja: 'ディケイレート（0-15）: ピークからSLまで下がる速さ' },
  SL: { en: 'Sustain level (0-15): where the decay stops, 3 dB a step; 15 = -93 dB', ko: '서스테인 레벨 (0-15): 디케이가 멈추는 높이, 한 단계 3 dB. 15 = -93 dB', ja: 'サステインレベル（0-15）: ディケイが止まる高さ、1段3 dB。15 = -93 dB' },
  RR: { en: 'Release rate (0-15): fall after key off (and after SL when SUS is off)', ko: '릴리스 레이트 (0-15): 키 오프 후 줄어드는 속도 (SUS가 꺼져 있으면 SL 뒤에도)', ja: 'リリースレート（0-15）: キーオフ後に下がる速さ（SUSオフならSLの後も）' },
  TL: { en: 'Total level (0-63): 0.75 dB a step, higher = quieter', ko: '토탈 레벨 (0-63): 한 단계 0.75 dB, 클수록 작음', ja: 'トータルレベル（0-63）: 1段0.75 dB、大きいほど小さい' },
  KSL: { en: 'Key scale level (0-3): higher notes quieter; 0 none, 1 1.5, 2 3, 3 6 dB an octave', ko: '키 스케일 레벨 (0-3): 높은 음일수록 작게. 0 없음, 1 1.5, 2 3, 3 6 dB/옥타브', ja: 'キースケールレベル（0-3）: 高い音ほど小さく。0なし、1 1.5、2 3、3 6 dB/オクターブ' },
  ML: { en: 'Multiple (0-15): frequency × ML; 0 = × 0.5; 11, 13, 14 act as 10, 12, 15', ko: '멀티플 (0-15): 주파수 × ML. 0 = × 0.5. 11, 13, 14는 10, 12, 15로 동작', ja: 'マルチプル（0-15）: 周波数 × ML。0 = × 0.5。11、13、14は10、12、15として動作' },
  AM: { en: 'AM: tremolo from the chip\'s LFO', ko: 'AM: 칩 LFO의 트레몰로', ja: 'AM: チップのLFOによるトレモロ' },
  VIB: { en: 'VIB: vibrato from the chip\'s LFO', ko: 'VIB: 칩 LFO의 비브라토', ja: 'VIB: チップのLFOによるビブラート' },
  EGT: { en: 'SUS (EG type): hold at SL until key off; off = keep falling at RR (a struck sound)', ko: 'SUS (EG 타입): 키 오프까지 SL에서 머묾. 끄면 RR로 계속 줄어듦 (타악기 같은 소리)', ja: 'SUS（EGタイプ）: キーオフまでSLで保持。オフならRRで下がり続ける（打撃音）' },
  KSR: { en: 'KSR: the envelope runs faster on higher notes', ko: 'KSR: 높은 음일수록 엔벨로프가 빨라짐', ja: 'KSR: 高い音ほどエンベロープが速くなる' },
  WS: { en: 'Wave select (0-7): sine, half sine, absolute sine, quarter sine, alternating sine, camel sine, square, logarithmic saw', ko: '파형 (0-7): 사인, 반 사인, 절댓값 사인, 1/4 사인, 번갈은 사인, 낙타 사인, 사각파, 로그 톱니', ja: '波形（0-7）: サイン、半サイン、絶対値サイン、1/4サイン、交互サイン、キャメルサイン、矩形、対数ノコギリ' },
};
// (AR, TL … : also said by the box at the caret, mml-tips.js)
export const FIELD_TEXT = TEXT;

const WS_NAMES = ['sine', 'half', 'abs', 'quarter', 'alt', 'camel', 'square', 'log saw'];
// The sliders, in Furnace's order for OPL; the switches.
const SLIDERS = [['AR', 'AR'], ['DR', 'DR'], ['SL', 'SL'], ['RR', 'RR'], ['TL', 'TL'], ['KSL', 'KSL'], ['MULT', 'ML']];
const SWITCHES = [['AM', 'AM'], ['VIB', 'VIB'], ['SUS', 'EGT'], ['KSR', 'KSR']];
const MULT = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 12, 15, 15];
const KSL_DB = [0, 1.5, 3, 6];

// Where each operator sits in the algorithm pictures (column, row).
const POS = {
  2: [[[0, 0], [1, 0]], [[0, 0], [0, 1]]],
  4: [[[0, 0], [1, 0], [2, 0], [3, 0]], [[2, 0], [0, 1], [1, 1], [2, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1], [1, 2]]],
};

const clampTo = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

// One of the OPL3's eight waves at phase p (0..1), -1..1.
export function waveShape(ws, p) {
  const s = Math.sin(2 * Math.PI * p);
  const half = p < 0.5;
  switch (ws & 7) {
    case 0: return s;
    case 1: return half ? s : 0;
    case 2: return Math.abs(s);
    case 3: return (p % 0.5) < 0.25 ? Math.abs(s) : 0;
    case 4: return half ? Math.sin(4 * Math.PI * p) : 0;
    case 5: return half ? Math.abs(Math.sin(4 * Math.PI * p)) : 0;
    case 6: return half ? 1 : -1;
    default: return half ? 2 ** (-p * 32) : -(2 ** (-(1 - p) * 32));
  }
}

// One period of the voice's output at full envelope level (TL and the wave shapes count;
// phase modulation as the chip does it, OP1 feedback as the average of two outputs).
export function computeWave(v, n = 512) {
  const alg = ALGS[v.ops][v.alg];
  const into = v.op.map(() => []);
  for (const [a, b] of alg.edges) into[b].push(a);
  const amp = v.op.map((o) => 10 ** (-(o.TL * 0.75) / 20));
  const out = new Float32Array(n);
  let p1 = 0, p2 = 0;
  // run three periods so the feedback settles, keep the last
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const o = new Array(v.ops).fill(0);
      for (let k = 0; k < v.ops; k++) {
        let mod = 0;
        if (k === 0 && v.fb) mod = (p1 + p2) * 2 ** (v.fb - 7);
        for (const m of into[k]) mod += 4 * o[m];
        const ph = ((t * MULT[v.op[k].ML] + mod) % 1 + 1) % 1;
        o[k] = amp[k] * waveShape(v.op[k].WS, ph);
      }
      p2 = p1; p1 = o[0];
      if (pass === 2) out[i] = alg.out.reduce((s, k) => s + o[k], 0);
    }
  }
  return out;
}

export class OplEditor {
  // listen: async (voice, notes) => { pcm: Int16Array (stereo, 44.1 kHz) } | throws
  constructor(root, { lang, onApply, onOnly, onClose, audio, volume, colors, listen }) {
    this.root = root;
    this.lang = lang;
    this.onApply = onApply;      // (voice) => void
    this.onOnly = onOnly;        // (voice) => void: into the song only (a voice of its package)
    this.onClose = onClose;
    this.audio = audio;          // () => AudioContext
    this.volume = volume;        // () => 0..1
    this.colors = colors;
    this.listen = listen;
    this.voice = newVoice(2);
    this.n = 1;
    this.history = [];
    this.future = [];
    this.focus = -1;
    this.octave = 4;
    this.pattern = 'note';
    this.clip = null;
    this.playing = null;
    this.capture = null;         // { key, cycle: Float32Array } the chip's wave from the last Listen
    this.message = '';
    this.builtOps = 0;
    this.listenId = 0;
  }

  t(key, ...args) {
    const e = TEXT[key];
    const v = e[this.lang()] ?? e.en;
    return typeof v === 'function' ? v(...args) : v;
  }

  get isOpen() { return !this.root.hidden; }

  // def: { n, voice, place } (a parseVoices entry, or a new voice; place: where it is, edit-place.js).
  open(def) {
    this.def = def;
    this.n = def.n;
    this.voice = cloneVoice(def.voice || newVoice(2));
    this.history = [];
    this.future = [];
    this.focus = -1;
    this.capture = null;
    this.message = '';
    this.root.hidden = false;
    this.build();
    this.render();
  }

  close() {
    this.stopNote();
    this.root.hidden = true;
  }

  // ---------- history ----------
  snapshot() {
    this.history.push(cloneVoice(this.voice));
    if (this.history.length > 200) this.history.shift();
    this.future = [];
  }
  undo() { if (this.history.length) { this.future.push(this.voice); this.voice = this.history.pop(); this.render(); } }
  redo() { if (this.future.length) { this.history.push(this.voice); this.voice = this.future.pop(); this.render(); } }
  set(voice) {
    this.snapshot();
    this.voice = cloneVoice(voice);
    this.render();
  }

  // ---------- listening ----------
  notes() {
    const c = noteNumber(`o${this.octave}c`) - 12;     // as an OP3 row plays it: o4a is 220 Hz, as on MUCOM88's FM rows
    switch (this.pattern) {
      case 'chord': return [0, 4, 7].map((d) => ({ midi: c + d, ms: 1200, gap: 300, at: 0 }));
      case 'arp': return [0, 4, 7, 12].map((d) => ({ midi: c + d, ms: 220, gap: 30 }));
      case 'short': return [0, 0, 7, 7].map((d) => ({ midi: c + d, ms: 90, gap: 160 }));
      default: return [{ midi: c, ms: 1200, gap: 300 }];
    }
  }
  async playNote() {
    if (this.playing) { this.stopNote(); return; }
    const ctx = this.audio();
    if (!ctx || !this.listen) return;
    const id = ++this.listenId;
    const voice = cloneVoice(this.voice);
    const notes = this.notes();
    this.say(this.t('rendering'));
    let pcm;
    try {
      ({ pcm } = await this.listen(voice, notes));
    } catch (e) {
      if (id === this.listenId) this.say(this.t('listenFailed') + (e.message || e));
      return;
    }
    if (id !== this.listenId || this.root.hidden) return;
    this.say('');
    const frames = pcm.length >> 1;
    const buffer = ctx.createBuffer(2, frames, 44100);
    const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
    for (let i = 0; i < frames; i++) { L[i] = pcm[2 * i] / 32768; R[i] = pcm[2 * i + 1] / 32768; }
    this.capture = { key: JSON.stringify(voice), cycle: this.cycleOf(L, notes[0].midi, notes[0].at === 0 ? 1 : 0) };
    this.drawOverview();
    const gain = ctx.createGain();
    gain.gain.value = this.volume();
    gain.connect(ctx.destination);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain);
    src.onended = () => { if (this.playing?.src === src) this.stopNote(); };
    src.start();
    this.playing = { src, gain };
    this.renderListen();
  }
  stopNote() {
    this.listenId++;
    if (!this.playing) return;
    try { this.playing.src.stop(); } catch { /* already ended */ }
    this.playing.gain.disconnect();
    this.playing = null;
    this.renderListen();
  }
  // One period of the rendered note, taken 0.25 s in, starting at a rising zero crossing,
  // resampled to 512 points (for a chord: the bass note's period, an approximation).
  cycleOf(data, midi, chord) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const period = 44100 / hz;
    let at = Math.min(data.length - 2 * period - 2, Math.round(44100 * 0.25));
    if (at < 0) return null;
    for (let i = 0; i < period && at + 1 < data.length; i++, at++) if (data[at] <= 0 && data[at + 1] > 0) break;
    const out = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      const x = at + (i / 512) * period;
      const j = Math.floor(x), f = x - j;
      out[i] = (data[j] ?? 0) * (1 - f) + (data[j + 1] ?? 0) * f;
    }
    return chord ? null : out;
  }
  say(text) {
    this.message = text;
    const el = this.root.querySelector('.oe-status');
    if (el) el.textContent = text;
  }

  // ---------- .fui ----------
  async openFui(file) {
    if (!file) return;
    try {
      const { voice, warnings } = readFui(new Uint8Array(await file.arrayBuffer()));
      const notes = [];
      const ignored = warnings.filter((w) => w.kind === 'ignored').flatMap((w) => w.features);
      const clip = warnings.filter((w) => w.kind === 'clip').map((w) => `${w.op >= 0 ? `OP${w.op + 1} ` : ''}${w.field} ${w.value}→${w.max}`);
      const off = warnings.filter((w) => w.kind === 'disabled').map((w) => `OP${w.op + 1}`);
      if (ignored.length) notes.push(this.t('fuiIgnored', ignored.join(', ')));
      if (clip.length) notes.push(this.t('fuiClip', clip.join(', ')));
      if (off.length) notes.push(this.t('fuiOff', off.join(', ')));
      if (!voice.name) voice.name = file.name.replace(/\.fui$/i, '');
      this.set(voice);
      this.say([this.t('fuiLoaded', file.name), ...notes].join(' '));
    } catch (e) {
      const why = e.code === 'type' ? this.t('fuiType', e.type) : e.code === 'format' ? this.t('fuiNotFurnace') : e.message;
      this.say(this.t('fuiBad', file.name, why));
    }
  }
  saveFui() {
    const bytes = writeFui(this.voice);
    const name = (cleanName(this.voice.name) || `opl3voice_${this.n}`).replace(/[\\/:*?"<>|]/g, '_') + '.fui';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- UI ----------
  build() {
    const T = (k) => this.t(k);
    const v = this.voice, pack = this.def?.place?.pack;
    this.builtOps = v.ops;
    const opt = (value, label) => `<option value="${value}"${this.pattern === value ? ' selected' : ''}>${label}</option>`;
    this.root.innerHTML = `
      <div class="we-bar">
        <b class="we-title"></b>
        <span class="tool-group"><button type="button" class="btn small" data-act="undo">↶ ${T('undo')}</button><button type="button" class="btn small" data-act="redo">↷ ${T('redo')}</button></span>
        <button type="button" class="btn small" data-act="listen" title="${T('listenTip')}">${T('listen')}</button>
        <select class="we-oct" aria-label="${placeText(this.lang(), 'octave')}">${[1, 2, 3, 4, 5, 6, 7].map((o) => `<option value="${o}"${o === this.octave ? ' selected' : ''}>o${o} C</option>`).join('')}</select>
        <select class="oe-pat" aria-label="${placeText(this.lang(), 'pattern')}">${opt('note', T('patNote'))}${opt('chord', T('patChord'))}${opt('arp', T('patArp'))}${opt('short', T('patShort'))}</select>
        <span class="tool-group" title="${T('opsTip')}"><button type="button" class="btn small" data-ops="2">${T('ops2')}</button><button type="button" class="btn small" data-ops="4">${T('ops4')}</button></span>
        <button type="button" class="btn small" data-act="init" title="${T('initTip')}">${T('init')}</button>
        <button type="button" class="btn small" data-act="open" title="${T('openFuiTip')}">${T('openFui')}</button>
        <button type="button" class="btn small" data-act="save" title="${T('saveFuiTip')}">${T('saveFui')}</button>
        <input type="file" accept=".fui" hidden data-file>
        <span class="spacer"></span>
        ${onlyButton(this.lang(), this.def?.place)}
        <button type="button" class="btn small" data-act="apply" title="${pack ? placeText(this.lang(), 'applyPack') : T('applyTip')}">${T('apply')}</button>
        <button type="button" class="btn small primary" data-act="done" title="${pack ? placeText(this.lang(), 'donePack') : T('doneTip')}">${T('done')}</button>
        <button type="button" class="btn small" data-act="cancel" title="${T('cancelTip')}">${T('cancel')}</button>
      </div>
      ${placeLine(this.lang(), this.def?.place)}
      <div class="fe-main">
        <div class="fe-top">
          <canvas class="fe-overview"></canvas>
          <div class="fe-global">
            <p class="fe-label">${T('alg')}</p>
            <div class="fe-algs oe-algs" role="radiogroup" aria-label="${T('alg')}">
              ${ALGS[v.ops].map((_, a) => `<button type="button" role="radio" data-alg="${a}" title="ALG ${a}"><canvas></canvas><span>${a}</span></button>`).join('')}
            </div>
            <label class="fe-fb">${T('fb')} <input type="range" min="0" max="7" step="1" data-fb><input type="number" min="0" max="7" data-fb-num></label>
            <label class="fe-fb">${T('name')} <input type="text" class="oe-name" maxlength="32" spellcheck="false">${pack ? nameRoom : ''}</label>
            <p class="we-note">${T('approx')}</p>
            <p class="we-note oe-status" aria-live="polite"></p>
          </div>
        </div>
        <div class="fe-ops">
          ${v.op.map((_, k) => `
          <section class="fe-op" data-op="${k}" style="--op:${OP_COLORS[k]}">
            <header><b>OP${k + 1}</b> <span class="fe-role"></span><span class="spacer"></span>
              <button type="button" class="btn small" data-copy="${k}" title="${T('copyTip')}">${T('copy')}</button><button type="button" class="btn small" data-paste="${k}" title="${T('pasteTip')}">${T('paste')}</button></header>
            <canvas class="fe-env"></canvas>
            <div class="fe-rows">
              ${SLIDERS.map(([name, f]) => `<label title="${T(f)}"><span>${name}</span><input type="range" min="0" max="${LIMIT[f]}" step="1" data-k="${k}" data-f="${f}"><input type="number" min="0" max="${LIMIT[f]}" data-k="${k}" data-n="${f}"><output data-k="${k}" data-o="${f}"></output></label>`).join('')}
            </div>
            <div class="oe-flags">${SWITCHES.map(([name, f]) => `<label title="${T(f)}"><input type="checkbox" data-k="${k}" data-sw="${f}"> ${name}</label>`).join('')}</div>
            <div class="oe-ws" role="radiogroup" aria-label="${T('wave')}" title="${T('WS')}">
              ${WS_NAMES.map((nm, w) => `<button type="button" role="radio" data-k="${k}" data-ws="${w}" title="WS ${w}: ${nm}"><canvas></canvas><span>${w}</span></button>`).join('')}
            </div>
            <p class="fe-note"></p>
          </section>`).join('')}
        </div>
      </div>
      <div class="we-values">
        <span class="fe-mml-label">${T('mml')}:</span>
        <textarea class="fe-text" rows="${v.ops + 2}" spellcheck="false" aria-label="${T('mml')}" title="${T('textTip')}"></textarea>
        <p class="we-bad"></p>
      </div>`;
    this.wire();
  }

  wire() {
    const q = (s) => this.root.querySelector(s);
    const all = (s) => this.root.querySelectorAll(s);
    q('[data-act="undo"]').onclick = () => this.undo();
    q('[data-act="redo"]').onclick = () => this.redo();
    q('[data-act="listen"]').onclick = () => this.playNote();
    q('[data-act="init"]').onclick = () => this.set({ ...newVoice(this.voice.ops), name: this.voice.name });
    q('[data-act="open"]').onclick = () => q('[data-file]').click();
    q('[data-file]').onchange = (e) => { this.openFui(e.target.files[0]); e.target.value = ''; };
    q('[data-act="save"]').onclick = () => this.saveFui();
    q('.we-oct').onchange = (e) => { this.octave = +e.target.value; this.stopNote(); this.playNote(); };
    q('.oe-pat').onchange = (e) => { this.pattern = e.target.value; this.stopNote(); this.playNote(); };
    all('[data-ops]').forEach((b) => { b.onclick = () => { if (+b.dataset.ops !== this.voice.ops) this.set(withOps(this.voice, +b.dataset.ops)); }; });
    q('[data-act="apply"]').onclick = () => this.onApply(cloneVoice(this.voice));
    q('[data-act="done"]').onclick = () => { if (this.onApply(cloneVoice(this.voice)) === false) return; this.close(); this.onClose(); };
    q('[data-act="cancel"]').onclick = () => { this.close(); this.onClose(); };
    if (q('[data-act="only"]')) q('[data-act="only"]').onclick = () => { const v = cloneVoice(this.voice); this.close(); this.onOnly(v); };
    all('[data-alg]').forEach((b) => { b.onclick = () => { if (+b.dataset.alg !== this.voice.alg) { this.snapshot(); this.voice.alg = +b.dataset.alg; this.render(); } }; });
    let gesture = false;
    const begin = () => { if (!gesture) { this.snapshot(); gesture = true; } };
    const end = () => { gesture = false; };
    const fb = (value) => { begin(); this.voice.fb = clampTo(value, 7); this.render(); };
    q('[data-fb]').addEventListener('input', (e) => fb(e.target.value));
    q('[data-fb]').addEventListener('change', end);
    q('[data-fb-num]').addEventListener('change', (e) => { fb(e.target.value); end(); });
    const named = (name) => { this.snapshot(); this.voice.name = cleanName(name); this.render(); };
    q('.oe-name').value = this.voice.name || '';
    if (this.def?.place?.pack) wireName(q('.oe-name'), { lang: this.lang, get: () => this.voice.name || '', set: named });
    else q('.oe-name').addEventListener('change', (e) => named(e.target.value));
    const field = (el, key) => (value) => {
      begin();
      const k = +el.dataset.k;
      this.voice.op[k][key] = clampTo(value, LIMIT[key]);
      this.focus = k;
      this.render();
    };
    all('[data-f]').forEach((el) => {
      const set = field(el, el.dataset.f);
      el.addEventListener('input', (e) => set(e.target.value));
      el.addEventListener('change', end);
    });
    all('[data-n]').forEach((el) => {
      const set = field(el, el.dataset.n);
      el.addEventListener('change', (e) => { set(e.target.value); end(); });
    });
    all('[data-sw]').forEach((el) => {
      el.addEventListener('change', () => { this.snapshot(); this.voice.op[+el.dataset.k][el.dataset.sw] = el.checked ? 1 : 0; this.focus = +el.dataset.k; this.render(); });
    });
    all('[data-ws]').forEach((b) => {
      b.onclick = () => {
        const k = +b.dataset.k, w = +b.dataset.ws;
        if (this.voice.op[k].WS === w) return;
        this.snapshot();
        this.voice.op[k].WS = w;
        this.focus = k;
        this.render();
      };
    });
    all('.fe-op').forEach((card) => {
      card.addEventListener('pointerenter', () => { this.focus = +card.dataset.op; this.drawOverview(); });
      card.addEventListener('focusin', () => { this.focus = +card.dataset.op; this.drawOverview(); });
    });
    all('[data-copy]').forEach((b) => { b.onclick = () => { this.clip = { ...this.voice.op[+b.dataset.copy] }; this.render(); }; });
    all('[data-paste]').forEach((b) => {
      b.onclick = () => {
        if (!this.clip) return;
        const v = cloneVoice(this.voice);
        v.op[+b.dataset.paste] = { ...this.clip };
        this.set(v);
      };
    });
    const text = q('.fe-text');
    text.addEventListener('change', () => {
      const { list } = parseVoices(text.value);
      const ok = list.length === 1 && !check(list[0].voice).length;
      q('.we-bad').textContent = ok ? '' : this.t('badText');
      if (ok) this.set(list[0].voice);
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.target === text || e.target.type === 'number' || e.target.type === 'text') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
    });
    new ResizeObserver(() => this.draw()).observe(q('.fe-overview'));
  }

  lines() { return formatVoice(this.n, this.voice); }

  renderListen() {
    const b = this.root.querySelector('[data-act="listen"]');
    if (b) b.textContent = this.t(this.playing ? 'stop' : 'listen');
  }

  render() {
    if (!this.def) return;
    if (this.builtOps !== this.voice.ops) this.build();
    const q = (s) => this.root.querySelector(s);
    const all = (s) => this.root.querySelectorAll(s);
    const v = this.voice;
    const out = carriers(v);
    q('.we-title').textContent = [`@${this.n}`, this.t('title'), placeTitle(this.lang(), this.def.place)].filter(Boolean).join(' · ');
    q('[data-act="undo"]').disabled = !this.history.length;
    q('[data-act="redo"]').disabled = !this.future.length;
    all('[data-ops]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.ops === v.ops)));
    all('[data-alg]').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.alg === v.alg)));
    q('[data-fb]').value = v.fb;
    q('[data-fb-num]').value = v.fb;
    const busy = document.activeElement;
    if (busy !== q('.oe-name')) { q('.oe-name').value = v.name || ''; countName(q('.oe-name'), this.lang()); }
    all('[data-f]').forEach((el) => { if (el !== busy) el.value = v.op[+el.dataset.k][el.dataset.f]; });
    all('[data-n]').forEach((el) => { if (el !== busy) el.value = v.op[+el.dataset.k][el.dataset.n]; });
    all('[data-sw]').forEach((el) => { el.checked = !!v.op[+el.dataset.k][el.dataset.sw]; });
    all('[data-ws]').forEach((b) => b.setAttribute('aria-checked', String(v.op[+b.dataset.k].WS === +b.dataset.ws)));
    all('[data-o]').forEach((el) => {
      const x = v.op[+el.dataset.k][el.dataset.o];
      el.textContent = el.dataset.o === 'TL' ? (x ? `-${(x * 0.75).toFixed(1)}dB` : '0dB')
        : el.dataset.o === 'ML' ? `×${MULT[x]}` : el.dataset.o === 'SL' ? (x ? `-${x === 15 ? 93 : x * 3}dB` : '0dB')
          : el.dataset.o === 'KSL' ? `${KSL_DB[x]}dB/oct` : '';
    });
    all('.fe-op').forEach((card) => {
      const k = +card.dataset.op;
      const carrier = out.includes(k);
      card.classList.toggle('carrier', carrier);
      card.querySelector('.fe-role').textContent = this.t(carrier ? 'carrier' : 'modulator');
      card.querySelector('.fe-note').textContent = this.t(carrier ? 'carrierNote' : 'modulatorNote');
    });
    all('[data-paste]').forEach((b) => { b.disabled = !this.clip; });
    const text = q('.fe-text');
    if (busy !== text) text.value = this.lines().join('\n');
    q('.oe-status').textContent = this.message;
    this.renderListen();
    this.draw();
  }

  draw() {
    if (this.root.hidden) return;
    this.drawOverview();
    this.root.querySelectorAll('[data-alg] canvas').forEach((c, a) => this.drawAlgorithm(c, a));
    this.root.querySelectorAll('.fe-env').forEach((c, k) => this.drawEnvelope(c, k));
    this.root.querySelectorAll('[data-ws] canvas').forEach((c) => this.drawWs(c, +c.parentElement.dataset.ws, +c.parentElement.dataset.k));
  }

  // Two periods of the output: the computed wave, and the chip's when Listen has played
  // this very voice.
  drawOverview() {
    const canvas = this.root.querySelector('.fe-overview');
    const s = canvas && this.setup(canvas);
    if (!s) return;
    const { g, w, h } = s;
    const c = this.colors();
    g.fillStyle = c.bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = c.grid;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    const trace = (data, color, width, dash = []) => {
      let peak = 0;
      for (const x of data) peak = Math.max(peak, Math.abs(x));
      const scale = (h * 0.42) / Math.max(peak, 1e-6);
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      g.beginPath();
      for (let i = 0; i <= 2 * data.length; i++) {
        const x = (i / (2 * data.length)) * w, y = h / 2 - data[i % data.length] * scale;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      g.setLineDash([]);
    };
    // With the chip's own wave at hand it leads and the computed one (at full level, so
    // often brighter than the note 0.25 s in) stays behind it, faint.
    const cap = this.capture?.key === JSON.stringify(this.voice) ? this.capture.cycle : null;
    g.globalAlpha = cap ? 0.3 : 1;
    trace(computeWave(this.voice), c.line, cap ? 1 : 2);
    g.globalAlpha = 1;
    if (cap) trace(cap, OP_COLORS[3], 2);
    g.font = '11px ui-monospace, Menlo, Consolas, monospace';
    g.textBaseline = 'top';
    const labels = [[c.line, `— ${this.t('computed')}`]];
    if (cap) labels.push([OP_COLORS[3], `— ${this.t('chip')}`]);
    const lw = Math.max(...labels.map(([, s]) => g.measureText(s).width)) + 10;
    g.fillStyle = c.bg; g.globalAlpha = 0.85; g.fillRect(4, 3, lw, labels.length * 14 + 4); g.globalAlpha = 1;
    labels.forEach(([col, s], i) => { g.fillStyle = col; g.fillText(s, 9, 6 + i * 14); });
  }

  drawAlgorithm(canvas, a) {
    const s = this.setup(canvas);
    if (!s) return;
    const { g, w, h } = s;
    const ops = this.voice.ops, alg = ALGS[ops][a], pos = POS[ops][a], c = this.colors();
    const cols = Math.max(...pos.map((p) => p[0])) + 1, rows = Math.max(...pos.map((p) => p[1])) + 1;
    const box = Math.min(12, (w - 10) / (cols + 1.2), (h - 4) / (rows + 0.4));
    const at = (k) => ({ x: 4 + (pos[k][0] + 0.5) * ((w - 12) / cols), y: (pos[k][1] + 0.5) * (h / rows) });
    g.strokeStyle = c.muted;
    g.lineWidth = 1;
    for (const [p, d] of alg.edges) { const A = at(p), B = at(d); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); }
    for (const k of alg.out) { const A = at(k); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(w - 2, A.y); g.stroke(); }
    g.font = `${Math.max(7, box - 3)}px ui-monospace, Menlo, Consolas, monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let k = 0; k < ops; k++) {
      const A = at(k), carrier = alg.out.includes(k);
      g.fillStyle = carrier ? OP_COLORS[k] : c.panel;
      g.strokeStyle = OP_COLORS[k];
      g.fillRect(A.x - box / 2, A.y - box / 2, box, box);
      g.strokeRect(A.x - box / 2 + .5, A.y - box / 2 + .5, box - 1, box - 1);
      g.fillStyle = carrier ? '#fff' : OP_COLORS[k];
      g.fillText(String(k + 1), A.x, A.y + .5);
    }
  }

  drawWs(canvas, ws, k) {
    const s = this.setup(canvas);
    if (!s) return;
    const { g, w, h } = s;
    g.strokeStyle = OP_COLORS[k];
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= 48; i++) {
      const x = 2 + (i / 48) * (w - 4), y = h / 2 - waveShape(ws, (i / 48) % 1 || (i ? 0.9999 : 0)) * (h / 2 - 3);
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
  }

  // Furnace's drawFMEnv for OPL: attack to the TL height, decay to SL, then either a hold
  // (SUS) or a further fall at RR; the release as a shaded triangle.
  drawEnvelope(canvas, k) {
    const s = this.setup(canvas);
    if (!s) return;
    const { g, w, h } = s;
    const c = this.colors(), op = this.voice.op[k];
    g.fillStyle = c.bg;
    g.fillRect(0, 0, w, h);
    const tl = op.TL / 63, sl = op.SL / 15;
    const arPos = ((15 - op.AR) / 15) / 2;
    const drPos = arPos + (sl * ((15 - op.DR) / 15)) / 2;
    const d2r = op.EGT ? 0 : op.RR;
    const d2rPos = drPos + ((1 - sl) * ((15 - d2r) / 15)) / 2;
    const rrPos = (15 - op.RR) / 15;
    const P = (x, y) => [x * w, y * h];
    const susY = tl + sl - tl * sl;
    const color = OP_COLORS[k];
    const line = (a, b, col = color, dash = []) => { g.strokeStyle = col; g.setLineDash(dash); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.setLineDash([]); };
    g.fillStyle = c.grid;
    g.beginPath(); g.moveTo(...P(0, tl)); g.lineTo(...P(rrPos, 1)); g.lineTo(...P(0, 1)); g.closePath(); g.fill();
    g.lineWidth = 2;
    if (op.AR === 0) {
      line(P(0, 1), P(1, 1));
    } else if (op.DR === 0 && op.SL !== 0) {
      line(P(0, 1), P(arPos, tl));
      line(P(arPos, tl), P(1, tl));
    } else {
      g.lineWidth = 1;
      line(P(drPos, susY), P(1, susY), c.muted, [3, 3]);
      line(P(drPos, susY), P(drPos, 1), c.muted, [3, 3]);
      g.lineWidth = 2;
      line(P(0, 1), P(arPos, tl));
      line(P(arPos, tl), P(drPos, susY));
      line(P(drPos, susY), d2r === 0 ? P(1, susY) : P(d2rPos, 1));
    }
  }

  setup(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return { g, w, h };
  }
}


// The caret preview under an OPL voice in the text: two periods of the computed output and
// each operator's envelope along the bottom. voice null: an empty frame.
export function drawPreview(canvas, voice, colors) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = colors.bg;
  g.fillRect(0, 0, w, h);
  if (!voice) return;
  const waveH = h * 0.62;
  g.strokeStyle = colors.grid;
  g.beginPath(); g.moveTo(0, waveH / 2); g.lineTo(w, waveH / 2); g.stroke();
  const data = computeWave(voice, 256);
  let peak = 0;
  for (const x of data) peak = Math.max(peak, Math.abs(x));
  const scale = (waveH * 0.42) / Math.max(peak, 1e-6);
  g.strokeStyle = colors.line; g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 512; i++) {
    const x = (i / 512) * w, y = waveH / 2 - data[i % 256] * scale;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.stroke();
  // envelopes: level over time, one line per operator (attack, decay, hold or fall)
  const top = waveH + 4, eh = h - top - 2;
  voice.op.forEach((o, k) => {
    const tl = o.TL / 63, sl = o.SL / 15;
    const ar = o.AR ? ((15 - o.AR) / 15) * 0.25 : 1;
    const dr = ar + sl * ((15 - o.DR) / 15) * 0.3;
    const susY = tl + sl - tl * sl;
    const fall = o.EGT ? 0 : o.RR;
    g.strokeStyle = OP_COLORS[k]; g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, top + eh);
    g.lineTo(Math.min(1, ar) * w, top + tl * eh);
    if (ar < 1) {
      g.lineTo(Math.min(1, dr) * w, top + susY * eh);
      if (fall) g.lineTo(Math.min(1, dr + (1 - susY) * ((15 - fall) / 15) * 0.5 + 0.02) * w, top + eh);
      else g.lineTo(w, top + susY * eh);
    }
    g.stroke();
  });
}
