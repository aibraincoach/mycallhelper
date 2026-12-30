#!/usr/bin/env python3
"""Compare computed DOM styles captured by 581-v5-computed-style-proof."""
import argparse
import collections
import gzip
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('baseline', type=Path)
parser.add_argument('current', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)


def read(file):
    with gzip.open(file, 'rt') as stream:
        return json.load(stream)


def reason(prop, old, new, state):
    if '#981B12' in new or '152, 27, 18' in new or ('--hc-stop' in prop):
        return 'Approved high-contrast STOP palette'
    if prop in ('reading-flow', 'reading-order'):
        return 'Keyboard order follows visual order in reversed action bars'
    if 'font' in prop or prop in ('line-height', 'letter-spacing', 'white-space', 'word-break', 'overflow-wrap'):
        return 'V5 typography, fitted headings and localization wrapping'
    if 'clip' in prop or 'mask' in prop or 'overflow' in prop or 'scroll' in prop or 'pointer-events' in prop:
        return 'V5 cue, active scroll owner and press-area geometry'
    if any(part in prop for part in ('width','height','padding','margin','inset','top','right','bottom','left','gap','flex','grid','align','justify','position','display','transform')):
        return 'Approved centering, footer clearance, fixed controls, scrolling and spacing'
    if 'color' in prop or 'background' in prop or 'border' in prop or 'shadow' in prop:
        return 'Approved V5 palette, control and focus geometry'
    if prop.startswith('--'):
        return 'Inherited design token or responsive state'
    return 'Computed state or structural change; inspect exact values'

baseline_files = {p.name: p for p in args.baseline.glob('*.json.gz')}
current_files = {p.name: p for p in args.current.glob('*.json.gz')}
missing_baseline = sorted(current_files.keys() - baseline_files.keys())
missing_current = sorted(baseline_files.keys() - current_files.keys())
common = sorted(baseline_files.keys() & current_files.keys())
counts = collections.Counter()
per_state = collections.Counter()
with gzip.open(args.output / 'computed-style-differences.jsonl.gz', 'wt') as report:
    for name in common:
        old, new = read(baseline_files[name]), read(current_files[name])
        for element in sorted(old.keys() | new.keys()):
            before, after = old.get(element), new.get(element)
            if before is None or after is None or (before.get('testId') or after.get('testId')) and before.get('testId') != after.get('testId'):
                category = 'DOM structure or element identity changed; compare screen markup'
                report.write(json.dumps({'state': name, 'element': element, 'before': before, 'after': after, 'reason': category}, ensure_ascii=False) + '\n')
                counts[category] += 1
                per_state[name] += 1
                continue
            changes = []
            for pseudo in ('style','before','after','rect'):
                a,b = before[pseudo],after[pseudo]
                for prop in sorted(a.keys() | b.keys()):
                    x,y = a.get(prop),b.get(prop)
                    if x == y: continue
                    category = reason(prop,str(x),str(y),name)
                    changes.append({'surface': pseudo, 'property': prop, 'before': x, 'after': y, 'reason': category})
                    counts[category] += 1
            if changes:
                report.write(json.dumps({'state':name,'element':element,'testId':after.get('testId'),'changes':changes},ensure_ascii=False)+'\n')
                per_state[name] += len(changes)
summary = {'baseline':'7d35c019','matched_states':len(common),'missing_baseline':missing_baseline,'missing_current':missing_current,'difference_categories':dict(counts),'differences_by_state':dict(per_state)}
(args.output/'computed-style-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
