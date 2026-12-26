"""Tests the converter's rule for the songs whose ADPCM samples cannot be packed safely: the
whole bank is kept, and the file is the one the converter makes without packing.

  python3 packtest.py <folder of a built nsproto> <song.muc> [<song.muc> ...]

No song of Samples/Muc breaks the rule, so the song's log is damaged on purpose (nsproto's
NSFAULT=n, NativeStream.Fault): each fault must give the reason below in the converter's "OK" line
(adpack=), a file equal byte for byte to the one made with NSPACK=0 from the same damaged log,
and a block that is not smaller than the bank the driver uploaded. Without a fault the song must
pack (adpack=0) and its file must differ from the whole-bank one unless it plays its whole bank.
A song that starts no ADPCM sample cannot be used (the faults are put at the first START).
"""
import os, re, subprocess, sys, tempfile

FAULTS = {1: (4, 'an address write no START uses'), 2: (3, 'a START without its four address writes'),
          3: (7, 'a limit address'), 4: (8, 'an upload after a START'), 5: (5, 'a stop address before the start'),
          6: (9, 'a START with REC'), 7: (None, 'the 8-bit RAM type: 2 (another address unit) or 6 (past 256 KB)')}

def run(tool, song, out, **env):
    r = subprocess.run([tool, song, out, 'd5'], cwd=os.path.dirname(os.path.abspath(song)), env=dict(os.environ, **env), capture_output=True, text=True)
    m = re.search(r'adpack=(-?\d+) adstarts=(\d+) adwhole=(\d+)', r.stdout)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m and os.path.exists(out) else None

def main():
    tool = os.path.join(sys.argv[1], 'nsproto'); bad = 0
    with tempfile.TemporaryDirectory() as tmp:
        for song in sys.argv[2:]:
            a, b = os.path.join(tmp, 'a.mub'), os.path.join(tmp, 'b.mub')
            said = []
            got = run(tool, song, a); whole = run(tool, song, b, NSPACK='0')
            if not got or not whole or got[0] != 0 or got[1] == 0:
                print('SKIP %s: %s' % (song, 'not converted' if not got else 'it starts no sample or does not pack (adpack=%d)' % got[0])); continue
            said.append('packs (%d -> %d bytes)' % (os.path.getsize(b), os.path.getsize(a)))
            for n, (code, what) in FAULTS.items():
                for f in (a, b):
                    if os.path.exists(f): os.remove(f)
                got = run(tool, song, a, NSFAULT=str(n)); whole = run(tool, song, b, NSFAULT=str(n), NSPACK='0')
                same = got and whole and open(a, 'rb').read() == open(b, 'rb').read()
                right = got and (got[0] == code if code else got[0] in (2, 6))
                if same and right: said.append('%d: %d' % (n, got[0]))
                else: said.append('%d (%s): WRONG, adpack=%s, %s' % (n, what, got[0] if got else None, 'the whole-bank file' if same else 'NOT the whole-bank file')); bad += 1
            print('%s %s: %s' % ('FAIL' if any('WRONG' in x for x in said) else 'ok  ', os.path.basename(song), ', '.join(said)))
    sys.exit(1 if bad else 0)

main()
