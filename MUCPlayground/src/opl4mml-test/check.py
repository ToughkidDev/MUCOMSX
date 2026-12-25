"""Checks the OPL4 MML compiler (Engine/Opl4Mml.cs) against the songs here.

  python3 check.py <folder of a built NativeCheck> [--write]

  dotnet build MUCPlayground/src/NativeCheck -c Release -p:Mdp4MacDir=<as build.sh makes it> -o <folder>

songs/*.muc    are compiled; the register writes of each stream MUB, read back with
               OPL4TestPlayer/test/msps.py (a reader written from the format description), must be
               those of songs/*.txt. --write makes the .txt files from what the compiler gives:
               read them before keeping them.
               pitch.muc, fmpitch.muc and adpitch.muc are also played, and the pitch of each of their notes
               measured in the sound.
               Every MUB is played by the Z80 player in OPL4TestPlayer's simulator, when that is
               built (OPL4TestPlayer/test/run.sh): its writes must be the reader's, none while the
               chip is busy or loading a wave header. The compiler's estimate of the heaviest
               tick is compared with the tick the simulator found heaviest.
songs/with-*   have rows of other chips (YM2608, MSX-MUSIC, the MSX's PSG, SCC) too. The song
               without its OPL4 MML rows is played apart, and its driver's writes, filtered here
               as docs/OPL4_STREAM_MUB.TXT says, must be the stream's writes to ports 3 to 7,
               tick by tick, for as long as that log runs (over the stream's repeats).
refused/*.muc  must give a message that holds the text after "; expect:" on their first row.

--worker       also exports every song with the page's own worker and WASM (MUCPlayground/engine,
               Node 22+): the MUBs must be the same, byte for byte.

The wav files are made by mkwav.py and the ADPCM bank by mkbank.py, from formulas, into a
temporary folder with the songs.
"""
import math, os, re, shutil, struct, subprocess, sys, tempfile, wave, zlib

here = os.path.dirname(os.path.abspath(__file__))
player = os.path.normpath(os.path.join(here, '..', '..', '..', 'OPL4TestPlayer', 'test'))
sys.path.insert(0, player)
import msps

tool = os.path.join(sys.argv[1], 'NativeCheck.dll')
write = '--write' in sys.argv
failed = []


def compile_song(folder, name, seconds=1):
    """-> (the tool's lines, the MUB's path or None)"""
    mub = os.path.join(folder, name + '.mub')
    if os.path.exists(mub): os.remove(mub)
    r = subprocess.run(['dotnet', tool, os.path.join(folder, name + '.muc'), os.path.join(folder, name + '.out.wav'), str(seconds)],
                       env=dict(os.environ, SAVE_MUB=mub), capture_output=True, text=True)
    return r.stdout + r.stderr, mub if os.path.exists(mub) else None


def writes_text(mub):
    d, h = msps.read(mub)
    w, tempo, seen, end, deep = msps.play(d, h)
    lines = ['ticks %d, repeats from %s, tempo %s' % (end, seen, ' '.join('%d:%d/%d' % x for x in tempo)),
             'waves %d, sample block %d bytes' % (h['waves'], h['sample_size'])]
    if h['adpcm_size']: lines.append('YM2608 ADPCM block %d bytes, CRC %08X' % (h['adpcm_size'], zlib.crc32(d[h['adpcm']:h['adpcm'] + h['adpcm_size']])))
    last = None
    for t, p, r, v in w:
        if t != last: lines.append('%5d:' % t); last = t
        lines[-1] += ' %s%02X=%02X' % ('?fw'[p] if p in (1, 2) else '%d:' % p, r, v)
    return '\n'.join(lines) + '\n'


def others(folder, name, mub):
    """-> (ticks compared, ticks that differ) of the stream's ports 3 to 7 against the other rows' own driver."""
    text = open(os.path.join(folder, name + '.muc'), 'rb').read().decode('latin1')
    rest = '\n'.join('' if re.match(r'[ \t]*(WAV[A-X]+|OP3[A-L]+|RHTM|ADPB)[ \t]|#[ \t]*(opl4wav|opl3voice)|# \*2\{', l) else l for l in text.split('\n'))
    open(os.path.join(folder, name + '.rest.muc'), 'wb').write(rest.encode('latin1'))
    dump = os.path.join(folder, name + '.rest.txt')
    subprocess.run(['dotnet', tool, os.path.join(folder, name + '.rest.muc'), os.path.join(folder, 'rest.out.wav')],
                   env=dict(os.environ, TICK_DUMP=dump), capture_output=True, text=True)
    log = [[int(x, 16) for x in line.split(' (+')[0].split()[2:]] for line in open(dump) if not line.startswith('#')]
    d, h = msps.read(mub)
    chips = h['chips']; mode = sch = None; loading = False; want = []
    for tick in log:
        o = []
        for w in tick:
            src, reg, val = w >> 16, (w >> 8) & 255, w & 255
            if (src <= 1 and not chips & 8) or (src == 2 and not chips & 0x10) or (src == 3 and not chips & 4) or (src >= 4 and not chips & 0x20): continue
            if src == 1 and reg == 0:                       # the ADPCM's memory write, from 60h to the next control write
                if val & 0x60 == 0x60: loading = True; continue
                loading = False
            if src == 1 and loading: continue
            if src == 0:
                if reg in (0x24, 0x25, 0x26): continue      # the timers stay the player's
                if reg == 0x27:                             # only the mode of channel 3, when it changes
                    if val & 0xC0 == mode: continue
                    mode = val & 0xC0; val = mode | 0x30
                if reg == 0x29:                             # only bit 7, when it changes
                    if val & 0x80 == sch: continue
                    sch = val & 0x80; val = sch
            if src <= 1: port = 4 + src
            elif src == 2: port = 6
            elif src == 3: port = 3
            else:                                           # the SCC's parts, as the stream's port 7 numbers them
                part = src - 4; port = 7
                if (part in (0, 4) and reg > 0x9F) or (part == 1 and reg > 9) or (part == 2 and reg > 4) or part > 5: continue
                reg = reg if part in (0, 4) else 0xA0 + reg if part == 1 else 0xAA + reg if part == 2 else 0xAF if part == 3 else 0xC0
            o.append((port, reg, val))
        want.append(o)
    n = len(want) - 2                                       # (the log's last ticks may be cut short)
    passes = 1 if not h['flags'] & 1 else 3 + max(0, n - h['ticks']) // max(1, h['ticks'] - h['loop_tick'])
    w, tempo, seen, end, deep = msps.play(d, h, passes=passes)
    got = {}
    for t, p, r, v in w:
        if 3 <= p <= 7: got.setdefault(t, []).append((p, r, v))
    m = min(n, end)
    return m, sum(1 for i in range(m) if got.get(i, []) != want[i])


PITCH = {   # the notes of the songs that are measured, as MIDI numbers (69 = 440 Hz)
    'pitch': [60, 64, 69, 72, 76, 81, 81.5, 48],
    # an OP3 row's o5a is 440 Hz, as a YM2608 FM row's; D10 on a is 1050/1040 of its F-number
    'fmpitch': [69, 48, 72, 45, 88, 69 + 12 * math.log2(1050 / 1040), 24, 107],
}
# ADPB plays its sample at 55,467 Hz x delta-N / 65,536, as the K part does: delta-N is MUCOM88's
# table for c to b (with D added), halved for each octave above 1. Sample @3 has 32 samples a cycle.
DELTA = [0x49BA, 0x4E1C, 0x52C1, 0x57AD, 0x5CE4, 0x626A, 0x6844, 0x6E77, 0x7509, 0x7BFE, 0x835E, 0x8B2D]
def adpb(semitone, octave, d=0):
    return 69 + 12 * math.log2(7987200 / 144 * ((DELTA[semitone] + 200 + d) >> (octave - 1)) / 65536 / 32 / 440)
PITCH['adpitch'] = [adpb(0, 1), adpb(9, 1), adpb(0, 2), adpb(9, 2), adpb(0, 3), adpb(0, 1, 1000), adpb(4, 1), adpb(11, 1)]


def pitches(path, notes):
    """eight quarter notes at t200; the pitch of each by its rising zero crossings."""
    w = wave.open(path); n = w.getnframes(); left = struct.unpack('<%dh' % (n * 2), w.readframes(n))[0::2]
    tick = (256 - 200) * 2304 / 7987200
    worst = 0
    for k, note in enumerate(notes):
        seg = left[int((k * 32 + 8) * tick * 44100):int((k * 32 + 28) * tick * 44100)]
        zc = [i - 1 - seg[i - 1] / (seg[i] - seg[i - 1]) for i in range(1, len(seg)) if seg[i - 1] < 0 <= seg[i]]
        if len(zc) < 3: return 9999
        f = (len(zc) - 1) / ((zc[-1] - zc[0]) / 44100)
        worst = max(worst, abs(1200 * math.log2(f / (440 * 2 ** ((note - 69) / 12)))))
    return worst


with tempfile.TemporaryDirectory() as tmp:
    subprocess.run([sys.executable, os.path.join(here, 'mkwav.py'), tmp], check=True)
    subprocess.run([sys.executable, os.path.join(here, 'mkbank.py'), tmp], check=True)
    for f in os.listdir(os.path.join(here, 'songs')):
        if f.endswith('.voice'): shutil.copy(os.path.join(here, 'songs', f), tmp)
    sim = None
    if os.path.exists(os.path.join(player, 'build', 'player.bin')):
        try:
            import sim
        except Exception as e:
            print('the Z80 simulator is not used:', e)
    for f in sorted(os.listdir(os.path.join(here, 'songs'))):
        if not f.endswith('.muc'): continue
        name = f[:-4]
        shutil.copy(os.path.join(here, 'songs', f), tmp)
        out, mub = compile_song(tmp, name, 5 if name in PITCH else 1)
        if mub is None: failed.append(name); print('FAIL', name, 'did not compile:\n' + out); continue
        got = writes_text(mub)
        want_path = os.path.join(here, 'songs', name + '.txt')
        if write: open(want_path, 'w').write(got)
        want = open(want_path).read() if os.path.exists(want_path) else ''
        ok = got == want
        note = ''
        if name in PITCH:
            cents = pitches(os.path.join(tmp, name + '.out.wav'), PITCH[name])
            note += ', notes within %.1f cents' % cents
            ok = ok and cents < (2 if name == 'pitch' else 3)
        if name.startswith('with-'):
            m, differ = others(tmp, name, mub)
            note += ', other chips: %d ticks as their driver wrote them' % m if differ == 0 and m > 100 else ', other chips: %d of %d ticks DIFFER from their driver' % (differ, m)
            ok = ok and differ == 0 and m > 100
        if sim:
            r = sim.run(mub)
            note += ', Z80 player: writes %s, busy %d, during a header load %d' % ('the same' if r['ok'] else 'DIFFER', r['viol'], r['ldviol'])
            ok = ok and r['ok'] and r['viol'] == 0 and r['ldviol'] == 0
            if r['opviol'] or r['olviol']: note += ', YM2608 writes too early %d, YM2413 %d' % (r['opviol'], r['olviol']); ok = False
            said = re.search(r'heaviest tick about (\d+)% of a tick', out)
            if said and r['ticks']:
                est, real = int(said.group(1)), max(100 * x[0] / x[1] for x in r['ticks'])     # of the tick's length
                note += ', heaviest tick %d%% estimated, %.0f%% played' % (est, real)
                ok = ok and abs(est - real) <= max(3, real * 0.15)
        print('ok  ' if ok else 'FAIL', name + note + ('' if got == want else ': the writes are not those of ' + name + '.txt'))
        if not ok: failed.append(name)
    if '--worker' in sys.argv:
        names = sorted(f[:-4] for f in os.listdir(os.path.join(here, 'songs')) if f.endswith('.muc') and f[:-4] not in failed)
        r = subprocess.run(['node', os.path.join(here, 'worker.mjs'), tmp] + names, capture_output=True, text=True)
        print((r.stdout + r.stderr).strip() if r.returncode == 0 else 'FAIL the page\'s worker:\n' + r.stdout + r.stderr)
        if r.returncode != 0: failed.append('worker')
    for f in sorted(os.listdir(os.path.join(here, 'refused'))):
        if not f.endswith('.muc'): continue
        name = f[:-4]
        shutil.copy(os.path.join(here, 'refused', f), tmp)
        expect = open(os.path.join(here, 'refused', f)).readline().split('expect:', 1)[1].strip()
        out, mub = compile_song(tmp, name)
        said = [l.strip() for l in out.split('\n') if l.strip().startswith(('error', 'warn'))]
        ok = any(expect in l for l in said)
        print('ok  ' if ok else 'FAIL', name + ('' if ok else ': wanted "%s", got %s' % (expect, said)))
        if not ok: failed.append(name)
print('failed: ' + ', '.join(failed) if failed else 'all passed')
sys.exit(1 if failed else 0)
