# content/ — 王道数据结构批量补全内容（2026-10 批次）

每个 JSON 文件 = 一章。格式见 `ch01.json` 样板。

```json
{
  "chapter": "第1章 绪论",
  "docs": [
    {
      "tree": ["第1章 绪论", "1.1 数据结构的基本概念", "数据结构的基本概念（笔记）"],
      "title": "文档标题",
      "noteHtml": "<p>...</p>",   // 富文本HTML，格式规范见下
      "code": "#include ...",      // 完整可编译单文件，可省略（纯笔记文档）
      "stdin": "",                 // 可选，Wandbox 验收用
      "expectedOutput": ""         // 可选，Wandbox 验收核对
    }
  ]
}
```

## 笔记 HTML 规范（对齐站内已有格式，勿自创）

- 篇首标题：`<p><span style="font-size:20px;color:#7c3aed"><strong>标题（王道x.x.x/网课pNN）</strong></span></p>`
- 红色易错/考点强调：`<span style="color:#dc2626"><strong>...</strong></span>`
- 正文重点：`<strong>`；层级列表 `<ul><li>`；行内代码 `<code>`
- 核心算法片段嵌笔记：`<pre data-cpp-snippet="N"><code>...</code></pre>`（N 从 1 递增）
- HTML 转义：`->` 写成 `-&gt;`
- 风格：考研向、王道书小节号+网课P号双标注、必考联动、易错点清单、对照记忆

## 代码规范

- 单文件可编译（gnu++17 / Wandbox gcc-13.2.0），`#include<iostream>` 等 + `using namespace std;`
- 结构定义用王道 C 风格 `typedef struct{...}XNode, *XLink;`，每行中文注释对齐
- 每个算法函数头部有 `//功能` 注释，函数内关键行对齐注释
- `main()` 演示：构造示例数据 → 调用 → 打印可核对的结果；能跑出确定性输出（expectedOutput 可核对）
- 需要输入的用 `cin`（stdin 字段给输入），否则自造数据

## 验收

```
node scripts/verify_code.mjs content/ch05.json   # 100% PASS 才算完成
node scripts/seed.mjs D:\Temp\ds_cred.json apply content/ch05.json
```
