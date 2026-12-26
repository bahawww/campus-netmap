#!/usr/bin/env python3
"""check.py OUTDIR [prefix ...] [--vs OTHERDIR] [-v]

Reads OUTDIR/report.json (from shoot.mjs) and prints defect counts per category per key.
OK-TRUNC / OK-CLAMP are allowlisted (title attribute or [data-trunc-ok]) and never fail.
Exit 1 when any non-allowlisted defect (or page error) remains for keys matching the prefixes.
--vs OTHERDIR also prints per-category totals of both dirs over the keys they share (like for like),
  and with -d lists, per shared key, defect lines that are NEW versus OTHERDIR (numbers stripped).
-v prints every defect line of failing keys.
"""
import json
import re
import sys
from collections import Counter

CATS = ['TRUNC', 'CLIPX', 'CUT', 'SPILL', 'OVERLAP', 'OFFSCREEN', 'HSCROLL', 'CLAMP', 'TABFIT']


def load(outdir, prefixes):
    rep = json.load(open(f'{outdir}/report.json'))['report']
    return {k: v for k, v in rep.items() if not prefixes or any(k.startswith(p) for p in prefixes)}


def cat(line):
    return line.split()[0]


def totals(rep):
    t = Counter()
    for k, v in rep.items():
        if k.startswith('errors.'):
            t['ERR'] += len(v)
        else:
            t.update(cat(x) for x in v)
    return t


def fmt(t):
    keys = CATS + ['OK-TRUNC', 'OK-CLAMP', 'ERR'] + sorted(set(t) - set(CATS) - {'OK-TRUNC', 'OK-CLAMP', 'ERR'})
    return ' '.join(f'{k}={t[k]}' for k in keys if t[k] or k in CATS)


def main(argv):
    args, vs, verbose, diff = [], None, False, False
    it = iter(argv)
    for a in it:
        if a == '--vs':
            vs = next(it)
        elif a == '-v':
            verbose = True
        elif a == '-d':
            diff = True
        else:
            args.append(a)
    if not args:
        print(__doc__)
        return 2
    outdir, prefixes = args[0], args[1:]
    rep = load(outdir, prefixes)
    bad = 0
    for k, v in rep.items():
        if k.startswith('errors.'):
            if v:
                bad += len(v)
                print(f'{k}: ERR={len(v)}')
                for x in v:
                    print('   ', x)
            continue
        c = Counter(cat(x) for x in v)
        fail = sum(n for c_, n in c.items() if not c_.startswith('OK-'))
        bad += fail
        if c:
            print(f'{"FAIL" if fail else "ok  "} {k}: ' + ' '.join(f'{a}={n}' for a, n in sorted(c.items())))
            if verbose and fail:
                for x in v:
                    if not x.startswith('OK-'):
                        print('   ', x)
    print(f'TOTAL {outdir}: {fmt(totals(rep))}')
    if vs:
        other = load(vs, prefixes)
        shared = [k for k in rep if k in other and not k.startswith('errors.')]
        print(f'LIKE-FOR-LIKE over {len(shared)} shared keys:')
        print(f'  {outdir}: {fmt(totals({k: rep[k] for k in shared}))}')
        print(f'  {vs}: {fmt(totals({k: other[k] for k in shared}))}')
        if diff:
            norm = lambda x: re.sub(r'\d+', '#', x)
            for k in shared:
                old = {norm(x) for x in other[k]}
                new = [x for x in rep[k] if not x.startswith('OK-') and norm(x) not in old]
                for x in new:
                    print(f'NEW {k}: {x}')
    print('RESULT', 'FAIL' if bad else 'PASS', f'({bad} non-allowlisted)')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
