"""player300a.asm (decode-ahead, screen mode) on a msPs 0300 stream: one vsync call every
1/59.94 s; T-states of every frame (playing and decoding), YM2608/YM2413 waits, the writes in
order against msps300.py, and how late each tick is played against its timer-B time.
  python sim300a.py SONG.mub [seconds] [budget]   -> one line; per frame list to SONG.mub.simA"""
import os, sys, struct
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'test')); sys.path.insert(0, HERE)
import z80, msps300
Z = 3579545.0; PHI = 7987200.0; FR = Z / 59.94
A2D, D2A = 17 * Z / PHI, 83 * Z / PHI
LA2D, LD2A = 12, 84
STEPB = 2304 * Z / PHI
PFX = {0xCB, 0xED, 0xDD, 0xFD}
OPNA0, OPNA1, OPLLP = 0x14, 0x16, 0x7C
K_COM, K_FM, K_SSG, K_RHY, K_ADP, K_PSG, K_SCC, K_OPLL, K_OPLR = range(9)
CODEOF = [0, 1, 2, 4, 5, 6]
def symbols():
    sym = {}
    for line in open(os.path.join(HERE, 'player300a.sym')):
        p = line.split()
        if len(p) == 3: sym[p[0].lower()] = int(p[2].rstrip('Hh'), 16)
    return sym
def run(path, secs=1e9, budget=10500, verify=True):
    SYM = symbols(); d, h = msps300.read(path)
    s = d[h['stream']:h['stream'] + h['stream_size']]
    segs = [s[i:i + 16384].ljust(16384, b'\0') for i in range(0, len(s), 16384)]
    loop = bool(h['flags'] & 1)
    m = z80.Z80Machine(); mem = m.memory
    m.set_memory_block(0xC000, open(os.path.join(HERE, 'player300a.bin'), 'rb').read())
    if not (h['flags'] & 8): m.set_memory_block(SYM['psccv'], struct.pack('<H', SYM['pscc']))
    TRK = 0xD100
    mem[SYM['ntrk']] = h['ntracks']; mem[SYM['seg']] = 0xFF; mem[SYM['nbcur']] = h['timer']
    m.set_memory_block(SYM['budget'], struct.pack('<H', budget))
    code = {K_COM: 1, K_FM: None, K_SSG: 3, K_RHY: 1, K_ADP: 2, K_PSG: 4, K_SCC: 6, K_OPLL: 5, K_OPLR: 5}
    for i, (k, c, sg, lo, hi) in enumerate(h['tracks']):
        b = bytearray(32); b[0] = 1
        cc = (1 if c < 3 else 2) if k == K_FM else code[k]
        b[1] = cc << 5
        b[2] = (c % 3) if k == K_FM else (c if k in (K_SSG, K_PSG, K_SCC, K_OPLL) else 0)
        if k == K_FM: b[5] = CODEOF[c]
        struct.pack_into('<H', b, 6, 0x4000 + lo + 256 * hi); b[8] = sg
        b[9] = 1 if k == K_COM else 0
        m.set_memory_block(TRK + 32 * i, bytes(b))
        lsg, lad, lw = h['loops'][i]
        hi_ = (lw - 1) >> 8; lo_ = (lw - 256 * hi_) & 255
        m.set_memory_block(SYM['loopt'] + 6 * i, bytes([(0x4000 + lad) & 255, (0x4000 + lad) >> 8, lsg, lo_, hi_, 0]))
    for e in ('start', 'vsync'):
        pass
    m.set_memory_block(0x0100, bytes([0xCD]) + struct.pack('<H', SYM['vsync']) + b'\0')
    m.set_memory_block(0x0110, bytes([0xCD]) + struct.pack('<H', SYM['start']) + b'\0')
    m.sp = 0xF800
    st = dict(now=0.0, pre=0.0, ft0=0, latch={}, writes=[], viol=0, oviol=0, maps=0,
              opfree=-1e9, opaddr=-1e9, olfree=-1e9, oladdr=-1e9)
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
            st['writes'].append((4 if p == OPNA0 + 1 else 5, st['latch'].get(p - 1, 0), v))
        elif p == OPLLP:
            if t < st['olfree']: st['oviol'] += 1
            st['latch'][p] = v; st['oladdr'] = t
        elif p == OPLLP + 1:
            if t < st['oladdr'] + LA2D: st['oviol'] += 1
            st['olfree'] = t + LD2A
            st['writes'].append((6, st['latch'].get(p - 1, 0), v))
        elif p == 0xA0: st['latch'][p] = v
        elif p == 0xA1: st['writes'].append((3, st['latch'].get(0xA0, 0), v))
        elif p == 0xFD: m.set_memory_block(0x4000, segs[v]); st['maps'] += 1
    def wr(a, v): st['writes'].append((7, scc_reg(a), v))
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
    call(0x0110)                                         # start: tick 0, buffer filled
    w0 = len(st['writes'])
    nticks = h['ticks'] + (h['ticks'] - h['loop_tick'] if loop else 0) - 1
    frames = []; played = 0; f = 0; tick_frame = []
    while played < nticks and f / 59.94 < secs:
        st['now'] = max(st['now'], f * FR)
        before = mem[SYM['ticks']]
        spent = call(0x0100)
        n = (mem[SYM['ticks']] - before) & 255
        for _ in range(n): tick_frame.append(f)
        played += n; frames.append((spent, n)); f += 1
        if mem[SYM['dend']] and mem[SYM['ahead']] == 0: break
    ok = None; late = 0.0
    if verify:
        want, *_ = msps300.play(d, h, passes=2, maxticks=played + 1)
        want = [(p, r, v) for t, p, r, v in want if t <= played and ((h['flags'] & 8) or not (p == 7 and 0x80 <= r <= 0x9F))]
        got = st['writes'][:len(want)]
        ok = got == want and len(st['writes']) >= len(want)
        if not ok:
            i = next((i for i, (x, y) in enumerate(zip(got, want)) if x != y), min(len(got), len(want)))
            print('first difference at write', i, 'got', got[max(0, i - 2):i + 3], 'want', want[max(0, i - 2):i + 3], len(st['writes']), len(want))
        # tick times by the timer B (the interval before tick k+1 counts with 26h as written up to tick k-1)
        nb = h['timer']; run_nb = nb; tt = 0.0; ideal = [0.0]
        byt = {}
        for t, p, r, v in msps300.play(d, h, passes=2, maxticks=played + 1)[0]:
            if p == 4 and r == 0x26: byt.setdefault(t, []).append(v)
        for k in range(1, played + 1):
            tt += (256 - run_nb) * STEPB; ideal.append(tt)
            for v in byt.get(k - 1, []): nb = v
            run_nb = nb
        late = max(((tick_frame[k - 1] * FR) - ideal[k]) / Z * 1000 for k in range(1, played + 1)) if played else 0
    return dict(frames=frames, viol=st['viol'], oviol=st['oviol'], ok=ok, nwrites=len(st['writes']), maps=st['maps'], played=played, late=late)
if __name__ == '__main__':
    secs = float(sys.argv[2]) if len(sys.argv) > 2 else 1e9
    budget = int(sys.argv[3]) if len(sys.argv) > 3 else 10500
    r = run(sys.argv[1], secs, budget); fr = r['frames']
    tot = sum(x[0] for x in fr)
    w = max(range(len(fr)), key=lambda i: fr[i][0]) if fr else 0
    print('OK match=%s writes=%d ym2608viol=%d opllviol=%d ticks=%d frames=%d cpu=%.5f frame=%.4f over20=%d worstframeT=%d late=%.2fms maps=%d' % (
        r['ok'], r['nwrites'], r['viol'], r['oviol'], r['played'], len(fr), tot / (len(fr) * FR) if fr else 0,
        fr[w][0] / FR if fr else 0, sum(1 for x in fr if x[0] > 0.2 * FR), fr[w][0] if fr else 0, r['late'], r['maps']))
    open(sys.argv[1] + '.simA', 'w').write(''.join('%d %d\n' % x for x in fr))
