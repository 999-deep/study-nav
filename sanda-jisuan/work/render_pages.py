# -*- coding: utf-8 -*-
"""渲染 PDF 全部页面为 JPEG 图片，供视觉转录使用。原始 PDF 只读不动。"""
import os, sys
import pymupdf

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(BASE, "work")

PDFS = {
    "textbook": "25杨超《三大计算》【微信公众号：再来一杯柠檬水】.pdf",
    "answers": "25杨超《三大计算》参考答案【微信公众号：再来一杯柠檬水】.pdf",
}

for key, fname in PDFS.items():
    outdir = os.path.join(WORK, "pages", key)
    os.makedirs(outdir, exist_ok=True)
    doc = pymupdf.open(os.path.join(BASE, fname))
    n = doc.page_count
    for i in range(n):
        out = os.path.join(outdir, f"p{i+1:03d}.jpg")
        if os.path.exists(out):
            continue
        page = doc[i]
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2.2, 2.2))  # ~158 dpi
        pix.save(out, jpg_quality=88)
    sizes = [os.path.getsize(os.path.join(outdir, f)) for f in os.listdir(outdir)]
    print(f"{key}: {n} pages rendered, avg {sum(sizes)//len(sizes)//1024}KB, max {max(sizes)//1024}KB")
    doc.close()
print("DONE")
