// export_tree.mjs — 导出云端目录树清单（每篇 doc 一行：路径 | 笔记/代码字符数 | id）
// 用法: node scripts/export_tree.mjs <cred.json> [输出文件]
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';

const SUPABASE_URL = 'https://qvemohfojzawpnleyjsb.supabase.co';
const ANON_KEY = 'sb_publishable_VFalDAdNoIgd19oxlZ8wlw_AM-rv7Uq';

const credPath = process.argv[2];
const outFile = process.argv[3];
if (!credPath) { console.error('用法: node scripts/export_tree.mjs <cred.json> [输出文件]'); process.exit(2); }
const cred = JSON.parse(readFileSync(credPath, 'utf8'));
const sb = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
const { data: sess, error: loginErr } = await sb.auth.signInWithPassword({ email: cred.email, password: cred.password });
if (loginErr) { console.error('登录失败: ' + loginErr.message); process.exit(1); }
const uid = sess.user.id;

const { data: nodes } = await sb.from('ds_nodes').select('*').eq('user_id', uid);
const { data: notes } = await sb.from('ds_notes').select('doc_id,html').eq('user_id', uid);
const { data: codes } = await sb.from('ds_code').select('doc_id,code').eq('user_id', uid);
const noteLen = new Map((notes ?? []).map(r => [r.doc_id, (r.html ?? '').length]));
const codeLen = new Map((codes ?? []).map(r => [r.doc_id, (r.code ?? '').length]));

const children = new Map();
for (const n of nodes) {
  const k = n.parent_id ?? 'ROOT';
  if (!children.has(k)) children.set(k, []);
  children.get(k).push(n);
}
for (const list of children.values()) list.sort((a, b) => a.sort_order - b.sort_order);

const lines = [];
const walk = (parentId, depth) => {
  for (const n of children.get(parentId ?? 'ROOT') ?? []) {
    const indent = '  '.repeat(depth);
    if (n.kind === 'doc') {
      lines.push(`${indent}[doc] ${lastName(n)} | note=${noteLen.get(n.id) ?? 0} code=${codeLen.get(n.id) ?? 0} | ${n.id} | ${fullPath(n)}`);
    } else {
      lines.push(`${indent}[dir] ${n.name} | ${(children.get(n.id) ?? []).length} 子 | ${n.id} | ${fullPath(n)}`);
      walk(n.id, depth + 1);
    }
  }
};
const byId = new Map(nodes.map(n => [n.id, n]));
const lastName = n => n.name;
const fullPath = n => {
  const parts = [];
  let cur = n;
  while (cur) { parts.unshift(cur.name); cur = cur.parent_id ? byId.get(cur.parent_id) : null; }
  return parts.join(' / ');
};
walk(null, 0);

const header = `云端目录树导出（${nodes.length} 节点 / ${noteLen.size} 笔记 / ${codeLen.size} 代码）\n` + '='.repeat(60) + '\n';
const text = header + lines.join('\n') + '\n';
if (outFile) { writeFileSync(outFile, text, 'utf8'); console.log(`已写入 ${outFile}（${lines.length} 行）`); }
else console.log(text);
process.exit(0);
