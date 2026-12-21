"""Header 37h, positive and negative: copies of a 0300 file with 37h changed, read and played two passes
by msps300 (the reader must refuse an unknown bit, a used F4h without bit0, bit1 not matching the ADPCM
block; a file with F4h and no ADPCM block, 01h, must play).
  python featcheck.py SONG.mub [tmpdir]   -> one line: each case accepted or refused, OK if all as meant"""
import sys, os, struct, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps300
def tryit(d, tmp):
    p = os.path.join(tmp, 'featcheck.mub'); open(p, 'wb').write(d)
    try:
        dd, h = msps300.read(p); msps300.play(dd, h, passes=2); return 'accepted'
    except AssertionError as e: return 'refused'
def main(path, tmp):
    d = bytearray(open(path, 'rb').read()); f = d[0x37]; out = []; ok = True
    def case(name, dd, want):
        nonlocal ok
        got = tryit(bytes(dd), tmp); ok &= got == want; out.append('%s=%s' % (name, got))
    case('as_is', d, 'accepted')
    x = bytearray(d); x[0x37] |= 0x80; case('unknown80', x, 'refused')
    if f & 2:
        x = bytearray(d); x[0x37] &= ~2; case('no_bit1', x, 'refused')
        x = bytearray(d); struct.pack_into('<II', x, 0x38, 0, 0); x[0x37] &= ~2; x[8] &= ~0x20   # the block left out (01h if it has F4h)
        case('%02Xh' % x[0x37], x, 'accepted')
    else:
        x = bytearray(d); x[0x37] |= 2; case('bit1_no_block', x, 'refused')
    if f & 1:
        x = bytearray(d); x[0x37] &= ~1; case('no_bit0', x, 'refused')
    print(' '.join(out), 'OK' if ok else 'DIFF')
if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else tempfile.gettempdir())
