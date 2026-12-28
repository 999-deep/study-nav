// verify_note.mjs — 笔记上线后的二次检验（云端实况 vs patch 预期）
// 用法: node scripts/verify_note.mjs <cred.json> <docId> [patch.json] [期望代码字符数]
// 检验: ①ds_notes 长度与 patch.noteHtml 一致 ②html 里 imgId 与 Storage 对象一一对应
//       ③ds_code 长度是否为期望值（默认不检查）④打印备份目录提示
import { createClient } from '@supabase/supabase-js';
import { readFileSync, readdirSync } from 'node:fs';

const SUPABASE_URL = 'https://qvemohfojzawpnleyjsb.supabase.co';
const ANON_KEY = 'sb_publishable_VFalDAdNoIgd19oxlZ8wlw_AM-rv7Uq';

const [, , credPath, docId, patchPath, expCode] = process.argv;
if (!credPath || !docId) { console.error('用法: node scripts/verify_note.mjs <cred.json> <docId> [patch.json] [期望代码字符数]'); process.exit(2); }

const cred = JSON.parse(readFileSync(credPath, 'utf8'));
const sb = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
const { data: sess, error: loginErr } = await sb.auth.signInWithPassword({ email: cred.email, password: cred.password });
if (loginErr) { console.error('登录失败: ' + loginErr.message); process.exit(1); }
const uid = sess.user.id;

let fail = 0;
const ok = (c, msg) => { console.log((c ? '  OK   ' : '  FAIL ') + msg); if (!c) fail++; };

const { data: note } = await sb.from('ds_notes').select('html,updated_at').eq('doc_id', docId).maybeSingle();
const html = note?.html ?? '';
console.log(`docId=${docId}  note=${html.length}ch  updated_at=${note?.updated_at ?? '-'}`);

if (patchPath) {
  const p = JSON.parse(readFileSync(patchPath, 'utf8')).patches[0];
  ok(p.noteHtml.length === html.length, `云端 html 长度 == patch 预期（${p.noteHtml.length}ch）`);
  const ids = [...html.matchAll(/data-img-id="([^"]+)"/g)].map(m => m[1]);
  const pIds = p.images.map(i => i.imgId);
  ok(ids.length === pIds.length && ids.every((x, i) => x === pIds[i]), `html 里 ${ids.length} 个 imgId 与 patch 一致`);
}

const ids = [...html.matchAll(/data-img-id="([^"]+)"/g)].map(m => m[1]);
const { data: files } = await sb.storage.from('ds-images').list(`${uid}/${docId}`, { limit: 1000 });
const names = new Set((files ?? []).map(f => f.name));
const missing = ids.filter(i => !names.has(i));
const extra = [...names].filter(n => !ids.includes(n));
ok(missing.length === 0, `Storage 里 ${names.size} 个对象覆盖 html 全部 imgId（缺 ${missing.length}）` + (missing.length ? ' 缺:' + missing.join(',') : ''));
if (extra.length) console.log(`  note   Storage 有 ${extra.length} 个孤儿对象（历史残留，可忽略）`);

const { data: code } = await sb.from('ds_code').select('code').eq('doc_id', docId).maybeSingle();
const cl = (code?.code ?? '').length;
if (expCode) ok(cl === Number(expCode), `ds_code 长度 ${cl} == 期望 ${expCode}（未被改动）`);
else console.log(`  note   ds_code=${cl}ch（未给期望值，仅记录）`);

try {
  const dirs = readdirSync('scripts/_note_backups').sort();
  console.log(`  note   备份目录共 ${dirs.length} 个，最近：${dirs.slice(-2).join(', ')}`);
} catch { console.log('  note   未找到 _note_backups'); }

console.log(fail === 0 ? '\nVERDICT: PASS' : `\nVERDICT: FAIL (${fail} 项)`);
process.exit(fail === 0 ? 0 : 1);
