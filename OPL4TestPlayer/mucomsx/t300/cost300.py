"""The Z80 time of every tick of a msPs 0300 file, counted from its commands (T, MSX M1 waits, as sim300
measures it: player300c.asm for a file of one track, player300.asm for more), without running the
player: for choosing between arrangements of a song. T1 / TN are the costs of the players' paths:
after a change in a player, fit them again (costcheck.py).
  python cost300.py SONG.mub   -> frame load, its tick, CPU; the largest difference from SONG.mub.sim when there is one"""
import sys, os, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300, frameload
from msps300 import SEG, K_COM, K_FM, K_SSG, K_PSG, K_SCC, K_OPLL, K_OPLR, K_CHIP
Z = 3579545.0; STEPB = 2304 * Z / 7987200
# T, fitted to sim300's ticks: all of 1,482 songs equal, to 1 T in some ticks. What no song has (T1 round,
# f6, waves; TN waves, f3 with other tracks still playing) was tried on made-up streams. Counted too high: the fifth
# channel's waveform of an SCC (no SCC+), which its track skips.
#   tick: every tick; frame: a track's frame; fmgr0/1, psggr, group3/4: a common track's group to the YM2608's
#   ports, the PSG, MSX-MUSIC, SCC; after0, again0: what follows a YM2608 group (one track); fm, psg, opll, sccp, scc: a
#   pair in it; wave, waves: 90h (SCC+, SCC); cgroup, kgroupsc: a channel track's group; kfm, ktone, kvol, kopll, kscc: a pair in
#   it; key: 80h; f0..f7: commands (f3c: the common track's F3h, added); ref, close: F1h and its end, wrap: the unit counter goes round; m...: with
#   a segment change; map1: one segment; plm: another track's segment; round: a wait's 256 ticks; jnow, jlater:
#   a track set to its loop position; byte2: each 8 tracks more
T1 = dict(tick=112, frame=217, fmgr0=84, fmgr1=89, after0=5, again0=11, psggr=111, group3=180, group4=193, psg=56, fm=56, opll=103,
          sccp=44, scc=89, wave=700, waves=723, f0=36, f3=113, f3c=0, f6=75, ref=357, close=179, wrap=48, f5=274, map=44, f2=307, f4=259, f7=215,
          map1=-20, mref=139, mclose=119, round=43, w5=161)
TN = dict(tick=210, frame=593, fmgr0=95, fmgr1=100, psggr=111, group3=180, group4=193, psg=56, fm=56, opll=103, sccp=44, scc=89,
          wave=782, waves=809, f0=31, f3=142, f3c=9, f6=70, ref=457, close=269, wrap=48, f5=308, map=34, f2=930, f4=320, f7=220, round=270,
          cgroup=60, kfm=61, ktone=77, kvol=82, kopll=103, kscc=73, key=161, jnow=698, jlater=684, byte2=527, kgroupsc=66, map1=-55,
          plm=76, mref=107, mclose=107, w5=161)
# OPNB = 1 (the players' build with 155 clocks after a YM2608 value): 32 T more a pair, 35 T more a tick
T1B = dict(T1, fm=T1['fm'] + 32, tick=T1['tick'] + 35)
TNB = dict(TN, tick=TN['tick'] + 35, fm=TN['fm'] + 32, kfm=TN['kfm'] + 32)

def runs(s, one, plus, K):
    """-> f(pos, kind): the groups, keys and waveforms from pos on -> (T, the next command's position, its 26h value or None)"""
    memo = {}; zero = K['tick'] * 0
    def go(pos, k):
        r = memo.get(pos)
        if r is not None: return r
        p0 = pos; com = k in (K_COM, K_CHIP); prev = 0; nb = None; e = zero
        while True:
            c = s[pos]
            if c < 0x80 and com:
                p = c >> 4; m = (c & 15) + 1
                if c == 0x50: m = 0                 # (the rhythm key's wait: its dispatch)
                if one:
                    if prev == 1: e = e + K['after0'] * (1 if c < 0x20 else -1)
                    if prev and p == 1: e = e + K['again0']
                if p == 1:
                    e = e + K['fmgr0'] + K['fm'] * m
                    if 0x26 in s[pos + 1:pos + 1 + 2 * m:2]: nb = s[pos + 2 + 2 * max(i for i in range(m) if s[pos + 1 + 2 * i] == 0x26)]
                elif p == 2: e = e + K['fmgr1'] + K['fm'] * m
                elif p == 5: e = e + K['w5']
                elif p == 0: e = e + K['psggr'] + K['psg'] * m
                elif p == 3: e = e + K['group3'] + K['opll'] * m
                else: e = e + K['group4'] + K['sccp' if plus else 'scc'] * m
                prev = p if p in (1, 2) else 0; pos += 1 + 2 * m; continue
            prev = 0
            if c < 0x80:
                m = c + 1
                if k in (K_SSG, K_PSG): v = sum(x >= 8 for x in s[pos + 1:pos + 1 + 2 * m:2]); e = e + K['cgroup'] + K['ktone'] * (m - v) + K['kvol'] * v
                elif k == K_SCC: e = e + K['kgroupsc'] + K['kscc'] * m
                else: e = e + K['cgroup'] + K['kopll' if k in (K_OPLL, K_OPLR) else 'kfm'] * m
                pos += 1 + 2 * m
            elif c < 0x90: e = e + K['key']; pos += 1
            elif c == 0x90: e = e + K['wave' if plus else 'waves']; pos += 34
            elif c == 0xF7: e = e + K['f7']; pos += 2
            else: break
        memo[p0] = (e, pos, nb); return memo[p0]
    return go

def costs(d, h, refs=None, K=None, chipb=False):
    """-> T of each tick 1.. (the first pass, and once more round for a song that repeats), their lengths in T.
    refs: a dict to fill: tick -> [(0, stream position of a reference entered) or (1, .. ended) or (2, .. an F5h)]"""
    s = d[h['stream']:h['stream'] + h['stream_size']]; one = h['ntracks'] == 1; K = K or ((T1B if one else TNB) if chipb else (T1 if one else TN))
    T = [dict(kind=k, pos=sg * SEG + lo + 256 * hi, seg=sg, at=0, w=0, stack=[], u=0) for k, c, sg, lo, hi in h['tracks']]
    n = h['ticks'] + (h['ticks'] - h['loop_tick'] if h['flags'] & 1 else 1); nt = len(T)   # (a song that ends: its end call, tick N)
    single = h['segs'] == 1; seg = T[0]['seg'] if one or single else 255; go = runs(s, one, bool(h['flags'] & 8), K)
    base = K['tick'] + (K['byte2'] * ((nt + 7) // 8 - 1) if nt > 8 else 0)
    c = [base] * n; per = [0.0] * n; nb = h['timer']; due = {0: list(range(nt))}; ended = False; last = n
    def mapto(sg, what):
        nonlocal seg
        if single: return K['map1'] if what == 'map' else 0
        if sg == seg: return 0
        seg = sg; return K[what]
    def rounds(t, end):                                 # the 256-tick rounds of its wait before tick end
        a = t['at'] - 256
        while a > t['at'] - t['w']:
            if a < end: c[a] = c[a] + K['round']
            a -= 256
    for tick in range(n):
        per[tick] = (256 - nb) * STEPB
        ds = due.pop(tick, None)
        if ds is None: continue
        ds.sort(); i = 0; e = c[tick]
        while i < len(ds):
            ti = ds[i]; i += 1; t = T[ti]
            if t['at'] != tick: continue
            if t['w'] > 256: rounds(t, tick)
            e = e + K['frame']; pos = t['pos']; k = t['kind']
            if not one and t['seg'] != seg: seg = t['seg']; e = e + K['plm']
            while True:
                x, pos, v = go(pos, k); e = e + x
                if v is not None: nb = v
                o = s[pos]
                if o <= 0xF0 or o == 0xF6:
                    if o == 0xF0: w = s[pos + 1] + 1; pos += 2; e = e + K['f0']
                    elif o == 0xF6: w = s[pos + 1] + 256 * s[pos + 2] + 1; pos += 3; e = e + K['f6']
                    else: w = o - 0xDF; pos += 1
                    while True:
                        t['u'] = (t['u'] - 1) & 255
                        if t['u']: break
                        if not t['stack']: e = e + K['wrap']; break
                        sg, pos, t['u'] = t['stack'].pop(); e = e + K['close'] + mapto(sg, 'mclose')
                        if refs is not None: refs.setdefault(tick, []).append((1, pos - 5))
                    break
                if o == 0xF1:
                    if refs is not None: refs.setdefault(tick, []).append((0, pos))
                    t['stack'].append((pos // SEG, pos + 5, t['u'])); t['u'] = (s[pos + 4] + 1) & 255
                    e = e + K['ref'] + mapto(s[pos + 1], 'mref'); pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
                elif o == 0xF2:
                    e = e + K['f2']; w = None
                    for j, x in enumerate(T):
                        if j and x['w'] > 256: rounds(x, tick)
                        sg, ad, lw = h['loops'][j]; x['pos'] = sg * SEG + ad; x['seg'] = sg; x['stack'] = []; x['at'] = tick + lw - 1; x['w'] = lw - 1
                        if j:
                            e = e + K['jnow' if lw == 1 else 'jlater']
                            if lw > 1: due.setdefault(x['at'], []).append(j)
                            elif j not in ds[i:]: ds.append(j)
                    ds[i:] = sorted(set(ds[i:])); e = e + mapto(T[0]['seg'], 'map'); pos = t['pos']
                    if t['w'] == 0: continue
                    due.setdefault(t['at'], []).append(0); break
                elif o == 0xF3: e = e + K['f3'] + (K['f3c'] if ti == 0 else 0); w = 65536; ended = ended or ti == 0; break
                elif o == 0xF4: e = e + K['f4'] + mapto(s[pos + 1], 'map'); pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
                elif o == 0xF5:
                    if refs is not None: refs.setdefault(tick, []).append((2, pos))
                    e = e + K['f5']; pos = (pos // SEG + 1) * SEG; e = e + mapto(pos // SEG, 'map')
                else: raise ValueError('%02X' % o)
            t['pos'] = pos; t['seg'] = seg
            if w is not None: t['w'] = w; t['at'] = tick + w; due.setdefault(tick + w, []).append(ti)
        c[tick] = e
        if ended: last = tick + 1; break
    for t in T:
        if t['w'] > 256: rounds(t, last)
    return c[1:last], per[1:last]

def load(path):
    """-> (frame load, the tick its interval starts or ends at), CPU"""
    d, h = msps300.read(path); c, p = costs(d, h)
    if not c: return (0.0, 0), 0.0
    f, i = frameload.busiest(c, p, Z / 59.94); return (f, i + 1), sum(c) / sum(p)

if __name__ == '__main__':
    path = sys.argv[1]; (f, i), cpu = load(path); r = 'frame=%.4f frametick=%d cpu=%.5f' % (f, i, cpu)
    if os.path.exists(path + '.sim'):
        d, h = msps300.read(path); c, p = costs(d, h); s = [int(l.split()[0]) for l in open(path + '.sim')]
        df = max((abs(a - b) for a, b in zip(c, s)), default=0); r += ' ticks=%d simticks=%d maxdiff=%d' % (len(c), len(s), df)
        print(r); sys.exit(0 if df <= 1 and len(c) == len(s) else 1)
    print(r)
