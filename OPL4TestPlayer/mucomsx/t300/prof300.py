import sys, os, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim300
SYM = sim300.symbols('player300c' if open(sys.argv[1], 'rb').read(21)[20] == 1 else 'player300')   # (one track: its own player)
labels = sorted((v, k) for k, v in SYM.items() if 0xC000 <= v < 0xD000)
def label(pc):
    lo = None
    for v, k in labels:
        if v <= pc: lo = k
        else: break
    return lo
prof = collections.Counter()
orig = sim300.z80.Z80Machine
class M(orig):
    pass
# wrap run(): count T per label by sampling the pc before each instruction
import types
real_run = sim300.run
def run(path, secs):
    import z80
    old = z80.Z80Machine.run
    def r(self):
        pc = self.pc; f0 = self.frame_tick; old(self)
        prof[label(pc)] += (self.frame_tick - f0) % 100000 + (2 if self.memory[pc] in sim300.PFX else 1)
    z80.Z80Machine.run = r
    try: return real_run(path, secs, verify=False)
    finally: z80.Z80Machine.run = old
res = run(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 60)
tot = sum(prof.values())
for k, v in prof.most_common(25): print('%-8s %6.1f%%' % (k, 100 * v / tot))
