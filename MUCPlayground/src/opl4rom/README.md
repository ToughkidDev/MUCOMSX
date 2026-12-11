# Building opl4/opl4-gm-free.rom

```sh
pip install numpy scipy soundfile
# FluidR3Mono_GM.sf3: Debian/Ubuntu package fluidr3mono-gm-soundfont 2.315-7
#   (sha256 cda013d8c370a48ae8dad271e761078d2e77455488dabdedbfbe5fc76a38c682)
# yrw801.c: Linux, sound/drivers/opl4/yrw801.c
#   (the copy used: sha256 88649b79c6f2bf3acf22749477b50065edca89ac3cc7a7fbfceeb35f9d962775)
python3 build.py FluidR3Mono_GM.sf3 yrw801.c ../../opl4/opl4-gm-free.rom ../../opl4/waves.tsv
python3 demos.py yrw801.c ../../../Samples/VGMs/OPL4_GM_FreeWaveSet
```

The same inputs give the same file, byte for byte.

- `build.py` — the ROM: for each wave number, the instrument the YRW801 table gives it
  (`yrwtable.py` reads the table), the matching zone of the SoundFont (`sfont.py` reads
  SF2 and SF3), resampled so the chip reads it at the table's pitch. Loops are kept when
  they fit (unrolled to a whole number of samples), otherwise a loop of whole periods is
  made with a crossfade after the attack. Everything shrinks together until it fits in
  2 MB.
- `opl4seq.py` — writes OPL4 VGMs the way Linux's OPL4 GM driver plays notes (two regions
  per note, its pitch and volume formulas).
- `demos.py` — `OPL4 GM Tour.vgm` (every GM program, then the drum kit) and
  `OPL4 GM Demo.vgm` (a short original piece), in `Samples/VGMs/OPL4_GM_FreeWaveSet/`.
