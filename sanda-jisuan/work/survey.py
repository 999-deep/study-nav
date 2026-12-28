# -*- coding: utf-8 -*-
"""摸底脚本：统计 PDF 页数、检查文本层、导出页面预览信息"""
import os, sys, json
import fitz

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

pdfs = [f for f in os.listdir(BASE) if f.lower().endswith(".pdf")]
result = {}
for f in pdfs:
    path = os.path.join(BASE, f)
    doc = fitz.open(path)
    n = doc.page_count
    txt = ""
    for i in range(min(5, n)):
        txt += doc[i].get_text()
    # 检查多几页的文本
    txt_mid = ""
    for i in range(min(20, n) // 2, min(21, n)):
        txt_mid += doc[i].get_text()
    result[f] = {"pages": n, "text_first5_len": len(txt), "text_mid_len": len(txt_mid),
                 "sample": txt[:200]}
    print(f"FILE: {f}")
    print(f"  pages={n}  text_first5_len={len(txt)}  text_mid_len={len(txt_mid)}")
    if txt.strip():
        print(f"  sample={txt[:150]!r}")
    doc.close()

with open(os.path.join(BASE, "work", "survey.json"), "w", encoding="utf-8") as fp:
    json.dump(result, fp, ensure_ascii=False, indent=2)
print("survey.json written")
