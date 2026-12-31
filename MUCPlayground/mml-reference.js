// MUCOM88 MML reference for the editor's suggestions, taken from the MUCEdit manual
// (MUCEdit/MUCEdit*.md) and the MUCOMSX extension guides. Each entry:
//   label   what is shown and matched against what you type (case matters in MML)
//   insert  text inserted; "$0" marks where the caret goes (default: the end)
//   sig     the argument form
//   on      part kinds it applies to: fm, ssg, rhythm, pcm (omitted: all)
//   en/ko/ja  one-line descriptions

export const TAGS = [
  { label: '#mucom88', insert: '#mucom88 1.7', en: 'MUCOM88 version information', ko: 'MUCOM88 버전 정보', ja: 'MUCOM88のバージョン情報' },
  { label: '#title', insert: '#title $0', en: 'Song title', ko: '곡 제목', ja: '曲名' },
  { label: '#composer', insert: '#composer $0', en: 'Composer', ko: '작곡자', ja: '作曲者' },
  { label: '#author', insert: '#author $0', en: 'Who made this MUC (author, arranger)', ko: 'MUC 제작자·편곡자', ja: 'MUCの作者・編曲者' },
  { label: '#date', insert: '#date $0', en: 'Date', ko: '날짜', ja: '日付' },
  { label: '#comment', insert: '#comment $0', en: 'Description or comment', ko: '설명이나 메모', ja: '説明・コメント' },
  { label: '#voice', insert: '#voice $0', en: 'External FM voice file, e.g. VOICE.DAT. Keep it in the header at the top', ko: '외부 FM 음색 파일 (예: VOICE.DAT). 파일 맨 위 헤더에 두세요', ja: '外部FM音色ファイル（例: VOICE.DAT）。先頭のヘッダーに置きます' },
  { label: '#pcm', insert: '#pcm $0', en: 'PCM bank file for part K, e.g. PCM01.BIN', ko: 'K 파트용 PCM 뱅크 파일 (예: PCM01.BIN)', ja: 'Kパート用PCMバンクファイル（例: PCM01.BIN）' },
  { label: '#mucomsx', insert: '#mucomsx', en: 'Save .mub writes the stream of the song\'s own chips (msPs 0200): what the song writes to the YM2608, the MSX PSG, the SCC and the MSX-MUSIC, tick by tick, for an MSX player without a sequencer. The ADPCM samples the song plays go inside, or stay in the #pcm file. Play still plays the song itself. Not with #opl4 or OPL4 MML rows', ko: '.mub 저장이 곡 자신의 칩용 스트림(msPs 0200)이 됩니다: 곡이 YM2608, MSX PSG, SCC, MSX-MUSIC에 쓰는 값을 틱 단위로 담은 것으로, 시퀀서가 없는 MSX 재생기용입니다. 곡이 연주하는 ADPCM 샘플은 안에 넣거나 #pcm 파일에 둡니다. 재생 버튼은 그대로 곡 자체를 연주합니다. #opl4나 OPL4 MML 줄과 함께 쓸 수 없습니다', ja: '.mub保存が曲自身のチップ用ストリーム（msPs 0200）になります：曲がYM2608、MSXのPSG、SCC、MSX-MUSICに書く値をティック単位で収めたもので、シーケンサーを持たないMSXプレイヤー用です。曲が演奏するADPCMサンプルは中に入れるか、#pcmファイルに置いたままにします。再生ボタンは曲そのものを演奏します。#opl4やOPL4 MMLの行とは併用できません' },
  { label: '#opl4', insert: '#opl4', en: 'Save .mub writes the OPL4 register stream (msPs): FM A–C, H–J to the OPL4\'s FM, SSG to the MSX PSG, rhythm and ADPCM to OPL4 waves, MSX-MUSIC to the OPL4\'s FM; MSX PSG and SCC as they are. Play sounds as that stream does', ko: '.mub 저장이 OPL4용 레지스터 스트림(msPs)이 됩니다: FM A–C, H–J는 OPL4 FM, SSG는 MSX PSG, 리듬과 ADPCM은 OPL4 웨이브, MSX-MUSIC은 OPL4 FM으로. MSX의 PSG와 SCC는 그대로 들어갑니다. 재생도 그 스트림의 소리로 들립니다', ja: '.mub保存がOPL4用レジスタストリーム（msPs）になります：FM A–C, H–JはOPL4のFM、SSGはMSXのPSG、リズムとADPCMはOPL4のウェーブ、MSX-MUSICはOPL4のFMへ。MSXのPSGとSCCはそのまま入ります。再生もそのストリームの音で鳴ります' },
  { label: '#opl4wav', insert: '#opl4wav $0, name, file.wav, 100, o4c', en: 'OPL4 MML: instrument n of the WAV rows from a wav file — number, name, file, volume 0–100, base note, range, {commands}', ko: 'OPL4 MML: wav 파일로 만드는 WAV 줄의 n번 악기 — 번호, 이름, 파일, 음량 0–100, 기준음, 음역, {명령}', ja: 'OPL4 MML: wavファイルから作るWAV行のn番の楽器 — 番号、名前、ファイル、音量0–100、基準音、音域、{コマンド}' },
  { label: '#opl4wavs', insert: '#opl4wavs $0', en: 'OPL4 MML: a package (.o4w) of up to 1,024 wave instruments for the WAV rows (@1–@1024; a song plays 128 waves at most), ?VE ?KE ?PE ?KT tables and OPL voices. What the song itself defines under the same number wins. Only the samples played go into the MUB', ko: 'OPL4 MML: 패키지(.o4w). WAV 줄의 웨이브 악기 1024개까지(@1–@1024. 한 곡이 연주하는 웨이브는 128개까지), ?VE ?KE ?PE ?KT 표, OPL 음색을 담습니다. 곡에 같은 번호로 적은 것이 먼저입니다. MUB에는 연주하는 샘플만 들어갑니다', ja: 'OPL4 MML: パッケージ（.o4w）。WAV行のウェーブ楽器1024個まで（@1–@1024。1曲で鳴らすウェーブは128個まで）、?VE ?KE ?PE ?KTの表、OPL音色を入れます。曲に同じ番号で書いたものが優先です。MUBには鳴らすサンプルだけが入ります' },
  { label: '#opl3voice', insert: '#opl3voice $0', en: 'OPL4 MML: a file of OPL voices (@n:{…}) for the OP3 rows; with a number, a Furnace OPL instrument (.fui) as voice n. Not read in a song with #opl4wavs', ko: 'OPL4 MML: OP3 줄이 쓰는 OPL 음색(@n:{…}) 파일. 번호를 붙이면 Furnace OPL 악기(.fui)를 n번 음색으로. #opl4wavs가 있는 곡에서는 읽지 않습니다', ja: 'OPL4 MML: OP3行が使うOPL音色(@n:{…})のファイル。番号を付けるとFurnaceのOPL楽器(.fui)をn番の音色に。#opl4wavsのある曲では読みません' },
  { label: '#opl4bits', insert: '#opl4bits $0', en: 'OPL4: bits of the ADPCM samples in the OPL4\'s RAM (8 or 12)', ko: 'OPL4: OPL4 RAM에 넣는 ADPCM 샘플의 비트 수 (8 또는 12)', ja: 'OPL4: OPL4のRAMに入れるADPCMサンプルのビット数（8または12）' },
  { label: '#opl4psg', insert: '#opl4psg $0', en: 'OPL4 MML: the rows of the MSX\'s PSG so many dB quieter (0–45, 3 dB steps), taken off what is written to the chip', ko: 'OPL4 MML: MSX의 PSG 줄을 그 dB만큼 작게 (0–45, 3 dB 단계). 칩에 쓰는 값에서 뺍니다', ja: 'OPL4 MML: MSXのPSGの行をそのdBだけ小さく（0–45、3 dB刻み）。チップに書く値から引きます' },
  { label: '#opl4scc', insert: '#opl4scc $0', en: 'OPL4 MML: the SCC\'s rows so many dB quieter (0–45): the waveforms are written smaller', ko: 'OPL4 MML: SCC 줄을 그 dB만큼 작게 (0–45). 파형을 작게 씁니다', ja: 'OPL4 MML: SCCの行をそのdBだけ小さく（0–45）。波形を小さく書きます' },
  { label: '#sccvoice', insert: '#sccvoice $0', en: 'MUCOMSX msPb0102: SCC wave bank file (SCWD) for SCCA–SCCE; inline @Wn:{…} waves override it. Put it before the music', ko: 'MUCOMSX msPb0102: SCCA–SCCE용 SCC 파형 뱅크 파일(SCWD). 인라인 @Wn:{…}이 우선하며, 악보보다 앞에 둡니다', ja: 'MUCOMSX msPb0102: SCCA–SCCE用のSCC波形バンク（SCWD）。インライン@Wn:{…}が優先。曲より前に置きます' },
  { label: '#SSGExtend', insert: '#SSGExtend On', en: 'MUCOMSX: play D/E/F through SCC/SCC+ (needs the cartridge)', ko: 'MUCOMSX: D/E/F를 SCC/SCC+로 연주 (카트리지 필요)', ja: 'MUCOMSX: D/E/FをSCC/SCC+で演奏（カートリッジが必要）' },
  { label: '#PCMInvert', insert: '#PCMInvert On', en: 'MUCOMSX: reverse K\'s relative octave > and < at compile time', ko: 'MUCOMSX: K 파트의 상대 옥타브 >, <를 컴파일 때 반대로', ja: 'MUCOMSX: Kの相対オクターブ>と<をコンパイル時に反転' },
  { label: '#*', insert: '#*$0{}', en: 'Macro definition: #*1{o4 l8 cdef}, called as *1', ko: '매크로 정의: #*1{o4 l8 cdef}, 호출은 *1', ja: 'マクロ定義: #*1{o4 l8 cdef}、呼び出しは*1' },
];

// Part letters at the start of a line. kind decides which commands are suggested.
export const PARTS = [
  { label: 'A', kind: 'fm', en: 'FM 1', ko: 'FM 1', ja: 'FM 1' },
  { label: 'B', kind: 'fm', en: 'FM 2', ko: 'FM 2', ja: 'FM 2' },
  { label: 'C', kind: 'fm', en: 'FM 3', ko: 'FM 3', ja: 'FM 3' },
  { label: 'D', kind: 'ssg', en: 'SSG 1', ko: 'SSG 1', ja: 'SSG 1' },
  { label: 'E', kind: 'ssg', en: 'SSG 2', ko: 'SSG 2', ja: 'SSG 2' },
  { label: 'F', kind: 'ssg', en: 'SSG 3', ko: 'SSG 3', ja: 'SSG 3' },
  { label: 'G', kind: 'rhythm', en: 'Rhythm (v takes 7 values)', ko: '리듬 (v는 값 7개)', ja: 'リズム（vは7つの値）' },
  { label: 'H', kind: 'fm', en: 'FM 4', ko: 'FM 4', ja: 'FM 4' },
  { label: 'I', kind: 'fm', en: 'FM 5', ko: 'FM 5', ja: 'FM 5' },
  { label: 'J', kind: 'fm', en: 'FM 6', ko: 'FM 6', ja: 'FM 6' },
  { label: 'K', kind: 'pcm', en: 'ADPCM (needs #pcm)', ko: 'ADPCM (#pcm 필요)', ja: 'ADPCM（#pcmが必要）' },
  { label: 'MSXA', kind: 'fm', en: 'MUCOMSX: MSX-MUSIC (YM2413) 1; MSXB/C/H/I/J are 2–6', ko: 'MUCOMSX: MSX-MUSIC(YM2413) 1, MSXB/C/H/I/J는 2–6', ja: 'MUCOMSX: MSX-MUSIC（YM2413）1、MSXB/C/H/I/Jは2–6' },
  { label: 'MSXD', kind: 'ssg', en: 'MUCOMSX: internal MSX PSG 1; MSXE/F are 2–3', ko: 'MUCOMSX: MSX 내장 PSG 1, MSXE/F는 2–3', ja: 'MUCOMSX: MSX内蔵PSG 1、MSXE/Fは2–3' },
  { label: 'SCCA', kind: 'ssg', en: 'MUCOMSX msPb0102: dedicated SCC/SCC+ 1; SCCB–SCCE are 2–5. Waves from @Wn:{32 values −128…127} or #sccvoice; v0–15 is linear', ko: 'MUCOMSX msPb0102: 전용 SCC/SCC+ 1, SCCB–SCCE는 2–5. 파형은 @Wn:{−128…127 값 32개} 또는 #sccvoice, v0–15는 선형 음량', ja: 'MUCOMSX msPb0102: 専用SCC/SCC+ 1、SCCB–SCCEは2–5。波形は@Wn:{−128…127の32値}か#sccvoice、v0–15は線形音量' },
  { label: 'PSGS', kind: 'ssg', en: 'MucoMSX: shared phrases and effects for the PSG rows (?FDn={…}, ?XDn={…}); plays nothing itself', ko: 'MucoMSX: PSG 줄이 함께 쓰는 구절·효과(?FDn={…}, ?XDn={…}), 스스로는 연주하지 않음', ja: 'MucoMSX: PSG行が共有するフレーズ・エフェクト（?FDn={…}、?XDn={…}）、それ自体は演奏しない' },
  { label: 'SCCS', kind: 'ssg', en: 'MucoMSX: shared phrases and effects for the SCC rows', ko: 'MucoMSX: SCC 줄이 함께 쓰는 구절·효과', ja: 'MucoMSX: SCC行が共有するフレーズ・エフェクト' },
  { label: 'OPLS', kind: 'fm', en: 'MucoMSX: shared phrases and effects for the MSX-MUSIC rows', ko: 'MucoMSX: MSX-MUSIC 줄이 함께 쓰는 구절·효과', ja: 'MucoMSX: MSX-MUSIC行が共有するフレーズ・エフェクト' },
  { label: 'MSXG', kind: 'rhythm', en: 'MUCOMSX: MSX-MUSIC rhythm', ko: 'MUCOMSX: MSX-MUSIC 리듬', ja: 'MUCOMSX: MSX-MUSICリズム' },
];

export const COMMANDS = [
  // notes and lengths
  { label: 'r', sig: 'r[length]', en: 'Rest', ko: '쉼표', ja: '休符' },
  { label: 'o', sig: 'o1–o8', on: ['fm', 'ssg', 'pcm'], en: 'Octave; always with its number', ko: '옥타브. 번호를 꼭 적습니다', ja: 'オクターブ。番号を必ず書きます' },
  { label: '>', sig: '>', on: ['fm', 'ssg', 'pcm'], en: 'Octave up', ko: '옥타브 올림', ja: 'オクターブを上げる' },
  { label: '<', sig: '<', on: ['fm', 'ssg', 'pcm'], en: 'Octave down', ko: '옥타브 내림', ja: 'オクターブを下げる' },
  { label: 'l', sig: 'l4, l8, l16 …', en: 'Default length for notes written without one (never l0)', ko: '길이를 안 적은 음표의 기본 길이 (l0은 안 됨)', ja: '音長を書かない音符の基本音長（l0は不可）' },
  { label: '%', sig: 'c%12', en: 'Length in clocks instead of a note value', ko: '음표 길이를 클록으로 직접 지정', ja: '音長をクロックで直接指定' },
  { label: '&', sig: 'c4&c4', en: 'Tie to the next note', ko: '다음 음표와 붙임(타이)', ja: '次の音符とつなぐ（タイ）' },
  { label: '^', sig: '^length', en: 'Add to the length of the preceding note', ko: '앞 음표의 길이를 늘림', ja: '直前の音符の音長を足す' },
  { label: 'C', sig: 'C128', en: 'Base clock: clocks per whole note (default 128)', ko: '기준 클록: 온음표 하나의 클록 수 (기본 128)', ja: '基準クロック：全音符のクロック数（既定128）' },
  // tempo
  { label: 'T', sig: 'T120', en: 'Tempo in BPM (converted to Timer-B)', ko: 'BPM 템포 (Timer-B로 변환)', ja: 'BPMのテンポ（Timer-Bに変換）' },
  { label: 't', sig: 't225', en: 'Raw Timer-B value. t225 is not 225 BPM', ko: 'Timer-B 값 직접 지정. t225는 225 BPM이 아님', ja: 'Timer-B値を直接指定。t225は225 BPMではない' },
  // volume, gate, pan, voice
  { label: 'v', sig: 'v0–15 (SSG)', on: ['fm', 'ssg', 'pcm'], en: 'Volume; for SSG 0–15 is easiest. Range differs by part type', ko: '음량. SSG는 0–15가 기준. 파트 종류마다 범위가 다름', ja: '音量。SSGは0–15が目安。パートの種類で範囲が異なる' },
  { label: 'v', insert: 'v63,31,31,31,31,31,31', sig: 'vtotal,BD,SD,TOP,HH,TOM,RIM', on: ['rhythm'], en: 'Rhythm volumes: overall, then each instrument (7 values)', ko: '리듬 음량: 전체, 그다음 악기별 (값 7개)', ja: 'リズム音量：全体、続いて各楽器（7つの値）' },
  { label: ')', sig: ')[n]', on: ['fm', 'ssg', 'pcm'], en: 'Volume up', ko: '음량 올림', ja: '音量を上げる' },
  { label: '(', sig: '([n]', on: ['fm', 'ssg', 'pcm'], en: 'Volume down', ko: '음량 내림', ja: '音量を下げる' },
  { label: 'V', sig: 'Vn', en: 'Overall volume offset', ko: '전체 음량 오프셋', ja: '全体音量オフセット' },
  { label: 'q', sig: 'q0–', on: ['fm', 'ssg', 'pcm'], en: 'Cut the note this much early. q0 holds to the end', ko: '음을 이만큼 일찍 끊음. q0은 끝까지 유지', ja: '音をこれだけ早く切る。q0は最後まで伸ばす' },
  { label: 'p', sig: 'p1 right, p2 left, p3 both', on: ['fm', 'pcm'], en: 'Pan. p0 can silence both sides', ko: '팬. p0은 양쪽이 모두 꺼질 수 있음', ja: 'パン。p0は両方とも消えることがある' },
  { label: '@', sig: '@n', on: ['fm'], en: 'FM voice number (from #voice or an inline definition)', ko: 'FM 음색 번호 (#voice 파일이나 인라인 정의)', ja: 'FM音色番号（#voiceかインライン定義）' },
  { label: '@', sig: '@n', on: ['ssg'], en: 'SSG preset (not an FM voice)', ko: 'SSG 프리셋 (FM 음색과 다름)', ja: 'SSGプリセット（FM音色とは別）' },
  { label: '@', sig: '@n  1 BD 2 SD 4 TOP 8 HH 16 TOM 32 RIM', on: ['rhythm'], en: 'Rhythm instruments; add numbers to hit several (@9 = BD+HH)', ko: '리듬 악기. 숫자를 더하면 동시에 (@9 = BD+HH)', ja: 'リズム楽器。数を足すと同時発音（@9 = BD+HH）' },
  { label: '@', sig: '@n', on: ['pcm'], en: 'PCM sample number in the #pcm bank', ko: '#pcm 뱅크의 PCM 샘플 번호', ja: '#pcmバンクのPCMサンプル番号' },
  // pitch
  { label: 'D', sig: 'Dn', en: 'Detune; the effect differs by sound source', ko: '디튠. 음원 종류에 따라 효과가 다름', ja: 'デチューン。音源で効果が異なる' },
  { label: 'K', sig: 'Kn', en: 'Transpose (absolute)', ko: '조옮김 (절대)', ja: '移調（絶対）' },
  { label: 'k', sig: 'kn', en: 'Transpose (relative)', ko: '조옮김 (상대)', ja: '移調（相対）' },
  { label: 's', sig: 'sn', en: 'Shuffle: alternating note-length adjustment', ko: '셔플: 음 길이를 번갈아 조정', ja: 'シャッフル：音長を交互に調整' },
  { label: '{', insert: '{$0}', sig: '{c4>c}', on: ['fm', 'ssg', 'pcm'], en: 'Portamento: slide between the notes in braces; the length goes after the first note ({c>c}4 is an error)', ko: '포르타멘토: 중괄호 안의 음 사이를 미끄러지듯. 길이는 첫 음 뒤에 ({c>c}4는 오류)', ja: 'ポルタメント：括弧内の音の間をなめらかに。音長は最初の音の後ろ（{c>c}4はエラー）' },
  // LFO and effects
  { label: 'M', insert: 'M$0,,,', sig: 'Mdelay,speed,depth-step,depth', en: 'Software LFO (four numbers)', ko: '소프트웨어 LFO (숫자 4개)', ja: 'ソフトウェアLFO（4つの数）' },
  { label: 'MF', sig: 'MF0 / MF1', en: 'Software LFO off / on', ko: '소프트웨어 LFO 끔 / 켬', ja: 'ソフトウェアLFOオフ / オン' },
  { label: 'H', sig: 'H…', on: ['fm'], en: 'Hardware LFO (separate from M, channel limits apply)', ko: '하드웨어 LFO (M과 별개, 채널 제한 있음)', ja: 'ハードウェアLFO（Mとは別、チャンネル制限あり）' },
  { label: 'R', sig: 'R / Rm / RF …', en: 'Reverb family', ko: '리버브 계열', ja: 'リバーブ系' },
  { label: 'y', insert: 'y$0,', sig: 'yregister,value', en: 'Direct register write; can change other sound settings', ko: '레지스터 직접 쓰기. 다른 소리 설정까지 바뀔 수 있음', ja: 'レジスタ直接書き込み。他の音色設定も変わり得る' },
  // SSG
  { label: 'P', sig: 'P1 tone, P0 off', on: ['ssg'], en: 'SSG mix: tone / noise output', ko: 'SSG 믹스: 톤·노이즈 출력', ja: 'SSGミックス：トーン・ノイズ出力' },
  { label: 'w', sig: 'wn', on: ['ssg'], en: 'Noise period', ko: '노이즈 주기', ja: 'ノイズ周期' },
  { label: 'E', insert: 'E$0,,,,,', sig: 'E six values', on: ['ssg'], en: 'Software envelope (six values)', ko: '소프트웨어 엔벨로프 (값 6개)', ja: 'ソフトウェアエンベロープ（6つの値）' },
  { label: 'S', sig: 'Sn', on: ['ssg'], en: 'Hardware envelope shape', ko: '하드웨어 엔벨로프 모양', ja: 'ハードウェアエンベロープの形' },
  { label: 'm', sig: 'mn', on: ['ssg'], en: 'Hardware envelope period', ko: '하드웨어 엔벨로프 주기', ja: 'ハードウェアエンベロープ周期' },
  // structure
  { label: '[', insert: '[$0]2', sig: '[ … ]n', en: 'Repeat n times (up to 16 levels)', ko: 'n번 반복 (최대 16단계 중첩)', ja: 'n回繰り返し（16段まで）' },
  { label: '/', sig: '[ … / … ]n', en: 'Leave the repeat here on the last pass', ko: '마지막 반복에서 여기서 빠져나감', ja: '最後の繰り返しでここから抜ける' },
  { label: 'L', sig: 'L', en: 'Song loop point for this part', ko: '이 파트의 곡 루프 지점', ja: 'このパートのループ位置' },
  { label: '*', sig: '*n', en: 'Call macro n (defined with #*n{…})', ko: '매크로 n 호출 (#*n{…}로 정의)', ja: 'マクロnを呼び出す（#*n{…}で定義）' },
  { label: '|', sig: '|', en: 'Separator for readability only', ko: '읽기 쉽게 하는 구분 기호일 뿐', ja: '読みやすくするための区切りのみ' },
  { label: ':', sig: ':', en: 'Skip the rest of this row (on rows of OPL4 MML: the rest of the part)', ko: '이 줄의 나머지를 건너뜀 (OPL4 MML 줄에서는 파트의 나머지)', ja: 'この行の残りを読まない（OPL4 MMLの行ではパートの残り）' },
  { label: ';', sig: '; text', en: 'Comment to the end of the line', ko: '줄 끝까지 주석', ja: '行末までコメント' },
];

// Inline FM voice definition, offered at the start of an indented line.
export const VOICE_TEMPLATE = {
  label: '@ voice',
  insert: '  @$0\n   0,7\n   31,8,4,6,8,36,0,1,0\n   31,8,4,6,8,36,0,1,0\n   31,8,4,6,8,36,0,1,0\n   31,8,4,6,8,36,0,1,0',
  sig: '@n / FB,ALG / 4× AR,D1R,D2R,RR,D1L,TL,KS,ML,DT',
  en: 'Inline FM voice definition (no voice file needed)', ko: '인라인 FM 음색 정의 (음색 파일 불필요)', ja: 'インラインFM音色定義（音色ファイル不要）',
};
