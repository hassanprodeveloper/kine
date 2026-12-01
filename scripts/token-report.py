#!/usr/bin/env python3
"""Token usage of this project's Claude Code sessions, per role.

Usage: python3 -I scripts/token-report.py [--since YYYY-MM-DD] [--dir <transcripts dir>]

Reads the local transcripts (~/.claude/projects/<repo path slug>/, main sessions and
subagents), counts each API response once, and prints input tokens (input + cache read +
cache write), output tokens and average context per call, grouped by role. The role is
the first word of the subagent's description ("Build", "Verify", "Review", ...), with
"(retry)" for attempts 2+ and fixes; main sessions are "MAIN". Baseline: DL-65,
docs/process/workflow-review-2026-12.md §1.
"""
import argparse, collections, glob, json, os, re

ap = argparse.ArgumentParser()
ap.add_argument('--since', help='only API calls at or after this UTC time (YYYY-MM-DD or YYYY-MM-DDTHH:MM)')
ap.add_argument('--dir', help='transcripts directory')
a = ap.parse_args()
repo = os.path.realpath(os.path.join(os.path.dirname(__file__), '..'))
repo = repo.split('/.worktrees/')[0].split('/.claude/worktrees/')[0]
d = a.dir or os.path.expanduser('~/.claude/projects/' + re.sub(r'[^A-Za-z0-9]', '-', repo))
if not os.path.isdir(d):
    raise SystemExit(f'no transcripts at {d}')


def role(path):
    meta = path[:-6] + '.meta.json'
    if not os.path.exists(meta):
        return 'MAIN', ''
    desc = json.load(open(meta)).get('description', '') or '?'
    r = desc.split()[0]
    if re.search(r'attempt [2-9]|re-verify|^fix', desc, re.I):
        r += ' (retry)'
    return r, desc


rows = collections.defaultdict(lambda: {'agents': 0, 'in': 0, 'out': 0, 'calls': 0})
for p in glob.glob(os.path.join(d, '*.jsonl')) + glob.glob(os.path.join(d, '*', 'subagents', '*.jsonl')):
    r, _ = role(p)
    seen, used = set(), False
    for line in open(p, errors='ignore'):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if a.since and (e.get('timestamp') or '') < a.since:
            continue
        m = e.get('message')
        u = m.get('usage') if isinstance(m, dict) else None
        if not u or m.get('id') in seen:
            continue
        seen.add(m.get('id'))
        used = True
        x = rows[r]
        x['in'] += u.get('input_tokens', 0) + u.get('cache_read_input_tokens', 0) + u.get('cache_creation_input_tokens', 0)
        x['out'] += u.get('output_tokens', 0)
        x['calls'] += 1
    if used:
        rows[r]['agents'] += 1

tin = sum(x['in'] for x in rows.values())
print(f"{'role':18} {'agents':>6} {'input':>9} {'per agent':>10} {'avg ctx':>8} {'output':>8}")
for r, x in sorted(rows.items(), key=lambda kv: -kv[1]['in']):
    print(f"{r:18} {x['agents']:6} {x['in']/1e6:8.1f}M {x['in']/max(x['agents'],1)/1e6:9.1f}M "
          f"{x['in']/max(x['calls'],1)/1e3:7.0f}k {x['out']/1e3:7.0f}k")
print(f"{'total':18} {sum(x['agents'] for x in rows.values()):6} {tin/1e6:8.1f}M")
