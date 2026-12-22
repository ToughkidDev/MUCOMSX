"""cost300.py against sim300.py, tick by tick: on made-up streams with the commands that no song of Samples/Muc
has in that place (whole waveforms of an SCC, waits over 256 ticks, tracks that end early), and on the files
given (their SONG.mub.sim when it is there, else sim300 is run).
  python costcheck.py [SONG.mub ...]   -> one line each: the largest difference in T, OK up to 1"""
import sys, os, struct, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300, cost300, sim300
from msps300 import K_COM, K_SCC

def made(tracks, ticks, flags):
    """a 0300 file of these tracks (kind, channel, commands ending in F3h) with no loop"""
    s = bytearray(); tab = bytearray()
    for k, c, b in tracks:
        a = len(s); s += b; e = len(s) - 1
        tab += bytes([k, c, 0, a & 255, a >> 8, 0, e & 255, e >> 8, 255, 255, 0, 0])
    o = bytearray(64); o[0:8] = b'msPs0300'; o[8] = flags; o[9] = 0x2C; o[10] = 198; o[11] = 1
    struct.pack_into('<II', o, 0x0C, ticks, 0xFFFFFFFF); o[0x14] = len(tracks); o[0x15] = 1; o[0x36] = 10
    struct.pack_into('<II', o, 0x20, 64, len(tab)); o += tab
    struct.pack_into('<II', o, 0x18, len(o), len(s)); return bytes(o + s)

def compare(path, new=False):
    d, h = msps300.read(path); c, p = cost300.costs(d, h)
    if new or not os.path.exists(path + '.sim'):
        r = sim300.run(path); assert r['ok'] and not r['viol'] and not r['oviol'], path; s = [x[0] for x in r['ticks']]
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
    bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        for name, a in cases.items():
            path = os.path.join(tmp, 't.mub'); open(path, 'wb').write(made(*a)); r = compare(path, True); bad += r[3] != 'OK'
            print('%-28s maxdiff=%d ticks=%d simticks=%d %s' % ((name,) + r))
    for path in sys.argv[1:]:
        r = compare(path); bad += r[3] != 'OK'; print('%s maxdiff=%d ticks=%d simticks=%d %s' % ((path,) + r))
    print('all OK' if not bad else '%d DIFF' % bad)
