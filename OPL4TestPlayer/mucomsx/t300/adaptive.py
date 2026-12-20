"""Per song grouping for msPs 0300: all writes in the common track first (as 0200, the lightest to
play); while the file is over LIMIT x the MUB size, the channel with the most writes still in the
common track gets its own track. -> the file at the first grouping within the limit (or every
channel split).   python adaptive.py in0200.mub out0300.mub mub_bytes [limit]"""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300
def run(src, dst, mub, limit=3.0, stg=False):
    d, h = conv300.msps.read(src); w, *_ = conv300.msps.play(d, h, passes=1)
    cnt = collections.Counter(conv300.track_of(p, r, v)[0] for t, p, r, v in w)
    chans = [k for k, n in cnt.most_common() if k != (conv300.K_COM, 0)]
    conv300.GROUP = 'split'; conv300.MINSAVE = 8; conv300.SPLIT = set()
    steps = 0
    while True:
        res = conv300.build(src, dst, True, False, stg)
        steps += 1
        if res['size'] <= limit * mub or len(conv300.SPLIT) == len(chans): break
        nxt = next(k for k in chans if k not in conv300.SPLIT)
        conv300.SPLIT.add(nxt)
    res.update(split=len(conv300.SPLIT), channels=len(chans), steps=steps, ratio=res['size'] / mub)
    return res
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    print(run(a[0], a[1], int(a[2]), float(a[3]) if len(a) > 3 else 3.0, '--stagger' in sys.argv))
