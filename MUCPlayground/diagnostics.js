// Detailed explanations for compiler errors and warnings, in English, Korean and Japanese.
// Keys are mucomDotNET message ids (the engine recovers them from the message text).
// Messages without an entry fall back to families: "can only be used in a part" and
// "problem with command X", where X's correct form comes from mml-reference.js.
import { COMMANDS } from './mml-reference.js';

const H = (en, ko, ja) => ({ en, ko, ja });

const HINTS = {
  E0100: { what: H('The compiler stopped at this position.', '컴파일러가 이 위치에서 멈췄습니다.', 'コンパイラがこの位置で止まりました。'),
    fix: H('Look at the command right at the marked spot: a missing number, an unclosed bracket or a typo is the usual cause.', '표시된 위치의 명령을 보세요. 숫자 누락, 닫히지 않은 괄호, 오타가 흔한 원인입니다.', '印の位置のコマンドを確認してください。数値の抜け、閉じていない括弧、打ち間違いがよくある原因です。') },
  E0200: { what: H('The compiled song is larger than 64 KiB.', '컴파일된 곡이 64 KiB를 넘었습니다.', 'コンパイル後の曲が64 KiBを超えました。'),
    fix: H('Use [ ] repeats instead of writing phrases out, and remove unused parts. Macros are expanded, so they do not shrink the output.', '같은 프레이즈는 [ ] 반복으로 쓰고 쓰지 않는 파트를 지우세요. 매크로는 펼쳐지므로 출력 크기를 줄이지 않습니다.', '同じフレーズは[ ]の繰り返しで書き、使わないパートを消してください。マクロは展開されるので出力は小さくなりません。') },
  E0700: { what: H('One part is longer than the 65,535 bytes a part can hold.', '한 파트가 파트당 한도 65,535바이트를 넘었습니다.', '1つのパートが上限65,535バイトを超えました。'),
    fix: H('The place shown is where it goes over. Shorten that part with [ ] repeats, or move phrases to another part. Macros are expanded, so they do not shrink it.', '표시된 자리에서 한도를 넘습니다. [ ] 반복으로 줄이거나 일부를 다른 파트로 옮기세요. 매크로는 펼쳐지므로 줄어들지 않습니다.', '表示の位置で上限を超えます。[ ]の繰り返しで短くするか、一部を別パートへ移してください。マクロは展開されるので短くなりません。') },
  E0400: { what: H('A macro *n is called but never defined.', '정의되지 않은 매크로 *n을 호출했습니다.', '定義されていないマクロ*nを呼び出しています。'),
    fix: H('Define it near the top, e.g. #*1{o4 l8 cdef}, or correct the number. Macros defined in this song are listed when you type *.', '파일 위쪽에 #*1{o4 l8 cdef}처럼 정의하거나 번호를 고치세요. *를 치면 이 곡에 정의된 매크로가 나옵니다.', '先頭付近で#*1{o4 l8 cdef}のように定義するか番号を直してください。*を入力すると定義済みマクロが表示されます。') },
  E0401: { what: H('A macro could not return to where it was called; macros may be nested too deep or call themselves.', '매크로가 호출 위치로 돌아오지 못했습니다. 너무 깊게 중첩됐거나 자기 자신을 부르는 경우입니다.', 'マクロが呼び出し元へ戻れません。入れ子が深すぎるか自分自身を呼んでいます。'),
    fix: H('Keep macro nesting to 8 levels and make sure no macro calls itself.', '매크로 중첩은 8단계 이내로 하고, 자기 자신을 부르지 않게 하세요.', 'マクロの入れ子は8段以内にし、自分自身を呼ばないようにしてください。') },
  E0403: { what: H('The first note of a portamento { } is not a note.', '포르타멘토 { }의 첫 음이 올바른 음표가 아닙니다.', 'ポルタメント{ }の最初の音が正しい音符ではありません。'), fix: H('Write it as {c>c}4: two notes inside the braces, length after.', '{c>c}4처럼 괄호 안에 음 두 개, 길이는 뒤에 쓰세요.', '{c>c}4のように括弧内に2音、音長は後ろに書きます。') },
  E0404: { what: H('The last note of a portamento { } is not a note.', '포르타멘토 { }의 마지막 음이 올바른 음표가 아닙니다.', 'ポルタメント{ }の最後の音が正しい音符ではありません。'), fix: H('Write it as {c>c}4.', '{c>c}4처럼 쓰세요.', '{c>c}4のように書きます。') },
  E0405: { what: H('A portamento { } has no ending note.', '포르타멘토 { }에 끝 음이 없습니다.', 'ポルタメント{ }に終わりの音がありません。'), fix: H('Put two notes inside the braces: {c>c}4.', '괄호 안에 음을 두 개 넣으세요: {c>c}4', '括弧内に2音入れます: {c>c}4') },
  E0406: { what: H('The portamento slides too far.', '포르타멘토 음정 차이가 너무 큽니다.', 'ポルタメントの音程差が大きすぎます。'), fix: H('Use two notes closer together.', '더 가까운 두 음을 쓰세요.', 'もっと近い2音にしてください。') },
  E0407: { what: H('A portamento is missing its closing }.', '포르타멘토의 닫는 }가 없습니다.', 'ポルタメントの閉じ}がありません。'), fix: H('Close it: {c>c}4.', '{c>c}4처럼 닫으세요.', '{c>c}4のように閉じます。') },
  E0411: { what: H('T0 is not a tempo.', 'T0은 템포가 될 수 없습니다.', 'T0はテンポにできません。'), fix: H('Use a BPM such as T120, or a raw Timer-B value with t.', 'T120 같은 BPM이나 t로 Timer-B 값을 쓰세요.', 'T120のようなBPMか、tでTimer-B値を指定します。') },
  E0419: { what: H('A repeat has more than one /.', '한 반복 안에 /가 두 개 이상 있습니다.', '1つの繰り返しに/が2つ以上あります。'), fix: H('Keep one / per [ ] repeat.', '[ ] 하나에 /는 하나만 쓰세요.', '[ ]1つにつき/は1つだけです。') },
  E0523: { what: H('/ is used outside a [ ] repeat.', '/가 [ ] 반복 밖에 있습니다.', '/が[ ]の繰り返しの外にあります。'), fix: H('Use / only inside [ ]: [c d / e f]2.', '/는 [ ] 안에서만: [c d / e f]2', '/は[ ]の中だけ: [c d / e f]2') },
  E0436: { what: H('A ] has a bad repeat count.', ']의 반복 횟수가 잘못됐습니다.', ']の繰り返し回数が正しくありません。'), fix: H('Write the count right after ]: [cdef]2 (1–255).', ']바로 뒤에 횟수를 쓰세요: [cdef]2 (1–255)', ']の直後に回数を書きます: [cdef]2（1–255）') },
  E0437: { what: H('There is a ] without a matching [.', '짝이 되는 [ 없이 ]가 있습니다.', '対応する[のない]があります。'), fix: H('Add the opening [ or remove the extra ].', '여는 [를 넣거나 남는 ]를 지우세요.', '開き[を足すか、余分な]を消します。') },
  E0438: { what: H('Repeats are nested more than 16 deep.', '반복이 16단계보다 깊게 중첩됐습니다.', '繰り返しの入れ子が16段を超えました。'), fix: H('Flatten the repeats or move a section into a macro.', '반복을 펼치거나 일부를 매크로로 옮기세요.', '繰り返しを展開するか一部をマクロに移します。') },
  E0498: { what: H('A [ repeat is never closed with ].', '[ 반복이 ]로 닫히지 않았습니다.', '[の繰り返しが]で閉じられていません。'), fix: H('Add ] and a count where the repeat should end: [cdef]2. The position shown is often the end of the line, after the open [.', '반복이 끝나는 곳에 ]와 횟수를 넣으세요: [cdef]2. 표시 위치는 흔히 [ 다음의 줄 끝입니다.', '繰り返しの終わりに]と回数を入れます: [cdef]2。表示位置は[の後の行末になることが多いです。') },
  E0439: { what: H('The rest has an invalid length.', '쉼표의 길이가 잘못됐습니다.', '休符の音長が正しくありません。'), fix: H('Write r, r4, r8 … or r%clocks.', 'r, r4, r8 … 또는 r%클록으로 쓰세요.', 'r, r4, r8 …かr%クロックで書きます。') },
  E0472: { what: H('The v value is out of range.', 'v 값이 범위를 벗어났습니다.', 'vの値が範囲外です。'), fix: H('For SSG start with 0–15; for FM take a working song\'s values as a guide.', 'SSG는 0–15로 시작하고, FM은 잘 되는 곡의 값을 기준으로 하세요.', 'SSGは0–15から、FMは動く曲の値を目安にします。') },
  E0473: { what: H('Rhythm (G) volume needs commas: it takes 7 values.', '리듬(G)의 v는 쉼표로 구분한 값 7개가 필요합니다.', 'リズム（G）のvはカンマ区切りの7つの値が必要です。'), fix: H('Write v63,31,31,31,31,31,31: overall, then BD, SD, TOP, HH, TOM, RIM.', 'v63,31,31,31,31,31,31처럼 쓰세요: 전체, BD, SD, TOP, HH, TOM, RIM 순서.', 'v63,31,31,31,31,31,31のように: 全体、BD、SD、TOP、HH、TOM、RIMの順。') },
  E0474: { what: H('Rhythm (G) volume is written wrongly.', '리듬(G)의 v 형식이 잘못됐습니다.', 'リズム（G）のvの書き方が正しくありません。'), fix: H('Use the 7-value form v63,31,31,31,31,31,31.', '값 7개 형식 v63,31,31,31,31,31,31을 쓰세요.', '7つの値の形v63,31,31,31,31,31,31にします。') },
  E0475: { what: H('A rhythm (G) volume value is out of range.', '리듬(G) 음량 값이 범위를 벗어났습니다.', 'リズム（G）の音量値が範囲外です。'), fix: H('Overall 0–63, each instrument 0–31.', '전체 0–63, 악기별 0–31입니다.', '全体0–63、各楽器0–31です。') },
  E0476: { what: H('The ADPCM (K) volume is out of range.', 'ADPCM(K) 음량이 범위를 벗어났습니다.', 'ADPCM（K）の音量が範囲外です。'), fix: H('K uses byte-level volume (0–255), not the FM/SSG scale.', 'K는 FM/SSG와 다른 바이트 단위 음량(0–255)을 씁니다.', 'KはFM/SSGと違うバイト単位の音量（0–255）です。') },
  E0477: { what: H('A command starting with v is not one the compiler knows.', 'v로 시작하는 알 수 없는 명령입니다.', 'vで始まる不明なコマンドです。'), fix: H('Check for a typo; plain volume is v followed by a number.', '오타인지 보세요. 일반 음량은 v 다음에 숫자입니다.', '打ち間違いを確認してください。通常の音量はvの後に数値です。') },
  E0483: { what: H('The l (default length) value is invalid.', 'l(기본 길이) 값이 잘못됐습니다.', 'l（基本音長）の値が正しくありません。'), fix: H('Use l1, l2, l4, l8, l16 …; l0 is not allowed.', 'l1, l2, l4, l8, l16 …을 쓰세요. l0은 안 됩니다.', 'l1, l2, l4, l8, l16 …を使います。l0は不可です。') },
  E0484: { what: H('A length divides the whole note into more parts than the base clock C has.', '길이가 기준 클록 C보다 잘게 나뉘었습니다.', '音長が基準クロックCより細かく分割されています。'), fix: H('With C128 the shortest is 128 (one clock). Use a larger note value or raise C.', 'C128이면 가장 짧은 길이는 128(1클록)입니다. 더 긴 음표를 쓰거나 C를 올리세요.', 'C128なら最短は128（1クロック）です。長い音符にするかCを上げます。') },
  E0486: { what: H('The octave is outside o1–o8.', '옥타브가 o1–o8 범위를 벗어났습니다.', 'オクターブがo1–o8の範囲外です。'), fix: H('Use o1 to o8. A > or < earlier in the part may have pushed it out of range.', 'o1–o8을 쓰세요. 앞의 > 나 <가 범위를 넘게 만들었을 수 있습니다.', 'o1–o8を使います。前の>や<で範囲を超えたのかもしれません。') },
  E0469: { what: H('> raised the octave above 8.', '>로 옥타브가 8을 넘었습니다.', '>でオクターブが8を超えました。'), fix: H('Remove a > or add a < earlier, or set o explicitly.', '>를 빼거나 앞에 <를 넣거나 o로 직접 정하세요.', '>を減らすか前に<を入れるか、oで直接指定します。') },
  E0471: { what: H('< lowered the octave below 1.', '<로 옥타브가 1보다 낮아졌습니다.', '<でオクターブが1を下回りました。'), fix: H('Remove a < or set o explicitly.', '<를 빼거나 o로 직접 정하세요.', '<を減らすかoで直接指定します。') },
  E0489: { what: H('The @ voice number is invalid.', '@ 음색 번호가 잘못됐습니다.', '@の音色番号が正しくありません。'), fix: H('Use a number that exists in the #voice file or in an inline definition (@n lines near the top).', '#voice 파일이나 인라인 정의(위쪽의 @n 줄)에 있는 번호를 쓰세요.', '#voiceファイルかインライン定義（先頭付近の@n行）にある番号を使います。') },
  E0492: { what: H('This @ voice is neither defined in the song nor in the voice file.', '이 @ 음색이 곡 안에도 음색 파일에도 없습니다.', 'この@音色は曲内にも音色ファイルにもありません。'), fix: H('Attach the voice file named by #voice, or define the voice inline (type @ on an indented line for a template). When the message names the voices the file has ("@68: the voice file has @0 to @67"), the file is there but ends before that voice: use the voice file that belongs to this version of the song.', '#voice에 적힌 음색 파일을 첨부하거나, 음색을 인라인으로 정의하세요 (들여쓴 줄에서 @를 치면 틀이 나옵니다). 메시지에 파일이 가진 음색 범위가 나오면("@68: the voice file has @0 to @67") 파일은 있지만 그 음색 앞에서 끝난 것입니다: 이 곡 버전에 맞는 음색 파일을 쓰세요.', '#voiceの音色ファイルを添付するか、インラインで定義します（字下げした行で@を入力するとひな形が出ます）。メッセージにファイルの音色範囲が出る場合（"@68: the voice file has @0 to @67"）、ファイルはありますがその音色の手前で終わっています: この曲の版に合った音色ファイルを使います。') },
  E0508: { what: H('SSG preset @ is outside 0–7.', 'SSG 프리셋 @가 0–7 범위를 벗어났습니다.', 'SSGプリセット@が0–7の範囲外です。'), fix: H('Use @0 to @7 on D, E, F.', 'D, E, F에서는 @0–@7을 쓰세요.', 'D、E、Fでは@0–@7を使います。') },
  E0519: { what: H('The song uses FM voices, but the voice file is missing.', '곡이 FM 음색을 쓰는데 음색 파일이 없습니다.', '曲がFM音色を使っていますが音色ファイルがありません。'),
    fix: H('Attach the file named in #voice (Add voice / PCM, or drop it on the page). With no #voice line, define the voices inline instead.', '#voice에 적힌 파일을 첨부하세요 (음색 / PCM 추가 버튼이나 끌어다 놓기). #voice 줄이 없다면 음색을 인라인으로 정의하세요.', '#voiceのファイルを添付してください（音色 / PCMを追加、またはドロップ）。#voice行がなければ音色をインラインで定義します。') },
  E0800: { what: H('An inline voice definition has the wrong shape.', '인라인 음색 정의의 형식이 잘못됐습니다.', 'インライン音色定義の形が正しくありません。'),
    fix: H('It needs @n, then FB,ALG, then four lines of AR,D1R,D2R,RR,D1L,TL,KS,ML,DT. Check for missing lines and extra spaces or commas.', '@n, 그다음 FB,ALG, 그다음 AR,D1R,D2R,RR,D1L,TL,KS,ML,DT 4줄이 필요합니다. 빠진 줄과 남는 공백·쉼표를 확인하세요.', '@n、FB,ALG、続いてAR,D1R,D2R,RR,D1L,TL,KS,ML,DTの4行が必要です。行の抜けや余分な空白・カンマを確認します。') },
  E0495: { what: H('A macro definition has no number.', '매크로 정의에 번호가 없습니다.', 'マクロ定義に番号がありません。'), fix: H('Write #*1{…}.', '#*1{…}처럼 쓰세요.', '#*1{…}のように書きます。') },
  E0496: { what: H('A macro definition number is invalid.', '매크로 정의 번호가 잘못됐습니다.', 'マクロ定義番号が正しくありません。'), fix: H('Use a number from 0 to 255: #*1{…}.', '0–255 번호를 쓰세요: #*1{…}', '0–255の番号にします: #*1{…}') },
  E0497: { what: H('A macro definition is missing its {.', '매크로 정의에 {가 없습니다.', 'マクロ定義に{がありません。'), fix: H('Write #*1{o4 l8 cdef} with braces around the body.', '#*1{o4 l8 cdef}처럼 본문을 중괄호로 감싸세요.', '#*1{o4 l8 cdef}のように本体を括弧で囲みます。') },
  E0524: { what: H('The pan value is outside 1–6.', '팬 값이 1–6 범위를 벗어났습니다.', 'パンの値が1–6の範囲外です。'), fix: H('p1 right, p2 left, p3 both.', 'p1 오른쪽, p2 왼쪽, p3 양쪽.', 'p1右、p2左、p3両方。') },
  W0406: { what: H('On an SSG part the driver takes this y (register write) for an envelope (E), and the part is lost from here on.', 'SSG 파트에서는 드라이버가 이 y(레지스터 쓰기)를 엔벨로프(E)로 읽어서, 여기부터 이 파트가 망가집니다.', 'SSGパートではドライバがこのy（レジスタ書き込み）をエンベロープ（E）として読むため、ここから先のこのパートが壊れます。'), fix: H('Move it to an FM part.', 'FM 파트로 옮기세요.', 'FMパートへ移してください。') },
  W0411: { what: H('This volume makes the K part silent: the driver adds 4 (and V) to v, and what comes to 250 or more plays as 0 or starts again from 0.', '이 음량이면 K 파트가 소리 나지 않습니다. 드라이버가 v에 4(와 V)를 더하고, 250 이상이 되면 0으로 치거나 0부터 다시 셉니다.', 'この音量ではKパートの音が出ません。ドライバはvに4（とV）を足し、250以上になると0として扱うか、0から数え直します。'), fix: H('v245 is the loudest.', '가장 큰 음량은 v245입니다.', '最大の音量はv245です。') },
  W0412: { what: H('A t or T on an SSG part does not change the tempo here: the song takes it as its tempo from the start.', 'SSG 파트의 t나 T는 이 자리에서 템포를 바꾸지 못하고, 곡의 처음부터의 템포가 됩니다.', 'SSGパートのtやTはこの位置ではテンポを変えず、曲の最初からのテンポになります。'), fix: H('Write a tempo change on an FM part, usually A.', '중간의 템포 변경은 FM 파트(보통 A)에 적으세요.', '途中のテンポ変更はFMパート（普通はA）に書いてください。') },
  // From the page's own check (silence-check.js), not the compiler.
  PG01: { what: H('SSG and PSG parts start with a silent envelope, as in MUCOM88 itself, so the first notes of this part make no sound. (MUCPlayground check, not a compiler message: it looks only at what comes before the first note.)', 'SSG와 PSG 파트는 MUCOM88 자체 동작대로 무음 엔벨로프로 시작해서, 이 파트의 첫 음들은 소리가 나지 않습니다. (컴파일러가 아니라 MUCPlayground의 검사이고, 첫 음표 앞만 봅니다.)', 'SSGとPSGのパートはMUCOM88本来の動作どおり無音のエンベロープで始まるため、このパートの最初の音は鳴りません。（コンパイラではなくMUCPlaygroundのチェックで、最初の音符より前だけを見ます。）'),
    fix: H('Before the first note, choose a preset with @0 (a plain tone) or set an envelope, e.g. E255,0,0,0,0,255.', '첫 음표 앞에 @0(기본 음) 같은 프리셋이나 E255,0,0,0,0,255 같은 엔벨로프를 넣으세요.', '最初の音符の前に、@0（基本の音）などのプリセットか、E255,0,0,0,0,255などのエンベロープを入れます。') },
  PG02: { what: H('This part starts at volume 0, so its first notes make no sound. (MUCPlayground check, not a compiler message: it looks only at what comes before the first note.)', '이 파트는 음량 0으로 시작해서 첫 음들은 소리가 나지 않습니다. (컴파일러가 아니라 MUCPlayground의 검사이고, 첫 음표 앞만 봅니다.)', 'このパートは音量0で始まるため、最初の音は鳴りません。（コンパイラではなくMUCPlaygroundのチェックで、最初の音符より前だけを見ます。）'),
    fix: H('Set a volume before the first note: v12 (SSG, PSG and SCC take 0–15), or v63,31,31,31,31,31,31 on MSXG.', '첫 음표 앞에 음량을 넣으세요: v12(SSG, PSG, SCC는 0–15), MSXG는 v63,31,31,31,31,31,31.', '最初の音符の前に音量を入れます: v12（SSG・PSG・SCCは0–15）、MSXGはv63,31,31,31,31,31,31。') },
  MSX19: { what: H('The header\'s #pcm tag names a PCM file that is not attached. Like MucoMSX (muc2mub, MUCPLAY), the compile does not start (code 19).', '헤더의 #pcm 태그가 지정한 PCM 파일이 첨부되지 않았습니다. MucoMSX(muc2mub, MUCPLAY)와 같이 컴파일을 시작하지 않습니다 (코드 19).', 'ヘッダの#pcmタグが指定したPCMファイルが添付されていません。MucoMSX（muc2mub、MUCPLAY）と同じくコンパイルを始めません（コード19）。'),
    fix: H('Attach the file (Add voice / PCM, or the buttons under the message), or remove the #pcm line if the song has no ADPCM part.', '파일을 첨부하세요(음색 / PCM 추가, 또는 메시지 아래 버튼). 곡에 ADPCM 파트가 없으면 #pcm 줄을 지우세요.', 'ファイルを添付してください（音色 / PCM追加、またはメッセージの下のボタン）。曲にADPCMパートがなければ#pcm行を消してください。') },
  MSX20: { what: H('The K part (ADPCM) plays notes, but the header has no #pcm tag. Like MucoMSX (since 2026-11-17) and MDPlayer4Mac 0.3.2, such a song is not compiled (code 20); a K part with only rests and controls needs no tag.', 'K 파트(ADPCM)에 음표가 있는데 헤더에 #pcm 태그가 없습니다. MucoMSX(2026-11-17부터)와 MDPlayer4Mac 0.3.2처럼 이런 곡은 컴파일하지 않습니다 (코드 20). 쉼표와 제어 명령만 있는 K 파트는 태그가 필요 없습니다.', 'Kパート（ADPCM）に音符があるのにヘッダに#pcmタグがありません。MucoMSX（2026-11-17以降）とMDPlayer4Mac 0.3.2と同じく、このような曲はコンパイルしません（コード20）。休符と制御コマンドだけのKパートにはタグは不要です。'),
    fix: H('Add a #pcm line naming the PCM bank at the top, e.g. #pcm MYSONG.BIN, and attach that file. A #pcm line without a name means MUCOMPCM.BIN (which then must be attached). Songs that used mucompcm.bin without a tag only need the line #pcm.', '맨 위에 PCM 뱅크 이름을 적은 #pcm 줄을 넣고(예: #pcm MYSONG.BIN) 그 파일을 첨부하세요. 이름 없는 #pcm은 MUCOMPCM.BIN을 뜻합니다(그 파일을 첨부해야 함). 태그 없이 mucompcm.bin을 쓰던 곡은 #pcm 한 줄만 넣으면 됩니다.', '先頭にPCMバンク名を書いた#pcm行を入れ（例: #pcm MYSONG.BIN）、そのファイルを添付してください。名前のない#pcmはMUCOMPCM.BINを意味します（そのファイルの添付が必要）。タグなしでmucompcm.binを使っていた曲は#pcmの1行を足すだけです。') },
  MSX16: { what: H('Macros call each other more than eight deep. MucoMSX allows eight levels and refuses deeper nesting (code 16). (Five to eight levels compile, in the extended muPb format.)', '매크로가 8단보다 깊게 서로를 부릅니다. MucoMSX는 8단까지 허용하고 그보다 깊으면 거부합니다 (코드 16). (5–8단은 확장 형식 muPb로 컴파일됩니다.)', 'マクロが8段より深く呼び合っています。MucoMSXは8段まで許し、それより深いと拒否します（コード16）。（5〜8段は拡張形式muPbでコンパイルされます。）'),
    fix: H('Flatten the deepest macros: write the inner phrase out in the outer macro, or use [ ] repeats instead.', '가장 깊은 매크로를 펼치세요. 안쪽 구절을 바깥 매크로에 직접 쓰거나 [ ] 반복을 쓰세요.', '一番深いマクロを展開してください。内側のフレーズを外側のマクロに直接書くか、[ ]の繰り返しを使います。') },
  MSX9: { what: H('The MSX grammar (PSGS / OPLS rows, ? and @ commands on MSX / SCC rows) refused the score (code 9). MucoMSX gives this one code, without a line, for every such error: a command not taken where it stands (the reason follows the message, with its row when the compiler knows it), or a score larger than one input window of the MucoMSX loader (at most 14,976 bytes, comments included).', 'MSX 전용 문법(PSGS·OPLS 행, MSX/SCC 행의 ?·@ 명령)에서 곡을 거부했습니다 (코드 9). MucoMSX는 이런 오류 모두에 줄 번호 없이 이 코드 하나를 씁니다. 그 자리에서 받지 않는 명령이 있거나(메시지 뒤에 이유가 붙고, 컴파일러가 알면 그 줄로 이동합니다), 곡이 MucoMSX 로더의 입력 창 하나(주석 포함 최대 14,976바이트)보다 큰 경우입니다.', 'MSX専用文法（PSGS・OPLS行、MSX/SCC行の?・@コマンド）が曲を拒否しました（コード9）。MucoMSXはこの種のエラーすべてに行番号なしでこのコード1つを使います。その場所では受け付けないコマンドがある（メッセージの後に理由が付き、コンパイラが分かればその行に移動します）か、曲がMucoMSXローダーの入力ウィンドウ1つ（コメント込みで最大14,976バイト）より大きい場合です。'),
    fix: H('Read the reason after the message: it names the command, and the row when it is known. If the score is over 14,976 bytes, shorten it: remove long comments, share phrases with ?FD / ?FC, and use [ ] repeats.', '메시지 뒤의 이유를 보세요. 문제가 된 명령과, 알 수 있으면 그 줄을 알려 줍니다. 곡이 14,976바이트를 넘으면 소스를 줄이세요. 긴 주석을 지우고, ?FD / ?FC로 구절을 공유하고, [ ] 반복을 쓰세요.', 'メッセージの後の理由を見てください。問題のコマンドと、分かればその行を示します。曲が14,976バイトを超えるときはソースを短くしてください。長いコメントを消し、?FD / ?FCでフレーズを共有し、[ ]の繰り返しを使います。') },
  MSX17: { what: H('A row is longer than 1023 bytes (comments and tags count too). MucoMSX refuses such a source before compiling (code 17).', '한 줄이 1023바이트보다 깁니다 (주석과 태그도 포함). MucoMSX는 이런 소스를 컴파일 전에 거부합니다 (코드 17).', '1行が1023バイトを超えています（コメントやタグも含む）。MucoMSXはこのようなソースをコンパイル前に拒否します（コード17）。'),
    fix: H('Split the row into several rows of the same part (a part can go on over many rows).', '그 줄을 같은 파트의 여러 줄로 나누세요 (파트는 여러 줄에 걸쳐 쓸 수 있습니다).', 'その行を同じパートの複数行に分けてください（パートは何行にもわたって書けます）。') },
  PG03: { what: H('A file the song names (#voice, #sccvoice, #pcm or #@pcm) is not attached. The compiler goes on without it, so what it holds is missing from the song. (MUCPlayground check, not a compiler message.)', '곡이 지정한 파일(#voice, #sccvoice, #pcm, #@pcm)이 첨부되지 않았습니다. 컴파일러는 그 파일 없이 계속하므로 그 내용이 곡에서 빠집니다. (컴파일러가 아니라 MUCPlayground의 검사입니다.)', '曲が指定したファイル（#voice、#sccvoice、#pcm、#@pcm）が添付されていません。コンパイラはそのファイルなしで続けるため、その内容が曲から抜けます。（コンパイラではなくMUCPlaygroundのチェックです。）'),
    fix: H('Attach it with the button below or "Add voice / PCM", drop it on the page, or open the song with Folder… so its files come with it. A browser cannot read the files next to a song you open by itself.', '아래 버튼이나 "음색 / PCM 추가"로 첨부하거나, 페이지에 끌어다 놓거나, 폴더…로 곡을 열어 파일이 함께 들어오게 하세요. 브라우저는 곡 하나만 열었을 때 그 옆의 파일을 읽을 수 없습니다.', '下のボタンか「音色 / PCMを追加」で添付するか、ページにドロップするか、フォルダ…で曲を開いてファイルを一緒に読み込んでください。ブラウザは曲を単独で開いたとき、その隣のファイルを読めません。') },
  PG04: { what: H('?WM morphs by reading the wave data from its wave on with a step that grows to 31 bytes, so it walks through about 31 waves. Fewer are defined from there, so the reading wraps to the first waves. (MUCPlayground check, not a compiler message.)', '?WM 모핑은 지정한 파형부터 최대 31바이트까지 커지는 간격으로 파형 데이터를 읽어 약 31개의 파형을 훑습니다. 거기서부터 정의된 파형이 그보다 적어서 처음 파형으로 돌아가 읽습니다. (컴파일러가 아니라 MUCPlayground의 검사입니다.)', '?WMのモーフィングは指定した波形から最大31バイトまで広がる間隔で波形データを読み、約31個の波形をたどります。そこから定義された波形がそれより少ないため、最初の波形に戻って読みます。（コンパイラではなくMUCPlaygroundのチェックです。）'),
    fix: H('For the games\' effect, define about 31 waves from the morph\'s wave on (?WDn={…}), or use a lower wave number. If the wrapped sound is what you want, ignore this.', '게임 같은 효과를 내려면 모핑 파형부터 31개쯤 파형(?WDn={…})을 정의하거나 더 낮은 파형 번호를 쓰세요. 돌아가 읽는 소리를 원하면 무시해도 됩니다.', 'ゲームのような効果には、モーフィングの波形から31個ほど波形（?WDn={…}）を定義するか、もっと小さい波形番号を使ってください。戻って読む音で良ければ無視してかまいません。') },
  PG05: { what: H('An o or v without a number takes the last number written. On the A–K and MSX rows MUCOM88\'s compiler then goes on one character too far: what stands right after it, even behind blanks, is lost (a note, [, /, L …). At the end of a macro it does not come back to the row, which can end in the message that the song is over 64 KiB. (MUCPlayground check, not a compiler message.)', '번호 없는 o와 v는 마지막에 적은 번호를 씁니다. A~K와 MSX 파트에서는 MUCOM88 컴파일러가 한 글자를 더 지나가므로, 빈칸이 있어도 바로 뒤의 글자(음표, [, /, L 등)를 잃습니다. 매크로 끝에 있으면 원래 줄로 돌아오지 않아 곡이 64 KiB를 넘었다는 오류가 날 수도 있습니다. (컴파일러가 아니라 MUCPlayground의 검사입니다.)', '番号のないoとvは最後に書いた番号になります。A〜KとMSXのパートではMUCOM88のコンパイラが1文字先まで進むため、空白があってもすぐ後の文字（音符、[、/、Lなど）が失われます。マクロの最後にあると元の行に戻らず、曲が64 KiBを超えたというエラーになることもあります。（コンパイラではなくMUCPlaygroundのチェックです。）'),
    fix: H('Write the number: o4, v12.', 'o4, v12처럼 번호를 적으세요.', 'o4、v12のように番号を書いてください。') },
  PG06: { what: H('The compiler does not come back from this macro. MUCOM88\'s compiler reads a macro where it is written, up to its }. An o, v or # right before the } takes the } away, and a ; hides it, so the compiler goes on below the macro\'s row. When the row that calls the macro is below it, the compiler comes to the call again and never ends. A macro that calls itself never ends either. MUCPlayground does not start such a compile. (MUCPlayground check, not a compiler message.)', '컴파일러가 이 매크로에서 돌아오지 못합니다. MUCOM88 컴파일러는 매크로를 적힌 자리에서 }까지 읽습니다. } 바로 앞의 번호 없는 o, v나 #은 }를 삼키고, ;은 }를 가립니다. 그러면 컴파일러는 매크로 아래 줄을 계속 읽습니다. 매크로를 부르는 줄이 그 아래에 있으면 호출을 다시 만나 끝나지 않습니다. 자기 자신을 부르는 매크로도 끝나지 않습니다. MUCPlayground는 이런 컴파일을 시작하지 않습니다. (컴파일러가 아니라 MUCPlayground의 검사입니다.)', 'コンパイラがこのマクロから戻れません。MUCOM88のコンパイラはマクロを書かれた場所で}まで読みます。}の直前にある番号のないo、vや#は}を奪い、;は}を隠します。するとコンパイラはマクロの下の行を読み続けます。マクロを呼ぶ行がその下にあると、呼び出しに何度も戻って終わりません。自分自身を呼ぶマクロも終わりません。MUCPlaygroundはこのようなコンパイルを始めません。（コンパイラではなくMUCPlaygroundの検査です。）'),
    fix: H('Write the number (o4, v12), + for a sharp, and close the macro with } before any comment.', '번호를 적고(o4, v12), 샤프는 +로 적고, 주석보다 앞에서 }로 매크로를 닫으세요.', '番号を書き（o4、v12）、シャープは+と書き、コメントより前で}を書いてマクロを閉じてください。') },
  PG07: { what: H('On the A–K and MSX rows # does not raise the note: the note sounds without a sharp, and the character after the #, even behind blanks, is lost. (On the rows of OPL4 MML # is a sharp.) (MUCPlayground check, not a compiler message.)', 'A~K와 MSX 파트의 #은 음을 올리지 않습니다. 음은 샤프 없이 나고, # 뒤의 글자 하나를 빈칸 너머라도 잃습니다. (OPL4 MML 줄에서는 #이 샤프입니다.) (컴파일러가 아니라 MUCPlayground의 검사입니다.)', 'A〜KとMSXの行の#は音を上げません。音はシャープなしで鳴り、#の後の文字が（空白の先でも）1つ失われます。（OPL4 MMLの行では#はシャープです。）（コンパイラではなくMUCPlaygroundの検査です。）'),
    fix: H('Write c+ for C sharp.', '도 샤프는 c+로 적으세요.', 'ドのシャープはc+と書いてください。') },
  PG08: { what: H('A macro number is defined more than once with different texts. MUCPlayground and MDPlayer4Mac play the last definition everywhere, also in the rows above it. MUC2MUB on the MSX plays the first, so the song would sound different there. (MUCPlayground check, not a compiler message.)', '같은 매크로 번호가 다른 내용으로 두 번 이상 정의되었습니다. MUCPlayground와 MDPlayer4Mac은 곡 전체에서, 그 위의 줄에서도 마지막 정의를 연주합니다. MSX의 MUC2MUB은 첫 정의를 쓰므로 거기서 컴파일하면 다르게 들립니다. (컴파일러가 아니라 MUCPlayground의 검사입니다.)', '同じマクロ番号が異なる内容で2回以上定義されています。MUCPlaygroundとMDPlayer4Macは曲全体で（それより上の行でも）最後の定義を演奏します。MSXのMUC2MUBは最初の定義を使うため、そこでコンパイルすると違って聞こえます。（コンパイラではなくMUCPlaygroundの検査です。）'),
    fix: H('Give one of them another number, or delete the one that is not used.', '둘 중 하나의 번호를 바꾸거나, 쓰지 않는 정의를 지우세요.', 'どちらかの番号を変えるか、使わない定義を消してください。') },
  W0413: { what: H('A Timer-B value of 253–255 can hang the driver.', 'Timer-B 값 253–255는 드라이버를 멈추게 할 수 있습니다.', 'Timer-B値253–255はドライバを止めることがあります。'), fix: H('Use a lower t value, or T for BPM.', '더 낮은 t 값이나 BPM용 T를 쓰세요.', 'もっと低いt値か、BPM用のTを使います。') },
  W0400: { what: H('In MUCOM88\'s mode a macro has a number from 0 to 255. A larger one starts again from 0: *300 is *44.', 'MUCOM88 방식에서 매크로 번호는 0–255입니다. 더 큰 수는 0부터 다시 셉니다. *300은 *44가 됩니다.', 'MUCOM88の方式ではマクロ番号は0–255です。それより大きい数は0から数え直され、*300は*44になります。'), fix: H('Use a number up to 255.', '255까지의 번호를 쓰세요.', '255までの番号を使ってください。') },
  W0401: { what: H('A rest cannot be tied: this & does nothing.', '쉼표는 타이로 잇지 못합니다. 이 &는 아무 일도 하지 않습니다.', '休符はタイでつなげません。この&は何もしません。'), fix: H('Remove it, or write a longer rest (r4^4).', '지우거나 쉼표를 길게 적으세요(r4^4).', '削除するか、長い休符（r4^4）を書いてください。') },
  W0402: { what: H('In this mode a rest takes one dot only.', '이 방식에서 쉼표에는 점을 하나만 붙일 수 있습니다.', 'この方式では休符に付けられる付点は1つだけです。'), fix: H('Write the rest of it as another rest: r4.r16.', '나머지를 쉼표로 더 적으세요: r4.r16.', '残りを別の休符で書いてください：r4.r16。') },
  W0404: { what: H('With s (key-on revise) added, this note\'s length is outside 0–255 clocks and starts again from the other end.', 's(키온 보정)를 더한 이 음의 길이가 0–255 클록을 벗어나 반대쪽 끝부터 다시 셉니다.', 's（キーオン補正）を足したこの音の長さが0–255クロックの範囲外になり、反対側の端から数え直されます。'), fix: H('Use a smaller s, or a shorter (longer) note.', 's를 줄이거나 음의 길이를 조절하세요.', 'sを小さくするか、音の長さを変えてください。') },
  W0405: { what: H('A length is outside 1–255 clocks: a larger one starts again from 0 (%300 is %44).', '길이가 1–255 클록을 벗어났습니다. 더 큰 수는 0부터 다시 셉니다(%300은 %44).', '長さが1–255クロックの範囲外です。大きい数は0から数え直されます（%300は%44）。'), fix: H('Join shorter notes with & or ^.', '짧은 음을 &나 ^로 이으세요.', '短い音を&か^でつないでください。') },
  W0409: { what: H('A voice definition is read here, and a value of it is missing or is not a number.', '여기를 음색 정의로 읽는데, 값이 빠졌거나 수가 아닙니다.', 'ここは音色定義として読まれますが、値が足りないか、数ではありません。'), fix: H('Check the row\'s values. A row that starts with two blanks and @ is read as a voice; put ; before a comment.', '그 줄의 값을 확인하세요. 빈칸 두 개와 @로 시작하는 줄은 음색으로 읽습니다. 설명을 적은 줄이면 앞에 ;를 붙이세요.', 'その行の値を確認してください。空白2つと@で始まる行は音色として読まれます。説明の行なら前に;を付けてください。') },
  W0415: { what: H('p1 to p3 take no second value; it is not used.', 'p1–p3에는 두 번째 값이 없습니다. 그 값은 쓰이지 않습니다.', 'p1–p3に2つ目の値はありません。その値は使われません。'), fix: H('Remove the second value.', '두 번째 값을 지우세요.', '2つ目の値を削除してください。') },
  W0403: { what: H('A rest length is outside 1–255 clocks.', '쉼표 길이가 1–255 클록을 벗어났습니다.', '休符の長さが1–255クロックの範囲外です。'), fix: H('Split it into several rests.', '여러 개의 쉼표로 나누세요.', '複数の休符に分けます。') },
  W0414: { what: H('The portamento lasts 129 clocks or more.', '포르타멘토가 129클록 이상입니다.', 'ポルタメントが129クロック以上です。'), fix: H('Shorten it to under a whole note at C128.', 'C128 기준 온음표보다 짧게 하세요.', 'C128で全音符未満にします。') },
  W0416: { what: H('A ] repeat count is outside 1–255.', '] 반복 횟수가 1–255를 벗어났습니다.', ']の回数が1–255の範囲外です。'), fix: H('Use a count from 1 to 255.', '1–255 사이로 하세요.', '1–255にします。') },
  W0800: { what: H('This uses mucomDotNET-only syntax; original MUCOM88 may not read it.', 'mucomDotNET 전용 문법이라 원래 MUCOM88은 읽지 못할 수 있습니다.', 'mucomDotNET専用の書き方で、元のMUCOM88では読めないことがあります。'), fix: H('Fine here. Check it with MUC2MUB if the song is meant for the MSX tools.', '여기서는 괜찮습니다. MSX 도구용이라면 MUC2MUB로도 확인하세요.', 'ここでは問題ありません。MSXツール用ならMUC2MUBでも確認します。') },
};

// The compiler crashed instead of reporting (e.g. "Attempted to divide by zero").
const CRASH = { what: H('The compiler could not handle something in the song and stopped without saying where.', '컴파일러가 곡의 어떤 부분을 처리하지 못하고 위치를 알려주지 않은 채 멈췄습니다.', 'コンパイラが曲のどこかを処理できず、位置を示さずに止まりました。'),
  fix: H('Common causes: a zero length (l0, c0), a character MML does not use ($, !, full-width letters), or a command missing its number. Check the line shown, starting with your most recent edit.', '흔한 원인: 길이 0 (l0, c0), MML에서 쓰지 않는 문자 ($, !, 전각 문자), 숫자가 빠진 명령. 표시된 줄부터, 최근에 고친 곳을 먼저 보세요.', 'よくある原因: 長さ0（l0、c0）、MMLで使わない文字（$、!、全角文字）、数値の抜けたコマンド。表示された行と、最近直した所から確認します。') };

const WRONG_PART = { what: H('This command does not work on this kind of part.', '이 명령은 이 종류의 파트에서 쓸 수 없습니다.', 'このコマンドはこの種類のパートでは使えません。'),
  fix: H('Parts: A B C H I J are FM, D E F are SSG, G is rhythm, K is ADPCM. Move the command to a part it applies to, or remove it.', '파트: A B C H I J는 FM, D E F는 SSG, G는 리듬, K는 ADPCM입니다. 맞는 파트로 옮기거나 지우세요.', 'パート: A B C H I JはFM、D E FはSSG、Gはリズム、KはADPCMです。対応するパートへ移すか削除します。') };

const GENERIC = { what: H('The compiler rejected the command at this position.', '컴파일러가 이 위치의 명령을 받아들이지 않았습니다.', 'コンパイラがこの位置のコマンドを受け付けませんでした。'),
  fix: H('Check its value and form against the quick reference or the MUCEdit manual.', '빠른 참조나 MUCEdit 설명서에서 값과 형태를 확인하세요.', 'クイックリファレンスかMUCEdit説明書で値と形を確認します。') };

const ABSENT = { what: H('The song names this file, but it is not attached and was not found in the song\'s folder.', '곡이 이 파일을 지정하지만, 첨부되어 있지 않고 곡의 폴더에서도 찾지 못했습니다.', '曲がこのファイルを指定していますが、添付されておらず、曲のフォルダにも見つかりませんでした。'),
  fix: H('Check the spelling of the name, or bring the file with the buttons below.', '이름의 철자를 확인하거나, 아래 버튼으로 파일을 가져오세요.', '名前のつづりを確認するか、下のボタンでファイルを取り込んでください。') };

// The compiler of OPL4 MML: a macro in a macro in a macro …; the page adds which come round to themselves.
const NESTED = { what: H('Macros call each other more than eight deep. Mostly a macro comes back to itself: the macros in brackets after the message are the ones it goes round in.', '매크로가 매크로를 부르는 것이 8단계를 넘었습니다. 대개 매크로가 자기 자신을 다시 부르기 때문이며, 그럴 때는 메시지 뒤의 괄호에 부르는 순서가 나옵니다.', 'マクロの呼び出しが8段を超えました。多くはマクロが自分自身をまた呼ぶためで、その場合はメッセージの後の括弧に呼ぶ順が出ます。'),
  fix: H('Take the call that comes back out of the macro. With no such call, write the innermost macros out where they are called, or use [ ] repeats.', '다시 돌아오는 호출을 매크로에서 빼세요. 그런 호출이 없다면 가장 안쪽 매크로를 부르는 자리에 풀어 쓰거나 [ ] 반복을 쓰세요.', '戻ってくる呼び出しをマクロから外してください。そのような呼び出しがなければ、最も内側のマクロを呼び出す場所に書き出すか、[ ]の繰り返しを使ってください。') };
export const tooDeep = (message) => message.code === 'MSX16' || /^Macros are nested more than /.test(message.text || '');

// (a warning) docs/OPL4_MML.TXT 3.6: with #opl4wavs the OPL voices come from the song and the package.
const VOICE_FILE_UNUSED = { what: H('The song has #opl4wavs, so its OP3 rows take OPL voices from the song and from that package. The #opl3voice file is not read.', '곡에 #opl4wavs가 있어서 OP3 줄은 곡에 적은 OPL 음색과 그 패키지의 OPL 음색을 씁니다. #opl3voice 파일은 읽지 않습니다.', '曲に#opl4wavsがあるので、OP3行は曲に書いたOPL音色とそのパッケージのOPL音色を使います。#opl3voiceのファイルは読みません。'),
  fix: H('Remove the #opl3voice line. If the song needs voices of that file, write them in the song (@n:{…}) or put them in the package.', '#opl3voice 줄을 지우세요. 그 파일의 음색이 필요하면 곡에 적거나(@n:{…}) 패키지에 넣으세요.', '#opl3voiceの行を消してください。そのファイルの音色が必要なら、曲に書く（@n:{…}）か、パッケージに入れてください。') };

// Warnings of the OPL4 compiler, by their words: the song compiled, and nothing in it was refused.
const NO_CHANGE = H('If the song sounds as you want it, nothing has to be changed.', '들리는 대로 좋다면 고칠 것은 없습니다.', '聞こえるとおりでよければ、直すところはありません。');
const OPL4_WARNINGS = [
  [/ had their release cut short, /, {
    what: H('A new note took over a wave channel whose last note was still fading out, so that fade ends early. The number is of places in the song where this can be heard; the line shown is the loudest.',
      '새 음이 아직 여운이 남아 있는 웨이브 채널을 가져가서 그 여운이 일찍 끝납니다. 수는 들릴 만한 자리가 곡에 몇 군데 있는지이며, 표시된 줄은 그중 여운이 가장 큰 자리입니다.',
      '新しい音が、まだ余韻の残っている波形チャンネルを使ったため、その余韻が早く終わります。数は曲の中でそれが聞こえそうな場所の数で、示した行はそのうち余韻が最も大きい場所です。'),
    fix: H('Listen there. If the cut is heard, raise n of ?PYn (all rows together have 24 channels, those of ?EC rows too) or shorten the release. If not, leave it: a smaller ?PY cuts more.',
      '그 자리를 들어 보세요. 끊겨 들리면 ?PYn의 n을 늘리거나(?EC 줄까지 모두 합해 24채널) 릴리스를 줄이세요. 들리지 않으면 그대로 두세요. ?PY를 줄이면 더 많이 끊깁니다.',
      'その場所を聞いてみてください。途切れて聞こえるなら、?PYnのnを増やす（?ECの行も含めて全部で24チャンネル）か、リリースを短くします。聞こえなければそのままで構いません。?PYを減らすともっと途切れます。') }],
  [/ hold more writes than an MSX /, {
    what: H('The song plays here as written. This is an estimate for a real MSX: its Z80 may not get through all the writes of these ticks in time, and the tick after them would come late.',
      '여기서는 곡이 그대로 연주됩니다. 실제 MSX에 대한 어림입니다. Z80이 이 틱들의 쓰기를 제때 마치지 못해 다음 틱이 늦어질 수 있습니다.',
      'ここでは曲はそのまま演奏されます。実際のMSXについての見積もりで、Z80がこれらのティックの書き込みを時間内に終えられず、次のティックが遅れることがあります。'),
    fix: H('For a song that is to play on an MSX: fewer rows that start a note at the same moment, or fewer ?VE, ?KE, ?PE and slides that change every clock.',
      'MSX에서 연주할 곡이라면 같은 순간에 음을 시작하는 줄이나, 클럭마다 바뀌는 ?VE, ?KE, ?PE, 슬라이드를 줄이세요.',
      'MSXで演奏する曲なら、同時に音を始める行や、クロックごとに変わる?VE・?KE・?PE・スライドを減らしてください。') }],
  [/ note\(s\).* are (?:higher|lower) than the /, {
    what: H('These notes are outside the pitches the chip can play, so they sound at the highest or lowest pitch it has.', '칩이 낼 수 있는 음높이를 벗어난 음이라, 칩이 낼 수 있는 가장 높은(낮은) 높이로 울립니다.', 'チップが出せる音の高さを外れた音なので、出せる最も高い（低い）高さで鳴ります。'),
    fix: H('Check o, > and < of the row, or the key the wav is given in #opl4wav.', '그 줄의 o, >, <나 #opl4wav에서 wav에 준 기준 음을 확인하세요.', 'その行のo、>、<や、#opl4wavでwavに指定した基準音を確認してください。') }],
  [/the stream repeats|the tempo's repeat starts again|: the level stops there|do not come back to the same/, {
    what: H('The song plays. The message says how its repeat (or the level) comes out where the rows do not agree exactly.', '곡은 연주됩니다. 줄들이 정확히 맞지 않는 곳에서 반복(또는 음량)이 어떻게 되는지 알리는 말입니다.', '曲は演奏されます。行どうしがぴったり合わない所で、繰り返し（または音量）がどうなるかを知らせています。'),
    fix: NO_CHANGE }],
];
const OPL4_WARNING = { what: H('The song compiled and plays. The message says what the compiler did here.', '곡은 컴파일되었고 연주됩니다. 컴파일러가 이곳을 어떻게 처리했는지 알리는 말입니다.', '曲はコンパイルされ、演奏されます。コンパイラがここをどう扱ったかを知らせています。'),
  fix: NO_CHANGE };

// The trimmed browser engine reports .NET exceptions by resource key (Arg_DivideByZero);
// say what they are. These mean the compiler crashed on the input instead of reporting it.
const EXCEPTIONS = {
  Arg_DivideByZero: 'Division by zero inside the compiler',
  Arg_IndexOutOfRangeException: 'Index outside the bounds of an array inside the compiler',
  IndexOutOfRange: 'Index outside the bounds of an array inside the compiler',
  Arg_NullReferenceException: 'Missing value inside the compiler (null reference)',
  Arg_OverflowException: 'Number too large inside the compiler',
  Arg_KeyNotFound: 'Missing entry inside the compiler',
  Format_InvalidString: 'Unreadable number inside the compiler',
};
const CRASH_TEXT = /divide by zero|index was outside|object reference|exception|^Arg_|^ArgumentOutOfRange_|^Format_|^IndexOutOfRange/i;

export function readableText(text) {
  const key = Object.keys(EXCEPTIONS).find((k) => text === k || text.startsWith(k + ','));
  if (key) return `${EXCEPTIONS[key]} (${key})`;
  // (the converters say where they were, then the exception)
  const inside = Object.keys(EXCEPTIONS).find((k) => text.endsWith(`: ${k}`));
  return inside ? `${text.slice(0, -inside.length)}${EXCEPTIONS[inside]} (${inside})` : text;
}

// Explanation for one message: { what, fix, form }, where form is the command's correct
// argument form from the reference when the message names a command. warning: it is one.
export function explain(message, language, warning = false) {
  const pick = (h) => h[language] || h.en;
  const text = message.text || '';
  let hint = HINTS[message.code];
  if (!hint && !message.code && CRASH_TEXT.test(text)) hint = CRASH;
  if (!hint && /can only be used|can't be used|can't use|使用できません|使えません/i.test(text)) hint = WRONG_PART;
  if (!hint && /^#\S+: the file '.*' is not there\.$/.test(text)) hint = ABSENT;
  if (!hint && tooDeep(message)) hint = NESTED;
  if (!hint && /^#opl3voice is not used /.test(text)) hint = VOICE_FILE_UNUSED;
  const quoted = /'([^']{1,4})'/.exec(text);
  const command = quoted ? COMMANDS.find((c) => c.label === quoted[1]) : null;
  if (!hint && warning && message.code === 'OPL4') hint = OPL4_WARNINGS.find(([words]) => words.test(text))?.[1] ?? OPL4_WARNING;
  if (!hint) hint = warning ? OPL4_WARNING : GENERIC;
  return {
    what: pick(hint.what),
    fix: pick(hint.fix),
    form: command ? `${command.sig || command.label} — ${pick(command)}` : '',
  };
}

// For the user's guide (Manual/): every message with its explanation.
export const MESSAGE_HINTS = HINTS;
