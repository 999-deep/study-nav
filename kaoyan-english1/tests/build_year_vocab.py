# -*- coding: utf-8 -*-
"""Build per-year compact vocabulary files from data/vocab-exam.json.

The English reading site previously fetched the full 1.96 MB vocab-exam.json
before rendering any paper. Each paper only needs the words, inflected forms
and phrases that actually occur in that year's exam, so we emit a subset for
every year. study.js prefers data/vocab-<year>.json when opening a paper.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
VOCAB = json.load(open(os.path.join(DATA, "vocab-exam.json"), encoding="utf-8"))
WORDS, FORMS, PHRASES = VOCAB["words"], VOCAB.get("forms", {}), VOCAB.get("phrases", {})
TOKEN_RE = re.compile(r"[A-Za-z]+(?:[’'][A-Za-z]+)*(?:-[A-Za-z]+)*")


def all_strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, list):
        for x in obj:
            yield from all_strings(x)
    elif isinstance(obj, dict):
        for x in obj.values():
            yield from all_strings(x)


def candidate_bases(w):
    """Mirror the regular morphology fallbacks in studyVocabResolve()."""
    out = []
    if w in WORDS:
        out.append(w)
    if w in FORMS and FORMS[w] in WORDS:
        out.append(FORMS[w])
    m = re.match(r"(.+)ies$", w)
    if m and len(m.group(1)) > 1 and (m.group(1) + "y") in WORDS:
        out.append(m.group(1) + "y")
    m = re.match(r"(.+)(es)$", w)
    if m and re.search(r"(?:s|x|z|ch|sh)$", m.group(1)) and m.group(1) in WORDS:
        out.append(m.group(1))
    m = re.match(r"(.+)s$", w)
    if m and not w.endswith("ss") and m.group(1) in WORDS:
        out.append(m.group(1))
    m = re.match(r"(.+)ied$", w)
    if m and len(m.group(1)) > 1 and (m.group(1) + "y") in WORDS:
        out.append(m.group(1) + "y")
    for suffix in ("ing", "ed"):
        m = re.match(r"(.+)" + suffix + r"$", w)
        if m:
            b = m.group(1)
            for c in (b, b + "e"):
                if c in WORDS:
                    out.append(c)
            if len(b) >= 3 and b[-1] == b[-2] and b[:-1] in WORDS:
                out.append(b[:-1])
    return out


def build_year(year):
    data = json.load(open(os.path.join(DATA, f"{year}.json"), encoding="utf-8"))
    words, forms, phrases = set(), {}, {}
    for text in all_strings(data):
        plain = text.replace("**", "")
        toks = [(m.group(0), m.start(), m.end()) for m in TOKEN_RE.finditer(plain)]
        lows = [x[0].lower().replace("’", "'") for x in toks]
        for wl in lows:
            words.add(wl)
            for b in candidate_bases(wl):
                words.add(b)
            if wl in FORMS:
                forms[wl] = FORMS[wl]
        # Same longest-first phrase matching used by studyEnSegment().
        for i in range(len(toks)):
            for L in range(min(6, len(toks) - i), 1, -1):
                ok = True
                for k in range(i, i + L - 1):
                    if plain[toks[k][2]:toks[k + 1][1]].strip() != "":
                        ok = False
                        break
                if not ok:
                    continue
                key = " ".join(lows[i:i + L])
                if key in PHRASES:
                    phrases[key] = PHRASES[key]
                    head = PHRASES[key][1] if len(PHRASES[key]) > 1 else ""
                    if head and head in WORDS:
                        words.add(head)
                        for b in candidate_bases(head):
                            words.add(b)
    return {
        "meta": {"year": year, "scope": "year-subset", "source": "vocab-exam.json"},
        "words": {w: WORDS[w] for w in sorted(words) if w in WORDS},
        "forms": {w: forms[w] for w in sorted(forms)},
        "phrases": phrases,
    }


def main():
    years = []
    for name in sorted(os.listdir(DATA)):
        m = re.match(r"^(\d{4})\.json$", name)
        if m:
            years.append(int(m.group(1)))
    for y in years:
        sub = build_year(y)
        out = os.path.join(DATA, f"vocab-{y}.json")
        with open(out, "w", encoding="utf-8") as f:
            json.dump(sub, f, ensure_ascii=False, separators=(",", ":"))
        # 词组表只有 4-6KB，首屏先加载它即可把词组标成可点；单词释义表在后台或点词时再取
        ph_out = os.path.join(DATA, f"vocab-{y}-phrases.json")
        with open(ph_out, "w", encoding="utf-8") as f:
            json.dump({"meta": sub["meta"], "phrases": sub["phrases"]}, f, ensure_ascii=False, separators=(",", ":"))
        print(y, os.path.getsize(out), len(sub["words"]), len(sub["forms"]), len(sub["phrases"]), "phrases_file", os.path.getsize(ph_out))


if __name__ == "__main__":
    main()