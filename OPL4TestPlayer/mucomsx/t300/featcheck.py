"""Damaged copies of a 0300 file, held in memory: is each accepted or refused as it should be?
Header (msps300: read, and played two passes): an unknown bit in 37h, a used F4h without bit0, a used 50h without
bit2, bit1 or 08h bit5 not matching the ADPCM block are refused; a file with no ADPCM block is accepted.
The samples (adpcheck: does the file play by itself?): with the block taken out, refused if the song
starts a sample; with the last range a page short, refused if a sample reads that page; with a byte of the
data changed, refused by the CRC; with a sample's start put after its end (the stream's byte), refused; the
range table with an empty range, a range repeated, a page past the data: refused.
  python featcheck.py SONG.mub   -> one line: each case accepted or refused, OK if all as meant (else exit code 1)"""
import sys, os, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300, adpcheck
def reads(d):
    try: dd, h = msps300.parse(d); msps300.play(dd, h, passes=2); return 'accepted'
    except AssertionError: return 'refused'
def plays(d):
    r, _ = adpcheck.checkbytes(d); return 'accepted' if adpcheck.good(r) else 'refused'
def reversed_start(d):
    """-> a copy whose first started sample has its start after its end (the start's high byte, in the stream), or None"""
    dd, h = msps300.parse(d); where = []; out, *_ = msps300.play(dd, h, passes=2, where=where)
    reg = {}; at = {}
    for (t, p, r, v), o in zip(out, where):
        if p != 5 or r > 15: continue
        if r == 0 and v & 0x80 and not v & 0x41:
            if 3 not in at or reg.get(5, 0) == 255: return None
            x = bytearray(d); x[at[3]] = reg.get(5, 0) + 1; return x
        reg[r] = v; at[r] = o
    return None
def main(path):
    d = open(path, 'rb').read(); f = d[0x37]; out = []; ok = True
    def case(name, dd, want, how=reads):
        nonlocal ok
        got = how(bytes(dd)); ok &= got == want; out.append('%s=%s' % (name, got))
    case('as_is', d, 'accepted'); case('samples', d, 'accepted', plays)
    x = bytearray(d); x[0x37] |= 0x80; case('unknown80', x, 'refused')
    x = bytearray(d); x[8] ^= 0x20; case('bit5', x, 'refused')
    if f & 2:
        r, used = adpcheck.checkbytes(d); ao, an = struct.unpack_from('<II', d, 0x38)
        lo, dn = struct.unpack_from('<II', d, ao + 4)
        x = bytearray(d); x[0x37] &= ~2; case('no_bit1', x, 'refused')
        x = bytearray(d); struct.pack_into('<II', x, 0x38, 0, 0); x[0x37] &= ~2; x[8] &= ~0x20   # the block left out
        case('no_block', x, 'accepted'); case('no_block_samples', x, 'refused' if r['starts'] else 'accepted', plays)
        if r['ranges']:
            at = ao + an - 4; p0, n = struct.unpack_from('<HH', d, at)
            x = bytearray(d); struct.pack_into('<H', x, at + 2, n - 1); case('short_range', x, 'refused' if p0 + n - 1 in used or n == 1 else 'accepted', plays)
            x = bytearray(d); struct.pack_into('<H', x, at + 2, 0); case('empty_range', x, 'refused', plays)
            x = bytearray(d); struct.pack_into('<H', x, at + 2, n + 1); case('page_more', x, 'refused' if (p0 + n) << 8 >= lo + dn else 'accepted', plays)
            if r['ranges'] > 1: x = bytearray(d); x[at:at + 4] = d[at - 4:at]; case('range_twice', x, 'refused', plays)
        if r['data']: x = bytearray(d); x[ao + 16] ^= 1; case('data_changed', x, 'refused', plays)
        x = reversed_start(d)
        if x is not None: case('start_after_end', x, 'refused', plays)
    else:
        x = bytearray(d); x[0x37] |= 2; case('bit1_no_block', x, 'refused')
    if f & 1:
        x = bytearray(d); x[0x37] &= ~1; case('no_bit0', x, 'refused')
    if f & 4:
        x = bytearray(d); x[0x37] &= ~4; case('no_bit2', x, 'refused')
    print(' '.join(out), 'OK' if ok else 'DIFF'); return ok
if __name__ == '__main__': sys.exit(0 if main(sys.argv[1]) else 1)
