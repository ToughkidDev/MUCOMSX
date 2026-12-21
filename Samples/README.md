# MucoMSX samples

[MucoMSX v1.6.0-Stable](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.0) · [MUC](Muc/) · [DAT](Dat/) · [MGS](MGS/) · [VGM](VGMs/)

## 한국어

저장소의 [MUC 악보](Muc/)와 [릴리즈 ZIP](https://github.com/ToughkidDev/MUCOMSX/releases/download/v1.6.0/MucoMSX_261221.zip)에 동봉된 53곡은 범위가 다릅니다. 동봉된 53곡은 모두 v1.6으로 다시 컴파일했고, PCM을 쓰는 44곡에는 뱅크를 넣었습니다. MUB 49개는 `MUBs`에, 나머지 4개는 `MUCs` 아래의 `THE_SUPER_SHINOBI_MML_msPb0102_Improved`에 있습니다.

MSX에서는 곡과 함께 쓰는 음색·PCM 파일을 같은 폴더에 두고 아래 예처럼 실행하세요. 파일 태그는 DOS 8.3 이름을 사용합니다. 파트 이름 앞의 공백을 지우면 연주가 달라질 수 있습니다. 동봉곡 `stk004` 18행의 G 파트는 앞에 공백이 있어 연주되지 않습니다. [컴파일 안내](../MUC2MUB/Muc2Mub.md)

## English

The [repository scores](Muc/) are a larger collection than the 53 songs in the v1.6 ZIP. All 53 were recompiled with v1.6. The 44 songs that use PCM include their banks. Look under `MUBs` for 49 MUBs and under `MUCs` in `THE_SUPER_SHINOBI_MML_msPb0102_Improved` for the other four.

Keep each score with its voice and PCM files. Use DOS 8.3 filenames in file tags. Preserve leading spaces before channel names. For example, the space at the start of line 18 in the bundled `stk004` leaves the G part inactive. [Compiler guide](../MUC2MUB/Muc2MubE.md)

## 日本語

[リポジトリの楽譜](Muc/)の一部を配布 ZIP に収録しています。収録した 53 曲はすべて v1.6 で再コンパイルし、PCM を使う 44 曲にはバンクを埋め込みました。MUB は `MUBs` に 49 個、`MUCs` 配下の `THE_SUPER_SHINOBI_MML_msPb0102_Improved` に 4 個あります。

楽譜と音色・PCM ファイルを同じフォルダーに置き、ファイルを指定するタグには DOS 8.3 形式の名前を使います。パート名の前の空白は残してください。例えば同梱の `stk004` の 18 行目は先頭が空白のため G パートを演奏しません。[コンパイルガイド](../MUC2MUB/Muc2MubJ.md)

## MSX-DOS2 / Nextor

```text
MUCPLAY SONG.MUC
MUC2MUB SONG.MUC /P
MUBPLAY SONG.MUB
```

[업데이트 안내](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261221-ko) · [Update guide](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261221) · [更新ガイド](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261221-ja)
