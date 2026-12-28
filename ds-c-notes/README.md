# 考研数据结构 · C 语言快速入门（教学式带学网站）

一个**单文件** HTML 教学网站：依据《数据结构C语言快速入门》讲义，按「概念讲解 → 原理拆解 → 代码实现 → 易错点提醒 → 随堂练习」的教学逻辑重构，像老师一样带着零基础同学入门考研数据结构所需的 C 语言。

**在线阅读**：<https://jlshdsdk.github.io/ds-c-notes/>

## 内容

9 章 · 58 小节 · 91 道随堂练习 · 86 个可复制运行的 C 代码示例

1. C 语言使用速览（static / typedef / const / printf / scanf / malloc / free / 注释）
2. 标识符与数据类型
3. 常量变量与运算符（自增自减 / 短路求值 / 三目运算符等）
4. 流程控制（if / switch / while / for / break / continue / 循环嵌套）
5. 函数（形参 vs 实参 / 返回值 / 声明）
6. 数组（一维 / 二维 / 数组名作参数的长度丢失陷阱）
7. 指针（指针运算 / NULL / 二级指针 / 指针传参）
8. 结构体（. 与 -> / 结构体数组 / 结构体指针）
9. 拓展：从 C 到数据结构（顺序表 vs 链表、栈 vs 队列）

## 功能

- 📑 左侧章节导航，滚动自动高亮当前小节；移动端自动变为顶部横向滑动导航
- ✅ 点过的章节自动标记「已学」（置灰 + 徽章），进度存 localStorage，刷新不丢
- 📋 每个代码块右上角一键复制
- ✏️ 随堂练习默认隐藏答案，点击展开；答案同样带重点/细节标注
- 🔴 红色加粗 = 重点 / 考点 / 复杂度 / 易错；🔵 蓝色 = 细节 / 边界条件 / 概念对比
- 🌓 全部样式脚本内嵌，单文件离线可用，下载 `index.html` 双击即看

## 本地开发

```
template.html          站点壳（全部 CSS/JS，含 <!--CHAPTERS--> 注入点）
chapters/chN.html      各章内容片段（按 SPEC.md 规格生成）
chapters/raw/chN.txt   讲义 PDF 切分出的原始文本
tools/assemble.py      组装脚本：python tools/assemble.py → index.html
tools/audit_*.py       质量审计（HTML5 解析错误 / 行内嵌块级检查）
```

改动内容请编辑 `chapters/chN.html` 后重新运行 `python tools/assemble.py`。

## 说明

- 内容为个人学习笔记，依据讲义按教学逻辑重构，仅供考研复习交流使用
- 学习进度保存在浏览器本地（localStorage），换设备或清除浏览器数据会重置
