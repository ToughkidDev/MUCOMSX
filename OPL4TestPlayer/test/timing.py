"""Tick times of an msPs stream on an OPL4 whose timer 1 takes a new value at its next overflow
(openMSX EmuTimer), against the times the format means (F4h: from the next tick on).
  python timing.py FOLDER  -> per song: worst single-tick error (ms), worst drift (ms),
                              F4h count, path. PASSES=n (default 2) plays a repeating song n times.
The player is player.asm's rule: tick 0 before the timer runs, then the host loads the header's T
and starts the timer; F4h writes T to FM 02h at once and sets D for the next tick; an F6h value is
written at the interrupt just before the next tick (with D = 1 right after the tick, and after the
timer starts for tick 0's); a write group to FM 02h (0100 files) is written at once.
The player's own time is left out: its writes land right after each interrupt, well before the next."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import msps
U = 2736 / 33868800 * 1000          # ms a timer step
SEG = 16384


def events(d, h, passes):
    s = d[h['stream']:h['stream'] + h['stream_size']]
    pos = 0; tick = 0; ev = []; stack = []; n = 0
    while True:
        c = s[pos]
        if c < 0xE0:
            k = (c & 15) + 1
            for i in range(k):
                if c >> 4 == 0 and s[pos + 1 + 2 * i] == 2: ev.append((tick, 'r', s[pos + 2 + 2 * i], 0))
            pos += 1 + 2 * k
        elif c <= 0xF0:
            if c == 0xF0: tick += s[pos + 1] + 1; pos += 2
            else: tick += c - 0xDF; pos += 1
            while stack:
                stack[-1][1] -= 1
                if stack[-1][1]: break
                pos = stack.pop()[0]
        elif c == 0xF1: stack.append([pos + 5, s[pos + 4] + 1]); pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
        elif c == 0xF2:
            n += 1
            if n >= passes: return ev, tick
            pos = s[pos + 1] * SEG + s[pos + 2] + 256 * s[pos + 3]
        elif c == 0xF3: return ev, tick
        elif c == 0xF4: ev.append((tick, 't', s[pos + 1], s[pos + 2])); pos += 3
        elif c == 0xF5: pos = (pos // SEG + 1) * SEG
        elif c == 0xF6: ev.append((tick, 'n', s[pos + 1], 0)); pos += 2
        else: raise SystemExit('bad command %02x' % c)


def song(path):
    d, h = msps.read(path)
    ev, end = events(d, h, int(os.environ.get('PASSES', '2')) if h['flags'] & 1 else 1)
    by = {}
    for e in ev: by.setdefault(e[0], []).append(e)
    # ideal: the interval to tick m+1 = (256 - T) * D * U with T, D after tick m's F4h (header before).
    ideal = [0.0]; x = 0.0; cT, cD = h['timer'], h['div']
    for e in by.get(0, []):
        if e[1] == 't': cD = e[3]          # tick 0's F4h: D; its T is the header's (the timer starts after it)
    for k in range(1, end + 1):
        x += (256 - cT) * cD * U; ideal.append(x)
        for e in by.get(k, []):
            if e[1] == 't': cT, cD = e[2], e[3]
    # the player and the chip
    state = dict(pre=h['timer'], div=h['div'], pend=None)
    def play_tick(k):
        for e in by.get(k, []):
            if e[1] == 't': state['pre'], state['div'] = e[2], e[3]
            elif e[1] == 'r': state['pre'] = e[2]
            else: state['pend'] = e[2]
    def wpend():
        if state['pend'] is not None: state['pre'] = state['pend']; state['pend'] = None
    play_tick(0)
    state['pre'] = h['timer']; run = h['timer']        # the host loads the header's T and starts the timer
    dcount = state['div']
    if dcount == 1: wpend()                             # start
    t = 0.0; tick = 0; act = [0.0]
    while tick < end:
        t += (256 - run) * U; run = state['pre']       # an overflow: the next interval takes the value written by now
        dcount -= 1
        if dcount == 0:
            tick += 1; act.append(t); play_tick(tick); dcount = state['div']
            if dcount == 1: wpend()
        elif dcount == 1: wpend()
    n = min(len(act), len(ideal))
    one = max((abs((act[i] - act[i - 1]) - (ideal[i] - ideal[i - 1])) for i in range(1, n)), default=0)
    drift = max((abs(act[i] - ideal[i]) for i in range(n)), default=0)
    return one, drift, sum(1 for e in ev if e[1] == 't')


if __name__ == '__main__':
    root = sys.argv[1]; res = []
    for dp, _, fs in os.walk(root):
        for f in fs:
            if f.endswith('.mub'): res.append((os.path.relpath(os.path.join(dp, f), root),) + song(os.path.join(dp, f)))
    res.sort()
    for r in res: print('%.3f\t%.3f\t%d\t%s' % (r[1], r[2], r[3], r[0]))
