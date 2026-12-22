"""Reader check: the writes msps300 reads, tick by tick (as multisets: the order across tracks
differs from the driver's), against what conv300 meant (.expect). Two passes for a song that repeats.
And header 30h against the most writes of a played tick."""
import sys, pickle, collections, struct
sys.path.insert(0, __import__('os').path.dirname(__file__) or '.')
import msps300, conv300
def keyed(p, r, v): return (p, r, v if not (p == 4 and r == 0x27) else (v & 0xC0) | 0x2A)
def check(path):
    d, h = msps300.read(path); e = pickle.load(open(path + '.expect', 'rb'))
    if 'group' in e: conv300.GROUP, conv300.SPLIT, conv300.CHIPS = e['group'], e['split'], e['chips']   # the song's grouping
    out, loops, deep = msps300.play(d, h, passes=2)
    got = collections.defaultdict(list)
    for t, p, r, v in out: got[t].append(keyed(p, r, v))
    ticks = e['ticks']; total = e['total']; loop = e['loop']
    busy = {conv300.track_any(*x)[0] for t in ticks[1:] for x in t}
    n = total if loop < 0 else loop + 2 * (total - loop)
    bad = 0
    for t in range(n):
        src = t if t < total else loop + (t - total) % (total - loop)
        ws = (e.get('reentry', []) if t >= total and src == loop else []) + ticks[src]   # (the restores: on the way back only)
        want = sorted(keyed(*x) for x in ws); g = sorted(got.get(t, []))
        if want != g:
            bad += 1
            if bad <= 3: print('tick', t, 'want', want[:6], 'got', g[:6])
            continue
        # within a channel (track) the order is kept
        def bytrack(ws):
            m = collections.defaultdict(list)
            for x in ws:
                k = conv300.track_any(*x)[0]
                m[k if k in busy or k == (conv300.K_COM, 0) else (conv300.K_COM, 0)].append(x)
            return m
        if bytrack([keyed(*x) for x in ws]) != bytrack(got.get(t, [])):
            bad += 1
            if bad <= 3: print('order differs in tick', t)
    # header 30h: the most writes of a played tick (after tick 0, the way back from F2h included)
    mx = max((len(g) for t, g in got.items() if t >= 1), default=0)
    if mx != struct.unpack_from('<H', d, 0x30)[0]:
        bad += 1; print('30h', struct.unpack_from('<H', d, 0x30)[0], 'played', mx)
    return bad, len(out), deep
if __name__ == '__main__':
    if '--chip' in sys.argv: conv300.GROUP = 'chip'
    r = check(sys.argv[1]); print(r); sys.exit(1 if r[0] else 0)      # (bad, writes, deepest reference)
