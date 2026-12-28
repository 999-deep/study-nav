/* ============================================================
 * cloud-sync.js — 云同步账号（Supabase Auth + Postgres + Realtime）
 * 全站注入：每页右下角一个「☁ 云同步」胶囊 + 登录/注册弹窗
 *
 * 同步内容：错题本 cuotiben_v1、各站已做/标记/自测进度、打卡记录、
 *           导航收藏、主题/字号等偏好（完整键清单见 SYNC_EXACT / SYNC_PREFIX）
 * 不泄露：Supabase 登录态（ctb_supabase_auth_v1）、本机设备号、待上传队列
 *
 * 云端表：public.study_kv(user_id, key, value, updated_at, device, rev)
 *         public.study_state(user_id, rev, updated_at)  ← 只作 Realtime 信号
 * 建表 SQL 见同目录 supabase-schema.sql（在 Supabase SQL Editor 执行一次）
 * ============================================================ */
(function () {
  'use strict';

  /* ===== 默认云配置：在 Supabase 建好项目后把 URL 和 anon public key 填在这里 ===== */
  var DEFAULT_CFG = {
    url: 'https://qvemohfojzawpnleyjsb.supabase.co', // 与 kaoyan-vocab5 / ds-code-notes / cn-net-notes 共用同一 Supabase 项目
    anonKey: 'sb_publishable_VFalDAdNoIgd19oxlZ8wlw_AM-rv7Uq' // 公开的 publishable key（可放前端）
  };

  /* ===== 同步键清单 ===== */
  var SYNC_EXACT = [
    'cuotiben_v1', 'cuotiben_attempts_v1', 'learnNavFavs',
    'relax1000.mastered',
    'ky_theme', 'ky_font', 'ky_done', 'ky_checkins', 'ky_wordbook', 'ky_favs', 'ky_study_marks', 'ky_zh_hidden', 'ky_wb_page', 'ky_dict_history',
    'v5theme',
    'jimie_done', 'jimie_theme',
    'jmla-done', 'jmla-theme',
    'tiku-marks', 'tiku-chstats', 'tiku-scroll', 'tiku-theme',
    'ds_days', 'ds_reads', 'ds_font', 'ds_night',
    'os408-done',
    'coa-checkin', 'coa-exp', 'coa-font', 'coa-theme', 'coa-visited',
    'cn404_checkins', 'cn404_selftest', 'cn404_visited', 'cn404_font', 'cn404_theme'
  ];
  var SYNC_PREFIX = ['os408-quiz-'];
  var NOT_SYNC = ['ds_device_id', 'ctb_cloud_cfg_v1', 'ctb_cloud_meta_v1', 'ctb_cloud_pending_v1', 'ctb_cloud_device_v1', 'ctb_supabase_auth_v1', 'ky_supabase'];

  var ARRAY_UNION = ['ds_days', 'coa-checkin', 'cn404_checkins', 'learnNavFavs', 'coa-visited', 'cn404_visited', 'ky_wordbook', 'ky_favs', 'ky_dict_history'];
  var MAP_MERGE = ['jimie_done', 'jmla-done', 'tiku-marks', 'tiku-chstats', 'os408-done', 'coa-exp', 'cn404_selftest', 'relax1000.mastered', 'ky_done', 'ky_checkins'];

  var META_KEY = 'ctb_cloud_meta_v1';
  var PENDING_KEY = 'ctb_cloud_pending_v1';
  var CFG_KEY = 'ctb_cloud_cfg_v1';
  var DEVICE_KEY = 'ctb_cloud_device_v1';
  var OLD_AUTH_STORAGE_KEY = 'ctb_supabase_auth_v1';
  // 与 kaoyan-vocab5 / dict 共用同一个 Supabase 会话存在 localStorage 的键，登录一次全站通用
  function authStorageKey(url) {
    try { return 'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token'; }
    catch (e) { return 'sb-qvemohfojzawpnleyjsb-auth-token'; }
  }
  // 复用项目里已经建好的 user_progress 表存全站键值（不再依赖尚未创建的 study_kv/study_state）
  var KV_TABLE = 'user_progress';
  var KV_PREFIX = 'ctb-kv:';
  var POLL_MS = 8000;

  var state = {
    cfg: null,
    sb: null,
    session: null,
    user: null,
    startedUid: null,
    channel: null,
    status: 'idle',
    lastError: '',
    lastRev: 0,
    metaUid: null,
    lastSyncAt: 0,
    pending: {},        // { key: true }
    pulling: false,
    pushing: false,
    applying: false,    // 正在把云端值写入本地
    dispatching: false, // 正在派发合成 storage 事件
    realtimeOk: false,
    modalView: '',
    modalMsg: null,     // { type:'ok'|'err', text:'' }
    authBusy: false,
    timer: null,
    pollBusy: false
  };

  /* ===== 小工具 ===== */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function safeDel(k) { try { localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function readJSON(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function isPlainObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTime(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function getDeviceId() {
    var id = safeGet(DEVICE_KEY);
    if (!id) {
      id = 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      safeSet(DEVICE_KEY, id);
    }
    return id;
  }
  var DEVICE_ID = getDeviceId();

  function isSyncKey(k) {
    if (!k || typeof k !== 'string') return false;
    if (NOT_SYNC.indexOf(k) >= 0) return false;
    if (k.indexOf('sb-') === 0 || k.indexOf('ctb_cloud_') === 0 || k.indexOf('ctb_supabase') === 0) return false;
    if (SYNC_EXACT.indexOf(k) >= 0) return true;
    for (var i = 0; i < SYNC_PREFIX.length; i++) {
      if (k.indexOf(SYNC_PREFIX[i]) === 0) return true;
    }
    return false;
  }
  function enumerateLocalSyncKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (isSyncKey(k)) out.push(k);
      }
    } catch (e) {}
    return out;
  }

  /* ===== 首次登录/新设备时的键级合并（云端与本地都有数据时用） ===== */
  function mergeValue(key, localVal, remoteVal) {
    if (localVal === undefined) localVal = null;
    if (remoteVal === undefined) remoteVal = null;
    if (localVal === null || localVal === '') return remoteVal;
    if (remoteVal === null || remoteVal === '') return localVal;
    if (localVal === remoteVal) return localVal;
    try {
      if (key === 'cuotiben_v1') {
        var a = JSON.parse(localVal), b = JSON.parse(remoteVal);
        if (!isPlainObj(a) || !isPlainObj(b)) return localVal;
        var items = {};
        Object.keys(b.items || {}).forEach(function (k) { items[k] = b.items[k]; });
        Object.keys(a.items || {}).forEach(function (k) {
          var li = a.items[k], ri = items[k];
          if (!ri) { items[k] = li; return; }
          if (li && ((+li.addedAt || 0) >= (+ri.addedAt || 0))) items[k] = li;
        });
        return JSON.stringify({
          version: 1,
          updatedAt: Math.max(+a.updatedAt || 0, +b.updatedAt || 0),
          items: items
        });
      }
      if (key === 'cuotiben_attempts_v1') {
        var ldoc = JSON.parse(localVal), rdoc = JSON.parse(remoteVal);
        if (!isPlainObj(ldoc) || !isPlainObj(rdoc)) return localVal;
        var adoc = { version: 1, updatedAt: Math.max(+ldoc.updatedAt || 0, +rdoc.updatedAt || 0), items: {} };
        function mergeAttemptDoc(src) {
          Object.keys((src && src.items) || {}).forEach(function (uid) {
            var r = src.items[uid];
            if (!isPlainObj(r)) return;
            var dst = adoc.items[uid] || (adoc.items[uid] = { devices: {} });
            if (!isPlainObj(dst.devices)) dst.devices = {};
            var devs = isPlainObj(r.devices) ? r.devices : {};
            Object.keys(devs).forEach(function (d) {
              var dv = devs[d];
              if (!isPlainObj(dv)) return;
              var cur = dst.devices[d] || (dst.devices[d] = { n: 0, r: 0, w: 0, first: 0, last: 0 });
              cur.n = Math.max(+cur.n || 0, +dv.n || 0);
              cur.r = Math.max(+cur.r || 0, +dv.r || 0);
              cur.w = Math.max(+cur.w || 0, +dv.w || 0);
              var df = +dv.first || 0, dl = +dv.last || 0;
              if (df && (!cur.first || df < cur.first)) cur.first = df;
              if (dl > (+cur.last || 0)) cur.last = dl;
            });
          });
        }
        mergeAttemptDoc(rdoc);
        mergeAttemptDoc(ldoc);
        return JSON.stringify(adoc);
      }
      if (ARRAY_UNION.indexOf(key) >= 0) {
        var la = JSON.parse(localVal), ra = JSON.parse(remoteVal);
        if (!Array.isArray(la) || !Array.isArray(ra)) return localVal;
        var arr = la.slice();
        var seen = {};
        arr.forEach(function (x) { seen[typeof x === 'string' ? x : JSON.stringify(x)] = 1; });
        ra.forEach(function (x) {
          var k = typeof x === 'string' ? x : JSON.stringify(x);
          if (!seen[k]) { seen[k] = 1; arr.push(x); }
        });
        if (key === 'ds_days') arr.sort();
        return JSON.stringify(arr);
      }
      if (key === 'ds_reads') {
        var lr = JSON.parse(localVal), rr = JSON.parse(remoteVal);
        if (!isPlainObj(lr) || !isPlainObj(rr)) return localVal;
        var rout = {};
        Object.keys(rr).forEach(function (p) { rout[p] = Array.isArray(rr[p]) ? rr[p].slice() : []; });
        Object.keys(lr).forEach(function (p) {
          var cur = Array.isArray(lr[p]) ? lr[p].slice() : [];
          var have = {};
          cur.forEach(function (x) { have[typeof x === 'string' ? x : JSON.stringify(x)] = 1; });
          (rout[p] || []).forEach(function (x) {
            var k = typeof x === 'string' ? x : JSON.stringify(x);
            if (!have[k]) { have[k] = 1; cur.push(x); }
          });
          rout[p] = cur;
        });
        return JSON.stringify(rout);
      }
      if (MAP_MERGE.indexOf(key) >= 0 || key.indexOf('os408-quiz-') === 0) {
        var lm = JSON.parse(localVal), rm = JSON.parse(remoteVal);
        if (!isPlainObj(lm) || !isPlainObj(rm)) return localVal;
        var mout = {};
        Object.keys(rm).forEach(function (k) { mout[k] = rm[k]; });
        Object.keys(lm).forEach(function (k) {
          if (!(k in mout)) { mout[k] = lm[k]; return; }
          if (key === 'tiku-chstats' && isPlainObj(lm[k]) && isPlainObj(mout[k])) {
            mout[k] = Object.assign({}, mout[k], lm[k], {
              marked: Math.max(+lm[k].marked || 0, +mout[k].marked || 0)
            });
          } else if (key === 'cn404_selftest' && isPlainObj(lm[k]) && isPlainObj(mout[k])) {
            var lb = +(lm[k].best), rb = +(mout[k].best);
            var useLocal = (isFinite(lb) ? lb : -1) >= (isFinite(rb) ? rb : -1);
            mout[k] = useLocal ? Object.assign({}, mout[k], lm[k]) : Object.assign({}, lm[k], mout[k]);
          } else {
            mout[k] = lm[k];
          }
        });
        return JSON.stringify(mout);
      }
    } catch (e) {}
    return localVal;
  }

  /* ===== 配置 ===== */
  function normalizeUrl(u) { return String(u || '').trim().replace(/\/+$/, ''); }
  function loadCfg() {
    var saved = readJSON(CFG_KEY, null);
    if (saved && saved.url && saved.anonKey) {
      return { url: normalizeUrl(saved.url), anonKey: String(saved.anonKey).trim(), custom: true };
    }
    if (DEFAULT_CFG.url && DEFAULT_CFG.anonKey) {
      return { url: normalizeUrl(DEFAULT_CFG.url), anonKey: String(DEFAULT_CFG.anonKey).trim(), custom: false };
    }
    return null;
  }

  /* ===== 待上传队列 & 元数据 ===== */
  function loadPending() {
    var arr = readJSON(PENDING_KEY, []);
    var m = {};
    (Array.isArray(arr) ? arr : []).forEach(function (k) { if (isSyncKey(k)) m[k] = true; });
    state.pending = m;
  }
  function savePending() {
    writeJSON(PENDING_KEY, Object.keys(state.pending));
  }
  function loadMeta() {
    return readJSON(META_KEY, {}) || {};
  }
  function saveMeta() {
    writeJSON(META_KEY, {
      uid: state.metaUid || '',
      lastRev: state.lastRev || 0,
      lastSyncAt: state.lastSyncAt || 0,
      lastError: state.lastError || ''
    });
  }

  /* ===== 状态 & 错误 ===== */
  function errText(e) {
    var msg = (e && (e.message || e.error_description || e.msg)) ? String(e.message || e.error_description || e.msg) : String(e || '');
    if (/Invalid login credentials/i.test(msg)) return '邮箱或密码不正确。';
    if (/Email not confirmed/i.test(msg)) return '这个邮箱还没完成验证。请去邮箱点确认链接；或让站长在 Supabase 关闭 Confirm email。';
    if (/User already registered|already been registered/i.test(msg)) return '该邮箱已注册，请直接切到「登录」。';
    if (/Password should be at least|password.*6/i.test(msg)) return '密码至少 6 位。';
    if (/Unable to validate email|invalid.*email/i.test(msg)) return '邮箱格式不正确。';
    if (/Invalid API key|No API key|apikey/i.test(msg)) return 'anon public key 不正确，请检查云配置。';
    if (/Failed to fetch|NetworkError|fetch failed|Load failed/i.test(msg)) return '连不上云端：请检查网络，或确认 Project URL 是否正确。';
    if (/JWT expired|invalid JWT|401/i.test(msg)) return '登录已过期，请重新登录。';
    if (/relation .*study_kv.* does not exist|study_state.*does not exist/i.test(msg)) return '云端数据表还没建：请确认 Supabase 项目有 user_progress 表（已有项目可直接用）。';
    if (/row-level security/i.test(msg)) return '云端权限策略不对：请确认已登录，且 user_progress 表允许本人读写。';
    return msg || '未知错误';
  }
  function handleSyncError(e) {
    state.status = 'error';
    state.lastError = errText(e);
    saveMeta();
    console.warn('[ctb-cloud] sync error:', e);
    renderPill();
    refreshModal();
  }

  /* ===== 云端操作 ===== */
  function applyRemoteToLocal(key, value) {
    var old = safeGet(key);
    var next = (value === null || value === undefined) ? null : String(value);
    if (old === next) return false;
    state.applying = true;
    try {
      if (next === null) safeDel(key); else safeSet(key, next);
    } finally { state.applying = false; }
    // 让同页脚本（错题本按钮/计数、数据结构打卡等）刷新 UI
    state.dispatching = true;
    try {
      var ev;
      try { ev = new StorageEvent('storage', { key: key, oldValue: old, newValue: next, storageArea: window.localStorage }); }
      catch (e2) { ev = new Event('storage'); try { ev.key = key; ev.newValue = next; ev.oldValue = old; } catch (e3) {} }
      window.dispatchEvent(ev);
    } catch (e) { /* ignore */ } finally { state.dispatching = false; }
    return true;
  }

  function parseCloudRow(row) {
    if (!row || !row.book_id || row.book_id.indexOf(KV_PREFIX) !== 0) return null;
    var key = row.book_id.slice(KV_PREFIX.length);
    var d = row.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = null; } }
    if (!isPlainObj(d)) return null;
    return {
      key: key,
      value: (d.v === null || d.v === undefined) ? null : String(d.v),
      rev: +d.rev || 0,
      device: d.device || ''
    };
  }

  async function fetchServerState(uid) {
    var res = await state.sb.from(KV_TABLE)
      .select('book_id,rev:data->>rev')
      .eq('user_id', uid)
      .like('book_id', KV_PREFIX + '%')
      .limit(2000);
    if (res.error) throw res.error;
    var maxRev = 0;
    (res.data || []).forEach(function (r) {
      var rev = +r.rev || 0;
      if (rev > maxRev) maxRev = rev;
    });
    return maxRev;
  }

  async function pushKeys(keys) {
    if (!state.sb || !state.user || !keys.length) return 0;
    var uid = state.user.id;
    var baseRev = Math.max(Date.now() * 1000, (state.lastRev || 0) + 1);
    var now = Date.now();
    var rows = keys.map(function (k, i) {
      return {
        user_id: uid,
        book_id: KV_PREFIX + k,
        data: { v: safeGet(k), device: DEVICE_ID, rev: baseRev + i, at: now }
      };
    });
    var res = await state.sb.from(KV_TABLE)
      .upsert(rows, { onConflict: 'user_id,book_id' })
      .select('book_id');
    if (res.error) throw res.error;
    state.lastRev = baseRev + keys.length - 1;
    saveMeta();
    return (res.data || []).length;
  }

  async function fetchAllCloudRows(uid) {
    var res = await state.sb.from(KV_TABLE)
      .select('book_id,data')
      .eq('user_id', uid)
      .like('book_id', KV_PREFIX + '%')
      .order('book_id', { ascending: true })
      .limit(2000);
    if (res.error) throw res.error;
    return res.data || [];
  }

  async function initialMerge(uid) {
    var rows = (await fetchAllCloudRows(uid)).map(parseCloudRow).filter(Boolean);
    var maxRev = 0;
    var remoteMap = {};
    rows.forEach(function (r) {
      remoteMap[r.key] = r;
      if (r.rev > maxRev) maxRev = r.rev;
    });

    var localKeys = enumerateLocalSyncKeys();
    if (rows.length === 0) {
      // 云端还是空的：把本机全部同步项传上去
      state.lastRev = 0;
      if (localKeys.length) await pushKeys(localKeys);
      else state.lastRev = maxRev;
      state.metaUid = uid;
      saveMeta();
      return;
    }

    var remoteKeys = Object.keys(remoteMap).filter(isSyncKey);
    var keys = [];
    var seen = {};
    localKeys.concat(remoteKeys).forEach(function (k) {
      if (!seen[k]) { seen[k] = 1; keys.push(k); }
    });

    var toPush = [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var localVal = safeGet(k);
      var rv = remoteMap[k] ? remoteMap[k].value : null;
      var merged = mergeValue(k, localVal, rv);
      if (merged !== localVal) applyRemoteToLocal(k, merged);
      if (merged !== rv) toPush.push(k);
    }
    state.lastRev = maxRev;
    state.metaUid = uid;
    saveMeta();
    if (toPush.length) await pushKeys(toPush);
  }

  async function pullIncremental() {
    if (!state.sb || !state.user || state.pulling) return 0;
    state.pulling = true;
    renderPill();
    var applied = 0;
    try {
      var uid = state.user.id;
      var rows = (await fetchAllCloudRows(uid)).map(parseCloudRow).filter(Boolean);
      var maxRev = state.lastRev || 0;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (row.rev > maxRev) maxRev = row.rev;
        if (row.device === DEVICE_ID) continue;       // 自己刚传的，本地已是最新
        if (!isSyncKey(row.key)) continue;
        if (row.rev <= (state.lastRev || 0)) continue;
        if (applyRemoteToLocal(row.key, row.value)) applied++;
      }
      state.lastRev = maxRev;
      if (applied) {
        state.lastSyncAt = Date.now();
        if (state.status !== 'syncing') state.status = 'synced';
      }
      saveMeta();
      return applied;
    } finally {
      state.pulling = false;
      renderPill();
    }
  }

  async function flushDirty() {
    if (!state.sb || !state.user || state.pushing) return 0;
    var keys = Object.keys(state.pending).filter(isSyncKey);
    if (!keys.length) return 0;
    if (!navigator.onLine) {
      state.status = 'offline';
      renderPill();
      return 0;
    }
    // 取出快照并从 pending 移除（推送期间的新改动会再次入队）
    var snapshot = keys.slice();
    keys.forEach(function (k) { delete state.pending[k]; });
    savePending();
    state.pushing = true;
    renderPill();
    try {
      await pushKeys(snapshot);
      state.lastSyncAt = Date.now();
      state.lastError = '';
      state.status = 'synced';
      saveMeta();
      return snapshot.length;
    } catch (e) {
      snapshot.forEach(function (k) { if (!state.pending[k]) state.pending[k] = true; });
      savePending();
      handleSyncError(e);
      return 0;
    } finally {
      state.pushing = false;
      renderPill();
      refreshModal();
    }
  }

  var flushTimer = null;
  function scheduleFlush(delay) {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(function () {
      flushTimer = null;
      if (state.sb && state.user) flushDirty();
    }, typeof delay === 'number' ? delay : 650);
  }

  async function checkServerRev() {
    if (!state.sb || !state.user || state.pulling || state.pollBusy) return;
    if (!navigator.onLine) { renderPill(); return; }
    state.pollBusy = true;
    try {
      var rev = await fetchServerState(state.user.id);
      if (rev > (state.lastRev || 0)) {
        await pullIncremental();
        refreshModal();
      }
    } catch (e) {
      // 轮询失败不打扰，等下次
    } finally {
      state.pollBusy = false;
    }
  }

  async function manualSync() {
    if (!state.sb || !state.user) return;
    state.status = 'syncing';
    state.lastError = '';
    renderPill();
    refreshModal();
    try {
      if (state.metaUid !== state.user.id) {
        await initialMerge(state.user.id);
      }
      await pullIncremental();
      await flushDirty();
      state.lastSyncAt = Date.now();
      state.status = 'synced';
      state.lastError = '';
      saveMeta();
    } catch (e) {
      handleSyncError(e);
    }
    renderPill();
    refreshModal();
  }

  /* ===== Realtime 信号（复用 user_progress，不依赖 study_state；用 8s 轮询） ===== */
  function subscribeRealtime(uid) {
    state.realtimeOk = false;
  }

  /* ===== 启动/停止会话 ===== */
  function cleanupSession() {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    if (state.channel && state.sb) {
      try { state.sb.removeChannel(state.channel); } catch (e) {}
    }
    state.channel = null;
    state.startedUid = null;
    state.realtimeOk = false;
  }

  function startTimers() {
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(function () {
      if (!state.user) return;
      if (document.visibilityState === 'visible') {
        if (Object.keys(state.pending).length) flushDirty();
        checkServerRev();
      }
    }, POLL_MS);
  }

  async function startSession(session) {
    if (!state.sb || !session || !session.user) return;
    state.session = session;
    var uid = session.user.id;
    if (state.startedUid === uid) {
      state.user = session.user;
      renderPill();
      return;
    }
    cleanupSession();
    state.user = session.user;
    state.startedUid = uid;
    state.status = 'syncing';
    state.lastError = '';
    renderPill();
    refreshModal();

    var meta = loadMeta();
    if (meta.uid === uid) {
      state.metaUid = uid;
      state.lastRev = +meta.lastRev || 0;
      state.lastSyncAt = +meta.lastSyncAt || 0;
    } else {
      state.metaUid = null;
      state.lastRev = 0;
      state.lastSyncAt = 0;
    }

    subscribeRealtime(uid);
    startTimers();

    try {
      if (state.metaUid !== uid) {
        await initialMerge(uid);
      }
      await pullIncremental();
      await flushDirty();
      state.lastSyncAt = Date.now();
      state.status = 'synced';
      state.lastError = '';
      saveMeta();
    } catch (e) {
      handleSyncError(e);
    }
    renderPill();
    refreshModal();
  }

  function stopSession() {
    cleanupSession();
    state.user = null;
    state.session = null;
    state.status = 'signedout';
    state.modalView = '';
    renderPill();
    refreshModal();
  }

  /* ===== 本地写入拦截 ===== */
  function onLocalSet(k, newVal, oldVal) {
    if (state.applying || state.dispatching) return;
    if (!isSyncKey(k)) return;
    if (oldVal !== null && String(newVal) === oldVal) return;
    state.pending[k] = true;
    savePending();
    renderPill();
    scheduleFlush(650);
  }
  function onLocalRemove(k, oldVal) {
    if (state.applying || state.dispatching) return;
    if (!isSyncKey(k)) return;
    if (oldVal === null) return;
    state.pending[k] = true;
    savePending();
    renderPill();
    scheduleFlush(650);
  }

  function installStorageHook() {
    try {
      var proto = Storage.prototype;
      if (!proto.__ctbCloudPatched) {
        var origSet = proto.setItem;
        var origRemove = proto.removeItem;
        proto.setItem = function (k, v) {
          var old = null;
          try { old = this.getItem(k); } catch (e) {}
          origSet.call(this, k, v);
          try {
            if (this === window.localStorage) onLocalSet(String(k), String(v), old);
          } catch (e) {}
        };
        proto.removeItem = function (k) {
          var old = null;
          try { old = this.getItem(k); } catch (e) {}
          origRemove.call(this, k);
          try {
            if (this === window.localStorage) onLocalRemove(String(k), old);
          } catch (e) {}
        };
        proto.__ctbCloudPatched = true;
      }
    } catch (e) {}

    // 同一浏览器其它标签页改了本地存储 → 也排队推送
    window.addEventListener('storage', function (e) {
      if (state.applying || state.dispatching) return;
      if (!e || e.key === null) return;
      if (!isSyncKey(e.key)) return;
      state.pending[e.key] = true;
      savePending();
      renderPill();
      scheduleFlush(650);
    });
  }

  /* ===== 页面关闭前尽量把待上传队列送出去 ===== */
  function flushKeepalive() {
    if (!state.user || !state.session || !state.session.access_token || !navigator.onLine) return;
    var keys = Object.keys(state.pending).filter(isSyncKey);
    if (!keys.length || !state.cfg) return;
    var baseRev = Math.max(Date.now() * 1000, (state.lastRev || 0) + 1);
    var now = Date.now();
    var rows = keys.map(function (k, i) {
      return {
        user_id: state.user.id,
        book_id: KV_PREFIX + k,
        data: { v: safeGet(k), device: DEVICE_ID, rev: baseRev + i, at: now }
      };
    });
    try {
      fetch(state.cfg.url + '/rest/v1/' + KV_TABLE + '?on_conflict=user_id,book_id', {
        method: 'POST',
        keepalive: true,
        headers: {
          'apikey': state.cfg.anonKey,
          'Authorization': 'Bearer ' + state.session.access_token,
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify(rows)
      }).then(function () {
        keys.forEach(function (k) { delete state.pending[k]; });
        savePending();
      }).catch(function () {});
    } catch (e) {}
  }

  /* ===== UI ===== */
  function injectCss(base) {
    if (document.getElementById('ctbCloudCss')) return;
    var l = document.createElement('link');
    l.id = 'ctbCloudCss';
    l.rel = 'stylesheet';
    l.href = base + 'cloud-sync.css';
    (document.head || document.documentElement).appendChild(l);
  }

  function ensurePill() {
    if (document.getElementById('ctbCloudPill')) return;
    var b = document.createElement('button');
    b.id = 'ctbCloudPill';
    b.type = 'button';
    b.className = 'ctb-cloud-pill';
    b.innerHTML = '<span class="ctb-cloud-dot"></span><span id="ctbCloudPillText">☁ 云同步</span>';
    b.addEventListener('click', function () { openModal(); });
    document.body.appendChild(b);
    positionPill();
    window.addEventListener('resize', positionPill);
    setTimeout(positionPill, 500);
    setTimeout(positionPill, 1500);
  }

  function positionPill() {
    var pill = document.getElementById('ctbCloudPill');
    if (!pill) return;
    if (document.body && document.body.id === 'cpTop') {
      pill.style.bottom = '22px';
      pill.style.right = '18px';
      return;
    }
    var fab = document.getElementById('ctbFab');
    if (fab) {
      var r = fab.getBoundingClientRect();
      var bottom = window.innerHeight - r.top + 10;
      pill.style.bottom = Math.max(16, Math.round(bottom)) + 'px';
      pill.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';
    } else {
      pill.style.bottom = '78px';
      pill.style.right = '18px';
    }
  }

  function ensureModal() {
    if (document.getElementById('ctbCloudMask')) return;
    var mask = document.createElement('div');
    mask.id = 'ctbCloudMask';
    mask.className = 'ctb-cloud-mask';
    mask.hidden = true;
    mask.innerHTML =
      '<div class="ctb-cloud-modal" role="dialog" aria-modal="true" aria-label="云同步账号">' +
        '<div class="ctb-cloud-head"><b>☁ 云同步账号</b><button type="button" class="ctb-cloud-x" id="ctbCloudX" aria-label="关闭">×</button></div>' +
        '<div class="ctb-cloud-body" id="ctbCloudBody"></div>' +
      '</div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) { if (e.target === mask) closeModal(); });
    document.getElementById('ctbCloudX').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !mask.hidden) closeModal();
    });
  }

  function defaultView() {
    if (!state.cfg) return 'config';
    if (state.user) return 'account';
    return 'login';
  }
  function openModal(view) {
    ensureModal();
    state.modalView = view || defaultView();
    state.modalMsg = null;
    var mask = document.getElementById('ctbCloudMask');
    mask.hidden = false;
    renderModal();
  }
  function closeModal() {
    var mask = document.getElementById('ctbCloudMask');
    if (mask) mask.hidden = true;
    state.modalView = '';
    state.modalMsg = null;
  }
  function refreshModal() {
    var mask = document.getElementById('ctbCloudMask');
    if (mask && !mask.hidden) renderModal();
  }

  function pillState() {
    if (!state.cfg) return { cls: '', text: '☁ 设置云同步', title: '点击设置云同步账号' };
    if (!state.user) return { cls: '', text: '☁ 登录云同步', title: '点击登录 / 注册云同步账号' };
    var n = Object.keys(state.pending).length;
    var mail = state.user.email || '';
    if (state.status === 'error') return { cls: 'is-err', text: '⚠ 同步失败', title: '同步失败：' + state.lastError };
    if (!navigator.onLine) return { cls: 'is-busy', text: '☁ 离线', title: '当前离线，联网后自动同步（' + mail + '）' };
    if (state.pushing || state.pulling || state.status === 'syncing') return { cls: 'is-on is-busy', text: '☁ 同步中…', title: '正在同步（' + mail + '）' };
    if (n > 0) return { cls: 'is-busy', text: '☁ 待同步 ' + n, title: '有 ' + n + ' 项等待上传（' + mail + '）' };
    return { cls: 'is-on', text: '☁ 已同步', title: '已登录：' + mail + '（点击查看）' };
  }
  function renderPill() {
    var pill = document.getElementById('ctbCloudPill');
    if (!pill) return;
    var st = pillState();
    pill.className = 'ctb-cloud-pill' + (st.cls ? ' ' + st.cls : '');
    pill.title = st.title;
    var txt = document.getElementById('ctbCloudPillText');
    if (txt) txt.textContent = st.text;
  }

  function msgHtml() {
    if (!state.modalMsg) return '';
    var t = state.modalMsg;
    return '<div class="ctb-cloud-msg show ' + (t.type === 'ok' ? 'ok' : 'err') + '">' + esc(t.text) + '</div>';
  }

  function renderModal() {
    var body = document.getElementById('ctbCloudBody');
    if (!body) return;
    var view = state.modalView || defaultView();
    if (view === 'config') { body.innerHTML = viewConfig(); bindConfig(body); }
    else if (view === 'account' && state.user) { body.innerHTML = viewAccount(); bindAccount(body); }
    else { state.modalView = 'login'; body.innerHTML = viewLogin(); bindLogin(body); }
  }

  function viewConfig() {
    var cur = state.cfg || { url: '', anonKey: '' };
    var editing = !!state.cfg;
    var html = '';
    if (!editing) {
      html += '<p><b>把学习记录同步到云端</b>，需要先准备一个免费的 Supabase 项目（只需做一次）：</p>' +
        '<ol class="ctb-cloud-steps">' +
          '<li>打开 <b>supabase.com</b> 注册并新建项目（Region 选 <b>Singapore</b> 或 <b>Northeast Asia (Tokyo)</b> 延迟更低）。</li>' +
          '<li>进项目左侧 <b>SQL Editor</b>，把本站 <code>_cuotiben/supabase-schema.sql</code> 全文粘贴进去运行一次（建表 + 权限 + 实时）。</li>' +
          '<li>进 <b>Authentication → Providers → Email</b>，把 <b>Confirm email</b> 关掉（这样注册后能直接登录，不发确认邮件）。</li>' +
          '<li>进 <b>Project Settings → API</b>，复制 <b>Project URL</b> 和 <b>anon public</b> key 填到下面。</li>' +
        '</ol>';
    } else {
      html += '<p class="ctb-cloud-muted">修改云配置（保存后会刷新页面）。</p>';
    }
    html += '<label class="ctb-cloud-field"><span>Project URL</span><input id="ctbCfgUrl" type="url" autocomplete="off" placeholder="https://xxxxxxxxxxxx.supabase.co" value="' + esc(cur.url) + '"></label>' +
      '<label class="ctb-cloud-field"><span>anon public key</span><input id="ctbCfgKey" type="text" autocomplete="off" placeholder="eyJhbGciOiJIUzI1NiIs..." value="' + esc(cur.anonKey) + '"></label>' +
      '<button type="button" class="ctb-cloud-btn" id="ctbCfgSave">保存并连接</button>' +
      msgHtml();
    if (editing) html += '<button type="button" class="ctb-cloud-link" id="ctbCfgBack">← 返回</button>';
    html += '<p class="ctb-cloud-muted" style="margin-top:12px;">配置只保存在这台设备的浏览器里；anon public key 本来就是公开给前端用的，不是数据库密码。</p>';
    return html;
  }
  function bindConfig(body) {
    var save = document.getElementById('ctbCfgSave');
    if (save) save.addEventListener('click', function () {
      var url = normalizeUrl(document.getElementById('ctbCfgUrl').value);
      var key = document.getElementById('ctbCfgKey').value.trim();
      if (!/^https:\/\/[^\s]+$/i.test(url)) {
        state.modalMsg = { type: 'err', text: 'Project URL 格式应为 https://xxxx.supabase.co' }; renderModal(); return;
      }
      if (key.length < 20) {
        state.modalMsg = { type: 'err', text: 'anon public key 看起来太短了，请从 Project Settings → API 复制完整 key。' }; renderModal(); return;
      }
      writeJSON(CFG_KEY, { url: url, anonKey: key });
      location.reload();
    });
    var back = document.getElementById('ctbCfgBack');
    if (back) back.addEventListener('click', function () {
      state.modalView = defaultView(); state.modalMsg = null; renderModal();
    });
  }

  function viewLogin() {
    return '<div class="ctb-cloud-tabs">' +
        '<button type="button" data-tab="login" class="active">登录</button>' +
        '<button type="button" data-tab="signup">注册</button>' +
      '</div>' +
      '<form id="ctbAuthForm" autocomplete="on">' +
        '<label class="ctb-cloud-field"><span>邮箱</span><input id="ctbAuthEmail" type="email" autocomplete="username" placeholder="you@example.com" required></label>' +
        '<label class="ctb-cloud-field"><span>密码（至少 6 位）</span><input id="ctbAuthPwd" type="password" autocomplete="current-password" placeholder="••••••••" required></label>' +
        '<button type="submit" class="ctb-cloud-btn" id="ctbAuthSubmit">登录</button>' +
      '</form>' +
      msgHtml() +
      '<p class="ctb-cloud-muted" style="margin-top:12px;">登录后，这台设备的错题本、各站已做/标记进度、打卡记录、导航收藏和主题/字号会自动双向同步；未登录时照常只用本机记录。</p>' +
      '<button type="button" class="ctb-cloud-link" id="ctbAuthCfg">云服务器配置 / 修改</button>';
  }
  function bindLogin(body) {
    var mode = 'login';
    var tabs = body.querySelectorAll('.ctb-cloud-tabs button');
    var submit = document.getElementById('ctbAuthSubmit');
    var pwd = document.getElementById('ctbAuthPwd');
    tabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        mode = btn.getAttribute('data-tab');
        tabs.forEach(function (b) { b.classList.toggle('active', b === btn); });
        submit.textContent = mode === 'signup' ? '注册账号' : '登录';
        pwd.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
        state.modalMsg = null;
        var msg = body.querySelector('.ctb-cloud-msg');
        if (msg) msg.remove();
      });
    });
    var form = document.getElementById('ctbAuthForm');
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.authBusy) return;
      var email = document.getElementById('ctbAuthEmail').value.trim();
      var password = pwd.value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        state.modalMsg = { type: 'err', text: '请输入正确的邮箱地址。' }; renderModal(); return;
      }
      if (password.length < 6) {
        state.modalMsg = { type: 'err', text: '密码至少 6 位。' }; renderModal(); return;
      }
      state.authBusy = true;
      submit.disabled = true;
      submit.textContent = mode === 'signup' ? '注册中…' : '登录中…';
      try {
        if (!state.sb) throw new Error('云配置未初始化');
        if (mode === 'signup') {
          var r = await state.sb.auth.signUp({ email: email, password: password });
          if (r.error) throw r.error;
          if (r.data && r.data.session) {
            state.authBusy = false;
            state.modalMsg = { type: 'ok', text: '注册成功，已自动登录，正在同步…' };
            await startSession(r.data.session);
            if (state.user) { state.modalView = 'account'; state.modalMsg = { type: 'ok', text: '注册成功，已自动登录。' }; renderModal(); }
            return;
          }
          state.authBusy = false;
          state.modalMsg = {
            type: 'ok',
            text: '注册成功。这个项目开启了邮箱确认：请先去邮箱点确认链接再回来登录；或在 Supabase 后台关闭 Confirm email 后直接登录。'
          };
          renderModal();
          return;
        } else {
          var r2 = await state.sb.auth.signInWithPassword({ email: email, password: password });
          if (r2.error) throw r2.error;
          state.authBusy = false;
          await startSession(r2.data.session);
          state.modalView = 'account';
          state.modalMsg = { type: 'ok', text: '登录成功，正在同步…' };
          renderModal();
          return;
        }
      } catch (err) {
        state.authBusy = false;
        state.modalMsg = { type: 'err', text: errText(err) };
        renderModal();
      }
    });
    var cfgLink = document.getElementById('ctbAuthCfg');
    if (cfgLink) cfgLink.addEventListener('click', function () {
      state.modalView = 'config'; state.modalMsg = null; renderModal();
    });
  }

  function viewAccount() {
    var nPending = Object.keys(state.pending).length;
    var localCount = enumerateLocalSyncKeys().length;
    var badgeCls = '', badgeText = '已同步';
    if (state.status === 'error') { badgeCls = 'err'; badgeText = '同步失败'; }
    else if (state.pushing || state.pulling || state.status === 'syncing') { badgeCls = 'warn'; badgeText = '同步中…'; }
    else if (nPending > 0) { badgeCls = 'warn'; badgeText = '待同步 ' + nPending; }
    else if (!navigator.onLine) { badgeCls = 'warn'; badgeText = '离线'; }
    var html = '<div class="ctb-cloud-account">' +
        '<span class="mail" title="' + esc(state.user.email || '') + '">' + esc(state.user.email || '已登录') + '</span>' +
        '<span class="ctb-cloud-badge ' + badgeCls + '">' + esc(badgeText) + '</span>' +
      '</div>' +
      '<ul class="ctb-cloud-info">' +
        '<li><span>本机同步项</span><b>' + localCount + ' 项</b></li>' +
        '<li><span>待上传</span><b>' + nPending + ' 项</b></li>' +
        '<li><span>上次同步</span><b>' + fmtTime(state.lastSyncAt) + '</b></li>' +
        '<li><span>实时通道</span><b>' + (state.realtimeOk ? '已连接（毫秒级）' : '轮询兜底（约 8 秒）') + '</b></li>' +
      '</ul>' +
      (state.lastError ? '<div class="ctb-cloud-msg show err">' + esc(state.lastError) + '</div>' : '') +
      msgHtml() +
      '<button type="button" class="ctb-cloud-btn" id="ctbSyncNow">立即同步</button>' +
      '<button type="button" class="ctb-cloud-btn ghost" id="ctbLogout" style="margin-top:8px;">退出登录</button>' +
      '<p class="ctb-cloud-muted" style="margin-top:12px;">同步范围：错题本、各站已做/标记/自测进度、打卡记录、导航收藏、主题/字号等偏好。<br>本机 localStorage 会保留作为离线缓存；退出登录不会删除本机学习记录。</p>' +
      '<button type="button" class="ctb-cloud-link" id="ctbAccCfg">云服务器配置 / 修改</button>';
    return html;
  }
  function bindAccount(body) {
    var syncBtn = document.getElementById('ctbSyncNow');
    if (syncBtn) syncBtn.addEventListener('click', async function () {
      if (state.pushing || state.pulling) return;
      state.modalMsg = null;
      await manualSync();
      if (state.modalMsg == null) state.modalMsg = { type: 'ok', text: '同步完成。' };
      renderModal();
    });
    var logout = document.getElementById('ctbLogout');
    if (logout) logout.addEventListener('click', async function () {
      logout.disabled = true;
      try { if (state.sb) await state.sb.auth.signOut(); } catch (e) {}
      stopSession();
      state.modalView = 'login';
      state.modalMsg = { type: 'ok', text: '已退出登录，本机记录仍然保留。' };
      renderModal();
    });
    var cfgLink = document.getElementById('ctbAccCfg');
    if (cfgLink) cfgLink.addEventListener('click', function () {
      state.modalView = 'config'; state.modalMsg = null; renderModal();
    });
  }

  /* ===== 加载 supabase-js ===== */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (window.supabase && window.supabase.createClient) { resolve(); return; }
      var existing = document.querySelector('script[data-ctb-supabase]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(); });
        existing.addEventListener('error', function () { reject(new Error('supabase-js 加载失败')); });
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.setAttribute('data-ctb-supabase', '1');
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('supabase-js 加载失败，请检查 _cuotiben/vendor/supabase.js')); };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  function migrateOldAuth(cfg) {
    try {
      var shared = authStorageKey(cfg.url);
      if (!localStorage.getItem(shared)) {
        var legacy = localStorage.getItem(OLD_AUTH_STORAGE_KEY);
        if (legacy) localStorage.setItem(shared, legacy);
      }
      if (localStorage.getItem(shared)) localStorage.removeItem(OLD_AUTH_STORAGE_KEY);
    } catch (e) {}
  }

  async function initClient() {
    var cfg = loadCfg();
    state.cfg = cfg;
    renderPill();
    if (!cfg) return;
    migrateOldAuth(cfg);
    var base = getBase();
    try {
      await loadScript(base + 'vendor/supabase.js');
    } catch (e) {
      state.status = 'error';
      state.lastError = e.message || String(e);
      renderPill();
      return;
    }
    try {
      state.sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: authStorageKey(cfg.url)
        }
      });
    } catch (e) {
      state.status = 'error';
      state.lastError = '创建云端客户端失败：' + errText(e);
      renderPill();
      return;
    }

    state.sb.auth.onAuthStateChange(function (event, session) {
      if (session && session.user) {
        state.session = session;
        if (state.startedUid !== session.user.id) {
          startSession(session);
        } else {
          state.user = session.user;
        }
      } else if (event === 'SIGNED_OUT' || !session) {
        if (state.user) stopSession();
      }
    });

    try {
      var res = await state.sb.auth.getSession();
      var session = res && res.data ? res.data.session : null;
      if (session && session.user) {
        await startSession(session);
      } else {
        state.status = 'signedout';
        renderPill();
      }
    } catch (e) {
      state.status = 'signedout';
      renderPill();
    }
  }

  function getBase() {
    var cs = document.currentScript;
    if (!cs) {
      var list = document.querySelectorAll('script[src*="_cuotiben/cloud-sync.js"]');
      cs = list[list.length - 1];
    }
    var src = cs ? cs.src : '';
    if (src && src.indexOf('cloud-sync.js') >= 0) {
      return src.replace(/cloud-sync\.js(\?.*)?$/, '');
    }
    var path = location.pathname;
    var m = path.match(/^(.*?)(?:\/(?:[^\/]+\/)*)?(?:[^\/]*\.html)?$/);
    return '/_cuotiben/';
  }

  /* ===== 全局事件 ===== */
  function bindGlobalEvents() {
    window.addEventListener('online', function () {
      renderPill();
      if (state.sb && state.user) { flushDirty(); checkServerRev(); }
    });
    window.addEventListener('offline', function () { renderPill(); refreshModal(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && state.sb && state.user) {
        if (Object.keys(state.pending).length) flushDirty();
        checkServerRev();
      }
    });
    window.addEventListener('focus', function () {
      if (state.sb && state.user && document.visibilityState === 'visible') checkServerRev();
    });
    window.addEventListener('pagehide', flushKeepalive);
    window.addEventListener('beforeunload', flushKeepalive);
  }

  /* 首页（导航页）不显示悬浮云同步胶囊，但后台自动登录/同步照常运行；子页面保留入口 */
  function isHomePage(base) {
    try {
      var root = new URL(base, location.href).pathname.replace(/_cuotiben\/$/, '');
      var p = location.pathname;
      return p === root || p === root.replace(/\/$/, '') || p === root + 'index.html';
    } catch (e) { return false; }
  }

  function boot() {
    var base = getBase();
    injectCss(base);
    if (!isHomePage(base)) ensurePill();
    ensureModal();
    installStorageHook();
    loadPending();
    bindGlobalEvents();
    renderPill();
    initClient();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* 调试/测试入口 */
  window.CTBCloud = {
    open: openModal,
    close: closeModal,
    syncNow: manualSync,
    state: state,
    _mergeValue: mergeValue,
    _isSyncKey: isSyncKey,
    _enumerateLocalSyncKeys: enumerateLocalSyncKeys
  };
})();