"""Runs sim.py on every .mub under a folder, both player variants, 4 at a time.

  python batch.py MUB_FOLDER results.jsonl
One JSON line per song: {"f": path, "ld": {...}, "nold": {...}} (analyze.py reads it).
"""
import sys, os, json, multiprocessing as mp
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim

ROOT = None


def one(rel):
    out = {'f': rel}
    for key, ld in (('ld', True), ('nold', False)):
        try:
            r = sim.run(os.path.join(ROOT, rel), ldwait=ld, verify=True)
        except Exception as e:
            out[key] = {'error': repr(e)}; continue
        ts = r['ticks']
        wi = max(range(len(ts)), key=lambda i: ts[i][0] / ts[i][2]) if ts else None
        out[key] = dict(ok=r['ok'], viol=r['viol'], ldviol=r['ldviol'], first=round(r['first']), n=len(ts), flags=r['flags'],
                        maps=r['maps'], cpuT=sum(x[0] for x in ts), lenT=sum(x[1] for x in ts),
                        worst=[round(x, 1) if isinstance(x, float) else x for x in ts[wi]] if ts else None,
                        mean=sum(x[0] for x in ts) / sum(x[1] for x in ts) if ts else 0,
                        over1=sum(1 for x in ts if x[0] > x[2]), over50=sum(1 for x in ts if x[0] > 0.5 * x[2]),
                        p99=sorted(x[0] / x[2] for x in ts)[int(0.99 * (len(ts) - 1))] if ts else 0)
    return out


def init(root):
    global ROOT
    ROOT = root


if __name__ == '__main__':
    root, dest = sys.argv[1], sys.argv[2]
    files = sorted(os.path.relpath(os.path.join(r, f), root) for r, _, fs in os.walk(root) for f in fs if f.lower().endswith('.mub'))
    with mp.Pool(4, initializer=init, initargs=(root,)) as p, open(dest, 'w') as o:
        for i, r in enumerate(p.imap_unordered(one, files, chunksize=4)):
            o.write(json.dumps(r, ensure_ascii=False) + '\n'); o.flush()
            if (i + 1) % 100 == 0: print(i + 1, 'of', len(files), flush=True)
