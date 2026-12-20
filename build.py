#!/usr/bin/env python3
"""Merge all data/sources/*.json into public/data (index.json + per-shiur content files).
Top level of the tree is the rav (data/ravs.json); under it each source's own categories.
Obvious duplicates (same rav, same title after whitespace/punctuation normalization) are merged:
the first-seen item keeps its data and gains the other's media (e.g. a YouTube embed)."""
import glob, json, os, hashlib, re, sys, collections, datetime, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from topics import classify_topics, taxonomy
from parasha import classify, P as PARASHOT, IDX as PIDX
ROOT = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(ROOT, "public", "data")
os.makedirs(os.path.join(PUB, "content"), exist_ok=True)
RAVS = json.load(open(os.path.join(ROOT, "data", "ravs.json"), encoding="utf-8"))
fname = lambda uid: hashlib.sha1(uid.encode()).hexdigest()[:16]
norm = lambda t: re.sub(r"[\s\-–—|:,.'\"״׳!?()]+", " ", t).strip()

sources, cats, items, seen = [], {}, [], {}
for slug, r in RAVS.items():
    cats["rav:" + slug] = {"id": "rav:" + slug, "title": r["name"], "parent": None, "children": [], "count": 0, "rav": slug}
order = sorted(glob.glob(os.path.join(ROOT, "data", "sources", "*.json")), key=lambda p: (not os.path.basename(p).startswith("haravhendler"), p))
merged = 0
raw = []
for path in order:
    store = json.load(open(path, encoding="utf-8"))
    src = store["source"]; src.setdefault("rav", {"haravhendler": "hendler"}.get(src["id"])); sources.append(src)
    for r in store["shiurim"].values():
        rav = r.get("rav") or src.get("rav") or {"haravhendler": "hendler"}.get(src["id"])
        r = dict(r, rav=rav)
        top = r["path"][0]["id"] if r["path"] else ""
        if top.startswith("yt:"): r["path"] = [{"id": f"yt:{rav}", "title": "יוטיוב"}] + r["path"]
        elif top.startswith("pod:"): r["path"] = [{"id": f"pod-all:{rav}", "title": "פודקאסטים"}] + r["path"]
        elif top == "kby": r["path"] = [{"id": f"kby:{rav}", "title": "ישיבת כרם ביבנה"}]
        raw.append(r)

# ---- DEDUPE (same rav only): same YouTube id / Spotify id / audio URL / normalized title ----
def _dedupe(raw):
    import urllib.parse
    nt = lambda t: re.sub(r"[\s\-–—|:,.'\"״׳!?()\[\]_/]+", " ", t).strip().lower()
    nau = lambda u: urllib.parse.unquote(u.split("?")[0]).rstrip("/").lower().replace("audio_compression/", "audio/")
    kind = lambda s: 0 if not s.startswith(("youtube", "spotify", "podcast")) else 1 if s.startswith("podcast") else 2 if s.startswith("spotify") else 3
    n = len(raw); par = list(range(n)); srcs = [{r["source"]} for r in raw]
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    def join(i, j, same_src_ok):
        a, b = f(i), f(j)
        if a == b or raw[i]["rav"] != raw[j]["rav"]: return False
        if (srcs[a] & srcs[b]) and not (same_src_ok and (nt(raw[i]["title"]) == nt(raw[j]["title"]) or (len(srcs[a]) == 1 and srcs[a] == srcs[b]))): return False
        par[b] = a; srcs[a] |= srcs[b]; return True
    dur = lambda r: r.get("duration") or 0
    close = lambda a, b, pct, sec: dur(a) and dur(b) and abs(dur(a) - dur(b)) <= max(sec, pct * max(dur(a), dur(b)))
    titles_in_src = collections.Counter((r["source"], nt(r["title"])) for r in raw)
    why = collections.Counter()
    def link(keyfn, label):
        first = {}
        for i, r in enumerate(raw):
            for k in keyfn(r):
                k = (r["rav"], k)
                if k not in first: first[k] = i; continue
                j = first[k]; a, b2 = raw[j], r
                same = a["source"] == b2["source"]
                if label == "title":
                    if same: ok = close(a, b2, 0.01, 5)
                    elif dur(a) and dur(b2): ok = close(a, b2, 0.03, 90)
                    else: ok = len(nt(a["title"])) >= 12 and titles_in_src[(a["source"], k[1])] == 1 and titles_in_src[(b2["source"], k[1])] == 1
                else: ok = (not same) or nt(a["title"]) == nt(b2["title"])
                if ok and join(j, i, same): why[label] += 1
    link(lambda r: [r["youtube"]] if r.get("youtube") else [], "youtube")
    link(lambda r: [r["spotify"]] if r.get("spotify") else [], "spotify")
    link(lambda r: [r["soundcloud"]] if r.get("soundcloud") else [], "soundcloud")
    link(lambda r: sorted({nau(u) for u in r.get("audio") or []}), "audio")
    link(lambda r: [nt(r["title"])], "title")
    groups = collections.defaultdict(list)
    for i in range(n): groups[f(i)].append(i)
    out, pairs = [], collections.Counter()
    for g in groups.values():
        g.sort(key=lambda i: (bool(raw[i].get("text")), kind(raw[i]["source"]), not raw[i].get("audio"), i))   # media items first, written items last
        tgt = dict(raw[g[0]])  # canonical: site metadata/categories + verbatim title
        for i in g[1:]:
            r = raw[i]
            for k in ("youtube", "spotify", "spotifyVideo", "soundcloud", "duration"):
                if r.get(k) and not tgt.get(k): tgt[k] = r[k]
            if r.get("audio") and not tgt.get("audio"): tgt["audio"] = r["audio"]
            # a written item that matches an audio/video shiur is its transcript/summary: dropped (user rule: written-in-advance only)
            if r.get("pageUrl") and r["pageUrl"] != tgt.get("pageUrl"): tgt["alsoAt"] = tgt.get("alsoAt", []) + [r["pageUrl"]]
            pairs[(tgt["rav"], tgt["source"], r["source"])] += 1
        out.append((min(g), tgt))
    out.sort()
    print("dedupe merged:", sum(pairs.values()), "by key:", dict(why))
    per = collections.Counter()
    for (rav, a, b2), c in pairs.items(): per[rav] += c
    print("dedupe per rav:", dict(per))
    for (rav, a, b2), c in pairs.most_common(): print(f"   {c:4d}  {rav}: {a} <- {b2}")
    return [t for _, t in out], sum(pairs.values())
items, merged = _dedupe(raw)

# ---- extra dedupe for the two rabbis added on 2026-12-17 (amitai, vered) only: the same shiur is published on the
# yeshiva site / podcast and on YouTube with differently worded titles ("מחצית השקל" vs "הרב דוד אמיתי | פרשת משפטים | מחצית השקל").
# Same shiur when: close dates (<=7 days), near-equal duration, and similar titles once the rabbi's name and series names are
# removed. Different episode numbers / part letters, or different Hebrew date/year stamps in the titles, block a merge.
_XD_RAVS = ("amitai", "vered")
_XD_NAMES = {"amitai": r'הרב\s+דוד\s+אמיתי|מו"ר\s+הרב\s+דוד\s+אמתי\s+שליט"א|הרב\s+דוד\s+אמתי(\s+שליט"א)?|ר\'\s*דוד\s+אמתי|דוד\s+אמיתי|דוד\s+אמתי',
             "vered": r'הרב\s+אי[י]?ל\s+וו?רד'}
_XD_SER = r'נפש הפרשה|שם משמואל|כה עשו חכמינו|לחיות עם התנ"ך|מי השילוח|שפת אמת|סיפורי חסידים|תניא|חסידות בפרשת השבוע|חסידות בפ"ש|חסידות'
_XD_HEBN = {'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10}
_XD_MON = '(?:תשרי|חשון|חשוון|כסלו|טבת|שבט|אדר|ניסן|אייר|סיון|סיוון|תמוז|אב|אלול)'
def _xd_norm(t, rav):
    t = t.replace('“', '"').replace('”', '"').replace('׳', "'").replace('״', '"')
    t = re.sub(_XD_NAMES[rav], '', t)
    t = re.sub(_XD_SER, '', t)
    t = re.sub(r'[^\u0590-\u05FF0-9"\']+', ' ', t)
    return re.sub(r'\s+', ' ', t).strip()
def _xd_parts(t):
    out = set(re.findall(r'\d+', t))
    for m in re.finditer(r'(?:חלק|שיעור)\s*([א-ת])[\'\"׳]?(?!\w)', t): out.add(str(_XD_HEBN.get(m.group(1), m.group(1))))
    for m in re.finditer(r'-\s*(\d+)\b', t): out.add(m.group(1))
    return out
def _xd_date(s):
    try: return datetime.date.fromisoformat(s["date"][:10]) if s.get("date") else None
    except ValueError: return None
def _xd_contained(a, b):
    s, l = (a, b) if len(a) <= len(b) else (b, a)
    return len(s) >= 8 and s in l
def _xd_stamps(t):
    t = t.replace('׳', "'").replace('״', '"')
    days = {re.sub(r"[\s'\"]", '', m) for m in re.findall(r"(?:^|\s)([א-ת]{1,2}['\"]?)\s+" + _XD_MON, ' ' + t)}
    yrs = {re.sub(r"['\"]", '', m) for m in re.findall(r"תש[פצ]['\"]?[א-ת](?![א-ת])", t)}
    return days, yrs
def _xd_isdup(a, b, rav):
    da, db = _xd_date(a), _xd_date(b)
    dd = abs((da - db).days) if da and db else None
    if dd is not None and dd > 7: return False
    x, y = a.get("duration") or 0, b.get("duration") or 0
    na, nb = _xd_norm(a["title"], rav), _xd_norm(b["title"], rav)
    pa, pb = _xd_parts(a["title"]), _xd_parts(b["title"])
    (d1, y1), (d2, y2) = _xd_stamps(a["title"]), _xd_stamps(b["title"])
    if (d1 and d2 and not d1 & d2) or (y1 and y2 and not y1 & y2): return False
    if pa and pb and pa != pb: return False
    A, B = set(na.split()), set(nb.split())
    s = len(A & B) / max(1, min(len(A), len(B)))
    c = _xd_contained(na, nb) or (len(A) >= 2 and len(B) >= 2 and (A <= B or B <= A))
    if x and y:
        diff = abs(x - y)
        if diff <= 3 and (s >= 0.6 or c): return True
        if diff <= 75 and (s >= 0.8 or c) and dd is not None and dd <= 7 and not (a.get("source") == b.get("source") and s < 0.85 and not c): return True
        if diff <= 3 and (s >= 0.67 or c) and dd is None: return True
        return False
    return (s >= 0.85 or c) and dd is not None and dd <= 7
def _xd_dedupe(items):
    kind = lambda s: 0 if not s.startswith(("youtube", "spotify", "podcast")) else 1 if s.startswith("podcast") else 2 if s.startswith("spotify") else 3
    drop, n_merged = set(), collections.Counter()
    for rav in _XD_RAVS:
        idx = [i for i, r in enumerate(items) if r.get("rav") == rav]
        par = {i: i for i in idx}
        def f(x):
            while par[x] != x: x = par[x]
            return x
        for p, i in enumerate(idx):
            for j in idx[p + 1:]:
                if f(i) != f(j) and _xd_isdup(items[i], items[j], rav): par[f(j)] = f(i)
        groups = collections.defaultdict(list)
        for i in idx: groups[f(i)].append(i)
        for g in groups.values():
            if len(g) < 2: continue
            g.sort(key=lambda i: (bool(items[i].get("text")), kind(items[i]["source"]), not items[i].get("audio"), i))
            tgt = items[g[0]]
            for i in g[1:]:
                r = items[i]
                for k in ("youtube", "spotify", "spotifyVideo", "soundcloud", "duration"):
                    if r.get(k) and not tgt.get(k): tgt[k] = r[k]
                if r.get("audio") and not tgt.get("audio"): tgt["audio"] = r["audio"]
                if r.get("pageUrl") and r["pageUrl"] != tgt.get("pageUrl") and r["pageUrl"] not in tgt.get("alsoAt", []):
                    tgt["alsoAt"] = tgt.get("alsoAt", []) + [r["pageUrl"]]
                drop.add(i); n_merged[rav] += 1
    print("extra dedupe (amitai/vered):", dict(n_merged))
    return [r for i, r in enumerate(items) if i not in drop]
items = _xd_dedupe(items)


# YouTube playability (data/yt_embed.json, refreshed daily by importers/yt_embed_check.js in a real embedded player):
# deleted/private videos (seen twice in a row) lose their YouTube media; owner-disabled embeds are marked ytNoEmbed so the
# app shows "watch on YouTube" instead of a dead player. Region/copyright verdicts come from a non-Israeli runner -> ignored.
_YTE = json.load(open(os.path.join(ROOT, "data", "yt_embed.json"), encoding="utf-8")) if os.path.exists(os.path.join(ROOT, "data", "yt_embed.json")) else {}
_ytg = collections.Counter()
for r in items:
    e = _YTE.get(r.get("youtube") or "")
    if not e: continue
    if e["s"] == "gone" and e.get("n", 1) >= 2 and r.get("ytAlt"):
        _ytg["gone->alt"] += 1; r["youtube"] = r["ytAlt"].pop(0); r["ytAlt"] or r.pop("ytAlt")   # sketch alternates take over
        if (r.get("pageUrl") or "").startswith("https://www.youtube.com/watch"): r["pageUrl"] = "https://www.youtube.com/watch?v=" + r["youtube"]
    elif e["s"] == "gone" and e.get("n", 1) >= 2:
        _ytg["gone"] += 1; r.pop("youtube", None)
        if (r.get("pageUrl") or "").startswith("https://www.youtube.com/watch") and not r.get("audio"): r["pageUrl"] = ""
    elif e["s"] in ("noembed", "age"): _ytg["noembed"] += 1; r["ytNoEmbed"] = 1
print("youtube not playable:", dict(_ytg) or 0)

# GLOBAL RULE: shiurim with playable media (audio file / YouTube / Spotify / podcast player), or WRITTEN shiurim (text items:
# importers/texts.py etc. mark them "text"; a site page that is itself a long written shiur counts too). Other text-only items are dropped.
has_media = lambda r: bool(r.get("audio") or r.get("youtube") or r.get("spotify") or r.get("spotifyVideo") or r.get("soundcloud"))
_NONSHIUR = re.compile(r'הספד|לזכר|לע"נ|אזכרה|ראיון|ריאיון|בגבורותיו|לכבודו של|דברי פתיחה|מודעה|הודעה|הרשמה')
_plain = lambda h: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h or "")).strip()
dropped, _tx, _txno = {}, collections.Counter(), collections.Counter()
sys.path.insert(0, os.path.join(ROOT, "importers")); from texts import written_reason as _written, save_pdf_cache as _savepdf
for r in items:
    if has_media(r): r.pop("text", None); continue
    if not r.get("text") and len(_plain(r.get("contentHtml"))) >= 1500 and not _NONSHIUR.search(r["title"]): r["text"] = 1
    if r.get("text") and not _written(r): _tx[r["rav"]] += 1; continue      # written in advance as text (importers/texts.py rule)
    if r.get("text"): _txno[_written(r) or "?"] += 1
    r.pop("text", None); k = f'{r["rav"]}/{r["source"]}'; dropped[k] = dropped.get(k, 0) + 1
items = [r for r in items if has_media(r) or r.get("text")]
print("dropped text-only:", dropped or 0)
_savepdf()
print("written (text) shiurim:", sum(_tx.values()), dict(_tx), "| not written-in-advance:", dict(_txno))

# GLOBAL RULE: Hebrew shiurim only. Drop titles that are mainly Latin script (English etc.) and items in
# English-language categories/sources (e.g. Hendler "English", Torah in Motion, Herzog English, VBM English).
# Hebrew titles with a few Latin chars, and bilingual titles, are kept.
_HEB = re.compile(r"[\u0590-\u05FF]"); _LAT = re.compile(r"[A-Za-z]")
_ENG_CTX = re.compile(r"(?<![A-Za-z])English(?![A-Za-z])|אנגלית|Torah in Motion|VBM English|Herzog English", re.I)
def is_non_hebrew(r):
    t = r["title"]; h, l = len(_HEB.findall(t)), len(_LAT.findall(t))
    if l >= 3 and h * 3 < l: return True
    if h == 0 and l == 0 and not re.search(r"\d", t): return False
    ctx = " ".join(p.get("title", "") for p in r.get("path") or []) + " " + r.get("source", "")
    return bool(_ENG_CTX.search(ctx)) and h * 3 < max(l, 1) * 4  # English category: drop unless clearly Hebrew title
nonheb = {}
for r in items:
    if is_non_hebrew(r): k = f'{r["rav"]}/{r["source"]}'; nonheb[k] = nonheb.get(k, 0) + 1
items = [r for r in items if not is_non_hebrew(r)]
print("dropped non-Hebrew:", nonheb or 0)

# ---- classify with the ORIGINAL source categories, then re-organize folders by content (organize.py) ----
from organize import organize
for r in items:
    r["opath"] = r["path"]
    if RAVS.get(r["rav"], {}).get("kind") == "sketches": r["_par"], r["_tp"] = None, None; continue
    cat_titles = [RAVS[r["rav"]]["name"]] + [p["title"] for p in r["path"]]
    r["_par"] = classify([r["title"], r.get("excerpt", "") if r["source"].startswith("spotify") else "", " ".join(r.get("tags") or [])], cat_titles)
    r["_tp"] = classify_topics(r["title"], cat_titles, r.get("tags") or [], "", r["_par"])
if os.environ.get("OLD_TREE") != "1":
    _org = [dict(r, par=r["_par"], tp=r["_tp"]) for r in items if RAVS.get(r["rav"], {}).get("kind") != "sketches"]
    _inst = lambda r: RAVS[r["rav"]].get("institution") and r["opath"]
    sys.path.insert(0, os.path.join(ROOT, "importers"))
    from siach import rav_of as _siach_rav, GEN as _SGEN
    def _grp(r):
        if not _inst(r): return (r["rav"], [])
        p0 = r["opath"][0]
        if p0["id"].startswith(("pod-all:", "yt:")) and r["rav"] == "siach":
            nm = _siach_rav(r["title"]) or _SGEN; p0 = {"id": "siach:" + nm, "title": nm}
        return (r["rav"] + "|" + p0["id"], [p0])
    _st = organize(_org, {k: v["name"] for k, v in RAVS.items()}, {x["id"]: x["name"] for x in sources}, [{"name": p[0], "book": p[1]} for p in PARASHOT],
                   _grp)
    _np = {r["uid"]: r for r in _org}
    for r in items:
        if r["uid"] in _np:
            r["path"] = _np[r["uid"]]["path"]; r["o"] = _np[r["uid"]].get("o")
            if _np[r["uid"]].get("par_new"): r["_par"] = _np[r["uid"]]["par"]
    print("organize:", dict(_st))
best = {}
for r in items:
    prev = "rav:" + r["rav"]
    for depth, p in enumerate(r["path"]):
        if depth >= best.get(p["id"], (-1,))[0]: best[p["id"]] = (depth, prev, p["title"])
        prev = p["id"]
for cid, (_, par, title) in best.items():
    cats[cid] = {"id": cid, "title": title, "parent": par, "children": [], "count": 0}
for cid, (_, par, _) in best.items(): cats[par]["children"].append(cid)

TDIR = os.path.join(ROOT, "data", "transcripts")
def _tr_at(uid, tr):
    """Best-effort Asia/Jerusalem-friendly ISO time for when the transcript was added."""
    import subprocess as _sp
    st = _st_all.get(uid) or {}
    if st.get("at"): return st["at"]
    if tr.get("at"):  # personal-style ms or ISO
        a = tr["at"]; return (datetime.datetime.utcfromtimestamp(a/1000).isoformat()+"Z") if isinstance(a,(int,float)) else str(a)
    if tr.get("date"):
        # date-only: use git commit time of the transcript file when available
        fp = os.path.join(TDIR, hashlib.sha1(uid.encode()).hexdigest()[:16] + ".json")
        try:
            t = _sp.check_output(["git","log","-1","--format=%cI","--",fp], cwd=ROOT, text=True).strip()
            if t: return t
        except Exception: pass
        return tr["date"] + "T12:00:00+00:00"
    return None
_st_all = json.load(open(os.path.join(TDIR, "status.json"), encoding="utf-8")) if os.path.exists(os.path.join(TDIR, "status.json")) else {}
for _p in sorted(glob.glob(os.path.join(ROOT, "data", "status", "*.json"))):
    try:
        for _u, _v in json.load(open(_p, encoding="utf-8")).items():
            if _u not in _st_all or (_v.get("at") or "") >= (_st_all[_u].get("at") or ""): _st_all[_u] = _v
    except Exception: pass
TRANSCRIPTS = {os.path.basename(p)[:-5]: json.load(open(p, encoding="utf-8")) for p in glob.glob(os.path.join(TDIR, "*.json")) if not p.endswith("status.json")}
from tr_clean import clean_segments as _clean_segs   # same cleanup the worker applies (stutters / fillers / repetition)
for _t in TRANSCRIPTS.values():
    if _t.get("segments"): _t["segments"] = _clean_segs(_t["segments"])
try: SRCLINKS = json.load(open(os.path.join(ROOT, "data", "srclinks.json"), encoding="utf-8")).get("items", {})   # precomputed by importers/srclinks.js
except Exception: SRCLINKS = {}
SRCFOUND = {}   # on-demand source search results (importers/srcreq.js): content id -> entries found on the shiur's origin
for _p in glob.glob(os.path.join(ROOT, "data", "srcfound", "*.json")):
    try: SRCFOUND[os.path.basename(_p)[:-5]] = json.load(open(_p, encoding="utf-8")).get("found", [])
    except Exception: pass
shiurim = []
for r in items:
    parent = r["path"][-1]["id"] if r["path"] else "rav:" + r["rav"]
    node = parent
    while node: cats[node]["count"] += 1; node = cats[node]["parent"]
    f = fname(r["uid"])
    tr = TRANSCRIPTS.get(f)
    with open(os.path.join(PUB, "content", f + ".json"), "w", encoding="utf-8") as fh:
        json.dump({"html": r.get("contentHtml"), "excerpt": r.get("excerpt", ""), **({"transcript": tr["segments"], "trModel": tr.get("model"), "trMode": tr.get("mode"), "trRaw": bool(tr.get("needsFormat")), "trSource": tr.get("source") or ("Whisper" if "whisper" in (tr.get("model") or "") else "Gemini"), "trDate": tr.get("date"), "trAt": _tr_at(r["uid"], tr), "trSources": tr.get("sources", []), "trStories": tr.get("stories", [])} if tr else {}), **({"srcRes": SRCLINKS[f]} if f in SRCLINKS else {}), **({"srcFound": SRCFOUND[f]} if f in SRCFOUND else {})}, fh, ensure_ascii=False)
    s = {k: r[k] for k in ("uid", "source", "rav", "title", "tags", "date", "audio", "pageUrl")} | {"cat": parent, "c": f}
    if r["source"].startswith("spotify") and r.get("excerpt"): s["sub"] = r["excerpt"][:80]
    cat_titles = []; node = parent
    while node: cat_titles.append(cats[node]["title"]); node = cats[node]["parent"]
    par = r["_par"]
    if par: s["par"] = par
    tp = r["_tp"]
    if r.get("o") is not None: s["o"] = r["o"]
    if tp: s["tp"] = tp
    if f in TRANSCRIPTS: s["tr"] = 1
    if r.get("text"): s["txt"] = 1                  # a written shiur (no audio/video)
    if r.get("doc"): s["doc"] = r["doc"]
    for k in ("youtube", "ytNoEmbed", "ytAlt", "spotify", "spotifyVideo", "soundcloud", "alsoAt", "duration"):
        if r.get(k): s[k] = r[k]
    shiurim.append(s)
shiurim.sort(key=lambda s: s["date"] or "", reverse=True)
for c in cats.values(): c["children"].sort(key=lambda i: (cats[i]["title"] == "שונות", -cats[i]["count"]))
ravs = [{"id": k, "name": v["name"], "count": cats["rav:" + k]["count"], **({"kind": v["kind"]} if v.get("kind") else {})} for k, v in RAVS.items()]
# transcription request status (for "בתמלול..." in the app) + full-text search index of transcripts
_st = json.load(open(os.path.join(TDIR, "status.json"), encoding="utf-8")) if os.path.exists(os.path.join(TDIR, "status.json")) else {}
for _p in sorted(glob.glob(os.path.join(ROOT, "data", "status", "*.json"))):
    try:
        for _u, _v in json.load(open(_p, encoding="utf-8")).items():
            if _u not in _st or (_v.get("at") or "") >= (_st[_u].get("at") or ""): _st[_u] = _v
    except Exception: pass
json.dump({u: {k: v[k] for k in ("status", "reason") if k in v} for u, v in _st.items()}, open(os.path.join(PUB, "transcripts-status.json"), "w", encoding="utf-8"), ensure_ascii=False)
json.dump({k: " ".join(sg["t"] for sg in v["segments"]) for k, v in TRANSCRIPTS.items()}, open(os.path.join(PUB, "transcripts-search.json"), "w", encoding="utf-8"), ensure_ascii=False)
def schedule():
    """Shabbat parasha readings in Israel (Hebcal), cached in data/parasha_schedule.json; refreshed when stale."""
    path = os.path.join(ROOT, "data", "parasha_schedule.json")
    sch = json.load(open(path)) if os.path.exists(path) else []
    today = datetime.date.today()
    if not sch or sch[-1]["date"] < (today + datetime.timedelta(days=200)).isoformat():
        try:
            out = []
            for y in (today.year - 1, today.year, today.year + 1):
                u = f"https://www.hebcal.com/hebcal?v=1&cfg=json&s=on&i=on&lg=he&year={y}&maj=off&min=off&mod=off&nx=off&mf=off&ss=off&c=off"
                for it in json.load(urllib.request.urlopen(u, timeout=30))["items"]:
                    if it.get("category") != "parashat": continue
                    name = it["hebrew"].replace("פרשת ", "")
                    parts = [name.replace("־", " ")] if name.replace("־", " ") in [p[0] for p in PARASHOT] else re.split(r"[־-]", name)
                    idx = [i for part in parts for i, p in enumerate(PARASHOT) if part.replace("־", " ").strip() == p[0] or part.replace("־", " ").strip() in p[2]][:2]
                    out.append({"date": it["date"], "name": it["hebrew"], "par": idx})
            if out: sch = sorted({o["date"]: o for o in out}.values(), key=lambda o: o["date"]); json.dump(sch, open(path, "w"), ensure_ascii=False)
        except Exception as e:
            print("hebcal fetch failed:", e)
    return sch
SCH = schedule()
TAX = taxonomy()
for t in TAX: t["count"] = sum(1 for s in shiurim if t["id"] in s.get("tp", ()))
TAX = [t for t in TAX if t["count"]]
print("topics: classified", sum(1 for s in shiurim if s.get("tp")), "/", len(shiurim))
# Sketches belong in the radio app, not in אוהל משה: publish a separate feed and drop them from index.json.
_sk_ravs = {r["id"] for r in ravs if r.get("kind") == "sketches"}
_sk_items = [s for s in shiurim if s.get("rav") in _sk_ravs]
_sk_root = cats.get("rav:sketches") or {}
_sk_folders = []
for _fid in _sk_root.get("children") or []:
    _c = cats.get(_fid) or {}
    _sk_folders.append({"id": _fid, "title": _c.get("title") or _fid})
_seen = {f["id"] for f in _sk_folders}
for s in _sk_items:
    fid = s.get("cat")
    if fid and fid not in _seen:
        _c = cats.get(fid) or {}
        _sk_folders.append({"id": fid, "title": _c.get("title") or fid})
        _seen.add(fid)
_sk_out = []
for s in _sk_items:
    yt = s.get("youtube") or ""
    if not yt: continue
    rec = {"id": yt, "title": s.get("title") or yt, "folder": s.get("cat") or ""}
    if s.get("duration"): rec["duration"] = int(s["duration"])
    alts = [a for a in (s.get("ytAlt") or []) if a and a != yt]
    if alts: rec["alts"] = alts
    _sk_out.append(rec)
json.dump({"updated": datetime.date.today().isoformat(), "folders": _sk_folders, "items": _sk_out},
          open(os.path.join(PUB, "sketches.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"sketches feed: {len(_sk_out)} items in {len(_sk_folders)} folders (for the radio app)")
_sk_cats = {"rav:sketches"} | {f["id"] for f in _sk_folders} | {s.get("cat") for s in _sk_items if s.get("cat")}
shiurim = [s for s in shiurim if s.get("rav") not in _sk_ravs]
ravs = [r for r in ravs if r["id"] not in _sk_ravs]
cats = {k: v for k, v in cats.items() if k not in _sk_cats}
for v in cats.values():
    if v.get("children"):
        v["children"] = [c for c in v["children"] if c not in _sk_cats]
TAX = [t for t in TAX if t["id"] not in _sk_cats]
from series import detect_series
_ser_items = [r for r in items if r.get("rav") not in _sk_ravs]
SERIES = detect_series(_ser_items, {k: v["name"] for k, v in RAVS.items()}, [{"name": p[0], "book": p[1]} for p in PARASHOT])
print(f"series: {len(SERIES)} series ({sum(1 for x in SERIES if x.get('num'))} numbered), covering {sum(len(x['items']) for x in SERIES)}/{len(shiurim)} shiurim")
json.dump({"topics": TAX, "parashot": [{"name": p[0], "book": p[1]} for p in PARASHOT], "schedule": SCH, "ravs": ravs, "sources": sources, "categories": cats, "series": SERIES, "shiurim": shiurim},
          open(os.path.join(PUB, "index.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(f"parasha: {sum(1 for x in shiurim if x.get('par'))} shiurim classified, {len({i for x in shiurim for i in x.get('par', [])})}/54 parashot, schedule {len(SCH)} weeks")
print(f"built: {len(sources)} sources, {len(cats)} categories, {len(shiurim)} shiurim, {merged} duplicates merged")
for r in ravs: print(" ", r["name"], r["count"])
# personal (in-browser) transcription: the user's prompt + model cascade, same as the worker
try:
    import transcribe_worker as _tw
    open(os.path.join(PUB, "prompt_he.txt"), "w", encoding="utf-8").write(_tw.build_prompt("{referenceText}"))
    json.dump([[m, s] for m, s in _tw.GEM_CASCADE], open(os.path.join(PUB, "gemini_models.json"), "w"))
except Exception as e: print("prompt export failed:", e)
