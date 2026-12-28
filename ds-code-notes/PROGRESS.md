# PROGRESS.md — 执行日志（最新在上）

## 2026-10-15 批次3：笔记详实化升级（与王道网课严格配套）✅ 样板 + 首批完成
- 用户指令：全站 8 章 117 篇「笔记」升级为与王道 BV1b7411N798 严格配套的详实版，重要知识点配**视频截图**（放「笔记」栏）；**代码栏一律不动**；走原有 Supabase 云端存储
- **已上线并经云端二次检验 PASS**（html 长度一致 / 图片 imgId 全部对上 Storage 对象 / ds_code 未被改动 / 旧笔记已备份）：
  - P74「折半查找」190 → 5376 字符，9 张截图（对抗审查 0 事实错误 + 4 处措辞精度修正后重写）
  - P73「顺序查找（含哨兵）」1085 → 3804 字符，8 张截图
  - P75「分块查找」1218 → 3644 字符，9 张截图
- 新增工具与流水线（`ds-pilot/` 在仓库外）：`pipeline/fetch_p.py`（单P资产：视频+AI字幕+1秒密集帧去重，按 P 隔离）、`build_one.py`（fragment+images.json → patch+预览，支持 imgId 复用）、`scripts/note_patch.mjs`（notes-only 写入 + 自动备份 `scripts/_note_backups/`）、`scripts/export_tree.mjs`（云端目录导出）、`scripts/verify_note.mjs`（上线二次检验）
- **站点修复**：`NoteEditor.tsx` CppSnippet `parseHTML` 加 `priority: 1000`——原先被 StarterKit 的通用 `pre` 规则抢先匹配，代码片段打开即降级为普通代码块、首次保存即丢 `data-cpp-snippet` 属性；`sync.ts` `pick()` 泛型化修复 7 处遗留 TS2339（此前阻塞部署）
- 生产模式：StepFun `step-5-preview` 子代理（**有视觉**）并行分工——批量资产抓取 / 视觉选帧（逐张读图）/ 对抗性审查（medicus）/ 104P↔节点映射表（faber，已覆盖 117 篇 high 114）
- 待办：ch07 剩余（P72/P76–P89 资产抓取中）→ ch01–ch06、ch08 逐章推进；映射发现 P19「顺序表和链表的比较」云端无节点，推进第2章时补建

## 2026-10-07 批次2：王道数据结构内容补全 ✅ 全部完成
- **战果**：新增 6 章 67 篇文档（绪论5/串5/树14/图13/查找15/排序15）+ ch07 pilot，云端 150 节点/102 笔记/74 代码；
  用户自写的「线性表」「栈与队列」两章一字未动（只加不改）
- 质量闸门：每章 Wandbox 编译运行 100% PASS（败者树篇经 Godbolt g132 备援通道验证）+
  FlashX 对抗性审查 5 轮（ch06/07/08 逐章 + ch01/04/05 追溯），累计抓出并修正 5 个 ERROR：
  ch07 有序表失败 ASL 口径（应为 n/2+n/(n+1)）、ch08 希尔回写句 A[i]→A[0]（教材 p336）及其坏 expectedOutput、
  ch08 冒泡「末尾有序」应为「前部有序」、ch01「PigBig」错词、ch05 断句截断
- 审查员误报 1 例（ch08 冒泡比较次数 12→13）：主代理手算 5+4+3=12 维持原值——审查结论也要复核
- 站点零前端改动；线上 200 正常；用户浏览器登录后经 pull 机制自动同步（回焦/90s）
- 遗留（未做，用户未要求）：第2/3章小缺口（双链表删除、顺序表vs链表比较等）；
  scripts/seed.mjs、verify_code.mjs 与 content/*.json 尚未 git 提交（工具链在仓库内，建议下次 push 一并提交）

## 2026-10-07 批次2：王道数据结构内容补全（进行中）
- 目标：以王道 BV1b7411N798（104P）为大纲，补全 绪论/串/树/图/查找/排序 6 章（用户：只加不改）
- 工具链新增：`scripts/seed.mjs`（Supabase 直写，inspect/apply，幂等，默认不覆盖已有内容）
  + `scripts/verify_code.mjs`（Wandbox gcc-13.2.0 批量编译验收）+ `content/`（章节 JSON，规范见 content/README.md）
- 凭据：D:\Temp\ds_cred.json（仓库外）；云端 user_id=f2510d52…，登录+读写实测通
- ch01 绪论 ✅ 已灌库（5 篇文档，2 带代码，Wandbox 2/2 PASS）；ch07 pilot「折半查找」已入库
- ch04/05/06/07/08 五个并行子代理产出中（产出 content/chXX.json 并自验 100% PASS）
- ⚠️ ch08 代理因账户 API 速率限制（1302）阵亡：已重启（代码风格以王道代码汇总 PDF 为准）
- **权威参考**：代码汇总 PDF `D:\xwechat_files\wxid_34oeti9hlmso12_ec9e\msg\file\2026-09\25王道数据结构代码汇总_202602111019_46999.pdf`
  （排序章=PDF第32-36页）；教材高清版 `D:\xwechat_files\wxid_34oeti9hlmso12_ec9e\msg\file\2026-09\2027数据结构_高清带书签版.pdf`
- **审查协议（用户新要求）**：每章灌库前过一道 Flash 对抗性审查（事实性/格式/代码三查），审出问题修正后再 seed
  - ch06 审查 PASS（0 ERROR，修 2 处 WARN：拓扑入栈次序、Floyd 溢出句）→ 已入库
  - ch07 审查 FIX→已修（ERROR：有序表失败 ASL 口径应为 n/2+n/(n+1)；WARN：散列函数教材原话/AVL 最少最坏比较/标点）→ 已入库
  - 待补：ch01/ch04/ch05 追溯审查（审查员已派出）；ch08 产出后同流程
- ch08 排序产出 ✅（15 篇/11 代码/Wandbox 11 pass）；生产者视觉转写扫描版 PDF 并修正其两处笔误
  （冒泡 flag==false 修正正确；⚠️ 希尔回写句自称改为 A[j+dk]=A[i]——语义存疑，A[i] 会被移动覆盖，
  正确应为 A[0]，已交审查员三方对照教材裁定）
- 已入库：ch01（5篇）✅ ch04（5篇）✅ ch05（14篇）✅ ch06（13篇）✅ ch07（15篇）✅ ch07 pilot ✅；云端 131 节点/87 笔记/66 代码
- 仅剩：ch08 排序（重试中，产出→审查→修正→入库）→ 全量终验（verify + inspect + 站点）→ 收尾
- 待办：五章代理完成后全量 verify → seed apply → inspect 抽查 → 更新本文件收尾
- 教训：JSON 字符串里禁止真实换行（pre 片段要用 \n 转义）；expectedOutput 必须按程序真实语义逐字核对

## 2026-09-28 新机器接手 + 孤儿行对账修复
- 换机接手：仓库 clone 回 `C:\Users\王奕博\.zcode\workspace\default\ds-code-notes`，typecheck 通过
- 用户报告「新设备登录后笔记为空」：诊断结论 = 云端该账号 ds_* 表 0 行（本机拉取成功、
  「已同步」角标语义经代码核实无误）；旧设备角标同样「已同步」却不上云
- **根因**：脏集合只在内存（sync.ts `let dirty`，不落盘），推送失败后关页/刷新即丢失；
  启动/回焦/90s 轮询全部只拉不推 → 9-27 建表前推送必然 uninit 失败的存量笔记成为
  「本地有、云端无、永不再推」的孤儿行，且角标照常显示已同步
- **修复**：`reconcileOrphans()`——adoptScope 在 pullNow 后以云端全量对账（LWW+2s 容差、
  墓碑不复活），缺失/本地更新的行重新标脏推送，图片随文档补推；失败静默下次启动重试。
  旧设备刷新页面即自动上云，无需手工操作
- git 注意：本机全局 http.proxy=127.0.0.1:7892 且代理常不在线，push 需 `-c http.proxy=`

## 2026-09-26 全部完成 ✅ 已上线
- 线上：https://jlshdsdk.github.io/ds-code-notes/（Actions 部署，main 推送自动更新）
- 最终提交 a3f9b10；首屏 gzip ≈83KB（预算 200KB）；懒加载包：CM 共享 134KB / NoteEditor 91.6KB / CodeEditor 16.3KB
- 编译验收 11/11（8 个 DS 程序 + 3 个错误分类用例）
- P3 同步引擎经两轮 censor：返工了时钟双轨（服务器 touch trigger 统一 insert+update）、
  迁移先拉后并、RLS doc_id 归属校验、分页、push/pull 互斥、存储桶图片清理
- **未做**：云同步 E2E（等用户执行 supabase_setup_ds.sql）；注册流程真实跑通（避免留垃圾账号）
- dev 服务器已停（后台 exec_0491715f）

## 2026-09-26 P1/P2/P3 审查与修复（详见 git log）
- P1：拖拽父指针环 P0、删除复活数据、子树深度非法化、跨文档弹窗泄漏、Firefox 拖拽等
- P2：warning 误判编译失败 P0、空 status P0、45s 超时、信号解码、验收脚本补分类用例
- P3：见 PLAN.md 待办

## 2026-09-26 P0
- 环境探测：Node 24/npm 11；无 gh CLI → git credential fill token（repo,workflow scope）
- 编译后端实测：Piston 401 白名单制已死；**Wandbox gcc-13.2.0 OK**；Coliru 弃用
- Supabase 复用词汇站项目（qvemohfojzawpnleyjsb.supabase.co）；建仓 jlshdsdk/ds-code-notes
