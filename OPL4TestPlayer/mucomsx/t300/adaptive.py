"""Per song grouping for msPs 0300: all writes in the common track first (as 0200, the lightest to
play); while the file is over LIMIT x the MUB size, one step more, the better of two:
  - the next chip (most writes still in the common track) gets a chip track (coded as the common
    track, its writes in their order), or
  - the channel with the most writes not yet split gets its own track.
"Better": a step that brings the file within the limit (the one with the lower expected frame load),
else the most bytes saved per expected frame load added (conv300's cost model, after the stagger).
When the last grouping misses a target (size, or expected frame load 20%), the song takes of all
the groupings tried one meeting both (the lightest), else the one least over: max(load / 20%,
size / limit) smallest.
  python adaptive.py in0200.mub out0300.mub mub_bytes [limit] [--stagger] [--nochip]"""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300

def run(src, dst, mub, limit=3.0, stg=False, chips=True, lim=0.20):
    d, h = conv300.msps.read(src); w, *_ = conv300.msps.play(d, h, passes=1)
    cnt = collections.Counter(); chipof = {}
    for t, p, r, v in w:
        k = conv300.track_of(p, r, v)[0]
        if k == (conv300.K_COM, 0): continue
        cnt[k] += 1; chipof[k] = conv300.CHIPOF[p] if k[0] != conv300.K_FM else 4
    chans = [k for k, n in cnt.most_common()]
    conv300.GROUP = 'split'; conv300.MINSAVE = 8
    def build(cs, sp):
        conv300.CHIPS = set(cs); conv300.SPLIT = set(sp)
        return conv300.build(src, dst, True, False, stg)
    CS, SP = set(), set()
    res = build(CS, SP); hist = [(res, set(CS), set(SP))]; steps = 1; top = limit * mub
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
    def over(x): return max(x[0]['est'] / lim, x[0]['size'] / top)
    if over(hist[-1]) > 1:                                # the last one misses a target: of all tried, both
        res, CS, SP = min(hist, key=lambda x: (max(over(x), 1), x[0]['est']))   # met (lightest), else the least over
    res = build(CS, SP)                                   # (dst holds the last grouping tried)
    res.update(split=len(SP), chiptracks=len(CS), channels=len(chans), steps=steps, ratio=res['size'] / mub)
    return res

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    print(run(a[0], a[1], int(a[2]), float(a[3]) if len(a) > 3 else 3.0, '--stagger' in sys.argv, '--nochip' not in sys.argv))
