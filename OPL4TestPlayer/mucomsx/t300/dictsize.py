"""Size estimate of a dictionary layout: each tick's frame is a list of chunk numbers (a chunk =
one channel's writes in that tick, channel-relative so phrases share across channels), the chunks
stored once; frames repeat by reference (the 0200 greedy unit search). -> bytes"""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300
from conv300 import msps
def build(path):
    d, h = msps.read(path); w, *_ = msps.play(d, h, passes=1)
    total = h['ticks']; loop = h['loop_tick'] if h['flags'] & 1 else -1
    ticks = [[] for _ in range(total)]
    for t, p, r, v in w:
        if t < total: ticks[t].append((p, r, v))
    chunks = {}; frames = []; ft = []
    for t in range(total):
        if not ticks[t] and t not in (0, loop): continue
        per = collections.OrderedDict()
        for p, r, v in ticks[t]:
            k, rel, val = conv300.track_of(p, r, v)
            per.setdefault(k, []).append((rel, val))
        refs = []
        for k, ws in per.items():
            body = conv300.encode_body(k[0] if k[0] != conv300.K_COM else conv300.K_COM, ws)
            key = (k[0] if k[0] not in (conv300.K_RHY, conv300.K_ADP, conv300.K_OPLR, conv300.K_COM) else (k[0], 'abs'), body)
            cid = chunks.setdefault(key, len(chunks))
            refs.append((cid, k[1]))
        frames.append(refs); ft.append(t)
    big = len(chunks) > 255
    out = []
    for j, refs in enumerate(frames):
        wait = (ft[j + 1] if j + 1 < len(ft) else total) - ft[j]
        b = bytes([len(refs)])
        for cid, ch in refs: b += (bytes([cid >> 8, cid & 255, ch]) if big else bytes([cid, ch]))
        b += bytes([0xE0 + wait - 1]) if wait <= 16 else (bytes([0xF0, wait - 1]) if wait <= 256 else bytes([0xF6, 0, 0]))
        out.append(b)
    # frame references (greedy, depth 4) as in 0200
    ids = {}; fid = [ids.setdefault(f, len(ids)) for f in out]
    lf = ft.index(loop) if loop in ft else -1
    units = []; starts = collections.defaultdict(list); size = 0; i = 0; n = len(out)
    while i < n:
        lim = lf if lf > i else n; best = None; bs = 0
        for q in starts[fid[i]][-64:][::-1]:
            m = b = cnt = dep = 0; p = q
            while p < len(units) and cnt < 256:
                u = units[p]
                if u[3] >= 4 or i + m + u[1] > lim: break
                if fid[i + m:i + m + u[1]] != u[2]: break
                m += u[1]; b += u[0]; cnt += 1; dep = max(dep, u[3]); p += 1
            if b - 5 > max(bs, 8): bs = b - 5; best = (m, dep)
        if best: units.append((5, best[0], fid[i:i + best[0]], best[1] + 1)); size += 5; i += best[0]
        else:
            units.append((len(out[i]), 1, fid[i:i + 1], 0)); starts[fid[i]].append(len(units) - 1); size += len(out[i]); i += 1
    dsize = sum(len(k[1]) for k in chunks) + 2 * len(chunks)        # bodies + a pointer table
    return dict(size=size + dsize + 64, frames=size, dict=dsize, chunks=len(chunks), nframes=n)
if __name__ == '__main__':
    print(build(sys.argv[1]))
