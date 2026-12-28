// verify_code.mjs — 批量把 content/*.json 里的 C++ 代码提交 Wandbox 编译运行并核对输出
// 用法: node scripts/verify_code.mjs [文件或目录...]   缺省扫 content/
// 依赖: Node 18+ (内置 fetch)；content JSON 见 content/README.md
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WANDBOX = 'https://wandbox.org/api/compile.json';
const COMPILER = 'gcc-13.2.0';
const OPTIONS = 'warning,gnu++17';

function collectJsonFiles(paths) {
  const files = [];
  for (const p of paths.length ? paths : ['content']) {
    const abs = resolve(p);
    if (statSync(abs).isDirectory()) {
      for (const f of readdirSync(abs).filter(f => f.endsWith('.json'))) files.push(join(abs, f));
    } else files.push(abs);
  }
  return files;
}

async function runOne(title, code, stdin = '', expected = null) {
  const res = await fetch(WANDBOX, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, stdin, compiler: COMPILER, options: OPTIONS }),
  });
  if (!res.ok) return { title, ok: false, reason: `HTTP ${res.status}（网络/限流，重试）` };
  const r = await res.json();
  if ((r.status ?? '') !== '0') {
    const diag = r.compiler_error ?? r.compiler_message ?? '';
    return { title, ok: false, reason: diag.includes('error:') ? `编译失败:\n${diag.slice(-800)}` : `运行异常 status=${r.status}\n${(r.compiler_output ?? '') + (r.program_output ?? '') + diag}`.slice(-800) };
  }
  const out = ((r.program_output ?? '') + (r.compiler_output ?? '')).trimEnd();
  if (expected != null && out !== expected.trimEnd()) {
    return { title, ok: false, reason: `输出不符\n--- 期望 ---\n${expected.trimEnd()}\n--- 实际 ---\n${out}` };
  }
  return { title, ok: true, output: out };
}

const files = collectJsonFiles(process.argv.slice(2));
let pass = 0, fail = 0;
for (const file of files) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const docs = Array.isArray(data) ? data : data.docs ?? [];
  for (const doc of docs) {
    if (!doc.code) continue;
    const r = await runOne(`${file} :: ${doc.title ?? doc.name}`, doc.code, doc.stdin ?? '', doc.expectedOutput ?? null);
    if (r.ok) { pass++; console.log(`PASS ${r.title}`); }
    else { fail++; console.log(`FAIL ${r.title}\n${r.reason}\n`); }
    await new Promise(s => setTimeout(s, 1500)); // 温和限速, 防止 Wandbox 429
  }
}
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
