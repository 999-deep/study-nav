/* 考研英语长难句学习手册 — 原生 JS，无依赖 */
(function () {
  'use strict';
  var KEY = 'es_progress_v1';
  var PAGE_SIZE = 20; // 注意：必须与 build_site.py 的 PAGE_SIZE 保持一致，否则 resume 深链页码错位

  function loadState() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY));
      // 只接受扁平对象，防止存储被写成 123/"abc"/数组导致后续赋值抛错
      return (typeof o === 'object' && o !== null && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  }
  function saveState(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* 隐私模式等场景静默 */ }
  }
  var state = loadState();

  function isMastered(id) { return !!state[id]; }

  /* ---------- 卡片状态 ---------- */
  function applyCard(card) {
    var id = card.getAttribute('data-id');
    var btn = card.querySelector('.master-btn');
    if (!btn) return;
    if (isMastered(id)) {
      card.classList.add('mastered');
      btn.textContent = '✓ 已掌握';
      btn.classList.add('on');
      btn.setAttribute('aria-pressed', 'true');
    } else {
      card.classList.remove('mastered');
      btn.textContent = '○ 标记已掌握';
      btn.classList.remove('on');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  /* ---------- 进度条 ---------- */
  function updateProgress() {
    var bars = document.querySelectorAll('.progress[data-scope]');
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i];
      var ids = (bar.getAttribute('data-ids') || '').split(',').filter(Boolean);
      if (!ids.length) continue;
      var done = 0;
      for (var j = 0; j < ids.length; j++) if (isMastered(ids[j])) done++;
      var fill = bar.querySelector('.progress-fill');
      var row = bar.closest('.progress-row');
      var text = row ? row.querySelector('.progress-text') : null;
      if (fill) fill.style.width = (ids.length ? (done * 100 / ids.length) : 0) + '%';
      if (text) text.textContent = done + ' / ' + ids.length;
    }
  }

  /* ---------- 继续学习链接 ---------- */
  function updateResume() {
    var links = document.querySelectorAll('a.resume-link[data-book]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var book = a.getAttribute('data-book');
      var prefix = a.getAttribute('data-href-prefix') || '';
      var base = book === 'binbin66' ? 'b66-' : 'b100-';
      var first = null;
      for (var n = 1; n <= 200; n++) {
        var id = base + n;
        var maxN = book === 'binbin66' ? 66 : 100;
        if (n > maxN) break;
        if (!isMastered(id)) { first = id; break; }
      }
      if (!first) first = base + '1'; // 全部掌握则回到第 1 句复习
      var num = parseInt(first.slice(base.length), 10);
      var page = Math.floor((num - 1) / PAGE_SIZE) + 1;
      a.setAttribute('href', prefix + 'p' + page + '.html#' + first);
    }
  }

  /* ---------- 事件 ---------- */
  function bind() {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var btn = t.closest ? t.closest('.master-btn') : null;
      if (btn) {
        var card = btn.closest('.card');
        var id = card ? card.getAttribute('data-id') : null;
        if (id) {
          if (state[id]) delete state[id]; else state[id] = 1;
          saveState(state);
          applyCard(card);
          updateProgress();
          updateResume();
        }
        ev.preventDefault();
        return;
      }
      var expand = t.closest ? t.closest('[data-expand-all]') : null;
      if (expand) { setAll(true); }
      var collapse = t.closest ? t.closest('[data-collapse-all]') : null;
      if (collapse) { setAll(false); }
      var reset = t.closest ? t.closest('[data-reset]') : null;
      if (reset) {
        var scope = reset.getAttribute('data-reset');
        var label = scope === 'all' ? '全部' : (scope === 'binbin66' ? '《斌斌66句》' : '《百句实战》');
        if (confirm('确定要清空' + label + '的「已掌握」记录吗？此操作不可恢复。')) {
          if (scope === 'all') state = {};
          else {
            var base = scope === 'binbin66' ? 'b66-' : 'b100-';
            var maxN = scope === 'binbin66' ? 66 : 100;
            for (var n = 1; n <= maxN; n++) delete state[base + n];
          }
          saveState(state);
          refreshAll();
        }
      }
    });
  }

  function setAll(open) {
    var cards = document.querySelectorAll('details.card');
    for (var i = 0; i < cards.length; i++) cards[i].open = open;
  }

  function refreshAll() {
    var cards = document.querySelectorAll('details.card[data-id]');
    for (var i = 0; i < cards.length; i++) applyCard(cards[i]);
    updateProgress();
    updateResume();
  }

  /* ---------- 初始化 ---------- */
  bind();
  refreshAll();

  // 深链：#b66-12 自动展开并滚动
  if (location.hash) {
    var el = document.getElementById(location.hash.slice(1));
    if (el && el.tagName === 'DETAILS') {
      el.open = true;
      setTimeout(function () { el.scrollIntoView({ block: 'start' }); }, 30);
    }
  }
})();
