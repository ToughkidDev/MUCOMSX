"""Runs the host's helpers (opnaload.asm) in the Z80 emulator against a model of the YM2608's
ADPCM memory.

  python loadsim.py SONG.mub        the file's ADPCM block (header 38h, 3Ch)
  python loadsim.py --bytes N       N bytes made here (a block of any size up to 262,144)

What it models: the YM2608's port 1 as the emulations of its ADPCM part treat these writes
(MAME's ymdeltat.cpp, fmgen): the control register 00h (a value with bits 5 and 6 puts the
memory in write mode), the start, stop and limit addresses (01h = 00h: units of 4 bytes),
and 08h, which stores a byte at the address (the start address at the first byte after 00h
was written) and steps it; the busy flag (status bit 7) for 83 master clocks after a data
write, and BRDY (bit 3) down from a byte's write until it is in the memory. How long that
takes on the chip was not found out: BRDY_CLOCKS below (83, the time of any other write) is
this model's choice. A real chip may take longer: the routine waits for the flag.

What it checks: the memory from address 0 holds the block, byte for byte, and nothing after
it was written; the registers written and their order are those of docs/OPL4_STREAM_MUB.TXT
3.5; no write while the chip is busy, none before the 17 clocks from register to data.
opnaid: finds the chip, and finds none when the port reads FFh. NEXT and SLOTS of
opnaload.asm are the built player's (all three variants). drop: after it, the slot's code
passes a write group over (run with the player in sim.py: --drop).

What it measures: the T-states of the whole load.
"""
import os, sys, struct
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import z80, msps

Z = float(os.environ.get('Z80_HZ', 3579545.0))
PHI = 7987200.0
A2D, D2A = 17 * Z / PHI, 83 * Z / PHI
BRDY_CLOCKS = 83
OPNA0, OPNA1 = 0x14, 0x16
PFX = {0xCB, 0xED, 0xDD, 0xFD}
BUILD = os.path.join(HERE, 'build')
ORDER = [(0x00, 0x20), (0x00, 0x21), (0x00, 0x00), (0x10, 0x00), (0x10, 0x80), (0x00, 0x61), (0x00, 0x68),
         (0x01, 0x00), (0x02, 0x00), (0x03, 0x00), (0x04, 0xFF), (0x05, 0xFF), (0x0C, 0xFF), (0x0D, 0xFF)]


def symbols(name):
    sym = {}
    for line in open(os.path.join(BUILD, name + '.sym')):
        p = line.split()
        if len(p) == 3: sym[p[0].lower()] = int(p[2].rstrip('Hh'), 16)
    return sym


def load(block, present=True):
    """-> dict(ok, T, viol, polls, regs_ok, found)"""
    SYM = symbols('opnaload')
    m = z80.Z80Machine(); mem = m.memory
    m.set_memory_block(SYM['opnaid'], open(os.path.join(BUILD, 'opnaload.bin'), 'rb').read())
    m.sp = 0xF000
    st = dict(now=0.0, pre=0.0, ft0=0, latch={}, free=-1e9, addr_t=-1e9, brdy=-1e9, viol=0, polls=0,
              reg={}, ram=bytearray(0x40000), at=0, fresh=False, wrote=0, log=[], idreg=None)

    def now(): return st['pre'] + (m.frame_tick - st['ft0']) % 100000

    def out(port, v):
        p = port & 0xFF; t = now()
        if p in (OPNA0, OPNA1):
            if t < st['free']: st['viol'] += 1
            st['latch'][p] = v; st['addr_t'] = t
        elif p == OPNA1 + 1:
            if t < st['addr_t'] + A2D: st['viol'] += 1
            r = st['latch'].get(OPNA1, 0); st['free'] = t + D2A
            if r == 0x08:
                if st['reg'].get(0, 0) & 0xE0 == 0x60:
                    if st['fresh']: st['at'] = (st['reg'].get(2, 0) | st['reg'].get(3, 0) << 8) << 2; st['fresh'] = False
                    stop = ((st['reg'].get(4, 0) | st['reg'].get(5, 0) << 8) << 2) | 3
                    if st['at'] <= stop: st['ram'][st['at']] = v; st['at'] += 1; st['wrote'] += 1
                    st['brdy'] = t + BRDY_CLOCKS * Z / PHI
            else:
                st['log'].append((r, v)); st['reg'][r] = v
                if r == 0 and v & 0x20: st['fresh'] = True

    def inp(port):
        p = port & 0xFF; t = now()
        if not present: return 0xFF
        if p == OPNA1:
            st['polls'] += 1
            return (0x80 if t < st['free'] else 0) | (0x08 if t >= st['brdy'] else 0)
        if p == OPNA0 + 1: return 0x01 if st['latch'].get(OPNA0) == 0xFF else 0
        return 0

    m.set_output_callback(out); m.set_input_callback(inp)

    def call(code):
        """Runs the bytes (which end in a CALL) at 0100h to the CALL's return. -> T-states."""
        m.set_memory_block(0x0100, code + b'\0'); m.pc = 0x0100; stop = 0x0100 + len(code); start = st['now']
        while True:
            st['pre'] = st['now'] + (2 if mem[m.pc] in PFX else 1)
            st['ft0'] = m.frame_tick
            m.ticks_to_stop = 1; m.run()
            st['now'] = st['pre'] + (m.frame_tick - st['ft0']) % 100000
            if m.pc == stop: return st['now'] - start
    CALL = lambda name: b'\xCD' + struct.pack('<H', SYM[name])

    # opnaid: PUSH AF / POP BC after it leaves the flags in C (bit 6: Z)
    call(CALL('opnaid') + b'\xF5\xC1\x79\x32\x00\x02')         # push af, pop bc, ld a,c, ld (0200h),a
    found = bool(mem[0x0200] & 0x40)
    if not present: return dict(found=found)
    T = call(CALL('adbeg'))
    for i in range(0, len(block), 0x4000):                      # a piece at a time, as from a mapper segment
        piece = block[i:i + 0x4000]
        m.set_memory_block(0x4000, piece)
        T += call(b'\x21\x00\x40\x01' + struct.pack('<H', len(piece)) + CALL('adput'))
    T += call(CALL('adend'))
    regs_ok = st['log'] == ORDER + [(0x00, 0x00), (0x10, 0x80)]
    ok = bytes(st['ram'][:len(block)]) == bytes(block) and st['wrote'] == len(block) and not any(st['ram'][len(block):])
    return dict(ok=ok, T=T, viol=st['viol'], polls=st['polls'], regs_ok=regs_ok, found=found)


def addresses_ok():
    h = symbols('opnaload'); return all(symbols(n).get('next') == h['next'] and symbols(n).get('slots') == h['slots'] for n in ('player', 'player_noldwait', 'player_opnabusy'))


if __name__ == '__main__':
    if sys.argv[1] == '--bytes':
        n = int(sys.argv[2]); x = 0x2545F491; block = bytearray()
        for _ in range(n): x ^= x << 13 & 0xFFFFFFFF; x ^= x >> 17; x ^= x << 5 & 0xFFFFFFFF; block.append(x >> 24)
    else:
        d, h = msps.read(sys.argv[1]); block = d[h['adpcm']:h['adpcm'] + h['adpcm_size']]
    r = load(bytes(block))
    print('block %d bytes | memory as the block: %s | registers and their order as the format says: %s | writes too early: %d | status reads %d'
          % (len(block), r['ok'], r['regs_ok'], r['viol'], r['polls']))
    print('the load: %d T = %.2f s at %.2f MHz (%.0f T a byte)' % (r['T'], r['T'] / Z, Z / 1e6, r['T'] / max(1, len(block))))
    print('opnaid: finds the chip: %s | finds none when the port reads FFh: %s | NEXT and SLOTS are the player\'s: %s'
          % (r['found'], not load(b'', present=False)['found'], addresses_ok()))
