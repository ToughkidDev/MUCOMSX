# MucoMSX - v1.6.1

변경 내역 / Release notes / 変更履歴

[MucoMSX v1.6.1-Stable](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1) · [업데이트 안내](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ko) · [Update guide](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224) · [更新ガイド](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ja)
## 2026-12-24 · OPNA + MSX · PSG · FM

### 한국어 · v1.6.1

OPNA와 MSX 확장 파트를 함께 쓰는 곡의 내부 DATA는 최대 16,383바이트입니다. 16,384바이트부터는 오류 18(Mix >=16KiB)로 저장 전에 중단합니다. 원본 MUC나 최종 MUB의 파일 크기로 판단하지 마세요. MSX 음악 객체는 공유 음색을 포함해 최대 4,096바이트입니다. 같은 이름의 MUB가 남아 있으면 이전 파일입니다. 악보를 줄인 뒤 컴파일 성공을 확인하세요. MUC2MUB는 오류 18이 발생하면 DOS 종료값 1을 반환합니다. 배치 작업에서는 컴파일에 성공한 경우에만 다음 단계로 진행하세요.

일부 곡에서 PSG 톤이 들리지 않던 믹서 초기화 문제를 수정했습니다. 첫 틱의 FM 출력 처리를 조정하고 네 재생기의 출력 큐 엔진 코드 영역을 2KiB에서 4KiB로 늘렸습니다.

### English · v1.6.1

For mixed OPNA and MSX extension scores, the compiled DATA section can hold up to 16,383 bytes. At 16,384 bytes or more, error 18 (Mix >=16KiB) stops compilation before saving. Check the DATA section size, not the MUC or final MUB file size. The MSX music object has a separate 4,096-byte limit including shared voices. Any existing MUB is left untouched. Reduce the score and check that compilation succeeds before playing it. MUC2MUB returns DOS status 1 on error 18. In batch jobs, continue only after compilation succeeds.

Fixed a PSG mixer initialization issue that muted tones in some songs. Updated first-tick FM output and expanded the queue engine code area from 2 to 4 KiB in all four players.

### 日本語 · v1.6.1

OPNA と MSX 拡張パートを併用する曲では、内部 DATA の上限は 16,383 バイトです。16,384 バイト以上ではエラー 18（Mix >=16KiB）で保存前に停止します。判定の対象は MUC や完成した MUB のファイルサイズではありません。MSX 音楽オブジェクト単体の上限は共有音色を含めて 4,096 バイトです。同名の MUB が残っていれば以前のファイルです。楽譜を短くして再コンパイルの成功を確認してください。 MUC2MUB はエラー 18 で DOS に終了コード 1 を返します。バッチ処理ではコンパイルの成功を確認してから次に進んでください。

一部の曲で PSG のトーンが鳴らなくなるミキサーの初期化処理を修正しました。最初のティックの FM 出力を調整し、4 種類のプレーヤーで出力キューのコード領域を 2 KiB から 4 KiB に拡張しました。

## 2026-12-21 · MUC2MUB · MUCPLAY `/MUB` · 저장 오류 / Save errors / 保存エラー

### 한국어

- MUC2MUB와 MUCPLAY `/MUB`가 저장에 실패한 단계를 구분해 표시합니다. `Cannot close output file`은 임시 파일 닫기, `Cannot rename output file`은 기존 파일의 백업 이름 변경 또는 새 MUB의 최종 이름 변경, `Cannot delete backup file`은 교체 후 백업 삭제 실패입니다. 마지막 경우에는 새 MUB가 이미 최종 이름으로 저장됐습니다. 세 오류 중 하나가 발생하면 MUC2MUB와 MUCPLAY `/MUB`는 모두 DOS 종료 코드 1을 반환합니다.
- Sunrise IDE의 Nextor 2.0.1 커널에서는 배치 실행 중 이름 변경이 실패할 수 있습니다. 일괄 변환에는 검증한 2.1.4 커널을 권장합니다. 2.0.1에서는 배치를 끝내고 DOS 프롬프트에서 직접 실행하세요. 다시 시도하기 전에 기존 MUB와 남은 `M2MTEMP.$$$`·`M2MBACK.$$$`를 별도로 보관하세요.

### English

- MUC2MUB and MUCPLAY `/MUB` now identify which save step failed. `Cannot close output file` means the temporary file failed to close. `Cannot rename output file` means the old MUB could not be renamed as a backup or the new MUB could not take its final name. `Cannot delete backup file` means the new MUB already has its final name, but the old backup could not be removed. MUC2MUB and MUCPLAY `/MUB` both return DOS status 1 for any of these three errors.
- The Nextor 2.0.1 kernel on Sunrise IDE can reject renames during a batch job. We recommend the tested 2.1.4 kernel for batch conversion. On 2.0.1, finish the batch and run the command directly at the DOS prompt. Before retrying, keep separate copies of the MUB and any remaining `M2MTEMP.$$$` or `M2MBACK.$$$` files.

### 日本語

- MUC2MUB と MUCPLAY `/MUB` は保存のどの段階で失敗したかを表示します。`Cannot close output file` は一時ファイルを閉じる処理、`Cannot rename output file` は既存の MUB をバックアップ名に変更する処理または新しい MUB を最終名に変更する処理の失敗です。`Cannot delete backup file` は古いバックアップの削除に失敗したことを示します。この場合、新しい MUB はすでに最終名で保存されています。この 3 種類のエラーのいずれでも、MUC2MUB と MUCPLAY `/MUB` はともに DOS に終了コード 1 を返します。
- Sunrise IDE の Nextor 2.0.1 カーネルでは、バッチ実行中に名前の変更に失敗する場合があります。一括変換には動作を確認した 2.1.4 カーネルを推奨します。2.0.1 ではバッチを終了してから DOS プロンプトで直接実行してください。再試行の前に、既存の MUB と残っている `M2MTEMP.$$$`、`M2MBACK.$$$` を別の場所に保管してください。

## 2026-12-21 · v1.5.3 이후 / Since v1.5.3 / v1.5.3 以降

### 한국어

- **다시 컴파일할 곡**  셔플 `s`를 쓰면서 같은 음을 `&`로 이었거나, `^`로 길이를 늘렸거나, 중괄호 포르타멘토를 쓴 곡은 원본 MUC에서 MUB를 다시 만드세요. 이제 각 길이에 셔플을 적용하고 다음 음에서 가감 순서를 바꿉니다. 예를 들어 `C96 l16 s1 {f8g} d+`의 길이는 13틱과 5틱입니다. 셔플 결과가 1~255틱을 벗어나면 오류 1(`Invalid parameter`)을 표시합니다. 포르타멘토 뒤에 같은 높이로 이은 음은 슬라이드 음의 길이에 합칩니다. 기존 MUB의 길이는 재생만으로 바뀌지 않습니다.
- **재생과 일괄 처리**  음원 칩을 찾지 못해도 연주는 계속됩니다. 사용할 수 있는 음원의 파트만 들리며, 곡에서 쓰는 음원이 모두 없으면 무음으로 진행합니다. DOS에서 직접 실행하면 칩 경고가 있어도 곡 종료와 키 정지는 종료 코드 0입니다. 파일·컴파일·연주 시작 오류는 1입니다.
- MUCPLAY와 MUBPLAY는 연주 시작 시 Makoto가 감지되지 않으면 `Makoto (OPNA) not detected.`를 표시합니다. 악보가 OPLL이나 SCC를 처음 요청할 때 해당 칩을 찾지 못하면 `MSX-MUSIC (OPLL) not detected.` 또는 `SCC/SCC+ not detected.`를 표시합니다. 한 곡에서 두 가지 이상의 경고가 나올 수 있습니다. MSX1에서는 Makoto가 있으면 Timer B를 사용하고, 감지하지 못하면 화면의 수직 귀선 신호(VBlank)로 박자를 맞춥니다. 이때 빠른 음표가 한 화면 주기에 몰릴 수 있습니다.
- **MUCScope · MUBScope**  곡이 사용하는 음원을 감지하지 못하면 제목 앞에 `NOT DETECTED`와 해당 칩 이름이 표시됩니다. 예를 들어 `NOT DETECTED OPLL SCC`는 MSX-MUSIC과 SCC 계열 음원을 모두 감지하지 못했다는 뜻입니다. 감지하지 못한 칩에는 연주 데이터를 쓰지 않으며 곡 도중에 다시 탐색하지 않습니다. 카트리지를 바꾸려면 전원을 끄세요. 구성을 확인한 뒤 프로그램을 다시 실행하세요. 악보 오류나 손상된 파일은 여전히 연주를 막을 수 있습니다.
- **화면과 조작**  별도 배포하는 MUCScope와 MUBScope는 MSX2 이상에서 동작합니다. 일반 Z80에서는 파일 목록을 표시합니다. 고속 모드에서는 Tab으로 채널과 시각화 화면을 전환합니다. 폴더 또는 화면을 전환하는 동안에는 연주가 잠시 멈춥니다. 전환 도중 누른 키는 버리므로 연주가 재개된 뒤 다음 키를 누르세요. 부하가 큰 곡은 일반 Z80에서 간헐적으로 늦어질 수 있습니다.
- **OCM**  WebMSX의 내장 SD에서 SCC+가 필요하면 `?MACHINE=OCM&OCM_DIP_SW=136`을 사용하세요. OCMMFR에서 쓰기 오류가 나면 내장 SD에서 컴파일하거나 내보내세요. 큰 소리가 찌그러지면 URL에 `&VOL=0.4`를 추가해 볼륨을 낮춰 보세요. 표준 속도 또는 Turbo Pana로 시작할 때 저장된 사용자 지정 속도가 7단계로 바뀔 수 있습니다. 종료 후 사용자 지정 속도를 다시 사용하기 전에 설정값을 확인하세요.

### English

- **Scores to recompile.** Rebuild the MUB from its MUC if the score combines shuffle `s` with same-pitch ties `&`, length extensions `^` or braced portamento. These durations now use the alternating shuffle adjustment. For example, `C96 l16 s1 {f8g} d+` produces 13 and 5 ticks. An adjusted length outside 1–255 ticks gives error 1 (`Invalid parameter`). A matching tied note after a slide now extends the slide. Playing an existing MUB leaves its encoded durations unchanged.
- **Playback and batch jobs.**  Playback continues when a chip is missing. You hear the parts for the available chips. If none of the chips the song uses are available, the song advances in silence. Normal completion and stopping with a key return DOS status 0, including when a chip warning appears. File, compilation and startup errors return 1.
- If Makoto is absent at playback startup, MUCPLAY and MUBPLAY display `Makoto (OPNA) not detected.` When a score first requests OPLL or SCC, a failed check gives `MSX-MUSIC (OPLL) not detected.` or `SCC/SCC+ not detected.` A song may produce more than one warning. On MSX1 the player uses Makoto Timer B when available. Otherwise it uses the vertical blanking signal (VBlank). Several short notes may then fall within one video frame.
- **MUCScope · MUBScope**  The title begins with `NOT DETECTED` and the names of any missing chips the song uses. For example, `NOT DETECTED OPLL SCC` means the player found neither MSX-MUSIC nor a suitable SCC device. The player skips music writes to undetected chips and does not retry detection during the song. Turn off the machine before changing cartridges. Check the configuration, then restart the player. Invalid scores and damaged files can still prevent playback.
- **Display and controls.** The separate MUCScope and MUBScope packages require MSX2 or later. Standard Z80 playback shows the file browser. In accelerated modes, use Tab to switch between channels and the visualizer. Folder or view changes pause the music briefly. Wait for playback to resume before pressing another key. Keys pressed during the transition are discarded. Demanding songs may occasionally run late on a standard Z80.
- **OCM.** For internal SD with SCC+ in WebMSX, use `?MACHINE=OCM&OCM_DIP_SW=136`. If OCMMFR reports a write error, compile or export on internal SD. If loud passages distort, try adding `&VOL=0.4` to the URL. Starting in standard or Turbo Pana mode may change the stored custom CPU speed to level 7. Check the setting before returning to custom speed.

### 日本語

- **再コンパイルする曲**　シャッフル `s` と同音のタイ `&`、音長の延長 `^`、または波括弧のポルタメントを併用した曲は、元の MUC から MUB を作り直してください。これらの音長にもシャッフルの加減算を交互に適用します。`C96 l16 s1 {f8g} d+` の音長は 13 ティックと 5 ティックです。調整後の音長が 1～255 ティックの範囲を外れると、エラー 1（`Invalid parameter`）になります。ポルタメントの直後に同じ高さの音をタイでつなぐと、スライド音が延びます。既存の MUB は再生しても記録済みの音長が変わりません。
- **演奏とバッチ処理**  音源チップを検出できなくても演奏は続きます。使える音源のパートだけが鳴り、曲が使う音源が一つもなければ無音で進みます。 DOS から直接実行した場合、音源の警告が出ても、曲の終了とキーによる停止は終了コード 0 です。ファイル、コンパイル、演奏開始のエラーは 1 です。
- 演奏開始時に Makoto を検出できないと、MUCPLAY と MUBPLAY は `Makoto (OPNA) not detected.` と表示します。曲が初めて OPLL または SCC を要求した時点で検出できなければ、`MSX-MUSIC (OPLL) not detected.` または `SCC/SCC+ not detected.` と表示します。複数の警告が出る場合もあります。 MSX1 では Makoto を検出するとタイマー B を使い、検出できなければ垂直帰線信号（VBlank）で拍を進めます。短い音符が同じフレームにまとまる場合があります。
- **MUCScope · MUBScope**  曲で使う音源を検出できない場合は、曲名の前に `NOT DETECTED` と該当するチップ名が表示されます。たとえば `NOT DETECTED OPLL SCC` は MSX-MUSIC も対応する SCC 音源も検出できなかったことを示します。 検出できなかったチップには演奏データを書き込まず、曲の途中で再検索もしません。カートリッジを変更する前に電源を切ってください。構成を確認してからプレイヤーを起動し直してください。楽譜の誤りやファイルの破損があると再生できない場合があります。
- **画面と操作**　別配布の MUCScope と MUBScope には MSX2 以上が必要です。通常の Z80 ではファイル一覧を表示します。高速モードでは Tab でチャンネル表示とビジュアライザーを切り替えます。フォルダーや画面の切り替え中は演奏が一時停止し、キー入力は破棄されます。演奏が再開してから次のキーを押してください。通常の Z80 では負荷の高い曲で一時的に遅れることがあります。
- **OCM**　WebMSX の内蔵 SD で SCC+ を使う場合は `?MACHINE=OCM&OCM_DIP_SW=136` を指定してください。OCMMFR で書き込みエラーが出たら内蔵 SD でコンパイルや書き出しを行ってください。大音量で音がひずむときは URL に `&VOL=0.4` を追加してみてください。標準速度または Turbo Pana で起動すると、保存済みのカスタム速度がレベル 7 に変わる場合があります。終了後にカスタム速度に戻す前に設定を確認してください。

---

## 이전 릴리즈 / Earlier releases / 過去のリリース

2026-10-13 업데이트 안내(기록): [한국어](RELEASE_UPDATE_261013.md) · [English](RELEASE_UPDATE_261013.en.md) · [日本語](RELEASE_UPDATE_261013.ja.md)

**MucoMSX v1.5.3-Stable (2026-12-12)**: 아래 "MucoMSX v1.5.3-Stable" 절이 v1.5.1-Stable 이후의 변경입니다. 바뀐 프로그램은 MUBPLAY·MUCPLAY·MUC2MUB·MUBScope·MUCScope입니다. MUCEDIT·MUCVIEW는 그대로이지만 MUCPLAY로 컴파일·연주하므로 변경이 함께 적용됩니다.

**MucoMSX v1.5.3-Stable (2026-12-12)**: the section "MucoMSX v1.5.3-Stable" below lists the changes since v1.5.1-Stable. MUBPLAY, MUCPLAY, MUC2MUB, MUBScope and MUCScope changed. MUCEDIT and MUCVIEW are the same, but they compile and play through MUCPLAY, so the changes apply to them too.

**MucoMSX v1.5.3-Stable（2026-12-12）**：下の「MucoMSX v1.5.3-Stable」節がv1.5.1-Stable以降の変更です。変わったプログラムはMUBPLAY・MUCPLAY・MUC2MUB・MUBScope・MUCScopeです。MUCEDIT・MUCVIEWはそのままですが、MUCPLAYでコンパイル・演奏するので変更が一緒に適用されます。

**MucoMSX v1.5.1-Stable은 2026-12-01에 게시되었습니다.** 아래 "MucoMSX v1.5.1-Stable" 절이 v1.5-Stable 이후의 변경입니다. 바뀐 프로그램은 MUBPLAY·MUCPLAY·MUC2MUB·MUBScope·MUCScope이고, MUCEDIT·MUCVIEW는 그대로입니다. 이전 판에서 컴파일되던 곡의 MUB 파일도 그대로입니다. [v1.5.1-Stable 업데이트 안내](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.1-Stable)

**MucoMSX v1.5.1-Stable was published on 2026-12-01.** The section "MucoMSX v1.5.1-Stable" below lists the changes since v1.5-Stable. MUBPLAY, MUCPLAY, MUC2MUB, MUBScope and MUCScope changed; MUCEDIT and MUCVIEW are the same, and so is the MUB file of every song that compiled before. [v1.5.1-Stable update guide](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.1-Stable)

**MucoMSX v1.5.1-Stableは2026-12-01に公開されました。**下の「MucoMSX v1.5.1-Stable」節がv1.5-Stable以降の変更です。変わったプログラムはMUBPLAY・MUCPLAY・MUC2MUB・MUBScope・MUCScopeで、MUCEDIT・MUCVIEWはそのままです。以前の版でコンパイルできた曲のMUBファイルも変わりません。[v1.5.1-Stable更新案内](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.1-Stable)

**MucoMSX v1.5-Stable은 2026-11-22에 게시되었습니다.** 아래 "MucoMSX v1.5-Stable" 절부터 "2026-11-22 업데이트" 절까지의 내용이 모두 v1.5-Stable에 들어 있습니다. 절 제목의 날짜는 그 내용이 만들어진 날입니다. [v1.5-Stable 업데이트 안내](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5-Stable)

**MucoMSX v1.5-Stable was published on 2026-11-22.** It contains everything from the section "MucoMSX v1.5-Stable" up to "2026-11-22 업데이트" below. The dates in the section titles are the dates of the work. [v1.5-Stable update guide](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5-Stable)

**MucoMSX v1.5-Stableは2026-11-22に公開されました。**下の「MucoMSX v1.5-Stable」節から「2026-11-22 업데이트」節までの内容がすべてv1.5-Stableに入っています。節の見出しの日付は作業日です。[v1.5-Stable更新案内](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5-Stable)

## MucoMSX v1.5.3-Stable — v1.5.1-Stable(2026-12-01 게시) 이후 변경 (2026-12-12): FM 음색 96개, `@255` 오류, MSX PSG 쓰기 줄임, `L` 없는 파트를 기다리는 반복 종료, 묶음 형식 MUB의 태그

v1.5.1-Stable(2026-12-01 게시) 뒤의 변경으로, v1.5.3-Stable(2026-12-12)에 들어 있습니다. 바뀐 프로그램은
MUBPLAY, MUCPLAY, MUC2MUB, MUBScope, MUCScope입니다. MUCEDIT과 MUCVIEW는 그대로이지만, MUCPLAY로 컴파일·연주하므로 아래 변경이 함께 적용됩니다.

한 곡에서 쓸 수 있는 서로 다른 FM 음색이 32개에서 96개로 늘었습니다. 97번째 음색을 쓰면 오류 4 "Too many voices (maximum 96)"가 납니다. 이전 판은 33번째 음색에서 같은 오류(maximum 32)로 멈췄습니다. 연주기는 앞 32개 음색을 이전처럼 메모리에 두고, 33번째부터는 필요할 때 곡 데이터에서 읽어 씁니다(최근에 쓴 8개는 따로 보관). 그래서 연주기가 쓰는 메모리는 늘지 않았습니다. MUB의 음색 표와 머리 정보는 mucomDotNET과 같은 배치입니다. 음색이 33개 이상인 MUB는 v1.5.3-Stable 이상의 MUBPLAY·MUCPLAY·MUBScope·MUCScope로 연주하세요. 음색이 32개 이하인 곡의 MUB는 이전과 같습니다. 음색이 32개를 넘는 곡은 MUCEDIT·MUCVIEW에서 다시 컴파일할 때 빠른 재컴파일 대신 처음부터 컴파일합니다. (MUC2MUB, MUCPLAY, MUCScope의 컴파일러와 MUBPLAY, MUCPLAY, MUBScope, MUCScope의 연주기)

FM 파트의 `@255`는 이제 오류 1 "Invalid parameter"입니다. 이전 판은 `@255`를 빈 음색 칸과 구분하지 못해 그 자리에서 다른 음색이 울렸습니다. 쓰려는 음색은 다른 번호로 정의해 쓰세요. GitHub 저장소의 샘플 `MegaDrive/ThunderForce4`의 "45 - Omake 7"은 `@255`를 써서 이 판에서는 컴파일되지 않습니다. (MUC2MUB, MUCPLAY, MUCScope)

`?` 확장 명령을 쓰지 않는 MSXD·MSXE·MSXF 줄(OPNA SSG와 같은 명령으로 MSX PSG를 울리는 줄)의 칩 쓰기를 줄였습니다. 음높이의 두 바이트를 한 번에 보내고, 이미 들어 있는 것과 같은 음량 값은 다시 보내지 않습니다. 틱마다의 PSG 레지스터 상태를 이전 판과 비교해 소리가 같은 것을 확인했습니다. PSG 쓰기가 많은 곡은 3.58MHz에서 틱 처리 시간이 3분의 1쯤 줄었습니다(예: 틱 간격 대비 평균 105% → 70%). MUBPLAY와 MUCPLAY는 연주 전에 출력 버퍼를 바이트 기준으로 채우는데, 틱당 쓰기가 줄면 버퍼에 더 많은 틱이 들어갑니다. 그래서 짧은 곡은 조금 일찍, 긴 곡은 조금 늦게 첫 음이 나옵니다(MSX2+ 5.37MHz에서 최대 6초쯤 늦음). (2026-12-08; MUBPLAY, MUCPLAY, MUBScope, MUCScope)

이 변경으로 같은 줄의 소프트웨어 LFO(`M`) 처리가 빨라졌습니다. LFO는 움직일 때마다 음높이를 다시 쓰는데, 이전 판은 그 두 바이트를 따로 계산해 보냈고, 이제는 한 번에 보내며 값이 앞과 같으면 계산을 건너뜁니다. 위의 105% → 70%는 PSG 세 줄이 LFO를 계속 움직이는 곡에서 잰 값입니다. FM 파트와 OPNA SSG 파트의 LFO는 이전과 같습니다. (2026-12-08; MUBPLAY, MUCPLAY, MUBScope, MUCScope)

`/L<n>`이나 한 번 재생(`/L`을 주지 않음)에서 반복 횟수를 채웠을 때, 반복점(`L`)이 없는 파트가 아직 연주 중이면 그 파트가 끝날 때까지 연주한 뒤 끝냅니다. 이전 판은 반복하는 파트가 횟수를 채우면 바로 끝냈습니다. 그래서 음악 파트에는 `L`이 없고 빠르기만 담은 파트만 짧게 반복하는 징글 같은 곡이 1초도 안 돼 끝났습니다. MUBScope·MUCScope의 ONCE도 같은 규칙이고, 페이지로 나뉜 곡도 같습니다. (2026-12-09; MUBPLAY, MUCPLAY, MUBScope, MUCScope)

MUC2MUB와 MUCPLAY가 묶음 음표 형식(msPb0103~010A)으로 MUB를 만들 때, 태그 영역에 `#title`·`#driver`·`#CarrierCorrection`만 남기고 `#pcm`·`#composer`·`#author`·`#comment`를 빼던 문제를 고쳤습니다. PCM을 넣지 않고(`/P` 없이) 만든 이런 MUB는 연주할 때 PCM 파일을 찾지 못해 ADPCM 파트가 소리를 내지 않았습니다. 다시 컴파일하면 태그가 들어갑니다. 음악 데이터는 같고 태그 영역만 달라집니다. MUCEDIT·MUCVIEW의 MUB 내보내기(MUCPLAY 사용)도 함께 고쳐집니다. (2026-12-09; MUC2MUB, MUCPLAY)

MUBScope는 K(ADPCM) 파트를 쓰지 않는 곡에서 `#pcm` 파일을 찾지 못해도 "NO PCM FILE"을 표시하지 않습니다. (2026-12-09; MUBScope)

MUBScope는 곡을 불러오는 동안(디스크 읽기, PCM 올리기, 연주 준비) 누른 키를 불러오기가 끝날 때 버립니다. 이전 판은 그동안 쌓인 키를 곡이 시작된 뒤 차례로 처리해서, 3.58MHz Z80에서는 키를 누르고 한참 뒤에 다음 곡이 열리거나 새 곡이 멈추기도 했습니다. `Esc`는 버리지 않습니다. 곡이 시작된 뒤에 키를 다시 누르세요. (2026-12-11; MUBScope)

These changes come after v1.5.1-Stable (published 2026-12-01) and are included in v1.5.3-Stable (2026-12-12).
MUBPLAY, MUCPLAY, MUC2MUB, MUBScope and MUCScope changed. MUCEDIT and MUCVIEW are the same, but they compile and play through MUCPLAY, so the changes below apply to them too.

A song can now use up to 96 distinct FM voices instead of 32. The 97th voice gives error 4 "Too many voices (maximum 96)"; earlier versions stopped with the same error (maximum 32) at the 33rd. The players keep the first 32 voices in memory as before and read voice 33 and later from the song data when it is needed (the last 8 used are kept aside), so the players use no more memory than before. The voice table and header of the MUB are laid out as in mucomDotNET. Play a MUB with 33 or more voices with MUBPLAY, MUCPLAY, MUBScope or MUCScope of v1.5.3-Stable or later. The MUB of a song with 32 voices or fewer is unchanged. A song with more than 32 voices is compiled from the start, not with the quick recompile, when MUCEDIT or MUCVIEW compiles it again. (The compilers of MUC2MUB, MUCPLAY and MUCScope, and the players of MUBPLAY, MUCPLAY, MUBScope and MUCScope)

`@255` in an FM part is now error 1 "Invalid parameter". Earlier versions could not tell `@255` from an empty voice slot, and another voice sounded in its place. Define the voice under another number. The sample `MegaDrive/ThunderForce4` "45 - Omake 7" in the GitHub repository uses `@255` and does not compile with this version. (MUC2MUB, MUCPLAY and MUCScope)

MSXD, MSXE and MSXF rows without `?` extension commands (rows that play the MSX PSG with the OPNA SSG commands) write less to the chip: both bytes of a pitch are sent in one go, and a volume equal to the one already in the chip is not sent again. The PSG register state at every tick was compared with the previous version and is the same, so the sound does not change. In songs with many PSG writes the tick takes about a third less time at 3.58 MHz (for example 105% → 70% of the tick interval on average). MUBPLAY and MUCPLAY fill their output buffer by bytes before they play, so with fewer writes per tick more ticks fit in the buffer: short songs start a little sooner and long songs a little later (up to about 6 seconds later on an MSX2+ at 5.37 MHz). (2026-12-08; MUBPLAY, MUCPLAY, MUBScope and MUCScope)

This also makes the software LFO (`M`) of these rows faster. The LFO writes the pitch again every time it moves; earlier versions worked out and sent its two bytes separately, and now they go in one go, with no work at all when the value has not changed. The 105% → 70% above was measured on a song whose three PSG rows keep their LFOs moving. The LFO of FM parts and OPNA SSG parts is the same as before. (2026-12-08; MUBPLAY, MUCPLAY, MUBScope and MUCScope)

When `/L<n>` or play-once (no `/L`) reaches its count while a part without a loop point (`L`) is still playing, the song now goes on until that part ends. Earlier versions stopped as soon as the looping parts reached the count, so a jingle whose music parts have no `L` while only its tempo part loops in short steps stopped in less than a second. ONCE in MUBScope and MUCScope follows the same rule, and so do songs split into pages. (2026-12-09; MUBPLAY, MUCPLAY, MUBScope and MUCScope)

When MUC2MUB and MUCPLAY wrote a MUB in a packed note format (msPb0103 to 010A), they kept only `#title`, `#driver` and `#CarrierCorrection` in the tag area and dropped `#pcm`, `#composer`, `#author` and `#comment`. Such a MUB made without the PCM inside (without `/P`) could not find its PCM file when played, and the ADPCM part stayed silent. Compile it again to get the tags; the music data is the same and only the tag area changes. MUB export from MUCEDIT and MUCVIEW (through MUCPLAY) is corrected with it. (2026-12-09; MUC2MUB and MUCPLAY)

MUBScope no longer shows "NO PCM FILE" for a song that does not use the K (ADPCM) part when its `#pcm` file is missing. (2026-12-09; MUBScope)

MUBScope now drops the keys pressed while a song is loading (disk read, PCM upload, player setup) when the load ends. Earlier versions handled the keys stored up in that time one after another once the song had started, so on a 3.58 MHz Z80 the next song could open, or the new song stop, long after the key was pressed. `Esc` is kept. Press the key again once the song has started. (2026-12-11; MUBScope)

v1.5.1-Stable（2026-12-01公開）より後の変更で、v1.5.3-Stable（2026-12-12）に入っています。変わったプログラムは
MUBPLAY、MUCPLAY、MUC2MUB、MUBScope、MUCScopeです。MUCEDITとMUCVIEWはそのままですが、MUCPLAYでコンパイル・演奏するので下の変更が一緒に適用されます。

1曲で使える異なるFM音色を32個から96個に増やしました。97個目の音色を使うとエラー4「Too many voices (maximum 96)」になります。以前の版は33個目で同じエラー（maximum 32）になっていました。演奏プログラムは最初の32音色をこれまでどおりメモリーに置き、33個目からは必要なときに曲データから読みます（最近使った8個は別に保持）。そのため演奏プログラムが使うメモリーは増えていません。MUBの音色表とヘッダーはmucomDotNETと同じ配置です。音色が33個以上のMUBはv1.5.3-Stable以降のMUBPLAY・MUCPLAY・MUBScope・MUCScopeで演奏してください。音色が32個以下の曲のMUBは以前と同じです。音色が32個を超える曲は、MUCEDIT・MUCVIEWで再コンパイルするとき、高速再コンパイルではなく最初からコンパイルします。（MUC2MUB・MUCPLAY・MUCScopeのコンパイラーと、MUBPLAY・MUCPLAY・MUBScope・MUCScopeの演奏部）

FMパートの`@255`はエラー1「Invalid parameter」になりました。以前の版は`@255`を空の音色欄と区別できず、その場所で別の音色が鳴っていました。使いたい音色は別の番号で定義してください。GitHubリポジトリのサンプル`MegaDrive/ThunderForce4`の「45 - Omake 7」は`@255`を使っているため、この版ではコンパイルできません。（MUC2MUB・MUCPLAY・MUCScope）

`?`拡張コマンドを使わないMSXD・MSXE・MSXF行（OPNA SSGと同じコマンドでMSX PSGを鳴らす行）のチップ書き込みを減らしました。音の高さの2バイトを一度に送り、すでに入っているのと同じ音量値は送り直しません。ティックごとのPSGレジスター状態を以前の版と比べ、音が同じであることを確認しました。PSGの書き込みが多い曲では、3.58MHzでのティック処理時間がおよそ3分の1減りました（例：ティック間隔に対して平均105% → 70%）。MUBPLAYとMUCPLAYは演奏前に出力バッファーをバイト単位で満たすため、ティックあたりの書き込みが減るとバッファーに入るティックが増えます。そのため短い曲は少し早く、長い曲は少し遅く最初の音が出ます（MSX2+ 5.37MHzで最大6秒ほど遅くなります）。（2026-12-08、MUBPLAY・MUCPLAY・MUBScope・MUCScope）

この変更で、同じ行のソフトウェアLFO（`M`）の処理が速くなりました。LFOは動くたびに音の高さを書き直しますが、以前の版はその2バイトを別々に計算して送っていました。今は一度に送り、値が前と同じなら計算を省きます。上の105% → 70%は、PSGの3行がLFOを動かし続ける曲で測った値です。FMパートとOPNA SSGパートのLFOは以前と同じです。（2026-12-08、MUBPLAY・MUCPLAY・MUBScope・MUCScope）

`/L<n>`や1回再生（`/L`なし）で反復回数に達したとき、ループ位置（`L`）のないパートがまだ演奏中なら、そのパートが終わるまで演奏してから終わります。以前の版はループするパートが回数に達するとすぐ終わっていました。そのため、音楽パートに`L`がなく、テンポだけのパートだけが短く繰り返すジングルのような曲が1秒もたたずに終わっていました。MUBScope・MUCScopeのONCEも同じ規則で、ページに分かれた曲も同じです。（2026-12-09、MUBPLAY・MUCPLAY・MUBScope・MUCScope）

MUC2MUBとMUCPLAYが圧縮音符形式（msPb0103〜010A）でMUBを作るとき、タグ領域に`#title`・`#driver`・`#CarrierCorrection`だけを残し、`#pcm`・`#composer`・`#author`・`#comment`を落としていた問題を直しました。PCMを入れずに（`/P`なしで）作ったこのようなMUBは、演奏時にPCMファイルを見つけられず、ADPCMパートが鳴りませんでした。再コンパイルするとタグが入ります。音楽データは同じで、タグ領域だけが変わります。MUCEDIT・MUCVIEWのMUB書き出し（MUCPLAYを使用）も一緒に直ります。（2026-12-09、MUC2MUB・MUCPLAY）

MUBScopeは、K（ADPCM）パートを使わない曲では`#pcm`ファイルが見つからなくても「NO PCM FILE」を表示しません。（2026-12-09、MUBScope）

MUBScopeは、曲を読み込んでいる間（ディスク読み込み、PCM転送、演奏準備）に押したキーを、読み込みが終わったときに捨てます。以前の版はその間にたまったキーを曲が始まった後に順に処理していたため、3.58MHzのZ80ではキーを押してからしばらくして次の曲が開いたり、新しい曲が止まったりしました。`Esc`は捨てません。曲が始まってからキーを押し直してください。（2026-12-11、MUBScope）

## MucoMSX v1.5.1-Stable — v1.5-Stable(2026-11-22 게시) 이후 변경 (2026-12-01): MSX-MUSIC 줄의 타이·비브라토 음높이, PSG 음량, MUBScope·MUCScope의 채널 표시와 드럼 표시, 매크로를 먼저 부르는 MSX 칩·SCC 줄의 컴파일 오류

v1.5-Stable(2026-11-22 게시) 뒤의 변경으로, v1.5.1-Stable(2026-12-01)에 들어 있습니다. 바뀐 프로그램은
MUBPLAY, MUCPLAY, MUC2MUB, MUBScope, MUCScope입니다. MUCEDIT과 MUCVIEW는 그대로이고, 이전 판에서 컴파일되던 곡의 MUB 파일도 바뀌지 않습니다.

칩 확장 명령(`?IU` 등)을 쓰는 곡의 MSX-MUSIC 줄에서, 타이(`&`)로 다른 블록의 음에 잇거나
(`c& g`: 블록은 f+와 g 사이에서 바뀝니다) `M` 비브라토가 그 경계를 넘으면 옥타브가 어긋난 음이
나던 문제를 고쳤습니다. 이전 판은 음이 이어지는 동안 F-number의 아래 바이트만 다시 쓰고, 블록은
키온·키오프 때만 썼습니다. `c& g`는 키오프까지 한 옥타브 낮은 g로 울렸고, g에 건 얕은 비브라토도
F-number가 100H 아래로 내려가는 틱마다 거의 한 옥타브 위로 튀었습니다. 이제 블록이 바뀌면 키를
누른 채로 함께 씁니다. 확장 명령이 없는 곡은 이전에도 맞게 연주되었고 바뀌지 않습니다.

MSX PSG를 쓰고 MSX-MUSIC은 쓰지 않는 곡을 멈춘 뒤 다음 곡을 연주하면, 다음 곡이 쓰지 않는 PSG 채널에서 앞 곡의 마지막 음이 곡 내내 울리던 문제를 고쳤습니다. 이전 판은 이런 곡을 멈출 때 PSG 믹서만 닫고 음량 레지스터는 그대로 두었고, 다음 곡이 믹서를 열면 남은 음량이 그대로 소리가 났습니다. 이제 곡을 멈출 때와 시작하기 전에 세 채널의 음량을 0으로 씁니다. 다른 프로그램이 남긴 PSG 음량도 함께 지워집니다.
(2026-11-27; MUBPLAY, MUCPLAY, MUBScope, MUCScope)

MUBScope와 MUCScope에도 위의 MSX-MUSIC 수정이 들어갔고, 채널 표시가 다음과 같이 바뀌었습니다. 음 이름은 모든
행에서 실제로 울리는 음높이(C4 = 261.6Hz)로 표시합니다. 이전 빌드는 PSG 행을 반음 높게, SCC·MSX-MUSIC·
SSG 행을 한 옥타브 낮게 표시했습니다(SSG 행은 이전보다 한 옥타브 높은 이름으로 보입니다). OPNA FM과
MSX PSG, MSX-MUSIC과 OPNA SSG, SCC와 OPNA SSG를 쓰는 곡은 칩 페이지를 바꾸지 않아도 한 화면에
나옵니다. 그 밖에 칩 페이지가 둘 이상으로 나뉘던 곡은 곡이 쓰는 채널만 모은 한 화면으로 표시합니다
(쓰는 채널이 10개를 넘는 곡 등은 이전처럼 페이지를 나눕니다). 곡의 첫 음이 FM 행에 `C0`로 나오던 것,
OPNA 파트와 MSX 칩 파트를 함께 쓰는 곡에서 FM 행의
키온·키오프가 빠지던 것, PN6 칩 확장 형식 곡에서 PSG 행이 비어 있던 것도 고쳤습니다.
MUBScope에서 확장 형식 곡과 원시 레지스터 재생 곡의 SCC 행이 비어 있던 것도 고쳤습니다(2026-11-27).
LOOP 모드에서 곡이 끝나 처음부터 다시 시작할 때, 소리가 멎은 뒤에도 채널 행의 레벨·음 이름과 스펙트럼
막대가 다음 연주가 시작될 때까지(MSX2+에서는 2초 남짓) 남아 있던 것을 두 스코프에서 고쳤습니다(2026-11-27). FM·SSG 행의 음 이름도 칩에 쓴 F-number와 톤 주기로 계산하므로, 디튠·FM3 효과음 모드·LFO·포르타멘토를 쓰는 파트에서 2~6반음 다르게 나오던 이름이 맞게 나옵니다. MSX2+에서 2~4프레임짜리 PSG 소리가 나는 동안 PSG 행과 미터가 꺼져 있던 것은, PSG 채널마다 가장 큰 레벨을 8프레임 동안 유지해 보여 주도록 고쳤습니다. 연주 중 스킨 선택 화면에서 `Esc`·`RETURN`·방향키가 가끔 듣지 않던 것도 고쳤습니다(2026-11-27). 일반 Z80(3.58MHz)은
연주 중 채널 화면을 그리지 않으므로 표시 변경은 해당이 없습니다. 자세한 내용은 두 스코프의 사용
설명서 "채널뷰와 스펙트럼"에 있습니다.

브라우저 위의 고정 드럼 표시(OPNA 줄 BD·SD·CY·HH·TM·RM, MSX-MUSIC 줄 BD·SD·TM·CY·HH)에서 불이 다음 글자 바로 앞에 켜져, 예를 들어 SD 불이 CY의 불처럼 보이던 것을 고쳤습니다. 이제 불은 자기 글자 바로 뒤에 켜집니다. (2026-11-30; MUBScope, MUCScope)

MUC2MUB과 MUCPLAY에서, 칩 확장 명령을 쓰는 곡의 MSX 칩 줄·SCC 줄을 위에서부터 읽을 때 첫 확장 명령(`?`나 `@` 뒤에 영문자가 오는 명령)보다 앞에 매크로 호출(`*n`)이 나오면 "Syntax error / missing number"가 나고 컴파일되지 않던 문제를 고쳤습니다. 예를 들어 매크로만 부르는 SCC 줄이 확장 명령을 쓰는 MSX 칩 줄보다 위에 있는 곡입니다. 컴파일러는 이런 줄을 만나면 불린 매크로 안에 확장 명령이 있는지 곡 소스를 다시 읽어 확인하는데, 이때 소스가 아닌 다른 메모리를 읽어 언제나 "확장 명령 없음"으로 판정했습니다. v1.5-Stable에도 있던 문제입니다. MUCEDIT와 MUCVIEW는 MUCPLAY로 컴파일하므로 함께 고쳐지고, MUCScope의 컴파일러도 같은 수정을 받았습니다. 이전 판에서 컴파일되던 곡의 MUB는 바뀌지 않습니다(샘플 1,128곡을 두 판으로 컴파일해 모두 같은 것을 확인). 이전 판에서는 확장 명령이 먼저 나오는 줄을 그 줄들 앞에 두면 피할 수 있었습니다. (2026-12-01; MUC2MUB, MUCPLAY, MUCScope. MUBScope는 같은 소스로 모듈을 다시 만들었고 동작은 같습니다)

These changes come after v1.5-Stable (published 2026-11-22) and are included in v1.5.1-Stable (2026-12-01).
MUBPLAY, MUCPLAY, MUC2MUB, MUBScope and MUCScope changed; MUCEDIT and MUCVIEW are the same, and so is the MUB file of every song that compiled before.

In a song that uses chip extension commands (`?IU` and the like), an MSX-MUSIC row that ties
(`&`) into a note of another block (`c& g`: the block changes between f+ and g), or whose `M`
vibrato crosses that boundary, sounded in the wrong octave. Earlier versions rewrote only the low
F-number byte while a note was held and sent the block on key-on and key-off only: `c& g` sounded
a g one octave low until the key-off, and even a shallow vibrato on g jumped almost an octave up on
every tick where the F-number went below 100H. The block is now sent whenever it changes, with the
key held. Songs without extension commands already played correctly and are unchanged.

A song that uses the MSX PSG but not MSX-MUSIC left its last PSG notes on the chip when it was stopped: the player closed the PSG mixer only and kept the volume registers. The next song opens the mixer, so a PSG channel that song does not use kept sounding the last note of the song before, for the whole song. The volumes of all three channels are now written as 0 when a song stops and before a song starts, which also clears volumes left by another program.
(2026-11-27; MUBPLAY, MUCPLAY, MUBScope and MUCScope)

MUBScope and MUCScope carry the MSX-MUSIC correction above, and their channel display changed. Note names
show the pitch that sounds on every row (C4 = 261.6 Hz); earlier builds showed PSG rows a semitone
high and SCC, MSX-MUSIC and SSG rows an octave low, so SSG rows now read an octave higher than
before. Songs that use OPNA FM with the MSX PSG, MSX-MUSIC with the OPNA SSG, or SCC with the OPNA
SSG are shown on one page without changing chip pages. Other songs that would take two or more
chip pages are shown on one page of the channels they use (songs with more than ten channels in
use, among others, keep their pages). Also corrected: the first note of a song
showing as `C0` on FM rows, missing key-ons and key-offs on FM rows in songs that mix OPNA parts
with MSX chip parts, and empty PSG rows in PN6 chip-extension songs. MUBScope no longer leaves the SCC
rows empty in extension-format songs and raw register playback (2026-11-27). In LOOP mode, when a song
ends and starts again, both scopes now clear the channel rows and the spectrum with the sound; they used to keep
the last levels and note names until the next pass began (about two seconds on an MSX2+) (2026-11-27). The FM and SSG rows now name their notes from the F-number and tone period written to the chip, so parts with detune, FM3 effect mode, LFO or portamento are no longer named 2 to 6 semitones off; PSG sounds of 2 to 4 frames, which left the PSG rows and meters dark on an MSX2+, are shown by keeping the loudest level of each PSG channel for 8 frames; and `Esc`, `RETURN` and the arrow keys no longer go unanswered now and then in the skin picker during playback (2026-11-27). An ordinary Z80 (3.58 MHz)
draws no channel view during playback, so the display changes do not apply there. The user guides
of both scopes describe this under "Channel view and spectrum".

In the fixed drum monitor above the browser (OPNA row BD SD CY HH TM RM, MSX-MUSIC row BD SD TM CY HH), each lamp lit just in front of the next label, so the SD lamp, for example, read as the CY lamp. Each lamp now lights right after its own label. (2026-11-30; MUBScope and MUCScope)

MUC2MUB and MUCPLAY reported "Syntax error / missing number" and did not compile a song with chip extension commands when, reading its MSX chip rows and SCC rows from the top, a macro call (`*n`) came before the first extension command (`?` or `@` followed by a letter): for example, a song whose SCC rows only call macros and stand above the MSX chip rows that use extension commands. For such a row the compiler reads the song source again to see whether the called macro contains extension commands; it read other memory instead of the source and always decided that there were none. v1.5-Stable has the same problem. MUCEDIT and MUCVIEW compile through MUCPLAY and are corrected with it, and the compiler of MUCScope has the same correction. The MUB of a song that compiled before is unchanged (1,128 sample songs compiled with both versions give identical files). With earlier versions, putting a row that begins with an extension command before those rows avoids the error. (2026-12-01; MUC2MUB, MUCPLAY and MUCScope. The modules of MUBScope were rebuilt from the same source and behave as before)

v1.5-Stable（2026-11-22公開）より後の変更で、v1.5.1-Stable（2026-12-01）に入っています。変わったプログラムは
MUBPLAY、MUCPLAY、MUC2MUB、MUBScope、MUCScopeです。MUCEDITとMUCVIEWはそのままで、以前の版でコンパイルできた曲のMUBファイルも変わりません。

チップ拡張コマンド（`?IU`など）を使う曲のMSX-MUSIC行で、タイ（`&`）で別のブロックの音につなぐ
（`c& g`：ブロックはf+とgの間で変わります）か、`M`ビブラートがその境界を越えると、オクターブの
ずれた音が出る問題を直しました。以前の版は、音が続いている間F-numberの下位バイトだけを書き直し、
ブロックはキーオンとキーオフのときだけ書いていました。`c& g`はキーオフまで1オクターブ低いgで鳴り、
gにかけた浅いビブラートも、F-numberが100Hより下がるティックごとにほぼ1オクターブ上へ跳ねました。
今はブロックが変わると、キーを押したまま一緒に書きます。拡張コマンドのない曲は以前から正しく
演奏されており、変わりません。

MSX PSGを使いMSX-MUSICを使わない曲を止めたあと次の曲を演奏すると、次の曲が使わないPSGチャンネルで前の曲の最後の音が曲の間ずっと鳴り続ける問題を直しました。以前の版はこのような曲を止めるときにPSGのミキサーだけを閉じ、音量レジスターをそのままにしていました。次の曲がミキサーを開くと、残った音量でそのまま音が出ました。今は曲を止めるときと始める前に3チャンネルの音量を0にします。他のプログラムが残したPSG音量も一緒に消えます。
（2026-11-27、MUBPLAY・MUCPLAY・MUBScope・MUCScope）

MUBScopeとMUCScopeにも上のMSX-MUSICの修正が入り、チャンネル表示が次のように変わりました。音名は、すべての行で
実際に鳴っている音の高さ（C4 = 261.6Hz）で表示します。以前のビルドは、PSG行を半音高く、SCC・MSX-MUSIC・
SSG行を1オクターブ低く表示していました（SSG行は以前より1オクターブ高い名前で表示されます）。OPNA FMと
MSX PSG、MSX-MUSICとOPNA SSG、SCCとOPNA SSGを使う曲は、音源ページを切り替えなくても1画面に表示されます。
そのほか、音源ページが2つ以上に分かれていた曲は、曲が使うチャンネルだけを集めた1画面で表示します
（使うチャンネルが10を超える曲などは、これまでどおりページが分かれます）。
曲の最初の音がFM行に`C0`と出ていたこと、OPNAパートとMSXチップのパートを併用する曲でFM行のキーオン・
キーオフが抜けていたこと、PN6チップ拡張形式の曲でPSG行が空だったことも直しました。
MUBScopeで拡張形式の曲と生レジスター再生の曲のSCC行が空だったことも直しました（2026-11-27）。
LOOPモードで曲が終わって最初から始め直すとき、音が止まった後もチャンネル行のレベル・音名とスペクトラムの
バーが次の演奏が始まるまで（MSX2+では2秒あまり）残っていたことを、両方のスコープで直しました（2026-11-27）。FM・SSG行の音名もチップに書いたF-numberとトーン周期から求めるので、デチューン・FM3効果音モード・LFO・ポルタメントを使うパートで2〜6半音ずれていた名前が正しく出ます。MSX2+で2〜4フレームのPSGの音が鳴っている間PSG行とメーターが消えていたことは、PSGチャンネルごとに一番大きいレベルを8フレーム保って表示するよう直しました。演奏中のスキン選択画面で`Esc`・`RETURN`・方向キーがときどき効かなかったことも直しました（2026-11-27）。通常Z80（3.58MHz）は
演奏中にチャンネル画面を描かないため、表示の変更は当てはまりません。詳しくは両スコープのユーザーガイドの
チャンネル表示の節にあります。

ブラウザーの上の固定ドラム表示（OPNA行 BD・SD・CY・HH・TM・RM、MSX-MUSIC行 BD・SD・TM・CY・HH）で、ランプが次の文字のすぐ前に点き、たとえばSDのランプがCYのランプのように見えていたのを直しました。今はランプが自分の文字のすぐ後ろに点きます。（2026-11-30、MUBScope・MUCScope）

MUC2MUBとMUCPLAYで、チップ拡張コマンドを使う曲のMSXチップ行・SCC行を上から読んだとき、最初の拡張コマンド（`?`か`@`の後に英字が続くコマンド）より前にマクロ呼び出し（`*n`）があると「Syntax error / missing number」になりコンパイルできない問題を直しました。たとえば、マクロだけを呼ぶSCC行が、拡張コマンドを使うMSXチップ行より上にある曲です。コンパイラーはこのような行で、呼ばれたマクロの中に拡張コマンドがあるかを曲のソースを読み直して確かめますが、ソースではない別のメモリーを読み、いつも「拡張コマンドなし」と判定していました。v1.5-Stableにもあった問題です。MUCEDITとMUCVIEWはMUCPLAYでコンパイルするので一緒に直り、MUCScopeのコンパイラーにも同じ修正が入りました。以前の版でコンパイルできた曲のMUBは変わりません（サンプル1,128曲を両方の版でコンパイルし、すべて同じであることを確認）。以前の版では、拡張コマンドで始まる行をそれらの行の前に置くと回避できます。（2026-12-01、MUC2MUB・MUCPLAY・MUCScope。MUBScopeは同じソースからモジュールを作り直しましたが、動作は同じです）

## 2026-11-22 업데이트 — MUBPLAY의 CPU 가속 시점, 툴체인 ZIP에 샘플 폴더

MUBPLAY가 Panasonic MSX2+(5.37MHz)와 turbo R(R800)의 자동 가속을 실행 직후에 시작합니다.
이전 판은 곡과 PCM을 다 읽은 뒤, 버퍼를 채우기 직전에야 CPU를 바꿨습니다. 이제 곡 읽기와
PCM 전송도 빠른 CPU로 돌아 연주 시작까지의 시간이 줄어듭니다. MUCPLAY는 2026-11-20부터
이렇게 동작합니다. `/N`을 붙이면 가속하지 않고, 끝나면 원래 CPU로 되돌리는 것은 그대로입니다.

툴체인 ZIP(`MucoMSX_261122.zip`부터)에 샘플 곡 폴더 `MUCs`가 들어갑니다. MUC 53곡과
그 곡들이 쓰는 `#voice`·`#pcm` 파일이 폴더별로 들어 있어, 풀어서 바로 MUCPLAY·MUC2MUB·
MUBPLAY·MUCEDIT·MUCVIEW를 돌려 볼 수 있습니다. MUCScope 패키지의 샘플과 같은 구성입니다
(코시로 유조의 MUCOM88 샘플 곡과 MucoMSX 칩 확장 명령으로 쓴 3곡). 실행 방법은 ZIP의
`README.TXT`에 있습니다. 긴 폴더·파일 이름은 MSX에서 `SAMPLE~1` 같은 8.3 이름으로 보입니다.
컴파일된 MUB 49곡을 담은 `MUBs` 폴더도 들어갑니다. MUBScope 패키지의 샘플과 같은 구성이고,
PCM이 MUB 안에 들어 있어 MUBPLAY로 바로 연주할 수 있습니다.

이전 ZIP에 있던 기본 음색 파일 `FMVOICE.DAT`·`SCCVOICE.DAT`·`INIT.TFI`는 넣지 않습니다.
새 음색·파형 뱅크는 MUCPlayground에서 만듭니다.

MUBPLAY now takes the faster CPU of a Panasonic MSX2+ (5.37 MHz) or a turbo R (R800) as
soon as it starts. Earlier versions switched only after the song and its PCM had been read,
just before the buffer fill. Reading the song and uploading the PCM run on the faster CPU
too, so playback starts sooner. MUCPLAY has worked this way since 2026-11-20. `/N` still
leaves the CPU alone, and the original CPU is restored at exit.

From `MucoMSX_261122.zip` the toolchain ZIP carries a sample song folder, `MUCs`:
53 MUC songs, each folder with the `#voice` and `#pcm` files its songs use, so MUCPLAY,
MUC2MUB, MUBPLAY, MUCEDIT and MUCVIEW can be tried right after unpacking. It is the same
sample set as the MUCScope package (Yuzo Koshiro's MUCOM88 sample songs and three songs
written with the MucoMSX chip extension commands). `README.TXT` in the ZIP shows how to run
them. Long folder and file names show as 8.3 names such as `SAMPLE~1` on the MSX.
A second folder, `MUBs`, holds 49 compiled MUB songs, the sample set of the MUBScope
package; their PCM is inside the MUB, so MUBPLAY plays them as they are.

The starter voice files `FMVOICE.DAT`, `SCCVOICE.DAT` and `INIT.TFI` of earlier ZIPs are no
longer included; new voice and wave banks start in MUCPlayground.

MUBPLAYは、Panasonic MSX2+（5.37MHz）とturbo R（R800）の自動高速化を起動直後に始めます。
以前の版は、曲とPCMを読み終えた後、バッファーを埋める直前にCPUを切り替えていました。曲の
読み込みとPCM転送も速いCPUで動くため、演奏開始までの時間が短くなります。MUCPLAYは
2026-11-20からこの動作です。`/N`で高速化しないこと、終了時に元のCPUへ戻すことは変わりません。

`MucoMSX_261122.zip`から、ツールチェーンZIPにサンプル曲フォルダ`MUCs`が入ります。MUC 53曲と、
その曲が使う`#voice`・`#pcm`のファイルがフォルダごとに入っており、展開してすぐMUCPLAY・
MUC2MUB・MUBPLAY・MUCEDIT・MUCVIEWを試せます。MUCScopeパッケージのサンプルと同じ構成です
（古代祐三氏のMUCOM88サンプル曲と、MucoMSXチップ拡張コマンドで書いた3曲）。実行方法はZIPの
`README.TXT`にあります。長いフォルダ名・ファイル名は、MSXでは`SAMPLE~1`のような8.3形式の
名前で表示されます。コンパイル済みのMUB 49曲を収めた`MUBs`フォルダも入ります。MUBScope
パッケージのサンプルと同じ構成で、PCMがMUBの中にあるため、MUBPLAYでそのまま演奏できます。

以前のZIPにあった初期音色ファイル`FMVOICE.DAT`・`SCCVOICE.DAT`・`INIT.TFI`は同梱しません。
新しい音色・波形バンクはMUCPlaygroundで作ります。

## 2026-11-21 업데이트 — MSX1의 빠르기, Makoto 필수, `/L` 반복 횟수

MSX1에서 초당 60틱(50Hz 기종은 50틱)보다 빠른 곡이 MUBPLAY·MUCPLAY에서 느리게
연주되던 문제를 고쳤습니다. 이전 판은 MSX1에서 화면 주사(VBlank)마다 한 틱씩만
연주해, 템포가 빠른 곡은 길게 늘어졌습니다(예: 초당 약 93틱인 곡은 1.5배 길이).
이제 MSX1에서는 Makoto(YM2608)의 내부 타이머(Timer B)로 박자를 맞춥니다. 50Hz
기종과 60Hz 기종의 빠르기도 같아집니다. MSX2 이상과 turbo R의 동작은 바뀌지
않았습니다. MSX1은 미리 계산 없이 직접 출력하므로, 3.58MHz로 계산이 벅찬 곡은
조금 늘어질 수 있습니다.

이때는 MUBPLAY와 MUCPLAY에 Makoto가 필요했습니다. 2026-12-21 버전부터는 감지에 실패해도 경고를 표시하고 연주를 계속합니다.

파트마다 반복 길이나 반복 시작점이 다른 곡에서 MUBPLAY·MUCPLAY의 `/L<n>`이
일찍 끝나던 문제를 고쳤습니다. 이전 판은 반복점이 있는 첫 파트만 세었습니다.
이제 반복하는 파트가 모두 한 번씩 되돌아갔을 때를 한 번으로 셉니다. 모든
파트가 함께 반복하는 곡은 이전과 같은 시점에 끝납니다.

On an MSX1, songs faster than 60 ticks per second (50 on a 50 Hz machine) no
longer play slowly in MUBPLAY and MUCPLAY. Earlier versions played one tick per
video frame (VBlank) there, so fast songs were stretched (a song of about 93
ticks per second took 1.5 times as long). On an MSX1 the tempo now comes from
Makoto's own timer (YM2608 Timer B), and 50 Hz and 60 Hz machines play at the
same speed. MSX2 or later and turbo R are unchanged. An MSX1 plays with direct
output, without computing ahead, so a song that is too heavy for 3.58 MHz can
still stretch a little.

That release required Makoto for MUBPLAY and MUCPLAY. As of 2026-12-21 a failed check produces a warning and playback continues.

`/L<n>` in MUBPLAY and MUCPLAY no longer ends early in songs whose parts loop
with different lengths or from different points. Earlier versions counted only
the first part that has a loop point. A pass now counts when every looping part
has come round once more. Songs whose parts all loop together end at the same
point as before.

MSX1で、毎秒60ティック（50Hz機は50ティック）より速い曲がMUBPLAY・MUCPLAYで遅く
演奏される問題を直しました。以前の版はMSX1で画面の垂直帰線（VBlank）ごとに
1ティックずつしか演奏せず、テンポの速い曲は長く伸びていました（毎秒約93ティックの
曲は1.5倍の長さ）。MSX1ではMakoto（YM2608）の内部タイマー（Timer B）で拍を刻む
ようになり、50Hz機と60Hz機の速さも同じになります。MSX2以降とturbo Rの動作は
変わりません。MSX1は先の計算をせず直接出力するため、3.58MHzでは計算が追いつか
ない重い曲は少し伸びることがあります。

この時点では MUBPLAY と MUCPLAY は Makoto を必要としていました。2026-12-21 版では、検出できなくても警告を出して演奏を続けます。

パートごとにループの長さや開始位置が違う曲で、MUBPLAY・MUCPLAYの`/L<n>`が
早く終わる問題を直しました。以前の版はループ点のある最初のパートだけを数えて
いました。ループするパートがすべて一度ずつ戻った時点を1回と数えるように
なりました。すべてのパートが同時にループする曲は、以前と同じ位置で終わります。

## 2026-11-20 업데이트 — 세션 기록을 RAM으로, CPU 자동 전환 확대

MUCPLAY가 세션 위치를 적어 두던 `MUCPLAY.SES` 파일을 없애고, 시스템 RAM(F600h)의
11바이트 기록으로 바꿨습니다. MUCPLAY의 `/LOAD`·`/COMPILE`·`/PLAY`·`/RELEASE`는
디스크에 쓰지 않고(`/MUB`로 내보낸 파일만 씁니다), MUC2MUB·MUBPLAY·MUCPLAY를 시작할
때마다 하던 파일 확인도 없어졌습니다. MUCEDIT이 편집 상태를 넘기려고 쓰는 자기 파일은
그대로입니다. 세션은 작업 폴더와 무관하게
찾으며, 리셋하면 기록과 함께 사라집니다. MUCPLAY·MUCEDIT은 같은 릴리스끼리 써야 하고,
맞지 않으면 `Use the matching /E3 MUCPLAY.COM.`을 표시합니다. 예전 버전이 남긴
`MUCPLAY.SES` 파일은 지워도 됩니다. 곡 폴더에 예전 MUCPLAY.COM·MXR이 남아 있어도 PATH에
같은 릴리스의 한 쌍이 있으면 그것을 찾아 씁니다. MUB 출력은 바뀌지 않았습니다.

같은 날, Panasonic MSX2+의 5.37MHz와 turbo R의 R800 자동 전환을 연주 밖으로 넓혔습니다.
MUC2MUB는 시작부터 종료까지, MUCPLAY는 적재·컴파일을 포함해 실행하는 동안 내내, MUCEDIT은
편집하는 동안 빠른 CPU로 돌고, 끝나면 원래대로 되돌립니다. One Chip MSX의 8.06MHz 전환은
전과 같습니다.

MUBPLAY·MUCPLAY는 연주를 준비하는 동안 진행 상황을 한 줄로 보여 줍니다: `PCM 45% Buffer 0%`처럼
PCM을 Makoto로 전송하는 과정(`PCM`)과 곡의 앞부분을 미리 계산하는 과정(`Buffer`)이 5% 단위로
같은 자리에서 바뀝니다. MUBPLAY는 곡 정보를 PCM 전송 전에 먼저 표시합니다.

같은 날 두 번째 빌드에서 MUCPLAY의 메모리 부족 대처를 다듬었습니다. `MUCPLAY /RELEASE`는 빈 매퍼
메모리가 없어도 세션을 해제합니다(전에는 빈 세그먼트가 7개보다 적으면 `Not enough mapper memory
to start.`가 나와 해제할 수 없었습니다). `/RELEASE`만 적었을 때는 프로그램 이름 없이 결과 한 줄만
표시합니다. 끝까지 가지 못한 `/LOAD`는 세션을 남기지 않고 쓰던 메모리를 모두 돌려줍니다.
`/COMPILE`이 메모리 부족으로 실패하면 `Error: not enough mapper memory.`를 함께 표시합니다.
중단했을 때 오류 문구가 진행률 줄 뒤에 붙던 것을 새 줄에서 시작하게 했고, 편집기·뷰어로 돌아가기
전의 안내를 `Press a key to return.`으로 바꿨습니다. MUCEDIT은 디스크가 가득 차 상태 파일을 쓰지
못했을 때 0바이트 `MUCEDIT.RET`를 남기지 않습니다. MUB 출력은 바뀌지 않았습니다.

MUC를 열어 보고 그 자리에서 컴파일·연주·MUB 내보내기를 하는 뷰어 MUCVIEW(v0.2)를 추가했습니다.
편집 기능이 없고 디스크에 상태 파일을 쓰지 않습니다. 2026-11-21부터 릴리스 패키지에 들어 있으며,
설명서는 문서 ZIP의 `MUCView/`에 있습니다(한국어·English·日本語).

MUCPLAY no longer writes the `MUCPLAY.SES` file; the session location is an 11-byte
record in system RAM (F600h). MUCPLAY's `/LOAD`, `/COMPILE`, `/PLAY` and `/RELEASE`
no longer write to disk (only the file exported with `/MUB` is written), and
MUC2MUB, MUBPLAY and MUCPLAY no longer look for that file at every start. The
files MUCEDIT writes to hand over its own editing state are unchanged. The
session is found from any folder and disappears with the record at reset. MUCPLAY
and MUCEDIT must be of the same release; otherwise `Use the matching /E3
MUCPLAY.COM.` is shown. A `MUCPLAY.SES` file left by an earlier version can be
deleted. An older MUCPLAY.COM/MXR pair left in a song folder is passed over when a
pair of the same release is on the PATH. MUB output is unchanged.

On the same day the automatic switch to 5.37 MHz (Panasonic MSX2+) and to the R800
(turbo R) was extended beyond playback: MUC2MUB runs fast from start to exit,
MUCPLAY for its whole run including loading and compiling, and MUCEDIT while
editing; each puts the CPU back when it ends. The One Chip MSX 8.06 MHz handling
is unchanged.

MUBPLAY and MUCPLAY show one status line while they prepare to play, for example
`PCM 45% Buffer 0%`: the transfer of the PCM to Makoto (`PCM`) and the computing ahead
of the start of the song (`Buffer`), rewritten in place in steps of 5%. MUBPLAY
prints the song information before the PCM transfer.

A second build on the same day tidied up what MUCPLAY does when memory is short.
`MUCPLAY /RELEASE` releases the session even with no free mapper memory (before,
with fewer than 7 free segments it stopped with `Not enough mapper memory to
start.` and the session could not be released). With `/RELEASE` alone on the
command line only the result line is shown, without the program name. A `/LOAD`
that does not finish leaves no session and gives back all the memory it used. A
`/COMPILE` that fails for lack of memory also prints `Error: not enough mapper
memory.` After an interruption the error text starts on a new line instead of
after the progress line, and the prompt before going back to the editor or viewer
now reads `Press a key to return.` MUCEDIT no longer leaves a 0-byte `MUCEDIT.RET`
when the disk is full and its state file cannot be written. MUB output is unchanged.

MUCVIEW (v0.2) is new: a viewer that opens a MUC and compiles, plays and exports
it to MUB on the spot. It has no editing functions and writes no state file.
It is part of the release package from 2026-11-21; its manuals are in `MUCView/` of the
documentation ZIP (Korean, English, Japanese).

MUCPLAYは`MUCPLAY.SES`ファイルを作らなくなり、セッションの場所はシステムRAM(F600h)の
11バイトの記録になりました。MUCPLAYの`/LOAD`・`/COMPILE`・`/PLAY`・`/RELEASE`は
ディスクに書き込みません(`/MUB`で書き出すファイルだけを書きます)。MUC2MUB・MUBPLAY・
MUCPLAYが起動のたびに行っていたファイル確認もなくなりました。MUCEDITが編集状態を
引き継ぐために書く自分のファイルはそのままです。セッションは
どのフォルダからでも見つかり、リセットすると記録とともに消えます。MUCPLAYとMUCEDITは
同じリリースのものを使ってください。合わない場合は`Use the matching /E3 MUCPLAY.COM.`
と表示します。以前のバージョンが残した`MUCPLAY.SES`ファイルは削除してかまいません。
曲フォルダに古いMUCPLAY.COM・MXRが残っていても、PATHに同じリリースの一組があれば
そちらを使います。MUBの出力は変わりません。

同じ日に、Panasonic MSX2+の5.37MHzとturbo RのR800への自動切り替えを演奏以外にも広げました。
MUC2MUBは起動から終了まで、MUCPLAYは読み込み・コンパイルを含む実行中ずっと、MUCEDITは
編集中に高速CPUで動き、終わると元に戻します。One Chip MSXの8.06MHzの扱いは変わりません。

MUBPLAY・MUCPLAYは演奏の準備中に進み具合を1行で表示します。`PCM 45% Buffer 0%`のように、
PCMをMakotoへ転送する処理(`PCM`)と曲の冒頭を先に計算する処理(`Buffer`)が5%刻みで
同じ位置に書き換えられます。MUBPLAYは曲情報をPCM転送の前に表示します。

同じ日の2つ目のビルドで、メモリ不足時のMUCPLAYの動作を整えました。`MUCPLAY /RELEASE`は
空きマッパーメモリがなくてもセッションを解放します(以前は空きセグメントが7個より少ないと
`Not enough mapper memory to start.`と表示され、解放できませんでした)。`/RELEASE`だけを
指定したときは、プログラム名を表示せず結果の1行だけを表示します。最後まで進まなかった`/LOAD`は
セッションを残さず、使っていたメモリをすべて返します。`/COMPILE`がメモリ不足で失敗したときは
`Error: not enough mapper memory.`も表示します。中断したときにエラー文が進行表示の行の
後ろに続いていたのを新しい行から始めるようにし、エディタ・ビューアへ戻る前の案内を
`Press a key to return.`に変えました。MUCEDITは、ディスクがいっぱいで状態ファイルを書けなかった
ときに0バイトの`MUCEDIT.RET`を残しません。MUBの出力は変わりません。

MUCを開いて、その場でコンパイル・演奏・MUB書き出しを行うビューアMUCVIEW(v0.2)を追加しました。
編集機能はなく、ディスクに状態ファイルを書きません。2026-11-21からリリースパッケージに含まれ、
説明書は文書ZIPの`MUCView/`にあります(韓国語・English・日本語)。

## 2026-11-18 업데이트 — 2026-11-15 빌드 이후 변경

- PCM 포함 옵션: 컴파일할 때 `#pcm` 파일을 MUB에 넣을지 고릅니다. MUC2MUB는 `/P`, MUCPLAY는 `/MUB 이름 /P`, MUCEDIT는 내보낼 때 `Include the PCM file in the MUB? (Y/N)`에 `Y`. **옵션이 없으면 MUB에 PCM을 넣지 않습니다**(이전 판은 늘 넣었습니다). 예전처럼 한 파일로 만들려면 `/P`를 쓰세요. `/P`로 만든 MUB는 이전 판의 출력과 같습니다.
- PCM이 들어 있지 않은 MUB의 연주: MUBPLAY는 MUB와 같은 폴더에서 `#pcm` 파일을 찾아 읽습니다. 없으면 `PCM file not found:`와 파일 이름, `Playing without PCM.`을 표시하고 PCM 없이 연주합니다.
- `#pcm` 규칙: K 파트(ADPCM)에 음표가 있는 곡은 `#pcm` 태그가 꼭 있어야 합니다(없으면 새 오류 20 "K part needs a #pcm tag"). `#pcm` 뒤에 이름을 적지 않으면 `MUCOMPCM.BIN`을 쓰고, 그 파일이 없으면 오류 19입니다. `#pcm` 태그가 없는 곡에서는 `MUCOMPCM.BIN`을 찾지 않으며, 예전의 `Warning: PCM not found` 경고는 없어졌습니다. `#pcm`에는 폴더 없이 파일 이름만 씁니다.
- 태그의 파일 이름은 8.3만(2026-11-19): `#pcm`과 `#voice`에는 8.3 형식의 파일 이름만 쓸 수 있습니다(이름 8자, 확장자 3자까지). 더 긴 이름이나 `?`·`*`가 든 이름은 새 오류 21 "Name not 8.3"로 컴파일하지 않습니다. 이전 판은 긴 `#voice` 이름을 앞 8자로 잘라서 열었습니다. 긴 이름을 쓰던 곡은 태그와 실제 파일 이름을 8.3으로 바꿔 주세요. MUBPLAY도 MUB의 `#pcm` 이름이 8.3 형식이 아니면 그 파일을 찾지 않고 PCM 없이 연주합니다. 입력 MUC 이름과 태그의 이름에 `~`를 쓸 수 있습니다(`LONGSO~1.MUC`).
- MSX-DOS 2 지원: 네 도구가 Nextor뿐 아니라 MSX-DOS 2(2.20에서 확인)에서도 동작합니다. 이전 판은 메모리 끝이 512바이트 낮은 MSX-DOS 2에서 시작하지 못했습니다.
- MM에서 바로 실행: MUBPLAY·MUCPLAY·MUC2MUB·MUCEDIT를 MM(Multi Mente) 같은 파일 관리자에서 바로 실행할 수 있습니다. `MMRET.DAT`에 `.MUB<탭>MUBPLAY $C`, `.MUC<탭>MUCPLAY $C`를 넣으세요. MUCOMSXE.COM은 필요하지 않아 2026-11-19에 패키지에서 뺐습니다(`MMRET.DAT`에 MUCOMSXE를 적어 두었다면 위 두 줄로 바꾸세요). 오류 문구로 끝났을 때는 `Press any key to return.`에서 키를 기다린 뒤 돌아갑니다.
- `#CarrierCorrection`이 MUC를 바로 연주할 때(MUCPLAY, MUCEDIT의 연주) 적용되지 않던 문제를 고쳤습니다.
- 일부 60Hz MSX1(예: Sony HB-10)에서 MUBPLAY·MUCPLAY가 약 20% 빠르게 연주하던 문제를 고쳤습니다.
- 512KiB 매퍼에서 MUCEDIT로 컴파일한 뒤 연주나 MUBPLAY가 "Not enough mapper memory to start."로 시작하지 못하던 문제를 고쳤습니다(시작할 때 쓰지 않는 64KiB를 더 요구하지 않습니다).

### 알려진 제한 (2026-11-18)

- 8.3 이름의 음색 파일을 열지 못하면 `Warning: voice not found:` 경고 뒤 음색 없이 컴파일을 계속합니다(오류가 아닙니다).
- MSX 칩 확장 문법 MUC의 원본 한도는 14,976바이트입니다(v1.5-Stable 안내의 "약 14,900바이트"를 다시 잰 값). 넘으면 code 9입니다.
- MUC2MUB와 MUCPLAY는 곡 파일을 경로 없이 이름만 받습니다. 다른 드라이브·폴더의 곡은 그 폴더로 가서 실행하세요. MUBPLAY는 경로를 받습니다.
- MM에서 `MUC2MUB.COM` 자체를 실행하면 끝날 때 키를 두 번 누릅니다(프로그램의 대기와 MM의 대기).

### English

- PCM option: choose at compile time whether the `#pcm` file goes into the MUB. `/P` in MUC2MUB, `/MUB name /P` in MUCPLAY, and `Y` at `Include the PCM file in the MUB? (Y/N)` when exporting from MUCEDIT. **Without the option the MUB carries no PCM** (earlier versions always embedded it). Use `/P` to get a single file as before; a MUB built with `/P` is the same as the earlier output.
- Playing a MUB without embedded PCM: MUBPLAY looks up the `#pcm` file in the MUB's folder. If it is missing it prints `PCM file not found:`, the file name and `Playing without PCM.`, and plays without PCM.
- `#pcm` rules: a song whose K part (ADPCM) has a note must have a `#pcm` tag (new error 20, "K part needs a #pcm tag"). A `#pcm` tag without a name means `MUCOMPCM.BIN`, and error 19 when that file is missing. A song without a `#pcm` tag never looks for `MUCOMPCM.BIN`, and the old `Warning: PCM not found` is gone. `#pcm` takes a file name only, without a folder.
- Tag file names are 8.3 only (2026-11-19): `#pcm` and `#voice` take 8.3 file names only (a stem of up to 8 characters and an extension of up to 3). A longer name, or one with `?` or `*`, is refused with the new error 21, "Name not 8.3". Earlier versions opened a long `#voice` name cut to its first 8 characters. A song that used long names needs its tags and the actual files renamed to 8.3. MUBPLAY likewise does not look up a `#pcm` name in a MUB that is not an 8.3 name, and plays without PCM. `~` is accepted in the input MUC name and in tag names (`LONGSO~1.MUC`).
- MSX-DOS 2: the four tools run on MSX-DOS 2 (verified on 2.20) as well as on Nextor. Earlier versions could not start on MSX-DOS 2, where the top of memory is 512 bytes lower.
- Running from MM: MUBPLAY, MUCPLAY, MUC2MUB and MUCEDIT start directly from a file manager such as MM (Multi Mente). Put `.MUB<TAB>MUBPLAY $C` and `.MUC<TAB>MUCPLAY $C` in `MMRET.DAT`. MUCOMSXE.COM is not needed and was removed from the package on 2026-11-19 (if your `MMRET.DAT` names MUCOMSXE, change it to the two lines above). After an error message the program waits at `Press any key to return.` before going back.
- `#CarrierCorrection` was not applied when a MUC was played directly (MUCPLAY, Play in MUCEDIT); fixed.
- MUBPLAY and MUCPLAY no longer play about 20% fast on some 60 Hz MSX1 machines (for example the Sony HB-10).
- On a 512 KiB mapper, Play after compiling in MUCEDIT, or MUBPLAY afterwards, no longer fails with "Not enough mapper memory to start." (64 KiB that was not used is no longer requested at start).

### Known limits (2026-11-18)

- When a voice file with an 8.3 name cannot be opened, `Warning: voice not found:` is shown and the compile continues without those voices (it is not an error).
- The source limit of a MUC in the MSX chip extension grammar is 14,976 bytes (a re-measurement of the "about 14,900 bytes" in the v1.5-Stable notes). Beyond it: code 9.
- MUC2MUB and MUCPLAY take the song as a bare file name, without a path; change to the song's folder first. MUBPLAY accepts a path.
- Starting `MUC2MUB.COM` itself from MM needs two key presses at the end (the program's wait and MM's own).

### 日本語

- PCM同梱オプション: コンパイル時に`#pcm`のファイルをMUBに入れるかどうかを選びます。MUC2MUBは`/P`、MUCPLAYは`/MUB 名前 /P`、MUCEDITは書き出し時の`Include the PCM file in the MUB? (Y/N)`に`Y`。**オプションがなければMUBにPCMを入れません**（以前の版は常に入れていました）。従来どおり1ファイルにするには`/P`を使ってください。`/P`で作ったMUBは以前の版の出力と同じです。
- PCMが入っていないMUBの演奏: MUBPLAYはMUBと同じフォルダーで`#pcm`ファイルを探して読みます。なければ`PCM file not found:`とファイル名、`Playing without PCM.`を表示し、PCMなしで演奏します。
- `#pcm`の規則: Kパート（ADPCM）に音符がある曲には`#pcm`タグが必要です（なければ新しいエラー20「K part needs a #pcm tag」）。`#pcm`のあとに名前を書かなければ`MUCOMPCM.BIN`を使い、そのファイルがなければエラー19です。`#pcm`タグのない曲では`MUCOMPCM.BIN`を探さず、以前の`Warning: PCM not found`の警告はなくなりました。`#pcm`にはフォルダーを付けず、ファイル名だけを書きます。
- タグのファイル名は8.3のみ（2026-11-19）: `#pcm`と`#voice`には8.3形式のファイル名だけを書けます（主名8文字まで、拡張子3文字まで）。それより長い名前や`?`・`*`を含む名前は、新しいエラー21「Name not 8.3」となり、コンパイルしません。以前の版は長い`#voice`名を先頭8文字に切り詰めて開いていました。長い名前を使っていた曲は、タグと実際のファイル名を8.3に変えてください。MUBPLAYも、MUBの`#pcm`の名前が8.3形式でなければそのファイルを探さず、PCMなしで演奏します。入力MUCの名前とタグの名前に`~`を使えます（`LONGSO~1.MUC`）。
- MSX-DOS 2対応: 4ツールがNextorだけでなくMSX-DOS 2（2.20で確認）でも動作します。以前の版は、メモリーの上端が512バイト低いMSX-DOS 2では起動できませんでした。
- MMからの直接起動: MUBPLAY・MUCPLAY・MUC2MUB・MUCEDITを、MM（Multi Mente）などのファイル管理ソフトから直接起動できます。`MMRET.DAT`に`.MUB<タブ>MUBPLAY $C`、`.MUC<タブ>MUCPLAY $C`を入れてください。MUCOMSXE.COMは不要なため、2026-11-19にパッケージから外しました（`MMRET.DAT`にMUCOMSXEを書いている場合は、上の2行に変えてください）。エラーの文言で終了したときは`Press any key to return.`でキーを待ってから戻ります。
- MUCを直接演奏するとき（MUCPLAY、MUCEDITの演奏）に`#CarrierCorrection`が適用されなかった問題を直しました。
- 一部の60Hz MSX1（例: Sony HB-10）でMUBPLAY・MUCPLAYが約20%速く演奏する問題を直しました。
- 512KiBマッパーで、MUCEDITでコンパイルしたあとの演奏やMUBPLAYが「Not enough mapper memory to start.」で起動できなかった問題を直しました（起動時に使わない64KiBを要求しなくなりました）。

### 既知の制限 (2026-11-18)

- 8.3の名前の音色ファイルを開けないときは、`Warning: voice not found:`の警告のあと、音色なしでコンパイルを続けます（エラーではありません）。
- MSXチップ拡張文法のMUCのソースの上限は14,976バイトです（v1.5-Stableの案内の「約14,900バイト」を測り直した値）。超えるとcode 9です。
- MUC2MUBとMUCPLAYは、曲ファイルをパスなしの名前だけで受け取ります。別のドライブ・フォルダーの曲は、そのフォルダーへ移動して実行してください。MUBPLAYはパスを受け取ります。
- MMから`MUC2MUB.COM`自体を起動すると、終了時にキーを2回押します（プログラムの待ちとMMの待ち）。

## MucoMSX v1.5-Stable — v1.0-Stable(2026-10-16 배포) 이후 변경 (2026-11-15 빌드까지)

- MUCVOICE 제거: 툴체인 ZIP은 MUCEDIT·MUCPLAY·MUC2MUB·MUBPLAY 네 도구를 담습니다. FM 음색, SCC/SCC+ 파형, ADPCM PCM 뱅크 편집은 [MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)가 맡습니다(FM·SCC·PCM 뱅크 읽기·저장, FM 음색·SCC 파형·PCM 편집기). 기본 데이터 FMVOICE.DAT·SCCVOICE.DAT·INIT.TFI는 그대로 들어 있습니다. 순서와 화면은 문서 ZIP의 MUCPlayground 편집 가이드(`shared/docs/MUCPLAYGROUND.md`)와 [공식 사용 설명서](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/Manual/?lang=ko#banks)를 보세요.
- 실행 파일 구성: MUC2MUB·MUCPLAY·MUBPLAY는 같은 빌드의 COM과 MXR을 함께 설치합니다. MXR은 현재 폴더, 프로그램 폴더, `PATH` 순서로 찾습니다.
- MUBPLAY·MUCPLAY의 VGM 출력(`/V`)을 없앴습니다(2026-10-30). `/V`는 무시합니다.
- One Chip MSX: 네 도구가 카트리지 슬롯 3.58MHz, CPU 8.06MHz로 실행하고 종료 때 되돌립니다.
- 메모리: 내장·외장 매퍼 중 빈 메모리가 더 많은 매퍼를 골라 씁니다.
- MSX2 이상과 turbo R에서는 연주 전에 곡의 앞부분을 미리 계산해 두고 연주합니다. MSX1에서는 미리 계산 없이 직접 출력 방식으로 연주합니다.
- 네이티브 MSX 악보(msPb0103~0109)도 `/L<n>`으로 정해진 횟수 뒤에 끝납니다. 반복은 채널마다 셉니다.
- MUBPLAY: PCM이 내장되지 않은 MUB는 `#pcm` 태그의 파일을 MUB와 같은 폴더에서 읽습니다. 파일이 없으면 ADPCM만 무음입니다.
- MUCPLAY·MUCEDIT·MUC2MUB: `#pcm`에 적힌 파일이 없으면 컴파일하지 않고 오류 19를 냅니다. `#pcm`이 없고 `MUCOMPCM.BIN`도 없는 곡은 경고 뒤 ADPCM 없이 연주합니다.
- PCM이 없는 곡에서 앞 곡의 PCM이 울리던 문제, OPNA `!`에서 채널 끝 표시가 빠지던 문제, `#sccvoice`와 제목·OPNA 파트가 함께 있는 곡의 컴파일이 끝나지 않던 문제, turbo R에서 MUCPLAY가 일부 msPb0102 곡을 시작하지 못하던 문제를 고쳤습니다.
- OPNA 문법 OPLL 파트의 첫 음이 늦게 들리던 문제, SSG·SCC 타이 음에서 LFO가 다시 시작되던 문제를 고쳤습니다.
- SCC 파형(`#sccvoice` 파일·인라인 파형)을 쓰는 일부 곡이 메모리가 있는데도 "Mapper unavailable" 오류로 실패하거나 컴파일이 끝나지 않던 문제를 고쳤습니다(예: `MSX_All_Chips`, City pop demo, ARG011).
- 컴파일 중 Ctrl-STOP을 눌러도 정상 프롬프트나 MUCEDIT로 돌아옵니다. MUCEDIT에서 Ç·ü·é 같은 문자와 CP932 문자를 입력할 수 있고, `MEDSAVE.BAK`·`MEDSAVE.$$$`가 남아 있으면 이름을 바꾸라고 알려 줍니다. 줄바꿈 없이 1,023바이트를 넘는 줄은 code 17, `#pcm`의 빈 값은 경고로 처리합니다.
- 복귀 명령으로 되도는 네이티브 곡도 `/L<n>` 뒤에 끝납니다.
- 실행기 MUCOMSXE.COM (2026-11-15에 넣었고 2026-11-19에 뺌): MM(Multi Mente) 같은 파일 관리자에서 `.MUC`·`.MUB`를 MUCPLAY·MUBPLAY로 여는 실행기였습니다. 지금은 도구가 MM에서 바로 실행되므로 패키지와 문서에서 뺐습니다. 위 "2026-11-18 업데이트"의 "MM에서 바로 실행"을 보세요.
- MSX1 지원 (2026-11-15): MUBPLAY·MUCPLAY·MUC2MUB는 MSX1에서도 동작합니다(MSX-DOS2 또는 Nextor와 512KiB 이상 매퍼 필요). 60Hz MSX1에서 SCC를 쓰는 곡이 "An exception occurred."로 바로 끝나던 문제를 고쳤습니다. MUCEDIT는 80컬럼 화면이 필요해 MSX2 이상에서 동작하며, MSX1에서는 "MUCEDIT: MSX2 required."를 보여 주고 바로 끝납니다.
- 40컬럼 메시지 (2026-11-15): DOS 프롬프트에 나오는 메시지를 한 줄 36자 이하로 다듬어, MSX1의 40컬럼 화면에서도 줄이 넘치지 않습니다. 그래서 일부 오류·경고 문구가 짧아졌습니다(예: `Error: not enough mapper memory.`, `Bad channel prefix (use A-K+space)`).

### 알려진 제한

- MSX 칩 확장 문법(`SCCA`~`SCCE`·`MSXx`·`PSGS` 행, `?` 명령)을 쓰는 MUC는 원본을 입력 창 하나로 읽습니다. 실측 한도는 주석을 포함해 약 14,900바이트이고, 넘으면 원인과 다른 code 9 "Command not valid for this channel"이 납니다. 주석을 줄이세요.
- 매크로 호출 중첩은 8단까지입니다(넘으면 code 16).
- 3.58MHz Z80에서 처리량이 많은 곡은 재생이 늦어질 수 있습니다. Panasonic 고속 Z80이나 turbo R을 권합니다.
- turbo R에서 긴 곡은 시간축이 약 0.35% 늦게 누적됩니다(원인 조사 중).
- MUCPLAY에 경로를 붙인 MUC 인자(`MUCPLAY C:\SONGS\SONG.MUC`)는 실패할 수 있습니다. 곡 폴더로 이동해 실행하세요.

### English

- MUCVOICE removed: the toolchain ZIP contains the four tools MUCEDIT, MUCPLAY, MUC2MUB and MUBPLAY. Edit FM voices, SCC/SCC+ waves and ADPCM PCM banks in [MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) (FM/SCC/PCM banks that read and save the files, plus FM voice, SCC wave and PCM editors). The starter data FMVOICE.DAT, SCCVOICE.DAT and INIT.TFI are still included. See the MUCPlayground editing guide (`shared/docs/MUCPLAYGROUND.en.md` in the documentation ZIP) and the [official user's guide](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/Manual/?lang=en#banks).
- Package: install each COM with the MXR of the same build for MUC2MUB, MUCPLAY and MUBPLAY. The MXR is looked up in the current folder, the program folder, then `PATH`.
- VGM output (`/V`) was removed from MUBPLAY and MUCPLAY (2026-10-30); `/V` is ignored.
- One Chip MSX: all four tools run with the cartridge slots at 3.58 MHz and the CPU at 8.06 MHz, restored at exit.
- Memory: the mapper (internal or external) with more free memory is used.
- On MSX2 or later and turbo R, the start of the song is computed ahead before playback. On an MSX1 the song plays with direct output, without computing ahead.
- Native MSX scores (msPb0103–0109) now end after `/L<n>` passes; repeats are counted per channel.
- MUBPLAY: a MUB without embedded PCM loads the file named by its `#pcm` tag from the MUB's folder; without it only the ADPCM part is silent.
- MUCPLAY/MUCEDIT/MUC2MUB: a missing `#pcm` file stops compilation with error 19; a song without `#pcm` and without `MUCOMPCM.BIN` plays without ADPCM after a warning.
- Fixed: a PCM-less song playing the previous song's PCM; the missing channel end after OPNA `!`; compilation never finishing for songs with `#sccvoice`, a title and OPNA parts; MUCPLAY failing to start some msPb0102 songs on turbo R; the late first note of OPLL parts written in OPNA syntax; LFO restarting on tied SSG/SCC notes.
- Fixed songs that use SCC waves (a `#sccvoice` file or inline waves) failing with "Mapper unavailable" although memory was free, or never finishing compilation (for example `MSX_All_Chips`, the City pop demo, ARG011).
- Ctrl-STOP during compilation now returns to the prompt or to MUCEDIT. MUCEDIT accepts characters such as Ç, ü, é and CP932 text, and asks you to rename a leftover `MEDSAVE.BAK` or `MEDSAVE.$$$`. A line longer than 1,023 bytes without a line break gives code 17; an empty `#pcm` value is a warning.
- Native songs that loop through a return command also end after `/L<n>`.
- Launcher MUCOMSXE.COM (added on 2026-11-15, removed on 2026-11-19): it opened `.MUC` and `.MUB` files with MUCPLAY and MUBPLAY from file managers such as MM (Multi Mente). The tools now start directly from MM, so the launcher and its manual are no longer in the packages. See "Running from MM" in the 2026-11-18 update above.
- MSX1 support (2026-11-15): MUBPLAY, MUCPLAY and MUC2MUB also run on an MSX1 (MSX-DOS2 or Nextor and at least 512 KiB of mapper RAM). Songs that use SCC no longer end at once with "An exception occurred." on a 60 Hz MSX1. MUCEDIT needs an 80-column screen and runs on an MSX2 or later; on an MSX1 it shows "MUCEDIT: MSX2 required." and ends at once.
- 40-column messages (2026-11-15): messages at the DOS prompt fit in 36 characters per line, so they no longer wrap on the 40-column screen of an MSX1. Some error and warning texts became shorter (for example `Error: not enough mapper memory.` and `Bad channel prefix (use A-K+space)`).

### Known limits

- A MUC that uses the MSX chip extension syntax (`SCCA`–`SCCE`, `MSXx`, `PSGS` rows, `?` commands) is read in one input window. The measured limit is about 14,900 bytes including comments; a larger source fails with code 9 "Command not valid for this channel", which does not name the cause. Shorten the comments.
- Macro calls nest at most 8 deep (deeper gives code 16).
- On a 3.58 MHz Z80, songs with heavy processing loads can fall behind. A Panasonic fast Z80 or a turbo R is recommended.
- On turbo R, long songs drift about 0.35% late (under investigation).
- A MUC argument with a path (`MUCPLAY C:\SONGS\SONG.MUC`) can fail. Change to the song's folder first.

### 日本語

- MUCVOICE削除：ツールチェーンZIPはMUCEDIT・MUCPLAY・MUC2MUB・MUBPLAYの4ツールです。FM音色、SCC/SCC+波形、ADPCMのPCMバンクの編集は[MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)で行います（FM・SCC・PCMバンクの読み込み・保存、FM音色・SCC波形・PCMエディター）。初期データFMVOICE.DAT・SCCVOICE.DAT・INIT.TFIは引き続き同梱します。手順と画面は文書ZIPのMUCPlayground編集ガイド（`shared/docs/MUCPLAYGROUND.ja.md`）と[公式ユーザーガイド](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/Manual/?lang=ja#banks)を参照してください。
- 構成：MUC2MUB・MUCPLAY・MUBPLAYは同じビルドのCOMとMXRを一緒に置きます。MXRは現在のフォルダー、プログラムのフォルダー、`PATH`の順に探します。
- MUBPLAY・MUCPLAYのVGM出力（`/V`）を削除しました（2026-10-30）。`/V`は無視します。
- One Chip MSX：4ツールともカートリッジスロット3.58MHz、CPU 8.06MHzで動作し、終了時に戻します。
- メモリー：内蔵・外付けマッパーのうち空きメモリーの多い方を使います。
- MSX2以降とturbo Rでは、演奏前に曲の冒頭を先に計算してから演奏します。MSX1では先の計算をせず、直接出力方式で演奏します。
- ネイティブMSX楽譜（msPb0103〜0109）も`/L<n>`の回数で終わります。繰り返しはチャンネルごとに数えます。
- MUBPLAY：PCMを内蔵しないMUBは、`#pcm`タグのファイルをMUBと同じフォルダーから読みます。ファイルがなければADPCMだけ無音です。
- MUCPLAY・MUCEDIT・MUC2MUB：`#pcm`のファイルがないとコンパイルせずエラー19を出します。`#pcm`がなく`MUCOMPCM.BIN`もない曲は警告のあとADPCMなしで演奏します。
- 修正：PCMのない曲で前の曲のPCMが鳴る問題、OPNAの`!`でチャンネル終端が抜ける問題、`#sccvoice`とタイトル・OPNAパートを含む曲のコンパイルが終わらない問題、turbo RでMUCPLAYが一部のmsPb0102曲を開始できない問題、OPNA文法のOPLLパートの最初の音が遅れる問題、SSG・SCCのタイでLFOがやり直される問題。
- SCC波形（`#sccvoice`ファイル・インライン波形）を使う一部の曲が、メモリに空きがあるのに"Mapper unavailable"で失敗したり、コンパイルが終わらなかったりする問題を修正しました（例: `MSX_All_Chips`、City pop demo、ARG011）。
- コンパイル中にCtrl-STOPを押しても、プロンプトやMUCEDITへ正常に戻ります。MUCEDITでÇ・ü・éなどの文字とCP932文字を入力でき、`MEDSAVE.BAK`・`MEDSAVE.$$$`が残っていると名前の変更を促します。改行なしで1,023バイトを超える行はcode 17、`#pcm`の空の値は警告になります。
- 戻り命令で繰り返すネイティブ曲も`/L<n>`のあとに終わります。
- 起動ツールMUCOMSXE.COM（2026-11-15に追加、2026-11-19に削除）：MM（Multi Mente）などのファイル管理ソフトから`.MUC`・`.MUB`をMUCPLAY・MUBPLAYで開くツールでした。現在はツールをMMから直接起動できるため、パッケージと文書から外しました。上の「2026-11-18の更新」の「MMからの直接起動」を参照してください。
- MSX1対応（2026-11-15）：MUBPLAY・MUCPLAY・MUC2MUBはMSX1でも動作します（MSX-DOS2またはNextorと512KiB以上のマッパーが必要）。60HzのMSX1でSCCを使う曲が「An exception occurred.」ですぐに終了する問題を直しました。MUCEDITは80桁画面が必要なためMSX2以上で動作し、MSX1では「MUCEDIT: MSX2 required.」を表示してすぐに終了します。
- 40桁メッセージ（2026-11-15）：DOSプロンプトに出るメッセージを1行36文字以内に整え、MSX1の40桁画面でも行があふれないようにしました。そのため一部のエラー・警告の文言が短くなりました（例：`Error: not enough mapper memory.`、`Bad channel prefix (use A-K+space)`）。

### 既知の制限

- MSXチップ拡張文法（`SCCA`〜`SCCE`・`MSXx`・`PSGS`行、`?`命令）を使うMUCは、原文を入力1窓で読みます。実測の上限はコメント込みで約14,900バイトで、超えると原因と異なるcode 9 "Command not valid for this channel"になります。コメントを減らしてください。
- マクロ呼び出しのネストは8段までです（超えるとcode 16）。
- 3.58MHz Z80에서 처리량이 많은 곡은 재생이 늦어질 수 있습니다. Panasonic 고속 Z80이나 turbo R을 권합니다.
- turbo Rでは長い曲の時間軸が約0.35%遅れて累積します（原因調査中）。
- MUCPLAYにパス付きのMUC引数（`MUCPLAY C:\SONGS\SONG.MUC`）を渡すと失敗することがあります。曲のフォルダに移動して実行してください。

## Z80 재생 처리 최적화 (2026-10-28)

MUCPLAY와 MUBPLAY의 반복 카운터 조회·갱신, 작은 악보의 반복값 읽기,
FM 음색 전송과 확장 기능의 비활성 상태 처리를 개선했습니다. 음악 DATA를
수정하거나 음원 쓰기를 생략하지 않으며, 기존 MUC/MUB 문법과 MSX·OPNA
혼합 경로를 유지합니다. 96KiB DATA 상한과 mapper 할당 수는 그대로입니다.
부하가 집중되는 악보에는 처리시간 초과가 여전히 남을 수 있습니다.

MUCPLAY and MUBPLAY now reduce repeat-state lookup/update work, small-score
repeat reads, FM instrument dispatch and inactive extension processing. Music
DATA remains immutable and chip writes retain their order and values. Existing
syntax, MSX/OPNA mixed playback, the 96KiB DATA limit and mapper allocations
remain unchanged. Dense scores can still exceed a playback tick's time budget.

MUCPLAYとMUBPLAYの反復カウンター参照・更新、小さな楽譜の反復値読み出し、
FM音色転送、未使用の拡張機能の処理を改善しました。音楽DATAを書き換えず、
音源への書き込みの順序と値を維持します。既存構文、MSX・OPNA混合演奏、
96KiBのDATA上限、mapper割り当て数は変更していません。処理が集中する楽譜では
演奏tickの時間超過が残る場合があります。

## 현재 MSX 확장과 실행 조건

PSG·SCC/SCC+·OPLL 채널에는 기능 이름을 나타내는 `?` 두 글자 명령을 사용합니다.
기존 한 글자 `?`·`@` 별칭과 OPNA 문법은 유지합니다. 음고·음색 표 선택,
효과 프로그램의 유지·중지·재시작, MSX 전역 페이드와 `?WG` 공유 게이트 연동은
[한국어 제어 가이드](SCC_CONTROL.md),
[English guide](SCC_CONTROL.en.md),
[日本語ガイド](SCC_CONTROL.ja.md)와 문서 ZIP의 `docs/MSX_MML_*.TXT`에 설명되어 있습니다.

MUC2MUB·MUCPLAY·MUBPLAY는 같은 빌드의 COM과 MXR을 함께 설치합니다.
음악 DATA 상한은 현재 96KiB(98,304바이트)입니다. 기본 OPNA A..K와 MSX 채널의
동시 연주를 지원하며, compact MSX와 OPNA 다중 페이지·확장 FM3 디렉터리의
혼합은 지원하지 않습니다. 해당 조합은 컴파일 오류로 중단되며 일반 OPNA 다중
페이지 악보는 기존 경로를 사용합니다. 높은 처리량의 곡은 일반 Z80에서 순간
지연이 남을 수 있습니다. 이 배포물에 시험용 준비 실행 캐시는 포함되지 않습니다.

SCC 출력 준비와 짧은 음표 길이 처리를 개선하고, PN6 효과 처리 뒤 다른 곡을
초기화할 때 보조 코드와 임시 변수가 겹치던 문제를 수정했습니다.
음고·음색 표를 사용하는 PN6 곡에서 일반 음표와 `?EP3` 엔벌로프를 함께 쓰면
종료되지 않을 수 있던 호출 오류도 수정했습니다. 기존 MUC/MUB 문법은 바뀌지 않습니다.
MXR 로더가 DOS `PATH` 항목 앞뒤의 공백·탭을 처리하도록 수정했습니다.
하위 악보 폴더에서 PATH로 실행할 때 모듈을 찾지 못하던 문제를 해결합니다.
같은 tick 안에서 SCC 파형 슬롯을 재사용할 때는 중간 전송 후 Page1 매핑과
프레임 상태를 보존합니다. PN6 곡의 파형 불일치·재생 정지를 수정했습니다.

Current native MSX commands use two-letter `?` names; existing one-letter `?`/`@`
aliases and OPNA syntax remain supported. Install each COM with its matching MXR.
Music DATA is limited to 96KiB (98,304 bytes). Basic OPNA A..K can play with MSX
channels. Compact MSX cannot be combined with OPNA multipage/extended FM3
directories; compile such OPNA scores through their existing standalone path.
Heavy scores can still exceed a normal Z80 playback tick. Experimental prepared
execution caches are not included. SCC output preparation, short note durations,
and PN6-to-other-score helper memory ownership have been corrected.
Fixed a wrong envelope call that could prevent PN6 songs using ordinary notes
and `?EP3` from ending. Existing MUC/MUB syntax is unchanged.
The MXR loader now trims spaces/tabs around DOS PATH components, fixing module
lookup when tools are launched through PATH from a song directory.
Mid-tick SCC wave-slot reuse now preserves Page1 mapping and frame ownership
after committing queued writes, fixing wrong waveforms or stalled PN6 playback.

MSX拡張は機能名を表す2文字の`?`命令を使い、旧1文字の`?`/`@`別名とOPNA構文を
維持します。COMと対応する同一ビルドのMXRを一緒に導入してください。音楽DATAの
上限は96KiB（98,304バイト）です。基本OPNA A..KとMSXは併用できますが、compact
MSXとOPNA複数ページ・拡張FM3ディレクトリーの混在はコンパイルエラーになります。
通常のOPNA複数ページ楽譜は従来の単独経路を使用します。負荷の高い曲では通常Z80の
処理時間超過が残ります。試験用の事前実行キャッシュは同梱していません。SCC出力準備・
短い音長処理と、PN6演奏後の別楽譜初期化で補助コードと一時変数が重なる問題を修正しました。
PN6楽譜で通常音符と`?EP3`を併用すると演奏が終了しない場合がある呼び出し不具合も
修正しました。既存のMUC/MUB構文は変更していません。
MXRローダーはDOS PATH各項目の前後の空白・タブを除去します。楽譜フォルダーから
PATH経由で起動するとモジュールが見つからない問題を修正しました。
同一tick内でSCC波形スロットを再使用する際、中間転送後もPage1のマッピングと
フレーム状態を保持し、PN6の波形不一致や再生停止を修正しました。

## v0.81-beta 이후 추가·수정

- 반복 뒤의 타이·길이 연장에서 음악 DATA를 잘못 덮어쓰던 결함과 255클록 분할을 수정했습니다. 중괄호 뒤의 포르타멘토 길이·점음표·`%클록` 지정도 지원합니다. 영향 받은 MUB는 원본 MUC에서 다시 컴파일하세요.
- SCC/SCC+ SSG 확장: `#SSGExtend On/Off`, `@I0..9`, `@W0..255`, `peL,R`. D/E/F의 톤을 SCC/SCC+로 근사하며 노이즈·하드웨어 엔벌로프는 MAKOTO를 사용합니다.
- msPb0101: SSG 확장과 네이티브 혼합을 식별합니다. 기존 MUB8·muPb·msPb0100도 지원합니다.
- 일반 SCC 지원: SCC+ 우선 자동 탐색 후 일반 SCC로 대체합니다. 공통 SCC VGM 출력을 지원합니다.
- `#PCMInvert On/Off`: K의 상대 옥타브 방향을 컴파일 단계에서 변경합니다. PCM 바이트를 변환하지 않습니다.
- 컴파일 최적화: 빈 페이지 검색 생략, 활성 행 검색 범위 축소, 매크로 색인·복사와 청크 저장 개선. 최소 512KiB 매퍼 조건은 유지합니다.
- 리듬 수정: `#OPNA1RhythmMute`가 음악 DATA를 비우던 결함과 MUCPLAY/MUCEDIT 세션의 마스크 복원을 수정했습니다. 영향 받은 MUB는 원본에서 다시 컴파일하세요.
- MUCVOICE v0.5beta: Screen 2 FM·SCC/SCC+ 음색 편집, DAT/TFI/MUC/VGM 입출력, 기본 프리셋과 건반 미리 듣기를 제공합니다. 10-16 배포에서는 기존 네 도구와 같은 툴체인 ZIP에 포함되었으며, 2026-11 버전에서 제거되어 MUCPlayground로 대체되었습니다.

## 기존 기능

v0.81-beta는 일반 다중 페이지, 120KiB 음악 DATA, FM3 독립 슬롯, 확장 매크로·분기·vm3 생략, 리듬 자동 팬, MIDI식/ADPCM 포르타멘토와 음정 LFO를 포함합니다. MSX-MUSIC·내부 PSG·msPb0100, 연주 CPU 자동 가속과 `/N`도 포함합니다.

## CPU 가속 사용법

MUBPLAY는 지원 하드웨어에서 **연주 중에** 자동 가속합니다. 2026-11-20부터 MUCPLAY는 적재·컴파일을 포함해 실행하는 동안 내내, MUC2MUB는 시작부터 종료까지, MUCEDIT은 편집하는 동안 자동 가속합니다. 지원 Panasonic MSX2+는 5.37MHz Z80, turbo R은 Z80에서 들어온 경우 R800 ROM을 선택합니다. 이미 사용 중인 R800 모드는 유지하며 정상 종료·사용자 중단·처리 가능한 오류 후에는 원래 CPU 모드로 돌아갑니다.

```dos
MUCPLAY SONG.MUC /N
MUCPLAY /PLAY /N
MUBPLAY SONG.MUB /N
```

`/N`(MUCPLAY·MUBPLAY)은 자동 전환을 끄고 현재 CPU 모드를 유지합니다. R800을 Z80으로 강제 바꾸는 옵션은 아닙니다. MUC2MUB와 MUCEDIT에는 끄는 옵션이 없습니다. 이미 빠른 상태(`TURBO`를 먼저 실행했거나 R800으로 부팅)에서는 아무것도 바꾸지 않고, 종료할 때도 그대로 둡니다.

## 용량과 호환성

MUC 입력은 65,536바이트, MUCEDIT는 정규화 후 60,000바이트, 음악 DATA는 구조·음색을 포함해 98,304바이트입니다. 페이지 스트림은 OPNA 59,546바이트, 네이티브 MSX 59,106바이트입니다. MUB 헤더·태그·PCM은 별도입니다.

512KiB는 모든 최대 크기 문서와 세션의 동시 유지 보장이 아닙니다. 큰 세션 때문에 새 문서 적재에 필요한 여유가 부족하면 작업을 저장하고 세션을 해제하거나 정상 종료하세요. 여러 페이지는 물리 채널을 공유합니다. 중첩 파트 분기, 추가 OPNA/OPNB/OPM, `@M`, `PCn`, `#@pcm`의 WAV 변환은 미지원입니다.

SCC/PSG/YM2413는 근사 변환이며 PC 가상 SSG나 YM2608과 음향적으로 동일하지 않습니다. CPU 가속도 모든 고부하 곡의 틱 처리 시간을 보장하지 않습니다.

## English

Fixed repeat-ending ties/length extensions that could overwrite music DATA, corrected 255-clock note splitting, and added trailing brace-portamento lengths, dots and `%clocks`. Recompile affected MUBs from their original MUC files.

New since v0.81: SCC/SCC+ SSG/msPb0101, PCMInvert, compiler optimizations, rhythm-mute/session fixes and MUCVOICE v0.5beta. MUCVOICE was included with the four original tools in the 10-16 toolchain ZIP and has been removed in the 2026-11 version in favour of MUCPlayground; complete multilingual manuals are in the separate documentation ZIP. Native MSX targets and playback CPU acceleration were already included in v0.81. Recompile affected rhythm-mute MUBs; replacing a player cannot recover missing DATA.

Automatic acceleration covers playback in MUBPLAY and, since 2026-11-20, the whole run of MUCPLAY (loading and compiling included), MUC2MUB from start to exit, and MUCEDIT while editing. `/N` (MUCPLAY, MUBPLAY) keeps the current CPU; it does not force Z80. A machine that is already fast is left as it is. Editor/source/DATA limits are 60,000 / 65,536 / 98,304 bytes. 512KiB does not guarantee every simultaneous maximum-size session. Read the [update guide](RELEASE_UPDATE_261013.en.md) for compatibility and safe replacement.

## 日本語

反復後のタイ・音長延長による音楽DATAの上書きと255クロックの分割を修正しました。波括弧後のポルタメント音長・付点・`%クロック`指定にも対応します。影響を受けたMUBは元のMUCから再コンパイルしてください。

v0.81後の追加はSCC/SCC+ SSG/msPb0101、PCMInvert、コンパイル最適化、リズム/セッション修正、MUCVOICE v0.5betaです。MUCVOICEは10-16配布では従来の4ツールと同じツールチェーンZIPに含まれていましたが、2026-11版で削除し、MUCPlaygroundに置き換えました。完全な多言語マニュアルは別の文書ZIPに収録されています。MSX対象・演奏CPU高速化はv0.81にも収録済みです。影響を受けた旧MUBは再コンパイルしてください。

自動高速化はMUBPLAYでは演奏中、2026-11-20からMUCPLAYでは読み込み・コンパイルを含む実行中ずっと、MUC2MUBでは起動から終了まで、MUCEDITでは編集中に働きます。`/N`(MUCPLAY・MUBPLAY)は現在CPUを維持します。すでに高速な状態の機械はそのままにします。編集60,000・入力65,536・音楽DATA98,304バイトが上限です。512KiBは最大サイズの同時保持保証ではありません。[更新ガイド](RELEASE_UPDATE_261013.ja.md)で互換性・交換手順を確認してください。
