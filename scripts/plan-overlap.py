#!/usr/bin/env python3
"""Usage: plan-overlap.py <plan-dir> <ID> <ID> ...  Exit 1 and list pairs when two cards name the same file or directory in their Files line."""
import re, sys, itertools
d, ids = sys.argv[1], sys.argv[2:]
PRE = {'R/': 'apps/desktop/src/renderer/', 'K/': 'apps/desktop/src/renderer/ui/kit/'}
def norm(x):
    for k, v in PRE.items():
        if x.startswith(k): return v + x[len(k):]
    return x
def files(i):
    for l in open(f'{d}/tasks/{i}.md'):
        if l.startswith('- Files:'):
            l = l.split('Not edited')[0]
            return {norm(x) for x in re.findall(r'`([^`]+)`', l) if x.rstrip('/') != 'apps/desktop/tests/behavior'}
    return set()
fs = {i: files(i) for i in ids}
bad = 0
for a, b in itertools.combinations(ids, 2):
    shared = {x for x in fs[a] for y in fs[b] if x == y or x.startswith(y.rstrip('/') + '/') or y.startswith(x.rstrip('/') + '/')}
    if shared: bad = 1; print(f'{a} / {b} overlap: {sorted(shared)}')
sys.exit(bad)
