// Chip levels: how loud each chip, or one part of a chip, plays against the others.
// Edit the numbers here; no engine rebuild is needed (the engines read this list when they
// start, and apply it to every song they open: MUC / .mub and VGM files alike).
//
// Units are MDPlayer's mixer units, as in MDPlayer4Mac's Balance settings: 0.5 dB steps,
// 0 = as the emulator makes it, -192 = off, at most +20.
//    -2 = 1 dB quieter (x0.89)    -4 = 2 dB (x0.79)    -6 = 3 dB (x0.71)    -12 = 6 dB (x0.5)
//    +2 = 1 dB louder  (x1.12)    +4 = 2 dB (x1.26)
//
// A key is a chip, for the whole chip, or a chip and one of its parts:
//   YM2608 (OPNA)    FM  SSG  RHYTHM  ADPCM
//   YM2610 (OPNB)    FM  SSG  ADPCMA  ADPCMB
//   YM2203 (OPN)     FM  SSG
//   YM2612 (OPN2)    FM  DAC
//   Y8950            FM  ADPCM
//   whole chips      YM2151  YM2413  AY8910  K051649  SN76489 … (any MDSound chip name)
// A key ending in "with" and another chip counts only for songs that also play that chip
// ('K051649 with YM2608': the SCC in songs that also play the OPNA).

export const CHIP_LEVELS = {
  // The real YM2608's SSG sounds 6 dB quieter against its FM than in the emulator (x0.5):
  // measured on a recording of the chip (MUCScope on an MSX turbo R with a YM2608 cartridge,
  // Ys III "Premonition"), from 0.5 to 7 kHz, 5.0 to 7.0 dB in every band the SSG leads.
  'YM2608 SSG': -12,
  // With a YM2608 cartridge in an MSX, the MSX's own chips sound 9.6 dB quieter against the
  // OPNA than in the emulator: measured on a recording (MUCScope on an MSX turbo R with a YM2608
  // cartridge, Snatcher "Theme of Snatcher (Part 1) - OPNA Rhythm": OPNA rhythm, SCC and PSG),
  // the rhythm against the SCC 9.1 to 10.6 dB louder than here in every band from 0.1 to 7 kHz
  // where it has a tenth of the sound or more. Only the rhythm and the SCC are measured; the
  // MSX's chips are lowered together, taking it as the cartridge's output against the MSX's.
  // Songs without the OPNA, and songs for the OPNA alone, are left as they are.
  'K051649 with YM2608': -20,
  'AY8910 with YM2608': -20,
  'YM2413 with YM2608': -20,
};
