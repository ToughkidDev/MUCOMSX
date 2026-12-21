"""Per song grouping for msPs 0300: all writes in the common track first (as 0200, the lightest to
play); while the file is over LIMIT x the MUB size, one step more, the better of two:
  - the next chip (most writes still in the common track) gets a chip track (coded as the common
    track, its writes in their order), or
  - the channel with the most writes not yet split gets its own track.
"Better": a step that brings the file within the limit (the one with the lower expected frame load),
else the most bytes saved per expected frame load added (conv300's cost model, after the stagger).
A song whose size can't be met (over the limit with every channel split) puts the load first: of
all the groupings tried, the smallest whose expected frame load is within 20%, else the lightest.
A song within the size but expected over the ceiling (40%) takes the smallest grouping tried within
it, else the lightest. References must save more than 8 bytes and start at a frame. When all in the common track is over
the limit, harder packing (references that start at a reference, then every reference that saves a
byte) may bring it within: then the grouping chosen as above and that one go through the simulator
(sim300), and the lower frame load is taken. A song whose chosen file the simulator finds over 20%
may then grow to the limit, in no more 16 KB segments, with short references written out (conv300
INLINE_TO), when that lowers its frame load (--noinline: not).
  python adaptive.py in0200.mub out0300.mub mub_bytes [limit] [--stagger] [--nochip] [--noinline]"""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300

def frame(path):
    import sim300, frameload
    ts = sim300.run(path, verify=False)['ticks']
    return round(frameload.busiest([x[0] for x in ts], [x[1] for x in ts], sim300.Z / 59.94)[0], 4)

def run(src, dst, mub, limit=3.0, stg=False, chips=True, lim=0.20, cap=0.40, inline=True):
    d, h = conv300.msps.read(src); w, *_ = conv300.msps.play(d, h, passes=1)
    cnt = collections.Counter(); chipof = {}
    for t, p, r, v in w:
        k = conv300.track_of(p, r, v)[0]
        if k == (conv300.K_COM, 0): continue
        cnt[k] += 1; chipof[k] = conv300.CHIPOF[p] if k[0] != conv300.K_FM else 4
    chans = [k for k, n in cnt.most_common()]
    conv300.GROUP = 'split'; conv300.MINSAVE = 8; conv300.REFSTART = False; conv300.INLINE_TO = None
    def build(cs, sp):
        conv300.CHIPS = set(cs); conv300.SPLIT = set(sp)
        return conv300.build(src, dst, False, False, stg)   # (no load levelling: every write stays in its tick)
    CS, SP = set(), set()
    res = build(CS, SP); steps = 1; top = limit * mub
    hard = None
    if res['size'] > top:                                 # all in the common track over: harder packing
        for rs, ms in ((True, 8), (True, 0)):             #  (references from references, then every one that
            conv300.REFSTART, conv300.MINSAVE = rs, ms    #  saves a byte: more references entered); kept
            r0 = build(CS, SP); steps += 1                #  aside when it brings the song within the size
            if r0['size'] <= top: hard = (rs, ms); break
        conv300.REFSTART, conv300.MINSAVE = False, 8
    hist = [(res, set(CS), set(SP))]
    while res['size'] > top:
        cands = []
        left = collections.Counter()
        for k in chans:
            if k not in SP and chipof[k] not in CS: left[chipof[k]] += cnt[k]
        nc = left.most_common(1)[0][0] if chips and left else None
        nk = next((k for k in chans if k not in SP), None)
        if nc is not None: cands.append((build(CS | {nc}, SP), CS | {nc}, SP)); steps += 1
        if nk is not None: cands.append((build(CS, SP | {nk}), CS, SP | {nk})); steps += 1
        if not cands: break
        ok = [c for c in cands if c[0]['size'] <= top]
        if ok: pick = min(ok, key=lambda c: c[0]['est'])
        else: pick = max(cands, key=lambda c: (res['size'] - c[0]['size']) / max(c[0]['est'] - res['est'], 0.002))
        res, CS, SP = pick[0], set(pick[1]), set(pick[2]); hist.append((res, set(CS), set(SP)))
    if res['size'] > top:                                 # the size can't be met: the load comes first
        light = [x for x in hist if x[0]['est'] <= lim]
        if light: res, CS, SP = min(light, key=lambda x: x[0]['size'])
        else: res, CS, SP = min(hist, key=lambda x: x[0]['est'])
    elif res['est'] > cap:                                # within the size but over the ceiling: back to the
        under = [x for x in hist if x[0]['est'] <= cap]   #  smallest grouping tried within it (else the lightest)
        res, CS, SP = min(under, key=lambda x: x[0]['size']) if under else min(hist, key=lambda x: x[0]['est'])
    res = build(CS, SP)                                   # (dst holds the last grouping tried)
    if hard or inline:
        # the simulator (sim300) decides between that grouping and all in the common track packed harder (the
        # cost model takes the common track for the lighter, not always so), each as it is and, when over the
        # target, with short references written out in the room left within the size: the lowest frame load,
        # at the same the smallest
        tries = [(False, 8, CS, SP)] + ([(hard[0], hard[1], set(), set())] if hard else [])
        best = None; fr = {}
        for rs, ms, cs, sp in tries:
            for inl in (None, int(top)):
                conv300.REFSTART, conv300.MINSAVE, conv300.INLINE_TO = rs, ms, inl
                r = build(cs, sp); f = frame(dst); fr[(rs, inl is not None)] = f
                if best is None or (f, r['size']) < best[0]: best = ((f, r['size']), (rs, ms, cs, sp, inl))
                if not inline or f <= lim: break
        (f, _), (rs, ms, CS, SP, inl) = best
        conv300.REFSTART, conv300.MINSAVE, conv300.INLINE_TO = rs, ms, inl
        res = build(CS, SP); res['frame'] = f
        if hard: res['hard'] = (fr[(False, False)], fr[(True, False)])
    res.update(split=len(SP), chiptracks=len(CS), channels=len(chans), steps=steps, ratio=res['size'] / mub)
    return res

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    print(run(a[0], a[1], int(a[2]), float(a[3]) if len(a) > 3 else 3.0, '--stagger' in sys.argv, '--nochip' not in sys.argv,
              inline='--noinline' not in sys.argv))
