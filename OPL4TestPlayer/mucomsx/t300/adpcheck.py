"""ADPCM block check (msPs 0300): every sample the song starts (port 1 00h with START, two passes for a
song that repeats) reads RAM inside the block's data and inside its range table (docs/MUCOMSX_STREAM_MUB.TXT
4). Also the data's CRC-32 (block 0Ch).
  python adpcheck.py song0300.mub   -> OK starts=.. ranges=.. data=.. upload=.. (or DIFF / none)"""
import sys, os, struct, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300

def check(path):
    d, h = msps300.read(path)
    ao, an = struct.unpack_from('<II', d, 0x38)
    if not an: return dict(block=0)
    b = d[ao:ao + an]
    ctl2 = b[0]; nr = b[2] | b[3] << 8; lo, dn, crc = struct.unpack_from('<III', b, 4)
    data = b[16:16 + dn]
    assert 16 + dn + 4 * nr == an, (dn, nr, an)
    runs = [struct.unpack_from('<HH', b, 16 + dn + 4 * i) for i in range(nr)]
    pages = set()
    for p0, n in runs: pages.update(range(p0, p0 + n))
    out, *_ = msps300.play(d, h, passes=2)
    reg = [0] * 16; reg[1] = ctl2; starts = bad = 0; worst = None
    for t, p, r, v in out:
        if p != 5 or r > 15: continue
        if r == 0 and v & 0x80 and not v & 0x40 and not v & 1:      # START (playing, not recording)
            unit = 4 if (reg[1] & 3) == 0 else 32
            a0 = (reg[3] << 8 | reg[2]) * unit; a1 = ((reg[5] << 8 | reg[4]) + 1) * unit
            starts += 1
            if a1 > a0 and (a0 < lo or a1 > lo + dn or any(pg not in pages for pg in range(a0 >> 8, (a1 + 255) >> 8))):
                bad += 1; worst = worst or (t, a0, a1)
        reg[r] = v
    up = sum(max(0, min((p0 + n) << 8, lo + dn) - max(p0 << 8, lo)) for p0, n in runs)
    return dict(block=an, data=dn, starts=starts, bad=bad, first_bad=worst, ranges=nr, upload=up,
                crc=(zlib.crc32(data) & 0xFFFFFFFF) == crc)

if __name__ == '__main__':
    r = check(sys.argv[1])
    if not r['block']: print('none'); sys.exit()
    print(' '.join('%s=%s' % kv for kv in r.items()), 'OK' if r['bad'] == 0 and r['crc'] else 'DIFF')
