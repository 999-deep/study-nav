/* ============================================================
   我的错题本 · 页面逻辑
   读取 localStorage['cuotiben_v1']，按「科目 → 书/模块 → 章节」分组展示，
   支持筛选、展开/收起解析、移出、导出 PDF（浏览器打印）、备份/恢复。
   ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = 'cuotiben_v1';
  var ATTEMPT_KEY = 'cuotiben_attempts_v1';
  var SITE_ORDER = ['relax', 'ds', 'os', 'coa', 'net', 'jimibook', 'jimila', 'jimigv'];
  var SITE_NAMES = {
    relax: 'RELAX 1000题',
    ds: '数据结构', os: '操作系统', coa: '计算机组成原理', net: '计算机网络',
    jimibook: '吉米高数', jimila: '吉米线代', jimigv: '吉米概率论'
  };
  var SITE_GROUPS = {
    relax: '408 专业课',
    ds: '408 专业课', os: '408 专业课', coa: '408 专业课', net: '408 专业课',
    jimibook: '考研数学', jimila: '考研数学', jimigv: '考研数学'
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDate(ts) { var d = new Date(ts || Date.now()); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtDateTime(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function bookLabel(e) { return e.book || SITE_NAMES[e.site] || e.site || '其他'; }
  function siteName(e) { return SITE_NAMES[e.site] || e.siteName || e.site || '其他'; }
  function siteOrder(site) { var i = SITE_ORDER.indexOf(site); return i < 0 ? 99 : i; }

  /* ---------- 存储 ---------- */
  function loadItems() {
    try {
      var o = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return (o && o.items && typeof o.items === 'object') ? o.items : {};
    } catch (e) { return {}; }
  }
  function saveItems(items) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, updatedAt: Date.now(), items: items })); return true; }
    catch (e) { return false; }
  }
  function attemptCount(uid) {
    try {
      var doc = JSON.parse(localStorage.getItem(ATTEMPT_KEY) || '{}');
      var rec = doc && doc.items && doc.items[uid];
      var n = 0;
      if (rec && rec.devices) Object.keys(rec.devices).forEach(function (d) { n += +((rec.devices[d] || {}).n) || 0; });
      return n;
    } catch (e) { return 0; }
  }

  /* ---------- 状态 ---------- */
  var filters = { site: 'all', book: 'all', chapter: 'all' };
  var toastTimer = null;
  function toast(msg) {
    var el = $('#cpToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2000);
  }

  /* ---------- 筛选后的数据 ---------- */
  function collect(items) {
    var arr = [];
    Object.keys(items).forEach(function (uid) {
      var e = items[uid];
      if (!e || typeof e !== 'object') return;
      e = Object.assign({}, e);
      e.uid = e.uid || uid;
      e._siteName = siteName(e);
      e._book = bookLabel(e);
      e._bookOrder = +e.bookOrder || 0;
      e._chSort = isNaN(parseInt(e.chSort, 10)) ? 0 : parseInt(e.chSort, 10);
      e._pos = +e.pos || 0;
      arr.push(e);
    });
    arr.sort(function (a, b) {
      return (siteOrder(a.site) - siteOrder(b.site)) ||
        (a._bookOrder - b._bookOrder) ||
        a._book.localeCompare(b._book, 'zh') ||
        (a._chSort - b._chSort) ||
        String(a.chapter || '').localeCompare(String(b.chapter || ''), 'zh') ||
        (a._pos - b._pos) ||
        ((a.addedAt || 0) - (b.addedAt || 0));
    });
    return arr;
  }

  function applyFilters(arr) {
    return arr.filter(function (e) {
      if (filters.site !== 'all' && e.site !== filters.site) return false;
      if (filters.book !== 'all' && e._book !== filters.book) return false;
      if (filters.chapter !== 'all' && e.chapter !== filters.chapter) return false;
      return true;
    });
  }

  function fillSelect(sel, options, value) {
    sel.innerHTML = options.map(function (o) {
      return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>';
    }).join('');
    var ok = options.some(function (o) { return o.value === value; });
    sel.value = ok ? value : 'all';
    return ok ? value : 'all';
  }

  function rebuildFilterUI(all) {
    var sites = [];
    var seen = {};
    all.forEach(function (e) { if (!seen[e.site]) { seen[e.site] = 1; sites.push(e.site); } });
    sites.sort(function (a, b) { return siteOrder(a) - siteOrder(b); });

    var siteOpts = [{ value: 'all', label: '全部科目（' + all.length + ' 题）' }];
    sites.forEach(function (s) {
      var n = all.filter(function (e) { return e.site === s; }).length;
      siteOpts.push({ value: s, label: (SITE_NAMES[s] || s) + '（' + n + ' 题）' });
    });
    filters.site = fillSelect($('#fSite'), siteOpts, filters.site);

    var poolSite = filters.site === 'all' ? all : all.filter(function (e) { return e.site === filters.site; });
    var books = [];
    var seenB = {};
    poolSite.forEach(function (e) { if (!seenB[e._book]) { seenB[e._book] = 1; books.push(e._book); } });
    var bookOpts = [{ value: 'all', label: '全部' }];
    books.forEach(function (b) {
      var n = poolSite.filter(function (e) { return e._book === b; }).length;
      bookOpts.push({ value: b, label: b + '（' + n + ' 题）' });
    });
    if (!books.some(function (b) { return b === filters.book; })) filters.book = 'all';
    $('#fBook').disabled = false;
    $('#fBook').innerHTML = bookOpts.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>'; }).join('');
    $('#fBook').value = filters.book;

    var poolBook = filters.book === 'all' ? poolSite : poolSite.filter(function (e) { return e._book === filters.book; });
    var chs = [];
    var seenC = {};
    poolBook.forEach(function (e) {
      var k = e.chapter || '未分章';
      if (!seenC[k]) { seenC[k] = 1; chs.push(k); }
    });
    var chOpts = [{ value: 'all', label: '全部章节' }];
    chs.forEach(function (c) {
      var n = poolBook.filter(function (e) { return (e.chapter || '未分章') === c; }).length;
      chOpts.push({ value: c, label: c + '（' + n + ' 题）' });
    });
    if (chs.indexOf(filters.chapter) < 0) filters.chapter = 'all';
    $('#fChapter').innerHTML = chOpts.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + '</option>'; }).join('');
    $('#fChapter').value = filters.chapter;
  }

  /* ---------- 渲染列表 ---------- */
  var LAST_LIST = [];

  function buildItemHTML(e) {
    var pageHref = e.page || '#';
    var href = e.anchor ? (pageHref + '#' + e.anchor) : pageHref;
    var stem = e.qhtml || '<p class="cp-missing">（未保存到题干内容，请重新到原页面加入）</p>';
    var sol = e.ahtml ? ('<div class="cp-sol">' + e.ahtml + '</div>')
      : '<div class="cp-sol"><p class="cp-missing">（该题没有解析内容）</p></div>';
    var times = attemptCount(e.uid);
    return '' +
      '<article class="cp-item" data-uid="' + esc(e.uid) + '">' +
        '<div class="cp-item-head">' +
          '<span class="cp-no">' + esc(e.qno || '错题') + '</span>' +
          (e.section ? '<span class="cp-sec">' + esc(e.section) + '</span>' : '') +
          '<span class="cp-date">加入于 ' + esc(fmtDate(e.addedAt)) + '</span>' +
          (times ? '<span class="cp-attempts">刷题 ' + times + ' 次</span>' : '') +
          '<span class="cp-spacer"></span>' +
          '<a class="cp-src" href="' + esc(href) + '" target="_blank" rel="noopener">查看原题 ↗</a>' +
          '<button type="button" class="cp-remove no-print" data-uid="' + esc(e.uid) + '">移出</button>' +
        '</div>' +
        '<div class="cp-stem">' + stem + '</div>' +
        '<details class="cp-ans"><summary>展开答案与解析</summary>' + sol + '</details>' +
      '</article>';
  }

  function render(keepDetailState) {
    var raw = loadItems();
    var all = collect(raw);
    rebuildFilterUI(all);

    var list = applyFilters(all);
    LAST_LIST = list;

    /* 统计 */
    var siteCnt = {};
    list.forEach(function (e) { siteCnt[e.site] = (siteCnt[e.site] || 0) + 1; });
    var statBits = Object.keys(siteCnt).sort(function (a, b) { return siteOrder(a) - siteOrder(b); })
      .map(function (s) { return (SITE_NAMES[s] || s) + ' ' + siteCnt[s]; }).join(' · ');
    var filterOn = filters.site !== 'all' || filters.book !== 'all' || filters.chapter !== 'all';
    $('#cpStat').innerHTML = '共 <span style="color:#b23c00">' + all.length + '</span> 道错题' +
      (filterOn ? '，当前筛选显示 <b>' + list.length + '</b> 道' : '') +
      (statBits ? '<small>' + esc(statBits) + '</small>' : '');

    var listEl = $('#cpList');
    var emptyEl = $('#cpEmpty');

    if (!all.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      emptyEl.innerHTML = '<div class="big">📕</div><h2>错题本还是空的</h2>' +
        '<p>到任意章节页面，在题目旁点击 <b>「＋ 错题本」</b>，做错的题就会自动收进对应章节。</p>' +
        '<p>408 四本书（数据结构 / 操作系统 / 计组 / 计算机网络）和吉米三科（高数 / 线代 / 概率论）都支持。</p>' +
        '<p><a href="./index.html">← 返回我的学习导航</a></p>';
      updatePrintMeta(0, 0);
      return;
    }
    if (!list.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      emptyEl.innerHTML = '<div class="big">🔍</div><h2>当前筛选条件下没有错题</h2>' +
        '<p>试试把上方筛选切回「全部科目 / 全部章节」。</p>';
      updatePrintMeta(0, 0);
      return;
    }
    emptyEl.hidden = true;

    /* 分组：site → book → chapter */
    var groups = [];
    var gmap = {};
    list.forEach(function (e) {
      var key = e.site + '|' + e._book + '|' + (e.chapter || '未分章');
      var g = gmap[key];
      if (!g) {
        g = { key: key, site: e.site, siteName: e._siteName, book: e._book, chapter: e.chapter || '未分章', items: [] };
        gmap[key] = g; groups.push(g);
      }
      g.items.push(e);
    });

    var html = '';
    groups.forEach(function (g, gi) {
      var title = (g.book === g.siteName) ? (g.siteName + ' · ' + g.chapter) : (g.siteName + ' · ' + g.book + ' · ' + g.chapter);
      html += '<section class="cp-group" id="cp-g-' + gi + '">' +
        '<h2 class="cp-group-h">' + esc(title) +
          '<span class="cp-count">' + g.items.length + ' 题</span>' +
          '<a class="cp-to-top no-print" href="#cpTop">↑ 回顶部</a>' +
        '</h2>' +
        g.items.map(buildItemHTML).join('') +
        '</section>';
    });
    listEl.innerHTML = html;
    updatePrintMeta(list.length, groups.length);

    renderMath(listEl);
  }

  function updatePrintMeta(n, g) {
    var el = $('#cpPrintMeta');
    if (!el) return;
    if (!n) { el.textContent = ''; return; }
    var filterOn = filters.site !== 'all' || filters.book !== 'all' || filters.chapter !== 'all';
    el.textContent = '导出时间：' + fmtDateTime(Date.now()) + ' · 共 ' + n + ' 题 · ' + g + ' 个章节' + (filterOn ? '（按当前筛选导出）' : '');
  }

  /* ---------- KaTeX ---------- */
  function renderMath(el) {
    if (!el) return;
    if (typeof window.renderMathInElement !== 'function') {
      /* KaTeX 可能还在加载，稍后重试几次 */
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        if (typeof window.renderMathInElement === 'function') {
          clearInterval(timer);
          doRenderMath(el);
        } else if (tries > 30) { clearInterval(timer); }
      }, 120);
      return;
    }
    doRenderMath(el);
  }
  function doRenderMath(el) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '\\(', right: '\\)', display: false },
          { left: '$', right: '$', display: false }
        ],
        throwOnError: false,
        strict: false,
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option']
      });
    } catch (e) { if (window.console) console.error('[错题本] 公式渲染失败', e); }
  }

  /* ---------- 打印 / 导出 PDF ---------- */
  var savedOpenStates = null;
  function expandAllForPrint() {
    var dts = $$('#cpList details.cp-ans');
    savedOpenStates = dts.map(function (d) { return d.open; });
    dts.forEach(function (d) { d.open = true; });
  }
  function restoreAfterPrint() {
    if (!savedOpenStates) return;
    var dts = $$('#cpList details.cp-ans');
    dts.forEach(function (d, i) { d.open = !!savedOpenStates[i]; });
    savedOpenStates = null;
  }
  window.addEventListener('beforeprint', function () {
    if (!savedOpenStates) expandAllForPrint();
  });
  window.addEventListener('afterprint', function () {
    restoreAfterPrint();
    if (savedTitle) { document.title = savedTitle; savedTitle = null; }
  });

  var savedTitle = null;
  function doExportPDF() {
    if (!LAST_LIST.length) { toast('当前没有可导出的错题'); return; }
    var filterOn = filters.site !== 'all' || filters.book !== 'all' || filters.chapter !== 'all';
    savedTitle = document.title;
    document.title = '我的错题本_' + fmtDate(Date.now()) + (filterOn ? '_筛选' : '_全部');
    expandAllForPrint();
    window.print();
  }

  /* ---------- 备份 / 恢复 ---------- */
  function downloadText(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 600);
  }
  function backup() {
    var items = loadItems();
    var n = Object.keys(items).length;
    if (!n) { toast('错题本还是空的，无需备份'); return; }
    downloadText('错题本备份_' + fmtDate(Date.now()) + '.json',
      JSON.stringify({ app: '我的学习导航·错题本', version: 1, exportedAt: new Date().toISOString(), items: items }, null, 1));
    toast('已导出备份文件（' + n + ' 题）');
  }
  function importFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result || ''));
        var inc = data && data.items ? data.items : data;
        if (!inc || typeof inc !== 'object' || Array.isArray(inc)) throw new Error('格式不正确');
        var keys = Object.keys(inc).filter(function (k) { return inc[k] && typeof inc[k] === 'object'; });
        if (!keys.length) throw new Error('没有可导入的错题');
        var cur = loadItems();
        var added = 0, updated = 0;
        keys.forEach(function (k) {
          if (inc[k].uid !== k) inc[k].uid = k;
          if (cur[k]) updated++; else added++;
          cur[k] = inc[k];
        });
        if (!saveItems(cur)) throw new Error('本地存储空间不足，无法导入');
        filters = { site: 'all', book: 'all', chapter: 'all' };
        render();
        toast('导入完成：新增 ' + added + ' 题，覆盖 ' + updated + ' 题');
      } catch (err) {
        toast('导入失败：' + (err && err.message ? err.message : '文件格式不正确'));
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $('#fSite').addEventListener('change', function () { filters.site = this.value; filters.book = 'all'; filters.chapter = 'all'; render(); });
    $('#fBook').addEventListener('change', function () { filters.book = this.value; filters.chapter = 'all'; render(); });
    $('#fChapter').addEventListener('change', function () { filters.chapter = this.value; render(); });

    $('#btnExpand').addEventListener('click', function () { $$('#cpList details.cp-ans').forEach(function (d) { d.open = true; }); });
    $('#btnCollapse').addEventListener('click', function () { $$('#cpList details.cp-ans').forEach(function (d) { d.open = false; }); });
    $('#btnPrint').addEventListener('click', doExportPDF);
    $('#btnBackup').addEventListener('click', backup);
    $('#fileImport').addEventListener('change', function () { importFile(this.files && this.files[0]); this.value = ''; });

    $('#cpList').addEventListener('toggle', function (ev) {
      var d = ev.target;
      if (d && d.matches && d.matches('details.cp-ans')) {
        var s = d.querySelector('summary');
        if (s) s.textContent = d.open ? '收起答案与解析' : '展开答案与解析';
      }
    }, true);

    $('#cpList').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('.cp-remove') : null;
      if (!btn) return;
      var uid = btn.getAttribute('data-uid');
      var items = loadItems();
      if (items[uid]) {
        delete items[uid];
        if (saveItems(items)) {
          render();
          toast('已移出错题本');
        } else toast('操作失败：无法写入本地存储');
      }
    });

    window.addEventListener('storage', function (e) {
      if (e.key === STORE_KEY || e.key === ATTEMPT_KEY || e.key === null) render();
    });

    if (location.protocol === 'file:') {
      var n = $('#cpNotice');
      if (n) n.hidden = false;
    }
  }

  function init() {
    try { bind(); render(); } catch (e) {
      if (window.console) console.error('[错题本] 页面初始化失败', e);
      var el = $('#cpList');
      if (el) el.innerHTML = '<p style="color:#b42318">页面初始化失败：' + esc(e && e.message) + '</p>';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();