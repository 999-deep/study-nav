# -*- coding: utf-8 -*-
import json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
d = json.load(open(r'D:\Users\王奕博\Desktop\杨超三大计算\data\ch1.json', encoding='utf-8'))
for sec in d['sections']:
    if sec['section'] == '1.2':
        for p in sec['problems']:
            if '真题' in p['part'] and '1994' in p['no']:
                print(p['id'], '|', p['stem'][:80])
