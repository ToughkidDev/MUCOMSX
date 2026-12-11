"""A small OPL4 (YMF278B) wave-part sequencer that writes VGM files.

Notes are played the way Linux's OPL4 GM driver plays them (sound/drivers/opl4/opl4_synth.c):
up to two regions of the YRW801 instrument table per note, the table's pitch offsets and
envelope registers, and the driver's GM volume curve.
"""
import struct, math
from build import opl4_pitch
import yrwtable

VOLUME_TABLE = [255,224,192,173,160,150,141,134,128,122,117,113,109,105,102,99,96,93,90,88,85,83,81,79,
    77,75,73,71,70,68,67,65,64,62,61,59,58,57,56,54,53,52,51,50,49,48,47,46,45,44,43,42,41,40,39,39,
    38,37,36,35,34,34,33,32,31,31,30,29,29,28,27,27,26,25,25,24,24,23,22,22,21,21,20,19,19,18,18,17,
    17,16,16,15,15,14,14,13,13,12,12,11,11,10,10,9,9,9,8,8,7,7,6,6,6,5,5,4,4,4,3,3,2,2,2,1,1,0,0,0]
VOLUME_BOOST = 8
RATE = 44100

class Song:
    def __init__(self, table_path):
        self.table = {}
        for prog, name, kmin, kmax, snd in yrwtable.parse(table_path):
            self.table.setdefault('drums' if prog is None else prog, []).append((kmin, kmax, snd))
        self.events = []   # (time in samples, order, kind, args)

    def note(self, t, dur, ch, key, vel=100, prog=0, vol=100, pan=64):
        """t, dur in seconds; ch 9 is the drum channel (prog ignored)."""
        a = int(round(t * RATE)); b = int(round((t + dur) * RATE))
        self.events.append((a, 1, 'on', (ch, key, vel, prog, vol, pan)))
        self.events.append((b, 0, 'off', (ch, key)))

    def vgm(self, title='', notes=''):
        cmd = bytearray(); now = 0
        def w(reg, val): cmd.extend([0xD0, 2, reg, val & 0xFF])
        cmd.extend([0xD0, 1, 0x05, 0x03])     # NEW2: the OPL4 wave part on
        voices = [dict(n=i, on=None, misc=0, t=-1) for i in range(24)]
        for t, _, kind, args in sorted(self.events, key=lambda e: (e[0], e[1])):
            while now < t:
                k = min(t - now, 65535); cmd.extend([0x61, k & 255, k >> 8]); now += k
            if kind == 'off':
                ch, key = args
                for v in voices:
                    if v['on'] == (ch, key):
                        v['misc'] &= ~0x80; w(0x68 + v['n'], v['misc']); v['on'] = None; v['t'] = t
                continue
            ch, key, vel, prog, vol, pan = args
            drum = ch == 9
            regions = [r for r in self.table['drums' if drum else prog] if r[0] <= key <= r[1]][:2]
            for kmin, kmax, snd in regions:
                free = [v for v in voices if v['on'] is None] or voices
                v = min(free, key=lambda v: v['t']); n = v['n']
                v['on'] = (ch, key); v['t'] = t
                tone = snd['wave']
                w(0x20 + n, (tone >> 8) & 1); w(0x08 + n, tone & 0xFF)
                p = snd['panpot'] + (0 if drum else (pan - 64) >> 3); p = max(-7, min(7, p))
                v['misc'] = 0x20 | (p & 0x0F); w(0x68 + n, v['misc'])
                pitch = max(0, min(0x5FFF, opl4_pitch(key, snd, drum)))
                octv = pitch // 0x600 - 8; fn = min(1023, round(1024 * (2 ** ((pitch % 0x600) / 1536) - 1)))
                w(0x38 + n, ((octv & 0xF) << 4) | (fn >> 7)); w(0x20 + n, ((fn << 1) & 0xFE) | ((tone >> 8) & 1))
                att = snd['tone_attenuate'] + VOLUME_TABLE[vol] + VOLUME_TABLE[127] + VOLUME_TABLE[vel] + VOLUME_TABLE[127]
                att = int(0x7F - (0x7F - att) * snd['volume_factor'] / 0xFE) - VOLUME_BOOST
                att = max(0, min(0x7E, att)); w(0x50 + n, (att << 1) | 1)
                w(0x98 + n, snd['reg_attack_decay1']); w(0xB0 + n, snd['reg_level_decay2'])
                w(0xC8 + n, snd['reg_release_correction']); w(0xE0 + n, snd['reg_tremolo'])
                w(0x80 + n, (snd['reg_lfo_vibrato'] & ~7) | (0 if drum else snd['vibrato'] & 7))
            for v in voices:
                if v['on'] == (ch, key) and v['t'] == t:
                    v['misc'] = (v['misc'] & 0x1F) | 0x80; w(0x68 + v['n'], v['misc'])
        for _ in range(2): cmd.extend([0x61, RATE & 255, RATE >> 8]); now += RATE   # let the last notes ring
        cmd.append(0x66)
        gd3 = b''
        for s in (title, '', '', '', 'MoonSound (OPL4)', '', '', '', '', '', notes):
            gd3 += s.encode('utf-16-le') + b'\0\0'
        gd3 = b'Gd3 ' + struct.pack('<II', 0x100, len(gd3)) + gd3
        h = bytearray(0x100); h[0:4] = b'Vgm '; struct.pack_into('<I', h, 8, 0x171)
        struct.pack_into('<I', h, 0x18, now); struct.pack_into('<I', h, 0x34, 0x100 - 0x34)
        struct.pack_into('<I', h, 0x60, 33868800)
        struct.pack_into('<I', h, 0x14, 0x100 + len(cmd) - 0x14)
        d = h + cmd + gd3; struct.pack_into('<I', d, 4, len(d) - 4)
        return bytes(d)
