"""Size estimate of a tracker-like layout: the song cut into blocks of B ticks; for each block and
channel, the channel's writes in it (channel-relative, with waits) are a phrase stored once; the song
is an order list: per block, a phrase number per channel (2 bytes). No references inside phrases."""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import conv300
from conv300 import msps
def build(path, B):
    d, h = msps.read(path); w, *_ = msps.play(d, h, passes=1)
    total = h['ticks']; loop = h['loop_tick'] if h['flags'] & 1 else -1
    per = collections.defaultdict(lambda: collections.defaultdict(list))
    for t, p, r, v in w:
        if t < total:
            k, rel, val = conv300.track_of(p, r, v); per[k][t].append((rel, val))
    # blocks aligned at 0 and at the loop tick
    bounds = list(range(0, loop if loop > 0 else total, B)) + (list(range(loop, total, B)) if loop >= 0 else [])
    bounds = sorted(set(bounds)) + [total]
    phrases = {}; order = 0; nch = len(per)
    for bi in range(len(bounds) - 1):
        a, b = bounds[bi], bounds[bi + 1]
        for k, byt in per.items():
            ts = [t for t in range(a, b) if t in byt]
            if not ts: order += 1; continue                       # (an empty phrase: still a number)
            body = bytearray()
            prev = a
            for t in ts:
                gap = t - prev
                if gap: body += bytes([0xE0 + min(gap, 16) - 1]) if gap <= 16 else bytes([0xF0, gap - 1])
                body += conv300.encode_body(k[0], byt[t]); prev = t
            kind = k[0] if k[0] not in (conv300.K_RHY, conv300.K_ADP, conv300.K_OPLR, conv300.K_COM) else (k[0], 'abs')
            phrases.setdefault((kind, bytes(body)), len(phrases)); order += 1
    psize = sum(len(k[1]) + 1 for k in phrases) + 2 * len(phrases)
    return dict(size=psize + 2 * order + 64, phrases=len(phrases), blocks=len(bounds) - 1, channels=nch)
if __name__ == '__main__':
    for B in (16, 32, 64, 128):
        print(B, build(sys.argv[1], B))
