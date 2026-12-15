# opl4-gm-free.rom — a free OPL4 wave set

The OPL4 (YMF278B) reads its ROM wave tones from a 2 MB sample ROM. On a MoonSound and
its clones that is Yamaha's YRW801, which this site does not carry. `opl4-gm-free.rom` is
a stand-in made from free material, laid out the same way: 384 wave headers, then the
samples, in 2 MB.

- **Wave numbers:** every wave number the Linux OPL4 driver's YRW801 table uses
  (`sound/drivers/opl4/yrw801.c`, BSD/GPL-2+, 308 of them) holds the same GM instrument
  and key range that table gives it, tuned so the table's pitch offsets play it in tune,
  with the table's envelope registers in its header. The 23 numbers the table does not
  use hold a sound of the same kind (a drum hit, a sustained tone, a single cycle, noise)
  at the same pitch.
- **Samples:** the FluidR3Mono GM SoundFont (MIT, `../LICENSES/FluidR3Mono-MIT.txt`),
  resampled, looped and stored as 12-bit (in the chip's layout: a pair's first sample keeps
  its low 4 bits in the middle byte's low nibble, the second in its high nibble, as openMSX
  and ymfm read it; files before 2026-12-15 had the two nibbles the other way round).
  The 3 single-cycle waves and the noise are computed. No data from a Yamaha ROM is in this file.
- **Not the YRW801's sound:** the instruments are the same kind at the same pitch, but
  they are Fluid's recordings, not Yamaha's. Open your own `yrw801.rom` in MUCPlayground
  to hear the original; this file is used only when you have not.

`waves.tsv` lists every wave: the instrument, the SoundFont sample it came from, its
length, loop and the rate it is read at for the listed key. `../src/opl4rom/` builds the
file (see its README).
