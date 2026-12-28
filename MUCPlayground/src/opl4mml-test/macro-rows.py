"""Macros written over several rows, called by the rows mucom88's compiler reads (the OP3 rows with
YM2608 voices, the rows of other chips).

  python3 macro-rows.py <folder of a built NativeCheck>

Each song is written twice, its macros over several rows and on one: the MUBs are the same byte for
byte, and what the page marks while playing, what is warned of and the errors are at the places of
the same characters."""
import os, re, subprocess, sys, tempfile
tool = os.path.join(sys.argv[1], 'NativeCheck.dll')
tmp = os.environ.get('KEEP') or tempfile.mkdtemp()
failed = []
VOICES = ('  @1:{\n  7, 4\n  31, 8, 0, 7, 2, 30, 0, 1, 0\n  31, 8, 0, 7, 2, 0, 0, 1, 0\n  31, 8, 0, 7, 2, 34, 0, 2, 0\n  31, 8, 0, 7, 2, 0, 0, 1, 0,"T"}\n'
          '@2:{ 5,0, 1,0,0,0,1,1,1,1,0,0,1,0, 1,0,0,0,1,1,1,1,0,0,1,0,"OPL"}\n')
ENV = 'E255,255,0,0,0,255 '

SONGS = {
    'fm': '#*7{v12 ; the volume {\n\t o4 l8 c d\n\n  e4. \'memo } here\' f}\nOP3A @1 *7 g *7\nWAVA ?GM0 *7 a\n',
    'fm, macros in macros': '#*1{c d\n  *2 e\n}\n#*2{g\n a [b\n >c<]3 }\nOP3AB @1 v12 o4 l8 *1 r *1 L *2\nOP3C @2 v9 o4 *1\n',
    'fm, bends': '#*3{?KE1,24 c\n ?DT10 d ?DT-10\n e @1 f }\n?KE1={0%4,20%4,-20%4}\nOP3A @1 v12 o4 l4 *3 *3 g\n',
    'fm, slides and echo': '#*4{ {c e}4\n  \\=2,3 d\n \\ {g\n >c}8 <\\ }\nOP3A @1 v12 o4 l8 c *4 d *4\n',
    'fm, numbers of calls': '#*5{c\n d}\n#*6{e\n f}\nOP3A @1 v12 o4 l8 *5 **1 *5 g\n',
    'ym2608': '#*7{v12 ; {\n\to4 l8 c d\n e4. f }\n#*9{' + ENV + 'v12\n o5 l8 c [e\n g]4 r c}\nA @1 *7 g *7\nD *9 *9\nWAVA ?GM0 o4 l4 c d\n',
    'psg and scc': '#*7{o4 l8 c d\n e4. f }\nMSXD ' + ENV + 'v12 *7 g *7\nWAVA ?GM0 *7 a\n',
    'all': '#*7{o4 l8 c d\n e4. f }\nA @1 v12 *7 g\nOP3A @1 v12 g *7\nOP3B @2 v9 *7\nWAVA ?GM0 *7 a\n',
}
WRONG = {
    'fm, error': '#*7{v12 c\n d\n  e Z f}\nOP3A @1 *7 g\nWAVA ?GM0 c\n',
    'ym2608, error': '#*7{v12 c\n d\n  e Z f}\nA @1 *7 g\nWAVA ?GM0 c\n',
}


def one_row(text):
    """-> the text with each macro on its first row (the others empty), and where its characters were"""
    rows, out, places = text.split('\n'), [], {}
    k = 0
    while k < len(rows):
        m = re.match(r'#\*\d+\{', rows[k])
        if not m: out.append(rows[k]); k += 1; continue
        at, line, depth, first, c = [], '', 1, k, 0
        while depth:
            memo = False; l = rows[k]; start = c
            for c in range(len(l)):
                if l[c] == "'": memo = not memo; l = l[:c] + ' ' + l[c + 1:]
                elif memo: l = l[:c] + ' ' + l[c + 1:]
                elif l[c] == ';': l = l[:c]; break
            for c in range(len(l)):
                if k > first or c >= m.end():
                    depth += (l[c] == '{') - (l[c] == '}')
                if k == first or l[:c + 1].strip(): line += l[c]; at.append((k + 1, c + 1))
                if not depth: break
            if depth: line += ' '; at.append((k + 1, len(l) + 1))
            k += 1; c = 0
        out.append(line); out += [''] * (k - first - 1); places[first + 1] = at + [(k, 10 ** 6)]
    return '\n'.join(out), places


def run(name, text):
    p = os.path.join(tmp, name)
    open(p + '.muc', 'w', newline='').write(text)
    r = subprocess.run(['dotnet', tool, p + '.muc', '/dev/null', '0.05'], env=dict(os.environ, SAVE_MUB=p + '.mub', POSITIONS=p + '.pos'), capture_output=True, text=True)
    read = lambda e, how: open(p + e, how).read() if os.path.exists(p + e) else None
    said = re.findall(r'(?m)^  (?:error|warn).*$', r.stdout)
    return 'ok=True' in r.stdout, read('.mub', 'rb'), [tuple(map(int, l.split())) for l in (read('.pos', 'r') or '\n').split('\n')[1:] if l], said


for n, (name, text) in enumerate(list(SONGS.items()) + list(WRONG.items())):
    text = VOICES + text        # (before the macros: a MUB keeps the # rows a song starts with as its tags)
    joined, places = one_row(text)
    ok, mub, marks, said = run('r%d' % n, text)
    ok1, mub1, marks1, said1 = run('o%d' % n, joined)
    was = lambda r, c: places[r][min(c - 1, len(places[r]) - 1)] if r in places else (r, c)
    rows = text.split('\n')
    note = '%s bytes, %d marks (%d in the macros)' % (len(mub or b''), len(marks), sum(m[2] - 1 < len(rows) and any(a <= m[2] <= p[-1][0] for a, p in places.items()) for m in marks))
    good = ok == ok1 and mub == mub1
    if name in SONGS: good = good and ok and [m[:4] for m in marks] == [m[:2] + was(*m[2:4]) for m in marks1]
    else: good = good and not ok
    # (a mark ends in its row; what it covers starts as on one row)
    for m, x in zip(marks, marks1):
        if m[2] <= len(rows) and m[4] != x[4] and m[3] + m[4] - 1 > len(rows[m[2] - 1]): good = False
    move = lambda s: re.sub(r'row:(\d+) (col(?:umn)?):(\d+)', lambda m: 'row:%d %s:%d' % (was(int(m[1]), int(m[3]))[0], m[2], was(int(m[1]), int(m[3]))[1]), re.sub(r'\] (\d+):(\d+)', lambda m: '] %d:%d' % was(int(m[1]), int(m[2])), s, count=1))
    if said != [move(s) for s in said1]: good = False
    print(('ok   ' if good else 'FAIL ') + name + ', ' + (note if name in SONGS else said[0].strip() if said else 'nothing said'))
    if not good: failed.append(name); print('   ', ok, ok1, mub == mub1, said[:2], said1[:2]); print([(a, b) for a, b in zip(marks, [m[:2] + was(*m[2:4]) + m[4:] for m in marks1]) if a[:4] != b[:4]][:4])
# A macro of more than 1023 bytes, no row of which has as many: as its notes in a repeat.
_, a, marks, said = run('long', VOICES + '#*8{' + '\n'.join('c d e f g a b >c<' for _ in range(120)) + '}\nOP3A @1 v12 o4 l32 *8\n')
_, b, _, _ = run('short', VOICES + 'OP3A @1 v12 o4 l32 [c d e f g a b >c<]120\n')
good = a is not None and a == b and [m[2] for m in marks[::8]] == list(range(8, 128))
print(('ok   ' if good else 'FAIL ') + 'fm, a long one, %d marks' % len(marks), *said)
if not good: failed.append('a long one')
print('failed: ' + ', '.join(failed) if failed else 'all passed')
sys.exit(1 if failed else 0)
