// OPL4 wave instrument editor for the WAV channels of an OPL4 song, modelled on Furnace's
// MultiPCM instrument editor (doc/4-instrument/multipcm.md: the envelope AR D1R DL D2R RR RC,
// the LFO, the switches) with its Sample tab (the sample map) and a view of each sample
// (loop, depth, base note). Listen plays the instrument on the OPL4 the page emulates.
// Furnace .fui instruments (type 28) open and save here; Apply hands the instrument back
// (the page keeps it as a .fui file the #opl4wav line names, or in the song's package, .o4w).
// Each range of the sample map has a volume of its own (.fui has no place for it: the page then
// writes a line and a .wav for each range).
// Its {commands} (docs/OPL4_MML.TXT 3.6) are the box "Movement": the tables they take (?VE ?KE ?PE
// ?KT) are picked from lists and opened from here, the rest is written as text.

import { countName, nameRoom, placeText, wireName } from './edit-place.js';
import { ENV_FIELDS, LFO_FIELDS, LIMIT, LFO_HZ, VIB_CENTS, AM_DB, MAX_SAMPLE, cloneInstrument, newInstrument, forChip,
  mapGaps, noteName, noteNumber, quantize, readFui, sampleFromWav, typedNote, writeFui } from './opl4-wave.js';
import { MAX_TEXT, fitSample, quieterRanges } from './opl4-pack.js';
import { commandMoves, withPick, withRest } from './opl4-pack-edit.js';

const TEXT = {
  moves: { en: 'Movement and commands', ko: '움직임과 명령', ja: '動きと命令' },
  movesTip: { en: 'What the compiler runs each time the instrument is chosen: its {commands}. A row\'s own commands come after it and win', ko: '악기를 고를 때마다 컴파일러가 실행하는 {명령}입니다. 줄에 적은 명령은 그 뒤에 실행되어 이깁니다', ja: '楽器を選ぶたびにコンパイラが実行する{命令}です。行に書いた命令は後に実行され、優先されます' },
  VE: { en: 'Volume ?VE', ko: '음량 ?VE', ja: '音量 ?VE' },
  KE: { en: 'Pitch ?KE', ko: '피치 ?KE', ja: 'ピッチ ?KE' },
  PE: { en: 'Pan ?PE', ko: '팬 ?PE', ja: 'パン ?PE' },
  KT: { en: 'Tuning ?KT', ko: '음높이 ?KT', ja: '調律 ?KT' },
  none: { en: '— none —', ko: '— 없음 —', ja: '— なし —' },
  noSuch: { en: 'not there', ko: '표가 없음', ja: '表なし' },
  inSong: { en: 'song', ko: '곡', ja: '曲' },
  editTable: { en: 'Edit', ko: '편집', ja: '編集' },
  editTableTip: { en: 'Open this table in its editor; this editor comes back after it', ko: '이 표를 편집기로 엽니다. 닫으면 이 편집기로 돌아옵니다', ja: 'この表をエディタで開きます。閉じるとこのエディタに戻ります' },
  newTable: { en: 'New', ko: '새로', ja: '新規' },
  newTableTip: { en: 'Make a new table at the first free number and open it', ko: '첫 빈 번호에 새 표를 만들어 엽니다', ja: '最初の空き番号に新しい表を作って開きます' },
  speed: { en: 'speed', ko: '속도', ja: '速度' },
  depth: { en: 'depth', ko: '깊이', ja: '深さ' },
  start: { en: 'start', ko: '시작', ja: '開始' },
  speedTip: { en: '?KEn,speed: against the table\'s base value; empty: as the table is', ko: '?KEn,속도: 표의 기준값에 대한 값. 비우면 표 그대로', ja: '?KEn,速度: 表の基準値に対する値。空欄: 表のまま' },
  depthTip: { en: '?KEn,speed,depth: against the table\'s base value, below 0 upside down; empty: as the table is', ko: '?KEn,속도,깊이: 표의 기준값에 대한 값, 음수면 뒤집힘. 비우면 표 그대로', ja: '?KEn,速度,深さ: 表の基準値に対する値、負で上下反転。空欄: 表のまま' },
  startKeTip: { en: '?KEn,speed,depth,start: the place in the table a note begins at, counted in the table\'s base speed: with a base of 100, 3200 is 32 clocks in', ko: '?KEn,속도,깊이,시작: 음이 시작하는 표의 위치. 표의 기준속도로 잰 값이라 기준속도가 100이면 3200이 32클럭 위치입니다', ja: '?KEn,速度,深さ,開始: 音が始まる表の位置。表の基準速度で数えるので、基準速度が100なら3200が32クロックの位置です' },
  startKtTip: { en: '?KTn,start: the note of the first entry, counted from o1c (tables of 13 values or more)', ko: '?KTn,시작: 첫 값의 음, o1c부터 센 수 (값이 13개 이상인 표)', ja: '?KTn,開始: 最初の値の音、o1cから数えた数（値が13個以上の表）' },
  rest: { en: 'Other commands', ko: '나머지 명령', ja: 'その他の命令' },
  restTip: { en: 'As on a WAV row: p, q, D, ?PA, ?HE, ?QF, ?DT … (?SB cannot be used here)', ko: 'WAV 줄에 적는 것과 같습니다: p, q, D, ?PA, ?HE, ?QF, ?DT … (?SB는 쓸 수 없음)', ja: 'WAV行に書くものと同じ: p、q、D、?PA、?HE、?QF、?DT …（?SBは使えません）' },
  title: { en: 'OPL4 wave instrument (WAV channels)', ko: 'OPL4 웨이브 악기 (WAV 채널)', ja: 'OPL4ウェーブ楽器（WAVチャンネル）' },
  undo: { en: 'Undo', ko: '되돌리기', ja: '元に戻す' },
  redo: { en: 'Redo', ko: '다시 하기', ja: 'やり直し' },
  listen: { en: '▶ Listen', ko: '▶ 듣기', ja: '▶ 試聴' },
  stop: { en: '■ Stop', ko: '■ 멈춤', ja: '■ 停止' },
  listenTip: { en: 'Play the instrument on the emulated OPL4 (its RAM, envelope and LFO)', ko: '에뮬레이트한 OPL4로 악기를 울립니다 (RAM, 엔벨로프, LFO 그대로)', ja: 'エミュレートしたOPL4で楽器を鳴らします（RAM・エンベロープ・LFOそのまま）' },
  rendering: { en: 'The OPL4 is playing it…', ko: 'OPL4로 만드는 중…', ja: 'OPL4で生成中…' },
  listenFailed: { en: 'Could not play: ', ko: '울리지 못함: ', ja: '再生できません: ' },
  patNote: { en: 'one note', ko: '음 하나', ja: '1音' },
  patChord: { en: 'chord', ko: '화음', ja: '和音' },
  patScale: { en: 'octaves', ko: '옥타브별', ja: 'オクターブごと' },
  patShort: { en: 'short notes', ko: '짧은 음', ja: '短い音' },
  openFui: { en: 'Open .fui', ko: '.fui 열기', ja: '.fuiを開く' },
  openFuiTip: { en: 'Load a Furnace MultiPCM instrument (.fui) with its samples', ko: 'Furnace의 MultiPCM 악기(.fui)를 샘플과 함께 불러오기', ja: 'FurnaceのMultiPCM楽器（.fui）をサンプルごと読み込む' },
  saveFui: { en: 'Save .fui', ko: '.fui 저장', ja: '.fui保存' },
  saveFuiTip: { en: 'Save as a Furnace MultiPCM instrument (.fui), samples included', ko: 'Furnace의 MultiPCM 악기(.fui)로 저장 (샘플 포함)', ja: 'FurnaceのMultiPCM楽器（.fui）として保存（サンプル込み）' },
  addWav: { en: 'Add WAV…', ko: 'WAV 추가…', ja: 'WAV追加…' },
  addWavTip: { en: 'Add samples from .wav files (a smpl chunk gives the loop and the base note)', ko: '.wav 파일에서 샘플 추가 (smpl 청크가 있으면 루프와 기준음을 씀)', ja: '.wavファイルからサンプルを追加（smplチャンクがあればループと基準音を使う）' },
  apply: { en: 'Apply', ko: '적용', ja: '適用' },
  applyTip: { en: 'Keep the instrument as a .fui file of the song and point the #opl4wav line at it; keep editing', ko: '악기를 곡의 .fui 파일로 두고 #opl4wav 줄이 그 파일을 가리키게 함. 계속 편집', ja: '楽器を曲の.fuiファイルとして置き、#opl4wav行がそれを指すようにする。編集を続ける' },
  done: { en: 'Done', ko: '완료', ja: '完了' },
  applyPackTip: { en: 'Keep the instrument in the package (.o4w); keep editing', ko: '악기를 패키지(.o4w)에 넣고 계속 편집', ja: '楽器をパッケージ（.o4w）に入れて編集を続ける' },
  volumePackTip: { en: 'The volume of the instrument in the package (0-100). A #opl4wav line that names it multiplies its own', ko: '패키지 안에서의 악기 음량 (0~100). 이 악기를 쓰는 #opl4wav 줄의 음량이 곱해집니다', ja: 'パッケージ内の楽器の音量（0〜100）。これを使う#opl4wav行の音量が掛かる' },
  doneTip: { en: 'Apply and return to the text', ko: '적용하고 텍스트로 돌아가기', ja: '適用してテキストに戻る' },
  cancel: { en: 'Cancel', ko: '취소', ja: 'キャンセル' },
  cancelTip: { en: 'Return without applying (changes already applied stay)', ko: '적용하지 않고 돌아가기 (이미 적용한 것은 남음)', ja: '適用せずに戻る（適用済みの変更は残る）' },
  name: { en: 'Name', ko: '이름', ja: '名前' },
  volume: { en: 'Volume', ko: '음량', ja: '音量' },
  volumeTip: { en: 'The #opl4wav volume (0-100): lower values raise the wave\'s TL', ko: '#opl4wav의 음량 (0~100): 줄이면 웨이브의 TL을 올림', ja: '#opl4wavの音量（0〜100）: 下げるとウェーブのTLを上げる' },
  samples: { en: 'Samples', ko: '샘플', ja: 'サンプル' },
  noSamples: { en: 'No samples yet: Add WAV… or Open .fui.', ko: '샘플이 없습니다: WAV 추가 또는 .fui 열기.', ja: 'サンプルがありません: WAV追加または.fuiを開く。' },
  remove: { en: 'Remove', ko: '삭제', ja: '削除' },
  base: { en: 'Base note', ko: '기준음', ja: '基準音' },
  baseTip: { en: 'The note that plays the sample at its own rate, as o4a or A4 (o4c = C4, Furnace\'s C-4, MIDI 60)', ko: '샘플을 원래 속도로 내는 음. o4a나 A4처럼 적습니다 (o4c = C4, Furnace의 C-4, MIDI 60)', ja: 'サンプルを元の速度で鳴らす音。o4aやA4のように書きます（o4c = C4、FurnaceのC-4、MIDI 60）' },
  rate: { en: 'Rate on o4c', ko: 'o4c에서의 속도', ja: 'o4cでの速度' },
  bits: { en: 'Depth', ko: '비트 수', ja: 'ビット数' },
  bitsTip: { en: 'Stored depth in the OPL4\'s RAM: 8, 12 (3 bytes for 2 samples) or 16 bits', ko: 'OPL4 RAM에 넣는 비트 수: 8, 12 (두 샘플에 3바이트), 16', ja: 'OPL4のRAMに入れるビット数: 8、12（2サンプルで3バイト）、16' },
  loop: { en: 'Loop', ko: '루프', ja: 'ループ' },
  loopTip: { en: 'Repeat from start to end (end not included); off: plays once', ko: '시작부터 끝(끝은 포함하지 않음)까지 반복. 끄면 한 번만', ja: '開始から終了（終了は含まない）まで繰り返す。オフなら1回' },
  from: { en: 'start', ko: '시작', ja: '開始' },
  to: { en: 'end', ko: '끝', ja: '終了' },
  sampleInfo: { en: (n, kb) => `${n} samples, ${kb} KB in RAM`, ko: (n, kb) => `${n}샘플, RAM ${kb} KB`, ja: (n, kb) => `${n}サンプル、RAM ${kb} KB` },
  tooLong: { en: 'Longer than 65,535 samples: the OPL4 cannot play it whole (cut when applied).', ko: '65,535샘플보다 깁니다: OPL4는 다 내지 못합니다 (적용할 때 자름).', ja: '65,535サンプルより長い: OPL4では全部鳴らせません（適用時に切る）。' },
  map: { en: 'Sample map', ko: '샘플 맵', ja: 'サンプルマップ' },
  mapTip: { en: 'Which sample each range of notes plays (Furnace\'s sample map); shift transposes', ko: '음역마다 칠 샘플 (Furnace의 샘플 맵). 이조는 음높이를 옮김', ja: '音域ごとに鳴らすサンプル（Furnaceのサンプルマップ）。移調で音程をずらす' },
  init: { en: 'Every note', ko: '모든 음', ja: 'すべての音' },
  initGaps: { en: 'Notes in no range', ko: '음역에 없는 음', ja: '音域にない音' },
  gapNote: { en: (l) => `In no range: ${l}. They play the sample of the nearest range (the lower of two as near), here and in the song. To have this sample there, fill them in.`, ko: (l) => `음역에 없는 음: ${l}. 여기서도 곡에서도 가장 가까운 음역의 샘플로 납니다 (거리가 같으면 아래쪽). 위에서 고른 샘플로 내려면 채우세요.`, ja: (l) => `音域にない音: ${l}。ここでも曲でも一番近い音域のサンプルで鳴ります（同じ近さなら低い方）。上で選んだサンプルで鳴らすには埋めてください。` },
  fillGaps: { en: 'Fill in with this sample', ko: '이 샘플로 채우기', ja: 'このサンプルで埋める' },
  fillGapsTip: { en: 'Adds ranges with this sample for every note that is in none', ko: '어느 음역에도 없는 음마다 이 샘플의 음역을 더합니다', ja: 'どの音域にもない音に、このサンプルの音域を加えます' },
  noteBad: { en: (v, now) => `“${v}” is not a note: write it as o4a or A4 (A4 is 440 Hz; neither Hz nor a MIDI number). It stays ${now}.`, ko: (v, now) => `“${v}”: 음 이름이 아닙니다. o4a나 A4처럼 적으세요 (A4가 440 Hz입니다. Hz나 MIDI 번호는 쓰지 않습니다). ${now} 그대로입니다.`, ja: (v, now) => `「${v}」は音名ではありません。o4aやA4のように書いてください（A4が440 Hzです。HzやMIDI番号は使いません）。${now}のままです。` },
  fitted: { en: (n, hz) => `${n}: kept its length at ${hz} Hz.`, ko: (n, hz) => `${n}: ${hz} Hz로 낮춰 길이를 지켰습니다.`, ja: (n, hz) => `${n}: ${hz} Hzに下げて長さを保ちました。` },
  cutAt: { en: (n, sec) => `${n}: cut at ${sec} s.`, ko: (n, sec) => `${n}: ${sec}초에서 잘랐습니다.`, ja: (n, sec) => `${n}: ${sec}秒で切りました。` },
  notAdded: { en: (n) => `${n}: not added.`, ko: (n) => `${n}: 넣지 않았습니다.`, ja: (n) => `${n}: 追加しませんでした。` },
  cmdBytes: { en: (n, top) => `${n} of ${top} bytes`, ko: (n, top) => `${n} / ${top}바이트`, ja: (n, top) => `${n} / ${top}バイト` },
  lo: { en: 'from', ko: '부터', ja: 'から' },
  hi: { en: 'to', ko: '까지', ja: 'まで' },
  shift: { en: 'shift', ko: '이조', ja: '移調' },
  addRange: { en: '+ Range', ko: '+ 음역', ja: '+ 音域' },
  env: { en: 'Envelope', ko: '엔벨로프', ja: 'エンベロープ' },
  lfo: { en: 'LFO', ko: 'LFO', ja: 'LFO' },
  AR: { en: 'Attack rate (0-15)', ko: '어택 레이트 (0-15)', ja: 'アタックレート（0-15）' },
  D1R: { en: 'Decay 1 rate (0-15): to DL', ko: '디케이 1 레이트 (0-15): DL까지', ja: 'ディケイ1レート（0-15）: DLまで' },
  DL: { en: 'Decay level (0-15): 3 dB a step; 15 = -93 dB', ko: '디케이 레벨 (0-15): 한 단계 3 dB. 15 = -93 dB', ja: 'ディケイレベル（0-15）: 1段3 dB。15 = -93 dB' },
  D2R: { en: 'Decay 2 rate (0-15): while the key is held; 0 = holds', ko: '디케이 2 레이트 (0-15): 누르고 있는 동안. 0 = 유지', ja: 'ディケイ2レート（0-15）: 押している間。0 = 保持' },
  RR: { en: 'Release rate (0-15)', ko: '릴리스 레이트 (0-15)', ja: 'リリースレート（0-15）' },
  RC: { en: 'Rate correction (0-15): 0 to 14 make the envelope faster on higher notes, more with a higher value; 15 is none (the same speed on every note)', ko: '레이트 보정 (0-15): 0~14는 높은 음일수록 엔벨로프가 빨라짐 (값이 클수록 더). 15는 보정 없음 (모든 음에서 같은 속도)', ja: 'レート補正（0-15）: 0〜14は高い音ほどエンベロープが速くなる（値が大きいほど強く）。15は補正なし（どの音でも同じ速さ）' },
  LFO: { en: 'LFO speed (0-7)', ko: 'LFO 속도 (0-7)', ja: 'LFO速度（0-7）' },
  VIB: { en: 'Vibrato depth (0-7)', ko: '비브라토 깊이 (0-7)', ja: 'ビブラート深さ（0-7）' },
  AM: { en: 'Tremolo depth (0-7)', ko: '트레몰로 깊이 (0-7)', ja: 'トレモロ深さ（0-7）' },
  damp: { en: 'Damp', ko: 'Damp', ja: 'Damp' },
  dampTip: { en: 'Key off fades fast (damp) instead of at RR', ko: '키 오프 때 RR 대신 빠르게 줄임 (damp)', ja: 'キーオフでRRの代わりに素早く減衰（damp）' },
  reverb: { en: 'Pseudo reverb', ko: '의사 리버브', ja: '擬似リバーブ' },
  reverbTip: { en: 'After DL, the envelope falls at the chip\'s reverb rate', ko: 'DL 뒤 엔벨로프가 칩의 리버브 속도로 줄어듦', ja: 'DLの後、エンベロープがチップのリバーブ速度で下がる' },
  lfoReset: { en: 'LFO reset', ko: 'LFO 리셋', ja: 'LFOリセット' },
  lfoResetTip: { en: 'The LFO starts over on each note', ko: '음마다 LFO를 처음부터', ja: '音ごとにLFOを最初から' },
  levelDirect: { en: 'Level direct', ko: 'Level direct', ja: 'Level direct' },
  levelDirectTip: { en: 'Volume changes take effect at once (no interpolation)', ko: '음량 변경이 바로 적용됨 (보간 없음)', ja: '音量変更が即座に反映（補間なし）' },
  fuiLoaded: { en: (f) => `Loaded ${f}.`, ko: (f) => `${f}을(를) 불러왔습니다.`, ja: (f) => `${f}を読み込みました。` },
  fuiFailed: { en: (f, m) => `${f}: ${m}`, ko: (f, m) => `${f}: ${m}`, ja: (f, m) => `${f}: ${m}` },
  fuiType: { en: (n) => `not a MultiPCM instrument (Furnace instrument type ${n}${n === 14 ? ', OPL: open it in the OPL voice editor' : ''})`, ko: (n) => `MultiPCM 악기가 아닙니다 (Furnace 악기 종류 ${n}${n === 14 ? ', OPL: OPL 음색 편집기에서 여세요' : ''})`, ja: (n) => `MultiPCM楽器ではありません（Furnace楽器タイプ ${n}${n === 14 ? '、OPL: OPL音色エディタで開いてください' : ''}）` },
  fuiOld: { en: 'an old-format Furnace instrument: it has no samples in it', ko: 'Furnace 옛 형식 악기라 샘플이 들어 있지 않습니다', ja: 'Furnaceの旧形式楽器でサンプルが入っていません' },
  fuiNoSamples: { en: 'the instrument holds no samples (save it from Furnace with its samples)', ko: '악기에 샘플이 없습니다 (Furnace에서 샘플과 함께 저장하세요)', ja: '楽器にサンプルがありません（Furnaceでサンプルごと保存してください）' },
  fuiDepth: { en: (d) => `a sample kind the OPL4 cannot play (Furnace depth ${d}); convert it to 8 or 16-bit in Furnace`, ko: (d) => `OPL4가 낼 수 없는 샘플 종류 (Furnace depth ${d}). Furnace에서 8비트나 16비트로 바꾸세요`, ja: (d) => `OPL4で鳴らせないサンプル種類（Furnace depth ${d}）。Furnaceで8または16ビットに変換してください` },
  fuiNotFurnace: { en: 'not a Furnace instrument file', ko: 'Furnace 악기 파일이 아닙니다', ja: 'Furnaceの楽器ファイルではありません' },
  warnLoop: { en: 'Backward and ping-pong loops play forward on the OPL4.', ko: '역방향·핑퐁 루프는 OPL4에서 앞으로만 돕니다.', ja: '逆方向・ピンポンループはOPL4では順方向になります。' },
  warnIgnored: { en: (l) => `Not used: ${l} (macros and other chips' data).`, ko: (l) => `쓰지 않음: ${l} (매크로와 다른 칩의 데이터).`, ja: (l) => `使わない: ${l}（マクロと他チップのデータ）。` },
  wavBad: { en: (f) => `${f}: not a WAV this can read`, ko: (f) => `${f}: 읽을 수 없는 WAV`, ja: (f) => `${f}: 読めないWAV` },
  full: { en: 'An instrument holds 128 samples at most (the OPL4\'s RAM wave headers).', ko: '악기 하나에 샘플은 128개까지입니다 (OPL4 RAM의 웨이브 헤더 수).', ja: '1つの楽器にサンプルは128個まで（OPL4のRAMウェーブヘッダ数）。' },
  hint: { en: 'Drag the loop markers on the graph; the shaded part repeats while the key is held.', ko: '그래프의 루프 표시를 끌어 옮기세요. 칠한 부분이 키를 누르고 있는 동안 반복됩니다.', ja: 'グラフのループ印をドラッグ。塗った部分がキーを押している間繰り返されます。' },
};

const clampTo = (v, max, min = 0) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

export class Opl4WaveEditor {
  // listen: async (inst, notes) => { pcm: Int16Array (stereo 44.1 kHz) }
  // onApply: (inst, volume) => void
  // long(sample): asked of one too long for the OPL4: 'fit', 'cut' or null; saveFile(inst): the .fui is saved by the page
  // tables: (inst) => { VE: [{ n, name, song }], KE: …, PE: …, KT: … }, what its commands can take;
  // onTable(kind, n | null): opens table n, or a new one, whose number comes back through picked().
  constructor(root, { lang, onApply, onClose, audio, volume, colors, listen, tables = () => ({}), onTable = null, long = async () => 'fit', saveFile = null }) {
    this.root = root;
    this.lang = lang;
    this.onApply = onApply;
    this.onClose = onClose;
    this.audio = audio;
    this.volume = volume;
    this.colors = colors;
    this.listen = listen;
    this.tables = tables;
    this.onTable = onTable;
    this.long = long;
    this.saveFile = saveFile;
    this.inst = newInstrument();
    this.vol = 100;
    this.n = 1;
    this.sel = 0;
    this.history = [];
    this.future = [];
    this.octave = 4;
    this.pattern = 'note';
    this.playing = null;
    this.listenId = 0;
    this.message = '';
  }

  t(key, ...args) {
    const e = TEXT[key];
    const v = e[this.lang()] ?? e.en;
    return typeof v === 'function' ? v(...args) : v;
  }

  get isOpen() { return !this.root.hidden; }

  // def: { n, inst, volume, message, pack } (pack: the name of the package the instrument is in)
  open(def) {
    this.def = def;
    this.n = def.n;
    this.inst = this.own(cloneInstrument(def.inst || newInstrument()));
    this.vol = def.volume ?? 100;
    this.sel = Math.min(this.inst.init || 0, Math.max(0, this.inst.samples.length - 1));
    this.history = [];
    this.future = [];
    this.message = def.message || '';
    this.root.hidden = false;
    this.build();
    this.render();
  }

  close() {
    this.stopNote();
    this.root.hidden = true;
  }

  // Set aside while a table is open in its own editor, and back again.
  aside() { this.stopNote(); this.root.hidden = true; }
  back() { this.root.hidden = false; this.render(); }
  // Table n of a kind goes into the commands.
  picked(kind, n) { const p = commandMoves(this.inst.commands)[kind]; this.change((x) => { x.commands = withPick(x.commands, kind, { ...p, n }); }); }

  // Each sample's own rate (the base note is counted from it): a .fui sample's is its rate on o4c.
  own(inst) { for (const s of inst.samples) s.fileRate ||= s.rate; return inst; }

  snapshot() {
    this.history.push({ inst: cloneInstrument(this.inst), vol: this.vol, sel: this.sel });
    if (this.history.length > 100) this.history.shift();
    this.future = [];
  }
  undo() { if (this.history.length) { this.future.push({ inst: this.inst, vol: this.vol, sel: this.sel }); ({ inst: this.inst, vol: this.vol, sel: this.sel } = this.history.pop()); this.render(); } }
  redo() { if (this.future.length) { this.history.push({ inst: this.inst, vol: this.vol, sel: this.sel }); ({ inst: this.inst, vol: this.vol, sel: this.sel } = this.future.pop()); this.render(); } }
  change(fn) { this.snapshot(); fn(this.inst); this.render(); }

  say(text) {
    this.message = text;
    const el = this.root.querySelector('.oe-status');
    if (el) el.textContent = text;
  }

  // ---------- listening ----------
  notes() {
    const c = noteNumber(`o${this.octave}c`);
    switch (this.pattern) {
      case 'chord': return [0, 4, 7].map((d) => ({ midi: c + d, ms: 1400, gap: 400, at: 0 }));
      case 'scale': return [-24, -12, 0, 12, 24].map((d) => ({ midi: c + d, ms: 500, gap: 120 }));
      case 'short': return [0, 0, 7, 7].map((d) => ({ midi: c + d, ms: 90, gap: 160 }));
      default: return [{ midi: c, ms: 1400, gap: 400 }];
    }
  }
  async playNote() {
    if (this.playing) { this.stopNote(); return; }
    const ctx = this.audio();
    if (!ctx || !this.listen || !this.inst.samples.length) return;
    const id = ++this.listenId;
    this.say(this.t('rendering'));
    let pcm;
    try {
      ({ pcm } = await this.listen(this.forChip(), this.notes(), this.vol));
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
    try { this.playing.src.stop(); } catch { /* ended */ }
    this.playing.gain.disconnect();
    this.playing = null;
    this.renderListen();
  }
  renderListen() {
    const b = this.root.querySelector('[data-act="listen"]');
    if (b) { b.textContent = this.t(this.playing ? 'stop' : 'listen'); b.disabled = !this.inst.samples.length; }
  }

  // The instrument as the chip gets it: each sample at its depth, at most 65,536 long.
  forChip() { return forChip(this.inst); }
  result() { return { inst: this.forChip(), volume: this.vol }; }

  // ---------- files ----------
  async openFui(file) {
    if (!file) return;
    try {
      const { inst, warnings } = readFui(new Uint8Array(await file.arrayBuffer()), { whole: true });
      const notes = [], asked = { many: inst.samples.length > 1 };
      for (let i = 0; i < inst.samples.length; i++) {
        const r = await this.fits(inst.samples[i], asked);
        if (!r) { this.say(this.t('notAdded', file.name)); return; }
        inst.samples[i] = r.sample;
        if (r.said) notes.push(r.said);
      }
      if (warnings.some((w) => w.kind === 'loop')) notes.push(this.t('warnLoop'));
      const ig = warnings.filter((w) => w.kind === 'ignored').flatMap((w) => w.features);
      if (ig.length) notes.push(this.t('warnIgnored', ig.join(', ')));
      if (!inst.name) inst.name = file.name.replace(/\.fui$/i, '');
      this.snapshot();
      // (a .fui has no commands: the instrument keeps its own)
      this.inst = this.own({ ...inst, commands: this.inst.commands });
      this.sel = inst.init || 0;
      this.render();
      this.say([this.t('fuiLoaded', file.name), ...notes].join(' '));
    } catch (e) {
      const why = e.code === 'type' ? this.t('fuiType', e.type) : e.code === 'old' ? this.t('fuiOld')
        : e.code === 'nosamples' ? this.t('fuiNoSamples') : e.code === 'depth' ? this.t('fuiDepth', e.depth)
          : e.code === 'format' ? this.t('fuiNotFurnace') : e.message;
      this.say(this.t('fuiFailed', file.name, why));
    }
  }
  // A sample as long as the OPL4 takes: { sample, said }, null: given up. asked: the answer, for all of one opening.
  async fits(s, asked) {
    const r = fitSample(s);
    if (!r.slower) return { sample: s.data.length > r.sample.data.length && s.data.length > MAX_SAMPLE - 1 ? r.sample : s, said: '' };
    if (asked.how === undefined) asked.how = await this.long(s, asked.many);
    const how = asked.how;
    if (!how) return null;
    const x = how === 'cut' ? fitSample(s, true).sample : r.sample, rate = Math.round(x.fileRate || x.rate);
    return { sample: x, said: how === 'cut' ? this.t('cutAt', s.name, (x.data.length / rate).toFixed(2)) : this.t('fitted', s.name, rate) };
  }
  async addWavs(list) {
    const bad = [], add = [], asked = { many: list.length > 1 };
    for (const f of list) {
      if (this.inst.samples.length + add.length >= 128) { bad.push(this.t('full')); break; }
      const s = sampleFromWav(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.[^.]*$/, ''));
      if (!s) { bad.push(this.t('wavBad', f.name)); continue; }
      delete s.unity;
      const r = await this.fits(s, asked);
      if (!r) { bad.push(this.t('notAdded', s.name)); continue; }
      if (r.said) bad.push(r.said);
      add.push(r.sample);
    }
    if (add.length) {
      this.snapshot();
      this.inst.samples.push(...add);
      this.sel = this.inst.samples.length - 1;
    }
    if (!this.inst.name && this.inst.samples.length) this.inst.name = this.inst.samples[0].name;
    this.render();
    this.say(bad.join(' '));
  }
  saveFui() {
    if (this.saveFile) { this.saveFile({ ...this.forChip(), volume: this.vol }, this.n); return; }
    const bytes = writeFui(quieterRanges(this.forChip()).inst);
    const name = (this.inst.name || `opl4wav_${this.n}`).replace(/[\\/:*?"<>|]/g, '_') + '.fui';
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
    const opt = (v, label) => `<option value="${v}"${this.pattern === v ? ' selected' : ''}>${label}</option>`;
    const slider = (f) => `<label title="${T(f)}"><span>${f}</span><input type="range" min="0" max="${LIMIT[f]}" step="1" data-p="${f}"><input type="number" min="0" max="${LIMIT[f]}" data-pn="${f}"><output data-po="${f}"></output></label>`;
    this.root.innerHTML = `
      <div class="we-bar">
        <b class="we-title"></b>
        <span class="tool-group"><button type="button" class="btn small" data-act="undo">↶ ${T('undo')}</button><button type="button" class="btn small" data-act="redo">↷ ${T('redo')}</button></span>
        <button type="button" class="btn small" data-act="listen" title="${T('listenTip')}">${T('listen')}</button>
        <select class="we-oct" aria-label="${placeText(this.lang(), 'octave')}">${[1, 2, 3, 4, 5, 6, 7].map((o) => `<option value="${o}"${o === this.octave ? ' selected' : ''}>o${o} C</option>`).join('')}</select>
        <select class="oe-pat" aria-label="${placeText(this.lang(), 'pattern')}">${opt('note', T('patNote'))}${opt('chord', T('patChord'))}${opt('scale', T('patScale'))}${opt('short', T('patShort'))}</select>
        <button type="button" class="btn small" data-act="wav" title="${T('addWavTip')}">${T('addWav')}</button>
        <button type="button" class="btn small" data-act="open" title="${T('openFuiTip')}">${T('openFui')}</button>
        <button type="button" class="btn small" data-act="save" title="${T('saveFuiTip')}">${T('saveFui')}</button>
        <input type="file" accept=".fui" hidden data-file="fui"><input type="file" accept=".wav,audio/wav" multiple hidden data-file="wav">
        <span class="spacer"></span>
        <button type="button" class="btn small" data-act="apply" title="${T(this.def.pack ? 'applyPackTip' : 'applyTip')}">${T('apply')}</button>
        <button type="button" class="btn small primary" data-act="done" title="${T('doneTip')}">${T('done')}</button>
        <button type="button" class="btn small" data-act="cancel" title="${T('cancelTip')}">${T('cancel')}</button>
      </div>
      <div class="fe-main">
        <div class="ow-head">
          <label class="fe-fb">${T('name')} <input type="text" class="oe-name" maxlength="32" spellcheck="false">${this.def.pack ? nameRoom : ''}</label>
          <label class="fe-fb" title="${T(this.def.pack ? 'volumePackTip' : 'volumeTip')}">${T('volume')} <input type="number" min="0" max="100" class="ow-vol"></label>
          <p class="we-note oe-status" aria-live="polite"></p>
        </div>
        <div class="ow-grid">
          <section class="ow-box ow-samples">
            <header><b>${T('samples')}</b><span class="spacer"></span><button type="button" class="btn small" data-act="remove">${T('remove')}</button></header>
            <select class="ow-list" size="5" aria-label="${T('samples')}"></select>
            <p class="we-note ow-empty">${T('noSamples')}</p>
            <canvas class="ow-graph" title="${T('hint')}"></canvas>
            <p class="we-note ow-info"></p>
            <div class="ow-fields">
              <label title="${T('baseTip')}">${T('base')} <input type="text" class="ow-base" size="5" spellcheck="false"></label>
              <span class="ow-rate" title="${T('rate')}"></span>
              <label title="${T('bitsTip')}">${T('bits')} <select class="ow-bits"><option value="8">8</option><option value="12">12</option><option value="16">16</option></select></label>
              <label title="${T('loopTip')}"><input type="checkbox" class="ow-loop"> ${T('loop')}</label>
              <label>${T('from')} <input type="number" min="0" class="ow-ls"></label>
              <label>${T('to')} <input type="number" min="1" class="ow-le"></label>
            </div>
          </section>
          <section class="ow-box ow-env">
            <header><b>${T('env')}</b></header>
            <canvas class="fe-env ow-envgraph"></canvas>
            <div class="fe-rows">${ENV_FIELDS.map(slider).join('')}</div>
            <header><b>${T('lfo')}</b></header>
            <div class="fe-rows">${LFO_FIELDS.map(slider).join('')}</div>
            <div class="oe-flags">${['damp', 'reverb', 'lfoReset', 'levelDirect'].map((k) => `<label title="${T(k + 'Tip')}"><input type="checkbox" data-flag="${k}"> ${T(k)}</label>`).join('')}</div>
          </section>
          <section class="ow-box ow-moves">
            <header><b title="${T('movesTip')}">${T('moves')}</b></header>
            ${['VE', 'KE', 'PE', 'KT'].map((k) => `<div class="ow-move" data-move="${k}"><span>${T(k)}</span><select aria-label="${T(k)}"></select>${this.onTable ? `<button type="button" class="btn small" data-table="edit" title="${T('editTableTip')}">${T('editTable')}</button><button type="button" class="btn small" data-table="new" title="${T('newTableTip')}">${T('newTable')}</button>` : ''}${k === 'KE' ? ['speed', 'depth', 'start'].map((f) => `<label title="${T(f === 'start' ? 'startKeTip' : f + 'Tip')}">${T(f)} <input type="number" data-arg="${f}" min="${f === 'depth' ? -9999 : f === 'speed' ? 1 : 0}" max="9999"></label>`).join('') + '<output class="ow-clocks"></output>' : k === 'KT' ? `<label title="${T('startKtTip')}">${T('start')} <input type="number" data-arg="start" min="0" max="103"></label>` : ''}</div>`).join('')}
            <label class="ow-rest" title="${T('restTip')}"><span>${T('rest')}</span><textarea class="ow-cmds" rows="2" spellcheck="false"></textarea></label>
            <code class="ow-all"></code><output class="ow-bytes nm-room"></output>
          </section>
          <section class="ow-box ow-map">
            <header><b title="${T('mapTip')}">${T('map')}</b><span class="spacer"></span><button type="button" class="btn small" data-act="range">${T('addRange')}</button></header>
            <label class="fe-fb"><span class="ow-initname"></span> <select class="ow-init"></select></label>
            <p class="we-note ow-gaps" hidden><span></span> <button type="button" class="btn small" data-act="fill" title="${T('fillGapsTip')}">${T('fillGaps')}</button></p>
            <table class="ow-table"><thead><tr><th>${T('lo')}</th><th>${T('hi')}</th><th>${T('samples')}</th><th>${T('shift')}</th><th>${T('volume')}</th><th></th></tr></thead><tbody></tbody></table>
          </section>
        </div>
      </div>`;
    this.wire();
  }

  wire() {
    const q = (s) => this.root.querySelector(s);
    const all = (s) => this.root.querySelectorAll(s);
    const cur = () => this.inst.samples[this.sel];
    q('[data-act="undo"]').onclick = () => this.undo();
    q('[data-act="redo"]').onclick = () => this.redo();
    q('[data-act="listen"]').onclick = () => this.playNote();
    q('.we-oct').onchange = (e) => { this.octave = +e.target.value; this.stopNote(); this.playNote(); };
    q('.oe-pat').onchange = (e) => { this.pattern = e.target.value; this.stopNote(); this.playNote(); };
    q('[data-act="open"]').onclick = () => q('[data-file="fui"]').click();
    q('[data-act="wav"]').onclick = () => q('[data-file="wav"]').click();
    q('[data-file="fui"]').onchange = (e) => { this.openFui(e.target.files[0]); e.target.value = ''; };
    q('[data-file="wav"]').onchange = (e) => { this.addWavs([...e.target.files]); e.target.value = ''; };
    q('[data-act="save"]').onclick = () => this.saveFui();
    q('[data-act="apply"]').onclick = () => this.onApply(this.result());
    q('[data-act="done"]').onclick = () => { if (this.onApply(this.result()) === false) return; this.close(); this.onClose(); };
    q('[data-act="cancel"]').onclick = () => { this.close(); this.onClose(); };
    const named = (name) => this.change((x) => { x.name = name; });
    q('.oe-name').value = this.inst.name || '';
    if (this.def.pack) wireName(q('.oe-name'), { lang: this.lang, get: () => this.inst.name || '', set: named });
    else q('.oe-name').onchange = (e) => named(e.target.value.trim());
    q('.ow-vol').onchange = (e) => { this.snapshot(); this.vol = clampTo(e.target.value, 100); this.render(); };
    q('.ow-list').onchange = (e) => { this.sel = +e.target.value; this.render(); };
    q('[data-act="remove"]').onclick = () => {
      if (!cur()) return;
      this.change((x) => {
        const k = this.sel;
        x.samples.splice(k, 1);
        if (x.map) x.map = x.map.filter((r) => r.sample !== k).map((r) => ({ ...r, sample: r.sample > k ? r.sample - 1 : r.sample }));
        if (x.map && !x.map.length) x.map = null;
        x.init = x.init > k ? x.init - 1 : x.init === k ? 0 : x.init;
        this.sel = Math.max(0, Math.min(this.sel, x.samples.length - 1));
      });
    };
    // The base note: the note that plays the sample at its own rate (the file's, or for a
    // sample from a .fui its rate on o4c); the rate on o4c follows.
    q('.ow-base').onchange = (e) => {
      if (!cur()) { this.render(); return; }
      const m = this.typed(e.target, noteName(this.baseNote(cur())));
      if (m === null) return;
      this.change(() => { cur().rate = cur().fileRate * 2 ** ((60 - m) / 12); });
    };
    q('.ow-bits').onchange = (e) => this.change(() => { cur().bits = +e.target.value; });
    q('.ow-loop').onchange = (e) => this.change(() => {
      const s = cur();
      if (e.target.checked) { s.loopStart = Math.max(0, Math.floor(s.data.length * 0.75)); s.loopEnd = s.data.length; } else s.loopStart = s.loopEnd = -1;
    });
    q('.ow-ls').onchange = (e) => this.change(() => { const s = cur(); s.loopStart = clampTo(e.target.value, s.loopEnd - 1); });
    q('.ow-le').onchange = (e) => this.change(() => { const s = cur(); s.loopEnd = clampTo(e.target.value, s.data.length, s.loopStart + 1); });
    let gesture = false;
    const begin = () => { if (!gesture) { this.snapshot(); gesture = true; } };
    const end = () => { gesture = false; };
    const param = (f, v) => { begin(); (ENV_FIELDS.includes(f) ? this.inst.env : this.inst.lfo)[f] = clampTo(v, LIMIT[f]); this.render(); };
    all('[data-p]').forEach((el) => { el.addEventListener('input', (e) => param(el.dataset.p, e.target.value)); el.addEventListener('change', end); });
    all('[data-pn]').forEach((el) => el.addEventListener('change', (e) => { param(el.dataset.pn, e.target.value); end(); }));
    all('[data-flag]').forEach((el) => { el.onchange = () => this.change((x) => { x[el.dataset.flag] = el.checked; }); });
    all('.ow-move').forEach((el) => {
      const kind = el.dataset.move, now = () => commandMoves(this.inst.commands)[kind], put = (p) => this.change((x) => { x.commands = withPick(x.commands, kind, p); });
      el.querySelector('select').onchange = (e) => put(e.target.value === '' ? null : { ...now(), n: +e.target.value });
      el.querySelectorAll('[data-arg]').forEach((i) => {
        i.onchange = () => {
          const f = i.dataset.arg, given = i.value.trim() !== '';
          put({ ...now(), [f]: given ? clampTo(i.value, +i.max, +i.min) : f === 'start' ? 0 : null });
        };
      });
      el.querySelectorAll('[data-table]').forEach((b) => { b.onclick = () => this.onTable(kind, b.dataset.table === 'new' ? null : now()?.n ?? null); });
    });
    q('.ow-cmds').oninput = (e) => this.countCommands(withRest(this.inst.commands, e.target.value.replace(/[{}]/g, ' ')));
    q('.ow-cmds').onchange = (e) => this.change((x) => { x.commands = withRest(x.commands, e.target.value.replace(/[{}]/g, ' ')); });
    q('.ow-init').onchange = (e) => this.change((x) => { x.init = +e.target.value; });
    q('[data-act="fill"]').onclick = () => this.change((x) => {
      x.map.push(...mapGaps(x).map((g) => ({ ...g, sample: x.init, shift: 0 })));
      // (in the order of the notes, unless one covers another: then the first of them is the one that counts)
      const sorted = x.map.slice().sort((a, b) => a.lo - b.lo);
      if (sorted.every((r, i) => !i || r.lo > sorted[i - 1].hi)) x.map = sorted;
    });
    q('[data-act="range"]').onclick = () => this.change((x) => {
      const last = x.map?.at(-1);
      const lo = last ? Math.min(127, last.hi + 1) : 60;
      (x.map ||= []).push({ lo, hi: Math.min(127, lo + 11), sample: this.sel, shift: 0 });
    });
    q('.ow-table').addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-r]');
      if (!tr) return;
      const r = +tr.dataset.r, key = e.target.dataset.k, isNote = key === 'lo' || key === 'hi';
      const note = isNote ? this.typed(e.target, noteName(this.inst.map[r][key])) : null;
      if (isNote && note === null) return;
      this.change((x) => {
        const row = x.map[r];
        if (isNote) { row[key] = note; if (row.lo > row.hi) [row.lo, row.hi] = [row.hi, row.lo]; }
        else if (key === 'sample') row.sample = +e.target.value;
        else if (key === 'shift') row.shift = clampTo(e.target.value, 48, -48);
        else if (key === 'volume') row.volume = clampTo(e.target.value, 100, 0);
      });
    });
    q('.ow-table').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del]');
      if (!b) return;
      this.change((x) => { x.map.splice(+b.dataset.del, 1); if (!x.map.length) x.map = null; });
    });
    this.wireGraph(q('.ow-graph'));
    this.root.addEventListener('keydown', (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
    });
    new ResizeObserver(() => this.draw()).observe(q('.ow-graph'));
  }

  // The note typed into a field; one that is none is told of and the field goes back. -> MIDI | null
  typed(el, now) {
    const m = typedNote(el.value), given = el.value.trim();
    if (m === null) { el.value = now; this.say(this.t('noteBad', given, now)); el.focus(); el.select(); } else this.message = '';
    return m;
  }

  // Dragging a loop marker on the sample graph.
  wireGraph(canvas) {
    let drag = null;
    const pos = (e) => {
      const s = this.inst.samples[this.sel];
      const r = canvas.getBoundingClientRect();
      return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * s.data.length);
    };
    canvas.addEventListener('pointerdown', (e) => {
      const s = this.inst.samples[this.sel];
      if (!s || s.loopStart < 0) return;
      const at = pos(e), near = (x) => Math.abs(x - at) / s.data.length < 0.03;
      drag = near(s.loopEnd) ? 'loopEnd' : near(s.loopStart) ? 'loopStart' : null;
      if (!drag) return;
      this.snapshot();
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const s = this.inst.samples[this.sel], at = pos(e);
      if (drag === 'loopStart') s.loopStart = Math.max(0, Math.min(at, s.loopEnd - 1));
      else s.loopEnd = Math.max(s.loopStart + 1, Math.min(at, s.data.length));
      this.render();
    });
    const stop = () => { drag = null; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  }

  render() {
    if (!this.def) return;
    const q = (s) => this.root.querySelector(s);
    const all = (s) => this.root.querySelectorAll(s);
    const x = this.inst, s = x.samples[this.sel];
    q('.we-title').textContent = `@${this.n} · ${this.def.pack ? this.def.pack + ' · ' : ''}${this.t('title')}`;
    q('[data-act="undo"]').disabled = !this.history.length;
    q('[data-act="redo"]').disabled = !this.future.length;
    const busy = document.activeElement;
    if (busy !== q('.oe-name')) { q('.oe-name').value = x.name || ''; countName(q('.oe-name'), this.lang()); }
    if (busy !== q('.ow-vol')) q('.ow-vol').value = this.vol;
    q('.oe-status').textContent = this.message;
    const names = x.samples.map((smp, i) => `${i}: ${smp.name || '-'} (${smp.bits}b${smp.loopStart >= 0 ? ', loop' : ''})`);
    q('.ow-list').innerHTML = names.map((nm, i) => `<option value="${i}"${i === this.sel ? ' selected' : ''}></option>`).join('');
    q('.ow-list').querySelectorAll('option').forEach((o, i) => { o.textContent = names[i]; });
    q('.ow-empty').hidden = !!x.samples.length;
    q('[data-act="remove"]').disabled = !s;
    this.root.querySelectorAll('.ow-fields input, .ow-fields select').forEach((el) => { el.disabled = !s; });
    if (s) {
      const len = Math.min(s.data.length, MAX_SAMPLE);
      const bytes = s.bits === 8 ? len : s.bits === 12 ? Math.ceil(len * 1.5) : len * 2;
      q('.ow-info').textContent = this.t('sampleInfo', s.data.length, (bytes / 1024).toFixed(1)) + (s.data.length > MAX_SAMPLE ? ' ' + this.t('tooLong') : '');
      if (busy !== q('.ow-base')) q('.ow-base').value = noteName(this.baseNote(s));
      q('.ow-rate').textContent = `MIDI ${this.baseNote(s)} · o4c: ${Math.round(s.rate)} Hz`;
      q('.ow-bits').value = String(s.bits);
      q('.ow-loop').checked = s.loopStart >= 0;
      q('.ow-ls').disabled = q('.ow-le').disabled = s.loopStart < 0;
      q('.ow-ls').value = s.loopStart >= 0 ? s.loopStart : '';
      q('.ow-le').value = s.loopStart >= 0 ? s.loopEnd : '';
      q('.ow-le').max = s.data.length;
    } else q('.ow-info').textContent = '';
    all('[data-p]').forEach((el) => { if (el !== busy) el.value = (ENV_FIELDS.includes(el.dataset.p) ? x.env : x.lfo)[el.dataset.p]; });
    all('[data-pn]').forEach((el) => { if (el !== busy) el.value = (ENV_FIELDS.includes(el.dataset.pn) ? x.env : x.lfo)[el.dataset.pn]; });
    all('[data-po]').forEach((el) => {
      const f = el.dataset.po, v = (ENV_FIELDS.includes(f) ? x.env : x.lfo)[f];
      el.textContent = f === 'LFO' ? `${LFO_HZ[v]}Hz` : f === 'VIB' ? `${VIB_CENTS[v]}¢` : f === 'AM' ? `${AM_DB[v]}dB` : f === 'DL' ? (v ? `-${v === 15 ? 93 : v * 3}dB` : '0dB') : '';
    });
    all('[data-flag]').forEach((el) => { el.checked = !!x[el.dataset.flag]; });
    const esc = (v) => String(v).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
    const sampleOptions = (pick) => x.samples.map((smp, i) => `<option value="${i}"${i === pick ? ' selected' : ''}>${i}: ${esc((smp.name || '-').slice(0, 14))}</option>`).join('');
    q('.ow-init').innerHTML = sampleOptions(x.init);
    q('.ow-initname').textContent = this.t(x.map ? 'initGaps' : 'init');
    const gaps = mapGaps(x), span = (g) => (g.lo === g.hi ? noteName(g.lo) : `${noteName(g.lo)}–${noteName(g.hi)}`);
    q('.ow-gaps').hidden = !gaps.length;
    q('.ow-gaps span').textContent = gaps.length ? this.t('gapNote', gaps.slice(0, 6).map(span).join(', ') + (gaps.length > 6 ? ' …' : '')) : '';
    q('[data-act="fill"]').disabled = !x.samples.length;
    q('.ow-table tbody').innerHTML = (x.map || []).map((r, i) => `<tr data-r="${i}">
      <td><input type="text" size="5" data-k="lo" value="${noteName(r.lo)}"></td><td><input type="text" size="5" data-k="hi" value="${noteName(r.hi)}"></td>
      <td><select data-k="sample">${sampleOptions(r.sample)}</select></td><td><input type="number" min="-48" max="48" data-k="shift" value="${r.shift}"></td><td><input type="number" min="0" max="100" data-k="volume" value="${r.volume ?? 100}"></td>
      <td><button type="button" class="btn small" data-del="${i}">×</button></td></tr>`).join('');
    const moves = commandMoves(x.commands), lists = this.tables(x);
    all('.ow-move').forEach((el) => {
      const kind = el.dataset.move, p = moves[kind], list = lists[kind] || [], sel = el.querySelector('select');
      const items = p && !list.some((i) => i.n === p.n) ? [{ n: p.n, name: this.t('noSuch') }, ...list] : list;
      sel.innerHTML = `<option value="">${this.t('none')}</option>` + items.map((i) => `<option value="${i.n}">${esc(`?${kind}${i.n}${i.name ? ` ${i.name}` : ''}${i.song ? ` (${this.t('inSong')})` : ''}`)}</option>`).join('');
      sel.value = p ? String(p.n) : '';
      el.querySelectorAll('[data-arg]').forEach((i) => { i.disabled = !p; if (i !== busy || !p) i.value = p ? (i.dataset.arg === 'start' ? p.start || '' : p[i.dataset.arg] ?? '') : ''; });
      const edit = el.querySelector('[data-table="edit"]');
      if (edit) edit.disabled = !p || !list.some((i) => i.n === p.n);
    });
    if (busy !== q('.ow-cmds')) q('.ow-cmds').value = moves.rest;
    const from = q('.ow-clocks'), ke = moves.KE;
    if (from) from.textContent = ke ? placeText(this.lang(), 'clocks', ke.start || 0, (lists.KE || []).find((i) => i.n === ke.n)?.speed ?? 100) : '';
    this.countCommands(x.commands);
    q('.ow-all').textContent = x.commands?.trim() ? `{${x.commands.trim()}}` : '';
    this.renderListen();
    this.draw();
  }

  // How much of its room in the package the commands take, once there is much of them.
  countCommands(text) {
    const el = this.root.querySelector('.ow-bytes'), n = new TextEncoder().encode((text || '').trim()).length;
    el.textContent = this.def.pack && n > 1000 ? this.t('cmdBytes', n.toLocaleString('en-US'), MAX_TEXT.toLocaleString('en-US')) : '';
    el.classList.toggle('over', n > MAX_TEXT);
  }

  // The note on which the sample plays at its own rate (fileRate), rounded.
  baseNote(s) { return 60 + Math.round(12 * Math.log2(s.fileRate / s.rate)); }

  draw() {
    if (this.root.hidden) return;
    this.drawSample();
    this.drawEnvelope();
  }

  drawSample() {
    const canvas = this.root.querySelector('.ow-graph');
    const st = canvas && this.setup(canvas);
    if (!st) return;
    const { g, w, h } = st;
    const c = this.colors(), s = this.inst.samples[this.sel];
    g.fillStyle = c.bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = c.grid; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    if (!s || !s.data.length) return;
    const n = s.data.length, X = (i) => (i / n) * w;
    if (s.loopStart >= 0) {
      g.fillStyle = c.loop; g.fillRect(X(s.loopStart), 0, X(s.loopEnd) - X(s.loopStart), h);
    }
    if (n > MAX_SAMPLE) { g.fillStyle = c.bad; g.fillRect(X(MAX_SAMPLE), 0, w - X(MAX_SAMPLE), h); }
    g.strokeStyle = c.line; g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x < w; x++) {
      const a = Math.floor((x / w) * n), b = Math.max(a + 1, Math.floor(((x + 1) / w) * n));
      let lo = 32767, hi = -32768;
      for (let i = a; i < b && i < n; i++) { const v = s.data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      g.moveTo(x + 0.5, h / 2 - (hi / 32768) * (h / 2 - 2));
      g.lineTo(x + 0.5, h / 2 - (lo / 32768) * (h / 2 - 2) + 0.5);
    }
    g.stroke();
    if (s.loopStart >= 0) {
      g.strokeStyle = c.accent; g.lineWidth = 2;
      for (const at of [s.loopStart, s.loopEnd]) { g.beginPath(); g.moveTo(X(at), 0); g.lineTo(X(at), h); g.stroke(); }
    }
  }

  // The envelope as a picture in the manner of Furnace's: attack, decay 1 to DL, decay 2 while
  // the key is held (left of the dashed line), then the release at RR. Rate 0 holds;
  // higher rates are steeper (a picture, not the chip's timing).
  drawEnvelope() {
    const canvas = this.root.querySelector('.ow-envgraph');
    const st = canvas && this.setup(canvas);
    if (!st) return;
    const { g, w, h } = st;
    const c = this.colors(), e = this.inst.env;
    g.fillStyle = c.bg; g.fillRect(0, 0, w, h);
    const top = 4, bottom = h - 3, Y = (lv) => bottom - lv * (bottom - top);   // lv 1 = full
    const off = 0.7 * w;
    const pts = [[0, 0]];
    let x = 0, lv = 0;
    // from lv to `to` at `rate` (0 holds), stopping at x = until
    const go = (rate, to, until) => {
      const dx = rate ? (Math.abs(to - lv) * 1.05 * w) / (1 + rate) : Infinity;
      if (x + dx <= until) { x += dx; lv = to; } else { lv += (to - lv) * ((until - x) / dx); x = until; }
      pts.push([x, lv]);
    };
    const dl = e.DL === 15 ? 0 : 10 ** (-(e.DL * 3) / 20);
    go(e.AR, 1, off);
    if (x < off) go(e.D1R, dl, off);
    if (x < off) go(e.D2R, 0, off);
    if (x < off) { x = off; pts.push([x, lv]); }
    const held = pts.length;
    if (lv > 0) go(e.RR, 0, w);
    g.strokeStyle = c.grid; g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(off + 0.5, 0); g.lineTo(off + 0.5, h); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = c.accent; g.lineWidth = 2;
    g.beginPath();
    pts.forEach(([px, pl], i) => (i ? g.lineTo(px, Y(pl)) : g.moveTo(px, Y(pl))));
    g.stroke();
    g.lineWidth = 1;
    if (pts.length > held) { g.fillStyle = c.loop; g.beginPath(); g.moveTo(off, Y(0)); pts.slice(held - 1).forEach(([px, pl]) => g.lineTo(px, Y(pl))); g.lineTo(pts.at(-1)[0], Y(0)); g.closePath(); g.fill(); }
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

