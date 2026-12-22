"""msPs 0300 reader: plays the tracks as the player does (each tick: the common track, then the
others in table order; a track plays a frame when its wait runs out). -> [(tick, port, reg, val)]
A file it must not play is refused (AssertionError): an unknown bit in 37h, a command without its bit
(F4h: bit0; 50h: bit2), 37h bit1 or 08h bit5 not matching the ADPCM block."""
import struct
SEG = 16384
K_COM, K_FM, K_SSG, K_RHY, K_ADP, K_PSG, K_SCC, K_OPLL, K_OPLR, K_CHIP = range(10)
KNOWN = 0x07
CODEOF = [0, 1, 2, 4, 5, 6]; COMPORTS = [3, 4, 5, 6, 7]
def read(path): return parse(open(path, 'rb').read())
def parse(d):
    assert d[:8] == b'msPs0300', d[:8]
    # 37h: features the file needs (bit0 F4h, bit1 the ADPCM range table, bit2 50h, the rhythm key's wait): any other bit is unknown here
    assert not d[0x37] & ~KNOWN, 'needs features %02Xh' % (d[0x37] & ~KNOWN)
    # (from the eighth converter, 36h = 8, the bits say what is there: bit1 = an ADPCM block. The seventh
    # has 37h = 0 with F4h and the range table: a player looks at 36h first)
    if d[0x36] >= 8:
        assert bool(d[0x37] & 2) == bool(struct.unpack_from('<I', d, 0x3C)[0]), '37h bit1 and the ADPCM block differ'
        assert bool(d[8] & 0x20) == bool(struct.unpack_from('<I', d, 0x3C)[0]), '08h bit5 and the ADPCM block differ'
    h = dict(flags=d[8], chips=d[9], timer=d[10], clock=d[11], ntracks=d[0x14], segs=d[0x15])
    h['ticks'], h['loop_tick'] = struct.unpack_from('<II', d, 0x0C)
    h['stream'], h['stream_size'], h['table'], h['table_size'] = struct.unpack_from('<4I', d, 0x18)
    h['tracks'] = [tuple(d[h['table'] + 12 * i:h['table'] + 12 * i + 5]) for i in range(h['ntracks'])]
    # loop: each track's position (segment, address) and wait (ticks from the loop tick + 1) there
    h['loops'] = [(d[h['table'] + 12 * i + 5], d[h['table'] + 12 * i + 6] + 256 * d[h['table'] + 12 * i + 7],
                   d[h['table'] + 12 * i + 8] + 256 * d[h['table'] + 12 * i + 9]) for i in range(h['ntracks'])]
    return d, h
def actual(kind, c, rel, v):
    if kind == K_FM: return (4 + c // 3, rel + c % 3, v)
    if kind == K_SSG: return (4, rel + (2 * c if rel < 8 else c), v)
    if kind == K_PSG: return (3, rel + (2 * c if rel < 8 else c), v)
    if kind == K_RHY: return (4, rel, v)
    if kind == K_ADP: return (5, rel, v)
    if kind == K_SCC: return (7, rel + (32 * c if rel < 0xA0 else 2 * c if rel < 0xAA else c), v)
    if kind == K_OPLL: return (6, rel + c, v)
    if kind == K_OPLR: return (6, rel, v)
    raise ValueError(kind)
def play(d, h, passes=1, maxticks=None, where=None, stat=None):
    """where: a list to fill with the file offset of each write's value byte (a key: its command byte);
    stat: a dict, 'w5' counts the 50h commands played"""
    s = d[h['stream']:h['stream'] + h['stream_size']]; base = h['stream']
    W = where.append if where is not None else (lambda x: None)
    T = [dict(kind=k, c=c, pos=sg * SEG + lo + 256 * hi, wait=1, stack=[], end=False) for k, c, sg, lo, hi in h['tracks']]
    out = []; loops = 0; tick = 0; deepest = 0
    limit = maxticks if maxticks is not None else (h['ticks'] * (1 + (passes - 1)) if not (h['flags'] & 1) else h['loop_tick'] + passes * (h['ticks'] - h['loop_tick']))
    if not (h['flags'] & 1): limit = h['ticks']
    while tick < limit:
        for ti, t in enumerate(T):
            if t['end']: continue
            t['wait'] -= 1
            if t['wait']: continue
            pos = t['pos']
            while True:
                c = s[pos]
                if t['kind'] in (K_COM, K_CHIP) and c == 0x50:                            # the rhythm key's wait
                    assert d[0x37] & 4, '50h without 37h bit2'
                    pos += 1
                    if stat is not None: stat['w5'] = stat.get('w5', 0) + 1
                elif t['kind'] in (K_COM, K_CHIP) and c < 0x80:
                    assert c < 0x50, 'group %02Xh' % c
                    p = COMPORTS[(c >> 4) & 7]; n = (c & 15) + 1
                    for i in range(n): out.append((tick, p, s[pos + 1 + 2 * i], s[pos + 2 + 2 * i])); W(base + pos + 2 + 2 * i)
                    pos += 1 + 2 * n
                elif c < 0x40:
                    n = c + 1
                    for i in range(n): out.append((tick,) + actual(t['kind'], t['c'], s[pos + 1 + 2 * i], s[pos + 2 + 2 * i])); W(base + pos + 2 + 2 * i)
                    pos += 1 + 2 * n
                elif c < 0x80:
                    assert t['kind'] == K_COM
                    p = COMPORTS[(c >> 3) & 7]; n = (c & 7) + 1
                    for i in range(n): out.append((tick, p, s[pos + 1 + 2 * i], s[pos + 2 + 2 * i])); W(base + pos + 2 + 2 * i)
                    pos += 1 + 2 * n
                elif c == 0x90:
                    st0 = s[pos + 1]
                    for i in range(32):
                        if t['kind'] in (K_COM, K_CHIP): out.append((tick, 7, st0 + i, s[pos + 2 + i]))
                        else: out.append((tick,) + actual(t['kind'], t['c'], st0 + i, s[pos + 2 + i]))
                        W(base + pos + 2 + i)
                    pos += 34
                elif c < 0x90:
                    assert t['kind'] == K_FM
                    out.append((tick, 4, 0x28, (c & 15) << 4 | CODEOF[t['c']])); W(base + pos); pos += 1
                elif 0xE0 <= c <= 0xF0:
                    if c == 0xF0: t['wait'] = s[pos + 1] + 1; pos += 2
                    else: t['wait'] = c - 0xDF; pos += 1
                    while t['stack']:
                        t['stack'][-1][1] -= 1
                        if t['stack'][-1][1]: break
                        pos = t['stack'].pop()[0]
                    break
                elif c == 0xF1:
                    assert len(t['stack']) < 4
                    t['stack'].append([pos + 5, s[pos + 4] + 1]); deepest = max(deepest, len(t['stack']))
                    pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
                elif c == 0xF6:
                    t['wait'] = s[pos + 1] + 256 * s[pos + 2] + 1; pos += 3
                    while t['stack']:
                        t['stack'][-1][1] -= 1
                        if t['stack'][-1][1]: break
                        pos = t['stack'].pop()[0]
                    break
                elif c == 0xF2:
                    assert not t['stack'] and t['kind'] == K_COM
                    loops += 1
                    for j, u in enumerate(T):
                        sg, ad, lw = h['loops'][j]
                        u['pos'] = sg * SEG + ad; u['stack'] = []; u['end'] = False
                        u['wait'] = lw if j > ti else lw - 1          # the tracks after it count this tick too
                    if t['wait'] == 0: pos = t['pos']; continue
                    pos = t['pos']; break
                elif c == 0xF3: t['end'] = True; break
                elif c == 0xF4:                                                           # F4h ss ll hh: go on there (a re-entry block's end)
                    assert d[0x36] < 8 or d[0x37] & 1, 'F4h without 37h bit0'
                    pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
                elif c == 0xF5: pos = (pos // SEG + 1) * SEG
                elif c == 0xF7: out.append((tick, 4, 0x27, (s[pos + 1] & 0xC0) | 0x2A)); W(base + pos + 1); pos += 2
                else: raise SystemExit('bad command %02x at %d' % (c, pos))
            t['pos'] = pos
        tick += 1
    return out, loops, deepest
