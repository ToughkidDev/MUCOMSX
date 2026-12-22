"""cost300.py against sim300.py, tick by tick: on made-up streams with the commands that no song of Samples/Muc
has in that place (whole waveforms of an SCC, waits over 256 ticks, tracks that end early), the YM2608's waits
(the rhythm key 10h alone, twice, before each port, among the rhythm registers 11h-1Dh, an FM voice on both ports),
the start (tick 0, the first tick's length) and the end call, with both builds of the players (YM2608, OPNB = 1);
and on the files given (their SONG.mub.sim when it is there, else sim300 is run). Streams that break a wait must
be seen by the simulator.
  python costcheck.py [SONG.mub ...]   -> one line each: the largest difference in T, OK up to 1 (exit code 1 otherwise)"""
import sys, os, struct, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300, cost300, sim300
from msps300 import K_COM, K_FM, K_SCC, K_CHIP

def made(tracks, ticks, flags, feat=0):
    """a 0300 file of these tracks (kind, channel, commands ending in F3h) with no loop"""
    s = bytearray(); tab = bytearray()
    for k, c, b in tracks:
        a = len(s); s += b; e = len(s) - 1
        tab += bytes([k, c, 0, a & 255, a >> 8, 0, e & 255, e >> 8, 255, 255, 0, 0])
    o = bytearray(64); o[0:8] = b'msPs0300'; o[8] = flags; o[9] = 0x2C; o[10] = 198; o[11] = 1
    struct.pack_into('<II', o, 0x0C, ticks, 0xFFFFFFFF); o[0x14] = len(tracks); o[0x15] = 1; o[0x36] = 11; o[0x37] = feat
    struct.pack_into('<II', o, 0x20, 64, len(tab)); o += tab
    struct.pack_into('<II', o, 0x18, len(o), len(s)); return bytes(o + s)

def compare(path, new=False, chipb=False):
    d, h = msps300.read(path); c, p = cost300.costs(d, h, chipb=chipb)
    if new or chipb or not os.path.exists(path + '.sim'):
        r = sim300.run(path, chipb=chipb); s = [x[0] for x in r['ticks']]
        # every YM2608 and YM2413 wait kept, the chip free when an entry returns, no timer loaded in tick 0, no tick late,
        # and each tick as long as the model says (the first one: what tick 0's last 26h says)
        assert r['ok'] and not r['viol'] and not r['oviol'] and r['busyret'] <= 0 and not r['load0'] and not r['late'], (path, r['viol'], r['busyret'], r['load0'])
        assert len(p) == len(r['ticks']) and all(abs(a - x[1]) < 1 for a, x in zip(p, r['ticks'])), 'tick lengths'
    else: s = [int(l.split()[0]) for l in open(path + '.sim')]
    df = max((abs(a - int(b)) for a, b in zip(c, s)), default=0)
    return df, len(c), len(s), 'OK' if df <= 1 and len(c) == len(s) else 'DIFF'

if __name__ == '__main__':
    E0 = b'\xE0'; F3 = b'\xF3'; wave = lambda r: bytes([0x90, r]) + bytes(range(32))
    f6 = lambda n: bytes([0xF6, (n - 1) & 255, (n - 1) >> 8]); fm = lambda v: bytes([0x11, 0x30, v, 0x34, v])
    cases = {}
    for fl in (0, 8):
        n = 'SCC+' if fl else 'SCC'
        cases[n + ' waves, one track'] = [(K_COM, 0, E0 + wave(0) + E0 + wave(32) + fm(1) + E0 + F3)], 8, fl
        cases[n + ' waves, common track'] = [(K_COM, 0, E0 + wave(0) + E0 + wave(32) + E0 + F3), (K_SCC, 1, E0 + E0 + F3)], 8, fl
        cases[n + ' waves, its tracks'] = [(K_COM, 0, E0 + f6(700) + F3), (K_SCC, 0, E0 + wave(0) + E0 + wave(0) + f6(600) + F3), (K_SCC, 3, wave(0) + E0 + F3)], 900, fl
    for w in (256, 257, 258, 600, 768, 769, 770):
        cases['wait %d, one track' % w] = [(K_COM, 0, E0 + fm(1) + f6(w) + fm(2) + E0 + fm(3) + bytes([0xF0, 255]) + F3)], w + 300, 0
        cases['wait %d, two tracks' % w] = [(K_COM, 0, E0 + fm(1) + f6(w) + fm(2) + E0 + F3), (K_SCC, 1, E0 + E0 + f6(1025) + E0 + F3)], w + 1100, 0
    # the YM2608's waits (feature bit2: 50h). g: a port 0 group; the rhythm key 10h ends its group, 50h after it
    g = lambda *rs: bytes([0x10 + len(rs) - 1]) + b''.join(bytes([r, 1]) for r in rs); W = b'\x50'; k = g(0x10) + W
    f1 = lambda v: bytes([0x21, 0x30, v, 0x34, v]); f7 = bytes([0xF7, 0x40]); psg = bytes([0x00, 8, 1])
    voice = g(*range(0x30, 0xA0, 16)) + g(*range(0x34, 0xA4, 16)) + bytes([0x2F]) + b''.join(bytes([r, 2]) for r in range(0x31, 0xA1, 7))   # an FM voice, both ports
    fr = [b'', k, k + k, k + f1(1), fm(1) + k + fm(2), f1(1) + k + f1(2), k + f7, f7 + k, psg + k + psg, g(0x11, 0x18, 0x19, 0x1D, 0x10) + W + g(0x11, 0x1A),
          g(0x18, 0x10) + W + g(0x19, 0x10) + W + f1(3), voice, voice + k + voice, W, b'']
    body = E0 + b''.join(f + E0 for f in fr) + F3
    cases['rhythm key, one track'] = [(K_COM, 0, body)], len(fr) + 1, 0, 4
    cases['rhythm key, common track'] = [(K_COM, 0, body), (K_SCC, 1, E0 + E0 + bytes([0xF0, 40]) + F3)], len(fr) + 1, 0, 4
    rf = [g(0x18, 0x19), g(0x10), g(0x10) + W + g(0x18), g(0x18, 0x10), k + g(0x10), k + g(0x18, 0x10), g(0x11, 0x10) + W + g(0x18, 0x19, 0x10)]
    # a rhythm track; and one after a common track that ends with a 10h (no 50h: the frame's end is the wait), before an FM track
    cases['rhythm key, rhythm track'] = [(K_COM, 0, E0 + E0 * len(rf) + F3), (K_CHIP, 16, E0 + b''.join(f + E0 for f in rf) + E0 + F3)], len(rf) + 1, 0, 4
    cases['rhythm key at frame ends'] = [(K_COM, 0, E0 + b''.join(g(0x10) + E0 for f in rf) + F3), (K_CHIP, 16, E0 + b''.join(f + E0 for f in rf) + E0 + F3),
                                         (K_FM, 0, E0 + b''.join(bytes([0x00, 0x30, 1, 0x81]) + E0 for f in rf) + E0 + F3)], len(rf) + 1, 0, 4
    # the start: tick 0 sets a timer value, the FM3 mode, another value (the first tick lasts that one); ticks with no frame
    t0 = g(0x26, 0x30) + f7 + bytes([0x10, 0x26, 0x75]) + voice
    cases['start, one track'] = [(K_COM, 0, t0 + bytes([0xF0, 9]) + fm(1) + E0 + F3)], 12, 0, 0
    cases['start, two tracks'] = [(K_COM, 0, t0 + bytes([0xF0, 9]) + fm(1) + E0 + F3), (K_FM, 3, bytes([0x01, 0x30, 1, 0xA4, 2, 0x8F, 0xF0, 4, 0x80, 0xE2]) + F3)], 12, 0, 0
    bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, 't.mub')
        for name, a in cases.items():
            for b in (False, True):                 # the YM2608 players, and the OPNB = 1 ones (155 clocks after a value)
                open(path, 'wb').write(made(*a)); r = compare(path, True, b); bad += r[3] != 'OK'
                print('%-28s %s maxdiff=%d ticks=%d simticks=%d %s' % ((name, 'OPNB' if b else '    ') + r))
        # and the simulator must see a wait that is not kept: a 10h with no 50h before the next YM2608 write (one track)
        for name, fr1, b in (('10h, no 50h, port 0 next', g(0x10) + fm(1), False), ('10h, no 50h, port 1 next', g(0x10) + f1(1), False),
                             ('10h, no 50h, 10h next', g(0x10) + g(0x10) + W, False), ('10h, no 50h, the tick ends', g(0x10), False)):
            open(path, 'wb').write(made([(K_COM, 0, E0 + fr1 + E0 + F3)], 3, 0, 4)); r = sim300.run(path, chipb=b)
            seen = r['viol'] > 0 or r['busyret'] > 0; bad += not seen
            print('%-28s      waits not kept: %d, busy at return: %d T  %s' % (name, r['viol'], max(0, r['busyret']), 'OK (seen)' if seen else 'DIFF (not seen)'))
        # the YM2608 player (83 clocks) against the 155-clock rule: must be seen too
        open(path, 'wb').write(made([(K_COM, 0, E0 + voice + E0 + F3)], 3, 0, 0))
        r = sim300.run(path, chipb=True, player='player300c'); seen = r['viol'] > 0; bad += not seen
        print('%-28s      waits not kept: %d  %s' % ('83-clock player, 155 rule', r['viol'], 'OK (seen)' if seen else 'DIFF (not seen)'))
    for path in sys.argv[1:]:
        r = compare(path); bad += r[3] != 'OK'; print('%s maxdiff=%d ticks=%d simticks=%d %s' % ((path,) + r))
    print('all OK' if not bad else '%d DIFF' % bad); sys.exit(1 if bad else 0)
