// seed.mjs — ds-code-notes 云端内容种子工具（登录 → inspect/apply）
// 用法:
//   node scripts/seed.mjs <cred.json> inspect [样例输出路径]
//   node scripts/seed.mjs <cred.json> apply content/ch01.json [ch02.json ...]
// cred.json: { "email": "...", "password": "..." }（仓库外保存，勿提交）
// apply 语义: 按目录名幂等 find-or-create；已存在的笔记/代码默认【跳过不覆盖】(--force 才覆盖)
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const SUPABASE_URL = 'https://qvemohfojzawpnleyjsb.supabase.co';
const ANON_KEY = 'sb_publishable_VFalDAdNoIgd19oxlZ8wlw_AM-rv7Uq'; // 公开 publishable key（HANDOVER §3）

const credPath = process.argv[2];
const cmd = process.argv[3];
const rest = process.argv.slice(4);
if (!credPath || !cmd) {
  console.error('用法: node scripts/seed.mjs <cred.json> inspect|apply [...]\napply 追加 --force 可覆盖已存在内容');
  process.exit(2);
}
const force = rest.includes('--force');
const positional = rest.filter(a => a !== '--force');
const cred = JSON.parse(readFileSync(credPath, 'utf8'));

const sb = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
const { data: sess, error: loginErr } = await sb.auth.signInWithPassword({
  email: cred.email, password: cred.password,
});
if (loginErr) { console.error('登录失败: ' + loginErr.message); process.exit(1); }
const uid = sess.user.id;
console.log(`已登录 user_id=${uid}`);

const { data: nodes, error: e1 } = await sb.from('ds_nodes').select('*').eq('user_id', uid);
if (e1) { console.error('读 ds_nodes 失败: ' + e1.message); process.exit(1); }
const { data: notes, error: e2 } = await sb.from('ds_notes').select('doc_id,html').eq('user_id', uid);
if (e2) { console.error('读 ds_notes 失败: ' + e2.message); process.exit(1); }
const { data: codes, error: e3 } = await sb.from('ds_code').select('doc_id,code').eq('user_id', uid);
if (e3) { console.error('读 ds_code 失败: ' + e3.message); process.exit(1); }
console.log(`云端: ${nodes.length} 节点, ${notes.length} 笔记, ${codes.length} 代码`);

const byId = new Map(nodes.map(n => [n.id, n]));
const childrenOf = new Map();
for (const n of nodes) {
  const k = n.parent_id ?? 'ROOT';
  if (!childrenOf.has(k)) childrenOf.set(k, []);
  childrenOf.get(k).push(n);
}
for (const list of childrenOf.values()) list.sort((a, b) => a.sort_order - b.sort_order);

function pathOf(id) {
  const parts = [];
  let cur = byId.get(id);
  while (cur) { parts.unshift(cur.name); cur = cur.parent_id ? byId.get(cur.parent_id) : null; }
  return parts.join(' / ');
}

if (cmd === 'inspect') {
  for (const n of nodes) {
    const meta = n.kind === 'doc'
      ? `note=${(notes.find(x => x.doc_id === n.id)?.html ?? '').length}ch code=${(codes.find(x => x.doc_id === n.id)?.code ?? '').length}ch`
      : `${(childrenOf.get(n.id) ?? []).length} 子节点`;
    console.log(`${'  '.repeat(pathOf(n.id).split(' / ').length - 1)}[${n.kind}] ${n.name}  (${meta})  id=${n.id}`);
  }
  if (rest[0]) {
    const doc = nodes.find(n => n.kind === 'doc');
    if (doc) {
      const html = notes.find(x => x.doc_id === doc.id)?.html ?? '';
      const code = codes.find(x => x.doc_id === doc.id)?.code ?? '';
      writeFileSync(rest[0], `<!-- 路径: ${pathOf(doc.id)} -->\n\n<!-- === 笔记 HTML === -->\n${html}\n\n<!-- === 代码 === -->\n${code}\n`, 'utf8');
      console.log(`\n格式样例(${pathOf(doc.id)})已写入 ${rest[0]}`);
    }
  }
  process.exit(0);
}

if (cmd === 'apply') {
  const notesByDoc = new Map(notes.map(x => [x.doc_id, x.html]));
  const codesByDoc = new Map(codes.map(x => [x.doc_id, x.code]));
  let createdDirs = 0, createdDocs = 0, updatedContent = 0, skipped = 0;

  function ensureChild(parentId, name, kind) {
    const key = parentId ?? 'ROOT';
    const list = childrenOf.get(key) ?? [];
    const hit = list.find(n => n.name === name && n.kind === kind);
    if (hit) return { node: hit, created: false };
    const maxOrder = list.length ? Math.max(...list.map(n => n.sort_order)) : 0;
    const row = {
      id: randomUUID(), user_id: uid, parent_id: parentId,
      name, kind, sort_order: maxOrder + 1024,
    };
    return { row, created: true };
  }

  function remember(row) {
    byId.set(row.id, row);
    const key = row.parent_id ?? 'ROOT';
    if (!childrenOf.has(key)) childrenOf.set(key, []);
    childrenOf.get(key).push(row);
  }

  for (const file of positional) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    for (const doc of data.docs) {
      const [l1, l2, ...l3rest] = doc.tree;
      const l3Name = l3rest.join(' / ');
      let parentId = null;
      for (const [name, kind] of [[l1, 'dir'], [l2, 'dir'], [l3Name, 'doc']]) {
        const r = ensureChild(parentId, name, kind);
        if (r.created) {
          const { error } = await sb.from('ds_nodes').insert(r.row);
          if (error) { console.error(`建节点 ${name} 失败: ${error.message}`); process.exit(1); }
          remember(r.row);
          if (kind === 'dir') createdDirs++; else createdDocs++;
          parentId = r.row.id;
        } else {
          parentId = r.node.id;
        }
      }
      const docId = parentId;
      const label = doc.tree.join(' / ');
      const oldHtml = notesByDoc.get(docId) ?? '';
      const oldCode = codesByDoc.get(docId) ?? '';
      const needNote = !!doc.noteHtml && (force || !oldHtml);
      const needCode = !!doc.code && (force || !oldCode);
      if (!needNote || !needCode) skipped++;
      if (needNote) {
        const { error } = await sb.from('ds_notes').upsert({ doc_id: docId, user_id: uid, html: doc.noteHtml });
        if (error) { console.error(`写笔记 ${label} 失败: ${error.message}`); process.exit(1); }
        updatedContent++;
      }
      if (needCode) {
        const { error } = await sb.from('ds_code').upsert({ doc_id: docId, user_id: uid, code: doc.code });
        if (error) { console.error(`写代码 ${label} 失败: ${error.message}`); process.exit(1); }
        updatedContent++;
      }
      console.log(`${(needNote || needCode) ? '写入' : '跳过'}「${label}」 note:${needNote ? '写' : '跳'} code:${needCode ? '写' : '跳'}`);
    }
  }
  console.log(`\n完成: 新建目录 ${createdDirs}, 新建文档 ${createdDocs}, 写入内容行 ${updatedContent}, 跳过 ${skipped}`);
  process.exit(0);
}

console.error('未知命令: ' + cmd);
process.exit(2);
