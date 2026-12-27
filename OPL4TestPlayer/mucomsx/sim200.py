"""player200.asm on a #mucomsx stream MUB (msPs 0200) in the z80 module, MSX timing (M1 waits).
Models the YM2608's write waits (17 master clocks register->data, 83 data->next register, 576 after
the rhythm key 10h, at 7.9872 MHz) and the YM2413's (12 and 84 of its 3.58 MHz clocks), and timer-B interrupts that reload
the 26h value at each overflow. Checks every write against msps2.py and counts wait violations.
  python sim200.py SONG.mub [seconds]"""
import os, sys, struct
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'test'))
import z80, msps
Z = 3579545.0; PHI = 7987200.0
A2D, D2A = 17 * Z / PHI, 83 * Z / PHI            # YM2608 waits in T-states
RHY = 576 * Z / PHI                               # after the rhythm key (port 0's register 10h)
LA2D, LD2A = 12, 84                               # YM2413 (its clock is the Z80's)
STEPB = 1152 * 2 * Z / PHI                        # one timer-B step (288.46 us) in T-states
PFX = {0xCB, 0xED, 0xDD, 0xFD}
OPNA0, OPNA1, OPLLP = 0x14, 0x16, 0x7C

def symbols():
    sym = {}
    for line in open(os.path.join(HERE, 'build', 'player200.sym')):
        p = line.split()
        if len(p) == 3: sym[p[0].lower()] = int(p[2].rstrip('Hh'), 16)
    return sym

def run(path, secs=1e9, verify=True):
    SYM = symbols(); d, h = msps.read(path)
    s = d[h['stream']:h['stream'] + h['stream_size']]
    segs = [s[i:i + 16384].ljust(16384, b'\0') for i in range(0, len(s), 16384)]
    loop = bool(h['flags'] & 1)
    m = z80.Z80Machine(); mem = m.memory
    m.set_memory_block(0xC000, open(os.path.join(HERE, 'build', 'player200.bin'), 'rb').read())
    if h['flags'] & 8: m.set_memory_block(SYM['sccslot'] + 1, struct.pack('<H', SYM['psccp']))
    base = mem[SYM['base']]
    m.set_memory_block(0x4000, segs[0])
    m.set_memory_block(0x0100, bytes([0xCD]) + struct.pack('<H', SYM['irqb']) + b'\0')
    m.set_memory_block(0x0110, bytes([0xCD]) + struct.pack('<H', SYM['tick']) + b'\0')
    m.sp = 0xF000
    st = dict(now=0.0, pre=0.0, ft0=0, latch={}, writes=[], tick=0, viol=0, oviol=0, maps=0, NB=None,
              opfree=-1e9, opaddr=-1e9, olfree=-1e9, oladdr=-1e9, ack=False)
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
            r = st['latch'].get(p - 1, 0); port_n = 4 if p == OPNA0 + 1 else 5
            st['opfree'] = t + (RHY if port_n == 4 and r == 0x10 else D2A)
            if port_n == 4 and r == 0x27 and st['ack']: st['ack'] = False; return
            if port_n == 4 and r == 0x26: st['NB'] = v
            st['writes'].append((st['tick'], port_n, r, v))
        elif p == OPLLP:
            if t < st['olfree']: st['oviol'] += 1
            st['latch'][p] = v; st['oladdr'] = t
        elif p == OPLLP + 1:
            if t < st['oladdr'] + LA2D: st['oviol'] += 1
            st['olfree'] = t + LD2A
            st['writes'].append((st['tick'], 6, st['latch'].get(p - 1, 0), v))
        elif p == 0xA0: st['latch'][p] = v
        elif p == 0xA1: st['writes'].append((st['tick'], 3, st['latch'].get(0xA0, 0), v))
        elif p == 0xFD: m.set_memory_block(0x4000, segs[v - base]); st['maps'] += 1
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
    first = call(0x0110)                                       # tick 0 before the timer
    if st['NB'] is None: st['NB'] = h['timer']                 # the host: 26h = header 0Ah
    run_nb = st['NB']; clock = st['now']; ticks = []
    nticks = h['ticks'] + (h['ticks'] - h['loop_tick'] if loop else 0)
    st['tick'] = 1; played = 0
    while st['tick'] <= nticks and clock / Z < secs:
        period = (256 - run_nb) * STEPB
        clock += period; run_nb = st['NB']                     # the overflow reloads with what 26h holds now
        st['now'] = max(st['now'], clock)
        w0 = len(st['writes']); st['ack'] = True
        spent = call(0x0100)
        ticks.append((spent, period, len(st['writes']) - w0)); played = st['tick']
        if mem[SYM['ended']]: break
        st['tick'] += 1
    ok = None
    if verify:
        want, *_ = msps.play(d, h, passes=2 if loop else 1)
        want = [w[:3] + (w[3] & ~0x20,) if w[1:3] == (4, 0x27) else w for w in want if w[0] <= played]     # (the player's F7h leaves the timer's flag alone: 0Ah)
        got = st['writes'][:len(want)]
        ok = got == want
        if not ok:
            i = next((i for i, (x, y) in enumerate(zip(got, want)) if x != y), min(len(got), len(want)))
            print('first difference at write', i, 'got', got[max(0, i - 2):i + 3], 'want', want[max(0, i - 2):i + 3])
    return dict(first=first, ticks=ticks, viol=st['viol'], oviol=st['oviol'], ok=ok, nwrites=len(st['writes']), maps=st['maps'])

if __name__ == '__main__':
    secs = float(sys.argv[2]) if len(sys.argv) > 2 else 1e9
    r = run(sys.argv[1], secs); ts = r['ticks']
    tot = sum(x[0] for x in ts); dur = sum(x[1] for x in ts)
    w = max(range(len(ts)), key=lambda i: ts[i][0] / ts[i][1]) if ts else 0
    print('OK match=%s writes=%d ym2608viol=%d opllviol=%d ticks=%d first=%d cpu=%.5f worst=%.4f worstT=%d worstw=%d worstms=%.2f maps=%d' % (
        r['ok'], r['nwrites'], r['viol'], r['oviol'], len(ts), r['first'], tot / dur if dur else 0,
        ts[w][0] / ts[w][1] if ts else 0, ts[w][0] if ts else 0, ts[w][2] if ts else 0, ts[w][1] / Z * 1000 if ts else 0, r['maps']))
    open(sys.argv[1] + '.sim', 'w').write(''.join('%d %d %d\n' % (int(a), int(b), c) for a, b, c in ts))
