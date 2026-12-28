// note_patch.mjs — 批次3 笔记升级专用工具（只动 ds_notes + ds-images，永不写 ds_code）
// 用法:
//   node scripts/note_patch.mjs <cred.json> show "<A / B / C>" [out.html]    # 读取某篇笔记（按目录树定位）
//   node scripts/note_patch.mjs <cred.json> apply <patch.json> [--dry-run]   # 升级笔记 + 上传截图
//
// patch.json 格式:
// {
//   "patches": [
//     {
//       "tree": ["第7章 查找", "7.2 顺序查找与折半查找", "折半查找"],  // 按名称逐级定位到 doc
//       "docId": "可选，给了就直接用（优先于 tree）",
//       "noteHtml": "<p>...</p>",
//       "images": [ { "imgId": "uuid", "path": "D:/bili-notes/.../f_000123.jpg" } ]
//     }
//   ]
// }
// 安全: apply 前把旧笔记备份到 scripts/_note_backups/<时间戳>/<docId>.html；ds_code 一行都不碰。
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';

const SUPABASE_URL = 'https://qvemohfojzawpnleyjsb.supabase.co';
const ANON_KEY = 'sb_publishable_VFalDAdNoIgd19oxlZ8wlw_AM-rv7Uq';

const credPath = process.argv[2];
const cmd = process.argv[3];
if (!credPath || !cmd) {
  console.error('用法: node scripts/note_patch.mjs <cred.json> show "<A / B / C>"|apply <patch.json> [--dry-run]');
  process.exit(2);
}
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

/** 按目录名逐级定位；返回 { node } 或 { error } */
function resolveByTree(tree) {
  let parentId = null;
  for (let i = 0; i < tree.length; i++) {
    const list = childrenOf.get(parentId ?? 'ROOT') ?? [];
    const hit = list.find(n => n.name === tree[i]);
    if (!hit) {
      const near = list.map(n => n.name).join(' | ');
      return { error: `第${i + 1}级找不到「${tree[i]}」；该层现有: ${near}` };
    }
    parentId = hit.id;
  }
  const node = byId.get(parentId);
  if (node.kind !== 'doc') return { error: `「${pathOf(node.id)}」是 ${node.kind}，不是 doc` };
  return { node };
}

if (cmd === 'show') {
  const path = process.argv[4];
  const outFile = process.argv[5];
  const tree = path.split('/').map(s => s.trim()).filter(Boolean);
  const r = resolveByTree(tree);
  if (r.error) { console.error(r.error); process.exit(1); }
  const { data: note } = await sb.from('ds_notes').select('html').eq('doc_id', r.node.id).maybeSingle();
  const { data: code } = await sb.from('ds_code').select('code').eq('doc_id', r.node.id).maybeSingle();
  const html = note?.html ?? '';
  console.log(`路径: ${pathOf(r.node.id)}`);
  console.log(`笔记: ${html.length} 字符, 代码: ${(code?.code ?? '').length} 字符`);
  if (outFile) {
    writeFileSync(outFile, `<!-- 路径: ${pathOf(r.node.id)} -->\n${html}\n`, 'utf8');
    console.log(`已写入 ${outFile}`);
  } else {
    console.log(html);
  }
  process.exit(0);
}

if (cmd === 'apply') {
  const patchPath = process.argv[4];
  const dryRun = process.argv.includes('--dry-run');
  if (!patchPath) { console.error('缺少 patch.json 路径'); process.exit(2); }
  const data = JSON.parse(readFileSync(patchPath, 'utf8'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupDir = join('scripts', '_note_backups', stamp);
  let changed = 0;
  const usedImgIds = new Set();

  for (const p of data.patches ?? []) {
    let node;
    if (p.docId) {
      node = byId.get(p.docId);
      if (!node) { console.error(`docId ${p.docId} 不在云端节点里`); process.exit(1); }
    } else {
      const r = resolveByTree(p.tree);
      if (r.error) { console.error(r.error); process.exit(1); }
      node = r.node;
    }
    if (!node.kind || node.kind !== 'doc') { console.error(`${pathOf(node.id)} 不是 doc`); process.exit(1); }
    const label = pathOf(node.id);
    const { data: oldNote } = await sb.from('ds_notes').select('html').eq('doc_id', node.id).maybeSingle();
    const oldHtml = oldNote?.html ?? '';
    if (!p.noteHtml) { console.error(`「${label}」缺少 noteHtml`); process.exit(1); }

    // 校验 HTML 里引用的 imgId 都在 images 清单里
    for (const m of p.noteHtml.matchAll(/data-img-id="([^"]+)"/g)) {
      if (!(p.images ?? []).some(im => im.imgId === m[1])) {
        console.error(`「${label}」HTML 引用了未提供的 imgId: ${m[1]}`);
        process.exit(1);
      }
    }
    console.log(`\n「${label}」 doc_id=${node.id}`);
    console.log(`  旧笔记 ${oldHtml.length} 字符 → 新笔记 ${p.noteHtml.length} 字符，截图 ${(p.images ?? []).length} 张`);
    if (dryRun) { continue; }
    mkdirSync(backupDir, { recursive: true });
    writeFileSync(join(backupDir, `${node.id}.html`), oldHtml, 'utf8');

    const { error: ne } = await sb.from('ds_notes')
      .upsert({ doc_id: node.id, user_id: uid, html: p.noteHtml });
    if (ne) { console.error(`写笔记失败: ${ne.message}`); process.exit(1); }
    for (const im of p.images ?? []) {
      if (usedImgIds.has(im.imgId)) { console.error(`imgId 重复: ${im.imgId}`); process.exit(1); }
      usedImgIds.add(im.imgId);
      if (!existsSync(im.path)) { console.error(`截图文件不存在: ${im.path}`); process.exit(1); }
      const buf = readFileSync(im.path);
      const ext = basename(im.path).toLowerCase();
      const contentType = ext.endsWith('.png') ? 'image/png' : 'image/jpeg';
      const { error: se } = await sb.storage.from('ds-images')
        .upload(`${uid}/${node.id}/${im.imgId}`, buf, { upsert: true, contentType });
      if (se) { console.error(`传图 ${im.imgId} 失败: ${se.message}`); process.exit(1); }
      console.log(`  截图已上传 ${im.imgId} (${(buf.length / 1024).toFixed(0)}KB) ← ${basename(im.path)}`);
    }
    changed++;
  }
  if (!dryRun) {
    console.log(`\n完成: ${changed} 篇笔记已更新；旧笔记备份在 ${backupDir}`);
    console.log('ds_code 未做任何写入。');
  } else {
    console.log('\n[dry-run] 未写任何数据。');
  }
  process.exit(0);
}

console.error('未知命令: ' + cmd);
process.exit(2);
