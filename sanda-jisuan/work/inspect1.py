# -*- coding: utf-8 -*-
import json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
BASE = r'D:\Users\王奕博\Desktop\杨超三大计算'
d = json.load(open(BASE + r'\data\ch1.json', encoding='utf-8'))
print('chapters:', d['chapters'])
secs = d['sections']
print(type(secs).__name__, len(secs))
s0 = secs[0]
print('sec keys:', list(s0.keys()))
for k, v in s0.items():
    if k != 'problems':
        print(' ', k, '=', v)
probs = s0['problems']
print('n probs sec0:', len(probs))
print(json.dumps(probs[0], ensure_ascii=False)[:800])
