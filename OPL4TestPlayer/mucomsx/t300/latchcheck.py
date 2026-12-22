"""Chip state check across the YM2608's frequency latch: a stream against the song's plain 0200
stream (every chip write the driver made, nothing dropped).

The YM2608 keeps a frequency high write (A4h-A6h; ACh-AEh for FM3's slots) in a latch that the next
low write (A0h-A2h; A8h-AAh) commits to that channel with it. Comparing registers address by
address misses a high write that is dropped or moved away from its low write: another channel's
high then reaches this channel. This check models the latch both as one for the chip and as one per
port, and compares, at the end of every tick:
  - each channel's committed block/F-number (both models),
  - every other register's last value,
and, at every key-on (28h with slots on), the channel's committed block/F-number; for FM3 also its three
slot frequencies (A8h-AAh with their latch ACh-AEh: the FM3 special mode plays those).
Key and trigger registers (28h, 10h, ADPCM 00h, SSG/PSG 0Dh ...) are compared as events, in order,
per tick. A song that repeats is compared over two passes.
order_ticks (with --bychannel): the ticks whose key-ons (FM, rhythm, ADPCM, MSX-MUSIC) come in another order
across the channels than in the first file. It is counted, not an error: a 0300 file of more tracks plays
track by track.
The exit code is 1 when the files differ.

  python latchcheck.py plain.mub other.mub [ticks]      (0200 or 0300, by the file's id)
  python latchcheck.py --notes plain.mub other.mub [ticks]   (key-on pitches only, for moved writes)
  python latchcheck.py --bychannel d5.mub song0300.mub [ticks]   (events in order per channel: a 0300
                       file holds each channel's writes in order, not across channels and chips)"""
import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'test'))
import msps, msps300

def writes(path, passes=2, maxticks=None):
    d = open(path, 'rb').read(8)
    if d == b'msPs0300':
        dd, h = msps300.read(path); w, *_ = msps300.play(dd, h, passes=passes, **({'maxticks': maxticks} if maxticks else {}))
        h['v'] = 300
    else:
        dd, h = msps.read(path); w, *_ = msps.play(dd, h, passes=passes)
        h['v'] = 200; h['restores'] = dd[0x20] | dd[0x21] << 8 if h['flags'] & 1 and not h['flags'] & 2 else 0
    return w, h

def first_pass_restores_out(w, h):
    '''a 0200 stream against a 0300 one: the 0200 plays its restore writes (header 20h: so many at the
    head of the loop tick) every time it reaches the loop tick; the 0300 only on the way back from F2h
    (they write the values the chip has the first time). So the first time they are left out here.'''
    n = h.get('restores', 0); L = h['loop_tick']
    if not n: return w
    i = next(i for i, x in enumerate(w) if x[0] == L)
    assert all(x[0] == L for x in w[i:i + n])
    return w[:i] + w[i + n:]

def pair(a, b):
    wa, ha = writes(a); wb, hb = writes(b)
    if ha['v'] == 200 and hb['v'] == 300: wa = first_pass_restores_out(wa, ha)
    if hb['v'] == 200 and ha['v'] == 300: wb = first_pass_restores_out(wb, hb)
    return wa, ha, wb, hb

def event_reg(p, r):
    return (p == 4 and r in (0x28, 0x10)) or (p == 5 and r == 0) or (p == 3 and r == 13) or (p == 4 and r == 13) \
        or (p == 6 and (0x20 <= r <= 0x28 or r == 0x0E)) or (p == 7 and 0xA0 <= r <= 0xA9)

def run(w, upto):
    """-> per tick end: (registers, committed both models); key-on list; events per tick"""
    reg = {}; la = -1; lp = [-1, -1]; l3 = -1; fa = {}; fp = {}
    ends = {}; keys = []; ev = collections.defaultdict(list); last_t = 0
    for t, p, r, v in w:
        if t > upto: break
        while last_t < t:
            ends[last_t] = (dict(reg), dict(fa), dict(fp)); last_t += 1
        if p in (4, 5) and 0xA0 <= r <= 0xAE and r not in (0xA3, 0xA7, 0xAB):
            i = p - 4
            if r >= 0xA4 and r <= 0xA6: la = lp[i] = v
            elif r <= 0xA2: c = i << 2 | (r - 0xA0); fa[c] = la << 8 | v; fp[c] = lp[i] << 8 | v
            elif i == 0 and r >= 0xAC: l3 = v
            elif i == 0: c = 8 | (r - 0xA8); fa[c] = fp[c] = l3 << 8 | v
            continue
        if p == 4 and r == 0x27: v = (v & 0xC0) | 0x2A                # timer bits: the driver's own
        if event_reg(p, r):
            ev[t].append((p, r, v))
            if p == 4 and r == 0x28 and v & 0xF0:
                c = v & 7; c = (c >> 2) << 2 | (c & 3); keys.append((t, v, fa.get(c), fp.get(c), (fa.get(8), fa.get(9), fa.get(10)) if c == 2 else None))
        reg[(p, r, v & 7) if (p == 4 and r == 0x28) else (p, r)] = v      # (28h: each channel's key)
    while last_t <= upto:
        ends[last_t] = (dict(reg), dict(fa), dict(fp)); last_t += 1
    return ends, keys, ev

def by_channel(ev):
    """events of each tick in order per register (28h: per channel): the 0300 converter keeps each
    channel's order, not the order across channels and chips"""
    out = {}
    for t, xs in ev.items():
        m = collections.defaultdict(list)
        for p, r, v in xs: m[(p, r, v & 7) if (p == 4 and r == 0x28) else (p, r)].append(v)
        out[t] = dict(m)
    return out

def check(a, b, upto=None, bychannel=False):
    wa, ha, wb, hb = pair(a, b)
    if upto is None: upto = min(max(t for t, *_ in wa), max(t for t, *_ in wb))
    ea, ka, va = run(wa, upto); eb, kb, vb = run(wb, upto)
    kon = lambda xs: [(p, r, v) for p, r, v in xs if (p == 4 and r == 0x28 and v & 0xF0) or (p == 4 and r == 0x10 and v & 0x3F and not v & 0x80)
                      or (p == 5 and r == 0 and v & 0x80) or (p == 6 and ((0x20 <= r <= 0x28 and v & 0x10) or (r == 0x0E and v & 0x1F)))]
    order = sum(1 for t in set(va) | set(vb) if kon(va.get(t, [])) != kon(vb.get(t, [])) and sorted(kon(va.get(t, []))) == sorted(kon(vb.get(t, []))))
    if bychannel:
        va, vb = by_channel(va), by_channel(vb)
        ka, kb = sorted(ka, key=lambda k: (k[1] & 7, k[0])), sorted(kb, key=lambda k: (k[1] & 7, k[0]))   # (stable: each channel's order)
    bad_end = [t for t in range(upto + 1) if ea[t] != eb[t]]
    bad_key = sum(x != y for x, y in zip(ka, kb)) + abs(len(ka) - len(kb))
    bad_ev = [t for t in set(va) | set(vb) if va.get(t) != vb.get(t)]
    return dict(ticks=upto + 1, keys=len(ka), bad_keys=bad_key, bad_ticks=len(bad_end), first_bad=bad_end[0] if bad_end else -1,
                bad_events=len(bad_ev), first_bad_event=min(bad_ev) if bad_ev else -1, order_ticks=order)

def notes(a, b, upto=None):
    """For a stream whose writes moved in time (converter's stagger / level): each FM channel's
    key-ons in order, with the block/F-number committed at each, against the plain stream."""
    wa, ha, wb, hb = pair(a, b)
    if upto is None: upto = min(max(t for t, *_ in wa), max(t for t, *_ in wb))
    ka = run(wa, upto)[1]; kb = run(wb, upto)[1]
    def per(k):
        m = collections.defaultdict(list)
        for t, v, *x in k: m[v & 7].append((v,) + tuple(x))
        return m
    pa, pb = per(ka), per(kb); bad = 0
    for c in set(pa) | set(pb):
        xa, xb = pa.get(c, []), pb.get(c, []); n = min(len(xa), len(xb))
        bad += sum(x != y for x, y in zip(xa[:n - 1], xb[:n - 1]))     # (the last may fall past upto in one)
    return dict(keys=len(ka), bad_notes=bad)

if __name__ == '__main__':
    if sys.argv[1] == '--notes':
        r = notes(sys.argv[2], sys.argv[3], int(sys.argv[4]) if len(sys.argv) > 4 else None)
        print(' '.join('%s=%s' % kv for kv in r.items()), 'OK' if r['bad_notes'] == 0 else 'DIFF'); sys.exit(1 if r['bad_notes'] else 0)
    bc = '--bychannel' in sys.argv; a = [x for x in sys.argv[1:] if x != '--bychannel']
    r = check(a[0], a[1], int(a[2]) if len(a) > 2 else None, bc)
    good = r['bad_keys'] == r['bad_ticks'] == r['bad_events'] == 0
    print(' '.join('%s=%s' % kv for kv in r.items()), 'OK' if good else 'DIFF'); sys.exit(0 if good else 1)
