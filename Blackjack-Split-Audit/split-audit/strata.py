"""Separate original chart paths from forced splits. Run from project root."""
from pathlib import Path
import json, collections
root=Path('split-audit/output')
opening=set()
with (root/'openings.csv').open() as source:
    for line in source:
        v=line.rstrip().split(',')
        if v[8]=='0' and v[11]=='split':
            opening.add(tuple(v[:8]))
counts=collections.Counter()
previous=set()
with (root/'redrawn-pairs.csv').open() as source:
    next(source)
    for line in source:
        v=line.rstrip().split(',')
        k=tuple(v[:8])
        d,h,p,u,das,db,cap,rsa=k
        if v[9]=='2' and v[11]=='split':
            previous.add((k,v[10]))
        on=k in opening and (v[9]=='2' or any((k,x) in previous for x in v[10]))
        for tag,valid in [('all',True),('default',d=='6' and h=='S17' and das=='1' and db=='any' and cap=='4' and rsa=='0')]:
            if not valid: continue
            name=tag+('_on' if on else '_off')+('_open' if v[17] else '_capped')
            counts[name]+=1
            if float(v[13])>1e-10:
                counts[name+'_diff']+=1
                if (v[11]=='split') != (v[12]=='split'):
                    counts[name+'_split_diff']+=1
print(counts)
(root/'strata.json').write_text(json.dumps(counts,indent=2)+'\n')
