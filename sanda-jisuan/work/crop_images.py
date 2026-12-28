# -*- coding: utf-8 -*-
"""用 Pillow 裁剪图形题配图（按 [left,top,right,bottom] 页面比例），输出 docs/images/*.jpg"""
import sys, json, os
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APAGES = os.path.join(BASE, "work", "pages", "answers")
OUT = os.path.join(BASE, "docs", "images")
os.makedirs(OUT, exist_ok=True)

cache = {}
def get_page(n):
    if n not in cache:
        cache[n] = Image.open(os.path.join(APAGES, f"p{n:03d}.jpg")).convert("RGB")
    return cache[n]

for ch in (1, 2, 3):
    d = json.load(open(os.path.join(BASE, "data", f"ch{ch}.json"), encoding="utf-8"))
    for s in d["sections"]:
        for p in s["problems"]:
            img = p.get("image")
            if not img:
                continue
            page = get_page(img["scan_page"])
            W, H = page.size
            l, t, r, b = img["region"]
            pad_x = (r - l) * W * 0.08
            pad_y = (b - t) * H * 0.08
            box = (max(0, int(l * W - pad_x)), max(0, int(t * H - pad_y)),
                   min(W, int(r * W + pad_x)), min(H, int(b * H + pad_y)))
            crop = page.crop(box)
            # 放大到宽 ~600px 便于手机查看
            if crop.width < 600:
                scale = 600 / crop.width
                crop = crop.resize((600, int(crop.height * scale)), Image.LANCZOS)
            out = os.path.join(OUT, f"{p['id'].replace('.', '-')}.jpg")
            slug = p["id"].replace(".", "-").replace("基础", "jc").replace("强化", "qh").replace("真题", "zt")
            out = os.path.join(OUT, f"{slug}.jpg")
            crop.save(out, quality=92)
            print(f"{p['id']}: page p{img['scan_page']:03d} size={W}x{H} box={box} -> {crop.size[0]}x{crop.size[1]} {os.path.getsize(out)//1024}KB")
print("DONE")
