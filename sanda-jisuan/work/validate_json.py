# -*- coding: utf-8 -*-
"""校验 work/json/*.json 的合法性与 schema 结构"""
import os, sys, json, re

sys.stdout.reconfigure(encoding="utf-8")
JDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "json")
ok = True
for f in sorted(os.listdir(JDIR)):
    if not f.endswith(".json"):
        continue
    p = os.path.join(JDIR, f)
    try:
        d = json.load(open(p, encoding="utf-8"))
    except Exception as e:
        print(f"[FAIL] {f}: {e}")
        ok = False
        continue
    probs = d.get("problems", [])
    required = {"id", "part", "no", "stem", "book_page", "scan_page", "solution", "answer"}
    missing_fields, empty_stem, bad_id = [], [], []
    ids = set()
    for pr in probs:
        mf = required - set(pr.keys())
        if mf:
            missing_fields.append(f"{pr.get('id','?')}:{mf}")
        if not pr.get("stem", "").strip():
            empty_stem.append(pr.get("id"))
        if pr.get("id") in ids:
            bad_id.append(pr["id"])
        ids.add(pr.get("id"))
        # LaTeX 定界符奇偶检查
        for k in ("stem", "solution", "answer"):
            t = pr.get(k) or ""
            if t.count("$") % 2:
                print(f"[WARN] {f} {pr.get('id')} {k}: $ 个数为奇数")
    status = "OK" if not (missing_fields or empty_stem or bad_id) else "ISSUES"
    print(f"[{status}] {f}: section={d.get('section')} problems={len(probs)}")
    for m in missing_fields:
        print(f"   missing fields: {m}")
    if empty_stem:
        print(f"   empty stem: {empty_stem}")
    if bad_id:
        print(f"   duplicate id: {bad_id}")
    if status != "OK":
        ok = False
print("ALL-OK" if ok else "HAS-ISSUES")
