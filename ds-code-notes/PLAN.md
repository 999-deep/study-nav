# PLAN.md — ds-code-notes 断点计划

> 任何模型接手先读本文件 + PROGRESS.md 再续作。

## 批次3（2026-10-15）：全站笔记详实化升级（进行中）
用户指令：**从第一章到最后一章**，把 117 篇笔记全部升级为与王道网课 BV1b7411N798 严格配套的详实版，重要知识点配视频截图放「笔记」栏；**代码栏（ds_code）一律不动**。用户已授权：所有待定抉择按主代理最推荐方案执行。

- 生产流水线（详见 `C:\Users\王奕博\.zcode\workspace\default\ds-pilot\HANDOVER.md`）：
  `fetch_p.py`（单P资产，按P隔离）→ 视觉选帧子代理（StepFun 有视觉，逐张 Read 确认）→ 主代理写 fragment → `build_one.py` 组装 patch → `note_patch.mjs` 写云端（notes-only + 备份）→ `verify_note.mjs` 二次检验 + medicus 对抗审查
- 已完成三篇（P74 折半查找 / P73 顺序查找 / P75 分块查找），全部 PASS
- 站点侧已修：CppSnippet 解析优先级（代码片段高亮恢复）、sync.ts 遗留类型错
- 顺序：收尾 ch07 → ch01→ch06、ch08；映射表 `ds-pilot/mapping.json`（117 篇，high 114 / medium 2 / low 1）
- 已知缺口：P19「顺序表和链表的比较」云端无节点（待补建）；P2 开篇导学无对应

## 批次2（2026-10-07）：王道数据结构内容补全（进行中）

用户指令：以王道课程 BV1b7411N798（104P）为大纲，按站内既有格式补全剩余章节。
用户已确认：走 Supabase 账号直写云端（凭据 D:\Temp\ds_cred.json，仓库外）；视频用法=大纲对齐+标准内容（不逐P跑管线）。

- 云端现状（seed.mjs inspect）：74 节点，用户已自写「线性表」「栈与队列」两章；
  缺：第1章绪论、第4章串、第5章树、第6章图、第7章查找、第8章排序（约 65 篇文档）
- 工具链：`scripts/seed.mjs`（inspect/apply，幂等 find-or-create，默认不覆盖已有内容）
  + `scripts/verify_code.mjs`（Wandbox gcc-13.2.0 批量编译验收）
- 内容源文件：`content/chXX.json`（规范见 content/README.md；格式样板=用户「头插法」文档，
  副本在 D:\Temp\ds_format_sample.md）
- 分工：ch01 主代理亲写（样板）；ch04/05/06/07/08 五个子代理并行产出并自验 100% PASS
- **硬约束（用户 2026-10-07 明确）：现有笔记一律不改动，只添加缺失文档**；seed apply
  不使用 --force，ch07 已存在的「折半查找」保持现状不重写
- 顺序：ch01 → 子代理五章 → 全量 verify → seed apply → inspect 抽查 → 更新 PROGRESS
- 第2/3章小缺口（双链表删除、顺序表vs链表比较等）待主章完成后视余量补

## 规格 TL;DR（历史批次）

数据结构 C++ 代码笔记网站。Vite+TS+Preact / CodeMirror 6（禁 Monaco）/ TipTap 富文本 /
IndexedDB local-first / Supabase(Auth+Postgres+Storage，复用词汇站同项目，新表 ds_ 前缀) /
GitHub Pages（仓库 jlshdsdk/ds-code-notes）。

关键决策（用户已确认）：
- 目录三级：L1/L2 只是容器，L3(doc) 才有内容；均可增删改名**拖拽**（合法性规则见 src/lib/tree.ts）
- 节点内「笔记｜代码」标签页，不分屏；代码单文件
- 笔记：图片（粘贴+本地上传，压缩≤1MB，IndexedDB blob，html 用 data-img-id）、加粗/字号/字色/字体、
  高亮 C++ 代码片段（atom node + 弹窗编辑）
- 代码外观：注释色默认灰 #808080、编辑器背景默认白 —— CSS 变量 --ds-comment-color / --ds-editor-bg
- 编译：**Wandbox gcc-13.2.0（Piston 公共 API 已死；Coliru stdin 有坑弃用）**，适配层可切换；
  错误三分类（网络/编译/运行时），编译错误判定=诊断含 `error:`（纯 warning 不算）
- stdin 一次性输入；账号开放注册，admin_email（词汇站 app_config）自动管理员；
  同步 local-first + 墓碑删除 + 服务器统一时钟（touch trigger 覆盖 insert+update）
- 搜索：本地全文（标题/笔记/代码）线性扫

## 阶段（全部完成）
- [x] P0 环境/建仓/骨架
- [x] P1 目录树+富文本+编辑器+设置 → censor 审查（P0×1 P1×3 P2×6 已修）
- [x] P2 编译运行 + 11 用例验收（scripts/acceptance.mjs）→ censor 审查（P0×2 已修）
- [x] P3 账号+云同步+搜索+管理员 → censor 审查（P0×3 P1×6 已修）
- [x] P4 GitHub Actions 部署 Pages + README

## 待办（需要用户动作）
- **用户在 Supabase SQL Editor 执行 supabase_setup_ds.sql** —— 不执行则云同步/管理员面板不可用
  （登录/注册/本地功能不受影响）；执行后管理员的 isAdmin 需要 refreshProfile 或刷新页面

## 环境备忘
- 无 gh CLI：git credential fill 拿 token 调 API；push 直连挂了走
  `git push https://gh-proxy.com/https://github.com/jlshdsdk/ds-code-notes.git main`
- Pages 源=GitHub Actions 模式；部署 URL https://jlshdsdk.github.io/ds-code-notes/
