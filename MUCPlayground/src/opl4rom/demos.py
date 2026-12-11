"""Two VGMs for the free OPL4 wave set: a tour of the 128 GM instruments and the drum kit,
and a short original piece. usage: demos.py yrw801.c outdir"""
import sys, os
from opl4seq import Song
table, outdir = sys.argv[1:3]

# ---- tour: every program plays C4 E4 G4 C5 then a C major chord; then each drum key
tour = Song(table); t = 0.5
for prog in range(128):
    for i, k in enumerate((60, 64, 67, 72)):
        tour.note(t + i * 0.22, 0.2, 0, k, 100, prog)
    for k in (60, 64, 67):
        tour.note(t + 0.9, 0.75, 0, k, 90, prog)
    t += 2.0
t += 0.5
for key in range(27, 88):
    tour.note(t, 0.25, 9, key, 110); t += 0.32
open(os.path.join(outdir, 'OPL4 GM Tour.vgm'), 'wb').write(tour.vgm(
    'OPL4 GM Tour', 'GM programs 1-128 (C E G C, then a chord), then drum keys 27-87. '
    'Made for MUCPlayground: plays its built-in free OPL4 wave set, or your yrw801.rom.'))

# ---- demo: an original 16-bar piece, 100 BPM
demo = Song(table); beat = 0.6
prog_chords = [(48, 52, 55), (45, 48, 52), (41, 45, 48), (43, 47, 50)]   # C Am F G
bass_roots = [36, 33, 29, 31]
melody = [  # (bar, beat, length in beats, key)
    (0, 0, 1.5, 72), (0, 1.5, 0.5, 74), (0, 2, 1, 76), (0, 3, 1, 79),
    (1, 0, 2, 76), (1, 2, 1, 72), (1, 3, 1, 69),
    (2, 0, 1.5, 72), (2, 1.5, 0.5, 74), (2, 2, 1, 77), (2, 3, 1, 76),
    (3, 0, 3, 74), (3, 3, 1, 71),
]
def bar(b): return 1.0 + b * 4 * beat
for b in range(16):
    c = prog_chords[b % 4]; r = bass_roots[b % 4]; t0 = bar(b)
    # piano arpeggio throughout
    for i in range(8):
        demo.note(t0 + i * beat / 2, beat / 2 * 0.95, 0, c[i % 3] + 12 * (1 + (i >= 4)), 80, 0, 100, 44)
    if b >= 4:   # strings pad, bass, drums
        for k in c: demo.note(t0, 4 * beat * 0.98, 1, k + 12, 70, 48, 90, 84)
        for i, k in enumerate((r, r, r + 7, r + 12)):
            demo.note(t0 + i * beat, beat * 0.8, 2, k, 100, 33)
        for i in range(4):
            demo.note(t0 + i * beat, 0.2, 9, 36 if i % 2 == 0 else 38, 110 if i % 2 == 0 else 100)
            demo.note(t0 + i * beat, 0.1, 9, 42, 80); demo.note(t0 + (i + 0.5) * beat, 0.1, 9, 42, 60)
        if b % 4 == 0: demo.note(t0, 1.0, 9, 49, 100)
    if b >= 8:   # melody: flute, then alto sax an octave lower, then trumpet
        lead = 73 if b < 12 else 65
        shift = 0 if b < 12 else -12
        for mb, mbeat, ln, k in melody:
            if mb == b % 4:
                demo.note(t0 + mbeat * beat, ln * beat * 0.92, 3, k + shift, 105, lead, 110, 64)
    if b >= 12:  # brass stabs on beat 1
        for k in c: demo.note(t0, beat * 0.5, 4, k + 24, 90, 61, 90, 30)
demo.note(bar(16), 3.0, 0, 48, 90, 0); demo.note(bar(16), 3.0, 0, 60, 90, 0); demo.note(bar(16), 3.0, 0, 64, 90, 0)
demo.note(bar(16), 3.0, 1, 60, 70, 48); demo.note(bar(16), 1.5, 9, 49, 110); demo.note(bar(16), 0.3, 9, 36, 110)
open(os.path.join(outdir, 'OPL4 GM Demo.vgm'), 'wb').write(demo.vgm(
    'OPL4 GM Demo', 'An original 16-bar piece for the OPL4 GM wave set: piano, strings, bass, '
    'drums, flute, alto sax, brass. Made for MUCPlayground.'))
print('ok')
