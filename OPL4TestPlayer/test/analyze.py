"""Summarises batch.py results.  python analyze.py results.jsonl"""
import json, sys, statistics as st, collections
rows = [json.loads(l) for l in open(sys.argv[1])]
L = [r for r in rows if 'ok' in r['ld']]
print(len(rows), 'songs;', sum(1 for r in rows if 'error' in r['ld']), 'errors')
print('writes same as the reader:', collections.Counter(r['ld']['ok'] for r in L))
print('writes while busy (BUSY):', sum(r['ld']['viol'] for r in L), '| with the LD wait, writes during LD:', sum(r['ld']['ldviol'] for r in L))
print('without the LD wait: songs that write during LD', sum(1 for r in rows if r['nold'].get('ldviol')), 'writes', sum(r['nold'].get('ldviol', 0) for r in rows))
MHz = 3.579545
def show(key, title):
    print('\n==', title)
    pct = [r[key]['worst'][0] / r[key]['worst'][2] * 100 for r in rows if r[key].get('worst')]
    q = sorted(pct)
    print('worst tick, %% of one timer period: median %.1f, 90%% %.1f, 99%% %.1f, max %.1f' % (st.median(q), q[int(.9 * len(q))], q[int(.99 * len(q))], q[-1]))
    for lim in (25, 50, 75, 100):
        print('  songs whose worst tick is over %d%%: %d' % (lim, sum(1 for x in q if x > lim)))
    us = sorted(r[key]['worst'][0] / MHz / 1000 for r in rows if r[key].get('worst'))
    print('worst tick in ms: median %.2f, max %.2f' % (st.median(us), us[-1]))
    mean = sorted(r[key]['mean'] * 100 for r in rows if r[key].get('worst'))
    print('average CPU share over the song: median %.2f%%, max %.2f%%' % (st.median(mean), mean[-1]))
    if all('cpuT' in r[key] for r in rows if r[key].get('worst')):
        R = [r[key] for r in rows if r[key].get('worst')]
        print('all songs: player CPU %.1f s over %.2f hours of music (ticks after tick 0); mapper writes %d'
              % (sum(x['cpuT'] for x in R) / MHz / 1e6, sum(x['lenT'] for x in R) / MHz / 1e6 / 3600, sum(x['maps'] for x in R)))
    print('songs with ticks over one timer period:', sum(1 for r in rows if r[key].get('over1')), ' ticks:', sum(r[key].get('over1', 0) for r in rows))
    print('songs with ticks over half a period:', sum(1 for r in rows if r[key].get('over50')))
    fst = sorted(r[key]['first'] / MHz / 1000 for r in rows if 'first' in r[key])
    print('first tick (chip setup, before the timer): median %.1f ms, max %.1f ms' % (st.median(fst), fst[-1]))
    top = sorted((r for r in rows if r[key].get('worst')), key=lambda r: -r[key]['worst'][0] / r[key]['worst'][2])[:12]
    print('heaviest songs (worst tick: T-states, period, %, T, D, FM writes, wave writes, PSG, SCC, wave numbers):')
    for r in top:
        w = r[key]['worst']; print('  %5.1f%%  %6d / %6d T  T=%d D=%d  FM %d wave %d PSG %d SCC %d wn %d  %s' % (100 * w[0] / w[2], w[0], w[2], w[3], w[4], w[5], w[6], w[7], w[8], w[9], r['f']))
show('ld', 'player that waits for LD after a wave number')
show('nold', 'player without the LD wait')
