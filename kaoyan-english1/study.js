"use strict";
// Content is prepared offline. Browsing and vocabulary lookup require no translation API.
var studyYears = Object.create(null), studyYearLoads = Object.create(null);
var studySentences = Object.create(null), studyPapers = Object.create(null);
var studyIndex = null, studyIndexLoad = null, studyDictLoad = null;
var studyLookupSerial = 0, studyViewSerial = 0, studyLastLookup = null;
var studySuggestionCache = new Map(), studyLengthBuckets = Object.create(null);
var studyMigrationPending = new Set();

function studyPlain(s){ return String(s || "").replace(/\*\*/g, ""); }
function studyNormalize(s){ return studyPlain(s).toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim(); }
function studyKey(s){ return studyNormalize(s).replace(/[^a-z0-9]+/g, " ").trim(); }
function studyPause(){ return new Promise(function(resolve){ setTimeout(resolve, 0); }); }
function studyAsset(path){ return path + "?v=" + encodeURIComponent(SITE_MANIFEST.version); }
async function studyFetch(path){
  // 直接双击 index.html（file://）时，浏览器禁止 fetch 本地 JSON；
  // 此时由 data/all-data.js 提供同一份离线数据，页面无需服务器也能打开。
  if(window.__STUDY_DATA_BUNDLE__ && Object.prototype.hasOwnProperty.call(window.__STUDY_DATA_BUNDLE__, path)){
    return window.__STUDY_DATA_BUNDLE__[path];
  }
  var controller = typeof AbortController === "function" ? new AbortController() : null;
  var timer;
  try {
    return await Promise.race([
      fetch(studyAsset(path), controller ? {signal:controller.signal} : {}).then(function(r){
        if(!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }),
      new Promise(function(_, reject){ timer = setTimeout(function(){ if(controller) controller.abort(); reject(new Error("加载超时")); }, 15000); })
    ]);
  } finally { clearTimeout(timer); }
}
function studyRegister(value, year, type){
  if(!value || typeof value !== "object") return;
  if(Array.isArray(value)){ value.forEach(function(v){ studyRegister(v, year, type); }); return; }
  ["sentences", "directionSentences"].forEach(function(k){
    (value[k] || []).forEach(function(s){
      if(!s.id || studySentences[s.id]) return;
      var ctx = Object.assign({}, s, {year:year, type:type, sent:studyPlain(s.en), sentZh:studyPlain(s.zh)});
      studySentences[s.id] = ctx;
      (studyPapers[year + ":" + type] || (studyPapers[year + ":" + type] = [])).push(ctx);
    });
  });
  Object.keys(value).forEach(function(k){ if(k !== "sentences" && k !== "directionSentences") studyRegister(value[k], year, type); });
}
function studyLoadYear(year){
  year = Number(year);
  if(!SITE_MANIFEST.years[year]) return Promise.reject(new Error("未收录该年份"));
  if(studyYears[year]) return Promise.resolve(DB[year]);
  if(studyYearLoads[year]) return studyYearLoads[year];
  studyYearLoads[year] = studyFetch("data/" + year + ".json").then(function(parts){
    if(!Array.isArray(parts) || parts.length !== SITE_MANIFEST.years[year].length) throw new Error("年份数据不完整");
    parts.forEach(function(p){ DB[year][p.type] = p.data; studyRegister(p.data, year, p.type); });
    studyYears[year] = true;
    return DB[year];
  }).catch(function(e){ delete studyYearLoads[year]; throw e; });
  return studyYearLoads[year];
}
function studyLoadIndex(){
  if(studyIndex) return Promise.resolve(studyIndex);
  if(!studyIndexLoad) studyIndexLoad = studyFetch("data/lookup-index.json").then(function(data){ studyIndex = data; return data; }).catch(function(e){ studyIndexLoad = null; throw e; });
  return studyIndexLoad;
}
function studyLoadDictionary(){
  if(DICT) return Promise.resolve();
  if(studyDictLoad) return studyDictLoad;
  studyDictLoad = studyFetch("data/dictionary.json").then(async function(raw){
    if(!raw || !Array.isArray(raw.entries)) throw new Error("词库格式错误");
    var map = Object.create(null);
    for(var i = 0; i < raw.entries.length; i++){
      var line = raw.entries[i], p1 = line.indexOf("|"), p2 = line.indexOf("|", p1 + 1);
      if(p1 >= 0 && p2 >= 0){
        var w = line.slice(0, p1).toLowerCase();
        if(!map[w]) map[w] = {ph:line.slice(p1 + 1, p2), tr:line.slice(p2 + 1)};
      }
      if(i && i % 750 === 0) await studyPause();
    }
    DICT_FORMS = raw.forms || Object.create(null);
    DICT_KEYS = Object.keys(map);
    DICT_KEYS.forEach(function(k){ (studyLengthBuckets[k.length] || (studyLengthBuckets[k.length] = [])).push(k); });
    DICT = map;
  }).catch(function(e){ studyDictLoad = null; throw e; });
  return studyDictLoad;
}
function studyEntry(w){
  var rel = DICT_FORMS && DICT_FORMS[w], base = rel ? rel.split("|")[0].toLowerCase() : null;
  if(DICT && DICT[w] && (!base || /^(?:n|v|vi|vt|a|adj|adv|ad|prep|conj|pron)\.\s/i.test(DICT[w].tr))) return {base:w, entry:DICT[w], rel:null};
  base = base || (DICT ? ruleLemmatize(w) : null);
  if(base && DICT[base]) return {base:base, entry:DICT[base], rel:rel ? rel.split("|")[1] : "变形"};
  return null;
}
function studyWordSet(ctx){
  if(ctx.wordSet && ctx.wordSetWithDict === !!DICT) return ctx.wordSet;
  var set = new Set((studyNormalize(ctx.sent).match(/[a-z]+(?:['-][a-z]+)*/g) || []));
  Array.from(set).forEach(function(w){ var f = DICT_FORMS && DICT_FORMS[w]; if(f) set.add(f.split("|")[0].toLowerCase()); });
  Object.keys(ctx.glossary || {}).forEach(function(w){ set.add(w); });
  ctx.wordSet = set; ctx.wordSetWithDict = !!DICT;
  return set;
}
function studyHasWord(ctx, w){
  if(!ctx) return false;
  var words = studyWordSet(ctx), entry = studyEntry(w);
  if(words.has(w) || (entry && words.has(entry.base))) return true;
  if(w.includes(" ")) return (" " + studyKey(ctx.sent) + " ").includes(" " + studyKey(w) + " ");
  return false;
}
function studySense(w, ctx){
  if(!ctx || !studyHasWord(ctx,w)) return "";
  var gl = ctx.glossary || {}, entry = studyEntry(w);
  return gl[w] || (entry && gl[entry.base]) || "";
}
// A literal dictionary/translation match is useful evidence, but is not a reviewed gloss.
function studyReference(w, ctx){
  if(!ctx || !studyHasWord(ctx,w))return "";
  var entry=studyEntry(w);if(!entry)return "";
  var candidates=Array.from(new Set((entry.entry.tr.match(/[\u3400-\u9fff]{2,}/g)||[]).map(function(s){return s.length>2?s.replace(/[的地]$/,""):s;})));
  var found=candidates.filter(function(s){return s.length>=2 && ctx.sentZh.includes(s);});
  found=found.filter(function(s){return !found.some(function(other){return other!==s && other.includes(s);});});
  return found.length===1 ? found[0] : "";
}
function studyMeaningLabel(kind){return kind==='translation-match'?'译文对应义（参考）':'本句义';}
async function studyFindContext(w, explicit){
  if(explicit && studyHasWord(explicit,w)) return explicit;
  if($("view-paper").classList.contains("active")){
    var current = (studyPapers[curYear + ":" + curType] || []).filter(function(s){ return studyHasWord(s,w); });
    if(current.length) return current.find(function(s){ return studySense(w,s); }) || current[0];
  }
  var index = await studyLoadIndex(), entry = studyEntry(w);
  var locations = index[w] || (entry && index[entry.base]) || [];
  if(!locations.length) return null;
  var loc = locations[0]; await studyLoadYear(loc[0]);
  return studyHasWord(studySentences[loc[2]],w) ? studySentences[loc[2]] : null;
}
/* ============================================================
   背单词词库（来自 kaoyan-vocab5）—— 文章内点词 / 点词组即时看释义
   数据文件：data/vocab-exam.json
   ============================================================ */
var studyVocab = null, studyVocabForms = null, studyPhraseMap = null, studyVocabYear = 0, studyPhraseYear = 0;
var studyVocabLoads = Object.create(null);
var studyPhraseLoads = Object.create(null);
function studyLoadPhrases(year){
  year = Number(year) || 0;
  if(!year) return Promise.resolve();
  if(studyPhraseMap && (studyPhraseYear === year || studyVocabYear === year)) return Promise.resolve();
  if(studyPhraseLoads[year]) return studyPhraseLoads[year];
  studyPhraseLoads[year] = studyFetch("data/vocab-" + year + "-phrases.json").then(function(raw){
    if(!raw) throw new Error("词组表为空");
    if(!curYear || year === Number(curYear)){
      studyPhraseMap = raw.phrases || {};
      studyPhraseYear = year;
    }
    return raw;
  }).catch(function(e){ delete studyPhraseLoads[year]; throw e; });
  return studyPhraseLoads[year];
}
function studyLoadVocab(year){
  year = Number(year) || 0;
  if(studyVocab && studyVocabYear === year) return Promise.resolve();
  if(studyVocabLoads[year]) return studyVocabLoads[year];
  // 每套真题只带当年出现的词/词组；首屏不等这个文件，后台预取，点词时随用随取。
  var path = year ? ("data/vocab-" + year + ".json") : "data/vocab-exam.json";
  studyVocabLoads[year] = studyFetch(path).then(function(raw){
    if(!raw || !raw.words) throw new Error("词库格式错误");
    if(!curYear || !year || year === Number(curYear)){
      studyVocab = raw.words;
      studyVocabForms = raw.forms || {};
      studyPhraseMap = raw.phrases || {};
      studyVocabYear = year;
      studyPhraseYear = year;
    }
    return raw;
  }).catch(function(e){ delete studyVocabLoads[year]; throw e; });
  return studyVocabLoads[year];
}
function studyVocabResolve(rawWord){
  var w = studyNormalize(rawWord).replace(/^[^a-z]+|[^a-z']+$/g, "");
  if(!studyVocab || !w) return null;
  if(studyVocab[w]) return {raw:rawWord, base:w, entry:studyVocab[w], form:null};
  var base = studyVocabForms[w] || null, m;
  if(!base){
    if((m = w.match(/(.+)ies$/)) && m[1].length > 1) base = m[1] + "y";
    else if((m = w.match(/(.+)(es)$/)) && /(?:s|x|z|ch|sh)$/.test(m[1])) base = m[1];
    else if((m = w.match(/(.+)s$/)) && !/ss$/.test(w)) base = m[1];
    else if((m = w.match(/(.+)ied$/)) && m[1].length > 1) base = m[1] + "y";
    else if((m = w.match(/(.+)ing$/))){
      var b = m[1];
      if(studyVocab[b]) base = b;
      else if(studyVocab[b + "e"]) base = b + "e";
      else if(/(..)(.)\2$/.test(b) && studyVocab[b.slice(0, -1)]) base = b.slice(0, -1);
    } else if((m = w.match(/(.+)ed$/))){
      var b2 = m[1];
      if(studyVocab[b2]) base = b2;
      else if(studyVocab[b2 + "e"]) base = b2 + "e";
      else if(/(..)(.)\2$/.test(b2) && studyVocab[b2.slice(0, -1)]) base = b2.slice(0, -1);
    }
  }
  if(base && studyVocab[base]) return {raw:rawWord, base:base, entry:studyVocab[base], form:w};
  return null;
}

/* 把整句英文变成可点的单词 / 词组（保留 **核心词** 高亮） */
function studyEnSegment(text, bold){
  if(!text) return "";
  var re = /[A-Za-z]+(?:[’'][A-Za-z]+)*(?:-[A-Za-z]+)*/g, toks = [], m;
  while((m = re.exec(text))) toks.push({s:m.index, e:re.lastIndex, t:m[0], low:m[0].toLowerCase().replace(/[’]/g, "'")});
  var out = "", last = 0, i = 0;
  while(i < toks.length){
    var tk0 = toks[i];
    // 选项标号 [A]/[B] 不包成可点单词，点它直接走选项揭晓答案
    if(tk0.t.length === 1 && /[A-Z]/.test(tk0.t) && text[tk0.s - 1] === "[" && text[tk0.e] === "]"){
      out += esc(text.slice(last, tk0.e));
      last = tk0.e; i++; continue;
    }
    var matched = null;
    if(studyPhraseMap){
      for(var L = Math.min(6, toks.length - i); L >= 2; L--){
        var ok = true;
        for(var k = i; k < i + L - 1; k++){
          if(text.slice(toks[k].e, toks[k + 1].s).trim() !== ""){ ok = false; break; }
        }
        if(!ok) continue;
        var parts = [];
        for(var k2 = i; k2 < i + L; k2++) parts.push(toks[k2].low);
        var key = parts.join(" ");
        if(studyPhraseMap[key]){ matched = {len:L, key:key}; break; }
      }
    }
    if(matched){
      var st = toks[i].s, en = toks[i + matched.len - 1].e;
      out += esc(text.slice(last, st));
      out += '<span class="vph' + (bold ? ' kw' : '') + '" role="button" tabindex="0" data-vph="' + esc(matched.key) + '" data-vw="' + esc(toks[i].low) + '">' + esc(text.slice(st, en)) + '</span>';
      last = en; i += matched.len; continue;
    }
    var tk = toks[i];
    out += esc(text.slice(last, tk.s));
    out += '<span class="vw' + (bold ? ' kw' : '') + '" role="button" tabindex="0" data-vw="' + esc(tk.low) + '">' + esc(tk.t) + '</span>';
    last = tk.e; i++;
  }
  out += esc(text.slice(last));
  return out;
}
function studyEnHtml(raw){
  var parts = String(raw || "").split("**"), out = "";
  for(var i = 0; i < parts.length; i++){
    if(!parts[i]) continue;
    if(i % 2 === 0) out += studyEnSegment(parts[i], false);
    else if(/[A-Za-z]/.test(parts[i])) out += studyEnSegment(parts[i], true);
    else out += '<span class="kw">' + esc(parts[i]) + '</span>';
  }
  return out;
}

function studySentenceHtml(s){
  var attrs = s.id ? ' data-sentence="' + esc(s.id) + '"' : "";
  return '<div class="biline"' + attrs + '><div class="en" lang="en">' + studyEnHtml(s.en) + '</div><div class="zh" lang="zh-CN">' + fmt(s.zh) + '</div>' +
    '<button type="button" class="zh-toggle" aria-expanded="false" title="显示 / 收起本句译文">译</button>' +
    (s.note ? '<div class="source-note">' + esc(s.note) + '</div>' : '') + '</div>';
}
function studyPairHtml(p){
  return '<div class="sentence-group">' + ((p[2] && p[2].sentences) || [{en:p[0],zh:p[1]}]).map(studySentenceHtml).join("") + '</div>';
}
function studyContextHtml(w,ctx){
  if(!ctx) return '<div class="dict-tip">未定位到包含该词的原句。以下为通用词典义。</div>';
  var sense = studySense(w,ctx), reference = sense ? "" : studyReference(w,ctx);
  var name = (TYPES.find(function(t){ return t.id === ctx.type; }) || {}).name || "";
  return '<div class="d-context">' +
    (sense || reference ? '<div class="d-context-label">' + studyMeaningLabel(sense?'reviewed':'translation-match') + '</div><div class="d-context-sense">' + esc(sense || reference) + '</div>' : '<div class="dict-tip">结合下方原句理解；通用词典义见下方。</div>') +
    '<div class="d-context-source">' + esc(ctx.year) + ' 年 · ' + esc(name) + '</div>' +
    '<div class="d-context-en" lang="en">' + esc(ctx.sent) + '</div><div class="zh d-context-zh">' + esc(ctx.sentZh) + '</div>' +
    '<button class="dict-chip" data-open-source="' + esc(ctx.id) + '">回到原文</button></div>';
}
function studyLookupError(w){
  $("dict-result").innerHTML = '<div class="dict-card"><div class="dict-err">词库暂时加载失败，请检查网络后重试。</div><button class="dict-chip" data-w="' + esc(w) + '">重试查询</button></div>';
}
function studyLookupFromElement(w, element){
  var host = element.closest("[data-sentence]");
  var context = host && studySentences[host.dataset.sentence];
  $("dict-input").value = studyPlain(w);
  var lookup=dictLookup(w,context || null);
  if(window.innerWidth <= 900){ $("sidebar").classList.add("open"); $("sidebar-mask").classList.add("show"); }
  var reveal=function(){ $("sidebar").scrollTop += $("dict-box").getBoundingClientRect().top - $("sidebar").getBoundingClientRect().top - 38; };
  reveal();
  lookup.then(function(){if(studyLastLookup && studyLastLookup.word===studyNormalize(w))reveal();});
}
async function studyOpenSource(id){
  var ctx = studySentences[id]; if(!ctx) return;
  await openPaper(ctx.year,ctx.type);
  if(curYear !== ctx.year || curType !== ctx.type || !$("view-paper").classList.contains("active")) return;
  var el = Array.from(document.querySelectorAll("#paper-body [data-sentence]")).find(function(e){return e.dataset.sentence===id;});
  if(el){ el.scrollIntoView({block:"center",behavior:"auto"}); el.classList.add("sentence-focus"); setTimeout(function(){el.classList.remove("sentence-focus");},2500); }
}
function studySavedItem(word){
  if(!studyLastLookup || studyLastLookup.word !== word) return null;
  var ctx=studyLastLookup.context, found=studyLastLookup.entry;
  var reviewed=studySense(word,ctx), sense=reviewed || studyReference(word,ctx), general=found ? found.entry.tr : "";
  if(!sense && !general) return null;
  return {w:word,base:found ? found.base : word,ph:found ? found.entry.ph : "",tr:sense || general,generalTr:general,contextTr:sense,contextKind:reviewed?'reviewed':sense?'translation-match':'',
    year:ctx ? ctx.year : null,type:ctx ? ctx.type : null,sentenceId:ctx ? ctx.id : null,sent:ctx ? ctx.sent : "",sentZh:ctx ? ctx.sentZh : "",ts:Date.now(),contentVersion:SITE_MANIFEST.version};
}
/* ============================================================
   文章内点词 / 词组弹层（释义取自背单词 kaoyan-vocab5）
   ============================================================ */
var studyWordPopBound = false;
function studyHideWordPop(){
  var pop = $("vw-pop");
  if(pop){ pop.hidden = true; pop._anchor = null; }
}
function studyPositionPop(){
  var pop = $("vw-pop");
  if(!pop || pop.hidden) return;
  if(window.innerWidth <= 600){
    pop.classList.add("vw-sheet");
    pop.style.left = ""; pop.style.top = "";
    return;
  }
  pop.classList.remove("vw-sheet");
  var anchor = pop._anchor;
  if(!anchor || !anchor.isConnected){ studyHideWordPop(); return; }
  var r = anchor.getBoundingClientRect();
  var pw = pop.offsetWidth, ph = pop.offsetHeight;
  var gap = 10;
  var top = r.top - ph - gap;
  var below = false;
  if(top < 64){ top = r.bottom + gap; below = true; }
  if(top + ph > window.innerHeight - 8){ top = Math.max(64, window.innerHeight - ph - 8); }
  var left = r.left + r.width / 2 - pw / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  pop.style.left = Math.round(left) + "px";
  pop.style.top = Math.round(top) + "px";
  pop.classList.toggle("vw-below", below);
}
function studyBuildWordPop(){
  if($("vw-pop")) return;
  var pop = document.createElement("div");
  pop.id = "vw-pop";
  pop.className = "vw-pop";
  pop.hidden = true;
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "单词与词组释义");
  document.body.appendChild(pop);
  pop.addEventListener("click", function(e){
    if(!e.target.closest("[data-vw-more]") && !e.target.closest("[data-vw-detail]") && !e.target.closest("[data-vw-close]") && !e.target.closest("[data-vw-remove]") && !e.target.closest("[data-vw-add]")) return;
    e.stopPropagation();
    var c = e.target.closest("[data-vw-close]");
    if(c){ studyHideWordPop(); return; }
    var rm = e.target.closest("[data-vw-remove]");
    if(rm){
      var rmAnchor = pop._anchor;
      studyRemoveCollected(rm.getAttribute("data-vw-remove"), rm.getAttribute("data-kind"));
      if(rmAnchor) studyShowWordPop(rmAnchor, {skipAdd:true});
      return;
    }
    var add = e.target.closest("[data-vw-add]");
    if(add){
      var addAnchor = pop._anchor;
      if(addAnchor) studyShowWordPop(addAnchor);
      return;
    }
    var more = e.target.closest("[data-vw-more]");
    if(more){
      pop.classList.toggle("vw-expanded");
      more.textContent = pop.classList.contains("vw-expanded") ? "收起" : (more.getAttribute("data-more-label") || "展开全部");
      studyPositionPop();
      return;
    }
    var detail = e.target.closest("[data-vw-detail]");
    if(detail){
      var w = detail.getAttribute("data-vw-detail");
      var anchor = pop._anchor;
      studyHideWordPop();
      studyLookupFromElement(w, anchor || detail);
    }
  });
}
function studyGlossaryFor(ctx, rawLower, base){
  if(!ctx || !ctx.glossary) return "";
  var g = ctx.glossary, keys = [rawLower, base], i, k;
  for(i = 0; i < keys.length; i++){ if(keys[i] && g[keys[i]]) return g[keys[i]]; }
  var lowerMap = {};
  Object.keys(g).forEach(function(x){ lowerMap[x.toLowerCase()] = g[x]; });
  for(i = 0; i < keys.length; i++){ if(keys[i] && lowerMap[keys[i]]) return lowerMap[keys[i]]; }
  return "";
}

/* ---- 点词默认加入「不会词本」：同步到背单词 kaoyan-vocab5 的生词本 ---- */
var V5_STATE_KEY = "v5vocab.state.v1";
function v5ReadState(){
  var s = null;
  try{ var raw = localStorage.getItem(V5_STATE_KEY); if(raw) s = JSON.parse(raw); }catch(e){ return null; }
  if(!s || typeof s !== "object" || Array.isArray(s)) s = {};
  s.v = 1;
  ["words", "graduated", "familiar", "daily", "notes", "favs"].forEach(function(k){
    if(!s[k] || typeof s[k] !== "object" || Array.isArray(s[k])) s[k] = {};
  });
  if(!s.settings || typeof s.settings !== "object" || Array.isArray(s.settings)) s.settings = {dailyGoal:50, realAudio:true, theme:"auto", voice:"auto"};
  return s;
}
function v5WriteState(s){
  try{ localStorage.setItem(V5_STATE_KEY, JSON.stringify(s)); return true; }catch(e){ return false; }
}
function v5HasWord(word){
  var s = v5ReadState();
  return !!(s && s.words && s.words[word]);
}
function v5AddWord(word, now){
  var s = v5ReadState();
  if(!s || !word) return null;
  var existed = !!s.words[word];
  var revived = !!s.graduated[word];
  var wasFamiliar = !!s.familiar[word];
  delete s.graduated[word];
  delete s.familiar[word];
  if(!existed){
    // 与背单词 srs.js 的 newRec() 保持一致：次日到期
    s.words[word] = {status:"learning", addedAt:now, reviews:0, correct:0, streak:0, reps:0, ef:2.5, interval:0, dueAt:now + 86400000, lastAt:0};
    var d = new Date(now), pad = function(n){ return String(n).padStart(2, "0"); };
    var key = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    s.daily[key] = s.daily[key] || {added:0, familiar:0};
    s.daily[key].added = (s.daily[key].added || 0) + 1;
  }
  if(!v5WriteState(s)) return null;
  return {isNew:!existed, revived:revived, wasFamiliar:wasFamiliar};
}
function v5RemoveWord(word){
  var s = v5ReadState();
  if(!s || !s.words || !s.words[word]) return false;
  delete s.words[word];
  return v5WriteState(s);
}
function studyCollectTarget(phraseKey, raw, res){
  if(phraseKey) return {key:phraseKey, kind:"phrase"};
  var key = res && res.base ? res.base : studyNormalize(raw).replace(/^[^a-z]+|[^a-z']+$/g, "");
  return {key:key, kind:"word"};
}
function studyCollectSnapshot(phraseKey, raw, res){
  var t = studyCollectTarget(phraseKey, raw, res);
  if(!t.key) return null;
  var existing = wbFind(t.key);
  return {key:t.key, kind:t.kind, inWb:!!existing, justAdded:false, wbAdded:false, v5:null};
}
function studyAutoCollect(phraseKey, raw, display, el, res){
  var t = studyCollectTarget(phraseKey, raw, res);
  if(!t.key) return null;
  var now = Date.now();
  var host = el && el.closest("[data-sentence]");
  var ctx = host && studySentences[host.dataset.sentence];
  var existing = wbFind(t.key);
  var item;
  if(t.kind === "phrase"){
    var pm = (studyPhraseMap && studyPhraseMap[phraseKey]) || ["", "", phraseKey];
    item = {w:t.key, kind:"phrase", label:(display || t.key).trim(), ph:"", tr:pm[0] || "（暂无释义）", generalTr:"", contextTr:"", contextKind:"",
      year:ctx ? ctx.year : curYear, type:ctx ? ctx.type : curType, sentenceId:ctx ? ctx.id : null, sent:ctx ? ctx.sent : "", sentZh:ctx ? ctx.sentZh : "",
      ts:now, contentVersion:SITE_MANIFEST.version};
  } else {
    var gloss = studyGlossaryFor(ctx, studyNormalize(raw), res ? res.base : "");
    var senses = (res && res.entry && res.entry.s) ? res.entry.s : [];
    var allTr = senses.slice(0, 3).join("；");
    var tr = gloss || senses[0] || "（词库暂未收录）";
    var form = (res && res.form && res.form !== res.base) ? res.form : (studyNormalize(raw) !== t.key ? studyNormalize(raw) : "");
    item = {w:t.key, base:res ? res.base : "", form:form, kind:"word", ph:(res && res.entry && res.entry.ph) || "",
      tr:tr, generalTr:(allTr && allTr !== tr) ? allTr : "", contextTr:gloss || "", contextKind:gloss ? "reviewed" : "",
      year:ctx ? ctx.year : curYear, type:ctx ? ctx.type : curType, sentenceId:ctx ? ctx.id : null, sent:ctx ? ctx.sent : "", sentZh:ctx ? ctx.sentZh : "",
      ts:now, contentVersion:SITE_MANIFEST.version};
  }
  var wbAdded = false;
  if(!existing){
    var all = wbAll();
    all.unshift(item);
    if(store("ky_wordbook", all) !== null){
      wbAdded = true;
      if(typeof wbSyncSide === "function") wbSyncSide();
    }
  }
  var v5 = null;
  if(t.kind === "word" && res && res.base) v5 = v5AddWord(res.base, now);
  return {key:t.key, kind:t.kind, inWb:!!existing || wbAdded, justAdded:wbAdded && !existing, wbAdded:wbAdded, v5:v5};
}
function studyRemoveCollected(key, kind){
  if(!key) return;
  var all = wbAll().filter(function(x){ return x.w !== key; });
  store("ky_wordbook", all);
  if(kind === "word") v5RemoveWord(key);
  if(typeof wbSyncSide === "function") wbSyncSide();
  if($("view-wordbook") && $("view-wordbook").classList.contains("active") && typeof renderWordbook === "function") renderWordbook();
}
function studyCollectFooterHtml(collect){
  if(!collect) return "";
  var txt, btn;
  if(collect.inWb){
    txt = collect.justAdded ? "✓ 已加入不会词本" : "📌 已在不会词本";
    if(collect.kind === "phrase") txt += "（词组）";
    else if(collect.v5){
      if(collect.v5.revived) txt += " · 已从「已掌握」复学";
      else if(collect.v5.wasFamiliar) txt += " · 已从「认识」改为不会";
      else txt += " · 背单词生词本";
    } else if(!collect.v5 && collect.key) txt += "（词库未收录）";
    btn = '<button type="button" class="vw-remove" data-vw-remove="' + esc(collect.key) + '" data-kind="' + esc(collect.kind) + '">移出</button>';
  } else {
    txt = "未加入不会词本";
    btn = '<button type="button" class="vw-add" data-vw-add="1">加入不会词本</button>';
  }
  return '<div class="vw-collect' + (collect.inWb ? " on" : "") + '"><span class="vw-collect-txt">' + esc(txt) + '</span>' + btn + '</div>';
}
function studyWordPopHtml(phraseKey, rawInput, display, el, collect){
  var rawLower = studyNormalize(rawInput);
  var host = el && el.closest("[data-sentence]");
  var ctx = host && studySentences[host.dataset.sentence];
  var html = "";
  if(phraseKey){
    var pm = (studyPhraseMap && studyPhraseMap[phraseKey]) || ["", "", phraseKey];
    var head = pm[1] || "", entry = head && studyVocab ? studyVocab[head] : null;
    html += '<div class="vw-head"><div class="vw-title"><span class="vw-word">' + esc(display || phraseKey) + '</span><span class="vw-tag">词组</span></div><button type="button" class="vw-close" data-vw-close aria-label="关闭">×</button></div>';
    if(pm[0]) html += '<div class="vw-main">' + esc(pm[0]) + '</div>';
    if(entry && entry.s){
      html += '<div class="vw-sec-title">核心词 · ' + esc(head) + '</div><ul class="vw-senses">';
      entry.s.slice(0, 2).forEach(function(s){ html += '<li>' + esc(s) + '</li>'; });
      html += '</ul>';
    }
    html += studyCollectFooterHtml(collect);
    html += '<div class="vw-foot"><button type="button" class="vw-detail" data-vw-detail="' + esc(head || rawLower) + '">完整词典</button></div>';
    return html;
  }
  var res = studyVocab ? studyVocabResolve(rawLower) : null;
  html += '<div class="vw-head"><div class="vw-title"><span class="vw-word">' + esc(display || rawLower) + '</span>';
  if(res && res.form && res.base !== res.form) html += '<span class="vw-base">原形 ' + esc(res.base) + '</span>';
  html += '</div><button type="button" class="vw-close" data-vw-close aria-label="关闭">×</button></div>';
  if(!res){
    html += '<div class="vw-empty">背单词词库暂未收录「' + esc(display || rawLower) + '」。</div>' +
      studyCollectFooterHtml(collect) +
      '<div class="vw-foot"><button type="button" class="vw-detail" data-vw-detail="' + esc(rawLower) + '">用完整词典查询</button></div>';
    return html;
  }
  var e = res.entry;
  if(e.ph) html += '<div class="vw-ph">/' + esc(e.ph) + '/</div>';
  var gloss = studyGlossaryFor(ctx, rawLower, res.base);
  if(gloss) html += '<div class="vw-ctx"><span class="vw-tag">本句义</span>' + esc(gloss) + '</div>';
  var senses = e.s || [], phrases = e.p || [];
  if(senses.length){
    html += '<ul class="vw-senses">';
    senses.forEach(function(s, i){
      html += '<li' + (i >= 3 ? ' class="vw-extra"' : '') + '>' + esc(s) + '</li>';
    });
    html += '</ul>';
  }
  if(phrases.length){
    html += '<div class="vw-sec-title">词组搭配</div><ul class="vw-phrases">';
    phrases.forEach(function(p, i){
      html += '<li' + (i >= 4 ? ' class="vw-extra"' : '') + '><b lang="en">' + esc(p[0]) + '</b><span>' + esc(p[1]) + '</span></li>';
    });
    html += '</ul>';
  }
  var moreCount = Math.max(0, senses.length - 3) + Math.max(0, phrases.length - 4);
  if(moreCount){
    var label = '展开其余 ' + moreCount + ' 条';
    html += '<button type="button" class="vw-more" data-vw-more data-more-label="' + label + '">' + label + '</button>';
  }
  html += studyCollectFooterHtml(collect);
  html += '<div class="vw-foot"><button type="button" class="vw-detail" data-vw-detail="' + esc(res.base || rawLower) + '">完整词典</button></div>';
  return html;
}
function studyPopulateWordPop(el, phraseKey, raw, display, opts){
  var pop = $("vw-pop");
  if(!pop) return;
  pop.classList.remove("vw-expanded");
  var res = phraseKey ? null : (studyVocab ? studyVocabResolve(raw) : null);
  var collect = (opts && opts.skipAdd) ? studyCollectSnapshot(phraseKey, raw, res) : studyAutoCollect(phraseKey, raw, display, el, res);
  pop._collect = collect;
  pop.innerHTML = studyWordPopHtml(phraseKey, raw, display, el, collect);
  studyPositionPop();
}
function studyShowWordPop(el, opts){
  var pop = $("vw-pop");
  if(!pop) return;
  var phraseKey = el.classList.contains("vph") ? (el.getAttribute("data-vph") || "") : "";
  var raw = el.getAttribute("data-vw") || el.textContent || "";
  var display = (el.textContent || raw).trim();
  pop._anchor = el;
  pop.classList.remove("vw-expanded");
  if(!studyVocab){
    pop.innerHTML = '<div class="vw-loading">正在加载背单词词库…</div>';
    pop.hidden = false;
    studyPositionPop();
    studyLoadVocab(curYear).then(function(){
      if(pop._anchor === el){
        pop.hidden = false;
        studyPopulateWordPop(el, phraseKey, raw, display, opts);
      }
    }).catch(function(){
      if(pop._anchor === el){ pop.innerHTML = '<div class="vw-loading">词库加载失败，请通过本地服务或联网打开页面。</div>'; studyPositionPop(); }
    });
    return;
  }
  pop.hidden = false;
  studyPopulateWordPop(el, phraseKey, raw, display, opts);
}
function studyBindWordPop(){
  if(studyWordPopBound) return;
  studyWordPopBound = true;
  studyBuildWordPop();
  var main = $("main");
  main.addEventListener("click", function(e){
    var t = e.target.closest(".zh-toggle");
    if(t){ e.preventDefault(); e.stopPropagation(); toggleOneZh(t); return; }
    var ph = e.target.closest(".vph");
    var wd = e.target.closest(".vw");
    if(ph || wd){
      e.stopPropagation();
      studyShowWordPop(ph || wd);
    }
  });
  main.addEventListener("keydown", function(e){
    if(e.key !== "Enter" && e.key !== " ") return;
    var ph = e.target.closest(".vph"), wd = e.target.closest(".vw");
    if(ph || wd){ e.preventDefault(); e.stopPropagation(); studyShowWordPop(ph || wd); }
  });
  main.addEventListener("dblclick", function(){ studyHideWordPop(); });
  document.addEventListener("click", function(e){
    var pop = $("vw-pop");
    if(!pop || pop.hidden) return;
    if(e.target.closest("#vw-pop") || e.target.closest(".vw, .vph")) return;
    studyHideWordPop();
  });
  document.addEventListener("keydown", function(e){ if(e.key === "Escape") studyHideWordPop(); });
  window.addEventListener("scroll", function(){
    var pop = $("vw-pop"); if(pop && !pop.hidden) studyPositionPop();
  }, {passive:true});
  window.addEventListener("resize", function(){
    var pop = $("vw-pop"); if(pop && !pop.hidden) studyPositionPop();
  });
}

async function studyRefreshSaved(items){
  var pending=items.filter(function(it){return it.year && it.sent && it.contentVersion !== SITE_MANIFEST.version && !studyMigrationPending.has(it.w);});
  if(!pending.length) return;
  pending.forEach(function(it){studyMigrationPending.add(it.w);});
  try{
    await studyLoadDictionary();
    await Promise.all(Array.from(new Set(pending.map(function(it){return it.year;}))).map(studyLoadYear));
    var changed=false, all=wbAll();
    pending.forEach(function(old){
      var it=all.find(function(x){return x.w===old.w;}); if(!it || it.sent!==old.sent) return;
      var oldKey=studyKey(it.sent);
      var candidates=Object.values(studySentences).filter(function(s){return s.year===Number(it.year) && studyHasWord(s,studyNormalize(it.w)) && (studyKey(s.sent)===oldKey || oldKey.includes(studyKey(s.sent)));});
      var ctx=candidates.find(function(s){return studySense(studyNormalize(it.w),s);}) || candidates[0];
      if(!ctx) return;
      var reviewed=studySense(studyNormalize(it.w),ctx),sense=reviewed || studyReference(studyNormalize(it.w),ctx);
      var currentEntry=studyEntry(studyNormalize(it.w));
      if(sense){it.generalTr=currentEntry ? currentEntry.entry.tr : it.generalTr || it.tr;it.contextTr=sense;it.tr=sense;it.contextKind=reviewed?'reviewed':'translation-match';}
      it.sent=ctx.sent;it.sentZh=ctx.sentZh;it.sentenceId=ctx.id;it.type=ctx.type;it.contentVersion=SITE_MANIFEST.version;changed=true;
    });
    if(changed && store("ky_wordbook",all)!==null && $("view-wordbook").classList.contains("active")) renderWordbook();
  }catch(e){ /* Saved entries remain readable if a content file cannot be fetched. */ }
  finally {pending.forEach(function(it){studyMigrationPending.delete(it.w);});}
}
