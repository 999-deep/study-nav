import io
import re

p = r"D:\Users\王奕博\Desktop\杨超三大计算\work\json\sec2-5.json"
s = io.open(p, encoding="utf-8").read()

# find single backslash followed by apostrophe (invalid JSON escape),
# not part of a double backslash
pat = re.compile(r"(?<!\\)\\'")
hits = pat.findall(s)
print("bad escapes:", len(hits))
for m in pat.finditer(s):
    i = m.start()
    print(repr(s[i - 40 : i + 12]))
s2 = pat.sub("'", s)
io.open(p, "w", encoding="utf-8").write(s2)

import json

d = json.load(io.open(p, encoding="utf-8"))
ps = d["problems"]
print("valid JSON, problems:", len(ps))
import collections

print(dict(collections.Counter(x["part"] for x in ps)))
print("ids ok:", all(x["id"].startswith("2.5-") for x in ps))
print("flags non-null:", [x["id"] for x in ps if x["flag"]])
print("images non-null:", [x["id"] for x in ps if x["image_region"]])
print("literal newline in strings:", any("\n" in v for x in ps for v in x.values() if isinstance(v, str)))
