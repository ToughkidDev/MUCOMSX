"""Reads the YRW801 instrument table from Linux's sound/drivers/opl4/yrw801.c (BSD/GPL-2+)."""
import re

FIELDS = ('wave', 'pitch', 'key_scaling', 'panpot', 'vibrato', 'tone_attenuate', 'volume_factor',
          'reg_lfo_vibrato', 'reg_attack_decay1', 'reg_level_decay2', 'reg_release_correction', 'reg_tremolo')

def parse(path):
    """[(program or None for drums, name, key_min, key_max, sound dict)]"""
    text = open(path).read(); out = []; cur = None
    for line in text.splitlines():
        m = re.search(r'regions_(\w+)\[\] = \{(?: /\* (.*?) \*/)?', line)
        if m:
            cur = (None if m.group(1) == 'drums' else int(m.group(1), 16), m.group(2) or 'Drums'); continue
        m = re.match(r'\s*\{0x(\w+),\s*0x(\w+),\s*\{(.*)\}\}', line)
        if m and cur:
            vals = [int(v, 0) for v in m.group(3).split(',')]
            out.append((cur[0], cur[1], int(m.group(1), 16), int(m.group(2), 16), dict(zip(FIELDS, vals))))
    return out
