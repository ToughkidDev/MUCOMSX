"""Checks what a song with #opl4 or #mucomsx is saved as (Engine/Opl4Stream.cs, NativeStream.cs), and
what is said of damaged files.

  python3 streams.py <folder of a built NativeCheck>

- Tempo: songs for the MSX's chips alone, slow, fast and with tempos inside: the ticks of both streams
  last as long as the driver's.
- Repeats: rows with repeats of other lengths, a row that ends beside one that repeats, notes before L:
  where the streams come back to, and what the chips hold there the second time round.
- The YM2608's third FM channel with a pitch for each operator, under every algorithm.
- The notes the page's tracker reads from a stream's chip writes (notes.mjs).
- The song's tags in a #mucomsx MUB, #opl4 and #mucomsx after an end-of-file character, #opl4bits.
- A #mucomsx MUB with its samples left in the #pcm bank, and put back (outside.mjs).
- A .mub or album (.mua) cut short or changed: a message of the program's own, never the runtime's.
Also the page's reader of albums (opl4-album.js), with node."""
import os, random, re, shutil, struct, subprocess, sys, tempfile
sys.dont_write_bytecode = True
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(here, '..', '..', '..', 'OPL4TestPlayer', 'test'))
import msps

tool = os.path.join(sys.argv[1], 'NativeCheck.dll')
tmp = tempfile.mkdtemp()
failed = []
VOICE = '  @1:{\n  7, 4\n  31, 8, 0, 7, 2, 30, 0, 1, 0\n  31, 8, 0, 7, 2, 0, 0, 1, 0\n  31, 8, 0, 7, 2, 34, 0, 2, 0\n  31, 8, 0, 7, 2, 0, 0, 1, 0,"T"}\n'
PSG = 'E255,255,0,0,0,255 v12 o4 l8 '


def tell(name, ok, note=''):
    print(('ok   ' if ok else 'FAIL ') + name + (', ' + note if note else ''))
    if not ok: failed.append(name)


def run(path, **env):
    r = subprocess.run(['dotnet', tool, path, '/dev/null', '0.05'], env=dict(os.environ, **env), capture_output=True, text=True)
    return r.stdout + r.stderr


def song(name, text, both=True):
    """-> {'opl4': path, 'own': path}, the tool's lines"""
    p = os.path.join(tmp, name + '.muc')
    open(p, 'w', encoding='shift_jis', newline='').write(text)
    o, n = os.path.join(tmp, name + '.opl4.mub'), os.path.join(tmp, name + '.own.mub')
    out = run(p, OPL4_MUB=o, OPL4_ONLY='1') + run(p, MUCOMSX_MUB=n, MUCOMSX_ONLY='1', MUCOMSX_TIMES='1')
    return o, n, out


def seconds(path, passes=1):
    """-> how long the stream's ticks take (passes=2: those of the second round), the ticks of a round, where it comes back to"""
    d, h = msps.read(path)
    w, tempo, loop, end, _ = msps.play(d, h, passes=passes)
    own = d[4:8] == b'0200'
    if own:
        # (the header's bit 4: every tick a frame, until a write of 26h; the tick after the write has the tempo)
        tempo = [(0, tempo[0][1], 0 if d[8] & 0x10 else 1)] + [(t + (t > 0), v, 1) for t, p, r, v in w if p == 4 and r == 0x26]
    unit = lambda reg, div: (228 * 262 / 3579545 if own and div == 0 else (256 - reg) * (2304 / 7987200 if own else div * 2736 / 33868800))
    total = 0.0; first, last = (0, h['ticks']) if passes == 1 else (h['ticks'], 2 * h['ticks'] - loop)
    for i, (t, reg, div) in enumerate(tempo):
        to = tempo[i + 1][0] if i + 1 < len(tempo) else 10 ** 9
        total += max(0, min(to, last) - max(t, first)) * unit(reg, div)
    return total, h['ticks'] - (loop or 0), loop


def state(path, passes):
    """what the FM and the wave part of the OPL4 hold after each tick"""
    d, h = msps.read(path)
    w, _, loop, end, _ = msps.play(d, h, passes=passes)
    now, by, i = {}, [], 0
    for t in range(max(x[0] for x in w) + 1):
        while i < len(w) and w[i][0] == t:
            if w[i][1] <= 2: now[w[i][1], w[i][2]] = w[i][3]
            i += 1
        by.append(dict(now))
    return by, loop, end


# ---- tempo ----
# (T becomes a whole number of timer steps, a few percent off; the driver's own times are the closer check)
near = lambda got, want: abs(got - want) < .06 * want + .1
for t in (40, 60, 75, 120):
    # (T n: n quarter notes a minute, 128 clocks to a whole note; eight of them)
    o, n, out = song('slow%d' % t, 'MSXA T%d\nMSXD E255,255,0,0,0,255 v12 o4 l4 cdefgab>c\n' % t)
    want = 8 * 60 / t; a, b = seconds(o)[0], seconds(n)[0]
    far = re.search(r'furthest apart (\d+) samples', out)
    tell('slow%d' % t, near(a, want) and near(b, want) and far and int(far.group(1)) <= 2,
         '%.2f s as #opl4, %.2f s as #mucomsx (the song is %.2f s), the #mucomsx ticks %s sample(s) from the driver\'s' % (a, b, want, far and far.group(1)))
# (at a new tempo the stream's timer takes it a tick after the driver's emulation does: MUCOMSX_STREAM_MUB.TXT 5.5)
for name, body in (('changes', 'cdef T100 cdef T150 cdef'), ('changes-loop', 'L cdef T100 cdef T150 cdef')):
    o, n, out = song(name, 'MSXD T120 ' + PSG + body + '\n')
    want = 2 * 60 / 120 + 2 * 60 / 100 + 2 * 60 / 150; a, b = (seconds(p, 2 if 'loop' in name else 1)[0] for p in (o, n))
    far = re.search(r'furthest apart (\d+) samples', out)
    tell(name, near(a, want) and near(b, want) and far and int(far.group(1)) <= 300, '%.2f s as #opl4, %.2f s as #mucomsx (the tempos make %.2f s)' % (a, b, want))

# (a score of the MSX's compiler (msPb 0103 on) with the YM2608's SSG alone: its tempo goes to the driver's timer only)
o, n, out = song('ssg-tempo', '#mucom88 1.7\nMSXD ?XU1 cdefgab>c\nD t120C96 ' + PSG + 'cdefgab>c\n')
far = re.search(r'furthest apart (\d+) samples', out); a, b = seconds(o)[0], seconds(n)[0]
tell('ssg-tempo', abs(a - b) < .02 * b and far and int(far.group(1)) <= 1200, '%.2f s as #opl4, %.2f s as #mucomsx, %s sample(s) from the driver\'s' % (a, b, far and far.group(1)))
# (a round that ends at another tempo than it began at: the next ones go at that one, in a VGM made of the stream too)
n = song('carried', VOICE + 'A t170 @1 v12 o4 l8 L cdef t120 cdef\n')[1]; v = n[:-3] + 'vgm'
run(os.path.join(tmp, 'carried.muc'), MUCOMSX_MUB=n, MUCOMSX_ONLY='1', MUCOMSX_VGM=v)
got = int.from_bytes(open(v, 'rb').read()[0x20:0x24], 'little') / 44100; want = seconds(n, 2)[0]
tell('carried', abs(got - want) < .01, 'a second round of %.2f s, %.2f s in the VGM (the first is %.2f s)' % (want, got, seconds(n)[0]))

# ---- repeats ----
for name, text, period in (
        ('one-ends', VOICE + 'A T150 @1 v12 l4 cdefgab>c\nB @1 v12 o3 L l4 cdef\n', 128),
        ('voice-before-L', VOICE + VOICE.replace('@1', '@2').replace('7, 4', '4, 2') + 'A T150 @1 v12 o4 l4 L c d @2 e f g\n', 160),
        ('unequal', VOICE + 'A T150 @1 v12 o4 L l4 cde\nB @1 v12 o3 L l4 cdef\n', 384),
        ('intro-note', VOICE + 'A T150 @1 v12 o4 l4 c L d e f g\n', 128)):
    o, n, _ = song(name, text); a, b = seconds(o), seconds(n)
    # the second round of the stream against the same song with its repeats written out
    flat = VOICE + '\n'.join((l.split('L')[0] + l.split('L')[1].strip() * 1 + (' ' + l.split('L')[1].strip()) * 11) if 'L' in l else l for l in text[len(VOICE):].strip('\n').split('\n')) + '\n'
    f, _, _ = song(name + '-flat', flat)
    x, loop, end = state(o, 3); y, _, _ = state(f, 1); m = min(len(x), len(y), end + 2 * (end - loop)) - 1
    bad = [t for t in range(m) if x[t] != y[t]]
    tell(name, a[1] == period and b[1] == period and not bad, 'rounds of %d and %d ticks, %d ticks as the song written out%s' % (a[1], b[1], m, ': NOT from tick %d' % bad[0] if bad else ''))

# (a part that only sets the tempo goes on after the music: the song ends)
o, n, _ = song('silent', VOICE + 'A t200 @1 v13 o4 l8 c e g e c e g e\nF L t200 r%9 t201 r%5\n'); a, b = seconds(o), seconds(n)
tell('silent', a[2] is None and b[2] is None, 'a repeat without a sound: both streams end (%d and %d ticks)' % (a[1], b[1]))

# ---- the third FM channel's operators at pitches of their own (S), under every algorithm ----
got = []
for alg in range(8):
    x = song('fm3-alg%d' % alg, VOICE.replace('7, 4', '7, %d' % alg) + 'C T150 @1 v12 S100,50,30,0 o3 l4 c e S0,0,0,0 g c\n')[2]
    got.append(re.search(r'FM notes (\d+)', x).group(1) if 'FM notes' in x and not re.search('Unhandled|Exception', x) else '-')
tell('fm3 algorithms', all(g.isdigit() and int(g) > 0 for g in got), 'the FM notes of algorithms 0 to 7: ' + ' '.join(got))

# ---- the notes the tracker reads from a stream (chip-notes.js, opl4-notes.js) ----
subprocess.run([sys.executable, os.path.join(here, 'mkwav.py'), tmp], check=True)
OPL = '  @1:{ 3,0, 15,4,6,3,22,0,1,0,0,1,0,0, 15,2,6,2,0,0,1,0,0,1,0,0 }\n'
WAV = '#opl4wav 1,tone,tone16.wav,100\n'
for name, text, want in (
        # (a pitch that wobbles over the line between two semitones; the two rows' channels are FM1 and FM7)
        ('wobble', OPL + '?KE1={0%12,L 20%3,-20%6,0%3}\nOP3A1 t155 @1 v12 o4 ?DT12 ?KE1,150,200 c1\nOP3G @1 v11 o4 g1\n', {'FM1': '60', 'FM7': '67'}),
        # (the same note again and tied, a tied note of another pitch, a deep vibrato, a slide of an octave)
        ('played', OPL + 'OP3B t150 @1 v12 o4 l8 c c d&d e&g c&c r M4,1,20,6 a4 MF0 r b r {c>c}\n', {'FM2': '60 60 62 64 67 60 69 71 ...'}),
        # (a wave of the song's own: its file is 16,000 Hz, so o4c is 17 semitones under 44,100 Hz)
        ('waves', WAV + 'WAVA t150 @1 v12 o4 l8 c d e c c\nWAVX @1 v12 o4 l8 g r a\n', {'WAV1': '43 45 47 43 43', 'WAV24': '50 52'}),
        # (the chip's rhythm sounds: MSX-MUSIC's drums in a #opl4 song)
        ('drums', '#opl4\n' + VOICE + 'A T150 @1 v12 o4 l4 cdef\nMSXG v63,31,31,31,31,31,0 l4 @9 c @8 c @10 c @4 c\n', {'FM1': '60 62 64 65', 'RHY': 'BD+HH HH SD+HH TOP'})):
    m = os.path.join(tmp, name + '.mub'); v = m[:-3] + 'vgm'
    open(m[:-3] + 'muc', 'w', newline='').write(text)
    run(m[:-3] + 'muc', **{'OPL4_MUB' if text.startswith('#opl4\n') else 'SAVE_MUB': m}); run(m, VGM_OUT=v)
    r = subprocess.run(['node', os.path.join(here, 'notes.mjs'), v], capture_output=True, text=True)
    got = dict(x.split(': ', 1) for x in r.stdout.strip().split('\n') if ': ' in x)
    ok = got.keys() == want.keys() and all(got[k].startswith(w[:-3]) if w.endswith('...') else got[k] == w for k, w in want.items())
    tell('notes, ' + name, ok, '; '.join('%s %s' % x for x in got.items()) + r.stderr.strip()[-200:])

# ---- tags ----
text = '#title テスト曲\n#composer 作者\n#mucomsx\n' + VOICE + 'A T150 @1 v12 o4 l4 cdef\n'
o, n, _ = song('tags', text); d, h = msps.read(n)
block = d[h['tags']:h['tags'] + h['tag_size']].decode('shift_jis')
played = run(n)
tell('tags', h['tags'] > 0 and '#title テスト曲' in block and '#composer 作者' in block and 'テスト曲' in played, 'the #mucomsx MUB has its title and composer')
x = song('tail', VOICE + 'A T150 @1 v12 l4 cdef\n\x1a#mucomsx\n#opl4\n')[2]
tell('tail', 'mucomsx tag False' in x and 'opl4 tag False' in x, 'tags after the end-of-file character are not read')
x = song('bits', '#opl4\n#opl4bits 16\n' + VOICE + 'A T150 @1 v12 l4 cdef\n')[2]
y = song('bits12', '#opl4\n#opl4bits 12\n' + VOICE + 'A T150 @1 v12 l4 cdef\n')[2]
tell('bits', '2:1 #opl4bits is 8, 12 or auto' in x and '#opl4bits is' not in y)

# ---- the samples left in the #pcm bank ----
subprocess.run([sys.executable, os.path.join(here, 'mkbank.py'), tmp], check=True)
for name, bank, k in (('bank', 'TEST.BIN', '@1 c @3 e @2 c @1 g'), ('bank-mda', 'MANY.MDA', '@120 c @7 c @64 c @7 c'), ('bank-over', 'OVER.MDA', '@5 c @2 c @4 c @2 e')):
    p = song(name, '#mucomsx\n#pcm %s\n%sA T150 @1 v12 l4 cdef\nK T150 v200 o4 l4 %s\n' % (bank, VOICE, k))[1]
    r = subprocess.run(['node', os.path.join(here, 'outside.mjs'), p, os.path.join(tmp, bank)], capture_output=True, text=True)
    tell(name, r.returncode == 0, (r.stdout + r.stderr).strip().split(': ', 1)[-1])

# ---- damaged files ----
RAW = re.compile(r'Unhandled|Exception|Index was outside|Arithmetic operation|Offset and length|Object reference|was out of range|Specified argument|Array dimensions')
R = random.Random(7)
good = {k: open(p, 'rb').read() for k, p in (('opl4', o), ('own', n))}


def broken(d, i):
    d = bytearray(d)
    if i % 3 == 0: return bytes(d[:R.randrange(8, len(d))])
    for _ in range(R.randint(1, 4)):
        if i % 3 == 1: at = R.randrange(8, 64); d[at] = R.choice((0, 1, 0x7F, 0x80, 0xFF, R.randrange(256)))
        else: d[R.randrange(64, len(d))] = R.randrange(256)
    return bytes(d)


folder = os.path.join(tmp, 'broken'); os.mkdir(folder)
raw = said = whole = 0
for i in range(36):
    p = os.path.join(folder, '%d.mub' % i); open(p, 'wb').write(broken(good['opl4' if i % 2 else 'own'], i))
    x = run(p, VGM_OUT=os.path.join(folder, 'x.vgm'))
    if RAW.search(x): raw += 1; print('     ', i, RAW.search(x).group(0))
    if 'start failed' in x: said += 1
    else: whole += 1
tell('damaged .mub', raw == 0 and said > 5, '%d refused with a message, %d still played, %d with the runtime\'s own text' % (said, whole, raw))

pack = os.path.join(tmp, 'pack'); os.mkdir(pack); os.mkdir(os.path.join(pack, 'a'))
shutil.copy(o, os.path.join(pack, 'a', 'one.mub')); shutil.copy(n, os.path.join(pack, 'two.mub'))
album = os.path.join(tmp, 'x.mua')


def tool_run(*a):
    r = subprocess.run(['dotnet', tool, *a], capture_output=True, text=True); return r.returncode, r.stdout + r.stderr


tool_run('--album-pack', album, pack)
code, x = tool_run('--album-unpack', album, os.path.join(tmp, 'back'))
same = code == 0 and all(open(os.path.join(tmp, 'back', q), 'rb').read() == open(os.path.join(pack, q), 'rb').read() for q in ('a/one.mub', 'two.mub'))
tell('album', same, 'the songs come back as they were')
a = open(album, 'rb').read(); raw = silent = 0; paths = [album]
for i in range(18):
    b = bytearray(a)
    if i % 2: b = b[:R.randrange(8, len(b))]
    else: b[R.randrange(8, 96)] ^= R.choice((1, 0x40, 0x80, 0xFF))
    p = os.path.join(folder, '%d.mua' % i); open(p, 'wb').write(b); paths.append(p)
    code, x = tool_run('--album-unpack', p, os.path.join(tmp, 'b%d' % i))
    raw += bool(RAW.search(x)); silent += code == 0 and bytes(b) != a and not x.strip().endswith('songs')
b = bytearray(a); at = a.index(b'two.mub'); b[at:at + 7] = b'../x.mu'; p = os.path.join(folder, 'out.mua'); open(p, 'wb').write(b)
code, x = tool_run('--album-unpack', p, os.path.join(tmp, 'inside'))
tell('damaged album', raw == 0 and silent == 0 and code == 1 and not os.path.exists(os.path.join(tmp, 'x.mu')), 'a message each time; a name that leads out of the folder is refused')
js = '''import { readFileSync } from 'node:fs'; import { albumSongs } from '%s';
let bad = 0; for (const p of process.argv.slice(2)) { const f = readFileSync(p); const d = f.buffer.slice(f.byteOffset, f.byteOffset + f.length);
  let n = 0; try { for (const s of albumSongs(d) || []) { s.get(); n++; } } catch (e) { if (e.message !== 'damaged album') { bad++; console.log(p, e.message); } }
  if (p === process.argv[2] && n !== 2) bad++; } console.log('bad', bad);''' % ('file://' + os.path.abspath(os.path.join(here, '..', '..', 'opl4-album.js')))
open(os.path.join(tmp, 'album.mjs'), 'w').write(js)
r = subprocess.run(['node', os.path.join(tmp, 'album.mjs')] + paths, capture_output=True, text=True)
tell('album, the page\'s reader', r.stdout.strip().endswith('bad 0'), (r.stdout + r.stderr).strip().split('\n')[0] if 'bad 0' not in r.stdout else '')

print('failed: ' + ', '.join(failed) if failed else 'all passed')
sys.exit(1 if failed else 0)
