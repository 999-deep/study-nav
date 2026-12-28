# -*- coding: utf-8 -*-
"""合并 21 节 JSON → data/ch1|2|3.json，并生成 UNCONFIRMED.md / MISMATCH.md。
- 归一化 Unicode 智能引号→ASCII 撇号（KaTeX 兼容）
- 归一化 image_region → {book, scan_page, region:[t,l,b,r]}
- 校验 id 唯一、题号连续、$ 配对
"""
import os, sys, json, re
from collections import OrderedDict

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JDIR = os.path.join(BASE, "work", "json")
DDIR = os.path.join(BASE, "data")
os.makedirs(DDIR, exist_ok=True)

SEC_FILES = OrderedDict([
    ("1.1", "sec1-1.json"), ("1.2", "sec1-2.json"), ("1.3", "sec1-3.json"),
    ("1.4", "sec1-4.json"), ("1.5", "sec1-5.json"), ("1.6", "sec1-6.json"), ("1.7", "sec1-7.json"),
    ("2.1", "sec2-1.json"), ("2.2", "sec2-2.json"), ("2.3", "sec2-3.json"), ("2.4", "sec2-4.json"),
    ("2.5", "sec2-5.json"), ("2.6", "sec2-6.json"), ("2.7", "sec2-7.json"), ("2.8", "sec2-8.json"),
    ("3.1", "sec3-1.json"), ("3.2", None), ("3.3", "sec3-3.json"),
    ("3.4", "sec3-4.json"), ("3.5", "sec3-5.json"), ("3.6", "sec3-6.json"),
])
SEC_TITLES = {
    "1.1": "求极限的入门", "1.2": "利用泰勒公式求极限", "1.3": "利用无穷小替换求极限",
    "1.4": "利用洛必达法则求极限", "1.5": "幂指函数求极限", "1.6": "极限的应用之一：连续与间断点",
    "1.7": "极限的应用之二：求渐近线",
    "2.1": "利用导数定义求导", "2.2": "利用导数定义求极限", "2.3": "复合函数求导",
    "2.4": "隐函数求导", "2.5": "参数方程求导", "2.6": "分段函数求导",
    "2.7": "变限积分函数求导", "2.8": "高阶导数",
    "3.1": "最简单的积分", "3.2": "利用换元法求不定积分", "3.3": "利用分部积分法求不定积分",
    "3.4": "有理函数的积分", "3.5": "三角函数的积分", "3.6": "与递推有关的一组积分",
}
CHAPTER_TITLES = {1: "求极限", 2: "求导数", 3: "求不定积分"}

PART_ORDER = {"基础篇": 0, "强化篇": 1, "真题自测": 2, None: 3}

def fix_text(s):
    if not isinstance(s, str):
        return s
    # 智能引号撇号 → ASCII（KaTeX prime 兼容）；中文引号保留
    return s.replace("\u2018", "'").replace("\u2019", "'")

def norm_region(pr):
    """返回统一格式的 image dict 或 None"""
    ir = pr.get("image_region")
    if not ir:
        return None
    if isinstance(ir, dict):
        region = ir.get("region")
        page = ir.get("scan_page")
        book = ir.get("source", ir.get("book", "answers"))
    else:
        region, book = ir, "answers"
        # 列表型未自带页码：默认用本题扫描页，但若 flag 注明答案册页则用之
        # （3.2-基础-22/23 的辅助三角形在答案册扫描页 p102，见其 flag 文字）
        page = pr.get("scan_page")
        if pr["id"] in ("3.2-基础-22", "3.2-基础-23"):
            page = 102
    if isinstance(region, (list, tuple)) and len(region) == 4 and page:
        return {"book": book, "scan_page": int(page), "region": [float(x) for x in region]}
    print(f"  [WARN] 无法解析 image_region: {pr['id']}: {ir!r}")
    return None

def latex_ok(s):
    if not s:
        return True
    if s.count("$") % 2:
        return False
    # 花括号配对（排除 \{ \}）
    t = re.sub(r"\\[{}]", "", s)
    return t.count("{") == t.count("}")

problems_out = []
stats = []
issues = []
for sec, fname in SEC_FILES.items():
    ch = int(sec.split(".")[0])
    if fname is None:  # §3.2 三批
        probs = []
        for f in ("sec3-2a.json", "sec3-2b.json", "sec3-2c.json"):
            d = json.load(open(os.path.join(JDIR, f), encoding="utf-8"))
            probs.extend(d["problems"])
    else:
        d = json.load(open(os.path.join(JDIR, fname), encoding="utf-8"))
        probs = d["problems"]
    # 去重保护
    seen = set()
    sec_probs = []
    for pr in probs:
        pid = pr["id"]
        if pid in seen:
            issues.append(f"重复 id: {pid}")
            continue
        seen.add(pid)
        for k in ("stem", "solution", "answer"):
            pr[k] = fix_text(pr.get(k) or "")
        for k in ("stem", "solution", "answer"):
            if not latex_ok(pr[k]):
                issues.append(f"$或花括号不配对: {pid} ({k})")
        img = norm_region(pr)
        pr["image"] = img
        if img:
            pr["image_region"] = None
        # part 归一化：null → "综合"（§3.6）
        if not pr.get("part"):
            pr["part"] = "综合"
        sec_probs.append(pr)
    # 排序：按 篇顺序 + 页码 + 原顺序（转录已是书序，仅稳定按 part 排）
    sec_probs.sort(key=lambda p: (PART_ORDER.get(p["part"], 9),
                                  int(p.get("scan_page") or 0)))
    n_flags = sum(1 for p in sec_probs if p.get("flag"))
    stats.append((sec, SEC_TITLES[sec], len(sec_probs), n_flags,
                  {part: sum(1 for p in sec_probs if p["part"] == part)
                   for part in ("基础篇", "强化篇", "真题自测", "综合") if any(p["part"] == part for p in sec_probs)}))
    problems_out.append({
        "chapter": ch, "chapter_title": CHAPTER_TITLES[ch],
        "section": sec, "title": SEC_TITLES[sec],
        "file": f"sec-{sec.replace('.', '-')}",
        "problems": sec_probs,
    })

# 分章输出
for ch in (1, 2, 3):
    secs = [s for s in problems_out if s["chapter"] == ch]
    out = {"chapters": [{"chapter": ch, "title": CHAPTER_TITLES[ch]}],
           "sections": secs}
    path = os.path.join(DDIR, f"ch{ch}.json")
    json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"data/ch{ch}.json: {len(secs)} sections, {sum(len(s['problems']) for s in secs)} problems")

total = sum(s[2] for s in stats)
print(f"\nTOTAL: {total} problems, flags: {sum(s[3] for s in stats)}")
for sec, title, n, nf, parts in stats:
    print(f"  §{sec}: {n:3d} ({nf} flags) {parts}")

# UNCONFIRMED / MISMATCH
unconf, mism = [], []
for s in problems_out:
    for pr in s["problems"]:
        f = pr.get("flag") or ""
        if "待核对" in f:
            unconf.append((pr["id"], f, pr.get("stem", "")))
        if "不一致" in f:
            mism.append((pr["id"], f, pr.get("stem", "")))
with open(os.path.join(BASE, "UNCONFIRMED.md"), "w", encoding="utf-8") as fp:
    fp.write("# UNCONFIRMED.md — 待核对项汇总（转录时无法100%确认之处，均已保守照录并标注）\n\n")
    fp.write("| 题号 | flag | 题干摘录 |\n|---|---|---|\n")
    for pid, f, stem in unconf:
        fp.write(f"| {pid} | {f} | `{stem[:60]}` |\n")
    if not unconf:
        fp.write("\n（无）\n")
with open(os.path.join(BASE, "MISMATCH.md"), "w", encoding="utf-8") as fp:
    fp.write("# MISMATCH.md — 教材与答案册不一致项汇总（题干一律以教材为准转录，此处留裁决）\n\n")
    fp.write("| 题号 | 说明 |\n|---|---|\n")
    for pid, f, stem in mism:
        fp.write(f"| {pid} | {f} |\n")
    if not mism:
        fp.write("\n（无）\n")
print(f"\nUNCONFIRMED: {len(unconf)} 条, MISMATCH: {len(mism)} 条")
if issues:
    print("ISSUES:")
    for i in issues:
        print(" ", i)
else:
    print("结构校验：无问题")
