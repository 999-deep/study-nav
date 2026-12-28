/* 单词查询页逻辑 — 纯原生 JS，索引数据由 assets/words-index.js 提供 */
(function () {
  'use strict';
  var INDEX = window.WORD_INDEX || [];
  var input = document.getElementById('q');
  var list = document.getElementById('results');
  var meta = document.getElementById('meta');
  var clearBtn = document.getElementById('clear');
  var CAP = 120;

  // 排序优先级：完全匹配 > 前缀 > 词内包含 > 仅释义命中
  function rank(item, q) {
    var i = item.k.indexOf(q);
    if (i === 0) return item.k.length === q.length ? 0 : 1;
    if (i > 0) return 2;
    if ((item.def || '').indexOf(q) >= 0) return 3;
    return -1;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function wordEl(item, q) {
    var w = el('span', 'ew');
    var i = q ? item.k.indexOf(q) : -1;
    if (i >= 0) {
      if (i > 0) w.appendChild(document.createTextNode(item.k.slice(0, i)));
      w.appendChild(el('mark', null, item.k.slice(i, i + q.length)));
      w.appendChild(document.createTextNode(item.k.slice(i + q.length)));
    } else {
      w.textContent = item.k;
    }
    return w;
  }

  function entryEl(item, q) {
    var art = el('article', 'entry');
    var hd = el('div', 'entry-head');
    hd.appendChild(wordEl(item, q));
    if (item.ipa) hd.appendChild(el('span', 'ipa', item.ipa));
    if (item.pos) hd.appendChild(el('span', 'pos', item.pos));
    art.appendChild(hd);
    art.appendChild(el('p', 'def', item.def));
    var occ = el('div', 'occ');
    occ.appendChild(el('span', 'occ-label', '出现于：'));
    item.occ.forEach(function (o) {
      var a = el('a', 'badge ' + (o.book === 'binbin66' ? 'badge-binbin' : 'badge-baiju'),
                 (o.book === 'binbin66' ? '斌斌66句' : '百句实战') + ' · 第' + o.num + '句');
      a.href = o.href;
      occ.appendChild(a);
    });
    art.appendChild(occ);
    return art;
  }

  function render(q) {
    q = (q || '').trim().toLowerCase();
    list.textContent = '';
    if (!q) {
      meta.textContent = '输入单词或中文释义开始查询；共收录 ' + INDEX.length + ' 个词条。';
      return;
    }
    var hits = [];
    for (var i = 0; i < INDEX.length; i++) {
      var r = rank(INDEX[i], q);
      if (r >= 0) hits.push({ r: r, it: INDEX[i] });
    }
    hits.sort(function (a, b) {
      return a.r - b.r || (a.it.k < b.it.k ? -1 : a.it.k > b.it.k ? 1 : 0);
    });
    if (!hits.length) {
      meta.textContent = '没有匹配「' + q + '」的词条，试试只输入词根或检查拼写。';
      return;
    }
    meta.textContent = '匹配到 ' + hits.length + ' 个词条' + (hits.length > CAP ? '（显示前 ' + CAP + ' 个）' : '');
    var frag = document.createDocumentFragment();
    hits.slice(0, CAP).forEach(function (h) { frag.appendChild(entryEl(h.it, q)); });
    list.appendChild(frag);
  }

  input.addEventListener('input', function () { render(input.value); });
  clearBtn.addEventListener('click', function () { input.value = ''; render(''); input.focus(); });

  // 支持从句子卡片跳转：words.html?q=word
  var q0 = '';
  try { q0 = new URLSearchParams(location.search).get('q') || ''; } catch (e) { /* 极老浏览器降级 */ }
  if (q0) input.value = q0;
  render(q0);
  if (!q0) input.focus();
})();
