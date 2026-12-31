"""Checks the OPL4 MML compiler (Engine/Opl4Mml.cs) against the songs here.

  python3 check.py <folder of a built NativeCheck> [--write]

  dotnet build MUCPlayground/src/NativeCheck -c Release -p:Mdp4MacDir=<as build.sh makes it> -o <folder>

songs/*.muc    are compiled; the register writes of each stream MUB, read back with
               OPL4TestPlayer/test/msps.py (a reader written from the format description), must be
               those of songs/*.txt. --write makes the .txt files from what the compiler gives:
               read them before keeping them.
               pitch.muc, fuipitch.muc, fmpitch.muc, adpitch.muc and compat-pitch.muc are also
               played, and the pitch of each of their notes measured in the sound.
               (rom.muc plays tones of the OPL4's ROM, which is not here: its writes are compared
               only. They were checked once against what Linux's driver computes for the notes.)
               Every MUB is played by the Z80 player in OPL4TestPlayer's simulator, when that is
               built (OPL4TestPlayer/test/run.sh): its writes must be the reader's, none while the
               chip is busy or loading a wave header. The compiler's estimate of the heaviest
               tick is compared with the tick the simulator found heaviest.
songs/with-*   have rows of other chips (YM2608, MSX-MUSIC, the MSX's PSG, SCC) too. The song
               without its OPL4 MML rows is played apart, and its driver's writes, filtered here
               as docs/OPL4_STREAM_MUB.TXT says, must be the stream's writes to ports 3 to 7,
               tick by tick, for as long as that log runs (over the stream's repeats).
               (with-silent*: those rows go on without a sound, so the song ends with the rows
               here, or repeats with them. with-silent-tail: and what they write there is not the
               same every round, so the stream must hold it as the driver wrote it. with-uneven*: repeats that never meet, so the stream
               repeats the longer one; one round is compared. with-uneven-k: and no ADPCM address is
               put back that the K part writes again before its next start. with-opna-whole: a row
               that is not K writes an ADPCM address register, so the block is the whole bank.)
songs/noise-range, noise-fui   "*noise" with a range and commands, and saved as a .fui: the same stream as the
               song with the page's noise as a file in its place.
songs/with-tempo-slide   a tempo slide that a tempo of another chip's row ends on its way.
songs/spreadback   the moving of writes at the tick a repeat goes back to: nothing is put into it.
songs/page-delay   ?QD on a row with pages: the same stream as page-delay-hand.
songs/ke-scale, dt   ?KEn,speed,depth,start and ?DT: the same streams as the songs named -plain, which have every clock written out.
songs/note-lists   ?VLn and ?PLn: the same stream as with ?TL, q and ?PA before each note (note-lists-plain).
songs/voice-forms, mucom-forms, delay-run   the ways MUCOM88 takes a voice, its commands, and ?QD through repeats: the
               same streams as the songs named -plain.
songs/voice-wave   an SCC waveform @W1 above YM2608 voice @0 of an OP3 row: the same stream as with the voice numbered 9.
songs/pack     #opl4wavs: the instruments of a package (.o4w), and #opl4wav lines that name them, against the
               same song with wavs and .fui files (pack-plain). pack-adpb: its waves and ADPB's together.
               (packs.py: every song here with its #opl4wav lines moved into a package.) Their MUBs with the
               samples left in the package, and put back: outside.mjs. With their waves in a package made of them
               (and songs that share such a one): share.mjs.
songs/pack-texts   tables, OPL voices and commands of instruments in a package (3.6) against the same written in the song
               (pack-texts-plain); pack-high: the same with numbers up to 1023; pack-voices: a package without instruments, against #opl3voice; pack-bend: its ?KE
               on rows with YM2608 voices: the same files but for the tags.
songs/unroll-* three rounds against the song with its repeat written out: the OPL4's FM and wave registers
               after every tick, and the keys struck.
songs/round-*  one round of the stream against the same (rows whose repeats never meet: the stream is the length
               of the longest, and the shorter ones go on in it as they are played, not from their start; -late: two rounds
               of rows that meet later than the first log goes).
songs/*ownsil* the song's own rows repeat (L) with rests only: the song ends there, unless a row of
               its own has a note in its repeat or the rows of the other chips repeat with a sound.
songs/*compat* have OP3 rows that pick YM2608 voices. Those rows alone, as the parts A B C H I J
               of a song with #opl4, go through the #opl4 converter: its writes to the rows' OPL
               channels (and their bits of 104h, and BDh) must be the stream's, tick by tick,
               over the first pass of both. (A row that has no second channel, because
               OP3G to OP3L is a row of the song, is left out when the conversion uses one.)
               And the song without those rows is compiled: its wave writes, its writes to
               the other FM channels and its bits of 104h must be the stream's too.
songs/twin-*   have the same text on OP3A, with an OPL voice (this compiler plays it), and on
               OP3B, with a YM2608 voice (mucomDotNET's driver plays it, through the #opl4
               converter). The block and F-number of the two channels, their key and their pan
               must be the same on every tick. In twin-level the levels of the two are compared
               instead: the same, or the OPL voice's 2 steps above (v's table, as stage 3 has it).
               (twin-page, twin-pageline: the rows' pages, OP3A0 OP3A1 against OP3B0 OP3B1.)
songs/pair-*   are an ADPB or RHTM row. The row is also played as the K or G part of a YM2608 by
               mucomDotNET's driver: ADPB's pitch (within 2 cents), level (within 0.4 dB), key
               and pan must be the K part's on every tick; each drum of RHTM must be hit when
               the G part hits it, with the same pan.
               (pair-adpb-page, pair-rhtm-page: the pages of the row against the K or G part's;
               ADPB's level is compared sample by sample, each having its own gain.)
every song     the play positions of its own rows (what the page marks while the song plays, from the
               first second or five): each is on a note or a rest of a row of its kind or of a macro,
               covers that token, and they come in time order. Their number is printed at the end.
songs/same-*   have OP3A with the commands looked at (?VE, ?KE, ?QF, ?VS) and OP3B written to sound
               the same without them: pitch within 3 cents, key and level the same on every tick.
songs/bend-opna  ?DT and ?KE on OP3 rows with YM2608 voices: what the driver writes with them, tick by tick.
songs/msx-tempo*   t and T on rows of the MSX's PSG, played where they are written; -uneven: the tempo of
               the loop tick is set again when a repeat that is not the song's own comes back to it.
songs/level-*  #opl4psg and #opl4scc: the stream of the song without the tags, with the PSG's volumes and
               the SCC's waveforms and volumes turned down as the tags say.
songs/y-psg    y5,3,register,value: a write to the MSX's PSG from a row of the OPL4, with #opl4psg on its volumes.
songs/compat-fm3*  the mode the OP3 rows with YM2608 voices are compiled in: MUCOM88's alone, mucomDotNET's with #driver mucomDotNET.
songs/msx-tempo-fold   a row that only sets the tempo, with a repeat that does not fit the other rows': the stream repeats with those.
songs/own-uneven   repeats (L) of the song's own rows that never meet: the stream repeats the longest.
songs/with-echo    the echo (\\) on rows compiled apart that set and echo their own: no warning (refused/echo-*: the warnings).
refused/*.muc  must give a message that holds the text after "; expect:" on their first row.
               ("; expect not:": the song compiles, and none of its messages holds the text.)

--only=a,b     the songs a and b alone (nothing of what comes after the songs).
--part=1/3     the first third of the songs and of refused/ (2/3, 3/3: the others), so that three runs can go side by side.
--worker       also exports every song with the page's own worker and WASM (MUCPlayground/engine,
               Node 22+): the MUBs must be the same, byte for byte.

The wav files are made by mkwav.py, the ADPCM bank by mkbank.py, the YM2608 voice file by
mkvoice.py and the Furnace instruments by mkfui.mjs (Node; with the page's own writers), from
formulas, into a temporary folder with the songs.
"""
import math, os, re, shutil, struct, subprocess, sys, tempfile, wave, zlib

here = os.path.dirname(os.path.abspath(__file__))
player = os.path.normpath(os.path.join(here, '..', '..', '..', 'OPL4TestPlayer', 'test'))
sys.path.insert(0, player)
import msps

tool = os.path.join(sys.argv[1], 'NativeCheck.dll')
write = '--write' in sys.argv
only = [x for a in sys.argv if a.startswith('--only=') for x in a[7:].split(',')]      # --only=name,name: these songs alone (and nothing after the songs)
part, parts = next(([int(x) for x in a[7:].split('/')] for a in sys.argv if a.startswith('--part=')), (1, 1))      # --part=1/3
def mine(names):
    """those of the .muc files that this run looks at"""
    return sorted(f for f in names if f.endswith('.muc'))[part - 1::parts]
failed = []


# Songs the tracker view's reading (mml-timeline.js) is known not to follow, and why.
TIMELINE_NOT = {'with-uneven-rhythm': "the stream's repeat starts the shorter rows' again, the tracker shows each row's own"}
LESS = ('with-opna', 'with-opna-pick', 'adpick', 'kpick-mda', 'kpick-over')      # songs that play a part of their bank: the MUB is smaller for it
# (stage 19) a repeat of the song's own rows with no sound in it: (the song repeats, its ticks)
OWNSIL = {'ownsil-end': (False, 257), 'ownsil-note': (True, 257), 'with-ownsil-loop': (True, 257), 'with-ownsil-end': (False, 257)}
LEVEL = {'level-tags': ('level-plain', 2, 12), 'level-far': ('level-far-plain', 3, 30)}      # songs with #opl4psg, #opl4scc: the song without them, the PSG's steps, the SCC's dB
EQUAL = {'tempo-slide': 'tempo-steps', 'page-delay': 'page-delay-hand', 'voice-forms': 'voice-forms-plain', 'voice-wave': 'voice-wave-plain', 'mucom-forms': 'mucom-forms-plain', 'delay-run': 'delay-run-plain', 'pack-adpb': 'pack-adpb-plain', 'pack-thousand': 'pack-thousand-plain', 'pack-texts': 'pack-texts-plain', 'pack-voices': 'pack-voices-plain', 'pack-bend': 'pack-bend-plain', 'pack-high': 'pack-high-plain', 'ke-scale': 'ke-scale-plain', 'dt': 'dt-plain', 'note-lists': 'note-lists-plain'}      # songs whose streams must be the same, write for write and tempo for tempo


def compile_song(folder, name, seconds=1, mub=None, **more):
    """-> (the tool's lines, the MUB's path or None)"""
    mub = mub or os.path.join(folder, name + '.mub')
    if os.path.exists(mub): os.remove(mub)
    r = subprocess.run(['dotnet', tool, os.path.join(folder, name + '.muc'), os.path.join(folder, name + '.out.wav'), str(seconds)],
                       env=dict(os.environ, **more, SAVE_MUB=mub, DUMP=os.path.join(folder, name + '.trace'), POSITIONS=os.path.join(folder, name + '.pos')), capture_output=True, text=True)
    return r.stdout + r.stderr, mub if os.path.exists(mub) else None


def marks(folder, name):
    """The play positions of the song's own rows (what the page shows while it plays): every one is on a
    note, a rest or a { } slide of a row of its kind (or of a macro), covers that token and comes in time order."""
    lines = open(os.path.join(folder, name + '.muc'), encoding='latin1').read().replace('\r', '').split('\n')
    t = [int(x) for x in open(os.path.join(folder, name + '.trace')).readline()[2:].split(',') if x.strip()]
    kinds = {7: 'OP3', 8: 'WAV', 9: ('RHTM', 'ADPB')}
    n, bad, last = 0, [], {}
    for i in range(0, len(t) - 4, 5):
        frame, key, row, col, length = t[i:i + 5]
        if key < 7000: continue
        n += 1
        line = lines[row - 1] if 0 < row <= len(lines) else ''
        token, after = line[col - 1:col - 1 + length], line[col - 1 + length:col + length]
        kind = kinds[key // 1000]
        if isinstance(kind, tuple): kind = kind[key % 1000 // 10]
        head = line.lstrip()
        # (x is the note before it again; { } a slide, marked whole; a macro's lines have no row name)
        good = ((re.fullmatch(r'[a-grx][+#-]*%?[0-9]*\.*', token) and not re.match(r'[0-9.]', after)
                 or re.fullmatch(r'\{[^{}]*[a-g][^{}]*[a-g][^{}]*\}', token))
                and (head.startswith(kind) or not re.match(r'(WAV|OP3|RHTM|ADPB)', head)) and frame >= last.get(key, 0))
        if not good: bad.append('%d:%d %r key %d' % (row, col, token, key))
        last[key] = frame
    return n, bad


def unrolled(folder, name, mub, rounds=3):
    """The song played round and round against the song with what follows L written out: what the OPL4's
    FM and wave registers hold after each tick, for so many rounds."""
    text = open(os.path.join(folder, name + '.muc')).read()
    rows = [l if ' L ' not in l else l.replace(' L ', ' ') + (' ' + l.split(' L ')[1]) * (9 if rounds == 3 else msps.read(mub)[1]['ticks'] * rounds // 30 + 3) for l in text.split('\n')]
    open(os.path.join(folder, name + '-flat.muc'), 'w').write('\n'.join(rows))
    out, flat = compile_song(folder, name + '-flat')
    if flat is None: return ', the song written out is NOT compiled', False
    def held(path, passes):
        d, h = msps.read(path); w, _, loop, end, _ = msps.play(d, h, passes=passes); now, by, i = {}, [], 0
        for t in range(w[-1][0] + 1):
            struck = []
            while i < len(w) and w[i][0] == t:
                _, p, r, v = w[i]; i += 1
                if p > 2: continue
                if ((p == 2 and 0x68 <= r < 0x80 and v & 0x80) or (p < 2 and 0xB0 <= r < 0xB9 and v & 0x20)) and not now.get((p, r), 0) & (0x80 if p == 2 else 0x20): struck.append((p, r))
                now[p, r] = v
            by.append((dict(now), sorted(struck)))
        return by, loop, h['ticks']
    a, loop, ticks = held(mub, rounds); b, _, _ = held(flat, 1)
    n = min(len(a), len(b) - 1, ticks + (rounds - 1) * (ticks - loop)); enough = 2 * (ticks - loop) if rounds > 1 else ticks - 2; bad = [t for t in range(n) if a[t] != b[t]]
    return ', %d ticks (%d rounds of %d) as the song written out' % (n, rounds, ticks - loop) if not bad and n > enough else ', NOT as the song written out: %d ticks of %d differ, from %s' % (len(bad), n, bad[:1]), not bad and n > enough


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


def pack(want, ram):
    """The YM2608's ADPCM block with only the samples the K part plays (docs/OPL4_STREAM_MUB.TXT 3.5),
    worked out here from what the driver wrote: the stretches between the start and stop addresses
    of the samples it starts, one after another in the order of their addresses, and in `want`
    (changed in place) the address registers 02h to 05h with where each stretch now is. -> the block."""
    reg, last, uses = [0] * 16, {}, []
    for i, tick in enumerate(want):
        for j, (p, r, v) in enumerate(tick):
            if p != 5 or r >= 16: continue
            reg[r] = v
            if 2 <= r <= 5: last[r] = (i, j)
            if r == 0 and v & 0x80 and not v & 1: uses.append((dict(last), (reg[3] << 8 | reg[2], reg[5] << 8 | reg[4])))
    if not uses: return b''
    kept = []
    for s, e in sorted(set(u[1] for u in uses)):
        if kept and s <= kept[-1][1]: kept[-1][1] = max(kept[-1][1], e); continue
        kept.append([s, e, kept[-1][2] + kept[-1][1] - kept[-1][0] + 1 if kept else 0])
    def moved(a):
        s, e, to = [k for k in kept if k[0] <= a][-1]
        return a - s + to
    for where, (s, e) in uses:
        ns, ne = moved(s), moved(e)
        for r, val in ((2, ns & 255), (3, ns >> 8), (4, ne & 255), (5, ne >> 8)):
            i, j = where[r]; want[i][j] = (5, r, val)
    block = bytearray((kept[-1][2] + kept[-1][1] - kept[-1][0] + 1) * 4)
    for s, e, to in kept:
        for k in range((e - s + 1) * 4): block[to * 4 + k] = ram.get(s * 4 + k, 0)
    return bytes(block)


def others(folder, name, mub, one_pass=False, packed=True):
    """-> (ticks compared, ticks that differ, the ADPCM block is the one worked out here) of the stream's
    ports 3 to 7 against the other rows' own driver, the K part's samples packed as pack() has it.
    packed=False: the block must be the whole bank as the driver loads it, and the addresses the driver's."""
    text = open(os.path.join(folder, name + '.muc'), 'rb').read().decode('latin1')
    rest = '\n'.join('' if re.match(r'[ \t]*(WAV[A-X]+|OP3[A-L]+|RHTM|ADPB)[ \t]|#[ \t]*(opl4wavs?|opl3voice)|# \*2\{', l) else l for l in text.split('\n'))
    open(os.path.join(folder, name + '.rest.muc'), 'wb').write(rest.encode('latin1'))
    dump = os.path.join(folder, name + '.rest.txt')
    subprocess.run(['dotnet', tool, os.path.join(folder, name + '.rest.muc'), os.path.join(folder, 'rest.out.wav')],
                   env=dict(os.environ, TICK_DUMP=dump), capture_output=True, text=True)
    log = [[int(x, 16) for x in line.split(' (+')[0].split()[2:]] for line in open(dump) if not line.startswith('#')]
    d, h = msps.read(mub)
    chips = h['chips']; mode = sch = None; loading = False; want = []
    # The ADPCM RAM as the K part's driver loads it: a MUCOM88 bank's bytes from 400h on, at address 0
    # (the log leaves the bytes of the load out).
    bank = re.search(r'(?m)^#pcm[ \t]+(\S+)', text)
    ram = dict(enumerate(open(os.path.join(folder, bank.group(1)), 'rb').read()[0x400:])) if bank and re.search(r'(?m)^K[ \t]', text) else {}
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
    block = pack(want, ram) if packed else bytes(ram.get(i, 0) for i in range((len(ram) + 3) & ~3))
    n = len(want) - 2                                       # (the log's last ticks may be cut short)
    passes = 1 if not h['flags'] & 1 or one_pass else 3 + max(0, n - h['ticks']) // max(1, h['ticks'] - h['loop_tick'])
    if one_pass: n = min(n, h['ticks'])                     # (a repeat that is not the other rows' own: they are cut where it ends)
    w, tempo, seen, end, deep = msps.play(d, h, passes=passes)
    got = {}
    for t, p, r, v in w:
        if 3 <= p <= 7: got.setdefault(t, []).append((p, r, v))
    m = min(n, end)
    # The stream leaves out a write of the value a register of the PSG or of the SCC already holds
    # (but the PSG's envelope shape and the SCC's frequencies), and writes a register again where it
    # repeats: both sides are compared with those writes taken out.
    def thin(ticks):
        held, out = {}, []
        for o in ticks:
            kept = []
            for p, r, v in o:
                if ((p == 3 and r != 13) or (p == 7 and not 0xA0 <= r <= 0xA9)) and held.get((p, r)) == v: continue
                held[(p, r)] = v; kept.append((p, r, v))
            out.append(kept)
        return out
    got, want = thin([got.get(i, []) for i in range(m)]), thin(want[:m])
    # ... and the stream itself has none of them: from its start, and again from where it repeats
    held, again = {}, 0
    for t, p, r, v in msps.play(d, h)[0]:
        if h['flags'] & 1 and t >= h['loop_tick'] and held is not None and not held.get('back'): held = {'back': True}
        if (p == 3 and r != 13) or (p == 7 and not 0xA0 <= r <= 0xA9):
            again += held.get((p, r)) == v; held[(p, r)] = v
    return m, sum(1 for i in range(m) if got[i] != want[i]) + again, d[h['adpcm']:h['adpcm'] + h['adpcm_size']] == block, len(block), len(ram)


def fm_channel(p, r):
    """the OPL channel (bank * 9 + channel) a register of the FM part belongs to, or None"""
    if 0xA0 <= r <= 0xC8 and (r & 15) < 9: return p * 9 + (r & 15)
    if 0x20 <= r < 0xA0 or r >= 0xE0:
        o = r & 0x1F
        if o % 8 >= 6 or o >= 0x16: return None
        return p * 9 + o % 8 % 3 + 3 * (o // 8)
    return None


def fm_view(mub, passes, channels, mask, wave=False):
    """-> ({tick: writes to those FM channels (and the wave part)}, {tick: 104h & mask after it}, {tick: BDh after it}, end tick)"""
    d, h = msps.read(mub)
    w, tempo, seen, end, deep = msps.play(d, h, passes=passes)
    by, four, bd = {}, {}, {}
    for t, p, r, v in w:
        if p == 1 and r == 4: four[t] = v & mask
        elif p == 0 and r == 0xBD: bd[t] = v
        elif (p <= 1 and fm_channel(p, r) in channels) or (wave and p == 2): by.setdefault(t, []).append((p, r, v))
    return by, four, bd, end, h


def passes_for(mub, ticks):
    d, h = msps.read(mub)
    if not h['flags'] & 1: return 1
    return 2 + max(0, ticks - h['ticks']) // max(1, h['ticks'] - h['loop_tick'])


def state(changes, upto):
    """a register by tick, from the ticks it was written in"""
    out, now = [], 0
    for t in range(upto):
        now = changes.get(t, now); out.append(now)
    return out


VOICE = re.compile(r'[ \t]*@[0-9]+:\{')
def compat(folder, name, mub, out):
    """-> a note, ok. The rows with YM2608 voices against the #opl4 converter; the other rows against the song without them."""
    said = re.search(r'YM2608 voices on ([^:]*):', out)
    if not said: return ', NO rows with YM2608 voices', False
    rows = {x[:4]: '+' in x for x in said.group(1).split()}             # OP3A -> has its second channel
    lines = open(os.path.join(folder, name + '.muc'), 'rb').read().decode('latin1').split('\n')
    twin, own, i, own_rows = ['#opl4'], [], 0, False
    while i < len(lines):
        l = lines[i]
        m = re.match(r'([ \t]*OP3)([A-L]+)([0-9]?[ \t].*)', l)
        if m:
            theirs = [c for c in m.group(2) if 'OP3' + c in rows]; others_ = [c for c in m.group(2) if 'OP3' + c not in rows]
            twin.append(''.join('ABCHIJ'[ord(c) - 65] for c in theirs) + m.group(3) if theirs else '')
            own.append('OP3' + ''.join(others_) + m.group(3) if others_ else '')
            own_rows = own_rows or bool(others_)
        elif VOICE.match(l):
            j = i; text = l
            while '}' not in lines[j]: j += 1; text += ' ' + lines[j]
            opna = len(re.findall(r'-?[0-9]+', text.split('{', 1)[1].split('"')[0])) == 38
            for k in range(i, j + 1): twin.append(lines[k] if opna else ''); own.append(lines[k])
            i = j
        elif re.match(r'#[ \t]*\*', l) or l.startswith('#title') or l.startswith('#voice') or l.startswith('#driver') or not l.strip() or l[0] in ' \t;':
            twin.append(l); own.append(l)                                   # macros, comments: both
        elif l[0] == '#': twin.append(''); own.append(l)                    # #opl4wav, #opl3voice, #pcm
        else:
            twin.append(''); own.append(l)                                  # the rows of other kinds
            own_rows = own_rows or bool(re.match(r'(WAV[A-X]+|RHTM|ADPB)[ \t]', l))
        i += 1
    # ---- the #opl4 converter on the rows alone
    open(os.path.join(folder, name + '.twin.muc'), 'wb').write('\n'.join(l for l in twin if '?PY' not in l).encode('latin1'))
    tw = os.path.join(folder, name + '.twin.mub')
    subprocess.run(['dotnet', tool, os.path.join(folder, name + '.twin.muc'), os.path.join(folder, 'twin.out.wav'), '1'],
                   env=dict(os.environ, OPL4_ONLY='1', OPL4_MUB=tw), capture_output=True, text=True)
    if not os.path.exists(tw): return ', the rows with YM2608 voices did NOT convert with #opl4', False
    every = set(range(18))
    tb, tfour, tbd, tend, _ = fm_view(tw, 1, every, 0x3F)
    keyed = {fm_channel(p, r) for ws in tb.values() for p, r, v in ws if 0xB0 <= r <= 0xB8 and v & 0x20}
    channels, mask, skipped = set(), 0, []
    for row, helper in sorted(rows.items()):
        c = ord(row[3]) - 65; b, k = divmod(c, 3)
        if not helper and b * 9 + k + 6 in keyed: skipped.append(row); continue
        channels |= {b * 9 + k, b * 9 + k + 3} | ({b * 9 + k + 6} if helper else set()); mask |= 1 << c
    # (the stream's first pass: when it repeats, the converter writes registers back that the conversion going on does not)
    sb, sfour, sbd, send, _ = fm_view(mub, 1, channels, mask)
    tb = {t: [x for x in ws if fm_channel(x[0], x[1]) in channels] for t, ws in tb.items()}
    n = min(tend, send)
    differ = sum(1 for t in range(n) if sb.get(t, []) != tb.get(t, []))
    differ += sum(1 for a, b in zip(state(sfour, n), state({t: v & mask for t, v in tfour.items()}, n)) if a != b)
    if not skipped: differ += sum(1 for a, b in zip(state(sbd, n), state(tbd, n)) if a != b)
    writes = sum(len(sb.get(t, [])) for t in range(n))
    ok = differ == 0 and writes > 50 and n > 60
    note = ', YM2608 voices: %d ticks (%d writes) %s' % (n, writes, 'as #opl4 converts them' if differ == 0 else 'of which %d DIFFER from #opl4' % differ)
    if skipped: note += ' (%s without its second channel not compared)' % ' '.join(skipped)
    # ---- the other rows, without them
    if own_rows:
        open(os.path.join(folder, name + '.own.muc'), 'wb').write('\n'.join(own).encode('latin1'))
        text, om = compile_song(folder, name + '.own')
        if om is None: return note + ', the song without them did NOT compile', False
        mine = every - {b * 9 + k + j for row in rows for b, k in [divmod(ord(row[3]) - 65, 3)] for j in (0, 3, 6)}
        for row, helper in rows.items():                                    # a second channel not taken is the song's
            b, k = divmod(ord(row[3]) - 65, 3)
            if not helper: mine.add(b * 9 + k + 6)
        d0, h0 = msps.read(om)
        if not h0['chips'] & 1: mine = set()                                # (no FM rows: no FM part set up)
        ob, ofour, _, oend, _ = fm_view(om, passes_for(om, send), mine, 0x3F, wave=True)
        fb, ffour, _, fend, _ = fm_view(mub, passes_for(mub, send), mine, 0x3F & ~sum(1 << (ord(r[3]) - 65) for r in rows), wave=True)
        m = min(oend, fend)
        differ = sum(1 for t in range(m) if ob.get(t, []) != fb.get(t, []))
        if mine: differ += sum(1 for a, b in zip(state(ofour, m), state(ffour, m)) if a != b)
        note += ', the other rows: %d ticks %s' % (m, 'as without them' if differ == 0 else 'of which %d DIFFER from the song without them' % differ)
        ok = ok and differ == 0 and m > 60
    return note, ok


PITCH = {   # the notes of the songs that are measured, as MIDI numbers (69 = 440 Hz)
    'pitch': [60, 64, 69, 72, 76, 81, 81.5, 48],
    # the same tone stored in 16, 12 and 8 bits (?SB)
    'wavbits': [60, 64, 69, 60, 64, 69, 72, 48],
    # sampling rates that are no round numbers: the cycle's own pitch against the base note of the tag
    'rates': [n + 12 * math.log2(23797 / 32 / 440) + 69 - 78 for n in (60, 64, 69, 72)] + [n + 12 * math.log2(21064 / 64 / 440) + 69 - 64 for n in (60, 64, 69, 72)]
             + [n + 12 * math.log2(21064 / 64 / 440) + 69 - 64 + 0.5 for n in (60, 64)],     # (@3: the same wave with {D50})
    # a Furnace instrument's 12-bit sample of o6c, mapped two octaves down, and from o5c a fifth more
    'fuipitch': [60, 64, 69, 65, 69, 74, 74.5, 48],
    # an OP3 row's o5a is 440 Hz, as a YM2608 FM row's; D10 on a is 1050/1040 of its F-number
    'fmpitch': [69, 48, 72, 45, 88, 69 + 12 * math.log2(1050 / 1040), 24, 107],
}
# ADPB plays its sample at 55,467 Hz x delta-N / 65,536, as the K part does: delta-N is MUCOM88's
# table for c to b (with D added), halved for each octave above 1. Sample @3 has 32 samples a cycle.
DELTA = [0x49BA, 0x4E1C, 0x52C1, 0x57AD, 0x5CE4, 0x626A, 0x6844, 0x6E77, 0x7509, 0x7BFE, 0x835E, 0x8B2D]
def by_tick(mub, passes=1):
    d, h = msps.read(mub)
    w, tempo, seen, end, deep = msps.play(d, h, passes)
    ticks = {}
    for t, p, r, v in w: ticks.setdefault(t, []).append((p, r, v))
    return ticks, end


def twin(name, mub):
    """OP3A (channel 0) against OP3B (channel 1) -> (what to say, ok)"""
    ticks, end = by_tick(mub)
    if name == 'twin-level': mine, theirs = [(0x43, 0x3F)], [(0x44, 0x3F)]
    else: mine, theirs = [(0xA0, 0xFF), (0xB0, 0xFF), (0xC0, 0x30)], [(0xA1, 0xFF), (0xB1, 0xFF), (0xC1, 0x30)]
    a, b, differ = [None] * len(mine), [None] * len(mine), 0
    for t in range(end + 1):
        for p, r, v in ticks.get(t, []):
            if p != 0: continue
            for i in range(len(mine)):
                if r == mine[i][0]: a[i] = v & mine[i][1]
                if r == theirs[i][0]: b[i] = v & theirs[i][1]
        same = a == b or (name == 'twin-level' and None not in a + b and a[0] == b[0] - 2)
        differ += not same
    what = 'levels' if name == 'twin-level' else 'pitch, key and pan'
    return ', %s as the driver\'s on %d ticks' % (what, end + 1) if differ == 0 and end > 100 else ', %s DIFFER from the driver\'s on %d of %d ticks' % (what, differ, end + 1), differ == 0 and end > 100


OTHER_VOICE = '@9:{ 5,0, 15,4,6,3,30,0,1,0,0,1,0,0, 15,2,6,2,0,0,1,0,0,1,0,0,"Bass"}\nOP3L @9 r1\n'
PAN = {0: 3, 9: 2, 7: 1, 8: 0}        # the wave part's pan as the YM2608's two bits (left, right)


def same(mub):
    """OP3A against OP3B, which is written to sound the same without the commands looked at ->
    (what to say, ok). Pitch within 3 cents while both keys are on, the key on the same ticks, the
    level of the operator that is heard (43h, 44h) the same while a key is on."""
    w, end = by_tick(mub)
    reg, n, worst, keys, levels = {}, 0, 0.0, 0, 0
    for t in range(end + 1):
        for p, r, v in w.get(t, []):
            if p == 0: reg[r] = v
        row = []
        for c in (0, 1):
            f = reg.get(0xA0 + c, 0) | (reg.get(0xB0 + c, 0) & 3) << 8
            row.append((f * 2.0 ** (reg.get(0xB0 + c, 0) >> 2 & 7), reg.get(0xB0 + c, 0) >> 5 & 1, reg.get(0x43 + c, 63) & 63))
        (fa, ka, la), (fb, kb, lb) = row
        n += 1
        if ka != kb: keys += 1
        if ka and kb and fa and fb: worst = max(worst, abs(1200 * math.log2(fa / fb)))
        if (ka or kb) and la != lb: levels += 1
    good = keys == 0 and levels == 0 and worst < 3 and n > 100
    return ', OP3A as OP3B on %d ticks: pitch within %.1f cents, key differs on %d, level on %d' % (n, worst, keys, levels), good


def same_wav(mub):
    """WAVA against WAVB, which is written to sound the same without the command looked at (?QD) ->
    (what to say, ok). The wave, the pitch, the level, and the key and pan of channels 0 and 1 on every tick."""
    w, end = by_tick(mub)
    reg, differ, keys = {}, 0, 0
    for t in range(end + 1):
        for p, r, v in w.get(t, []):
            if p == 2: reg[r] = v
        a, b = [tuple(reg.get(r + c) for r in (0x08, 0x20, 0x38, 0x50, 0x68)) for c in (0, 1)]
        if a != b: differ += 1
        if a[4] is not None and a[4] & 0x80: keys += 1
    return ', WAVA as WAVB on %d ticks (the key on for %d): %d differ' % (end + 1, keys, differ), differ == 0 and keys > 20 and end > 60


def spread(folder, name, mub, out):
    """The song with the writes of its overfull ticks moved on, against the song without that ->
    (what to say, ok). Every register of the wave part but the levels and pitches is the same on
    every tick; a level or a pitch (its two registers as one) is what the song without has on
    that tick or had on one of the few before it, and the same at the end."""
    out2, plain = compile_song(folder, name, mub=os.path.join(folder, name + '.plain.mub'), OPL4_NOSPREAD='1')
    if plain is None: return ', the song without the moving did NOT compile', False
    over = lambda text: int(m.group(1)) if (m := re.search(r'(\d+) tick\(s\) hold more writes', text)) else 0
    moved = int(m.group(1)) if (m := re.search(r'(\d+) update\(s\) of sounding WAV notes moved', out)) else 0
    (a, enda), (b, endb) = by_tick(mub, 2), by_tick(plain, 2)       # (a song that repeats: twice round)
    ra, rb, wrong, late, history, notes = {}, {}, 0, 0, {}, []
    views = [((0x50 + c,), 'level') for c in range(24)] + [((0x20 + c, 0x38 + c), 'pitch') for c in range(24)]
    for t in range(max(enda, endb) + 1):
        for w, reg in ((a, ra), (b, rb)):
            for p, r, v in w.get(t, []):
                if p == 2: reg[r] = v
        for r in range(0x08, 0xF8):
            if not 0x20 <= r < 0x68 and ra.get(r) != rb.get(r):
                wrong += 1
                if len(notes) < 3: notes.append('tick %d %02X: %s, without %s' % (t, r, ra.get(r), rb.get(r)))
        for regs, kind in views:
            now, want = tuple(ra.get(r) for r in regs), tuple(rb.get(r) for r in regs)
            h = history.setdefault(regs, [])
            h.append(want)
            back = next((k for k in range(min(len(h), 9)) if h[-1 - k] == now), None)
            if back is None:
                wrong += 1
                if len(notes) < 3: notes.append('tick %d %s %s: %s, without %s' % (t, kind, '%02X' % regs[0], now, want))
            else: late = max(late, back)
    end_same = all(ra.get(r) == rb.get(r) for r in range(0x08, 0xF8))
    # (spreadloop: one tick holds the key off of all 24 rows, which cannot move on, so a tick over a
    # tick is left; what is compared there is the registers.)
    good = wrong == 0 and end_same and enda == endb and moved > 0 and (over(out) == 0 or name != 'spread') and (over(out) < over(out2) or name == 'spreadback') and 0 < late <= 8
    said = ''
    if name == 'spreadback':
        # The tick the repeat goes back to has room, and the tick before it is too full: nothing is put into it all the same.
        back_to = msps.read(mub)[1]['loop_tick']
        into, before = len(a.get(back_to, [])) - len(b.get(back_to, [])), len(a.get(back_to - 1, []))
        said = '; the tick the repeat goes back to (%d) holds %d write(s) more than without (the tick before it holds %d)' % (back_to, into, before)
        good = good and into == 0 and before > 2 * len(a.get(back_to, []))
    return ', %d updates moved on: ticks over a tick %d (without: %d); against the song without, %d differences, a level or pitch at most %d tick(s) late, the end %s' % (
        moved, over(out), over(out2), wrong, late, 'the same' if end_same else 'DIFFERS') + said + ''.join(' [%s]' % x for x in notes), good


def whole(folder, name, mub, seconds):
    """The song as it was until the 16th stage (every sample ADPB chose, the whole bank as the YM2608's
    block) sounds the same, sample for sample, and is not silent -> (what to say, ok)."""
    path = os.path.join(folder, name + '.out.wav')
    def sound():
        w = wave.open(path); f = w.readframes(w.getnframes()); w.close()
        return f
    mine = sound()
    out2, other = compile_song(folder, name, seconds, mub=os.path.join(folder, name + '.whole.mub'), OPL4_WHOLEBANK='1')
    if other is None: return ', with the whole bank it did NOT compile', False
    theirs = sound()
    peak = max(abs(x) for x in struct.unpack('<%dh' % (len(mine) // 2), mine)) if mine else 0
    a, b = os.path.getsize(mub), os.path.getsize(other)
    good = mine == theirs and peak > 20 and a <= b
    return ', %s the whole bank (%d bytes; with it %d)' % ('sounds as with' if mine == theirs else 'does NOT sound as with', a, b) + ('' if peak > 20 else ', SILENT (peak %d)' % peak), good


def roughness(path, start, stop):
    """How often the played sound's left channel changes direction, per second, between two times (s)."""
    w = wave.open(path); n = w.getnframes(); left = struct.unpack('<%dh' % (n * 2), w.readframes(n))[0::2]
    seg = left[int(start * 44100):int(stop * 44100)]
    turns = sum(1 for i in range(1, len(seg) - 1) if (seg[i] - seg[i - 1]) * (seg[i + 1] - seg[i]) < 0)
    peak = max((abs(x) for x in seg), default=0)
    return turns / max(1e-9, stop - start), peak


def pair(folder, name, mub):
    """An ADPB or RHTM row against the same text as the K or G part -> (what to say, ok)"""
    row, part = ('ADPB', 'K') if name.startswith('pair-adpb') else ('RHTM', 'G')
    text = open(os.path.join(folder, name + '.muc')).read()
    text = re.sub(r'(?m)^%s(?=[0-9]*[ \t])' % row, part, text) + OTHER_VOICE
    open(os.path.join(folder, name + '-part.muc'), 'w').write(text)
    out, other = compile_song(folder, name + '-part')
    if other is None: return ', the %s part did not compile: %s' % (part, out), False
    mine, end = by_tick(mub)
    theirs, end2 = by_tick(other)
    n = bad = 0
    if part == 'K':
        K, A, on, ratio, first = {}, {}, False, None, {}      # first: each sample's level against the K part's (the wave's own gain)
        for t in range(min(end, end2) + 1):
            for p, r, v in theirs.get(t, []):
                if p == 5:
                    K[r] = v
                    if r == 0x00: on = v == 0xA0 or (on and v != 0x21)
            for p, r, v in mine.get(t, []):
                if p == 2: A[r] = v
            if 0x4F not in A or 0x09 not in K: continue
            delta = K[0x09] | K.get(0x0A, 0) << 8
            rate = 2.0 ** (((A[0x4F] >> 4) ^ 8) - 8) * (1 + ((A[0x4F] & 7) << 7 | A[0x37] >> 1) / 1024.0)
            if ratio is None: ratio = delta / rate
            cents = 1200 * math.log2(rate * ratio / delta) if delta else 0
            key, tl = A.get(0x7F, 0) & 0x80, A.get(0x67, 0xFF) >> 1
            level = K.get(0x0B, 0) if on else 0
            mine_db = -0.375 * tl if key and tl < 127 else None
            their_db = 20 * math.log10(level / 255.0) if level > 1 else None      # (1 of 255 is below the wave part's last step)
            if mine_db is not None and their_db is not None: off = mine_db - their_db - first.setdefault(A.get(0x1F), mine_db - their_db)
            else: off = 0 if (mine_db is None) == (their_db is None) else 99
            n += 1
            bad += bool(key and abs(cents) > 2) or abs(off) > 0.4 or bool(key and K.get(0x01, 0) >> 6 != PAN.get(A.get(0x7F, 0) & 15, -1))
        return (', pitch, level, key and pan as the K part\'s on %d ticks' % n if bad == 0 and n > 100 else ', DIFFERS from the K part on %d of %d ticks' % (bad, n)), bad == 0 and n > 100
    G, H, keyed = [3] * 6, [None] * 6, [False] * 6
    for t in range(min(end, end2) + 1):
        theirs_hit = mine_hit = 0
        for p, r, v in theirs.get(t, []):
            if p == 4 and 0x18 <= r <= 0x1D: G[r - 0x18] = v >> 6
            if p == 4 and r == 0x10 and not v & 0x80: theirs_hit |= v
        for p, r, v in mine.get(t, []):
            if p == 2 and 0x79 <= r <= 0x7E:
                H[r - 0x79] = PAN.get(v & 15)
                if v & 0x80 and not keyed[r - 0x79]: mine_hit |= 1 << (r - 0x79)      # (a pan step writes the key again)
                keyed[r - 0x79] = bool(v & 0x80)
        for i in range(6):
            if (theirs_hit | mine_hit) >> i & 1:
                n += 1
                bad += G[i] != H[i] or theirs_hit >> i & 1 != mine_hit >> i & 1
    return (', %d hits as the G part\'s, pan and all' % n if bad == 0 and n > 30 else ', DIFFERS from the G part on %d of %d hits' % (bad, n)), bad == 0 and n > 30


def adpb(semitone, octave, d=0):
    return 69 + 12 * math.log2(7987200 / 144 * ((DELTA[semitone] + 200 + d) >> (octave - 1)) / 65536 / 32 / 440)
PITCH['compat-pitch'] = PITCH['fmpitch']     # the same notes on a row with a YM2608 voice (through the #opl4 converter)
PITCH['adpitch'] = [adpb(0, 1), adpb(9, 1), adpb(0, 2), adpb(9, 2), adpb(0, 3), adpb(0, 1, 1000), adpb(4, 1), adpb(11, 1)]
PITCH['adlong'] = [adpb(0, 1) - 12] * 8      # its tone is 64 samples a cycle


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
    subprocess.run([sys.executable, os.path.join(here, 'mkvoice.py'), tmp], check=True)
    subprocess.run(['node', os.path.join(here, 'mkfui.mjs'), tmp], check=True)
    shutil.copy(os.path.join(tmp, 'tone16.wav'), os.path.join(tmp, 'tone16.wav.fui'))
    for f in os.listdir(os.path.join(here, 'songs')):
        if f.endswith('.voice'): shutil.copy(os.path.join(here, 'songs', f), tmp)
    sim = None
    if os.path.exists(os.path.join(player, 'build', 'player.bin')):
        try:
            import sim
        except Exception as e:
            print('the Z80 simulator is not used:', e)
    positions = [0]
    for f in mine(os.listdir(os.path.join(here, 'songs'))):
        if not f.endswith('.muc'): continue
        name = f[:-4]
        if only and name not in only: continue
        shutil.copy(os.path.join(here, 'songs', f), tmp)
        seconds = 5 if name in PITCH or name == 'noise' else 3 if name in LESS else 1       # (LESS: every note of theirs is heard)
        out, mub = compile_song(tmp, name, seconds)
        if mub is None: failed.append(name); print('FAIL', name, 'did not compile:\n' + out); continue
        got = writes_text(mub)
        want_path = os.path.join(here, 'songs', name + '.txt')
        if write: open(want_path, 'w').write(got)
        want = open(want_path).read() if os.path.exists(want_path) else ''
        ok = got == want
        note = ''
        n, bad = marks(tmp, name)
        if bad: note += ', play positions: %d of %d are WRONG (%s)' % (len(bad), n, '; '.join(bad[:3])); ok = False
        elif n == 0 and re.search(r'(?m)^(WAV|OP3|RHTM|ADPB)[A-X0-9]*[ \t][^;\n]*[a-g]', open(os.path.join(tmp, f), encoding='latin1').read()) and 'compat' not in name and not name.startswith('twin-'):
            note += ', NO play positions'; ok = False
        else: positions[0] += n
        if name in PITCH:
            cents = pitches(os.path.join(tmp, name + '.out.wav'), PITCH[name])
            note += ', notes within %.1f cents' % cents
            ok = ok and cents < (2 if name in ('pitch', 'fuipitch') else 3)
        if name.startswith('with-'):
            m, differ, block, size, loaded = others(tmp, name, mub, 'uneven' in name, name != 'with-opna-whole')
            note += ', other chips: %d ticks as their driver wrote them' % m if differ == 0 and m > 100 else ', other chips: %d of %d ticks DIFFER from their driver' % (differ, m)
            if 'silent' in name or 'uneven' in name:
                # (stage 18) a repeat of the other rows with no sound in it: the song ends when the rows here
                # end, and repeats with it (448 ticks) when they repeat; repeats that never meet: the longer one
                hd = msps.read(mub)[1]; looped = hd['flags'] & 1; length = hd['ticks'] - hd['loop_tick'] if looped else 0
                round_, said = {'with-silent': (0, 'taken as ended'), 'with-silent-tail': (0, 'taken as ended'), 'with-silent-loop': (448, 'repeat every 14 ticks'), 'with-uneven': (201, 'do not meet again within 600 s'),
                              'with-uneven-own': (201, 'do not meet again within 600 s'), 'with-uneven-k': (301, 'do not meet again within 600 s'), 'with-uneven-rhythm': (519, 'do not meet again within 600 s')}[name]
                good = length == round_ and said in out and ('taken as ended' in out) == (name in ('with-silent', 'with-silent-tail'))
                note += (', ends' if not looped else ', repeats every %d ticks' % length) + (' as it should' if good else ': NOT as it should (%d)' % round_)
                ok = ok and good
            if name == 'with-opna-whole':
                # (stage 19) an address register written by a row that is not the K part and read by no start:
                # the addresses cannot be followed, the block is the whole bank and the compiler says so
                said = 'the whole bank: the addresses of the K part\'s samples cannot be followed' in out
                note += (', ADPCM block: the whole bank (%d bytes), the addresses as the driver wrote them' % size if block else ', the ADPCM block is NOT the whole bank') + ('' if said else ', the compiler does NOT say so')
                ok = ok and said
            elif loaded: note += ', ADPCM block: the %d bytes the K part plays of the %d its driver loads' % (size, loaded) if block else ', the ADPCM block is NOT the samples the K part plays'
            if name == 'with-uneven-k':
                # (stage 19) the ADPCM's addresses are not put back when the K part writes them before its next start
                w = msps.play(*msps.read(mub), passes=1)[0]; last = msps.read(mub)[1]['ticks']
                dead = sum(1 for t, p, r, v in w if t >= last and p == 5 and 2 <= r <= 5)
                note += ', no address put back that no start reads' if dead == 0 and 'writes to get back' not in out else ', %d address writes put back that no start reads' % dead
                ok = ok and dead == 0 and 'writes to get back' not in out
            ok = ok and differ == 0 and m > 100 and block
        if name in OWNSIL:
            # (stage 19) the rows' own repeat with no sound in it: the song ends there, unless the other
            # chips' rows repeat with a sound, or another row of the song's own has a note in its repeat
            hd = msps.read(mub)[1]; looped = bool(hd['flags'] & 1); told = 'the rows\' repeat (L) has no sound in it: taken as their end' in out
            good = looped == OWNSIL[name][0] and told == (not looped) and hd['ticks'] == OWNSIL[name][1]
            note += ', %s after %d ticks%s' % ('repeats' if looped else 'ends', hd['ticks'], ' as it should' if good else ': NOT as it should (%s, %d)' % OWNSIL[name])
            ok = ok and good
        if 'compat' in name:
            said, good = compat(tmp, name, mub, out)
            note += said; ok = ok and good
        if name.startswith('twin-'):
            said, good = twin(name, mub)
            note += said; ok = ok and good
        if name.startswith('pair-'):
            said, good = pair(tmp, name, mub)
            note += said; ok = ok and good
        if name.startswith('same-'):
            said, good = same(mub)
            note += said; ok = ok and good
        if name.startswith('samewav-'):
            said, good = same_wav(mub)
            note += said; ok = ok and good
        if name.startswith(('unroll-', 'round-')):
            said, good = unrolled(tmp, name, mub, 3 if name[0] == 'u' else 2 if name == 'round-late' else 1)
            note += said; ok = ok and good
        if name in ('spread', 'spreadloop', 'spreadback'):
            said, good = spread(tmp, name, mub, out)
            note += said; ok = ok and good
        if name in EQUAL:
            # (the other song is compiled here: the songs come in the order of their names)
            shutil.copy(os.path.join(here, 'songs', EQUAL[name] + '.muc'), tmp)
            out2, other = compile_song(tmp, EQUAL[name], mub=os.path.join(tmp, name + '.other.mub'))
            alike = other is not None and writes_text(other) == got
            note += ', the stream is that of %s' % EQUAL[name] if alike else ', the stream DIFFERS from that of %s' % EQUAL[name]
            ok = ok and alike
            if name in ('pack-texts', 'pack-voices', 'pack-bend', 'pack-high'):
                # Tables, voices and commands in the package or in the song: the file is the same after its
                # header and the song's tags (its # rows, which are not the same).
                def after(path):
                    d = open(path, 'rb').read()
                    return d[struct.unpack_from('<I', d, 0x18)[0]:]
                whole_file = other is not None and after(other) == after(mub)
                note += ', and so is the file but for the tags' if whole_file else ', but the file is NOT'
                ok = ok and whole_file and (re.search(r'\?VE(7|707) of the song is played in place of the package\'s by its instrument 3', out) is not None) == (name in ('pack-texts', 'pack-high'))
        if name in LEVEL:
            # #opl4psg, #opl4scc: the stream of the song without the tags, with the PSG's volumes (port 3,
            # registers 08h-0Ah; one on the hardware envelope stays) so many 3 dB steps down, not to 0, and
            # the SCC's (port 7) waveforms and volumes scaled (24 dB at most on the waveforms).
            plain, steps, scc = LEVEL[name]
            shutil.copy(os.path.join(here, 'songs', plain + '.muc'), tmp)
            out2, other = compile_song(tmp, plain, mub=os.path.join(tmp, name + '.other.mub'))
            alike = other is not None
            if alike:
                d1, h1 = msps.read(mub); w1, t1, s1, e1, _ = msps.play(d1, h1)
                d2, h2 = msps.read(other); w2, t2, s2, e2, _ = msps.play(d2, h2)
                def down(q):
                    t, p, r, v = q
                    if p == 3 and 8 <= r <= 10 and not v & 0x10 and v & 15: v = max(1, (v & 15) - steps)
                    elif p == 7 and r < 0xA0: v = int(round((v - 256 if v > 127 else v) * 10 ** (-min(scc, 24) / 20.0))) & 255
                    elif p == 7 and 0xAA <= r <= 0xAE and v & 15: v = max(1, int((v & 15) * 10 ** (-max(0, scc - 24) / 20.0) + 0.5))
                    return (t, p, r, v)
                def thin(ws, h):
                    # (two volumes that come down to the same one: the second write is left out, as any
                    # write of the value a register holds; a register is written again where the stream repeats)
                    held, out, back = {}, [], False
                    for t, p, r, v in ws:
                        if h['flags'] & 1 and t >= h['loop_tick'] and not back: held, back = {}, True
                        if ((p == 3 and r != 13) or (p == 7 and not 0xA0 <= r <= 0xA9)) and held.get((p, r)) == v: continue
                        held[(p, r)] = v; out.append((t, p, r, v))
                    return out
                changed = sum(1 for q in w2 if down(q) != q)
                alike = thin([down(q) for q in w2], h2) == w1 and thin(w1, h1) == w1 and (t1, s1, e1) == (t2, s2, e2) and changed > 20
            note += (', the stream is that of %s with %d writes to the PSG and the SCC turned down' % (plain, changed)) if alike else ', the stream is NOT that of %s with the PSG and the SCC turned down' % plain
            ok = ok and alike
        if name == 'msx-tempo-uneven':
            # the tempo of the loop tick is written again when the stream comes back (F4h in the loop tick,
            # F6h on the last tick), and is not the tempo the stream ends with
            d1, h1 = msps.read(mub); nx = []; w1, t1, s1, e1, _ = msps.play(d1, h1, passes=2, nexts=nx)
            first = [x for x in t1 if x[0] <= s1][-1][1:]; back = [x for x in t1 if x[0] == e1 - (e1 - s1) // 2]
            before = [x for x in t1 if x[0] < e1 - (e1 - s1) // 2][-1][1:]
            good = s1 is not None and len(back) == 1 and back[0][1:] == first and before != first and 'only set the tempo in their repeat (every 1001 ticks)' in out
            note += ', the tempo of the loop tick is set again when the stream comes back' if good else ', the tempo is NOT set again when the stream comes back'
            ok = ok and good
        if name == 'y-psg':
            # y5,3: the writes go to the MSX's PSG (port 3) in the tick they are read; volume 12 is 10 under
            # #opl4psg 6, volume 1 stays 1, the hardware envelope's bit stays; register 7 has the MSX's bits
            d1, h1 = msps.read(mub); w1, t1, s1, e1, _ = msps.play(d1, h1)
            psg = [q for q in w1 if q[1] == 3]
            wantp = [(0, 3, 7, 0xB8), (0, 3, 0, 200), (0, 3, 1, 1), (0, 3, 8, 10), (32, 3, 8, 1), (32, 3, 6, 31), (64, 3, 8, 0x10), (64, 3, 13, 9), (96, 3, 8, 0)]
            good = sorted(psg) == sorted(wantp) and h1['chips'] & 4 and 'MSX PSG -6 dB' in out
            note += ', the 9 writes of y5,3 are on the MSX PSG, the volumes 6 dB down' if good else ', the writes of y5,3 are NOT as expected: %r' % (sorted(psg),)
            ok = ok and good
        if name == 'with-echo':
            good = 'this echo' not in out
            note += ', no warning of the echo (each row sets and echoes its own)' if good else ', a warning of the echo that should NOT be there'
            ok = ok and good
        if name == 'compat-fm3-dotnet':
            shutil.copy(os.path.join(here, 'songs', 'compat-fm3.muc'), tmp); _, plain = compile_song(tmp, 'compat-fm3')
            d1, h1 = msps.read(mub); w1 = msps.play(d1, h1)[0]; d0, h0 = msps.read(plain); w0 = msps.play(d0, h0)[0]
            pitch = lambda q: q[1] < 2 and (0xA0 <= q[2] <= 0xA8 or 0xB0 <= q[2] <= 0xB8)
            good = [q for q in w1 if not pitch(q)] == [q for q in w0 if not pitch(q)] and [q for q in w1 if pitch(q)] != [q for q in w0 if pitch(q)]
            note += ', the notes have another F-number than in compat-fm3 (the mucomDotNET driver\'s rule), all else is the same' if good else ', is NOT compat-fm3 with other F-numbers alone'
            ok = ok and good
        if name == 'msx-tempo-fold':
            d1, h1 = msps.read(mub); w1, t1, s1, e1, _ = msps.play(d1, h1, passes=3)
            a = [(t - s1, p, r, v) for t, p, r, v in w1 if s1 + 128 <= t < s1 + 256]; b = [(t - s1 - 128, p, r, v) for t, p, r, v in w1 if s1 + 256 <= t < s1 + 384]
            ta = [(t - s1, x, y) for t, x, y in t1 if s1 + 128 <= t < s1 + 256]; tb = [(t - s1 - 128, x, y) for t, x, y in t1 if s1 + 256 <= t < s1 + 384]
            good = h1['flags'] & 1 and h1['ticks'] - h1['loop_tick'] == 128 and 'only set the tempo in their repeat (every 19 ticks)' in out and a == b and ta == tb and len({x for _, x, _ in ta}) == 2
            note += ', repeats every 128 ticks with the tempo\'s repeat started again (two tempos in a round, every round the same)' if good else ', does NOT repeat every 128 ticks with the tempo started again'
            ok = ok and good
        if name == 'own-uneven':
            hd = msps.read(mub)[1]; good = hd['flags'] & 1 and hd['ticks'] - hd['loop_tick'] == 997 and "The rows' repeats (L) have lengths that do not meet again within 600 s" in out
            note += ', repeats every 997 ticks (the longest of the rows\' repeats)' if good else ', does NOT repeat every 997 ticks'
            ok = ok and good
        if name == 'noise':
            # Two half notes at t200 (64 clocks each): the wave at its own rate, then at an eighth of it.
            tick = (256 - 200) * 2304 / 7987200
            (fast, p1), (slow, p2) = roughness(os.path.join(tmp, name + '.out.wav'), 8 * tick, 56 * tick), roughness(os.path.join(tmp, name + '.out.wav'), 72 * tick, 120 * tick)
            note += ', the sound turns %.0f times a second, then %.0f (%.1f times fewer)' % (fast, slow, fast / max(1, slow))
            ok = ok and fast > 20000 and 6 < fast / max(1, slow) < 10 and p1 > 3000 and p2 > 3000
        if name == 'pair-adpb-mda':
            # The same song with the bank in MUCOM88's format: the same stream.
            text = open(os.path.join(tmp, f)).read().replace('TEST.MDA', 'TEST.BIN')
            open(os.path.join(tmp, name + '-bin.muc'), 'w').write(text)
            out2, twin_mub = compile_song(tmp, name + '-bin')
            def sound(path):       # the writes and the samples (the tags hold the bank's name)
                d, h = msps.read(path)
                return writes_text(path), d[h['samples']:h['samples'] + h['sample_size']]
            alike = twin_mub is not None and sound(twin_mub) == sound(mub)
            note += ', writes and samples are those of the MUCOM88 bank' if alike else ', writes or samples DIFFER from those of the MUCOM88 bank'
            ok = ok and alike
        if name == 'with-tempo-slide':
            # The slide starts on tick 32 (67 at t150), is on its way on tick 64, where the A row's t180 (120) ends it:
            # no step after that until the WAV row's next slide (from tick 224, from 120 to t120's 13 on tick 272).
            tempo = {int(t): int(v.split('/')[0]) for t, v in (x.split(':') for x in writes_text(mub).split('\n')[0].split('tempo ')[1].split())}
            steps = sorted(t for t in tempo if 32 < t < 64)
            good = tempo.get(64) == 120 and len(steps) > 15 and all(tempo[a] > tempo[b] for a, b in zip(steps, steps[1:])) and not any(64 < t < 225 for t in tempo) and tempo.get(272) == 13
            note += ', the A row\'s tempo ends the slide on its way (%d steps before it, none after)' % len(steps) if good else ', the slide and the A row\'s tempo do NOT meet as written'
            ok = ok and good
        if name in ('noise-range', 'noise-fui'):
            # *noise against the same noise as a file: the wav the page makes, or the .fui its Save writes.
            swap = ('*noise', 'pnoise.wav') if name == 'noise-range' else ('n2.fui', '*noise')
            open(os.path.join(tmp, name + '-twin.muc'), 'w').write(open(os.path.join(tmp, f)).read().replace(*swap))
            out2, twin_mub = compile_song(tmp, name + '-twin')
            def sound(path):       # the writes and the samples (the tags hold the file's name)
                d, h = msps.read(path)
                return writes_text(path), d[h['samples']:h['samples'] + h['sample_size']]
            alike = twin_mub is not None and sound(twin_mub) == sound(mub)
            note += ', writes and samples are those of the song with %s' % swap[1] if alike else ', writes or samples DIFFER from those of the song with %s' % swap[1]
            ok = ok and alike
        if name in ('pack', 'pack-many', 'pack-adpb', 'pack-thousand', 'pack-texts', 'pack-high'):
            tag = re.search(r'(?m)^#opl4wavs[ \t]+(\S+)', open(os.path.join(tmp, f), encoding='latin1').read()).group(1)
            r = subprocess.run(['node', os.path.join(here, 'outside.mjs'), mub, os.path.join(tmp, tag)], capture_output=True, text=True)
            note += ', the same with its samples left in the .o4w and put back' if r.returncode == 0 else ', samples left in the .o4w: ' + (r.stdout + r.stderr).strip()
            ok = ok and r.returncode == 0
            r = subprocess.run(['node', os.path.join(here, 'share.mjs'), mub], capture_output=True, text=True)
            note += ', and in a package made of its waves' if r.returncode == 0 else ', in a package made of its waves: ' + (r.stdout + r.stderr).strip()
            ok = ok and r.returncode == 0
        if name == 'adpick-many':
            # 129 waves chosen, 125 played: the stream and the samples are those of the song without
            # the four samples it only chooses, and with the whole bank kept the song is refused.
            full = open(os.path.join(tmp, f)).read()
            text = re.sub(r'@(?:7|50|99|123) (?=@)', '', full)
            open(os.path.join(tmp, name + '-twin.muc'), 'w').write(text)
            out2, twin_mub = compile_song(tmp, name + '-twin')
            def sound(path):
                d, h = msps.read(path)
                return writes_text(path), d[h['samples']:h['samples'] + h['sample_size']]
            alike = twin_mub is not None and len(full) - len(text) == len('@7 @50 @99 @123 ') and sound(twin_mub) == sound(mub)
            out3, kept = compile_song(tmp, name, mub=os.path.join(tmp, name + '.whole.mub'), OPL4_WHOLEBANK='1')
            refused = kept is None and 'RAM waves at most' in out3
            left = '4 sample(s) of the #pcm bank that ADPB chose and did not play are left out' in out
            note += (', writes and samples are those of the song without the four unplayed @' if alike else ', writes or samples DIFFER from the song without the four unplayed @') \
                + (', refused with the whole bank' if refused else ', NOT refused with the whole bank') + ('' if left else ', the compiler does NOT say 4 samples are left out')
            ok = ok and alike and refused and left
        elif name == 'pack':
            # (the waves have other numbers: compared by what they hold, packs.py)
            shutil.copy(os.path.join(here, 'songs', 'pack-plain.muc'), tmp)
            r = subprocess.run([sys.executable, os.path.join(here, 'packs.py'), sys.argv[1], tmp, 'pack-plain.muc=pack.muc'], capture_output=True, text=True)
            note += ', writes and waves are those of the song with wavs and .fui files' if r.returncode == 0 else ', NOT the song with wavs and .fui files: ' + (r.stdout + r.stderr).strip()
            ok = ok and r.returncode == 0
        elif name != 'pack-adpb' and re.search(r'(?m)^(ADPB[0-9]*|K)[ \t]', open(os.path.join(tmp, f), encoding='latin1').read()):
            said, good = whole(tmp, name, mub, seconds)
            note += said; ok = ok and good
            if name in LESS:
                less = os.path.getsize(mub) < os.path.getsize(os.path.join(tmp, name + '.whole.mub'))
                ok = ok and less
                if not less: note += ', NOT smaller'
        if sim:
            r = sim.run(mub)
            note += ', Z80 player: writes %s, busy %d, during a header load %d' % ('the same' if r['ok'] else 'DIFFER', r['viol'], r['ldviol'])
            ok = ok and r['ok'] and r['viol'] == 0 and r['ldviol'] == 0
            if r['opviol'] or r['olviol']: note += ', YM2608 writes too early %d, YM2413 %d' % (r['opviol'], r['olviol']); ok = False
            # The variant that reads the YM2608's busy flag (player.asm, OPNABUSY), for a song that writes to that chip.
            if any(x[11] for x in r['ticks']) and os.path.exists(os.path.join(player, 'build', 'player_opnabusy.bin')):
                b = sim.run(mub, opnabusy=True)
                good = b['ok'] and b['viol'] == 0 and b['opviol'] == 0 and b['opreads'] > 0
                note += ', with the busy flag read: writes %s, YM2608 writes too early %d, heaviest tick %.0f%%' % (
                    'the same' if b['ok'] else 'DIFFER', b['opviol'], max(100 * x[0] / x[1] for x in b['ticks']))
                ok = ok and good
            said = re.search(r'heaviest tick about (\d+)% of a tick', out)
            if said and r['ticks']:
                est, real = int(said.group(1)), max(100 * x[0] / x[1] for x in r['ticks'])     # of the tick's length
                note += ', heaviest tick %d%% estimated, %.0f%% played' % (est, real)
                ok = ok and abs(est - real) <= max(3, real * 0.15)
        print('ok  ' if ok else 'FAIL', name + note + ('' if got == want else ': the writes are not those of ' + name + '.txt'))
        if not ok: failed.append(name)
    if only:
        print('FAILED: ' + ', '.join(failed) if failed else 'these passed')
        sys.exit(1 if failed else 0)
    if '--worker' in sys.argv:
        names = [f[:-4] for f in mine(os.listdir(os.path.join(here, 'songs'))) if f[:-4] not in failed]
        r = subprocess.run(['node', os.path.join(here, 'worker.mjs'), tmp] + names, capture_output=True, text=True)
        print((r.stdout + r.stderr).strip() if r.returncode == 0 else 'FAIL the page\'s worker:\n' + r.stdout + r.stderr)
        if r.returncode != 0: failed.append('worker')
    # The tracker view's reading of the songs (mml-timeline.js) against the compiler's positions.
    names = [f[:-4] for f in mine(os.listdir(os.path.join(here, 'songs')))]
    r = subprocess.run(['node', os.path.join(here, 'timeline.mjs'), tmp] + names, capture_output=True, text=True)
    read = others = 0
    for line in (r.stdout + r.stderr).strip().split('\n'):
        word = line.split(' ')
        if len(word) > 3 and word[1] == 'ok': read += int(word[2]); others += int(word[3]); continue
        if len(word) > 1 and word[1] == 'none': continue
        if len(word) > 1 and word[0] in TIMELINE_NOT: print('     the tracker view does not follow %s (%s)' % (word[0], TIMELINE_NOT[word[0]])); continue
        print('FAIL the tracker view\'s reading: ' + line); failed.append('timeline:' + word[0])
    print('the tracker view\'s reading: %d positions at the same tick and place (and %d positions of rows their own driver plays, not compared tick by tick)' % (read, others))
    for f in mine(os.listdir(os.path.join(here, 'refused'))):
        if not f.endswith('.muc'): continue
        name = f[:-4]
        shutil.copy(os.path.join(here, 'refused', f), tmp)
        first = open(os.path.join(here, 'refused', f)).readline()
        absent = 'expect not:' in first                                  # (the song compiles and does not say it)
        expect = first.split('expect not:' if absent else 'expect:', 1)[1].strip()
        out, mub = compile_song(tmp, name)
        said = [l.strip() for l in out.split('\n') if l.strip().startswith(('error', 'warn'))]
        ok = 'ok=True' in out and not any(expect in l for l in said) if absent else any(expect in l for l in said)
        print('ok  ' if ok else 'FAIL', name + ('' if ok else ': wanted "%s", got %s' % (expect, said)))
        if not ok: failed.append(name)
print('play positions looked at: %d' % positions[0])
print('failed: ' + ', '.join(failed) if failed else 'all passed')
sys.exit(1 if failed else 0)
