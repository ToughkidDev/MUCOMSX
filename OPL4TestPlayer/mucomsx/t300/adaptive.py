"""Per song arrangement for msPs 0300. Every candidate file's frame load is counted exactly
(cost300.py): the larger of the 59.94 Hz and the 50 Hz screen's (--rate=60 or --rate=50: that screen's only),
compared as counted, not rounded. The size limit is LIMIT x the MUB size:
  1. all writes in the common track (as 0200; played by the one-track player, the lightest). When
     it is over the size, harder packing: references that start at a reference, then every
     reference that saves a byte.
  2. while no one-track file within the size is within the target load (20%): one step more from the plain one,
     the better of two:
       - the next chip (most writes still in the common track) gets a chip track (coded as the
         common track, its writes in their order), or
       - the channel with the most writes not yet split gets its own track,
     "better": within the size, the lower load; else the most bytes saved per load added. (Only for
     a song whose plain common track is over the size: splitting makes a file smaller, not lighter.)
  Taken: of the files within the size and the ceiling (30%), the lowest load (loads within the target
  count as equal: then the fewest 16 KB segments, the lowest CPU in steps of 0.5%, the smallest). A song with no such file puts the
  load first: the smallest file within the target, else, within the ceiling, the least size x load^2, else the lightest.
  3. over the target: references moved out of the busiest frames (conv300 PEEL_TO), up to the size limit in
     no more segments, on the two best candidates; the lower load is taken.
References must save more than 8 bytes and start at a frame, except in harder packing.
  python adaptive.py in0200.mub out0300.mub mub_bytes [limit] [--stagger] [--nochip] [--nopeel] [--game] [--rate=60|50] [--dropunused]
--game: the load before the size: when nothing within the size is within the target, the smallest candidate
within the target that needs no more 16 KB segments is taken though it is over the size (without --game the
result only names it: light = size, load, segments, tracks, CPU).
--dropunused: the ADPCM block of a song that starts no sample is left out (for a set of files that need not keep it)."""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300, cost300

def run(src, dst, mub, limit=3.0, stg=False, chips=True, lim=0.20, cap=0.30, peel=True, game=False):
    d, h = conv300.msps.read(src); w, *_ = conv300.msps.play(d, h, passes=1)
    cnt = collections.Counter(); chipof = {}
    for t, p, r, v in w:
        k = conv300.track_of(p, r, v)[0]
        if k == (conv300.K_COM, 0): continue
        cnt[k] += 1; chipof[k] = conv300.CHIPOF[p] if k[0] != conv300.K_FM else 4
    chans = [k for k, n in cnt.most_common()]
    conv300.GROUP = 'split'; conv300.PEEL_LIM = lim; top = limit * mub; tried = []
    def build(cs=(), sp=(), rs=False, ms=8, to=None):
        conv300.CHIPS = set(cs); conv300.SPLIT = set(sp); conv300.REFSTART = rs; conv300.MINSAVE = ms; conv300.PEEL_TO = to
        r = conv300.build(src, dst, False, False, stg)      # (no load levelling: every write stays in its tick)
        r['how'] = (set(cs), set(sp), rs, ms, to); tried.append(r); return r
    res = build()
    if res['size'] > top:
        for rs, ms in ((True, 8), (True, 0)):               # harder packing
            if build(rs=rs, ms=ms)['size'] <= top: break
        CS, SP = set(), set()
        while res['size'] > top and not any(x['size'] <= top and x['est'] <= lim for x in tried):
            cands = []; left = collections.Counter()
            for k in chans:
                if k not in SP and chipof[k] not in CS: left[chipof[k]] += cnt[k]
            nc = left.most_common(1)[0][0] if chips and left else None
            nk = next((k for k in chans if k not in SP), None)
            if nc is not None: cands.append(build(CS | {nc}, SP))
            if nk is not None: cands.append(build(CS, SP | {nk}))
            if not cands: break
            ok = [c for c in cands if c['size'] <= top]
            if ok: res = min(ok, key=lambda c: c['est'])
            else: res = max(cands, key=lambda c: (res['size'] - c['size']) / max(c['est'] - res['est'], 0.002))
            CS, SP = res['how'][:2]
    fit = [x for x in tried if x['size'] <= top and x['est'] <= cap]
    good = lambda x: (max(x['est'], lim), x['segs'], round(x['cpu'] / 0.005), x['size'])     # (CPU in steps of 0.5%)
    over = lambda x: ((0, x['size']) if x['est'] <= lim else (1, x['size'] * x['est'] ** 2) if x['est'] <= cap else (2, x['est'])) + (x['est'],)
    key = good if fit else over
    order = sorted(fit or tried, key=key); best = order[0]
    if peel and best['est'] > lim:
        room = top if fit else 1.05 * best['size']
        for x in order[:2]:
            r = build(*x['how'][:4], to=int(max(room, x['size'])))
            if r['est'] < best['est'] and (fit or r['est'] <= lim or best['est'] > cap or r['size'] <= room): best = r
    g = min((x for x in tried if x['est'] <= lim and x['segs'] <= best['segs']), key=lambda x: x['size'], default=None) if best['est'] > lim else None
    if game and g: best = g
    if best is not tried[-1]: build(*best['how'])           # (dst holds the last one tried)
    res = dict(best, light=g and (g['size'], g['est'], g['segs'], g['tracks'], g['cpu'])); (CS, SP), hard = res['how'][:2], res['how'][2]
    del res['how']
    res.update(frame=res['est'], hard=(hard, best['how'][3]) if hard else None, split=len(SP), chiptracks=len(CS), channels=len(chans), steps=len(tried), ratio=res['size'] / mub)
    return res

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    if '--rate=60' in sys.argv: conv300.RATES = (59.94,)
    if '--rate=50' in sys.argv: conv300.RATES = (50.0,)
    conv300.DROP_UNUSED = '--dropunused' in sys.argv
    print(run(a[0], a[1], int(a[2]), float(a[3]) if len(a) > 3 else 3.0, '--stagger' in sys.argv, '--nochip' not in sys.argv,
              peel='--nopeel' not in sys.argv, game='--game' in sys.argv))
