# -*- coding: utf-8 -*-
"""从 data/ch1|2|3.json 生成静态自学站 docs/（MPA：index + 21 个节页）
- 每题三段式：题目常驻 + <details> 解析/答案
- KaTeX 本地渲染（auto-render），零外部依赖
- localStorage 记录每题完成状态，index 显示各章/节进度
"""
import os, sys, json, html, shutil

sys.stdout.reconfigure(encoding="utf-8")
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DDIR = os.path.join(BASE, "data")
DOCS = os.path.join(BASE, "docs")
os.makedirs(DOCS, exist_ok=True)

SITE_TITLE = "考研数学三大计算 · 自学站"
SUB_TITLE = "杨超《考研数学三大计算》题目 / 过程解析 / 答案 三段式自学"

CSS = """:root{--bg:#f6f7fb;--card:#fff;--ink:#1c2330;--muted:#69718a;--line:#e3e6f0;
--accent:#c9385c;--accent2:#8a2be2;--ok:#1a9c6b;--warn:#b7791f}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);
font:16px/1.75 -apple-system,"PingFang SC","Microsoft YaHei","Segoe UI",sans-serif}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:820px;margin:0 auto;padding:0 14px 60px}
header.top{background:linear-gradient(135deg,#c9385c,#8a2be2);color:#fff;padding:26px 14px 22px}
header.top .wrap{padding-bottom:0}
header.top h1{margin:0;font-size:26px;letter-spacing:1px}
header.top p{margin:6px 0 0;opacity:.92;font-size:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;
padding:14px 16px;margin:14px 0;box-shadow:0 1px 3px rgba(28,35,48,.05)}
h2.ch{font-size:20px;margin:26px 0 4px;padding-left:10px;border-left:4px solid var(--accent)}
.meta{color:var(--muted);font-size:13px;margin:2px 0 8px 14px}
.bar{height:8px;background:#eceef5;border-radius:99px;overflow:hidden;margin-top:6px}
.bar>i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent2));
border-radius:99px;transition:width .3s}
.sec-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin-top:8px}
.sec-card{display:block;background:var(--card);border:1px solid var(--line);border-radius:12px;
padding:12px 14px;color:var(--ink)}
.sec-card:hover{border-color:var(--accent);text-decoration:none;box-shadow:0 2px 8px rgba(201,56,92,.12)}
.sec-card b{font-size:15px}
.sec-card .cnt{color:var(--muted);font-size:12.5px;margin-top:2px}
.sec-card .done-cnt{color:var(--ok);font-size:12.5px}
nav.crumbs{font-size:13px;color:var(--muted);margin:14px 0 4px}
nav.crumbs a{margin-right:2px}
.part-h{display:flex;align-items:center;gap:10px;margin:26px 0 2px}
.part-h h3{margin:0;font-size:17px}
.part-h .cnt{color:var(--muted);font-size:12.5px}
.part-h .bar{flex:1;margin-top:0}
.problem{background:var(--card);border:1px solid var(--line);border-radius:12px;margin:12px 0;overflow:hidden}
.p-head{display:flex;gap:10px;align-items:flex-start;padding:12px 14px 4px}
.p-no{flex:0 0 auto;background:#f2e8f5;color:var(--accent2);font-weight:600;font-size:12.5px;
border-radius:8px;padding:2px 8px;margin-top:3px;white-space:nowrap}
.stem{flex:1;min-width:0;overflow-x:auto}
.done-wrap{flex:0 0 auto;display:flex;align-items:center;gap:4px;color:var(--muted);font-size:12px;margin-top:4px}
.done-wrap input{width:18px;height:18px;accent-color:var(--ok)}
.problem.is-done{border-color:var(--ok)}
.problem.is-done .p-no{background:#e3f5ed;color:var(--ok)}
details{border-top:1px dashed var(--line)}
details:last-child{border-radius:0 0 12px 12px}
summary{cursor:pointer;padding:9px 14px;font-size:14px;color:var(--muted);list-style:none;user-select:none}
summary::-webkit-details-marker{display:none}
summary::before{content:"▸ ";color:var(--accent)}
details[open] summary::before{content:"▾ "}
details[open] summary{color:var(--ink)}
.sol{padding:2px 16px 14px;overflow-x:auto}
.flag{margin:6px 14px 10px;padding:7px 10px;background:#fdf6e7;border:1px solid #ecd9a8;
border-radius:8px;font-size:13px;color:var(--warn)}
.flag b{color:#8a5a00}
figure.fig{margin:8px 0;text-align:center}
figure.fig img{max-width:min(420px,86%);border:1px solid var(--line);border-radius:8px;background:#fff}
figure.fig figcaption{font-size:12px;color:var(--muted)}
.pager{display:flex;justify-content:space-between;gap:10px;margin:26px 0 0}
.pager a{flex:1;background:var(--card);border:1px solid var(--line);border-radius:10px;
padding:10px 12px;font-size:14px;text-align:center}
.btns{display:flex;gap:8px;margin:16px 0 0}
.btns button{border:1px solid var(--line);background:var(--card);border-radius:8px;
padding:6px 12px;font-size:13px;color:var(--ink);cursor:pointer}
.btns button:hover{border-color:var(--accent)}
.tiny{font-size:12.5px;color:var(--muted)}
.katex-display{margin:.5em 0;overflow-x:auto;overflow-y:hidden;padding:2px 0}
@media (max-width:600px){
body{font-size:15px}
header.top h1{font-size:21px}
.p-head{padding:10px 10px 2px;gap:8px}
.sol{padding:2px 10px 12px}
.summary{padding:8px 10px}
}"""

JS = """(function(){
var KEY='sjc-done-v1';
var done={};try{done=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){done={}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(done))}catch(e){}}
function refresh(){
 document.querySelectorAll('.problem').forEach(function(c){
  var id=c.getAttribute('data-id');
  var cb=c.querySelector('.done-cb');if(!cb)return;
  cb.checked=!!done[id];
  c.classList.toggle('is-done',!!done[id]);
 });
 document.querySelectorAll('.part-h[data-sec]').forEach(function(el){
  var sec=el.getAttribute('data-sec');
  var tot=+el.getAttribute('data-total')||0;
  var dn=document.querySelectorAll('.problem[data-sec="'+sec+'"] .done-cb:checked').length;
  var bar=el.querySelector('.bar>i');if(bar)bar.style.width=(tot?dn/tot*100:0)+'%';
  var lab=el.querySelector('.done-label');if(lab)lab.textContent=dn+' / '+tot;
 });
 var doneSum=0,totalSum=0;
 document.querySelectorAll('.sec-card[data-sec]').forEach(function(el){
  var sec=el.getAttribute('data-sec');
  var tot=+el.getAttribute('data-total')||0;
  var dn=0;for(var k in done){if(k.indexOf(sec+'-')===0)dn++;}
  var bar=el.querySelector('.bar>i');if(bar)bar.style.width=(tot?dn/tot*100:0)+'%';
  var lab=el.querySelector('.done-label');if(lab)lab.textContent=dn+' / '+tot;
  doneSum+=dn;totalSum+=tot;
 });
 var t=document.getElementById('total-progress');
 if(t&&document.querySelector('.sec-card[data-sec]')){
  t.textContent=doneSum+' / '+totalSum;
  var b=document.querySelector('#total-bar>i');
  if(b)b.style.width=(totalSum?doneSum/totalSum*100:0)+'%';
 }
}
document.addEventListener('change',function(e){
 var cb=e.target.closest('.done-cb');if(!cb)return;
 var c=cb.closest('.problem');var id=c&&c.getAttribute('data-id');if(!id)return;
 if(cb.checked)done[id]=1;else delete done[id];save();refresh();
});
var exp=document.getElementById('btn-expand'),col=document.getElementById('btn-collapse');
function setAll(open){document.querySelectorAll('.problem details').forEach(function(d){d.open=open});}
if(exp)exp.addEventListener('click',function(){setAll(true)});
if(col)col.addEventListener('click',function(){setAll(false)});
refresh();
})();"""

def esc(s):
    return html.escape(s or "", quote=False)

def render_field(s):
    """HTML 转义后保留换行为空白（HTML 自然折叠）；KaTeX auto-render 处理 $"""
    return esc(s)

def img_slug(pid):
    return pid.replace(".", "-").replace("基础", "jc").replace("强化", "qh").replace("真题", "zt")

def problem_html(p, sec, idx):
    img = ""
    if p.get("image"):
        src = f"images/{img_slug(p['id'])}.jpg"
        img = (f'<figure class="fig"><img src="{src}" loading="lazy" alt="{esc(p["id"])} 配图">'
               f'<figcaption>答案册配图（换元辅助三角形等）</figcaption></figure>')
    flag = ""
    if p.get("flag"):
        flag = f'<div class="flag"><b>转录备注</b>：{esc(p["flag"])}</div>'
    part_tag = f'{esc(p["part"])} ' if p.get("part") and p["part"] != "综合" else ""
    return f"""<article class="problem" id="q{idx}" data-id="{esc(p['id'])}" data-sec="{sec}">
<div class="p-head">
<span class="p-no">{part_tag}第 {esc(p['no'])} 题</span>
<div class="stem">{render_field(p['stem'])}{img}</div>
<label class="done-wrap"><input type="checkbox" class="done-cb">完成</label>
</div>
{flag}
<details><summary>查看过程解析</summary><div class="sol">{render_field(p['solution'])}</div></details>
<details><summary>查看答案</summary><div class="sol">{render_field(p['answer'])}</div></details>
</article>"""

def head_nav():
    return f"""<nav class="crumbs wrap"><a href="index.html">← 目录</a></nav>"""

def build_section_page(secobj, all_secs):
    sec = secobj["section"]
    fname = secobj["file"] + ".html"
    ch = secobj["chapter"]
    probs = secobj["problems"]
    parts = []
    for part in ("基础篇", "强化篇", "真题自测", "综合"):
        ps = [p for p in probs if p["part"] == part]
        if not ps:
            continue
        h = (f'<div class="part-h" data-sec="{sec}" data-total="{len(ps)}">'
             f'<h3>{part}</h3><span class="cnt done-label"></span><div class="bar"><i style="width:0%"></i></div>'
             f'<span class="cnt">共 {len(ps)} 题</span></div>')
        h += "".join(problem_html(p, sec, i) for i, p in enumerate(ps))
        parts.append(h)
    idx = all_secs.index(secobj)
    prev = all_secs[idx - 1] if idx > 0 else None
    nxt = all_secs[idx + 1] if idx < len(all_secs) - 1 else None
    pager = '<div class="pager">'
    pager += (f'<a href="{prev["file"]}.html">← 上一节 §{prev["section"]}</a>' if prev else '<span></span>')
    pager += (f'<a href="{nxt["file"]}.html">下一节 §{nxt["section"]} →</a>' if nxt else '<span></span>')
    pager += '</div>'
    body = f"""{head_nav()}
<div class="wrap">
<h2 class="ch">第{ch}章 · {secobj['chapter_title']} §{sec} {secobj['title']}</h2>
<p class="meta">共 {len(probs)} 题 · 先自做，再展开解析与答案 · 勾选"完成"记录进度</p>
<div class="btns"><button id="btn-expand">全部展开</button><button id="btn-collapse">全部收起</button></div>
{"".join(parts)}
{pager}
<p class="tiny" style="margin-top:18px">内容转录自杨超《考研数学三大计算》及配套参考答案，仅供个人学习使用。</p>
</div>"""
    return page_shell(f"§{sec} {secobj['title']} · {SITE_TITLE}", body), fname, len(probs)

def page_shell(title, body):
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<link rel="stylesheet" href="assets/katex/katex.min.css">
<link rel="stylesheet" href="style.css">
<link rel="icon" href="data:,">
</head>
<body>
<header class="top"><div class="wrap"><h1>{SITE_TITLE}</h1><p>{SUB_TITLE}</p></div></header>
{body}
<script defer src="assets/katex/katex.min.js"></script>
<script defer src="assets/katex/auto-render.min.js"></script>
<script defer src="app.js"></script>
<script defer src="math.js"></script>
</body>
</html>"""

def main():
    all_secs = []
    for ch in (1, 2, 3):
        d = json.load(open(os.path.join(DDIR, f"ch{ch}.json"), encoding="utf-8"))
        all_secs.extend(d["sections"])

    # style / app / math js
    open(os.path.join(DOCS, "style.css"), "w", encoding="utf-8").write(CSS)
    open(os.path.join(DOCS, "app.js"), "w", encoding="utf-8").write(JS)
    math_js = r"""(function () {
  function go() {
    if (!window.renderMathInElement) return;
    renderMathInElement(document.body, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\(", right: "\\)", display: false },
        { left: "\\[", right: "\\]", display: true }
      ],
      throwOnError: false,
      ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"]
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", go);
  } else {
    go();
  }
})();"""
    open(os.path.join(DOCS, "math.js"), "w", encoding="utf-8").write(math_js)

    total_problems = 0
    pages = []
    for secobj in all_secs:
        page_html, fname, n = build_section_page(secobj, all_secs)
        open(os.path.join(DOCS, fname), "w", encoding="utf-8").write(page_html)
        total_problems += n
        pages.append((secobj, fname, n,
                      os.path.getsize(os.path.join(DOCS, fname))))
        print(f"  {fname}: {n} 题, {os.path.getsize(os.path.join(DOCS, fname))//1024}KB")

    # index
    ch_blocks = []
    for ch in (1, 2, 3):
        secs = [s for s in all_secs if s["chapter"] == ch]
        ch_total = sum(s[2] for s in [(x, 0, len(x["problems"]), 0) for x in secs])
        cards = []
        for s in secs:
            cards.append(f"""<a class="sec-card" href="{s['file']}.html" data-sec="{s['section']}" data-total="{len(s['problems'])}">
<b>§{s['section']} {s['title']}</b>
<div class="cnt">共 {len(s['problems'])} 题 · <span class="done-cnt done-label">0 / {len(s['problems'])}</span></div>
<div class="bar"><i style="width:0%"></i></div></a>""")
        ch_blocks.append(f"""<h2 class="ch">第{ch}章 {secs[0]['chapter_title']}</h2>
<p class="meta">{' · '.join('§'+s['section']+' '+s['title'] for s in secs)}</p>
<div class="sec-grid">{''.join(cards)}</div>""")

    n_flag = sum(1 for s in all_secs for p in s["problems"] if p.get("flag"))
    index_body = f"""<div class="wrap">
<div class="card"><b>总进度</b>　<span id="total-progress">0 / {total_problems}</span>
<div class="bar" id="total-bar" data-total="{total_problems}"><i style="width:0%"></i></div>
<p class="tiny" style="margin:8px 0 0">勾选每题右上的"完成"即自动记录在本机（localStorage）。换设备不同步，属正常。</p></div>
{''.join(ch_blocks)}
<div class="card tiny">
<b>使用说明</b>：先看题目自己动手做 → 展开"过程解析"对照方法 → 再展开"答案"核对 → 勾选完成。
<br>全书 {len(all_secs)} 节 / {total_problems} 题；含转录备注 {n_flag} 条（页面黄色标注，详情见仓库 UNCONFIRMED.md / MISMATCH.md）。
<br>内容转录自杨超《考研数学三大计算》纸质书及配套参考答案，仅供个人学习，请勿商用传播。</div>
</div>"""
    index_html = page_shell(SITE_TITLE, index_body)
    open(os.path.join(DOCS, "index.html"), "w", encoding="utf-8").write(index_html)
    print(f"index.html OK, total {total_problems} problems")

if __name__ == "__main__":
    main()
