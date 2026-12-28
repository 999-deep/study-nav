# -*- coding: utf-8 -*-
import os, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
BASE = r'D:\Users\王奕博\Desktop\杨超三大计算\work\pages'
tb = [12,13,27,30,42,49,61,67,72,76,83,92,96,106,114,136,143,166,170,171]
ans = [8,9,23,26,38,45,57,63,68,72,79,88,92,102,110,132,139,162,166,167]
missing = []
for n in tb:
    p = os.path.join(BASE, 'textbook', f'p{n:03d}.jpg')
    if not os.path.isfile(p):
        missing.append(p)
for n in ans:
    p = os.path.join(BASE, 'answers', f'p{n:03d}.jpg')
    if not os.path.isfile(p):
        missing.append(p)
print('missing:', missing if missing else 'NONE — all 40 exist')
import glob
print('textbook imgs:', len(glob.glob(os.path.join(BASE,'textbook','*.jpg'))))
print('answers imgs:', len(glob.glob(os.path.join(BASE,'answers','*.jpg'))))
