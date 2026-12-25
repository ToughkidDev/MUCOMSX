"""T-states of the player's paths, measured with sim.py on small made-up streams.

  python cost.py
Prints the table in SPEC.TXT, section 6 (M1 waits included).
"""
import os, sys, struct, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim


def mub(stream, T=52, D=1, flags=0, ticks=4):
    h = bytearray(64)
    h[0:8] = b'msPs0100'; h[8] = flags; h[9] = 0x27; h[10] = T; h[11] = D
    struct.pack_into('<IIBBH', h, 0x0C, ticks, 0xFFFFFFFF, 0, (len(stream) + 16383) // 16384, 0)
    struct.pack_into('<6I', h, 0x18, 64, len(stream), 0, 0, 0, 0)
    f = tempfile.NamedTemporaryFile(suffix='.mub', delete=False); f.write(bytes(h) + stream); f.close()
    return f.name


def measure(stream, **kw):
    p = mub(stream, **kw)
    try: return sim.run(p, verify=False)
    finally: os.remove(p)


END = bytes([0xEF, 0xF3])                       # after tick 0: wait 16 ticks, then the end
base = measure(bytes([0xE0]) + END)['first']   # tick 0 with nothing but its frame end
rows = [('tick that plays a frame: prologue + E0h + its end (no reference open)', base)]


def group(port, regs, vals=None):
    n = len(regs); vals = vals or [0] * n
    return bytes([port << 4 | (n - 1)]) + bytes(x for p in zip(regs, vals) for x in p)


for name, port, reg in (('FM bank 0', 0, 0xA0), ('FM bank 1', 1, 0xA0), ('wave (not a wave number)', 2, 0x50),
                        ('PSG', 3, 8), ('SCC (9800h)', 7, 0x10), ('SCC, frequency (A0h -> 9880h)', 7, 0xA0)):
    one = measure(group(port, [reg]) + bytes([0xE0]) + END)['first'] - base
    sixteen = measure(group(port, [reg] * 16) + bytes([0xE0]) + END)['first'] - base
    per = (sixteen - one) / 15
    rows.append(('write group header, %s (then %.0f a pair)' % (name, per), one - per))
    rows.append(('  one pair of %s' % name, per))
# msPs 0102: the YM2608 (ports 4, 5) and MSX-MUSIC (port 6), with the waits those chips need
for name, port, reg in (('YM2608 port 0', 4, 0x30), ('YM2608 port 1', 5, 0x30), ('MSX-MUSIC', 6, 0x10)):
    one = measure(group(port, [reg]) + bytes([0xE0]) + END)['first'] - base
    sixteen = measure(group(port, [reg] * 16) + bytes([0xE0]) + END)['first'] - base
    per = (sixteen - one) / 15
    rows.append(('write group header, %s (then %.0f a pair)' % (name, per), one - per))
    rows.append(('  one pair of %s' % name, per))
rhythm = measure(group(4, [0x10, 0x30]) + bytes([0xE0]) + END)['first'] - measure(group(4, [0x30, 0x30]) + bytes([0xE0]) + END)['first']
rows.append(('  the wait after the YM2608 rhythm key (port 0, 10h)', rhythm))
scc_plus = measure(group(7, [0x10] * 16) + bytes([0xE0]) + END, flags=8)['first'] - base
scc_plus1 = measure(group(7, [0x10]) + bytes([0xE0]) + END, flags=8)['first'] - base
rows.append(('  one pair of SCC+ (B800h)', (scc_plus - scc_plus1) / 15))
two_wn = measure(group(2, [0x08, 0x50]) + bytes([0xE0]) + END)['first'] - base   # wave number first: the 50h waits
one_wn = measure(group(2, [0x50, 0x08]) + bytes([0xE0]) + END)['first'] - base   # wave number last: no wait
rows.append(('wave number, then another wave write: the LD wait', two_wn - one_wn))
rows.append(('F0h nn instead of E0h', measure(bytes([0xF0, 3]) + END)['first'] - base))
rows.append(('F4h tt dd', measure(bytes([0xF4, 60, 1, 0xE0]) + END)['first'] - base))
rows.append(('F6h tt (the command)', measure(bytes([0xF6, 60, 0xE0]) + END)['first'] - base))
with6 = measure(bytes([0xE0, 0xF6, 60, 0xE0, 0xF0, 0xFF]) + END, D=2, ticks=300)['ticks']
without6 = measure(bytes([0xE0, 0xE0, 0xF0, 0xFF]) + END, D=2, ticks=300)['ticks']
rows.append(('  its write at the interrupt before the next tick (wpend, D = 2)', with6[1][0] - without6[1][0]))
seg0 = bytes([0xF5]).ljust(16384, b'\0')
rows.append(('F5h (next segment)', measure(seg0 + bytes([0xE0]) + END)['first'] - base))
# F1h to a unit of one frame, then back: F1 00 lo hi 00 ; ... ; target: E0
call = bytes([0xF1, 0, 8, 0, 0, 0xE0]) + END + bytes([0xE0])
rows.append(('F1h with one unit: the call, and the return at its frame end', measure(call)['first'] - base))
far = (bytes([0xF1, 1, 0, 0, 0, 0xE0]) + END).ljust(16384, b'\0') + bytes([0xE0])     # the unit in the next segment
rows.append(('  the same, the unit in another segment (two mapper writes)', measure(far)['first'] - base))
idle1 = measure(bytes([0xE0, 0xF0, 0xFF]) + END, ticks=300)['ticks']
idle2 = measure(bytes([0xE0, 0xF0, 0xFF]) + END, D=2, ticks=300)['ticks']
rows.append(('interrupt that ends in a tick with nothing to play (D = 1)', idle1[5][0]))
rows.append(('interrupt that only counts D down', idle2[5][0] - idle1[5][0]))

for name, t in rows:
    print('%7.1f T  %6.2f us  %s' % (t, t / sim.Z * 1e6, name))
