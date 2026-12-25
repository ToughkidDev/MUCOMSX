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
def bank(path, entries):
    head, body = bytearray(0x400), bytearray()
    for i, e in enumerate(entries):
        if e is None: continue
        name, samples = e
        data = encode([round(v * 30000) for v in samples])
        data += bytes(-len(data) % 4)
        head[i * 32:i * 32 + len(name)] = name.encode()
        struct.pack_into('<HH', head, i * 32 + 28, len(body) // 4, len(data))
        body += data + bytes(8)       # the chip plays 4 bytes past the end address
    open(path, 'wb').write(head + body)
out = sys.argv[1]
random.seed(7)
bank(out + '/TEST.BIN', [
    # 1: a tone that dies away, 32 samples a cycle
    ('TONE', [math.exp(-i / 1800) * 0.8 * math.sin(2 * math.pi * i / 32) for i in range(4000)]),
    # 2: a noise burst
    ('NOISE', [math.exp(-i / 400) * random.uniform(-0.7, 0.7) for i in range(1600)]),
    None,
    # 4 (@3: @ counts the entries that hold a sample): a steady tone, 32 samples a cycle, long enough for the pitch to be measured
    ('STEADY', [min(1, i / 64) * 0.7 * math.sin(2 * math.pi * i / 32) for i in range(16000)]),
    # 5 (@4): a quiet one (stored louder, its level taken back)
    ('QUIET', [0.05 * math.sin(2 * math.pi * i / 16) for i in range(800)]),
])
# For the refusals: a file too short to be a bank.
open(out + '/SHORT.BIN', 'wb').write(bytes(100))
