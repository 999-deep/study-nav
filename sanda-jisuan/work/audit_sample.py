# -*- coding: utf-8 -*-
"""终检独立抽查：固定种子42，分层抽样 9+6+5=20 题"""
import json, random, sys, io

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
BASE = r'D:\Users\王奕博\Desktop\杨超三大计算'

def load(ch):
    d = json.load(open(rf'{BASE}\data\ch{ch}.json', encoding='utf-8'))
    probs = []
    for sec in d['sections']:
        probs.extend(sec['problems'])
    return probs

allp = {}
for ch in (1, 2, 3):
    probs = load(ch)
    allp[ch] = probs
    parts, secs = {}, {}
    for p in probs:
        parts[p['part']] = parts.get(p['part'], 0) + 1
        s = p['id'].split('-')[0]
        secs[s] = secs.get(s, 0) + 1
    print(f'ch{ch}: total={len(probs)} parts={parts}')
    print(f'   sections={dict(sorted(secs.items()))}')

sampled = []
rng = random.Random(42)

for ch, n in ((1, 9), (2, 6), (3, 5)):
    probs = allp[ch]
    by_sec = {}
    for p in probs:
        by_sec.setdefault(p['id'].split('-')[0], []).append(p)
    secs = sorted(by_sec.keys())
    picked = []
    while len(picked) < n:
        progressed = False
        for s in secs:
            if len(picked) >= n:
                break
            taken = {p['id'] for p in picked}
            avail = [p for p in by_sec[s] if p['id'] not in taken]
            if not avail:
                continue
            part_count = {}
            for p in picked:
                part_count[p['part']] = part_count.get(p['part'], 0) + 1
            avail.sort(key=lambda p: (part_count.get(p['part'], 0), rng.random()))
            picked.append(avail[0])
            progressed = True
        if not progressed:
            break
    sampled.extend(picked)

print(f'\nsampled total = {len(sampled)}')
out = []
for p in sampled:
    rec = {k: p.get(k) for k in ('id', 'part', 'no', 'stem', 'answer', 'solution', 'scan_page', 'book_page', 'flag')}
    out.append(rec)
    print(json.dumps(rec, ensure_ascii=False))

json.dump(out, open(rf'{BASE}\work\audit_sample.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nsaved to work\\audit_sample.json')
