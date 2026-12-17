#!/usr/bin/env python3
"""ישיבת אלון מורה (yelonmoreh.co.il) — audio shiurim of הרב דוד אמיתי (rabban=18).
The results list is paged through the site's own "more results" request (privateServer.php, action=getMore).
Keeps items with an MP3 on the site's storage; clips shorter than MIN_MIN minutes (פק"ל ד"ת / קצרצר) are skipped.
Items that are only a YouTube embed are left to importers/youtube.py; written "פק\"ל ד\"ת" texts are not imported.
Titles verbatim from the site. Hebrew only. Incremental: stored items are kept and refreshed.
Writes data/sources/yelonmoreh-amitai.json"""
import sys, os, re, json, html, time, subprocess, datetime, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import load_json, save_json
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BASE = "https://www.yelonmoreh.co.il/"
UA = "Mozilla/5.0 (ShiurimAggregator personal study app)"
MIN_MIN = 15
RAVV = {"amitai": {"rabban": 18, "name": "הרב דוד אמיתי"}}
NONSHIUR = re.compile(r'ראיון|ריאיון|הספד|לזכר|לזכרו|אזכרה|לע"נ|טקס|פרומו|טריילר|התרמה|דברי ברכה|ניגון|^שיר ')

def curl(url, data=None):
    cmd = ["curl", "-sS", "-L", "-m", "60", "-A", UA, "-e", BASE]
    if data is not None: cmd += ["--data", urllib.parse.urlencode(data)]
    for a in range(4):
        r = subprocess.run(cmd + [url], capture_output=True)
        if r.returncode == 0 and r.stdout: return r.stdout.decode("utf-8", "replace")
        print("  err", url[:90], r.returncode, r.stderr[:120], flush=True); time.sleep(5 * (a + 1))
    return ""

def listing(rabban):
    pages = [curl(f"{BASE}index2.php?id=4&lang=HEB&rabban={rabban}")]
    if "article-header" not in pages[0]: raise RuntimeError("yelonmoreh listing unavailable")
    for p in range(2, 60):
        r = curl(BASE + "privateServer.php", {"action": "getMore", "lang": "HEB", "pageId": 4, "pageNo": p, "subject": "",
                                             "rabban": rabban, "duration": "", "course": "", "text": "", "tag": "", "onlyActive": ""})
        if not r.strip(): break
        try: j = json.loads(r)
        except ValueError: break
        pages.append(j.get("htmlList", ""))
        if "loadMore" not in (j.get("btn") or ""): break
    items = {}
    for pg in pages:
        for it in re.split(r"<li>\s*<div class='article-header", pg)[1:]:
            i = it.find("<h2>")
            m = re.search(r"<h2><a href='index2\.php\?id=(\d+)[^']*'[^>]*>(.*?)</a>", it[i:], re.S)
            if not m: continue
            rav = re.search(r"<h3><a[^>]*>(.*?)</a>", it)
            d = re.search(r"post_date'>\((.*?)\)", it); du = re.search(r"duration'>(.*?)</b>", it)
            ser = [html.unescape(s).strip() for s in re.findall(r"course=\d+&lang=HEB'>(.*?)</a>", it)]
            items[m.group(1)] = {"id": m.group(1), "title": html.unescape(re.sub("<[^>]+>", "", m.group(2))).strip(),
                                 "rav": html.unescape(rav.group(1)).strip() if rav else "", "date": d.group(1).strip() if d else "",
                                 "dur": html.unescape(du.group(1)).strip() if du else "", "series": ser,
                                 "mp3": re.findall(r"href='([^']+\.mp3)'", it)[:1]}
    return list(items.values())

def iso(d):
    try: return datetime.datetime.strptime(d, "%d.%m.%Y").replace(tzinfo=datetime.timezone.utc).isoformat()
    except ValueError: return None

def run(slug):
    cfg = RAVV[slug]; path = os.path.join(ROOT, "data", "sources", f"yelonmoreh-{slug}.json")
    old = load_json(path, {"shiurim": {}})["shiurim"]
    try: L = listing(cfg["rabban"])
    except Exception as e:
        print(f"yelonmoreh {slug}: listing failed ({e}), keeping", len(old)); return
    S, st = dict(old), {"listed": len(L), "nomedia": 0, "short": 0, "filtered": 0}
    for i in L:
        uid = f"yelonmoreh:{i['id']}"; t = i["title"]
        if i["rav"] and cfg["name"].split()[-1] not in i["rav"]: continue
        if not i["mp3"]: st["nomedia"] += 1; continue
        m = re.match(r"(\d+)", i["dur"]); mins = int(m.group(1)) if m else None
        if mins is not None and mins < MIN_MIN: st["short"] += 1; S.pop(uid, None); continue
        if not re.search(r"[\u0590-\u05FF]", t) or NONSHIUR.search(t): st["filtered"] += 1; S.pop(uid, None); continue
        ser = i["series"][0] if i["series"] else "שיעורים"
        S[uid] = {"uid": uid, "source": f"yelonmoreh-{slug}", "sourceId": i["id"], "rav": slug, "title": t,   # verbatim site title
                  "excerpt": "", "tags": [], "path": [{"id": f"yelonmoreh:{slug}", "title": "ישיבת אלון מורה"}, {"id": f"yelonmoreh:{slug}:{ser}", "title": ser}],
                  "date": iso(i["date"]), "audio": i["mp3"], "pageUrl": f"{BASE}index2.php?id={i['id']}&lang=HEB"}
        if mins: S[uid]["duration"] = mins * 60
    save_json(path, {"source": {"id": f"yelonmoreh-{slug}", "name": "ישיבת אלון מורה", "site": BASE, "rav": slug}, "shiurim": S})
    print(f"yelonmoreh {slug}: {len(L)} listed -> {len(S)} stored", st, flush=True)

if __name__ == "__main__":
    for s in sys.argv[1:] or RAVV: run(s)
