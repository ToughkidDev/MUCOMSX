# Test wavs for the OPL4 MML compiler: made here from formulas (no outside material).
import math, struct, sys, random
def wav(path, rate, bits, data, unity=None, loop=None):
    if bits == 8: body = bytes((max(-128, min(127, round(v * 127))) + 128) for v in data)
    else: body = b''.join(struct.pack('<h', max(-32768, min(32767, round(v * 32767)))) for v in data)
    chunks = b'fmt ' + struct.pack('<IHHIIHH', 16, 1, 1, rate, rate * bits // 8, bits // 8, bits)
    if unity is not None or loop is not None:
        n = 1 if loop else 0
        smpl = struct.pack('<9I', 0, 0, 1000000000 // rate, 60 if unity is None else unity, 0, 0, 0, n, 0)
        if loop: smpl += struct.pack('<6I', 0, 0, loop[0], loop[1], 0, 0)
        chunks += b'smpl' + struct.pack('<I', len(smpl)) + smpl
    chunks += b'data' + struct.pack('<I', len(body)) + body + (b'\0' if len(body) & 1 else b'')
    open(path, 'wb').write(b'RIFF' + struct.pack('<I', 4 + len(chunks)) + b'WAVE' + chunks)
out = sys.argv[1]
# A looped tone: 64 samples a cycle at 16,744 Hz is 261.63 Hz (o4c); the loop is the last cycle.
tone = [0.6 * math.sin(2 * math.pi * i / 64) + 0.25 * math.sin(4 * math.pi * i / 64) for i in range(64 * 8)]
wav(out + '/tone16.wav', 16744, 16, tone, unity=60, loop=(64 * 7, 64 * 8 - 1))
# The same an octave up, for a second range (o5c, 32 samples a cycle).
tone2 = [0.6 * math.sin(2 * math.pi * i / 32) + 0.2 * math.sin(6 * math.pi * i / 32) for i in range(32 * 16)]
wav(out + '/tone16hi.wav', 16744, 16, tone2, unity=72, loop=(32 * 15, 32 * 16 - 1))
# A pluck that dies away, 8 bits, played once (no smpl chunk: base note o4c).
pluck = [math.exp(-i / 1500) * (1 if (i * 220 * 2 // 11025) % 2 == 0 else -1) * 0.7 for i in range(6000)]
wav(out + '/pluck8.wav', 11025, 8, pluck)
# A noise burst, 8 bits, played once.
random.seed(4)
noise = [math.exp(-i / 700) * random.uniform(-1, 1) * 0.8 for i in range(3000)]
wav(out + '/noise8.wav', 22050, 8, noise)
# For the refusals: a stereo file, one sample too many for a wave that plays once, a slow one.
def plain(path, channels, rate, n):
    body = bytes([128]) * (n * channels)
    c = b'fmt ' + struct.pack('<IHHIIHH', 16, 1, channels, rate, rate * channels, channels, 8) + b'data' + struct.pack('<I', len(body)) + body + (b'\0' if len(body) & 1 else b'')
    open(path, 'wb').write(b'RIFF' + struct.pack('<I', 4 + len(c)) + b'WAVE' + c)
plain(out + '/stereo.wav', 2, 22050, 100)
plain(out + '/long.wav', 1, 22050, 65535)
plain(out + '/slow.wav', 1, 8000, 100)
# A looped tone of an odd length (for ?SB12's remark): 511 samples, the loop its last 63.
wav(out + '/odd16.wav', 16744, 16, tone[:511], unity=60, loop=(448, 510))
# Sampling rates that are no round numbers (songs/rates.muc): a 32-sample cycle at 23,797 Hz with the
# loop its last cycle, 16 bits; a 64-sample cycle at 21,064 Hz, 8 bits. No smpl chunk's note: the tag gives it.
cyc32 = [0.6 * math.sin(2 * math.pi * i / 32) for i in range(32 * 24)]
wav(out + '/rate23797.wav', 23797, 16, cyc32, loop=(32 * 23, 32 * 24 - 1))
cyc64 = [0.6 * math.sin(2 * math.pi * i / 64) for i in range(64 * 12)]
wav(out + '/rate21064.wav', 21064, 8, cyc64, loop=(64 * 11, 64 * 12 - 1))
