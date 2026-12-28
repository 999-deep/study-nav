/* ============================================================
   选择题作答（RELAX 1000题 + 408 王道四本书）
   - 单选题 / 多选题：都先点击选项选中（可改），再点「提交答案」判对错
   - 提交后锁定并显示对错与正确答案；答错自动收进错题本
   - 可点「重做」重新选择提交
   ============================================================ */
(function () {
  'use strict';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function norm(s) { return String(s == null ? '' : s).replace(/[\s\u00a0\u3000]+/g, ' ').trim(); }
  function uniqLetters(s) {
    var out = [];
    String(s || '').toUpperCase().replace(/[^A-D]/g, '').split('').forEach(function (c) {
      if (out.indexOf(c) < 0) out.push(c);
    });
    return out.sort();
  }
  function setText(el, text) { el.textContent = text; }
  function isMultiLetters(letters) { return letters.length > 1; }

  function setupCard(cfg) {
    var card = cfg.card;
    var opts = cfg.options || [];
    if (!card || opts.length < 2) return false;
    var answer = uniqLetters(cfg.answer).filter(function (L) {
      return opts.some(function (o) { return o.letter === L; });
    });
    if (!answer.length) return false;
    if (answer.length !== uniqLetters(cfg.answer).length) return false; // 答案里有不存在的选项，跳过
    var multi = answer.length > 1;
    var locked = false;
    var selected = [];

    var fb = document.createElement('div');
    fb.className = 'quiz-fb';
    fb.style.display = 'none';
    if (cfg.after && cfg.after.parentNode) {
      cfg.after.parentNode.insertBefore(fb, cfg.after.nextSibling);
    } else {
      card.appendChild(fb);
    }
    var fbText = document.createElement('span');
    fbText.className = 'quiz-fb-text';
    var actions = document.createElement('span');
    actions.className = 'quiz-actions';
    fb.appendChild(fbText);
    fb.appendChild(actions);

    var SUBMIT_HINT = multi ? '多选题：选好选项后点「提交答案」' : '选好选项后点「提交答案」';
    var submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'quiz-submit';
    submitBtn.textContent = '提交答案';
    submitBtn.disabled = true;
    actions.appendChild(submitBtn);
    fb.style.display = '';
    fb.classList.add('hint');
    setText(fbText, SUBMIT_HINT);

    function optEl(o) { return o.el; }
    function paint() {
      opts.forEach(function (o) {
        var el = optEl(o);
        el.classList.toggle('selected', selected.indexOf(o.letter) >= 0 && !locked);
      });
    }
    function clearJudge() {
      opts.forEach(function (o) {
        var el = optEl(o);
        el.classList.remove('correct', 'wrong', 'selected');
      });
      card.classList.remove('quiz-wrong');
    }
    function addToWrongbook() {
      var added = false;
      try {
        if (window.CTB && typeof window.CTB.addFor === 'function') {
          added = !!window.CTB.addFor(card, { auto: true });
        }
      } catch (e) { added = false; }
      return added;
    }
    function judge() {
      if (locked) return;
      var picked = selected.slice().sort();
      var ok = picked.length === answer.length && picked.every(function (L, i) { return L === answer[i]; });
      locked = true;
      try {
        if (window.CTB && typeof window.CTB.recordAttempt === 'function') {
          window.CTB.recordAttempt(card, ok);
        }
      } catch (e) {}
      opts.forEach(function (o) {
        var el = optEl(o);
        el.classList.remove('selected');
        if (answer.indexOf(o.letter) >= 0) el.classList.add('correct');
        if (picked.indexOf(o.letter) >= 0 && answer.indexOf(o.letter) < 0) el.classList.add('wrong');
      });
      fb.style.display = '';
      fb.classList.remove('hint');
      actions.innerHTML = '';
      if (ok) {
        fb.classList.remove('bad');
        fb.classList.add('ok');
        setText(fbText, '回答正确 ✓  正确答案：' + answer.join('、'));
      } else {
        fb.classList.remove('ok');
        fb.classList.add('bad');
        card.classList.add('quiz-wrong');
        var added = addToWrongbook();
        setText(fbText, '答错了 ✗  正确答案：' + answer.join('、') +
          (added ? '，已自动加入错题本' : '（错题本未收录，请点题头「＋ 错题本」）'));
      }
      if (!cfg.hideRedo) {
        var redo = document.createElement('button');
        redo.type = 'button';
        redo.className = 'quiz-redo';
        redo.textContent = '重做';
        redo.addEventListener('click', function () {
          locked = false;
          selected = [];
          clearJudge();
          fb.classList.remove('ok', 'bad');
          fb.classList.add('hint');
          fb.style.display = '';
          actions.innerHTML = '';
          submitBtn.disabled = true;
          actions.appendChild(submitBtn);
          setText(fbText, SUBMIT_HINT);
        });
        actions.appendChild(redo);
      }
    }
    function pick(letter) {
      if (locked) return;
      if (!multi) {
        selected = [letter];
        paint();
        submitBtn.disabled = selected.length === 0;
        return;
      }
      var idx = selected.indexOf(letter);
      if (idx >= 0) selected.splice(idx, 1);
      else selected.push(letter);
      paint();
      submitBtn.disabled = selected.length === 0;
    }

    opts.forEach(function (o) {
      var el = optEl(o);
      el.classList.add('quiz-opt');
      el.setAttribute('data-opt', o.letter);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', '选项 ' + o.letter);
      el.addEventListener('click', function (ev) {
        if (el.closest && el.closest('a')) return;
        ev.preventDefault();
        ev.stopPropagation();
        pick(o.letter);
      });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          pick(o.letter);
        }
      });
    });
    if (submitBtn) {
      submitBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (selected.length) judge();
      });
    }
    return true;
  }

  /* ============================================================
     站点适配：解析题目 → 统一选项 → setupCard
     ============================================================ */

  /* ---------- RELAX 1000题 ---------- */
  function initRelax() {
    var n = 0;
    $$('article.q[data-qid]').forEach(function (card) {
      var ansRaw = card.getAttribute('data-ans') || '';
      var ans = uniqLetters(ansRaw);
      if (!ans.length) return;
      var lis = $$('ol.opts li.opt-item', card);
      if (lis.length < 2) return;
      var opts = lis.map(function (li) {
        return { el: li, letter: li.getAttribute('data-opt') || '' };
      }).filter(function (o) { return /^[A-D]$/.test(o.letter); });
      if (opts.length !== lis.length) return;
      var optsWrap = $('ol.opts', card);
      if (setupCard({ card: card, options: opts, answer: ans.join(''), after: optsWrap })) n++;
    });
    return n;
  }

  /* ---------- 数据结构 · 王道课后题 wdex ---------- */
  function initDS() {
    var n = 0;
    $$('.prob').forEach(function (card) {
      var dtype = card.getAttribute('data-type') || '';
      if (dtype.indexOf('选择') < 0) return;
      var optsWrap = $('.prob-desc .opts', card);
      if (!optsWrap) return;
      var optEls = $$('.opt', optsWrap);
      if (optEls.length !== 4) return;
      var opts = [];
      for (var i = 0; i < optEls.length; i++) {
        var b = optEls[i].querySelector('b, strong');
        var m = b ? norm(b.textContent).match(/^([A-D])/) : null;
        if (!m) return;
        opts.push({ el: optEls[i], letter: m[1] });
      }
      var letters = opts.map(function (o) { return o.letter; }).sort().join('');
      if (letters !== 'ABCD') return;
      var body = card.querySelector('details.ans .ans-body') || card.querySelector('details.ans');
      var txt = body ? body.textContent : '';
      var mAns = txt.match(/独立验算[：:][^。；\n]{0,16}?选\s*([A-D](?:\s*[、,，和]?\s*[A-D])*)/) ||
                 txt.match(/答案[：:]\s*([A-D](?:\s*[、,，和]?\s*[A-D])*)/);
      if (!mAns) return;
      var ans = uniqLetters(mAns[1]);
      if (!ans.length) return;
      if (setupCard({ card: card, options: opts, answer: ans.join(''), after: optsWrap })) n++;
    });
    return n;
  }

  /* ---------- 操作系统 · chN/quiz.html ----------
     页面自带的「自测模式」已经生成了 button.opt 按钮组（.opt-row），
     这里直接接管这组按钮：先克隆按钮去掉页面原先「点一下即判分」的事件，
     改成和其余题库一致：选好选项 → 点「提交答案」判对错 → 答错自动进错题本。 */
  function initOS() {
    var n = 0;
    var statEl = document.getElementById('qpStat');
    if (statEl) statEl.textContent = '选好选项后点「提交答案」，错题自动进错题本';
    $$('.q').forEach(function (card) {
      if (card.closest && card.closest('details')) return;
      var box = card.querySelector('.opt-row');
      if (!box || box.getAttribute('data-quiz-done') === '1') return;
      var rawBtns = $$('button.opt', box);
      if (rawBtns.length !== 4) return;
      // 去掉页面原有自测事件与旧作答状态（克隆节点不会带走 addEventListener）
      box.classList.remove('answered');
      var btns = rawBtns.map(function (btn) {
        var clone = btn.cloneNode(true);
        clone.classList.remove('right', 'wrong', 'dim');
        btn.parentNode.replaceChild(clone, btn);
        return clone;
      });
      var opts = [];
      for (var i = 0; i < btns.length; i++) {
        var k = btns[i].getAttribute('data-k') || '';
        if (!/^[A-D]$/.test(k)) {
          var mm = norm(btns[i].textContent).match(/^([A-D])[.．、]/);
          k = mm ? mm[1] : '';
        }
        if (!k) return;
        opts.push({ el: btns[i], letter: k });
      }
      var letters = opts.map(function (o) { return o.letter; }).sort().join('');
      if (letters !== 'ABCD') return;
      var ansEl = card.querySelector('.answer-tag');
      var ansTxt = ansEl ? norm(ansEl.textContent) : '';
      var am = ansTxt.match(/^答案[：:]\s*([A-D])$/);
      if (!am) return;
      if (setupCard({ card: card, options: opts, answer: am[1], after: box, hideRedo: true })) {
        box.setAttribute('data-quiz-done', '1');
        n++;
      }
    });
    return n;
  }

  /* ---------- 计算机组成原理 · chN/quiz.html（ol.options li） ---------- */
  function initCOA() {
    var n = 0;
    $$('.q-item').forEach(function (card) {
      var ol = card.querySelector('ol.options');
      if (!ol) return;
      var lis = $$('li', ol);
      if (lis.length !== 4) return;
      var ansEl = card.querySelector('.ans-letter') || card.querySelector('.ans-body');
      var ansTxt = ansEl ? norm(ansEl.textContent) : '';
      var am = ansTxt.match(/答案\s*[：:]?\s*([A-D](?:\s*[、,，和]?\s*[A-D])*)/);
      if (!am) return;
      var ans = uniqLetters(am[1]);
      if (!ans.length) return;
      var opts = lis.map(function (li, i) {
        return { el: li, letter: 'ABCD'[i] };
      });
      if (setupCard({ card: card, options: opts, answer: ans.join(''), after: ol })) n++;
    });
    return n;
  }

  /* ---------- 计算机网络 · chN/quiz.html（ul.choices li） ---------- */
  function initNET() {
    var n = 0;
    $$('.quiz-item').forEach(function (card) {
      var ul = card.querySelector('ul.choices');
      if (!ul) return;
      var lis = $$('li', ul);
      if (lis.length !== 4) return;
      var opts = [];
      for (var i = 0; i < lis.length; i++) {
        var m = norm(lis[i].textContent).match(/^([A-D])[.．、]/);
        if (!m) return;
        opts.push({ el: lis[i], letter: m[1] });
      }
      var letters = opts.map(function (o) { return o.letter; }).sort().join('');
      if (letters !== 'ABCD') return;
      var ansEl = card.querySelector('.ans-key') || card.querySelector('.ans-body');
      var ansTxt = ansEl ? norm(ansEl.textContent) : '';
      if (/[①②③④⑤⑥⑦⑧⑨]/.test(ansTxt.slice(0, 30))) return;
      var am = ansTxt.match(/答案\s*[：:]?\s*([A-D](?:\s*[、,，和]?\s*[A-D])*)/);
      if (!am) return;
      var ans = uniqLetters(am[1]);
      if (!ans.length) return;
      if (setupCard({ card: card, options: opts, answer: ans.join(''), after: ul })) n++;
    });
    return n;
  }

  function boot() {
    if (window.__quizBooted) return;
    window.__quizBooted = true;
    var site = document.documentElement.getAttribute('data-ctb-site') || '';
    var count = 0;
    try {
      if (site === 'relax') count = initRelax();
      else if (site === 'ds') count = initDS();
      else if (site === 'os') count = initOS();
      else if (site === 'coa') count = initCOA();
      else if (site === 'net') count = initNET();
    } catch (e) {
      if (window.console) console.error('[quiz] 初始化失败：', e);
    }
    window.__quizCount = count;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();