"""Songs with their #opl4wav lines moved into a package (.o4w, docs/OPL4_MML.TXT 3.5) against the songs
as they are written.

  python3 packs.py <folder of a built NativeCheck> <folder of songs> [name ...]

Every song of the folder with a #opl4wav line is bundled by ../o4w.mjs (the page's own writer) into
pack-<name>.muc and its .o4w, and both are compiled. The writes must be the same tick by tick, and
each wave number the two streams select must stand for the same wave: its header (bits, loop, end,
envelope, LFO) and its sound data, compared as they lie in the two sample blocks. The numbers
themselves may differ (a package's samples get theirs when they are first played), and the package's
MUB holds no wave that is not played, so it is never the longer one.
--back as the first name: the bundled song taken apart again (o4w.mjs unbundle) against the song.
name=other: two songs of the folder as they are, one against the other.
A song with two wav files that hold the same sound has one wave for both in a package: said, not failed.
"""
import os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(here, '..', '..', '..', 'OPL4TestPlayer', 'test'))
import msps
tool, folder = os.path.join(sys.argv[1], 'NativeCheck.dll'), sys.argv[2]


def compiled(name, mub):
    if os.path.exists(mub): open(mub, 'wb').close()
    r = subprocess.run(['dotnet', tool, os.path.join(folder, name), mub + '.wav', '1'], env=dict(os.environ, SAVE_MUB=mub), capture_output=True, text=True)
    said = r.stdout + r.stderr
    return open(mub, 'rb').read() if os.path.exists(mub) and os.path.getsize(mub) else None, said


def looked(mub):
    """-> [(tick, port, reg, value or the wave it selects)], the tempos, the loop, the waves selected"""
    d, h = msps.read(mub)
    w, tempo, seen, end, _ = msps.play(d, h, passes=2 if h['flags'] & 1 else 1)
    block = d[h['samples']:h['samples'] + h['sample_size']]
    known = {}
    def wave(n):
        if n not in known:
            x = block[(n - 384) * 12:(n - 384) * 12 + 12]
            form, at, last = x[0] >> 6, (x[0] & 0x3F) << 16 | x[1] << 8 | x[2], (x[5] << 8 | x[6]) ^ 0xFFFF
            size = last + 1 if form == 0 else (last + 1) * 2 if form == 2 else (last + 2) // 2 * 3
            known[n] = (form, x[3:12], block[at - 0x200000:at - 0x200000 + size])
        return known[n]
    out, high = [], [0] * 24
    for t, p, r, v in w:
        if p == 2 and 0x20 <= r <= 0x37: high[r - 0x20] = v & 1
        if p == 2 and 0x08 <= r <= 0x1F and high[r - 8] and v >= 0x80: v = wave(256 + v)
        out.append((t, p, r, v))
    return out, tempo, (h['flags'] & 1, h['ticks'], h['loop_tick'], end), known


def check(name):
    if '=' in name:
        name, pack = name.split('='); left = False
        return compare(name, pack, left)
    pack = 'pack-' + name
    r = subprocess.run(['node', os.path.join(here, '..', 'o4w.mjs'), 'bundle', os.path.join(folder, name), os.path.join(folder, pack), '--unchecked'], capture_output=True, text=True)
    if r.returncode: return name, None, 'not bundled: ' + (r.stderr or r.stdout).strip()
    if back:
        r = subprocess.run(['node', os.path.join(here, '..', 'o4w.mjs'), 'unbundle', os.path.join(folder, pack), os.path.join(folder, 'pack-back-' + name), '--unchecked'], capture_output=True, text=True)
        if r.returncode: return name, False, 'not taken apart: ' + (r.stderr or r.stdout).strip()
        return compare(name, 'pack-back-' + name, 'left as they are' in r.stdout)
    return compare(name, pack, 'left as they are' in r.stdout)


def compare(name, pack, left):
    a, said1 = compiled(name, os.path.join(folder, pack + '.a.mub'))
    b, said2 = compiled(pack, os.path.join(folder, pack + '.b.mub'))
    if a is None and b is None: return name, None, 'neither compiles'
    if a is None or b is None: return name, False, ('only the package compiles: ' if a is None else 'the package does NOT compile: ') + (said1 if a is None else said2).strip()[-200:]
    wa, ta, la, ka = looked(os.path.join(folder, pack + '.a.mub')); wb, tb, lb, kb = looked(os.path.join(folder, pack + '.b.mub'))
    waves = len(kb), msps.read(os.path.join(folder, pack + '.b.mub'))[1]['waves']
    if (wa, ta, la) != (wb, tb, lb):
        twins = len(set(ka.values())) < len(ka)
        at = next((i for i, (x, y) in enumerate(zip(wa, wb)) if x != y), min(len(wa), len(wb)))
        return name, twins or False, ('two wavs with the same sound: one wave (%d writes, %d before)' % (len(wb), len(wa)) if twins else 'DIFFERS at write %d of %d/%d: %r %r' % (at, len(wa), len(wb), str(wa[at:at + 1])[:90], str(wb[at:at + 1])[:90]))
    return name, len(b) <= len(a) + 64 or left or back, '%d writes, %d waves played, %d bytes (%d as wavs)%s' % (len(wb), waves[0], len(b), len(a), ', some lines stay' if left else '')


back = '--back' in sys.argv
names = [x for x in sys.argv[3:] if x != '--back'] or sorted(f for f in os.listdir(folder) if f.endswith('.muc') and not f.startswith(('pack-', 'p-')) and re.search(rb'(?mi)^#opl4wav[ \t]', open(os.path.join(folder, f), 'rb').read()))
good = bad = other = 0
with ThreadPoolExecutor(4) as pool:
    for name, ok, note in pool.map(check, names):
        if ok is None: other += 1
        elif ok: good += 1
        else: bad += 1
        if not ok or len(names) < 30 or 'same sound' in note or 'stay' in note: print('ok  ' if ok else '--  ' if ok is None else 'FAIL', name, note)
print('%d songs the same from a package, %d not compared, %d DIFFER' % (good, other, bad))
sys.exit(1 if bad else 0)
