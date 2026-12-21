"""The frame load: the largest share of any 1/59.94 s interval the player spends.

A tick's work runs as one burst from the tick's start (cost T from its start). A video frame can
begin anywhere against the ticks, so the load is the most player time that falls inside any
interval of one frame's length. (Averaging a heavy tick over a tick longer than a frame, or with
its neighbours, hides the burst a game's frame really loses.)"""
import bisect

def busiest(cost, dur, fr, first=0):
    """cost[i], dur[i]: tick i's work and length (same unit as fr). -> (share, index of the tick
    the busiest interval starts or ends at). Ticks before first are left out."""
    starts = []; t = 0.0
    for d in dur: starts.append(t); t += d
    ends = [s + c for s, c in zip(starts, cost)]
    n = len(cost)
    def busy(w0, w1):
        i = max(first, bisect.bisect_right(ends, w0)); tot = 0.0
        while i < n and starts[i] < w1:
            if i >= first: tot += min(ends[i], w1) - max(starts[i], w0)
            i += 1
        return tot
    best = 0.0; at = first
    for i in range(first, n):
        b = max(busy(starts[i], starts[i] + fr), busy(ends[i] - fr, ends[i]))
        if b > best: best = b; at = i
    return best / fr, at

def around(cost, starts, i, fr):
    """The busiest frame-long interval that holds tick i's work (cost, starts: lists; for moving
    writes tick by tick: starts fixed, costs changing)."""
    n = len(cost); best = 0.0
    def busy(w0, w1):
        tot = 0.0; j = bisect.bisect_left(starts, w0 - fr) if w0 > fr else 0
        while j < n and starts[j] < w1:
            tot += max(0.0, min(starts[j] + cost[j], w1) - max(starts[j], w0)); j += 1
        return tot
    s, e = starts[i], starts[i] + cost[i]
    j = bisect.bisect_left(starts, s - fr)
    while j < n and starts[j] <= s:                       # intervals beginning at an earlier burst
        if starts[j] + fr > s: best = max(best, busy(starts[j], starts[j] + fr))
        j += 1
    best = max(best, busy(e - fr, e))                     # and the one ending with this burst
    return best / fr
