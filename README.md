<div align="center">

<img src="html/Mucomsx_middle.png" alt="MUCOMSX" width="720">

# MUCOMSX

**MUCOM88 for MSX** — an MML music toolchain for MAKOTO (YM2608), MSX PSG, MSX-MUSIC and SCC/SCC+

Compose in MML · Compile on the MSX itself · Play on real hardware · Export MUB

[**▶ MUCPlayground**](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) ·
[News](#-update-news--업데이트-소식--更新情報) ·
[Demos](#-see-it-working--시연-영상--デモ動画) ·
[Tools](#-the-toolchain--구성-도구--ツール構成) ·
[Scope players](#-mucscope--mubscope--눈으로-보는-음악--音楽を目で楽しむ) ·
[Quick start](#-quick-start--빠른-시작--クイックスタート) ·
[Documentation](#-documentation--문서--ドキュメント) ·
[Wiki](https://github.com/ToughkidDev/MUCOMSX/wiki) ·
[Downloads](#-downloads--다운로드--ダウンロード) ·
[Issues](#-questions--issues--문의와-제보--質問と報告) ·
[Project site](https://toughkiddev.github.io/MUCOMSX/)

</div>

> ### ♪ [MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) `NEW`
> **Write MUC (MML) in your browser and hear it right away — nothing to install.**
> 브라우저에서 MUC를 쓰고 바로 듣기 · ブラウザでMUCを書いてすぐに試聴
>
> FM · SSG · rhythm · ADPCM · MSX-MUSIC · PSG · SCC/SCC+ — MDPlayer4Mac channel view, .MUB / .VGM export ·
> **[Open MUCPlayground ▶](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)**

---

## 📰 Update News / 업데이트 소식 / 更新情報

| Date | | |
|---|---|---|
| **2026-12-24** | `RELEASE` | [MucoMSX v1.6.1-Stable fixes muted PSG tones, improves initial FM timing and prevents corrupt MUBs when mixed OPNA and MSX data exceed the size limit.](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1) |
| **2026-12-21** | `RELEASE` | [MucoMSX v1.6.0-Stable released — playback with available chips, corrected shuffle and portamento, faster Z80 playback and 53 rebuilt MUBs. Both scope players now require MSX2 or later.](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.0) **NEW** |
| **2026-12-12** | `RELEASE` | [MucoMSX v1.5.3-Stable released — up to 96 FM voices per song, `@255` is an error, faster LFO on MSX PSG rows, repeats wait for parts without `L`, tags kept in packed-format MUBs, MUBScope drops keys pressed while a song loads](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.3-stable) |
| **2026-12-01** | `RELEASE` | [MucoMSX v1.5.1-Stable released — fixes after v1.5-Stable: MSX-MUSIC ties and vibrato across a block, PSG notes left between songs, a compile error when a macro is called before the first extension command, and the channel display of MUBScope and MUCScope](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.1-Stable) |
| 2026-11-26 | `TOOLS` | [After v1.5-Stable (in v1.5.1-Stable): MSX-MUSIC ties and vibrato across a block play at the written pitch; MUBScope and MUCScope show the sounding pitch and put FM + PSG, MSX-MUSIC + SSG and SCC + SSG on one page](shared/docs/RELEASE_NOTES.md) |
| **2026-11-22** | `RELEASE` | [MucoMSX v1.5-Stable released — MUCVIEW, MSX1 support, direct start from MM, COM + MXR tools, sample songs in the ZIP, MUCPlayground replaces MUCVOICE](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5-Stable) |
| 2026-11-22 | `TOOLS` | [v1.5 used the Makoto timer on MSX1 and required Makoto for playback. `/L<n>` and scope ONCE count a pass when every looping part has come round](shared/docs/RELEASE_NOTES.md) |
| 2026-11-21 | `TOOLS` | [MUCVIEW — a read-only MUC viewer that compiles, plays and exports through MUCPLAY](MUCView/readme.md) |
| 2026-11-19 | `TOOLS` | [MSX-DOS 2 support, direct start from MM (MUCOMSXE removed), `#pcm` embedded only on request, 8.3 names in `#pcm` / `#voice`](shared/docs/RELEASE_NOTES.md) |
| 2026-11-14 | `DOCS` | [Toolchain documents updated: MUCVOICE removed, MUCPlayground is the official voice / wave / PCM editor, MucoMSX chip extension guide](shared/docs/RELEASE_NOTES.md) |
| 2026-11-10 | `WEB` | [MUCPlayground follows MDPlayer4Mac v0.3.0: MUC compiles and plays as MucoMSX does](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) |
| 2026-10-27 | `WEB` | [MUCPlayground follows MDPlayer4Mac v0.2.6 and offers chip extension templates in New](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) |
| 2026-10-27 | `WEB` | [MUCPlayground plays the MucoMSX chip extension commands (MDPlayer4Mac v0.2.5) and adds their manual](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) |
| 2026-10-19 | `WEB` | [MUCPlayground — write MUC in the browser and hear it right away](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) |
| 2026-10-15 | `RELEASE` | [MucoMSX v1.0-Stable released — SCC/SCC+ SSG extension, PCMInvert, rhythm/session fixes and MUCVOICE v0.5beta](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.0-stable) |

[All news →](NEWS.md)

---

## 🌐 About / 프로젝트 소개 / 概要

### Latest features / 최신 기능 / 最新機能

**[MucoMSX v1.6.1-Stable](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1)** (2026-12-24) — For mixed OPNA and MSX extension scores, compilation stops with error 18 before saving if DATA reaches 16,384 bytes. Any existing MUB is preserved. Fixed PSG mixer initialization that muted tones in some songs. Notes are less likely to start too close together when FM voice setup and key-ons coincide on the first tick.

Playback continues with the available sound chips. You can hear built-in PSG parts without Makoto. Missing chips trigger a warning and their parts advance silently. On MSX1, the DOS players use the Timer B output queue when Makoto and enough free mapper space are available. Without Makoto they use VBlank, so several short notes can fall in one video frame.

**Updating from v1.5.3** — Replace the matching COM and MXR files together. MUCEDIT and MUCVIEW use the new MUCPLAY. Recompile songs that use shuffle (`s`) with ties (`&`), extra lengths (`^`) or portamento (`{ }`), or a tie immediately after a slide. A shuffled length outside 1–255 ticks now gives error 1 (`Invalid parameter`).

**v1.6.1 변경점** — OPNA와 MSX 확장 파트를 함께 쓰는 곡은 내부 DATA가 16,384바이트 이상이면 저장 전에 오류 18로 중단합니다. 이전 MUB는 보존됩니다. 일부 곡에서 PSG 톤이 들리지 않던 믹서 초기화 문제를 수정했습니다. 첫 틱에 FM 음색 설정과 키온이 몰릴 때 발음 간격이 짧아지는 현상도 줄였습니다. Makoto 없이도 내장 PSG 파트를 들을 수 있습니다. 감지되지 않은 칩은 경고를 표시하고 해당 파트만 무음으로 진행합니다. MSX1에서는 MUC2MUB·MUCPLAY·MUBPLAY를 사용하세요. 두 스코프는 MSX2 이상이 필요합니다. 셔플과 이음·길이 연장·포르타멘토를 함께 쓰거나 슬라이드 직후 음을 이은 곡은 다시 컴파일하세요.

**v1.6.1 の変更点** — OPNA と MSX 拡張パートを併用する曲で内部 DATA が 16,384 バイト以上になると、保存前にエラー 18 で停止します。既存の MUB は保持されます。 一部の曲で PSG のトーンが鳴らなくなるミキサーの初期化処理を修正しました。最初のティックに FM 音色設定とキーオンが集中した際に発音間隔が短くなる現象も軽減しました。 Makoto がなくても内蔵 PSG のパートを聴けます。検出できなかった音源は警告を表示し、そのパートを無音で進めます。MSX1 では MUC2MUB・MUCPLAY・MUBPLAY をお使いください。両スコープは MSX2 以上が必要です。シャッフルとタイ・音長の延長・ポルタメントを併用した曲や、スライド直後にタイを使った曲は再コンパイルしてください。

MUCOMSX supports **60,000-byte editing**, **64KiB MUC input**, **96KiB (98,304-byte) music DATA** and the **512KiB mapper minimum**.

**MucoMSX v1.5.3-Stable** (2026-12-12) raised the limit to 96 FM voices per song. For MUBs with 33 or more voices, use v1.5.3-Stable or later.

**MucoMSX v1.5.1-Stable** (2026-12-01), a maintenance update of v1.5-Stable: MSX-MUSIC ties and vibrato across a block play at the written pitch, a stopped song leaves no notes on the PSG, songs that call a macro before their first extension command compile, and MUBScope and MUCScope show the sounding pitch with the channels in use on one page.

**MucoMSX v1.5-Stable** (2026-11-22), since v1.0-Stable: the MUCVIEW viewer, sample songs in the toolchain ZIP, MSX-DOS 2 as well as Nextor, direct start from file managers such as MM, MUBPLAY, MUCPLAY and MUC2MUB on MSX1, DOS messages that fit 40 columns, each of MUC2MUB, MUCPLAY and MUBPLAY is a small COM plus a matching `.MXR` module, VGM output was removed (2026-10-30), One Chip MSX support, songs start from a prepared queue on MSX2 and turbo R, native MSX scores end after `/L<n>` passes, and many compiler and player fixes. **MUCVOICE has been removed; FM voices, SCC/SCC+ waves and ADPCM PCM banks are edited in [MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)**, the toolchain's official browser editor.

- v1.6.1-Stable update guide · [한국어](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ko) · [English](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224) · [日本語](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ja) · [Release page](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1)
- v1.5.3-Stable update guide (downloads, what changed since v1.5.1-Stable, first installation, how to update): [release page](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.3-stable) (한국어 · English · 日本語)
- v1.5.1-Stable update guide (downloads, what changed since v1.5-Stable, how to update): [release page](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5.1-Stable) (한국어 · English · 日本語)
- v1.5-Stable update guide (downloads, what changed, how to update): [release page](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.5-Stable) (한국어 · English · 日本語)
- [Release notes and known limits](shared/docs/RELEASE_NOTES.md) (한국어 · English · 日本語)
- MUCPlayground editing guide (FM voices, SCC waves, PCM): [한국어](shared/docs/MUCPLAYGROUND.md) · [English](shared/docs/MUCPLAYGROUND.en.md) · [日本語](shared/docs/MUCPLAYGROUND.ja.md) · [MUCPlayground user's guide](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/Manual/)
- MucoMSX chip extension commands (SCC/SCC+, OPLL, PSG): [MucoMSXExtension](MucoMSXExtension/readme.md) · [한국어](MucoMSXExtension/readme.ko.md) · [日本語](MucoMSXExtension/readme.ja.md)
- Single-YM2608 mucomDotNET extensions: [한국어 확장 명령](MucomDotNetExtension/MUCOMDOTNET_EXTENSIONS.md) · [English extension guide](MucomDotNetExtension/MUCOMDOTNET_EXTENSIONS.en.md) · [日本語拡張ガイド](MucomDotNetExtension/MUCOMDOTNET_EXTENSIONS.ja.md) · [Usage limits / 사용 제한 / 使用制限](shared/docs/RELEASE_NOTES.md)

**MUCOMSX** brings **MUCOM88** — the FM music production toolchain Yuzo Koshiro (古代祐三) developed for the YM2203 and YM2608 (Sound Board II) of the NEC PC-8801mkIISR and later — to the MSX. It targets the **MAKOTO Cartridge**, the YM2608 cartridge released for MSX.

What makes MUCOMSX different from a port of the editor alone: **the whole cycle runs on the MSX.** You write MML, compile it, hear it, and export the result without ever leaving the machine. No cross-assembler on a PC, no shuttling files back and forth.

<table>
<tr>
<td width="33%" valign="top">

**한국어**

**MUCOMSX**는 코시로 유조(古代祐三)가 직접 개발한, NEC PC-8801mkⅡSR 이후에 탑재된 YM2203 및 YM2608(사운드 보드Ⅱ)을 대상으로 하는 악곡 제작용 툴인 **MUCOM88** 프로젝트를 MSX용으로 개발한 프로젝트입니다. MSX로 출시된 YM2608 카트리지인 **MAKOTO Cartridge**에 대응합니다.

편집·컴파일·연주·내보내기까지 전 과정을 MSX 실기에서 처리합니다. 동작은 실기 및 에뮬레이터 상을 상정하고 있습니다.

</td>
<td width="33%" valign="top">

**日本語**

**MUCOMSX**は、古代祐三が自ら開発した、NEC PC-8801mkⅡSR以降に搭載されたYM2203及びYM2608(サウンドボードⅡ)を対象とする楽曲制作用ツールである**MUCOM88**プロジェクトをMSX用に開発したプロジェクトです。MSX向けに発売されたYM2608カートリッジである**MAKOTO Cartridge**に対応しています。

編集・コンパイル・演奏・書き出しまでの全工程をMSX実機上で完結できます。動作は実機、及びエミュレータ上を想定しております。

</td>
<td width="33%" valign="top">

**English**

**MUCOMSX** is a project that brings the **MUCOM88** project — a music production tool originally developed by Yuzo Koshiro for the YM2203 and YM2608 (Sound Board II) chips on the NEC PC-8801mkIISR and later models — to the MSX platform. It supports the **MAKOTO Cartridge**, a YM2608 cartridge released for the MSX.

Editing, compiling, playback and export all run on the MSX itself. The tools are intended to run on real hardware or emulators.

</td>
</tr>
</table>

---

## 🎬 See it working / 시연 영상 / デモ動画

<table>
<tr>
<td width="50%" align="center">

[![MUCEdit demo](https://img.youtube.com/vi/Wq0RhtrQlBE/hqdefault.jpg)](https://www.youtube.com/watch?v=Wq0RhtrQlBE)

**[MUCEdit — editing and compiling on the MSX](https://www.youtube.com/watch?v=Wq0RhtrQlBE)**

MUCEdit 시연 · MUCEdit デモ

</td>
<td width="50%" align="center">

[![MUBPlay demo](https://img.youtube.com/vi/jpkDOpuv0Ig/hqdefault.jpg)](https://www.youtube.com/watch?v=jpkDOpuv0Ig)

**[MUBPlay — playing a finished MUB](https://www.youtube.com/watch?v=jpkDOpuv0Ig)**

MUBPlay 시연 · MUBPlay デモ

</td>
</tr>
</table>

---

## 🎧 Try it in your browser / 브라우저에서 바로 / ブラウザですぐに

**[MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/)** is an editor where you type MUC (MML) and hear it at once — nothing to install. It runs MDPlayer4Mac's compiler and chip emulation in the browser: YM2608 FM, SSG, rhythm and ADPCM, plus MSX-MUSIC, PSG and SCC/SCC+. The editor colours MML, suggests commands as you type and checks the song while you write, can be split to show two places of a long song, shows every channel as its own oscilloscope with a level bar, and opens an MML guide (MUCOM88, the mucomDotNET extensions and the MucoMSX chip extension commands) beside the text; while a song plays, each part's current command lights up, or MDPlayer4Mac's channel view shows every chip channel. **New** starts from a commented template: OPNA and every MSX chip (MSX-MUSIC, PSG, the five SCC parts) together, or one written with the MucoMSX chip extension commands (all MSX chips, OPNA with MSX parts, SCC, PSG, MSX-MUSIC). Ready-made [templates](Samples/Muc/Templates) (basics, one per sound chip, drum libraries, genre songs waiting for a melody, a city pop demo on every chip; commented in English and Japanese) and every song in the samples folder are one click away, your song saves as `.MUC`, `.MUB` or `.VGM`, and **Share** makes a link that opens the song, voice and PCM files included, ready to play. Drag a `.MUC`, `.MUB`, `.VGM` or `.VGZ` from your computer onto it to play it.

### ➡️ [**Open MUCPlayground**](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) · [How it works](MUCPlayground/readme.md)

<table>
<tr>
<td width="33%" valign="top">

**한국어**

MUC(MML)를 입력하고 바로 들어볼 수 있는 웹 에디터입니다. 설치할 것이 없습니다. 오류는 줄 번호와 함께 표시되고, 저장소의 샘플 곡을 그대로 불러와 고쳐 볼 수 있습니다.

</td>
<td width="33%" valign="top">

**日本語**

MUC（MML）を書いてすぐに試聴できるWebエディタです。インストールは不要です。エラーは行番号付きで表示され、リポジトリのサンプル曲をそのまま読み込んで編集できます。

</td>
<td width="33%" valign="top">

**English**

Errors are listed with their line numbers, and the repository's sample songs load straight into the editor. Save your song as a Shift-JIS `.MUC` to take it to the MSX.

</td>
</tr>
</table>

---

## 🧰 The toolchain / 구성 도구 / ツール構成

Five programs cover the MSX side of the workflow; file managers such as MM start them directly (`MMRET.DAT`: `.MUB<Tab>MUBPLAY $C`, `.MUC<Tab>MUCPLAY $C`). Each has its own manual in Korean, Japanese and English. Voices, SCC waves and PCM banks are edited in MUCPlayground. MUC2MUB, MUCPLAY and MUBPLAY run on an MSX1 or later; MUCEDIT and MUCVIEW need an MSX2 or later.

| Program | Role | Manual |
|---|---|---|
| **`MUCEDIT.COM`** | Full-screen MML **editor** for the MSX. 80-column, VS Code-style keys, block select, undo/redo, search. Calls MUCPLAY to compile, play and export without leaving the editor. | [KO](MUCEdit/MUCEdit.md) · [JA](MUCEdit/MUCEditJ.md) · [EN](MUCEdit/MUCEditE.md) |
| **`MUCVIEW.COM`** | Read-only MUC **viewer** (introduced 2026-11-21). Opens a `.MUC` on the 80-column screen with search and a file list, and calls MUCPLAY from its F1 menu to compile, play and export the song. No editing and no state file: nothing is written to disk but the exported `.MUB`. MSX2 or later. | [KO](MUCView/MUCView.md) · [JA](MUCView/MUCViewJ.md) · [EN](MUCView/MUCViewE.md) |
| **`MUCPLAY.COM`** | **Compiler and player.** Compiles `.MUC` and plays it, or keeps a song resident in memory so you can recompile and replay without reloading. Exports `.MUB`. | [KO](MUCPlay/MUCPlay.md) · [JA](MUCPlay/MUCPlayJ.md) · [EN](MUCPlay/MUCPlayE.md) |
| **`MUC2MUB.COM`** | **Batch compiler.** One command, one `.MUC` in, one `.MUB` out — no session, no playback, no sound hardware needed. Takes sources up to 64 KiB, returns a DOS exit code, and saves through a temporary file. File close, rename and backup deletion failures have distinct messages. | [KO](MUC2MUB/Muc2Mub.md) · [JA](MUC2MUB/Muc2MubJ.md) · [EN](MUC2MUB/Muc2MubE.md) |
| **`MUBPLAY.COM`** | Standalone **player** for finished `.MUB` files. Repeat control and load testing. | [KO](MUBPlay/MUBPlay.md) · [JA](MUBPlay/MUBPlayJ.md) · [EN](MUBPlay/MUBPlayE.md) |
| **MUCPlayground** (web) | **FM voice, SCC/SCC+ wave and ADPCM PCM-bank editor** in the browser; replaces MUCVOICE. FM/SCC/PCM banks read and save `#voice`, `#sccvoice` and `#pcm` files; PCM banks can be built from WAV. | [Open](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) · [User's guide](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/Manual/) · Guide [KO](shared/docs/MUCPLAYGROUND.md) · [JA](shared/docs/MUCPLAYGROUND.ja.md) · [EN](shared/docs/MUCPLAYGROUND.en.md) |

MUC2MUB, MUCPLAY and MUBPLAY are each a small `.COM` plus a `.MXR` module from the same build; keep each pair together. MUCPLAY and MUC2MUB share the same compiler, so they accept the same MML and report the same error codes. Which one you reach for depends on what you want back.

| If you want to… | Use | Why |
|---|---|---|
| Write and revise a song, hearing each change | **MUCEDIT** (+ MUCPLAY) | Edit, compile and play without leaving the editor |
| Read a song you received and hear it, without an editor | **MUCVIEW** (+ MUCPLAY) | Opens the source read-only; compile, play and export from the F1 menu |
| Hear a `.MUC` once, right now | **MUCPLAY** | `MUCPLAY SONG.MUC` compiles and plays in one step |
| Iterate from the DOS prompt and export | **MUCPLAY** session | `/LOAD` → `/COMPILE` → `/PLAY` → `/MUB` |
| Convert a whole album unattended | **MUC2MUB** | One song per run, driven by a `.BAT`; exit codes to check |
| Compile a source too large for the editor | **MUC2MUB** | Accepts up to 65,536 bytes; the editor holds 60,000 normalized bytes |
| Compile on a machine with no Makoto | **MUC2MUB** | Compiling needs no sound device |
| Just listen to a finished `.MUB` | **MUBPLAY** | No compiler involved |
| Edit FM voices, SCC/SCC+ waves or PCM banks | **MUCPlayground** | Browser editors with instant audition; save the files and copy them to the MSX |

### File formats

| Extension | What it is | How to play it |
|---|---|---|
| **`.MUC`** | MML source text. Human-readable and editable. | `MUCPLAY SONG.MUC` — compiles internally, then plays |
| **`.MUB`** | Compiled song data. Carries voices, tags and PCM as needed. | `MUBPLAY SONG.MUB` |
| **`.VGM`** | A log of chip commands and timing. Not an audio recording. The MSX tools no longer write it (since 2026-10-30); MUCPlayground can save one. | `VGMPLAY SONG.VGM`, in a YM2608-capable player |

> **MUB and VGM** — A MUB compiled by MUC2MUB stores the score for the player to perform. A VGM records timed register writes. The [experimental stream formats](docs/README.md) also use the `.MUB` extension and have separate playback requirements.

---

## 📺 MUCScope & MUBScope / 눈으로 보는 음악 / 音楽を目で楽しむ

Both scope players require MSX2 or later. A standard 3.58 MHz Z80 shows the file browser only. Panasonic fast mode (5.37 MHz), turbo R (R800) and OCM (8.06 MHz) also show channel and spectrum views on SCREEN 2.

<table>
<tr>
<td width="50%" valign="top">

### MUCScope

*MUC source → compile → visual playback*

Select a `.MUC` source and let the built-in compiler turn it into music on the MSX. Browse for another song while compiling; replay the current compiled song without compiling again. For listening to your MML collection, not editing it.

```text
MUCSCOPE
```

[![MUCScope demo](https://img.youtube.com/vi/CJvW9Itukdw/hqdefault.jpg)](https://www.youtube.com/watch?v=CJvW9Itukdw)

**[MUCScope — compile and play a MUC with visuals](https://www.youtube.com/watch?v=CJvW9Itukdw)**

</td>
<td width="50%" valign="top">

### MUBScope

*Compiled MUB → visual playback*

Play finished `.MUB` files without compiling. Supports MUB8 and supported muPb/msPb songs, reading voices and embedded PCM from the MUB itself. A graphical way to browse and enjoy a compiled music collection.

```text
MUBSCOPE
```

[![MUBScope demo](https://img.youtube.com/vi/Xk4awiKuZGc/hqdefault.jpg)](https://www.youtube.com/watch?v=Xk4awiKuZGc)

**[MUBScope — visual music player demo](https://www.youtube.com/watch?v=Xk4awiKuZGc)**

</td>
</tr>
</table>

**Full display** — See channel keyboards, note names, levels, chip pages and SCC waveforms. `Tab` switches between channel and spectrum views; `C` switches sound-chip pages. The spectrum is estimated from playback data, not an audio FFT. Browse drives and folders with `F`, select with the arrows and `Return`, and adjust master or sound-group volume with `V`. ONCE, LOOP and RANDOM modes, pause, fade-out and playback-speed controls make album listening easy. Choose from 40 channel-view skins, 40 spectrum skins and six toolbar styles (`Shift`+`F5` or `Ctrl`+`L`).

> **Installation** — MSX2 or later, MSX-DOS 2 or Nextor and a RAM mapper (512 KiB or more recommended). Install each scope from its own ZIP. Keep the matching COM, BIN and MXR files and the full `SKINS` folder together. [MUCScope guide](MUCScope/MUCScope_User_Guide_EN.md) · [MUBScope guide](MUBScope/MUBScope_User_Guide_EN.md)

Demanding songs can still slow down on a standard Z80. The scopes show `NOT DETECTED` for missing chips a song needs. They check keys first, play music next and skip screen updates under load. Moving the cursor or paging with `+` and `-` keeps music playing. Changing folders, drives or full-screen views briefly pauses playback and discards keys pressed during the switch. A manually paused song stays paused. `/N` disables automatic acceleration on supported Panasonic and turbo R machines. OCM keeps its full display even with `/N`.

<details>
<summary>한국어 / 日本語</summary>

**한국어** — **MUCScope**: `.MUC` 소스를 선택하면 MSX에서 직접 컴파일한 뒤 시각화 화면과 함께 연주합니다. 컴파일 중에도 다음 곡을 탐색할 수 있고, 같은 곡을 다시 들을 때는 컴파일 결과를 재사용합니다. MML 편집은 MUCEDIT를 사용하세요. **MUBScope**: 완성된 `.MUB` 파일을 컴파일 없이 바로 연주합니다. MUB8과 지원 범위의 muPb/msPb 곡을 재생하며, 음색과 내장 PCM은 MUB에서 읽습니다.

**전체 화면** — 채널별 건반·음이름·레벨과 칩별 화면, SCC 파형을 보여줍니다. `Tab`으로 채널/스펙트럼 화면을, `C`로 사운드 칩 화면을 전환합니다. 스펙트럼은 연주 데이터로 추정하며 실제 오디오 FFT 분석은 아닙니다. `F`로 드라이브와 폴더를 탐색하고 방향키와 `Return`으로 곡을 선택합니다. `V`로 전체·음원 그룹별 음량을 조절합니다. ONCE·LOOP·RANDOM, 일시정지, 페이드아웃과 재생 속도 조절을 지원합니다. 채널 화면 40종, 스펙트럼 화면 40종의 스킨과 툴바 6종을 제공합니다(`Shift`+`F5` 또는 `Ctrl`+`L`).

**설치 환경** — MSX2 이상, MSX-DOS 2 또는 Nextor와 RAM 매퍼가 필요합니다. 512 KiB 이상을 권장합니다. 두 스코프는 별도 ZIP으로 배포합니다. 각 ZIP에 들어 있는 COM·BIN·MXR 파일과 `SKINS` 폴더 전체를 함께 설치하세요. [MUCScope 설명서](MUCScope/MUCScope_User_Guide_KO.md) · [MUBScope 설명서](MUBScope/MUBScope_User_Guide_KO.md)

일반 Z80에서는 부하가 큰 곡이 느려질 수 있습니다. 곡에 필요한 칩이 없으면 `NOT DETECTED`가 표시됩니다. 일반 Z80(3.58 MHz)은 파일 브라우저만 표시합니다. 키 입력, 연주, 화면 갱신 순으로 처리하고 부하가 크면 화면 갱신을 건너뜁니다. 커서 이동과 `+`·`-` 페이지 이동 중에는 연주를 계속합니다. 폴더·드라이브·전체 화면 보기를 바꾸는 동안에는 연주를 잠시 멈추고 그 사이에 누른 키를 버립니다. 사용자가 일시정지한 곡은 계속 멈춰 있습니다. 지원 Panasonic 기종과 turbo R에서는 `/N`으로 자동 가속을 끕니다. OCM은 `/N`에서도 전체 화면을 유지합니다.

**日本語** — **MUCScope**: `.MUC` ソースを選ぶと、MSX上でコンパイルして視覚表示とともに演奏します。コンパイル中も次の曲を探せます。同じ曲の再生にはコンパイル済みデータを再利用します。MMLの編集にはMUCEDITをお使いください。**MUBScope**: 完成した `.MUB` をコンパイルなしで演奏します。MUB8と対応範囲内のmuPb/msPb楽曲を再生し、音色と内蔵PCMはMUBから読み込みます。

**全画面表示** — チャンネル別の鍵盤・音名・レベル、音源別ページ、SCC波形を表示します。`Tab`でチャンネル／スペクトラム表示、`C`で音源ページを切り替えます。スペクトラムは演奏データからの推定で、音声のFFT解析ではありません。`F`でドライブやフォルダーを開き、方向キーと`Return`で選曲。`V`で全体・音源グループ別の音量を調整できます。ONCE・LOOP・RANDOM、一時停止、フェードアウト、再生速度の変更に対応します。チャンネル表示40種、スペクトラム表示40種のスキンと、6種類のツールバーを用意（`Shift`+`F5`または`Ctrl`+`L`）。

**動作環境** — MSX2 以上、MSX-DOS 2 または Nextor と RAM マッパーが必要です。512 KiB 以上を推奨します。各スコープは別々の ZIP で配布します。同じ ZIP の COM・BIN・MXR と `SKINS` フォルダー全体を一緒に配置してください。[MUCScope 説明書](MUCScope/MUCScope_User_Guide_JA.md) · [MUBScope 説明書](MUBScope/MUBScope_User_Guide_JA.md)

通常の Z80 では負荷の高い曲で演奏が遅れる場合があります。曲に必要な音源がない場合は `NOT DETECTED` と表示します。通常の Z80（3.58 MHz）ではファイルブラウザーだけを表示します。キー入力、演奏、画面更新の順に処理し、高負荷時は描画を省きます。カーソル移動や `+`・`-` によるページ送りでは演奏を続けます。フォルダー、ドライブ、全画面表示の切り替え中は演奏を一時停止し、その間の入力を破棄します。手動で一時停止した曲は停止したままです。対応する Panasonic 機と turbo R の自動加速は `/N` で解除できます。OCM は `/N` でも全画面表示です。

</details>

---

## 🔁 How a song moves through the tools

There are two routes from source to song: an **interactive** one you work in, and a **batch** one you script.

```text
   ┌─────────────┐
   │  SONG.MUC   │   MML source — write it in MUCEDIT, or any text editor
   └──┬───────┬──┘
      │       │
      │       └──────────────────────────────┐
      │                                      │  MUC2MUB SONG.MUC
      │  MUCPLAY /LOAD → /COMPILE            │  (one shot, no session,
      │  (or F1→2 inside MUCEDIT)            │   no sound hardware)
      ▼                                      │
   ┌─────────────┐                           │
   │   session   │  compiled song, resident  │
   └──┬───┬───┬──┘  in mapper RAM            │
      │   │                                  │
  /PLAY  /MUB              (F1→3, F1→4)      │
      │   │                                  │
      ▼   ▼                                  ▼
   listen  SONG.MUB                      SONG.MUB
              └────────────┬─────────────────┘
                           ▼
                  MUBPLAY SONG.MUB
```

The single most useful thing to understand about the interactive route: **saving, compiling and playing are three different actions.** Saving updates the `.MUC` on disk. Compiling turns what is *currently in memory* into playback data. Playing performs the most recent compile. Edit and press play without compiling in between, and you will hear the old version.

The batch route has no such state. MUC2MUB always reads the `.MUC` **as saved on disk** — so if the editor still holds unsaved changes, it will not see them.

---

## 🖥 Requirements / 동작 환경 / 動作環境

The table below describes the core toolchain environment. For the scope players (MSX2 or later), see [MUCScope & MUBScope](#-mucscope--mubscope--눈으로-보는-음악--音楽を目で楽しむ) above.

| | |
|---|---|
| **Machine** | MSX1 or later for MUC2MUB, MUCPLAY and MUBPLAY. MSX2 or later with an 80-column screen for MUCEDIT and MUCVIEW. MSX2+ recommended. Turbo R and One Chip MSX are supported. |
| **OS** | MSX-DOS 2, or Nextor providing the same functionality |
| **Memory** | At least **512 KiB mapper RAM**, with enough free segments; not a guarantee that every large retained session fits |
| **Sound** | MAKOTO (YM2608) plays OPNA parts. The built-in PSG, MSX-MUSIC and SCC/SCC+ play their own parts. Playback advances in silence if none of the requested chips are detected. MUC2MUB needs no sound device. |
| **Storage** | A writable disk or storage device — compiling uses temporary files |

> Installed RAM and *usable free* RAM are not the same thing — DOS, resident programs and any song session you are holding all consume memory. A build for **Neotron-B (YM2610B)** is in preparation and is a separate executable; do not mix it with the MAKOTO build.

---

## 🚀 Quick start / 빠른 시작 / クイックスタート

### Just listen to a song

```text
CD SONG
MUCPLAY SONG.MUC
```

Press any character key or `Esc` to stop.

MUCPLAY and MUBPLAY return DOS code `0` after normal completion or a key stop. A missing chip alone also returns `0`. File, format, compilation and playback startup errors return `1`. Pressing stop during `Buffer` cancels playback before the first note.

### Edit, hear, repeat

```text
MUCEDIT SONG.MUC
```

Then, inside the editor: `F1` `2` to compile → read the result → `F1` `3` to play. Like what you hear? `Ctrl+S` to save. You do **not** have to save before compiling — MUCEDIT compiles the buffer in memory.

### Work from DOS and export

```text
MUCPLAY /LOAD SONG.MUC      ← read the source into memory
MUCPLAY /COMPILE            ← compile it (nothing is written to disk yet)
MUCPLAY /PLAY               ← listen
MUCPLAY /MUB SONG.MUB       ← export compiled song data
MUCPLAY /RELEASE            ← free the session when you are done
```

Edited the `.MUC` in another editor? Run `/LOAD` again — `/COMPILE` alone recompiles the copy already in memory.

### Convert without playing — one song, or a whole album

```text
MUC2MUB SONG.MUC              ← writes SONG.MUB
MUC2MUB SONG.MUC TEST.MUB     ← or name the output yourself
MUC2MUB SONG.MUC /P           ← include the PCM bank if used
```

For a whole album, let DOS drive it. Put this in `BUILD.BAT`:

```text
@ECHO OFF
MUC2MUB SONG01.MUC
MUC2MUB SONG02.MUC
MUC2MUB SONG03.MUC
```

MUC2MUB returns `0` on success and `1` on failure, so a shell can check each song. It does **not** stop the batch by itself when one song fails — and a `.MUB` left over from an earlier run will still be sitting there, so never count files to decide whether a batch succeeded.

Add `/P` to embed the bank named by `#pcm`. Otherwise, keep that file with the MUB. Use DOS 8.3 names for `#voice` and `#pcm`. On a save error, preserve any existing MUB, `M2MTEMP.$$$` and `M2MBACK.$$$` before retrying. A backup deletion error means the new MUB has already been installed.

---

## 🎹 MML at a glance

Start an OPNA part with its uppercase channel letter in column one, followed by a space or tab. A leading space disables the line.

| Channel | Sound source |
|---|---|
| `A` `B` `C` | FM 1–3 |
| `D` `E` `F` | **SSG** 1–3 |
| `G` | Rhythm |
| `H` `I` `J` | FM 4–6 |
| `K` | ADPCM / PCM |

FM is **not** a continuous run from A to F — `D`, `E`, `F` are SSG, and FM continues at `H`.

```muc
#mucom88 1.7
#title First Steps
#composer ToughkidCST

D T120 C128 o4 l8 v10 q0 cdef gab>c4 r4
E C128 o3 l4 v8 c r g r c r g r
F C128 o2 l2 v7 c g c g
```

The example uses OPNA SSG (`D E F`). To play it on the built-in MSX PSG without Makoto, use `MSXD`, `MSXE` and `MSXF` for the three part names. See [MSX channels](shared/docs/MSX_TARGETS.en.md).

Case matters: `c` is a note but `C` sets the base clock; `t225` is a raw Timer-B value while `T120` is BPM. The editor manual covers the full syntax, error codes and warnings.

### Two gotchas worth knowing up front

**`/L` counts passes through the loop.** The player checks all looping parts and waits for parts without a loop point to finish.

| Command | Result |
|---|---|
| `MUCPLAY SONG.MUC /L5` | play 5 times, then stop |
| `MUBPLAY SONG.MUB /L5` | play 5 times, then stop |
| `MUBPLAY SONG.MUB /L0` | loop until a key is pressed |

**Source, editor, page and total DATA limits are separate.** These are the current extended-build limits; adding RAM does not automatically raise them.

| Limit | Value | Applies to |
|---|---|---|
| Editing buffer | **60,000 bytes** | MUCEDIT document after newline normalization; four 16 KiB banks |
| Source file | **65,536 bytes (64 KiB)** | MUC2MUB / MUCPLAY input, including comments, tags and line endings |
| One page stream | **59,546 bytes OPNA / 59,106 bytes native MSX** | Per-page limit, separate from the total DATA limit |
| Compiled music DATA | **98,304 bytes (96 KiB)** | Notes, structural data and FM voices together |
| Final `.MUB` | May exceed 96 KiB | Header + DATA + tags + PCM; format, loader and available-memory limits still apply |

A 40 KiB source is within the editor's size limit. A source within 64 KiB can still exceed a page or total DATA limit after macro expansion. The compiler selects the format from the score. It can use MUB8, muPb0100 for OPNA extensions, or msPb for native MSX parts and SCC extensions. Packed scores include msPb0109 (MSX) and msPb010A (mixed). Compact MSX scores cannot combine with OPNA multipage or extended FM3 directories. See the [MSX MML reference](docs/MSX_MML_EN.TXT). A–K each support pages 0–9, sharing one physical YM2608. A 512 KiB mapper is the minimum configuration, not a promise that every large song fits while other sessions remain resident.

**Stream MUBs** use separate formats. Open [`#opl4` streams](docs/OPL4_STREAM_MUB.TXT) in MUCPlayground. The [`#mucomsx` stream specification](docs/MUCOMSX_STREAM_MUB.TXT) describes a draft. The v1.6.1 MSX players do not play these streams.

---

## 📚 Documentation / 문서 / ドキュメント

[Sample songs and bank files](Samples/README.md) · [Extension guides](shared/docs/README.md) · [MSX MML and stream formats](docs/README.md)

The [extension guides (KO)](shared/docs/MUCOMDOTNET_EXTENSIONS.md), [EN](shared/docs/MUCOMDOTNET_EXTENSIONS.en.md), [JA](shared/docs/MUCOMDOTNET_EXTENSIONS.ja.md) cover FM3, pages, macros, volume, SSG envelopes, rhythm, MIDI-style portamento and ADPCM effects. The [MucoMSX chip extension guide](MucoMSXExtension/readme.md) covers SCC/SCC+, OPLL and PSG commands. [Release notes](shared/docs/RELEASE_NOTES.md) list the changes since v1.0-Stable and the known limits.

| Tool | 한국어 | 日本語 | English |
|---|---|---|---|
| MUCEdit — editor | [MUCEdit.md](MUCEdit/MUCEdit.md) | [MUCEditJ.md](MUCEdit/MUCEditJ.md) | [MUCEditE.md](MUCEdit/MUCEditE.md) |
| MUCView — viewer | [MUCView.md](MUCView/MUCView.md) | [MUCViewJ.md](MUCView/MUCViewJ.md) | [MUCViewE.md](MUCView/MUCViewE.md) |
| MUCPlay — compiler & player | [MUCPlay.md](MUCPlay/MUCPlay.md) | [MUCPlayJ.md](MUCPlay/MUCPlayJ.md) | [MUCPlayE.md](MUCPlay/MUCPlayE.md) |
| MUC2MUB — batch compiler | [Muc2Mub.md](MUC2MUB/Muc2Mub.md) | [Muc2MubJ.md](MUC2MUB/Muc2MubJ.md) | [Muc2MubE.md](MUC2MUB/Muc2MubE.md) |
| MUBPlay — MUB player | [MUBPlay.md](MUBPlay/MUBPlay.md) | [MUBPlayJ.md](MUBPlay/MUBPlayJ.md) | [MUBPlayE.md](MUBPlay/MUBPlayE.md) |
| [MUCScope](MUCScope/readme.md) — scope player | [MUCScope KO](MUCScope/MUCScope_User_Guide_KO.md) | [MUCScope JA](MUCScope/MUCScope_User_Guide_JA.md) | [MUCScope EN](MUCScope/MUCScope_User_Guide_EN.md) |
| [MUBScope](MUBScope/readme.md) — scope player | [MUBScope KO](MUBScope/MUBScope_User_Guide_KO.md) | [MUBScope JA](MUBScope/MUBScope_User_Guide_JA.md) | [MUBScope EN](MUBScope/MUBScope_User_Guide_EN.md) |
| MUCPlayground — voice, SCC wave and PCM editing | [MUCPLAYGROUND.md](shared/docs/MUCPLAYGROUND.md) | [MUCPLAYGROUND.ja.md](shared/docs/MUCPLAYGROUND.ja.md) | [MUCPLAYGROUND.en.md](shared/docs/MUCPLAYGROUND.en.md) |
| MucoMSX chip extensions (SCC/SCC+, OPLL, PSG) | [readme.ko.md](MucoMSXExtension/readme.ko.md) | [readme.ja.md](MucoMSXExtension/readme.ja.md) | [readme.md](MucoMSXExtension/readme.md) |
| Native MSX targets | [MSX_TARGETS.md](shared/docs/MSX_TARGETS.md) | [MSX_TARGETS.ja.md](shared/docs/MSX_TARGETS.ja.md) | [MSX_TARGETS.en.md](shared/docs/MSX_TARGETS.en.md) |
| SCC control | [SCC_CONTROL.md](shared/docs/SCC_CONTROL.md) | [SCC_CONTROL.ja.md](shared/docs/SCC_CONTROL.ja.md) | [SCC_CONTROL.en.md](shared/docs/SCC_CONTROL.en.md) |
| MSX MML reference (text) | [MSX_MML_KO.TXT](docs/MSX_MML_KO.TXT) | [MSX_MML_JA.TXT](docs/MSX_MML_JA.TXT) | [MSX_MML_EN.TXT](docs/MSX_MML_EN.TXT) |

**Where to start.** The MUCEdit manual is the broadest introduction — the editor, MML syntax, compile errors, source warnings and troubleshooting. The MUC2MUB manual covers batch conversion, filename and memory rules, and safe saving and recovery. No MD5 calculation or verification is required or provided.

---

## 📖 Wiki — writing the music / 음악 만들기 / 音楽づくり

The manuals above describe **the tools**. The wiki describes **the music** — how
MUCOM88 MML is actually written, and how the voices, rhythm patterns and PCM banks
a song depends on are prepared. FM voices, SCC/SCC+ waves and PCM banks (including
WAV conversion) are edited in MUCPlayground in a web browser.

### ➡️ [**github.com/ToughkidDev/MUCOMSX/wiki**](https://github.com/ToughkidDev/MUCOMSX/wiki)

| Page | 한국어 | 日本語 | English |
|---|---|---|---|
| **Home** — what the wiki covers, and where to begin | [Home-ko](https://github.com/ToughkidDev/MUCOMSX/wiki/Home-ko) | [Home-ja](https://github.com/ToughkidDev/MUCOMSX/wiki/Home-ja) | [Home](https://github.com/ToughkidDev/MUCOMSX/wiki/Home) |
| **v1.6.1-Stable** — install and update | [업데이트 안내](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ko) | [更新ガイド](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ja) | [Update guide](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224) |
| **Workflow** — Windows → MSX, end to end | [Workflow-ko](https://github.com/ToughkidDev/MUCOMSX/wiki/Workflow-ko) | [Workflow-ja](https://github.com/ToughkidDev/MUCOMSX/wiki/Workflow-ja) | [Workflow](https://github.com/ToughkidDev/MUCOMSX/wiki/Workflow) |

See [mucomDotNET extensions](https://github.com/ToughkidDev/MUCOMSX/wiki/MucomDotNET-Extensions),
[limits and specs](https://github.com/ToughkidDev/MUCOMSX/wiki/Limits-and-Specs),
[native MSX targets](https://github.com/ToughkidDev/MUCOMSX/wiki/MSX-Targets),
[SSG extension](https://github.com/ToughkidDev/MUCOMSX/wiki/SSG-Extend) and
[MUCPlayground](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/).

---

## 💿 Downloads / 다운로드 / ダウンロード

**MucoMSX v1.6.1-Stable · 2026-12-24**

- [`MucoMSX_261224.zip`](https://github.com/ToughkidDev/MUCOMSX/releases/download/v1.6.1/MucoMSX_261224.zip) — Five COM files, three matching MXR modules, 53 MUC sources and 53 MUBs
- [`MucoMSX_Docs_261224.zip`](https://github.com/ToughkidDev/MUCOMSX/releases/download/v1.6.1/MucoMSX_Docs_261224.zip) — Korean, Japanese and English manuals, extension guides and offline wiki
- [`MUCSCOPE_261224.zip`](https://github.com/ToughkidDev/MUCOMSX/releases/download/v1.6.1/MUCSCOPE_261224.zip) — MUCScope for MSX2 or later, skins, 53 MUCs and 4 MUBs
- [`MUBSCOPE_261224.zip`](https://github.com/ToughkidDev/MUCOMSX/releases/download/v1.6.1/MUBSCOPE_261224.zip) — MUBScope for MSX2 or later, skins and 49 MUBs

All 53 MUBs were recompiled from the included sources using v1.6.1 `MUC2MUB /P`. Of these, 44 include PCM banks. The 49 files under `MUBs` match the MUBScope set. The other four, under `MUCs`, match MUCScope. Use `DIR` to check the DOS 8.3 names on your disk.

Keep all five COM files and the matching `MUC2MUB.MXR`, `MUCPLAY.MXR` and `MUBPLAY.MXR` in the same directory. Back up your songs and voice and PCM files before upgrading. The [release page](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1) lists SHA-256 checksums.

### ➡️ [**Download from Releases**](https://github.com/ToughkidDev/MUCOMSX/releases)

Related, from the original PC-8801 project:

* **MUCOM88 for Windows** — [ONION software](https://onitama.tv/mucom88/), runs standalone, nothing else required
* **MUCOM88 / ALPHA-DOS / VoiceEditor / SDK** — see the [official MUCOM88 site](https://www.ancient.co.jp/~mucom88/)

---

## 💬 Questions & Issues / 문의와 제보 / 質問と報告

Found a bug, hit something the manuals don't cover, or have an idea for the tools?
Please open a ticket on the repository's issue tracker.

### ➡️ [**github.com/ToughkidDev/MUCOMSX/issues**](https://github.com/ToughkidDev/MUCOMSX/issues)

Search the existing issues first — someone may have hit the same thing. Korean,
Japanese and English are all welcome.

When reporting a playback or compile problem, these details narrow it down fastest:

| | |
|---|---|
| **Which tool and build** | `MUCEDIT.COM` / `MUCVIEW.COM` / `MUCPLAY.COM` / `MUC2MUB.COM` / `MUBPLAY.COM` / MUCScope / MUBScope, and its version or the date you obtained it |
| **Machine** | Real MSX model, or emulator + machine settings; CPU mode |
| **System** | MSX-DOS2 or Nextor version, memory mapper, cartridges, storage |
| **The exact command** | The full command line you typed |
| **The song** | Filename, and if possible the `.MUC` plus its voice and PCM files |
| **What happened** | The error or warning text in full, or the section where it sounds wrong — and what you expected instead |

For **MUCPlayground**, give the browser and operating system instead of the machine, system and command; the issue tracker has a form for it.

A small file that reproduces the problem is worth more than a long description.
If you can't share the music, a minimal example with nothing sensitive in it works
just as well. Each tool's manual has a fuller checklist in its troubleshooting
chapter.

<details>
<summary>한국어 / 日本語</summary>

**한국어** — 버그를 발견하셨거나, 설명서에 없는 상황을 만나셨거나, 개선 아이디어가 있으시면 저장소의 이슈 게시판에 남겨 주세요: [github.com/ToughkidDev/MUCOMSX/issues](https://github.com/ToughkidDev/MUCOMSX/issues). 먼저 기존 이슈를 검색해 보시면 같은 문제가 이미 올라와 있을 수 있습니다. 한국어·일본어·영어 모두 환영합니다. 재생이나 컴파일 문제를 알려주실 때는 위 표의 항목 — 사용한 툴과 빌드, 기종, 시스템 구성, 입력한 명령 전체, 곡 파일, 오류 문구와 기대한 결과 — 를 함께 적어 주시면 원인을 훨씬 빨리 좁힐 수 있습니다. 긴 설명보다 문제가 재현되는 작은 파일 하나가 더 도움이 됩니다.

**日本語** — バグを見つけた、説明書に載っていない状況に遭遇した、あるいは改善のアイデアがある場合は、リポジトリのIssueへお寄せください: [github.com/ToughkidDev/MUCOMSX/issues](https://github.com/ToughkidDev/MUCOMSX/issues)。まず既存のIssueを検索してみてください。同じ問題がすでに報告されているかもしれません。韓国語・日本語・英語のいずれでも歓迎します。再生やコンパイルの問題を報告される際は、上の表の項目 — 使用したツールとビルド、機種、システム構成、入力したコマンド全体、曲のファイル、エラーの文言と期待した結果 — を併せて記載いただけると、原因をはるかに早く絞り込めます。長い説明よりも、問題が再現する小さなファイルが1つあるほうが役に立ちます。

</details>

---

## ⚖️ License / 라이선스 / ライセンス

**MUCOM88** is a collective term for an FM sound driver and music production tools that run on ALPHA-DOS — License: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
ALPHA-DOS is an operating system for the 8-bit NEC PC-8801 series — License: [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).
It enables music written in MML to be played on the built-in FM sound source and Sound Board II.

<details>
<summary>한국어 / 日本語</summary>

**한국어** — **MUCOM88**은 ALPHA-DOS 상에서 동작하는 FM 음원 드라이버와 음악 제작 툴의 총칭입니다(License: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)). (ALPHA-DOS는 8bit PC인 NEC PC-8801 시리즈 상에서 동작하는 운영체제입니다(License: [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/))). MML로 작성된 악곡을 내장 FM 음원 및 사운드 보드 II 음원 상에서 연주할 수 있습니다.

**日本語** — **MUCOM88**は、ALPHA-DOS上で動作するFM音源ドライバーと音楽製作ツールの総称です(License: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/))。(ALPHA-DOSは、8bitパソコン・NEC PC-8801シリーズ上で動作するオペレーティングシステムです(License: [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/)))。MML記述による楽曲を、内蔵FM音源、及びサウンドボードII音源上で演奏させることが可能です。

</details>

---

## 🔗 Links & Credits

* [**MUCOM88 (Copyright Yuzo Koshiro 2018)**](https://www.ancient.co.jp/~mucom88/) — the original project
* [**MUCOM88 Windows**](https://onitama.tv/mucom88/) — standalone Windows build 【ONION software】
* [**MUCOMSX project site**](https://toughkiddev.github.io/MUCOMSX/)
* [**MUCPlayground**](https://toughkiddev.github.io/MUCOMSX/MUCPlayground/) — write MUC in the browser and hear it right away ([how it works](MUCPlayground/readme.md))
* [**MUCOMSX on GitHub**](https://github.com/ToughkidDev/MUCOMSX)
* [**Issue tracker**](https://github.com/ToughkidDev/MUCOMSX/issues) — questions, bug reports and ideas

<div align="center">

MUCOMSX by **ToughkidCST**, 2026 · Built on MUCOM88 by Yuzo Koshiro

</div>
