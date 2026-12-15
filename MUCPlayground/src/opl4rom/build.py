#!/usr/bin/env python3
"""Builds a free OPL4 (YMF278B) wave ROM laid out like the YRW801: 384 wave headers, 2 MB.

Every wave number gets the instrument the Linux OPL4 driver's YRW801 table
(sound/drivers/opl4/yrw801.c, BSD/GPL-2+) assigns to it, played from the
FluidR3Mono GM SoundFont (MIT) and resampled so the wave sounds at the pitch
that table expects. No data from a Yamaha ROM is used.

Waves the table does not use get a sound of the same kind (see EXTRA). The whole set gets one
gentle tone tilt (TILT). Each wave is 12-bit, peak-normalized, with the table's envelope
registers in its header.

usage: build.py FluidR3Mono_GM.sf3 yrw801.c out.rom [waves.tsv]
"""
import sys, math, collections
import numpy as np
from sfont import SoundFont, GEN
import yrwtable

ROM_SIZE = 0x200000
HEADERS = 384
DATA_START = 0x1300
NOTICE = (b"MUCPlayground OPL4 GM-compatible wave set. Samples: FluidR3Mono GM SoundFont "
          b"(MIT; Frank Wen, Michael Cowgill and contributors). Wave map: Linux yrw801.c "
          b"(Clemens Ladisch, BSD/GPL-2+). Not a Yamaha ROM.")
MAX_WAVE_LEN = 65535
REF_RATE = 32000

def opl4_pitch(key, snd, drum=False):
    """The driver's pitch (opl4_synth.c): drums always play as note 60."""
    if drum: key = 60
    return int(((key - 60) << 7) * snd['key_scaling'] / 100) + (60 << 7) + snd['pitch']

def opl4_rate(p):
    """Sample rate the chip reads a wave at for driver pitch p (1/128 semitone units)."""
    return 22050.0 * 2 ** (p / 1536 - 8)

# ---------------------------------------------------------------- resampling
def resample(x, ratio, length, taps=24):
    """Windowed-sinc resampling: output n reads input at n / ratio (output samples per input sample = ratio)."""
    n = np.arange(length, dtype=np.float64)
    t = n / ratio
    i0 = np.floor(t).astype(np.int64); frac = t - i0
    cutoff = min(1.0, ratio) * 0.94
    out = np.zeros(length)
    xp = np.concatenate([np.zeros(taps), x, np.zeros(taps + 2)])
    for j in range(-taps + 1, taps + 1):
        d = j - frac
        w = cutoff * np.sinc(cutoff * d) * (0.5 + 0.5 * np.cos(np.pi * d / taps))
        idx = i0 + j + taps
        ok = (idx >= 0) & (idx < len(xp))
        out[ok] += xp[idx[ok]] * w[ok]
    return out

def lowpass(x, fc, q_cb, sr):
    """SoundFont initial filter (2-pole resonant low-pass) applied statically."""
    if fc >= 13500: return x
    f = 8.176 * 2 ** (fc / 1200)
    if f >= sr * 0.45: return x
    q = 10 ** (max(q_cb, 0) / 200) / math.sqrt(2) * math.sqrt(2)  # SF2 Q is resonance in cB above DC gain
    q = max(q, 0.7071)
    w0 = 2 * math.pi * f / sr; al = math.sin(w0) / (2 * q); c = math.cos(w0)
    b = np.array([(1 - c) / 2, 1 - c, (1 - c) / 2]) / (1 + al)
    a = np.array([1, -2 * c / (1 + al), (1 - al) / (1 + al)])
    from scipy.signal import lfilter
    return lfilter(b, a, x)

def shelf(x, sr, f, gain_db, high):
    """RBJ shelving filter (slope 1)."""
    if f >= sr * 0.45: return x
    from scipy.signal import lfilter
    A = 10 ** (gain_db / 40); w0 = 2 * math.pi * f / sr; c = math.cos(w0); al = math.sin(w0) / 2 * math.sqrt(2)
    sa = 2 * math.sqrt(A) * al; s = 1 if high else -1
    b = [A * ((A + 1) + s * (A - 1) * c + sa), -2 * s * A * ((A - 1) + s * (A + 1) * c), A * ((A + 1) + s * (A - 1) * c - sa)]
    a = [(A + 1) - s * (A - 1) * c + sa, 2 * s * ((A - 1) - s * (A + 1) * c), (A + 1) - s * (A - 1) * c - sa]
    return lfilter(np.array(b) / a[0], np.array(a) / a[0], x)

# One tone balance for the whole set: the SoundFont's samples are fuller in the bass and darker in
# the treble than an OPL4 wave set is voiced, so every wave gets the same gentle tilt.
TILT = ((150, -4.0, False), (5000, 5.0, True))

# ---------------------------------------------------------------- choosing sources
def representative(usages):
    """The region whose sound a wave should have: first full-key-tracking melodic use; for a drum
    wave the middle of the GM drum keys (35-81) that use it."""
    drums = [u for u in usages if u[0] is None]
    if len(drums) == len(usages):
        gm = [u for u in drums if 35 <= u[2] <= 81] or drums
        gm.sort(key=lambda u: u[2]); return gm[(len(gm) - 1) // 2]
    for u in usages:
        if u[0] is not None and u[4]['key_scaling'] == 100: return u
    for u in usages:
        if u[4]['key_scaling'] == 100: return u
    return usages[0]

def sf_zone(sf, prog, key):
    bank, pr = (128, 0) if prog is None else (0, prog)
    for dk in [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6, 12, -12]:
        _, zs = sf.regions(bank, pr, key + dk)
        if zs:
            zs.sort(key=lambda z: z['gens'].get(GEN['initialAttenuation'], 0))
            return zs[0], key + dk
    return None, key

def zone_source(sf, z, key):
    """Decoded sample with offsets, loop points and the playback rate SoundFont uses at key."""
    g = z['gens']; sh = z['sample']; x = sf.pcm(sh).astype(np.float64)
    s0 = g.get(0, 0) + 32768 * g.get(4, 0); e0 = g.get(1, 0) + 32768 * g.get(12, 0)
    ls = sh['loopStart'] + g.get(2, 0) + 32768 * g.get(45, 0)
    le = sh['loopEnd'] + g.get(3, 0) + 32768 * g.get(50, 0)
    if sh['type'] & 0x10 == 0:   # SF2 addresses are absolute
        ls -= sh['start']; le -= sh['start']
    end = len(x) + e0
    x = x[max(0, s0):end]; ls -= s0; le -= s0
    mode = g.get(GEN['sampleModes'], 0) & 3
    looped = mode in (1, 3) and 0 <= ls < le <= len(x) and le - ls >= 8
    root = g.get(GEN['overridingRootKey'], -1)
    if root < 0: root = sh['pitch'] if sh['pitch'] <= 127 else 60
    st = g.get(GEN['scaleTuning'], 100)
    cents = (key - root) * st + g.get(GEN['coarseTune'], 0) * 100 + g.get(GEN['fineTune'], 0) + sh['corr']
    rate = sh['rate'] * 2 ** (cents / 1200)
    x = lowpass(x, g.get(8, 13500), g.get(9, 0), rate)
    for f, gdb, high in TILT: x = shelf(x, rate, f, gdb, high)
    return dict(x=x, looped=looped, ls=ls, le=le, rate=rate, name=sh['name'])

# Waves the driver's table does not use. Each gets a sound of the same kind (drum hit, sustained
# tone, single cycle, noise) and, for tones, the same pitch when read at 22050 Hz (OCT 0, F-number 0).
# (kind, GM program or None for the drum kit, key, MIDI pitch at 22050 Hz or None)
EXTRA = {
    0: ('cycle', 'sine', 42, None),        16: ('drum', None, 36, None),    45: ('drum', None, 42, None),
    72: ('tone', 68, 55.43, None),         120: ('drum', None, 45, None),   191: ('drum', None, 35, None),
    192: ('drum', None, 46, None),         193: ('drum', None, 61, None),   194: ('drum', None, 75, None),
    197: ('drum', None, 38, None),         198: ('drum', None, 36, None),   201: ('drum', None, 41, None),
    208: ('drum', None, 44, None),         294: ('tone', 8, 82.5, None),    315: ('drum', None, 64, None),
    321: ('tone', 48, 55.44, None),        322: ('tone', 79, 58.73, None),  325: ('drum', None, 54, None),
    326: ('tone', 53, 60.89, None),        327: ('silent', None, 0, None),  328: ('cycle', 'triangle', 80, None),
    329: ('cycle', 'square', 41, None),    330: ('noise', None, 16384, None),
}

def synth(kind, n):
    t = np.arange(n) / n
    if kind == 'sine': return np.sin(2 * np.pi * t)
    if kind == 'triangle': return 1 - 4 * np.abs(t - 0.5)
    if kind == 'square':   # band-limited: odd harmonics below the period's Nyquist
        return sum(np.sin(2 * np.pi * k * t) / k for k in range(1, n // 2, 2)) * 4 / np.pi
    if kind == 'noise': return np.random.default_rng(801).uniform(-1, 1, n)

def extra_plan(sf, w):
    kind, a, b, _ = EXTRA[w]
    regs = dict(reg_lfo_vibrato=0, reg_attack_decay1=0xF0, reg_level_decay2=0x00, reg_release_correction=0x05, reg_tremolo=0)
    rep = (None, 'extra ' + kind, 0, 0, regs)
    if kind in ('cycle', 'noise', 'silent'): return dict(rep=rep, fixed=kind, arg=a, n=b)
    if kind == 'drum':
        z, _ = sf_zone(sf, None, b); src = zone_source(sf, z, b)
        return dict(rep=rep, key=b, src=src, R=src['rate'], kind='oneshot', f0=None)
    z, _ = sf_zone(sf, a, int(round(b))); src = zone_source(sf, z, b)
    return dict(rep=(a, 'extra tone', 0, 0, regs), key=b, src=src, R=22050.0, kind='sustain', f0=440 * 2 ** ((b - 69) / 12))

def fixed_wave(p):
    if p['fixed'] == 'silent': return np.zeros(16), 8, 15
    if p['fixed'] == 'cycle': y = synth(p['arg'], p['n']); return y, 0, p['n'] - 1
    y = synth('noise', p['n']); return y, 0, p['n'] - 1

# ---------------------------------------------------------------- one wave
def build_wave(src, R, kind, f0, seconds, unit):
    """Returns (pcm float array, loop index, end index) in the chip's sample domain.
    unit: chip samples per "second" of budget (the real rate for drums, a fixed reference for
    key-tracked waves, whose real duration depends on the note played)."""
    ratio = R / src['rate']; x = src['x']
    if kind == 'oneshot':
        n = min(int(len(x) * ratio), int(seconds['oneshot'] * unit), MAX_WAVE_LEN - 8)
        y = resample(x, ratio, n)
        fade = min(n, int(0.03 * unit))
        if n < len(x) * ratio - 1: y[n - fade:] *= np.linspace(1, 0, fade) ** 2
        y = np.concatenate([y, np.zeros(8)])
        return y, n, n + 7
    if src['looped']:
        ls, L = src['ls'], src['le'] - src['ls']
        # unroll the loop k times so it becomes a whole number of chip samples
        best = None
        for k in range(1, 64):
            M = round(k * L * ratio)
            if M < 2: continue
            err = abs(1200 * math.log2(M / (k * L * ratio)))
            if best is None or err < best[0] - 0.05: best = (err, k, M)
            if err < 0.3 or M > seconds['loop'] * unit * 1.5: break
        err, k, M = best
        r2 = M / (k * L)
        lso = int(math.ceil(ls * r2))
        if lso + M <= min(MAX_WAVE_LEN, (seconds['attack'] + seconds['loop']) * unit) and err < 3:
            reps = int(math.ceil((lso + M + 64) / (L * r2))) + 2
            xx = np.concatenate([x[:src['le']]] + [x[ls:src['le']]] * reps)
            y = resample(xx, r2, lso + M)
            return y, lso, lso + M - 1
        xx = np.concatenate([x[:src['le']]] + [x[ls:src['le']]] * int(math.ceil(seconds['attack'] * 2 * unit / ratio / L) + 2))
    else:
        xx = x
    # sustained wave with a new loop: keep the attack, loop whole periods with a crossfade
    total = min(len(xx) * ratio, (seconds['attack'] + seconds['loop']) * unit, MAX_WAVE_LEN)
    period = R / f0 if f0 else R / 220
    Lp = max(1, round(seconds['loop'] * unit / period)) * period
    if Lp > total * 0.6: Lp = max(1, math.floor(total * 0.6 / period)) * period
    Lo = max(16, int(round(Lp)))
    n = int(total); lso = n - Lo
    y = resample(xx, ratio, n)
    if not src['looped']: y = flatten_decay(y, lso, unit)
    xf = min(lso, Lo // 2, int(0.05 * unit))
    if xf > 4:
        t = np.linspace(0, 1, xf)
        y[n - xf:] = y[n - xf:] * np.cos(t * np.pi / 2) + y[lso - xf:lso] * np.sin(t * np.pi / 2)
    return y, lso, n - 1

def flatten_decay(y, lso, unit, max_db=24):
    """A one-shot sample about to be looped: lift its natural decay after the attack so the loop
    sounds at the level of the note's body (the chip's envelope then provides the decay)."""
    fr = max(32, int(unit * 0.01)); nfr = len(y) // fr
    if nfr < 4: return y
    env = np.sqrt(np.array([np.mean(y[i * fr:(i + 1) * fr] ** 2) for i in range(nfr)]) + 1e-12)
    pk = int(np.argmax(env)); ref_i = min(nfr - 1, pk + 2)
    ref = env[ref_i]
    g = np.ones(nfr)
    for i in range(ref_i, nfr): g[i] = min(10 ** (max_db / 20), max(1.0, ref / env[i]))
    # smooth the gain, then use the gain reached at the loop start for the whole loop
    g = np.convolve(np.concatenate([np.full(2, g[0]), g, np.full(2, g[-1])]), np.ones(5) / 5, 'valid')
    centers = (np.arange(nfr) + 0.5) * fr
    gs = np.interp(np.arange(len(y)), centers, g)
    gs[lso:] = gs[lso] if lso < len(gs) else 1
    return y * gs

# ---------------------------------------------------------------- packing
def pack12(y):
    s = np.clip(np.round(y * 2047), -2048, 2047).astype(np.int64) << 4
    if len(s) & 1: s = np.concatenate([s, [0]])
    s &= 0xFFFF
    a, b = s[0::2], s[1::2]
    out = np.empty(len(a) * 3, np.uint8)
    # The OPL4's layout (as openMSX and ymfm read it): the first sample's low 4 bits in the
    # middle byte's low nibble, the second's in its high nibble.
    out[0::3] = a >> 8; out[1::3] = ((a >> 4) & 0x0F) | (b & 0xF0); out[2::3] = b >> 8
    return out.tobytes()

def main(sf_path, table_path, out_path, report_path=None):
    sf = SoundFont(sf_path)
    regions = yrwtable.parse(table_path)
    uses = collections.defaultdict(list)
    for r in regions: uses[r[4]['wave']].append(r)
    plans = {}
    for w in range(HEADERS):
        if w not in uses: continue
        prog, name, kmin, kmax, snd = rep = representative(uses[w])
        key = (kmin + kmax) // 2
        z, skey = sf_zone(sf, prog, key)
        if z is None: print('no source for wave', w, name, file=sys.stderr); continue
        src = zone_source(sf, z, key)   # tuned for the key the wave plays, even if the zone was found nearby
        R = opl4_rate(opl4_pitch(key, snd, prog is None))
        oneshot = prog is None or (prog >= 112 and not src['looped'])
        f0 = 440 * 2 ** ((key - 69) / 12) if snd['key_scaling'] == 100 and prog is not None else None
        plans[w] = dict(rep=rep, key=key, src=src, R=R, kind='oneshot' if oneshot else 'sustain', f0=f0)
    for w in EXTRA:
        if w not in plans: plans[w] = extra_plan(sf, w)
    # Lengths ("seconds" at REF_RATE for key-tracked waves, real seconds for drums) shrink
    # together until the set fits in 2 MB. Pianos keep a longer attack.
    def make(p, secs):
        if 'fixed' in p: return fixed_wave(p)
        prog = p['rep'][0]
        s = dict(secs, attack=secs['attack'] * (2.5 if prog is not None and prog < 8 else 1))
        return build_wave(p['src'], p['R'], p['kind'], p['f0'], s, p['R'] if prog is None else REF_RATE)
    budget = ROM_SIZE - DATA_START
    scale = 1.0
    while True:
        secs = dict(oneshot=1.4 * scale, attack=0.16 * scale, loop=0.08 * min(1, scale * 1.5))
        waves = {w: make(p, secs) for w, p in plans.items()}
        used = sum(len(pack12(y[0])) for y in waves.values())
        print(f'scale {scale:.3f}: {used} bytes of {budget}', file=sys.stderr)
        if used <= budget: break
        scale *= max(0.5, min(0.97, (budget / used) ** 1.2))
    rom = bytearray(ROM_SIZE)
    rom[0x1200:0x1200 + len(NOTICE)] = NOTICE
    pos = DATA_START; report = []
    for w in range(HEADERS):
        if w in waves:
            y, loop, end = waves[w]; p = plans[w]; snd = p['rep'][4]
            peak = np.max(np.abs(y)) or 1
            y = y * (0.97 / peak)
            data = pack12(y)
            regs = (snd['reg_lfo_vibrato'], snd['reg_attack_decay1'], snd['reg_level_decay2'], snd['reg_release_correction'], snd['reg_tremolo'])
            fmt = 1
            report.append((w, p['rep'][1], p.get('key', ''), p['src']['name'] if 'src' in p else p['fixed'], p.get('kind', p.get('fixed')), len(y), loop, end, round(p.get('R', 22050)), len(data)))
        else:
            data = pack12(np.zeros(16)); loop, end = 8, 15; regs = (0, 0xF0, 0x00, 0x0F, 0); fmt = 1
        start = pos
        rom[pos:pos + len(data)] = data; pos += len(data)
        h = bytes([(fmt << 6) | ((start >> 16) & 0x3F), (start >> 8) & 0xFF, start & 0xFF, loop >> 8, loop & 0xFF,
                   ((end ^ 0xFFFF) >> 8) & 0xFF, (end ^ 0xFFFF) & 0xFF]) + bytes(regs)
        rom[w * 12:w * 12 + 12] = h
    assert pos <= ROM_SIZE
    open(out_path, 'wb').write(rom)
    print(f'wrote {out_path}: {len(waves)} waves, {pos - DATA_START} sample bytes', file=sys.stderr)
    if report_path:
        with open(report_path, 'w') as f:
            f.write('wave\tinstrument\tkey\tsource\tkind\tsamples\tloop\tend\trate\tbytes\n')
            for r in report: f.write('\t'.join(map(str, r)) + '\n')

if __name__ == '__main__':
    main(*sys.argv[1:])
