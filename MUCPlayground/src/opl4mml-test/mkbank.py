# A test ADPCM bank for the ADPB row of the OPL4 MML compiler: made here from formulas (no
# outside material), in MUCOM88's bank format: 32 entries of 32 bytes (name at 0, the start
# address in 4-byte units at 28, the length in bytes at 30), then the YM2608 ADPCM from 400h.
import math, random, struct, sys
STEP = [1, 3, 5, 7, 9, 11, 13, 15, -1, -3, -5, -7, -9, -11, -13, -15]
SCALE = [57, 57, 57, 57, 77, 102, 128, 153] * 2
def encode(samples):
    """16-bit samples -> YM2608 ADPCM bytes (two samples a byte, the high nibble first)."""
    x, step, nibs = 0, 127, []
    for s in samples:
        d = s - x
        n = min(7, abs(d) * 4 // step) | (8 if d < 0 else 0)
        x = max(-32768, min(32767, x + int(STEP[n] * step / 8)))
        step = max(127, min(24576, step * SCALE[n] // 64))
        nibs.append(n)
    if len(nibs) & 1: nibs.append(0)
    return bytes(nibs[i] << 4 | nibs[i + 1] for i in range(0, len(nibs), 2))
def mda(path, entries, kind=b'mda ', volumes=None):
    """The same samples in mucomDotNET's own bank format: the kind, the number of samples less one, then
    for each its name, a zero, a byte and six more (two unused here, the start and the end in units of
    4 bytes); the ADPCM follows."""
    table, body = bytearray(), bytearray()
    entries = [e for e in entries if e is not None]
    for k, (name, samples) in enumerate(entries):
        data = encode([round(v * 30000) for v in samples])
        data += bytes(-len(data) % 4)
        table += name.encode() + bytes(2) + struct.pack('<HHH', volumes[k] if volumes else 0, len(body) // 4, len(body) // 4 + len(data) // 4)
        body += data + bytes(8)
    open(path, 'wb').write(kind + struct.pack('<H', len(entries) - 1) + table + body)
def bank(path, entries, volumes=None):
    head, body = bytearray(0x400), bytearray(); k = 0
    for i, e in enumerate(entries):
        if e is None: continue
        name, samples = e
        if volumes: struct.pack_into('<H', head, i * 32 + 26, volumes[k])      # the sample's own volume (the K part's vm1)
        k += 1
        data = encode([round(v * 30000) for v in samples])
        data += bytes(-len(data) % 4)
        head[i * 32:i * 32 + len(name)] = name.encode()
        struct.pack_into('<HH', head, i * 32 + 28, len(body) // 4, len(data))
        body += data + bytes(8)       # the chip plays 4 bytes past the end address
    open(path, 'wb').write(head + body)
out = sys.argv[1]
random.seed(7)
ENTRIES = [
    # 1: a tone that dies away, 32 samples a cycle
    ('TONE', [math.exp(-i / 1800) * 0.8 * math.sin(2 * math.pi * i / 32) for i in range(4000)]),
    # 2: a noise burst
    ('NOISE', [math.exp(-i / 400) * random.uniform(-0.7, 0.7) for i in range(1600)]),
    None,
    # 4 (@3: @ counts the entries that hold a sample): a steady tone, 32 samples a cycle, long enough for the pitch to be measured
    ('STEADY', [min(1, i / 64) * 0.7 * math.sin(2 * math.pi * i / 32) for i in range(16000)]),
    # 5 (@4): a quiet one (stored louder, its level taken back)
    ('QUIET', [0.05 * math.sin(2 * math.pi * i / 16) for i in range(800)]),
]
bank(out + '/TEST.BIN', ENTRIES)
random.seed(7)
mda(out + '/TEST.MDA', ENTRIES)
mda(out + '/OPNB.MDB', ENTRIES[:1], b'mdbb')
# The same samples with a volume of their own each, which the K part takes after vm1 (252: 250 and
# over is 0 to the driver). pair-adpb-vm.muc, pair-adpb-vm-mda.muc.
random.seed(7)
bank(out + '/VOL.BIN', ENTRIES, [200, 120, 160, 252])
random.seed(7)
mda(out + '/VOL.MDA', ENTRIES, volumes=[200, 120, 160, 252])
open(out + '/CUT.MDA', 'wb').write(b'mda ' + struct.pack('<H', 3) + b'TONE' + bytes(4))
# A sample longer than a wave of the OPL4 can be (65,534 samples): a tone that rises, 70,000 samples.
# (ADPB stores such a sample at a lower rate; adlong.muc.)
LONG = [min(1, i / 64) * 0.7 * math.sin(2 * math.pi * i / 64) for i in range(70000)]
mda(out + '/LONG.MDA', [('LONG', LONG), ('TONE', ENTRIES[0][1])])
# A bank with 124 samples (a song has 128 RAM waves at most): each a short tone of its own pitch
# (admany.muc plays them all; refused/adpb-waves-over.muc plays them with five wav files).
mda(out + '/MANY.MDA', [('S%03d' % k, [0.6 * math.sin(2 * math.pi * i / (8 + k % 24)) for i in range(400)]) for k in range(124)])
# OVER.MDA: four tones and a fifth entry that runs from the first's start to the second's end
# (samples that overlap in the ADPCM memory).
def over(path):
    tones = [[0.6 * math.sin(2 * math.pi * i / p) for i in range(n)] for p, n in ((16, 1200), (24, 1600), (32, 2000), (12, 800))]
    table, body, at = bytearray(), bytearray(), []
    for k, samples in enumerate(tones):
        data = encode([round(v * 30000) for v in samples])
        data += bytes(-len(data) % 4)
        at.append((len(body) // 4, len(body) // 4 + len(data) // 4))
        table += b'T%d' % k + bytes(2) + struct.pack('<HHH', 0, *at[-1])
        body += data + bytes(8)
    table += b'BOTH' + bytes(2) + struct.pack('<HHH', 0, at[0][0], at[1][1])
    open(path, 'wb').write(b'mda ' + struct.pack('<H', 4) + table + body)
over(out + '/OVER.MDA')
# For the refusals: a file too short to be a bank.
open(out + '/SHORT.BIN', 'wb').write(bytes(100))
