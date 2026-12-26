"""The ADPCM block with only the samples the song plays, against the whole bank (msPs 0200).
nsproto with NSPACK=both writes song.whole.mub (the bank as the driver uploaded it, the driver's address
writes) and song.mub (the played samples from address 0, the address writes changed). This reads both from
the format text (../test/msps.py), plays each (two passes when the song repeats) and checks that
  - every write other than a sample's address (port 5, 02h-05h) is the same, in the same tick and order;
  - every START (port 5 00h, bit7 without REC and reset) reads the same bytes in both files, the same
    number of them, and they all lie in the packed data;
  - the packed data has no byte that no START reads, starts at address 0, its range table is the pages
    of the data and its CRC-32 is right;
  - a song that starts no sample has no block (header 08h bit5, 38h, 3Ch).
Two files that are the same: "none" without a block; with one, the checks still run (a song that plays its
whole bank from address 0 passes them: OK ... same), and "kept" when they do not pass (the song kept the
whole bank: nsproto's adpack= other than 0).
  python packcheck.py song.whole.mub song.mub   -> ... OK / none / kept / a line naming what differs (exit code 1)"""
import sys, os, struct, zlib
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
import msps

def block(d):
    ao, an = struct.unpack_from('<II', d, 0x38)
    if not an: return None
    b = d[ao:ao + an]; n = b[2] | b[3] << 8; lo, dn, crc = struct.unpack_from('<III', b, 4)
    assert 16 + dn + 4 * n == an and ao + an <= len(d), (dn, n, an)
    return dict(ctl2=b[0], lo=lo, data=b[16:16 + dn], crc=crc, runs=[struct.unpack_from('<HH', b, 16 + dn + 4 * i) for i in range(n)])

def walk(path):
    """-> the file, its block, the writes without sample addresses [(tick, port, reg, val)], the STARTs [(a0, a1)]"""
    d, h = msps.read(path); b = block(d)
    out = msps.play(d, h, passes=2 if h['flags'] & 1 else 1)[0]
    reg = [0] * 16; reg[1] = b['ctl2'] if b else 0; rest = []; starts = []
    for t, p, r, v in out:
        if p == 5 and 2 <= r <= 5: reg[r] = v; continue
        rest.append((t, p, r, v))
        if p != 5 or r > 15: continue
        reg[r] = v
        if r == 0 and v & 0x80 and not v & 0x41:
            unit = 4 if (reg[1] & 3) == 0 else 32
            starts.append(((reg[3] << 8 | reg[2]) * unit, ((reg[5] << 8 | reg[4]) + 1) * unit))
    return d, b, rest, starts

def check(whole, packed):
    dw, bw, rw, sw = walk(whole); dp, bp, rp, sp = walk(packed)
    if dw == dp and not bw: return 'none', True
    text, ok = compare(dw, bw, rw, sw, dp, bp, rp, sp)
    if dw == dp: return (text + ' same', True) if ok else ('kept', True)
    return text, ok

def compare(dw, bw, rw, sw, dp, bp, rp, sp):
    bad = []
    if rw != rp:
        i = next((i for i, (x, y) in enumerate(zip(rw, rp)) if x != y), min(len(rw), len(rp)))
        bad.append('other writes differ at %d of %d/%d' % (i, len(rw), len(rp)))
    if len(sw) != len(sp): bad.append('starts %d/%d' % (len(sw), len(sp)))
    wn = len(bw['data']) if bw else 0
    if not sp:
        if bp or dp[8] & 0x20: bad.append('a block without a START')
        return 'starts=0 whole=%d packed=0 %s' % (wn, ' '.join(bad).replace(' ', '_') if bad else 'OK'), not bad
    if not bp: return 'no block', False
    pd = bp['data']; used = bytearray(len(pd)); differ = outside = 0
    def ram(b, a0, a1):                  # (the whole bank: RAM the driver did not write reads 00h)
        lo = b['lo']; x = b['data'][max(a0 - lo, 0):max(a1 - lo, 0)]
        return bytes(max(0, min(a1, lo) - a0)) + x + bytes((a1 - a0) - max(0, min(a1, lo) - a0) - len(x))
    for (a0, a1), (b0, b1) in zip(sw, sp):
        if not 0 <= b0 < b1 <= len(pd) or b1 - b0 != a1 - a0: outside += 1; continue
        if ram(bw, a0, a1) != pd[b0:b1]: differ += 1
        used[b0:b1] = b'\1' * (b1 - b0)
    if differ: bad.append('samples that differ %d' % differ)
    if outside: bad.append('samples outside the data %d' % outside)
    if used.count(0): bad.append('bytes no START reads %d' % used.count(0))
    if bp['lo']: bad.append('data at %d' % bp['lo'])
    if (zlib.crc32(pd) & 0xFFFFFFFF) != bp['crc']: bad.append('CRC')
    if bp['runs'] != [(0, (len(pd) + 255) >> 8)]: bad.append('range table %r' % (bp['runs'][:3],))
    if not dp[8] & 0x20: bad.append('08h bit5')
    return 'starts=%d samples=%d whole=%d packed=%d file=%d/%d %s' % (len(sp), len(set(sp)), wn, len(pd), len(dp), len(dw),
                                                                        ' '.join(bad).replace(' ', '_') if bad else 'OK'), not bad

if __name__ == '__main__':
    text, ok = check(sys.argv[1], sys.argv[2])
    print(text); sys.exit(0 if ok else 1)
