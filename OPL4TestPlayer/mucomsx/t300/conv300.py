"""Prototype converter: a msPs 0200 stream (the D5 one) -> msPs 0300, the multi-track layout of
docs/MUCOMSX_GAME_BGM_DESIGN.TXT. Writes split by channel into tracks, channel-relative registers,
one wait per track, references shared by the tracks of a kind (depth 4), 16 KB segments.
Option: --level (move writes off ticks over 20% of their length, design 3.3). (--screen, putting
the ticks on 60 Hz frames, is kept for comparison only: it breaks the repeats and the file grows;
the player's screen mode plays the ticks due at each frame instead.)
  python conv300.py in0200.mub out0300.mub [--level]
Also writes out0300.mub.expect: the writes each tick (or frame) should make, for the reader check."""
import sys, os, struct, collections, pickle
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'test'))
import msps
import frameload
GENERATOR = 9        # header 36h: the converter's revision (the set of files: 5 the fifth ... 9 the ninth; 0 before)
SEG = 16384; Z = 3579545.0; TB = 2304.0 / 7987200; FR = 1 / 59.94
# track kinds: (handler, channels)
K_COM, K_FM, K_SSG, K_RHY, K_ADP, K_PSG, K_SCC, K_OPLL, K_OPLR, K_CHIP = range(10)   # K_CHIP: one chip, coded as the common track
FMCODE = {0: 0, 1: 1, 2: 2, 4: 3, 5: 4, 6: 5}
CODEOF = [0, 1, 2, 4, 5, 6]
COMPORT = {3: 0, 4: 1, 5: 2, 6: 3, 7: 4}

def track_of(p, r, v):
    """-> (kind, channel), relative register, value; or a key write: (K_FM, c), 'key', slots."""
    if p in (4, 5):
        if p == 4 and r == 0x28:
            c = FMCODE.get(v & 7)
            return ((K_FM, c), 'key', v >> 4) if c is not None else ((K_COM, 0), (p, r), v)
        if p == 4 and r == 0x27: return ((K_COM, 0), 'mode', v & 0xC0)
        if 0x30 <= r <= 0xB6 and (r & 3) != 3: c = (r & 3) + 3 * (p - 4); return ((K_FM, c), r - (r & 3), v)
        if p == 4 and r < 6: return ((K_SSG, r >> 1), r & 1, v)
        if p == 4 and 8 <= r <= 10: return ((K_SSG, r - 8), 8, v)
        if p == 4 and 0x10 <= r < 0x20: return ((K_RHY, 0), r, v)
        if p == 5 and r <= 0x10: return ((K_ADP, 0), r, v)
        return ((K_COM, 0), (p, r), v)
    if p == 3:
        if r < 6: return ((K_PSG, r >> 1), r & 1, v)
        if 8 <= r <= 10: return ((K_PSG, r - 8), 8, v)
        return ((K_COM, 0), (p, r), v)
    if p == 6:
        if 0x10 <= r <= 0x38 and (r & 15) < 9: return ((K_OPLL, r & 15), r & 0xF0, v)
        if r == 0x0E: return ((K_OPLR, 0), r, v)
        return ((K_COM, 0), (p, r), v)
    if p == 7:
        if r < 0xA0: return ((K_SCC, r >> 5), r & 31, v)
        if r <= 0xA9: return ((K_SCC, (r - 0xA0) >> 1), 0xA0 + (r & 1), v)
        if r <= 0xAE: return ((K_SCC, r - 0xAA), 0xAA, v)
        return ((K_COM, 0), (p, r), v)
    raise ValueError((p, r))

INLINE_TO = None                        # see the layout: short references written out up to this file size
NCAND, REFSTART = 64, False             # candidates looked at for a reference; True: a reference may also start at a reference
MINSAVE = 0                             # a reference must save more than this many bytes (CPU vs size)
GROUP = 'channel'                       # 'channel' (a track per channel), 'chip' (a track per chip port), 'split' (the SPLIT channels
SPLIT = set()                           #  get tracks; the rest of a chip in CHIPS goes to that chip's track (K_CHIP, coded as the
CHIPS = set()                           #  common track: 0pppnnnn); the rest to the common track as absolute writes)
CHIPOF = {3: 3, 4: 4, 5: 4, 6: 6, 7: 7}  # chip of a port (YM2608: ports 4 and 5 in one track, keeping their order)
def track_of_chip(p, r, v):
    """--group chip: a track per chip port, absolute registers (handlers with offset 0)."""
    if p == 4 and r == 0x27: return ((K_COM, 0), 'mode', v & 0xC0)
    if p == 4: return ((K_RHY, 0), r, v)          # YM2608 port 0 (abs, hfm0)
    if p == 5: return ((K_ADP, 0), r, v)          # YM2608 port 1 (abs, hfm1)
    if p == 3: return ((K_PSG, 0), r, v)
    if p == 6: return ((K_OPLL, 0), r, v)
    if p == 7: return ((K_SCC, 0), r, v)
    raise ValueError((p, r))
def track_any(p, r, v):
    if GROUP == 'chip': return track_of_chip(p, r, v)
    k, rel, val = track_of(p, r, v)
    if GROUP == 'split' and k != (K_COM, 0) and k not in SPLIT:
        if CHIPOF[p] in CHIPS: return (K_CHIP, CHIPOF[p]), (p, r), v
        return (K_COM, 0), ((p, r) if rel != 'mode' else 'mode'), (v if rel != 'mode' else v & 0xC0)
    return k, rel, val

def keyreg(p, r):
    return (p == 4 and r in (0x28, 0x10, 0x27)) or (p == 5 and r == 0) or (p == 6 and 0x20 <= r <= 0x28) or (p == 7 and 0xA0 <= r <= 0xA9) or (p in (3, 4) and r == 13)

# cost estimate of a tick for the leveling (calibrated later against the simulator)
WCOST = {3: 50, 4: 75, 5: 75, 6: 110, 7: 60}
def cost(ws):
    tr = set(); c = 400
    for p, r, v in ws:
        c += 45 if (p == 4 and r == 0x28) else WCOST[p]; tr.add(track_of(p, r, v)[0])
    return c + 60 * len(tr)

def level(ticks, per, lim=0.20):
    """design 3.3: (a) FM voice/TL writes of a channel keyed off since an earlier tick go to an earlier
    tick of that off time with room; (b) modulation writes of channels not keyed on in the tick wait
    up to 2 ticks, dropped when the same register is written again first."""
    N = len(ticks); cap = [lim * per[i] * Z for i in range(N)]
    on = [False] * 6; off = [0] * 6; offat = []; kon = []
    for i in range(N):
        k = set()
        for p, r, v in ticks[i]:
            if p == 4 and r == 0x28 and (v & 7) in FMCODE:
                c = FMCODE[v & 7]
                if v & 0xF0: on[c] = True; k.add((K_FM, c))
                else: on[c] = False; off[c] = i
        offat.append([None if on[c] else off[c] for c in range(6)]); kon.append(k)
    moved = 0
    for i in range(1, N):
        if cost(ticks[i]) <= cap[i]: continue
        for x in [x for x in ticks[i] if x[0] in (4, 5) and (0x30 <= x[1] <= 0x9F or 0xB0 <= x[1] <= 0xB6) and (x[1] & 3) != 3]:
            if cost(ticks[i]) <= cap[i]: break
            c = (x[1] & 3) + 3 * (x[0] - 4); s0 = offat[i - 1][c]
            if s0 is None: continue
            # the channel must stay off and unwritten between: the write goes just after its last other write
            for j in range(i - 1, s0, -1):
                if any(track_of(*y)[0] == (K_FM, c) and y[:2] == x[:2] for y in ticks[j]): break
                if cost(ticks[j] + [x]) <= cap[j]:
                    ticks[j].append(x); ticks[i].remove(x); moved += 1; break
        if cost(ticks[i]) > cap[i]:
            mod = []
            for x in ticks[i]:
                p, r, v = x; k = track_of(p, r, v)[0]
                if k in kon[i] or keyreg(p, r): continue
                # (not the FM frequency registers: a high write moved apart from its low write
                #  reaches another channel through the YM2608's latch; latchcheck.py)
                if (p in (4, 5) and 0x40 <= r <= 0x4F) or (p in (3, 4) and r <= 10 and r not in (6, 7)) \
                   or (p == 7 and 0xAA <= r <= 0xAE) or (p == 6 and (0x10 <= r <= 0x18 or 0x30 <= r <= 0x38)):
                    mod.append(x)
            while mod and cost(ticks[i]) > cap[i]:
                x = mod.pop(); ticks[i].remove(x); moved += 1
                for j in (i + 1, i + 2):
                    if j >= N: break
                    if any(y[:2] == x[:2] for y in ticks[j]): break          # written again: dropped
                    if any(track_of(*y)[0] == track_of(*x)[0] and keyreg(*y[:2]) for y in ticks[j]):
                        ticks[j].insert(0, x); break                           # before that channel's key
                    if cost(ticks[j] + [x]) <= cap[j] or j == i + 2: ticks[j].insert(0, x); break
    return moved

# the direct track player's cost of a tick, T (fitted to sim300: 1,179,938 ticks of the 212-song
# sample). Before the references are known (stagger): CT + per frame (common/chip track, channel
# track) + per write (in such a track) + per SCC waveform byte. After (est): the same with the
# references entered.
CT, CFC, CFK, CWC, CWK, CWAVE = 255, 1154, 940, 93.6, 101.3, 33.7
ET, EFC, EFK, EW, EWAVE, EREF = 271, 1050, 874, 94, 32, 510
def tcost(ws):
    if not ws: return CT
    c = CT; tr = set(); nwv = collections.Counter(r >> 5 for p, r, v in ws if p == 7 and r < 0xA0)
    for p, r, v in ws:
        k = track_any(p, r, v)[0]; cg = k[0] in (K_COM, K_CHIP)
        if k not in tr: tr.add(k); c += CFC if cg else CFK
        c += CWAVE if (p == 7 and r < 0xA0 and nwv[r >> 5] >= 32) else (CWC if cg else CWK)
    return c
def stagger(ticks, per, loop, lim=0.20):
    """Where a frame-long interval (frameload.py) passes lim of its time, whole channels'
    writes of that tick (FM, SSG, PSG, SCC, MSX-MUSIC; the channel with the most writes first) wait
    one tick: the channel must have no writes in the next tick, and nothing moves onto or off the
    loop tick or the last tick. Writes moved once do not move again. -> notes delayed, ms each"""
    N = len(ticks); fr = Z * FR; moved = set(); delays = []
    cost = [tcost(t) for t in ticks]; starts = []; at = 0.0
    for t in range(N): starts.append(at); at += per[t] * Z
    def worst_window(i):
        # the busiest frame-long interval holding tick i's work (frameload.py)
        return frameload.around(cost, starts, i, fr)
    for i in range(1, N - 1):
        if i + 1 == loop or i == loop: continue
        while worst_window(i) > lim:
            nxt = {track_of(p, r, v)[0] for p, r, v in ticks[i + 1]}
            by = collections.defaultdict(list)
            for x in ticks[i]:
                k = track_of(*x)[0]
                if k[0] in (K_FM, K_SSG, K_PSG, K_SCC, K_OPLL) and k not in nxt and (i, x) not in moved:
                    by[k].append(x)
            if not by: break
            k = max(by, key=lambda k: len(by[k]))
            xs = [x for x in ticks[i] if track_of(*x)[0] == k]
            ticks[i] = [x for x in ticks[i] if track_of(*x)[0] != k]
            ticks[i + 1] = xs + ticks[i + 1]
            for x in xs: moved.add((i + 1, x))
            cost[i] = tcost(ticks[i]); cost[i + 1] = tcost(ticks[i + 1])
            if any(track_of(*x)[1] == 'key' and x[2] & 0xF0 for x in xs) or any(x[0] == 6 and 0x20 <= x[1] <= 0x28 and x[2] & 0x10 for x in xs) \
               or any(x[0] in (3, 4) and 8 <= x[1] <= 10 and x[2] for x in xs) or any(x[0] == 7 and 0xAA <= x[1] <= 0xAE and x[2] for x in xs):
                delays.append(per[i] * 1000)
    return delays

def encode_body(kind, ws, nw=None):
    """ws: [(rel, v)] or ('key', n) / ('mode', m) / ((p, r), v) for the common track -> bytes."""
    b = bytearray(); i = 0
    def wave(j):
        r = ws[j][0]
        if kind == K_SCC: return r == 0 and j + 32 <= len(ws) and [x[0] for x in ws[j:j + 32]] == list(range(32))
        return kind in (K_COM, K_CHIP) and isinstance(r, tuple) and r[0] == 7 and r[1] % 32 == 0 and r[1] < 0xA0 and j + 32 <= len(ws) \
            and [x[0] for x in ws[j:j + 32]] == [(7, r[1] + q) for q in range(32)]
    while i < len(ws):
        rel, v = ws[i]
        # a whole SCC waveform (32 bytes in order): 90h, its first register, the 32 values
        if wave(i):
            if nw is not None: nw.append(32)
            b += bytes([0x90, rel if kind == K_SCC else rel[1]]) + bytes(x[1] for x in ws[i:i + 32]); i += 32; continue
        if rel == 'key': b.append(0x80 | v); i += 1; continue
        if rel == 'mode': b += bytes([0xF7, v]); i += 1; continue
        if kind in (K_COM, K_CHIP):
            p, r = rel; k = 1
            while k < 16 and i + k < len(ws) and isinstance(ws[i + k][0], tuple) and ws[i + k][0][0] == p and not wave(i + k): k += 1
            b.append(COMPORT[p] << 4 | (k - 1))
            for x in range(k): b += bytes([ws[i + x][0][1], ws[i + x][1]])
        else:
            k = 1
            while k < 64 and i + k < len(ws) and isinstance(ws[i + k][0], int) and not wave(i + k): k += 1
            b.append(k - 1)
            for x in range(k): b += bytes([ws[i + x][0], ws[i + x][1]])
        i += k
    return bytes(b)

WAVEFILL = 8                            # a channel's SCC waveform with this many bytes or more written in a tick
def wavefill(ticks, loop, sccp):        #  is completed to all 32 (90h): the others rewritten with their values
    """Only values known for sure: written earlier in the tick order, and for a tick in the repeat, at
    or after the loop tick (the second time round the bytes before it may differ). -> waves filled"""
    st = {}; filled = 0
    for t, ws in enumerate(ticks):
        if t == loop: st = {}
        grp = collections.defaultdict(dict)
        for p, r, v in ws:
            if p == 7 and r < (0xA0 if sccp else 0x80): grp[r & 0xE0][r] = v
        for base, regs in grp.items():
            if WAVEFILL <= len(regs) < 32 and all(base + j in regs or base + j in st for j in range(32)):
                first = next(i for i, x in enumerate(ws) if x[0] == 7 and x[1] & 0xE0 == base and x[1] < 0xA0)
                rest = [x for x in ws if not (x[0] == 7 and x[1] & 0xE0 == base and x[1] < 0xA0)]
                full = [(7, base + j, regs.get(base + j, st.get(base + j))) for j in range(32)]
                ws[:] = rest[:first] + full + rest[first:]; filled += 1
        for p, r, v in ws:
            if p == 7 and r < 0xA0: st[r] = v
    return filled

def build(src, dst, do_level=False, screen=False, do_stagger=False):
    d, h = msps.read(src)
    assert d[:8] == b'msPs0200'
    w, *_ = msps.play(d, h, passes=1)
    total = h['ticks']; loop = h['loop_tick'] if h['flags'] & 1 else -1
    ticks = [[] for _ in range(total)]
    for t, p, r, v in w:
        if t < total: ticks[t].append((p, r, v))
    # the restore writes (0200 header 20h: so many writes at the head of the loop tick, put there for
    # the way back from the loop's end) leave the stream: each track's go into its re-entry block,
    # which the loop table points to (the block ends with F4h, a jump to the track's loop frame), so
    # the first pass through the loop tick does not play them
    nres = struct.unpack_from('<H', d, 0x20)[0] if loop >= 0 and not h['flags'] & 2 else 0
    restores = ticks[loop][:nres] if nres else []
    if nres: ticks[loop] = ticks[loop][nres:]
    # tick lengths: timer B with the 26h writes (the new value from the next interval on)
    nb = h['timer'] if not h['flags'] & 0x10 else 198; per = []
    for t in range(total):
        per.append((256 - nb) * TB)
        for p, r, v in ticks[t]:
            if p == 4 and r == 0x26 and not h['flags'] & 0x10: nb = v
    filled = wavefill(ticks, loop, bool(h['flags'] & 8)) if WAVEFILL else 0
    moved = level(ticks, per) if do_level and not screen else 0
    delays = stagger(ticks, per, loop) if do_stagger and not screen else []
    if screen:
        at = [0.0]
        for x in per: at.append(at[-1] + x)
        nfr = int(at[total] / FR) + 1
        frames = [[] for _ in range(nfr)]
        for t in range(total):
            f = int(at[t] / FR)
            for x in ticks[t]:
                if x[0] == 4 and x[1] == 0x26: continue                        # no timer in screen mode
                if not keyreg(x[0], x[1]): frames[f][:] = [y for y in frames[f] if y[:2] != x[:2]]
                frames[f].append(x)
        loop = int(at[loop] / FR) if loop >= 0 else -1
        ticks = frames; total = nfr
    # tracks
    tr = collections.OrderedDict()
    # a channel written only in tick 0 (setup) gets no track: its writes go to the common track
    busy = {track_any(p, r, v)[0] for t in ticks[1:] + [restores] for p, r, v in t}
    def assign(p, r, v):
        k, rel, val = track_any(p, r, v)
        if k not in busy and k != (K_COM, 0) and rel not in ('key', 'mode'): return (K_COM, 0), (p, r), v
        if k not in busy and rel == 'key': return (K_COM, 0), (p, r), v
        return k, rel, val
    order = sorted({assign(p, r, v)[0] for t in ticks + [restores] for p, r, v in t} | {(K_COM, 0)})
    for k in order: tr[k] = collections.defaultdict(list)
    for t, ws in enumerate(ticks):
        for p, r, v in ws:
            k, rel, val = assign(p, r, v); tr[k][t].append((rel, val))
    rest = collections.defaultdict(list)
    for p, r, v in restores:
        k, rel, val = assign(p, r, v); rest[k].append((rel, val))
    # frames per track (a frame at tick 0 for every track); a wait over 256 ticks is F6h ll hh;
    # the loop starts each track at its first frame at or after the loop tick (loopat: that frame, and
    # the ticks from the loop tick to it)
    trframes = collections.OrderedDict(); loopframe = {}; loopwait = {}; frat = collections.Counter(); tsof = {}; w90 = collections.Counter()
    for k, byt in tr.items():
        ts = sorted(set(byt) | {0} | ({loop} if loop >= 0 and k == (K_COM, 0) else set()))   # the common track has a frame at the loop tick
        fl = []
        for j, t in enumerate(ts):
            if loop >= 0 and t >= loop and k not in loopframe: loopframe[k] = len(fl); loopwait[k] = t - loop
            nw = []; body = encode_body(k[0], byt.get(t, []), nw)
            frat[(t, k[0] in (K_COM, K_CHIP))] += 1; w90[t] += sum(nw)
            wait = (ts[j + 1] if j + 1 < len(ts) else total) - t
            while wait > 65536:                                   # (longer: empty frames of 65,536)
                fl.append(body + bytes([0xF6, 255, 255])); body = b''; wait -= 65536
            if wait <= 16: body += bytes([0xE0 + wait - 1])
            elif wait <= 256: body += bytes([0xF0, wait - 1])
            else: body += bytes([0xF6, (wait - 1) & 255, (wait - 1) >> 8])
            fl.append(body)
        trframes[k] = fl; tsof[k] = ts
    # units with references (depth 2), shared by the tracks of a kind
    units = {}; ids = {}; starts = collections.defaultdict(list); allunits = []; nrefs = 0
    for k, fl in trframes.items():
        kind = k[0] if k[0] not in (K_RHY, K_ADP, K_OPLR) else 100 + k[0]
        fid = [ids.setdefault((kind, f), len(ids)) for f in fl]
        lf = loopframe.get(k, -1); ul = []; i = 0; n = len(fl)
        while i < n:
            lim = lf if lf > i else n
            best = None; bs = 0
            for q in starts[(kind, fid[i])][-NCAND:][::-1]:
                m = b = cnt = dep = 0; pidx = q
                while pidx < len(allunits) and cnt < 256:
                    u = allunits[pidx]
                    if u is None or u['depth'] >= 4 or i + m + u['n'] > lim: break
                    if fid[i + m:i + m + u['n']] != u['fid']: break
                    m += u['n']; b += u['size']; cnt += 1; dep = max(dep, u['depth']); pidx += 1
                if b - 5 > max(bs, MINSAVE): bs = b - 5; best = (q, m, cnt, dep)
            if best:
                q, m, cnt, dep = best
                u = dict(n=m, fid=fid[i:i + m], size=5, depth=dep + 1, target=q, count=cnt, start=i, track=k)
                nrefs += 1
                if REFSTART and dep + 1 < 4: starts[(kind, fid[i])].append(len(allunits))
            else:
                u = dict(n=1, fid=fid[i:i + 1], size=len(fl[i]), depth=0, target=None, start=i, track=k, body=fl[i])
                starts[(kind, fid[i])].append(len(allunits))
            u['idx'] = len(allunits); allunits.append(u); ul.append(u); i += u['n']
        allunits.append(None)                                   # no unit spans two tracks
        units[k] = ul
    # layout
    def lay():
        s = bytearray(); where = {}
        def room(size):
            used = len(s) % SEG
            if used + size <= SEG - 1: return
            s.append(0xF5)
            while len(s) % SEG: s.append(0)
        tstart = {}; deepest = 0; tailat = {}
        for k, ul in units.items():
            first = True
            for u in ul:
                room(u['size'] + (0 if not first else 0))
                if first: tstart[k] = (len(s) // SEG, len(s) % SEG); first = False
                where[u['idx']] = (len(s) // SEG, len(s) % SEG)
                if u['target'] is None: s += u['body']
                else:
                    sg, ad = where[u['target']]; s += bytes([0xF1, sg, ad & 255, ad >> 8, u['count'] - 1]); deepest = max(deepest, u['depth'])
            tail = bytes([0xF2]) if (loop >= 0 and k == (K_COM, 0)) else bytes([0xF3])
            room(len(tail)); tailat[k] = (len(s) // SEG, len(s) % SEG); s += tail
        # re-entry blocks: the track's restore writes, the wait to its loop frame (when it has none at
        # the loop tick), F4h ss ll hh to that frame (or to its F3h: nothing after the loop tick)
        rpos = {}; rbytes = 0
        for k in units:
            if not rest.get(k): continue
            b = bytearray(encode_body(k[0], rest[k]))
            if k in loopframe:
                lu = next(u for u in units[k] if u['start'] == loopframe[k]); tsg, tad = where[lu['idx']]; wt = loopwait[k]
            else: (tsg, tad), wt = tailat[k], 0
            assert wt <= 65536
            if wt: b += bytes([0xE0 + wt - 1]) if wt <= 16 else bytes([0xF0, wt - 1]) if wt <= 256 else bytes([0xF6, (wt - 1) & 255, (wt - 1) >> 8])
            b += bytes([0xF4, tsg, tad & 255, tad >> 8])
            room(len(b)); rpos[k] = (len(s) // SEG, len(s) % SEG); s += b; rbytes += len(b)
        assert len(s) <= 255 * SEG
        table = bytearray()
        for k in units:
            sg, ad = tstart[k]
            if loop >= 0 and k in loopframe:
                lu = next(u for u in units[k] if u['start'] == loopframe[k]); lsg, lad = where[lu['idx']]; lw = loopwait[k] + 1
            else: lsg, lad = tailat[k]; lw = 65535                   # nothing after the loop tick: asleep
            if k in rpos: (lsg, lad), lw = rpos[k], 1                # its re-entry block, at the loop tick
            table += bytes([k[0], k[1], sg, ad & 255, ad >> 8, lsg, lad & 255, lad >> 8, lw & 255, lw >> 8, 0, 0])
        return s, where, tstart, tailat, deepest, rpos, rbytes, table
    s, where, tstart, tailat, deepest, rpos, rbytes, table = lay()
    # short references written out (INLINE_TO: the file may grow to so many bytes, in no more segments):
    # a reference to one unit of writes becomes those writes where it saves the most F1h entered per
    # byte added (entered: so many times in a pass of the song, through the references holding it)
    ninl = 0
    if INLINE_TO:
        def size_of(s, table): return 64 + len(table) + (len(d[h['tags']:h['tags'] + h['tag_size']]) if h['tags'] else 0) + len(s)
        segs0 = (len(s) + SEG - 1) // SEG; room0 = INLINE_TO - size_of(s, table)
        runs = collections.Counter()
        for ul in units.values():
            for u in ul: runs[u['idx']] += 1
        for u in reversed([x for x in allunits if x is not None]):
            if u['target'] is not None and runs[u['idx']]:
                for j in range(u['target'], u['target'] + u['count']): runs[j] += runs[u['idx']]
        cands = [u for u in allunits if u is not None and u['target'] is not None and u['count'] == 1
                 and allunits[u['target']]['target'] is None and runs[u['idx']]]
        cands.sort(key=lambda u: -runs[u['idx']] / max(len(allunits[u['target']]['body']) - 5, 0.5))
        pick = []; used = 0
        for u in cands:
            add = len(allunits[u['target']]['body']) - 5
            if used + add <= room0: pick.append(u); used += add
        saved = {}
        def depths():                                     # (a reference's depth: 1 + the deepest unit it plays)
            for u in allunits:
                if u is not None and u['target'] is not None:
                    u['depth'] = 1 + max(allunits[j]['depth'] for j in range(u['target'], u['target'] + u['count']))
        while pick:
            for u in pick:
                saved[u['idx']] = (u['target'], u['size'], u['depth'])
                u['body'] = allunits[u['target']]['body']; u['size'] = len(u['body']); u['target'] = None; u['depth'] = 0
            depths(); r = lay()
            if size_of(r[0], r[7]) <= INLINE_TO and (len(r[0]) + SEG - 1) // SEG <= segs0:
                s, where, tstart, tailat, deepest, rpos, rbytes, table = r; ninl = len(pick); break
            for u in pick:                                # (over: back, and half as many)
                u['target'], u['size'], u['depth'] = saved[u['idx']]; u.pop('body')
            depths(); pick = pick[:len(pick) // 2]
        if not ninl: s, where, tstart, tailat, deepest, rpos, rbytes, table = lay()
    tags = d[h['tags']:h['tags'] + h['tag_size']] if h['tags'] else b''
    out = bytearray(64)
    out[0:8] = b'msPs0300'; out[8] = (h['flags'] & 0xE9) | (1 if loop >= 0 else 0); out[9] = h['chips']
    out[0x0A] = h['timer']; out[0x0B] = 2 if screen else 1
    struct.pack_into('<II', out, 0x0C, total, loop if loop >= 0 else 0xFFFFFFFF)
    out[0x14] = len(units); out[0x15] = (len(s) + SEG - 1) // SEG
    pos = 64; struct.pack_into('<II', out, 0x20, pos, len(table)); out += table; pos += len(table)
    if tags: struct.pack_into('<II', out, 0x28, pos, len(tags)); out += tags; pos += len(tags)
    struct.pack_into('<II', out, 0x18, pos, len(s)); out += s
    # 30h: the most writes in a tick: the first pass (1..N-1), and the way back from F2h (the loop tick
    # with its restores: L..N-1; a song looping to tick 0 plays tick 0 again in the repeat)
    mx = max((len(t) for t in ticks[1:]), default=0)
    if loop >= 0: mx = max(mx, len(ticks[loop]) + len(restores))
    struct.pack_into('<HH', out, 0x30, min(mx, 65535), min(len(ticks[0]), 65535)); out[0x34] = deepest
    out[0x36] = GENERATOR
    # 37h: what a player must know (a set bit it does not know: refuse before tick 0): bit0 F4h (re-entry
    # blocks), bit1 the ADPCM block with the range table and CRC (form 4 of the format text)
    out[0x37] = (1 if rpos else 0) | (2 if struct.unpack_from('<I', d, 0x3C)[0] else 0)
    tail = struct.unpack_from('<H', d, 0x22)[0] if loop < 0 else 0   # the tail after F3h (0200 22h, ms): 35h in 50 ms (FFh: still sounding at 10 s)
    out[0x35] = 255 if tail == 0xFFFF else min(254, (tail + 49) // 50)
    ao, an = struct.unpack_from('<II', d, 0x38)     # the ADPCM block, as the 0200 file has it
    size = len(out)                                 # (the size without it: the sample data is not the stream's)
    if an: struct.pack_into('<II', out, 0x38, len(out), an); out += d[ao:ao + an]
    open(dst, 'wb').write(out)
    pickle.dump(dict(ticks=ticks, loop=loop, total=total, per=None if screen else per, reentry=restores,
                     group=GROUP, split=set(SPLIT), chips=set(CHIPS)), open(dst + '.expect', 'wb'))
    # the frame load the cost model expects (frameload.py, as sim300)
    est = 0.0
    if not screen:
        memo = {}
        def entries(q, cnt):                              # references entered at each frame of cnt units from q
            if (q, cnt) in memo: return memo[(q, cnt)]
            e = []
            for u in allunits[q:q + cnt]:
                e += [0] * u['n'] if u['target'] is None else entries(u['target'], u['count'])[:]
                if u['target'] is not None: e[len(e) - u['n']] += 1
            memo[(q, cnt)] = e; return e
        refat = collections.Counter()
        for k, ul in units.items():
            e = entries(ul[0]['idx'], len(ul)) if ul else []
            for i, x in enumerate(e):
                if x: refat[tsof[k][i]] += x
        cost = [ET + EFC * frat[(t, True)] + EFK * frat[(t, False)] + EREF * refat[t]
                + EW * (len(ticks[t]) - w90[t]) + EWAVE * w90[t] for t in range(1, total)]
        dur = [per[t] * Z for t in range(1, total)]
        est, _ = frameload.busiest(cost, dur, Z * FR)
    return dict(size=size, adpcm=an, stream=len(s), tracks=len(units), refs=nrefs, segs=out[0x15], moved=moved,
                staggered=len(delays), stagger_ms=round(max(delays), 2) if delays else 0, est=round(est, 4), wavefill=filled,
                restores=nres, rtracks=len(rpos), rbytes=rbytes, tail=out[0x35], inlined=ninl)

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    if '--chip' in sys.argv: GROUP = 'chip'
    for x in sys.argv:
        if x.startswith('--minsave='): MINSAVE = int(x.split('=')[1])
    print(build(a[0], a[1], '--level' in sys.argv, '--screen' in sys.argv, '--stagger' in sys.argv))
