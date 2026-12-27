"""Runs player.asm on an #opl4 stream MUB (msPs 0101, 0100) or an OPL4 MML song's (0102, with
writes for a YM2608 and MSX-MUSIC) in a Z80 emulator with MSX timing.

  python sim.py SONG.mub [--noldwait | --opnabusy | --dos] [--drop 4,5]

--dos: the variant inside MUBOPL4.COM (player.asm, DOSPLAY). Its segments are given out of order,
and lmax ends a song that repeats after its second round.

--drop: the host's helper (opnaload.asm: drop) is called for those ports before the song, as
on a machine without that chip (4 and 5: YM2608, 6: MSX-MUSIC, 7: SCC): the player must pass
over their write groups and write everything else as before.

What it models (SPEC.TXT, section 8):
  - Z80 at 3.579545 MHz with the MSX's one wait state per M1 cycle (two for CB/ED/DD/FD
    prefixed instructions), counted instruction by instruction
  - the OPL4's busy and LD times as openMSX models them (src/sound/YMF278B.cc): FM register
    select/write 56 master clocks, wave select/write 88 (registers 03h-06h: 28), wave number
    (08h-1Fh) header load 10000; master clock 33.8688 MHz
  - OPL4 timer-1 interrupts every (256 - T) x 80.78 us; D of them make a tick. The timer takes
    the value in FM 02h at each overflow (openMSX EmuTimer): an interval runs with the value
    written before it began
  - the mapper (port FDh puts a stream segment in page 1) and the SCC in page 2
  - msPs 0102: the YM2608's write waits (17 of its 7.9872 MHz master clocks from register to
    data, 83 from data to the next register, 576 after the rhythm key, port 0's register 10h)
    and the YM2413's (12 and 84 of its 3.58 MHz clocks). The Makoto's I/O address (14h-17h)
    is the one MucoMSX's MUBPLAY writes (player.asm)

What it checks:
  - every write the player makes equals what msps.py (the reference reader) reads from the
    stream, in order and in the same tick (two passes for a song that repeats)
  - no OPL4 write while the OPL4 is busy, and (with the LD wait) no wave write during LD
  - no YM2608 or YM2413 write before the chip's wait is over
  - the timer writes (F4h's T, F6h's value at the interrupt before the next tick), and the tick
    times against what F4h means (worst tick and worst drift, ms)

What it measures: the T-states of every tick (all D interrupts of it) and of tick 0.
"""
import os, sys, struct
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import z80, msps

Z = float(os.environ.get('Z80_HZ', 3579545.0))  # Z80 clock (Hz); Z80_HZ=7159090 tries a CPU twice as fast
OPL = 33868800.0                                # OPL4 master clock (Hz)
CLK = lambda n: n * Z / OPL                     # OPL4 master clocks -> Z80 T-states
FM_BUSY, WAVE_BUSY, MEM_BUSY, LOAD = CLK(56), CLK(88), CLK(28), CLK(10000)
STEP_US = 2736 / OPL * 1e6                      # one OPL4 timer-1 step (80.78 us)
PFX = {0xCB, 0xED, 0xDD, 0xFD}                  # opcodes with a second M1 cycle
PHI = 7987200.0                                 # YM2608 master clock (Hz)
A2D, D2A, RHY = 17 * Z / PHI, 83 * Z / PHI, 576 * Z / PHI    # YM2608 waits in T-states
LA2D, LD2A = 12 * Z / 3579545.0, 84 * Z / 3579545.0     # YM2413 waits (of its 3.58 MHz clock) in T-states
OPNA0, OPNA1, OPLLP = 0x14, 0x16, 0x7C          # (the Makoto's address, as in player.asm)
BUILD = os.path.join(HERE, 'build')


def symbols(name):
    sym = {}
    for line in open(os.path.join(BUILD, name + '.sym')):
        p = line.split()
        if len(p) == 3: sym[p[0].lower()] = int(p[2].rstrip('Hh'), 16)
    return sym


def run(path, ldwait=True, verify=True, opnabusy=False, drop=(), dos=False):
    name = 'player_dos' if dos else 'player_opnabusy' if opnabusy else 'player' if ldwait else 'player_noldwait'
    SYM = symbols(name)
    d, h = msps.read(path)
    s = d[h['stream']:h['stream'] + h['stream_size']]
    segs = [s[i:i + 16384].ljust(16384, b'\0') for i in range(0, len(s), 16384)]
    loop = bool(h['flags'] & 1)

    m = z80.Z80Machine()
    mem = m.memory
    m.set_memory_block(0xC000, open(os.path.join(BUILD, name + '.bin'), 'rb').read())
    # the host's setup (SPEC.TXT, section 5): SCC+ handler, D, segment 0 in page 1
    if h['flags'] & 8:                          # SCC+: the port 7 slot jumps to psccp (older players: the ports table)
        m.set_memory_block(SYM['sccslot'] + 1 if 'sccslot' in SYM else SYM['ports'] + 14, struct.pack('<H', SYM['psccp']))
    mem[SYM['div']] = h['div']; mem[SYM['dcount']] = h['div']
    base = mem[SYM['base']]                    # the mapper segment of stream segment 0 (as assembled)
    m.set_memory_block(0x4000, segs[0])
    segno = lambda v: v - base
    if dos:                                     # (mapper segment 200 - 3k holds stream segment k)
        for k in range(len(segs)): mem[SYM['segtab'] + k] = 200 - 3 * k
        segno = lambda v: (200 - v) // 3
        mem[SYM['lmax']] = 2
    m.set_memory_block(0x0100, bytes([0xCD]) + struct.pack('<H', SYM['irq']) + b'\0')    # call irq
    m.set_memory_block(0x0110, bytes([0xCD]) + struct.pack('<H', SYM['tick']) + b'\0')   # call tick
    m.set_memory_block(0x0120, bytes([0xCD]) + struct.pack('<H', SYM['start']) + b'\0')  # call start
    m.sp = 0xF000

    st = dict(now=0.0, pre=0.0, ft0=0, busy=0.0, ld=0.0, latch=[0, 0, 0, 0], writes=[], tick=0,
              viol=0, ldviol=0, reads=0, maps=0, T=h['timer'],
              opfree=-1e9, opaddr=-1e9, olfree=-1e9, oladdr=-1e9, opviol=0, olviol=0, olatch={}, opreads=0, opbusy=-1e9)

    def now():                                  # the time of an I/O or memory access in the current instruction
        return st['pre'] + (m.frame_tick - st['ft0']) % 100000

    def scc_reg(a):                             # memory address -> stream register number
        if a >= 0xB800: return a - 0xB800
        o = a - 0x9800
        return o if o < 0x80 else (o + 0x20 if o < 0xE0 else 0xC0)

    def out(port, v):
        p = port & 0xFF; t = now()
        if p in (0xC4, 0xC5, 0xC6, 0xC7, 0x7E, 0x7F) and t < st['busy']: st['viol'] += 1
        if p in (0xC4, 0xC6):
            st['latch'][p - 0xC4 >> 1] = v; st['busy'] = t + FM_BUSY
        elif p in (0xC5, 0xC7):
            r = st['latch'][p - 0xC5 >> 1]; st['writes'].append((st['tick'], p - 0xC5 >> 1, r, v)); st['busy'] = t + FM_BUSY
            if p == 0xC5 and r == 2: st['T'] = v
        elif p == 0x7E:
            if t < st['ld']: st['ldviol'] += 1
            st['latch'][2] = v; st['busy'] = t + WAVE_BUSY
        elif p == 0x7F:
            if t < st['ld']: st['ldviol'] += 1
            r = st['latch'][2]; st['writes'].append((st['tick'], 2, r, v))
            st['busy'] = t + (MEM_BUSY if 3 <= r <= 6 else WAVE_BUSY)
            if 8 <= r <= 0x1F: st['ld'] = t + LOAD
        elif p == 0xA0: st['latch'][3] = v
        elif p == 0xA1: st['writes'].append((st['tick'], 3, st['latch'][3], v))
        elif p == 0xFD: m.set_memory_block(0x4000, segs[segno(v)]); st['maps'] += 1
        elif p in (OPNA0, OPNA1):
            if t < st['opfree']: st['opviol'] += 1
            st['olatch'][p] = v; st['opaddr'] = t
        elif p in (OPNA0 + 1, OPNA1 + 1):
            if t < st['opaddr'] + A2D: st['opviol'] += 1
            r = st['olatch'].get(p - 1, 0); n = 4 if p == OPNA0 + 1 else 5
            st['opfree'] = t + (RHY if n == 4 and r == 0x10 else D2A)
            st['opbusy'] = t + D2A              # (the busy flag: not taken to cover the rhythm key's longer wait)
            st['writes'].append((st['tick'], n, r, v))
        elif p == OPLLP:
            if t < st['olfree']: st['olviol'] += 1
            st['olatch'][p] = v; st['oladdr'] = t
        elif p == OPLLP + 1:
            if t < st['oladdr'] + LA2D: st['olviol'] += 1
            st['olfree'] = t + LD2A
            st['writes'].append((st['tick'], 6, st['olatch'].get(p - 1, 0), v))

    def inp(port):
        p = port & 0xFF; t = now()
        if p == 0xC4:
            st['reads'] += 1
            return (1 if t < st['busy'] else 0) | (2 if t < st['ld'] else 0)
        if p in (OPNA0, OPNA1):                 # the YM2608's status: busy (bit 7) until its wait is over
            st['opreads'] += 1
            if 4 in drop: return 0xFF           # (no chip there)
            return 0x80 if t < st['opbusy'] else 0
        return 0xFF

    def wr(a, v):                               # page 2 is the SCC
        st['writes'].append((st['tick'], 7, scc_reg(a), v))

    m.set_output_callback(out); m.set_input_callback(inp); m.set_write_callback(wr)
    m.mark_addrs(0x8000, 0x4000, m.WRITE_MARK)

    def call(entry, begin=None):
        """Runs CALL irq / CALL tick at `entry` to its return. -> T-states, M1 waits included."""
        m.pc = entry if begin is None else begin; stop = entry + 3; start = st['now']
        while True:
            st['pre'] = st['now'] + (2 if mem[m.pc] in PFX else 1)     # M1 waits come first
            st['ft0'] = m.frame_tick
            m.ticks_to_stop = 1; m.run()                               # one instruction
            st['now'] = st['pre'] + (m.frame_tick - st['ft0']) % 100000
            if m.pc == stop: return st['now'] - start

    # The host's helper for a chip the machine does not have (opnaload.asm: drop): that port's
    # write groups are passed over. (Its status then reads FFh: the busy variant would wait for ever.)
    if drop:
        HS = symbols('opnaload')
        m.set_memory_block(HS['opnaid'], open(os.path.join(BUILD, 'opnaload.bin'), 'rb').read())
        for port in drop:
            m.set_memory_block(0x012E, bytes([0x3E, port, 0xCD]) + struct.pack('<H', HS['drop']) + b'\0')   # ld a,port / call drop
            call(0x0130, begin=0x012E)
        st['now'] = 0.0
    step = STEP_US * Z / 1e6                                 # T-states a timer step
    first = call(0x0110)                                     # tick 0, before the timer runs
    mem[SYM['dcount']] = mem[SYM['div']]                     # the host: D interrupts to tick 1 (tick 0 may change D)
    st['T'] = h['timer']; run = h['timer']                   # the host loads the header's T and starts the timer
    st['tick'] = 0; call(0x0120)                             # start
    st['tick'] = 1; wi = len(st['writes'])
    nticks = h['ticks'] + (h['ticks'] - h['loop_tick'] if loop else 0)
    clock = 0.0; ticks = []; maps0 = st['maps']; at = [0.0]
    while st['tick'] <= nticks:
        D = mem[SYM['div']]; spent = 0.0; begin = clock; Tnow = run
        k = st['tick']
        for i in range(D):
            clock += (256 - run) * step; run = st['T']       # the overflow reloads with what 02h holds now
            st['now'] = max(st['now'], clock)                # a late handler delays the next one
            st['tick'] = k if i == D - 1 else k - 1          # writes before the tick belong to the tick before
            spent += call(0x0100)
        at.append(clock)
        cnt = [0] * 8; wn = 0; maps = st['maps'] - maps0; maps0 = st['maps']
        for x in st['writes'][wi:]:
            if not (x[1] == 0 and x[2] in (2, 4)): cnt[x[1]] += 1
            if x[1] == 2 and 8 <= x[2] <= 0x1F: wn += 1
        wi = len(st['writes'])
        per = (clock - begin) / D
        # (T-states, tick length, interrupt period, T, D, FM writes, wave writes, PSG writes, SCC writes, wave numbers,
        #  mapper writes, YM2608 writes, MSX-MUSIC writes)
        ticks.append((spent, clock - begin, per, Tnow, D, cnt[0] + cnt[1], cnt[2], cnt[3], cnt[7], wn, maps, cnt[4] + cnt[5], cnt[6]))
        if mem[SYM['ended']]: break
        st['tick'] += 1

    ok = None; worst = drift = 0.0
    if verify:
        nexts = []
        want, tempo, *_ = msps.play(d, h, passes=2 if loop else 1, nexts=nexts)
        # Timer 1 (FM 02h) and its flags (04h) are compared apart: the player resets the flags at
        # every interrupt, writes 02h for F4h in the tick, and an F6h value at the interrupt before
        # the next tick (recorded with the tick it came in). 0100 files may write 02h in a group.
        own = lambda w: w[1] == 0 and w[2] in (2, 4)
        assert not any(w[1] == 0 and w[2] == 4 for w in want)
        want02 = [(w[0], w[3]) for w in want if own(w)]
        want = [w for w in want if not own(w) and w[1] not in drop]
        got = [w for w in st['writes'] if not own(w)][:len(want)]
        ok = got == want
        tw = [(w[0], w[3]) for w in st['writes'] if w[1] == 0 and w[2] == 2]
        exp = sorted([(t, 0, v) for t, v, _ in tempo[1:]] + [(t, 1, v) for t, v in want02] + [(t, 2, v) for t, v in nexts])
        exp = [(t, v) for t, _, v in exp]
        if exp != tw[:len(exp)]:
            print('timer writes differ:', exp[:4], tw[:4]); ok = False
        if got != want:
            i = next((i for i, (x, y) in enumerate(zip(got, want)) if x != y), min(len(got), len(want)))
            print('first difference at write', i, 'got', got[max(0, i - 2):i + 3], 'want', want[max(0, i - 2):i + 3])
        # the tick times F4h means: tick k to k+1 = (256 - T) x D steps, T and D after tick k's F4h
        T, Dv = h['timer'], h['div']; x = 0.0; ideal = [0.0]; byt = {}
        for t, tt, dd in tempo[1:]: byt.setdefault(t, []).append((tt, dd))
        for t, tt, dd in byt.get(0, []): Dv = dd
        for k in range(1, len(at)):
            x += (256 - T) * Dv * step; ideal.append(x)
            for tt, dd in byt.get(k, []): T, Dv = tt, dd
        ms = 1000 / Z
        worst = max((abs((at[k] - at[k - 1]) - (ideal[k] - ideal[k - 1])) * ms for k in range(1, len(at))), default=0)
        drift = max((abs(at[k] - ideal[k]) * ms for k in range(len(at))), default=0)
    return dict(dropped=sum(1 for w in st['writes'] if w[1] in drop), first=first, ticks=ticks, viol=st['viol'], ldviol=st['ldviol'], opviol=st['opviol'], olviol=st['olviol'], reads=st['reads'], opreads=st['opreads'], ok=ok, worst=worst, drift=drift,
                nwrites=len(st['writes']), maps=st['maps'], flags=h['flags'], T=h['timer'], D=h['div'])


if __name__ == '__main__':
    import time
    dropped = tuple(int(x) for x in sys.argv[sys.argv.index('--drop') + 1].split(',')) if '--drop' in sys.argv else ()
    t = time.time(); r = run(sys.argv[1], ldwait='--noldwait' not in sys.argv, opnabusy='--opnabusy' in sys.argv, drop=dropped, dos='--dos' in sys.argv)
    if dropped: print('ports passed over (opnaload.asm: drop):', dropped, '| writes to them:', r['dropped'])
    ts = r['ticks']
    print('writes as the reader reads them:', r['ok'], '| writes', r['nwrites'], '| while busy', r['viol'],
          '| wave writes during LD', r['ldviol'], '| YM2608 writes too early', r['opviol'], '| YM2413 writes too early', r['olviol'], '| status reads', r['reads'], '| YM2608 status reads', r['opreads'])
    print('tick 0: %d T (%.2f ms) | tick times against F4h: worst tick %.3f ms, worst drift %.3f ms' % (r['first'], r['first'] / Z * 1000, r['worst'], r['drift']))
    if ts:
        w = max(ts, key=lambda x: x[0] / x[2])
        print('ticks %d | worst tick %d T of a %d T interrupt period = %.1f%% (FM %d, wave %d, PSG %d, SCC %d, YM2608 %d, MSX-MUSIC %d writes, %d wave numbers)'
              % (len(ts), w[0], w[2], 100 * w[0] / w[2], w[5], w[6], w[7], w[8], w[11], w[12], w[9]))
        print('CPU over the song: %.2f%% | %.1f s' % (100 * sum(x[0] for x in ts) / sum(x[1] for x in ts), time.time() - t))
