"""Damaged copies of a 0300 file, held in memory: is each accepted or refused as it should be?
Header 37h (msps300: read, and played two passes): an unknown bit, a used F4h without bit0, bit1 not matching the
ADPCM block are refused; a file with F4h and no ADPCM block (01h) is accepted.
The samples (adpcheck: does the file play by itself?): with the block taken out, refused if the song
starts a sample; with the last range a page short, refused if a sample reads that page; with a byte of the
data changed, refused by the CRC.
  python featcheck.py SONG.mub   -> one line: each case accepted or refused, OK if all as meant"""
import sys, os, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300, adpcheck
def reads(d):
    try: dd, h = msps300.parse(d); msps300.play(dd, h, passes=2); return 'accepted'
    except AssertionError: return 'refused'
def plays(d):
    r, _ = adpcheck.checkbytes(d); return 'accepted' if not r['bad'] and (r['crc'] or not r['block']) else 'refused'
def main(path):
    d = open(path, 'rb').read(); f = d[0x37]; out = []; ok = True
    def case(name, dd, want, how=reads):
        nonlocal ok
        got = how(bytes(dd)); ok &= got == want; out.append('%s=%s' % (name, got))
    case('as_is', d, 'accepted'); case('samples', d, 'accepted', plays)
    x = bytearray(d); x[0x37] |= 0x80; case('unknown80', x, 'refused')
    if f & 2:
        r, used = adpcheck.checkbytes(d); ao, an = struct.unpack_from('<II', d, 0x38)
        x = bytearray(d); x[0x37] &= ~2; case('no_bit1', x, 'refused')
        x = bytearray(d); struct.pack_into('<II', x, 0x38, 0, 0); x[0x37] &= ~2; x[8] &= ~0x20   # the block left out (01h if it has F4h)
        case('%02Xh' % x[0x37], x, 'accepted'); case('%02Xh_samples' % x[0x37], x, 'refused' if r['starts'] else 'accepted', plays)
        if r['ranges']:
            at = ao + an - 4; p0, n = struct.unpack_from('<HH', d, at)
            x = bytearray(d); struct.pack_into('<H', x, at + 2, n - 1); case('short_range', x, 'refused' if p0 + n - 1 in used else 'accepted', plays)
        if r['data']: x = bytearray(d); x[ao + 16] ^= 1; case('data_changed', x, 'refused', plays)
    else:
        x = bytearray(d); x[0x37] |= 2; case('bit1_no_block', x, 'refused')
    if f & 1:
        x = bytearray(d); x[0x37] &= ~1; case('no_bit0', x, 'refused')
    print(' '.join(out), 'OK' if ok else 'DIFF')
if __name__ == '__main__': main(sys.argv[1])
