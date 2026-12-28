import json

p = r'D:\Users\王奕博\Desktop\杨超三大计算\work\json\sec3-2c.json'
data = json.load(open(p, encoding='utf-8'))
print('problems:', len(data['problems']))
issues = []
DOLLAR = '$'
for pr in data['problems']:
    pid = pr['id']
    for field in ('stem', 'solution', 'answer'):
        s = pr[field]
        if s.count(DOLLAR) % 2 != 0:
            issues.append((pid, field, 'odd dollar count: %d' % s.count(DOLLAR)))
        if s.count('{') != s.count('}'):
            issues.append((pid, field, 'brace mismatch %d/%d' % (s.count('{'), s.count('}'))))
        import re as _re
        for m in _re.finditer(r'\\n(?![a-zA-Z])', s):
            issues.append((pid, field, 'literal backslash-n near: ...%s...' % s[max(0, m.start() - 20):m.end() + 20]))
        if '\n' in s:
            issues.append((pid, field, 'real newline'))
        for ch in ['\u2018', '\u2019', '\u201c', '\u201d', '\uff07', '\uff02']:
            if ch in s:
                issues.append((pid, field, 'smart quote ' + repr(ch)))

nos = [pr['no'] for pr in data['problems'] if pr['part'] == '强化篇']
exp = [str(i) for i in range(61, 108)]
if nos != exp:
    issues.append(('IDs', '强化篇', 'sequence mismatch: ' + str(nos)))
zh = [pr['no'] for pr in data['problems'] if pr['part'] == '真题自测']
exp2 = ['1989', '1992-1', '1995-1', '1997', '1995-2', '2004', '1992-2', '1998', '1996', '1993', '2001', '2002', '2003', '2006']
if zh != exp2:
    issues.append(('IDs', '真题自测', 'order mismatch: ' + str(zh)))

for pr in data['problems']:
    bp = int(pr['book_page']); sp = int(pr['scan_page'])
    if sp - bp != 6:
        issues.append((pr['id'], 'pages', 'scan-book offset %d' % (sp - bp)))

print('issues found:', len(issues))
for i in issues:
    print(i)
