"""player300.asm (one track: player300c.asm) on a msPs 0300 stream in the z80 module with MSX timing (M1 waits), as sim200.py:
YM2608 waits (17 / 83 master clocks), YM2413 waits (12 / 84 clocks), timer-B interrupts reloading
26h at each overflow. Checks the writes against msps300.py (order included). frame: the frame load (frameload.py);
frameavg: the earlier measure (ticks covering a frame, averaged); first: the first tick, apart;
frametick: a tick of the busiest frame interval; peaks: the five busiest intervals with no tick in common
(load:first-last tick); frame50: the load for a 50 Hz frame; keyspreadT: the widest FM chord (T from the
tick's first YM2608 key on to its last, after tick 0), its tick, when that tick is due (ms after tick 0's end), its first
and last key on, end of work and length (T from the interrupt), its channels; late: ticks whose work
ends after the next interrupt; slackT: the least time left before it.
  python sim300.py SONG.mub [seconds]   -> one line; per tick list to SONG.mub.sim"""
import os, sys, struct
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'test')); sys.path.insert(0, HERE)
import z80, msps300, frameload
Z = 3579545.0; PHI = 7987200.0
A2D, D2A = 17 * Z / PHI, 83 * Z / PHI
LA2D, LD2A = 12, 84
STEPB = 2304 * Z / PHI
PFX = {0xCB, 0xED, 0xDD, 0xFD}
OPNA0, OPNA1, OPLLP = 0x14, 0x16, 0x7C
K_COM, K_FM, K_SSG, K_RHY, K_ADP, K_PSG, K_SCC, K_OPLL, K_OPLR, K_CHIP = range(10)
CODEOF = [0, 1, 2, 4, 5, 6]

def symbols(name='player300'):
    sym = {}
    for line in open(os.path.join(HERE, name + '.sym')):
        p = line.split()
        if len(p) == 3: sym[p[0].lower()] = int(p[2].rstrip('Hh'), 16)
    return sym

def tracks(m, mem, SYM, h, nsegs, sccp):
    """the host's setup of player300.asm: the track blocks, the wheel, the loop table"""
    TRK = 0xD100
    mem[SYM['ntrk']] = h['ntracks']; mem[SYM['seg']] = 0 if nsegs == 1 else 0xFF; mem[SYM['base']] = 0
    m.set_memory_block(0xD800, bytes(1024)); mem[SYM['nbyte']] = (h['ntracks'] + 7) // 8
    if h['ntracks'] > 8:                                     # more than 8 tracks: the two jumps
        m.set_memory_block(SYM['tkn'] + 1, struct.pack('<H', SYM['tkm']))
        m.set_memory_block(SYM['tkx'] + 1, struct.pack('<H', SYM['tkb']))
    for i, (k, c, sg, lo, hi) in enumerate(h['tracks']):
        b = bytearray(32)
        hnd = {K_COM: 'cgrp', K_FM: 'hfm0' if c < 3 else 'hfm1', K_SSG: 'hssg', K_RHY: 'hfm0', K_ADP: 'hfm1',
               K_PSG: 'hpsg', K_SCC: 'hsccc' if sccp or c < 4 else 'hscc5', K_OPLL: 'hopl', K_OPLR: 'hopl',
               K_CHIP: 'cgrp'}[k]                                 # a chip track: coded as the common track
        b[0] = 0; b[4] = 0                                   # no rounds, slot 0: plays at tick 0
        b[1] = sg; struct.pack_into('<H', b, 2, 0x4000 + lo + 256 * hi)
        b[5] = 1 << (i & 7); b[6] = 0xD8 + (i >> 3); struct.pack_into('<H', b, 7, SYM[hnd])
        if k == K_FM: b[9] = c % 3; b[11] = CODEOF[c]
        if k in (K_SSG, K_PSG): b[9] = c; b[10] = 2 * c
        if k == K_OPLL: b[9] = c
        if k == K_SCC: b[9] = 32 * c; b[10] = (SYM['scct'] >> 8) + c
        b[12] = 1 if k == K_COM else 0
        b[13] = i >> 3; b[31] = 14
        m.set_memory_block(TRK + 32 * i, bytes(b))
        mem[0xD800 + 256 * (i >> 3)] |= 1 << (i & 7)         # wheel slot 0
        lsg, lad, lw = h['loops'][i]                          # loop table: address, segment, D low, rounds, D = 0
        D = lw - 1
        m.set_memory_block(SYM['loopt'] + 6 * i, bytes([(0x4000 + lad) & 255, (0x4000 + lad) >> 8, lsg, D & 255, ((D - 1) >> 8) if D else 0, 1 if D == 0 else 0]))

def run(path, secs=1e9, verify=True, one=True):
    d, h = msps300.read(path)
    one = one and h['ntracks'] == 1                          # one track: player300c.asm (else, or one=False: player300.asm)
    name = 'player300c' if one else 'player300'; SYM = symbols(name)
    s = d[h['stream']:h['stream'] + h['stream_size']]
    segs = [s[i:i + 16384].ljust(16384, b'\0') for i in range(0, len(s), 16384)]
    loop = bool(h['flags'] & 1)
    m = z80.Z80Machine(); mem = m.memory
    m.set_memory_block(0xC000, open(os.path.join(HERE, name + '.bin'), 'rb').read())
    sccp = bool(h['flags'] & 8)
    if not sccp:                                             # an SCC: the two jumps of the common track
        m.set_memory_block(SYM['csccv'] + 1, struct.pack('<H', SYM['cscc']))
        m.set_memory_block(SYM['csccw'] + 1, struct.pack('<H', SYM['sccws']))
        if not one:                                          #  and the channel tracks' page and tables
            mem[SYM['hsccb'] + 1] = 0x98
            for c in range(5):
                for r in (0xA0, 0xA1, 0xAA): mem[SYM['scct'] + 256 * c + r] -= 0x20
    # the host's setup: a stream of one segment skips the segment code; track blocks, waits
    if len(segs) == 1:                                       # (segment 0 mapped by the host)
        mem[SYM['seg']] = 0; m.set_memory_block(0x4000, segs[0])
        mem[SYM['map']] = 0xC9
    if one:                                                  # the start; the loop position (the common track's loop
        k, c, sg, lo, hi = h['tracks'][0]; lsg, lad, lw = h['loops'][0]      #  frame is at the loop tick: no wait)
        assert k == K_COM and (lw == 1 or not loop)
        if len(segs) > 1: mem[SYM['seg']] = sg; m.set_memory_block(0x4000, segs[sg])
        m.set_memory_block(SYM['ptr'], struct.pack('<H', 0x4000 + lo + 256 * hi))
        m.set_memory_block(SYM['loopa'], struct.pack('<H', 0x4000 + lad)); mem[SYM['loopg']] = lsg
    else: tracks(m, mem, SYM, h, len(segs), sccp)
    m.set_memory_block(0x0100, bytes([0xCD]) + struct.pack('<H', SYM['irqb']) + b'\0')
    m.set_memory_block(0x0110, bytes([0xCD]) + struct.pack('<H', SYM['tick']) + b'\0')
    m.sp = 0xF000
    st = dict(now=0.0, pre=0.0, ft0=0, latch={}, writes=[], tick=0, viol=0, oviol=0, maps=0, NB=None,
              opfree=-1e9, opaddr=-1e9, olfree=-1e9, oladdr=-1e9, ack=False, keys=[], t0=0.0, spread=(0, 0), spreadinfo=None, late=0, slack=(1e9, 0))
    def now(): return st['pre'] + (m.frame_tick - st['ft0']) % 100000
    def scc_reg(a):
        if a >= 0xB800: return a - 0xB800
        o = a - 0x9800
        return o if o < 0x80 else (o + 0x20 if o < 0xE0 else 0xC0)
    def out(port, v):
        p = port & 0xFF; t = now()
        if p in (OPNA0, OPNA1):
            if t < st['opfree']: st['viol'] += 1
            st['latch'][p] = v; st['opaddr'] = t
        elif p in (OPNA0 + 1, OPNA1 + 1):
            if t < st['opaddr'] + A2D: st['viol'] += 1
            st['opfree'] = t + D2A
            r = st['latch'].get(p - 1, 0); pn = 4 if p == OPNA0 + 1 else 5
            if pn == 4 and r == 0x27 and st['ack']: st['ack'] = False; return
            if pn == 4 and r == 0x26: st['NB'] = v
            if pn == 4 and r == 0x28 and v & 0xF0: st['keys'].append((t - st['t0'], v & 7))     # an FM key on: when, in the tick
            st['writes'].append((st['tick'], pn, r, v))
        elif p == OPLLP:
            if t < st['olfree']: st['oviol'] += 1
            st['latch'][p] = v; st['oladdr'] = t
        elif p == OPLLP + 1:
            if t < st['oladdr'] + LA2D: st['oviol'] += 1
            st['olfree'] = t + LD2A
            st['writes'].append((st['tick'], 6, st['latch'].get(p - 1, 0), v))
        elif p == 0xA0: st['latch'][p] = v
        elif p == 0xA1: st['writes'].append((st['tick'], 3, st['latch'].get(0xA0, 0), v))
        elif p == 0xFD: m.set_memory_block(0x4000, segs[v]); st['maps'] += 1
    def wr(a, v): st['writes'].append((st['tick'], 7, scc_reg(a), v))
    m.set_output_callback(out); m.set_input_callback(lambda p: 0xFF); m.set_write_callback(wr)
    m.mark_addrs(0x8000, 0x4000, m.WRITE_MARK)
    def call(entry):
        m.pc = entry; stop = entry + 3; start = st['now']
        while True:
            st['pre'] = st['now'] + (2 if mem[m.pc] in PFX else 1); st['ft0'] = m.frame_tick
            m.ticks_to_stop = 1; m.run()
            st['now'] = st['pre'] + (m.frame_tick - st['ft0']) % 100000
            if m.pc == stop: return st['now'] - start
            if mem[m.pc] == 0x76 and m.pc >= 0xC000: raise RuntimeError('HALT at %04x' % m.pc)
    first = call(0x0110)
    if st['NB'] is None: st['NB'] = h['timer']
    run_nb = st['NB']; clock = st['now']; ticks = []
    nticks = h['ticks'] + (h['ticks'] - h['loop_tick'] if loop else 0) - 1
    st['tick'] = 1; played = 0
    while st['tick'] <= nticks and clock / Z < secs:
        period = (256 - run_nb) * STEPB
        clock += period; run_nb = st['NB']
        st['now'] = max(st['now'], clock)
        w0 = len(st['writes']); st['ack'] = True; st['keys'] = []; st['t0'] = st['now']
        spent = call(0x0100)
        length = (256 - run_nb) * STEPB; ks = st['keys']         # (the tick's length: to the next interrupt)
        if len(ks) > 1 and ks[-1][0] - ks[0][0] > st['spread'][0]:                       # the widest FM chord: first to last key on
            st['spread'] = (ks[-1][0] - ks[0][0], st['tick'])
            st['spreadinfo'] = (clock, st['t0'] - clock, ks, spent, length)
        end = st['now'] - clock                                  # from the interrupt to the end of the work
        if end > length: st['late'] += 1
        if length - end < st['slack'][0]: st['slack'] = (length - end, st['tick'])
        ticks.append((spent, length, len(st['writes']) - w0)); played = st['tick']
        if mem[SYM['ended']]: break
        st['tick'] += 1
    ok = None
    if verify:
        want, *_ = msps300.play(d, h, passes=2, maxticks=played + 1)
        want = [w for w in want if w[0] <= played]
        if not (h['flags'] & 8): want = [w for w in want if not (w[1] == 7 and 0x80 <= w[2] <= 0x9F)]   # a plain SCC has no fifth waveform: the player leaves those out
        got = st['writes'][:len(want)]
        ok = got == want and len(st['writes']) == len(want)
        if not ok:
            i = next((i for i, (x, y) in enumerate(zip(got, want)) if x != y), min(len(got), len(want)))
            print('first difference at write', i, 'got', got[max(0, i - 2):i + 3], 'want', want[max(0, i - 2):i + 3], len(st['writes']), len(want))
    return dict(first=first, ticks=ticks, viol=st['viol'], oviol=st['oviol'], ok=ok, nwrites=len(st['writes']), maps=st['maps'], spread=st['spread'],
                spreadinfo=st['spreadinfo'], late=st['late'], slack=st['slack'])

if __name__ == '__main__':
    secs = float(sys.argv[2]) if len(sys.argv) > 2 else 1e9
    r = run(sys.argv[1], secs); ts = r['ticks']
    tot = sum(x[0] for x in ts); dur = sum(x[1] for x in ts)
    FR = Z / 59.94; wa = 0; j = 0; acc = 0; span = 0
    for i in range(len(ts)):                  # (the earlier measure: ticks covering a frame, averaged)
        acc += ts[i][0]; span += ts[i][1]
        while span - ts[j][1] >= FR and j < i: acc -= ts[j][0]; span -= ts[j][1]; j += 1
        wa = max(wa, acc / max(span, FR))
    pk = frameload.peaks([x[0] for x in ts], [x[1] for x in ts], FR)              # the five busiest frames: load, first-last tick
    f50 = frameload.busiest([x[0] for x in ts], [x[1] for x in ts], Z / 50)[0]    # the same for a 50 Hz frame
    k = r['spreadinfo']                                                           # the widest chord's tick: when (ms, after tick 0), first and last key on, end
    key = '' if not k else ' keyms=%.3f keyfirstT=%d keylastT=%d keych=%s keyendT=%d keylenT=%d' % (
        (k[0] - r['first']) / Z * 1000, k[1] + k[2][0][0], k[1] + k[2][-1][0], '+'.join('%d' % (c - (c > 3) + 1) for _, c in k[2]), k[1] + k[3], k[4])
    wf, wfat = frameload.busiest([x[0] for x in ts], [x[1] for x in ts], FR)   # the frame load (frameload.py) and a tick of its interval
    w = max(range(len(ts)), key=lambda i: ts[i][0] / ts[i][1]) if ts else 0
    print('OK match=%s writes=%d ym2608viol=%d opllviol=%d ticks=%d first=%d cpu=%.5f worst=%.4f frame=%.4f frameavg=%.4f firstms=%.2f worstT=%d worstw=%d worstms=%.2f maps=%d frametick=%d keyspreadT=%d keyspreadtick=%d%s frame50=%.4f late=%d slackT=%d slacktick=%d peaks=%s' % (
        r['ok'], r['nwrites'], r['viol'], r['oviol'], len(ts), r['first'], tot / dur if dur else 0,
        ts[w][0] / ts[w][1] if ts else 0, wf, wa, r['first'] / Z * 1000, ts[w][0] if ts else 0, ts[w][2] if ts else 0, ts[w][1] / Z * 1000 if ts else 0, r['maps'],
        wfat + 1, r['spread'][0], r['spread'][1], key, f50, r['late'], r['slack'][0] if ts else 0, r['slack'][1],
        ','.join('%.4f:%d-%d' % (a, i + 1, j + 1) for a, i, j in pk)))
    open(sys.argv[1] + '.sim', 'w').write(''.join('%d %d %d\n' % (int(a), int(b), c) for a, b, c in ts))
