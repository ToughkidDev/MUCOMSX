"""msPs 0100/0101/0102 (and 0200, the #mucomsx stream) reader, written from the format description (not from the C# code).
0102 (an OPL4 MML song with rows of other chips): ports 4, 5 (YM2608), 6 (MSX-MUSIC) and the YM2608's ADPCM block."""
import struct
SEG = 16384
def read(path):
    d = open(path, 'rb').read()
    assert d[:8] in (b'msPs0100', b'msPs0101', b'msPs0102', b'msPs0200'), d[:8]
    h = dict(flags=d[8], chips=d[9], timer=d[10], div=d[11])
    h['ticks'], h['loop_tick'] = struct.unpack_from('<II', d, 0x0C)
    h['loop_seg'], h['segs'], h['loop_addr'] = struct.unpack_from('<BBH', d, 0x14)
    (h['stream'], h['stream_size'], h['samples'], h['sample_size'], h['tags'], h['tag_size']) = struct.unpack_from('<6I', d, 0x18)
    h['max_writes'], h['first_writes'] = struct.unpack_from('<HH', d, 0x30); h['depth'], h['waves'], h['mix'] = d[0x34], d[0x35], d[0x36]
    h['adpcm'], h['adpcm_size'] = struct.unpack_from('<II', d, 0x38) if d[:8] == b'msPs0102' else (0, 0)
    return d, h
def play(d, h, passes=1, nexts=None):
    """-> writes [(tick, port, reg, val)], tempo [(tick, timer, div)], loop tick seen, end tick, deepest stack.
    nexts (a list): gets the F6h values [(tick, timer)] (written at the interrupt before the next tick)"""
    s = d[h['stream']:h['stream'] + h['stream_size']]
    pos = 0; tick = 0; out = []; tempo = [(0, h['timer'], h['div'])]; stack = []; deepest = 0; seen = None; n = 0
    looppos = h['loop_seg'] * SEG + h['loop_addr']
    while True:
        if h['flags'] & 1 and not stack and pos == looppos and seen is None: seen = tick
        c = s[pos]
        if c < 0xE0:
            k = (c & 15) + 1
            for i in range(k): out.append((tick, c >> 4, s[pos + 1 + 2 * i], s[pos + 2 + 2 * i]))
            pos += 1 + 2 * k
        elif c <= 0xF0:
            if c == 0xF0: tick += s[pos + 1] + 1; pos += 2
            else: tick += c - 0xDF; pos += 1
            while stack:
                stack[-1][1] -= 1
                if stack[-1][1]: break
                pos = stack.pop()[0]
        elif c == 0xF1:
            assert len(stack) < 4
            stack.append([pos + 5, s[pos + 4] + 1]); deepest = max(deepest, len(stack)); pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
        elif c == 0xF2:
            assert not stack
            n += 1
            if n >= passes: return out, tempo, seen, tick, deepest
            pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
        elif c == 0xF3: assert not stack; return out, tempo, seen, tick, deepest
        elif c == 0xF4: tempo.append((tick, s[pos + 1], s[pos + 2])); pos += 3
        elif c == 0xF5: pos = (pos // SEG + 1) * SEG
        elif c == 0xF7: out.append((tick, 4, 0x27, (s[pos + 1] & 0xC0) | 0x2A)); pos += 2   # 0200: the YM2608's 27h
        elif c == 0xF6:
            if nexts is not None: nexts.append((tick, s[pos + 1]))
            pos += 2
        else: raise SystemExit('bad command %02x at %d' % (c, pos))
