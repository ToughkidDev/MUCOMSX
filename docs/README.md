# MucoMSX · MML and MUB formats

[MucoMSX v1.6.1-Stable](https://github.com/ToughkidDev/MUCOMSX/releases/tag/v1.6.1) · [한국어](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ko) · [English](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224) · [日本語](https://github.com/ToughkidDev/MUCOMSX/wiki/Release-Update-261224-ja)

## MSX MML

[한국어](MSX_MML_KO.TXT) · [English](MSX_MML_EN.TXT) · [日本語](MSX_MML_JA.TXT)

- [MucoMSXExtension](../MucoMSXExtension/readme.md) · [mucomDotNET](../MucomDotNetExtension/readme.md)
- [MSX channel commands](../shared/docs/MSX_TARGETS.en.md) · [OPLL](OPLL_NATIVE.TXT) · [Packed notes](PACKED_NOTES.TXT) · [Stage 1](MSX_STAGE1.TXT)
- [MUC2MUB](../MUC2MUB/readme.md) · [MUBPLAY](../MUBPlay/readme.md) · [MUBScope](../MUBScope/readme.md)

## Stream MUB · msPs

**한국어** v1.6.1의 MUBPLAY·MUBScope로 연주하려면 MSX용 MUC를 MUC2MUB로 컴파일하세요. 아래 문서는 MUCPlayground의 스트림 출력과 시험용 재생기, 설계안을 다룹니다. 파일 확장자가 같아도 v1.6.1 플레이어는 `msPs`를 지원하지 않습니다.

**English** For v1.6.1 MUBPLAY and MUBScope, compile the MSX score with MUC2MUB. The references below cover MUCPlayground stream output, experimental players and format proposals. The v1.6.1 players do not read `msPs` files, even though they also use the `.MUB` extension.

**日本語** v1.6.1 の MUBPLAY・MUBScope で演奏するには、MSX 用の楽譜を MUC2MUB でコンパイルしてください。以下は MUCPlayground のストリーム出力、試験用プレイヤー、設計案の資料です。拡張子が同じ `.MUB` でも v1.6.1 のプレイヤーは `msPs` に対応していません。

| Format | References |
|---|---|
| `#opl4` · msPs 0100 / 0101 | [MML](OPL4_MML.TXT) · [MoonSound MML tutorial](https://www.youtube.com/watch?v=r5zDSzlPO6M) · [Stream](OPL4_STREAM_MUB.TXT) · [Player proposal](OPL4_MUBPLAY_MUBSCOPE_SPEC.TXT) |
| `#opl4wavs` · .o4w | [Wave packages](OPL4_MML.TXT#L509) · [Create an OPL4 wave package (.o4w)](https://www.youtube.com/watch?v=9sxNIpm2FIk) |
| Small MUB · msPs 0400 (proposal) | [Specification](OPL4_SMALL_MUB.TXT) |
| `#mucomsx` · msPs 0200 | [Tag](MUCOMSX_TAG_SPEC.TXT) · [How to use #mucomsx](https://www.youtube.com/watch?v=PYAtXS7C0qo) · [Stream](MUCOMSX_STREAM_MUB.TXT) · [Measurements](MUCOMSX_STREAM_PERF.TXT) |
| Game BGM · msPs 0300 | [Design and measurements](MUCOMSX_GAME_BGM_DESIGN.TXT) |

[MUCPlayground](../MUCPlayground/readme.md) · [Z80 test player](../OPL4TestPlayer/README.md)
