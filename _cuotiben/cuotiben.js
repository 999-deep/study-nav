/* ============================================================
   错题本 · 公共注入脚本（无框架依赖）
   作用：
     1) 在 408 四本书 + 吉米三科（高数/线代/概率）每道题的题卡上
        追加「＋ 错题本 / ★ 已加错题本」按钮；
     2) 点击即把题目与解析快照写入 localStorage（同源共享）；
     3) 每个页面右下角注入「📕 错题本 N」悬浮入口，跳转到
        根目录 cuotiben.html（汇总、按章筛选、导出 PDF）。
   存储键：cuotiben_v1
   ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = 'cuotiben_v1';
  var ATTEMPT_KEY = 'cuotiben_attempts_v1';
  var ATTEMPT_DEV_KEY = 'ctb_practice_device_v1';

  /* 站点注册表：目录 → 站点标识 / 显示名 / 科目组 */
  var DIR2SITE = {
    'data-structure-site': 'ds',
    'kaoyan-408-os': 'os',
    'kaoyan-408-coa': 'coa',
    'kaoyan-408-networks': 'net',
    'jimibook': 'jimibook',
    'jimidovich-linear-algebra': 'jimila',
    'gailv-tiku': 'jimigv',
    'relax-1000': 'relax'
  };
  var SITES = {
    ds: { name: '数据结构', group: '408 专业课' },
    os: { name: '操作系统', group: '408 专业课' },
    coa: { name: '计算机组成原理', group: '408 专业课' },
    net: { name: '计算机网络', group: '408 专业课' },
    jimibook: { name: '吉米高数', group: '考研数学' },
    jimila: { name: '吉米线代', group: '考研数学' },
    jimigv: { name: '吉米概率论', group: '考研数学' },
    relax: { name: 'RELAX 1000题', group: '408 专业课' }
  };
  /* 题目卡片注册表：供 quiz.js 自动把答错的题加入错题本 */
  var CARD_MAP = {};

  /* ---------- 基础工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function toArray(list) { return Array.prototype.slice.call(list || []); }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function removeAll(root, sel) { $$(sel, root).forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); }); }

  /* ---------- 路径 ---------- */
  function pathInfo() {
    var path = location.pathname.replace(/\\/g, '/');
    var segs = path.split('/');
    var idx = -1, dir = '';
    for (var i = 0; i < segs.length; i++) {
      if (DIR2SITE[segs[i]]) { idx = i; dir = segs[i]; break; }
    }
    if (idx < 0) return null;
    var rest = segs.slice(idx + 1);
    var file = rest[rest.length - 1] || 'index.html';
    var depth = rest.length - 1;            /* 站点目录下的层数：站点根页=0，chapters/xx=1 */
    var rootPrefix = new Array(depth + 2).join('../');  /* 回到 学习导航 根目录 */
    return { site: DIR2SITE[dir], dir: dir, file: file, pageRel: dir + '/' + rest.join('/'), rootPrefix: rootPrefix };
  }
  function toAbsUrl(u) {
    try { return new URL(u, location.href).href; } catch (e) { return u; }
  }
  function toRootUrl(u) {
    if (!u) return u;
    if (/^(data:|blob:|https?:)/i.test(u.trim()) && !/^https?:/i.test(u.trim())) return u;
    try {
      var a = new URL(u, location.href);
      if (a.protocol === 'http:' || a.protocol === 'https:') {
        if (a.origin === location.origin) return a.pathname + a.search + a.hash;
        return a.href;
      }
      return a.href;
    } catch (e) { return u; }
  }

  /* ---------- 存储 ---------- */
  function loadAll() {
    try {
      var o = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return (o && o.items && typeof o.items === 'object') ? o.items : {};
    } catch (e) { return {}; }
  }
  function saveAll(items) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, updatedAt: Date.now(), items: items }));
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 每题刷题次数（独立存储，随云同步合并） ---------- */
  function attemptDeviceId() {
    try {
      var v = localStorage.getItem(ATTEMPT_DEV_KEY);
      if (v) return v;
      v = 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(ATTEMPT_DEV_KEY, v);
      return v;
    } catch (e) { return 'd_unknown'; }
  }
  function loadAttemptsDoc() {
    try {
      var o = JSON.parse(localStorage.getItem(ATTEMPT_KEY) || '{}');
      if (!o || typeof o !== 'object') o = {};
      if (!o.items || typeof o.items !== 'object') o.items = {};
      o.version = 1;
      return o;
    } catch (e) { return { version: 1, updatedAt: 0, items: {} }; }
  }
  function saveAttemptsDoc(doc) {
    try {
      doc.updatedAt = Date.now();
      localStorage.setItem(ATTEMPT_KEY, JSON.stringify(doc));
      return true;
    } catch (e) { return false; }
  }
  function attemptTotals(rec) {
    var out = { n: 0, r: 0, w: 0, first: 0, last: 0 };
    if (!rec || !rec.devices || typeof rec.devices !== 'object') return out;
    Object.keys(rec.devices).forEach(function (d) {
      var x = rec.devices[d] || {};
      out.n += +x.n || 0;
      out.r += +x.r || 0;
      out.w += +x.w || 0;
      if (+x.first && (!out.first || +x.first < out.first)) out.first = +x.first;
      if (+x.last && +x.last > out.last) out.last = +x.last;
    });
    return out;
  }
  function attemptsForUid(uid) {
    var doc = loadAttemptsDoc();
    return attemptTotals(doc.items[uid]);
  }
  function recordAttemptByUid(uid, correct) {
    if (!uid) return null;
    var doc = loadAttemptsDoc();
    var rec = doc.items[uid];
    if (!rec || typeof rec !== 'object') rec = doc.items[uid] = { devices: {} };
    if (!rec.devices || typeof rec.devices !== 'object') rec.devices = {};
    var devId = attemptDeviceId();
    var dev = rec.devices[devId];
    if (!dev || typeof dev !== 'object') dev = rec.devices[devId] = { n: 0, r: 0, w: 0, first: 0, last: 0 };
    var now = Date.now();
    dev.n = (+dev.n || 0) + 1;
    if (correct === true) dev.r = (+dev.r || 0) + 1;
    else if (correct === false) dev.w = (+dev.w || 0) + 1;
    if (!dev.first) dev.first = now;
    dev.last = now;
    if (!saveAttemptsDoc(doc)) return null;
    paintAttemptBadges(uid);
    return attemptTotals(rec);
  }
  function paintAttemptBadge(btn, uid) {
    if (!btn) return;
    var t = attemptsForUid(uid);
    btn.textContent = '刷题 ' + t.n + ' 次';
    btn.title = t.n
      ? ('已刷 ' + t.n + ' 次' + (t.r || t.w ? '（答对 ' + t.r + ' 次 / 答错 ' + t.w + ' 次）' : '') + '；最近 ' + new Date(t.last || Date.now()).toLocaleString())
      : '做完一次点一下，记录刷题次数（可累加）';
  }
  function paintAttemptBadges(onlyUid) {
    $$('.ctb-attempts').forEach(function (btn) {
      var uid = btn.getAttribute('data-ctb-attempt-uid');
      if (!uid || (onlyUid && uid !== onlyUid)) return;
      paintAttemptBadge(btn, uid);
    });
  }

  /* ---------- 把已经渲染过的 KaTeX 还原成原始 $...$ / $$...$$ ---------- */
  function restoreMath(root) {
    if (!root || !root.querySelectorAll) return root;
    toArray(root.querySelectorAll('.katex-display')).forEach(function (kd) {
      var ann = kd.querySelector('annotation[encoding="application/x-tex"]');
      if (ann && kd.parentNode) {
        kd.parentNode.replaceChild(document.createTextNode('$$' + ann.textContent + '$$'), kd);
      }
    });
    toArray(root.querySelectorAll('.katex')).forEach(function (k) {
      var ann = k.querySelector('annotation[encoding="application/x-tex"]');
      if (ann && k.parentNode) {
        k.parentNode.replaceChild(document.createTextNode('$' + ann.textContent + '$'), k);
      }
    });
    return root;
  }

  /* ---------- 克隆后清洗：去按钮、展开 details、绝对化链接、去 id ---------- */
  function cleanClone(clone) {
    removeAll(clone, '.ctb-btn,.ctb-fab,.ctb-toast,.mark-btn,.done-btn,.btn-done,.btn-sol,.solution-toggle,.toggle-btn,script,style,noscript,button');
    toArray(clone.querySelectorAll('details')).forEach(function (d) { d.setAttribute('open', ''); });
    toArray(clone.querySelectorAll('img')).forEach(function (img) {
      var s = img.getAttribute('src');
      if (s) img.setAttribute('src', toRootUrl(s));
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      img.removeAttribute('id');
    });
    toArray(clone.querySelectorAll('a[href]')).forEach(function (a) {
      var h = a.getAttribute('href');
      if (h && h.charAt(0) !== '#') a.setAttribute('href', toAbsUrl(h));
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      a.removeAttribute('id');
    });
    toArray(clone.querySelectorAll('[id]')).forEach(function (n) { n.removeAttribute('id'); });
    toArray(clone.querySelectorAll('[onclick],[onload],[onerror]')).forEach(function (n) {
      n.removeAttribute('onclick'); n.removeAttribute('onload'); n.removeAttribute('onerror');
    });
    return clone;
  }

  /* 对任意节点（已挂载或游离）做快照，返回 HTML 字符串 */
  function makeSnap(node) {
    if (!node) return '';
    var c = node.cloneNode(true);
    restoreMath(c);
    cleanClone(c);
    return (c.innerHTML || '').replace(/^\s+|\s+$/g, '');
  }

  /* 文档顺序里排在 el 之前的最后一个匹配节点 */
  function lastBefore(list, el) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (n === el) continue;
      var pos = n.compareDocumentPosition(el);
      /* FOLLOWING(4)=n 在 el 之前；排除 n 是 el 祖先(16) 的情况 */
      if ((pos & 4) && !(pos & 16)) best = n;
    }
    return best;
  }
  /* 标题纯文本：去掉内部标签（如「必考模板」徽章） */
  function headingText(h) {
    if (!h) return '';
    var c = h.cloneNode(true);
    removeAll(c, '.tag,.badge,.diff,.mark-btn,.ctb-btn');
    return norm(c.textContent);
  }

  /* ============================================================
     各站点适配器：把题卡统一成
     { el, qid, qno, stemNode, ansNode, btnHost, btnWhere, meta }
     ============================================================ */

  /* ---------- 吉米高数（jimibook） ---------- */
  function adaptJimibook(st) {
    var chNum = parseInt(document.body.getAttribute('data-chapter') || '0', 10) || 0;
    var chapter = norm((document.title || '').split('·')[0]) || ('第' + chNum + '章');
    var secEls = $$('.sec-h');
    $$('article.problem').forEach(function (card, i) {
      var qnoEl = card.querySelector('.q-no');
      var stem = card.querySelector('.q-stem');
      var sol = card.querySelector('.solution');
      if (!stem) return;
      var secEl = lastBefore(secEls, card);
      st.cards.push({
        pos: i + 1,
        el: card,
        qid: card.id || ('q' + (i + 1)),
        qno: qnoEl ? norm(qnoEl.textContent) : ('第' + (i + 1) + '题'),
        stemNode: stem,
        ansNode: sol,
        btnHost: card.querySelector('.q-head') || card,
        btnWhere: 'append',
        meta: {
          book: '', bookOrder: 0, chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum,
          section: secEl ? norm(secEl.textContent) : ''
        }
      });
    });
  }

  /* ---------- 吉米线代（jimidovich-linear-algebra） ---------- */
  function adaptJimila(st) {
    var chNum = parseInt(document.body.getAttribute('data-chapter') || '0', 10) || 0;
    var chapter = norm((document.title || '').split('·')[0]) || ('第' + chNum + '章');
    var secEls = $$('.sec-heading');
    $$('.problem').forEach(function (card, i) {
      var pid = card.getAttribute('data-pid') || card.id || ('p' + (i + 1));
      var noEl = card.querySelector('.prob-no');
      var stem = card.querySelector('.prob-stem');
      var sol = card.querySelector('.prob-sol');
      if (!stem) return;
      var secEl = lastBefore(secEls, card);
      st.cards.push({
        pos: i + 1,
        el: card,
        qid: pid,
        qno: noEl ? norm(noEl.textContent) : ('【' + pid + '】'),
        stemNode: stem,
        ansNode: sol,
        btnHost: card.querySelector('.prob-actions') || card.querySelector('.prob-head') || card,
        btnWhere: 'append',
        meta: {
          book: '', bookOrder: 0, chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum,
          section: secEl ? norm(secEl.textContent) : ''
        }
      });
    });
  }

  /* ---------- 吉米概率论（gailv-tiku） ---------- */
  function adaptJimigv(st) {
    var chKey = document.body.getAttribute('data-chapter') || 'c1';
    var chNum = parseInt(chKey.replace(/\D/g, ''), 10) || 1;
    var chapter = norm((document.title || '').split('·')[0]) || ('第' + chNum + '章');
    var blockEls = $$('.block-title');
    $$('.q-card').forEach(function (card, i) {
      var stem = card.querySelector('.q-body');
      var sol = card.querySelector('.sol-wrap');
      if (!stem) return;
      var noEl = card.querySelector('.q-num');
      var blk = lastBefore(blockEls, card);
      var head = card.querySelector('.q-head');
      var host = head ? head.querySelector('span:last-child') : null;
      st.cards.push({
        pos: i + 1,
        el: card,
        qid: card.getAttribute('data-qid') || card.id || ('q' + (i + 1)),
        qno: noEl ? norm(noEl.textContent) : ('第' + (i + 1) + '题'),
        stemNode: stem,
        ansNode: sol,
        btnHost: host || head || card,
        btnWhere: 'append',
        meta: {
          book: '', bookOrder: 0, chapter: chapter, chapterKey: chKey, chSort: chNum,
          section: blk ? norm(blk.textContent) : ''
        }
      });
    });
  }

  /* ---------- 数据结构（data-structure-site，多模块合集） ---------- */
  function adaptDS(st) {
    var file = st.file;
    var parts = (document.title || '').split('·').map(norm);
    var cfg = null;
    var wdexM = file.match(/^wdex-c(\d+)\.html$/);
    if (wdexM) {
      var n = parseInt(wdexM[1], 10);
      cfg = { book: '王道课后题', chapter: parts[1] || ('第' + n + '章'), chSort: n, bookOrder: 2, mode: 'wdex' };
    } else if (file === 'wangdao.html') {
      cfg = { book: '王道同步精讲', chapterFromHead: true, bookOrder: 1, mode: 'wangdao' };
    } else if (file === 'course.html') {
      cfg = { book: '本校课程PPT精讲', chapterFromHead: true, bookOrder: 3, mode: 'course' };
    } else if (file === 'algorithms.html') {
      cfg = { book: '算法标准模板', chapter: '算法模板', chSort: 1, bookOrder: 4, mode: 'algorithms' };
    } else if (file === 'stl.html') {
      cfg = { book: 'C++ STL 详解', chapter: 'STL 工具接口', chSort: 1, bookOrder: 5, mode: 'stl' };
    } else if (file === 'exams.html') {
      cfg = { book: '本校期末真题', chapterFromHead: true, bookOrder: 6, mode: 'exams' };
    } else if (file === 'leetcode.html') {
      cfg = { book: '力扣Hot100', chapterFromHead: true, bookOrder: 7, mode: 'leetcode' };
    } else if (file === 'practice.html') {
      cfg = { book: '实战编程题', chapterFromSec: true, bookOrder: 8, mode: 'practice' };
    } else {
      return;
    }

    var chapHeads = $$('.chap-head');
    var secList = $$('.sec').filter(function (s) { return !!s.querySelector('h3'); });
    var allH3 = $$('h3');
    function chapterOf(card) {
      if (cfg.chapterFromSec) {
        var sec = card.closest ? card.closest('.sec') : null;
        var sh = sec ? sec.querySelector('h3') : null;
        if (sec && sh) {
          var si = secList.indexOf(sec) + 1;
          return { name: headingText(sh), sort: si, key: sec.id || ('s' + si) };
        }
      }
      if (cfg.chapterFromHead) {
        var ch = lastBefore(chapHeads, card);
        if (ch) {
          var txt = headingText(ch.querySelector('h3,h2') || ch);
          if (cfg.mode === 'exams') txt = txt.replace(/^本校期末真题\s*·\s*/, '');
          if (cfg.mode === 'course') txt = txt.replace(/（对应PPT[^）]*）?$/, '');
          if (cfg.mode === 'leetcode') txt = txt.replace(/（\d+题）$/, '');
          var sort = chapHeads.indexOf(ch) + 1;
          return { name: txt, sort: sort, key: ch.id || ('c' + sort) };
        }
      }
      return { name: cfg.chapter, sort: cfg.chSort || 1, key: 'c' + (cfg.chSort || 1) };
    }
    function sectionOf(card) {
      if (cfg.mode === 'algorithms' || cfg.mode === 'stl') {
        var h = lastBefore(allH3, card);
        return h ? headingText(h) : '';
      }
      if (cfg.mode === 'wdex') {
        var ch = lastBefore(chapHeads, card);
        return ch ? headingText(ch.querySelector('h3') || ch) : '';
      }
      if (cfg.mode === 'wangdao' || cfg.mode === 'course') {
        var sec = card.closest ? card.closest('.sec') : null;
        var h3 = sec ? sec.querySelector('h3') : null;
        return h3 ? headingText(h3) : '';
      }
      if (cfg.mode === 'practice') {
        var exT = card.querySelector('.ex-t');
        return exT ? norm(exT.textContent) : '';
      }
      return '';
    }
    function metaFor(card) {
      var ch = chapterOf(card);
      return {
        book: cfg.book, bookOrder: cfg.bookOrder,
        chapter: ch.name, chapterKey: ch.key, chSort: ch.sort,
        section: sectionOf(card)
      };
    }

    var exSeq = 0;
    $$('.prob, .ex').forEach(function (card, i) {
      var isProb = card.classList.contains('prob');
      var stemNode, ansNode, qid, qno, btnHost, btnWhere;
      var ansEl = card.querySelector('details.ans .ans-body') || card.querySelector('details.ans');
      if (isProb) {
        var pnum = card.querySelector('.pnum');
        var pname = card.querySelector('.pname');
        var desc = card.querySelector('.prob-desc');
        qid = card.id || ('p' + (i + 1));
        qno = (pnum ? norm(pnum.textContent) : ('第' + (i + 1) + '题')) + (pname && norm(pname.textContent) ? ' · ' + norm(pname.textContent) : '');
        stemNode = desc || card;
        ansNode = ansEl;
        btnHost = card.querySelector('.prob-head') || card;
        btnWhere = 'append';
      } else {
        exSeq++;
        if (!card.id) card.id = 'ctb-ex-' + exSeq;
        qid = 'ex-' + exSeq;
        var exT = card.querySelector('.ex-t');
        qno = '例' + exSeq + (exT && norm(exT.textContent) ? ' · ' + norm(exT.textContent) : '');
        var holder = document.createElement('div');
        var clone = card.cloneNode(true);
        removeAll(clone, '.ex-t,details,.ctb-btn');
        holder.appendChild(clone);
        stemNode = holder;
        if (cfg.mode === 'practice') {
          /* 实战编程题：题解（思路 + 代码 + 易错点 + 考点映射）紧跟在本 .ex 之后，直到下一个 .ex / 本节结束 */
          var ansHolder = document.createElement('div');
          var sib = card.nextElementSibling;
          while (sib && !sib.classList.contains('ex') && !sib.classList.contains('chap-head') && !sib.classList.contains('sec')) {
            ansHolder.appendChild(sib.cloneNode(true));
            sib = sib.nextElementSibling;
          }
          ansNode = ansHolder;
        } else {
          ansNode = ansEl;
        }
        btnHost = exT || card;
        btnWhere = exT ? 'append' : 'prepend';
      }
      st.cards.push({
        pos: i + 1, el: card, qid: qid, qno: qno,
        stemNode: stemNode, ansNode: ansNode, btnHost: btnHost, btnWhere: btnWhere,
        meta: metaFor(card)
      });
    });
  }

  /* ---------- 操作系统（kaoyan-408-os） ---------- */
  function adaptOS(st) {
    var m = location.pathname.match(/kaoyan-408-os\/ch(\d+)\/([^\/]+\.html)$/);
    if (!m) return;
    var chNum = parseInt(m[1], 10), file = m[2];
    if (file !== 'quiz.html') return;
    var CH = { 1: '第1章 计算机系统概述', 2: '第2章 进程与线程', 3: '第3章 内存管理', 4: '第4章 文件管理', 5: '第5章 输入/输出管理' };
    var chapter = CH[chNum] || ('第' + chNum + '章');
    var article = $('main article') || $('article') || $('main');
    if (!article) return;
    var h2s = $$('main article h2').length ? $$('main article h2') : $$('h2');
    var baseMeta = { book: '', bookOrder: 0, chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum };

    var qSeq = 0, zhSeq = 0, pos = 0, orphanStart = null;

    function metaWith(el) {
      var secEl = lastBefore(h2s, el);
      return {
        book: '', bookOrder: 0, chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum,
        section: secEl ? norm(secEl.textContent) : ''
      };
    }

    toArray(article.children).forEach(function (ch) {
      if (ch.classList.contains('q')) {
        orphanStart = null;
        pos++; qSeq++;
        var el = ch;
        if (!el.id) el.id = 'ctb-q-' + qSeq;
        var firstP = el.querySelector('p') || el;
        var strong = el.querySelector('strong');
        var qno = strong ? norm(strong.textContent) : ('第' + qSeq + '题');
        var stemClone = el.cloneNode(true);
        removeAll(stemClone, 'details,.ctb-btn');
        var ans = el.querySelector('details.qa .qa-body') || el.querySelector('details.qa');
        st.cards.push({
          pos: pos, el: el, qid: 'q' + qSeq, qno: qno,
          stemNode: stemClone, ansNode: ans,
          btnHost: firstP, btnWhere: 'append', meta: metaWith(el)
        });
      } else if (ch.tagName === 'DETAILS' && ch.classList.contains('qa') && !ch.closest('.q')) {
        pos++; zhSeq++;
        var start = orphanStart || ch.previousElementSibling;
        var nodes = [];
        if (start) {
          var cur = start;
          while (cur && cur !== ch) { nodes.push(cur); cur = cur.nextElementSibling; }
        }
        orphanStart = null;
        var holder = document.createElement('div');
        nodes.forEach(function (n) { holder.appendChild(n.cloneNode(true)); });
        var stStrong = holder.querySelector('strong');
        var zqno = (stStrong && /第\s*\d+\s*题/.test(stStrong.textContent)) ? norm(stStrong.textContent) : ('综合第' + zhSeq + '题');
        removeAll(holder, 'details,.ctb-btn');
        var anchorEl = start || ch;
        if (!anchorEl.id) anchorEl.id = 'ctb-zh-' + zhSeq;
        var zans = ch.querySelector('.qa-body') || ch;
        st.cards.push({
          pos: pos, el: anchorEl, qid: 'zh' + zhSeq, qno: zqno,
          stemNode: holder, ansNode: zans,
          btnHost: anchorEl, btnWhere: 'append', meta: metaWith(ch)
        });
      } else if (ch.tagName === 'P' && ch.querySelector('strong') && /^第\s*\d+\s*题/.test(norm(ch.querySelector('strong').textContent))) {
        orphanStart = ch;
      }
    });
  }

  /* ---------- 计算机组成原理（kaoyan-408-coa） ---------- */
  function adaptCOA(st) {
    var m = location.pathname.match(/kaoyan-408-coa\/ch(\d+)\/([^\/]+\.html)$/);
    if (!m) return;
    var chNum = parseInt(m[1], 10), file = m[2];
    if (file !== 'quiz.html') return;
    var CH = {
      1: '第1章 计算机系统概述', 2: '第2章 数据的表示和运算', 3: '第3章 存储系统', 4: '第4章 指令系统',
      5: '第5章 中央处理器', 6: '第6章 总线', 7: '第7章 输入/输出系统'
    };
    var chapter = CH[chNum] || ('第' + chNum + '章');
    var h2s = $$('main h2').length ? $$('main h2') : $$('h2');
    $$('.q-item').forEach(function (el, i) {
      var n = i + 1;
      if (!el.id) el.id = 'ctb-q-' + n;
      var noEl = el.querySelector('.q-no');
      var stemClone = el.cloneNode(true);
      removeAll(stemClone, 'details,.ctb-btn');
      var ans = el.querySelector('details.ans .ans-body') || el.querySelector('details.ans');
      var secEl = lastBefore(h2s, el);
      st.cards.push({
        pos: n, el: el, qid: 'q' + n,
        qno: noEl ? norm(noEl.textContent) : ('第' + n + '题'),
        stemNode: stemClone, ansNode: ans,
        btnHost: el.querySelector('p') || el, btnWhere: 'append',
        meta: {
          book: '', bookOrder: 0, chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum,
          section: secEl ? norm(secEl.textContent) : ''
        }
      });
    });
  }

  /* ---------- 计算机网络（kaoyan-408-networks） ---------- */
  function adaptNet(st) {
    var m = location.pathname.match(/kaoyan-408-networks\/ch(\d+)\/([^\/]+\.html)$/);
    if (!m) return;
    var chNum = parseInt(m[1], 10), file = m[2];
    if (file !== 'quiz.html' && file !== 'recall.html') return;
    var CH = {
      1: '第1章 计算机网络体系结构', 2: '第2章 物理层', 3: '第3章 数据链路层',
      4: '第4章 网络层', 5: '第5章 传输层', 6: '第6章 应用层'
    };
    var chapter = CH[chNum] || ('第' + chNum + '章');
    var isRecall = file === 'recall.html';
    var h2s = $$('main h2').length ? $$('main h2') : $$('h2');
    $$('.quiz-item').forEach(function (el, i) {
      var n = i + 1;
      if (!el.id) el.id = 'ctb-q-' + n;
      var qno;
      if (isRecall) {
        qno = '自测第' + n + '题';
      } else {
        var qn = el.querySelector('.q-no');
        var qs = el.querySelector('.q-src');
        qno = qn ? norm(qn.textContent) : ('第' + n + '题');
        if (qs && norm(qs.textContent)) qno += ' · ' + norm(qs.textContent);
      }
      var stemClone = el.cloneNode(true);
      removeAll(stemClone, 'details,.ctb-btn');
      var ans = el.querySelector('details.ans .ans-body') || el.querySelector('details.ans');
      var secEl = lastBefore(h2s, el);
      st.cards.push({
        pos: n, el: el, qid: 'q' + n, qno: qno,
        stemNode: stemClone, ansNode: ans,
        btnHost: el.querySelector('p') || el, btnWhere: 'append',
        meta: {
          book: isRecall ? '速记自测' : '', bookOrder: isRecall ? 1 : 0,
          chapter: chapter, chapterKey: 'ch' + chNum, chSort: chNum,
          section: secEl ? norm(secEl.textContent) : (isRecall ? '一分钟自测五问' : '')
        }
      });
    });
  }

  /* ---------- RELAX 1000题（relax-1000） ---------- */
  function adaptRelax(st) {
    var file = st.file;
    var m = file.match(/^(p(\d+)c(\d+))(?:-\d+)?\.html$/);
    if (!m) return;
    var chKey = m[1];
    var chSort = parseInt(m[2], 10) * 100 + parseInt(m[3], 10);
    var h1 = document.querySelector('.ch-head h1, main h1, h1');
    var chapter = h1 ? norm(h1.textContent) : chKey;
    var crumbEl = document.querySelector('.crumb');
    var section = crumbEl ? norm(crumbEl.textContent) : '';
    $$('article.q').forEach(function (card, i) {
      var cb = card.querySelector('input.master-cb[data-qid]');
      var qid = (cb && cb.getAttribute('data-qid')) || ('q' + (i + 1));
      var qnoEl = card.querySelector('.q-num');
      var ans = card.querySelector('details.ans');
      var stemClone = card.cloneNode(true);
      removeAll(stemClone, '.q-head,details.ans,.src');
      removeAll(stemClone, '.ctb-btn,.quiz-fb,.quiz-actions');
      st.cards.push({
        pos: i + 1, el: card, qid: qid,
        qno: qnoEl ? norm(qnoEl.textContent) : ('第' + (i + 1) + '题'),
        stemNode: stemClone, ansNode: ans,
        btnHost: card.querySelector('.q-head') || card, btnWhere: 'append',
        meta: {
          book: 'RELAX 1000题 · 408', bookOrder: 9,
          chapter: chapter, chapterKey: chKey, chSort: chSort, section: section
        }
      });
    });
  }

  var ADAPTERS = {
    jimibook: adaptJimibook,
    jimila: adaptJimila,
    jimigv: adaptJimigv,
    ds: adaptDS,
    os: adaptOS,
    coa: adaptCOA,
    net: adaptNet,
    relax: adaptRelax
  };

  /* ---------- 对外 API（quiz.js 答错自动收录） ---------- */
  function addCardByUid(uid, opts) {
    var rec = CARD_MAP[uid];
    if (!rec) return false;
    opts = opts || {};
    var items = loadAll();
    if (items[uid]) {
      if (rec.it.btn) paintButton(rec.it.btn, true, rec.it.meta && rec.it.meta.chapter);
      return true;
    }
    var entry = buildEntry(rec.st, rec.it);
    var tryItems = JSON.parse(JSON.stringify(items));
    tryItems[uid] = entry;
    if (saveAll(tryItems)) {
      if (rec.it.btn) paintButton(rec.it.btn, true, entry.chapter);
      refreshFab();
      toast((opts.auto ? '答错了，' : '') + '已加入错题本 · ' + (entry.chapter || '本章'));
      return true;
    }
    toast('保存失败：本地存储空间已满，请先到错题本导出 PDF 并移出部分旧题');
    return false;
  }
  function removeCardByUid(uid) {
    var items = loadAll();
    if (!items[uid]) return false;
    delete items[uid];
    if (saveAll(items)) {
      var rec = CARD_MAP[uid];
      if (rec && rec.it.btn) paintButton(rec.it.btn, false, rec.it.meta && rec.it.meta.chapter);
      refreshFab();
      return true;
    }
    return false;
  }
  function findCardRec(el) {
    for (var uid in CARD_MAP) {
      var rec = CARD_MAP[uid];
      if (rec.it.el === el || (el && rec.it.el.contains && rec.it.el.contains(el))) return rec;
    }
    return null;
  }
  window.CTB = {
    addFor: function (el, opts) {
      var rec = findCardRec(el);
      return rec ? addCardByUid(rec.uid, opts) : false;
    },
    addUid: addCardByUid,
    removeUid: removeCardByUid,
    removeFor: function (el) {
      var rec = findCardRec(el);
      return rec ? removeCardByUid(rec.uid) : false;
    },
    hasFor: function (el) {
      var rec = findCardRec(el);
      return !!(rec && loadAll()[rec.uid]);
    },
    uidFor: function (el) {
      var rec = findCardRec(el);
      return rec ? rec.uid : '';
    },
    recordAttempt: function (elOrUid, correct) {
      var uid = typeof elOrUid === 'string' ? elOrUid : ((findCardRec(elOrUid) || {}).uid || '');
      return uid ? recordAttemptByUid(uid, correct) : null;
    },
    attemptsFor: function (elOrUid) {
      var uid = typeof elOrUid === 'string' ? elOrUid : ((findCardRec(elOrUid) || {}).uid || '');
      return attemptsForUid(uid);
    },
    attemptsAll: function () {
      var doc = loadAttemptsDoc(), out = {};
      Object.keys(doc.items || {}).forEach(function (uid) { out[uid] = attemptTotals(doc.items[uid]); });
      return out;
    }
  };

  /* ============================================================
     按钮 / 悬浮入口 / 交互
     ============================================================ */
  var TOAST_TIMER = null;
  function toast(msg) {
    var el = document.getElementById('ctbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ctbToast';
      el.className = 'ctb-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(TOAST_TIMER);
    TOAST_TIMER = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }

  function refreshFab() {
    var n = Object.keys(loadAll()).length;
    var el = document.getElementById('ctbFabN');
    if (el) el.textContent = String(n);
  }

  function paintButton(btn, on, chapter) {
    btn.classList.toggle('on', !!on);
    btn.textContent = on ? '★ 已加错题本' : '＋ 错题本';
    btn.title = on ? '点击移出错题本' : ('做错了？加入「' + (chapter || '本章') + '」错题本');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function buildEntry(st, it) {
    var c = it, meta = c.meta || {};
    return {
      uid: c.uid,
      site: st.site,
      siteName: (SITES[st.site] || {}).name || st.site,
      group: (SITES[st.site] || {}).group || '',
      book: meta.book || '',
      bookOrder: meta.bookOrder || 0,
      chapter: meta.chapter || '',
      chapterKey: meta.chapterKey || '',
      chSort: meta.chSort || 0,
      section: meta.section || '',
      qno: c.qno || '',
      qid: c.qid || '',
      page: st.pageRel,
      anchor: (c.el && c.el.id) || '',
      qhtml: makeSnap(c.stemNode),
      ahtml: makeSnap(c.ansNode),
      pos: c.pos || 0,
      addedAt: Date.now()
    };
  }

  function initPage(st) {
    if (!st.cards.length) return;
    var all = loadAll();

    st.cards.forEach(function (it) {
      it.uid = st.site + '|' + st.pageRel + '|' + it.qid;
      CARD_MAP[it.uid] = { st: st, it: it, uid: it.uid };
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctb-btn';
      btn.setAttribute('data-ctb-uid', it.uid);
      btn.setAttribute('data-ctb', '1');
      paintButton(btn, !!all[it.uid], it.meta && it.meta.chapter);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var items = loadAll();
        if (items[it.uid]) {
          delete items[it.uid];
          if (saveAll(items)) {
            paintAll();
            refreshFab();
            toast('已移出错题本');
          } else {
            toast('操作失败：无法写入浏览器本地存储');
          }
        } else {
          var entry = buildEntry(st, it);
          var tryItems = JSON.parse(JSON.stringify(items));
          tryItems[it.uid] = entry;
          if (saveAll(tryItems)) {
            paintAll();
            refreshFab();
            toast('已加入错题本 · ' + (entry.chapter || '本章'));
          } else {
            toast('保存失败：本地存储空间已满，请先到错题本导出 PDF 并移出部分旧题');
          }
        }
      });
      if (it.btnWhere === 'prepend' && it.btnHost.firstChild) it.btnHost.insertBefore(btn, it.btnHost.firstChild);
      else it.btnHost.appendChild(btn);
      it.btn = btn;

      /* 刷题次数：选择题提交答案自动 +1；非选择题点一下手动记 1 次 */
      var attBtn = document.createElement('button');
      attBtn.type = 'button';
      attBtn.className = 'ctb-attempts';
      attBtn.setAttribute('data-ctb-attempt-uid', it.uid);
      attBtn.setAttribute('aria-label', '刷题次数');
      paintAttemptBadge(attBtn, it.uid);
      attBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var rec = CARD_MAP[it.uid];
        var card = rec && rec.it && rec.it.el;
        if (card && card.querySelector && card.querySelector('.quiz-submit')) {
          toast('选择题提交答案后会自动记 1 次；点「重做」再提交可继续累计');
          return;
        }
        var t = recordAttemptByUid(it.uid, null);
        if (t) toast('已记录：这题共刷了 ' + t.n + ' 次');
        else toast('记录失败：无法写入浏览器本地存储');
      });
      if (btn.parentNode) btn.parentNode.insertBefore(attBtn, btn.nextSibling);
      it.attBtn = attBtn;
    });

    function paintAll() {
      var items = loadAll();
      st.cards.forEach(function (it) {
        if (it.btn) paintButton(it.btn, !!items[it.uid], it.meta && it.meta.chapter);
        if (it.attBtn) paintAttemptBadge(it.attBtn, it.uid);
      });
    }

    window.addEventListener('storage', function (e) {
      if (e.key === STORE_KEY || e.key === null) { paintAll(); refreshFab(); }
      if (e.key === ATTEMPT_KEY || e.key === null) paintAttemptBadges();
    });
  }

  function ensureFab(st) {
    if (document.getElementById('ctbFab')) return;
    var a = document.createElement('a');
    a.id = 'ctbFab';
    a.className = 'ctb-fab';
    a.href = st.rootPrefix + 'cuotiben.html';
    a.title = '打开我的错题本（可统一导出 PDF）';
    a.innerHTML = '<span class="ctb-fab-ico">📕</span><span>错题本</span><span class="ctb-fab-n" id="ctbFabN">0</span>';
    document.body.appendChild(a);
    refreshFab();
  }

  function boot() {
    if (window.__ctbBooted) return;
    window.__ctbBooted = true;
    var st = pathInfo();
    if (!st) return;
    document.documentElement.setAttribute('data-ctb-site', st.site);
    st.cards = [];
    var adapter = ADAPTERS[st.site];
    if (adapter) {
      try { adapter(st); } catch (e) { if (window.console) console.error('[错题本] 适配失败：', e); }
    }
    ensureFab(st);
    try { initPage(st); } catch (e) { if (window.console) console.error('[错题本] 初始化失败：', e); }
    /* 从错题本「查看原题」带 #ctb-xxx 锚点跳转过来时，等动态 id 挂好后再定位一次 */
    if (location.hash && location.hash.indexOf('#ctb-') === 0) {
      setTimeout(function () {
        var target = document.getElementById(location.hash.slice(1));
        if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center' });
      }, 80);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();