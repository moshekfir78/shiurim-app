"""High-precision series detection and episode ordering for Ohel Moshe.
Never modifies any shiur title (titles stay verbatim).
Returns a list of series dicts: {id, title, rav, items: [uid, ...]} in episode order."""
import re, hashlib, collections

MIN_SERIES = 3

HEB_NUM = {c: v for c, v in zip(
    "אבגדהוזחטיכלמנסעפצקרשת",
    [1,2,3,4,5,6,7,8,9,10,20,30,40,50,60,70,80,90,100,200,300,400]
)}

ORDINALS = {
    "ראשון": 1, "ראשונה": 1, "שני": 2, "שנייה": 2, "שניה": 2,
    "שלישי": 3, "שלישית": 3, "רביעי": 4, "רביעית": 4,
    "חמישי": 5, "חמישית": 5, "שישי": 6, "שישית": 6,
    "שביעי": 7, "שביעית": 7, "שמיני": 8, "שמינית": 8,
    "תשיעי": 9, "תשיעית": 9, "עשירי": 10, "עשירית": 10,
}
ORD_PAT = "|".join(ORDINALS.keys())

_NON_NUM_WORDS = {
    "אל","את","על","עם","של","כל","גם","לא","לו","בו","כי","אם","אז","אך","רק","עד","מן",
    "בן","בת","שם","זה","זו","הם","הן","הוא","היא","אין","יש","עוד","פני","בית","יום","חג",
    "דף","סוף","אור","דם","חי","טוב","רע","חם","קר","בין","תוך","ליל","איש","עיר","דרך",
    "גמרא","משנה","תורה","שבת","חול","קדש","שיר","ספר","דבר","מעש","פעם","שנה","חדש",
}

def heb_num(s):
    s = s.replace('"', "").replace("'", "").replace("״", "").replace("׳", "").strip()
    if s in ORDINALS:
        return ORDINALS[s]
    if not s or len(s) > 4 or any(c not in HEB_NUM for c in s):
        return None
    if s in _NON_NUM_WORDS:
        return None
    vals = [HEB_NUM[c] for c in s]
    if len(vals) >= 2 and s not in ("טו", "טז"):
        for a, b in zip(vals, vals[1:]):
            if a <= b:
                return None
    v = sum(vals)
    return v if 0 < v <= 400 else None

EP_MULTI_RX = re.compile(
    rf"פרק\s+(?:({ORD_PAT})|(\d{{1,3}})|([א-ת]{{1,2}}['\"׳״]?))(?![א-ת])"
    rf".*?(?:שיעור|חלק|משנה|קטע|\|)\s*(?:({ORD_PAT})|(\d{{1,3}})|([א-ת]{{1,2}}['\"׳״]?))(?![א-ת\d])"
)
EP_RX = re.compile(
    rf"(?:שיעור|חלק|פרק|הרצאה|מפגש|סימן|מזמור|קטע|משנה|טור|מס'|מספר|#)\s*"
    rf"(?:({ORD_PAT})|(\d{{1,3}})|([א-ת]{{1,3}}(?:['\"׳״][א-ת]?)?))(?![א-ת\d])"
    r"|\(\s*(\d{1,3}|[א-ת]{1,2}['\"׳״]?)\s*\)"
    r"|(?:[-–—|:]\s*|\s+)(\d{1,3})(?:\s*(?:[-–—|:,]|ואחרון|$))"
)

def parse_ep(title):
    """Return (major, minor) tuple for episode ordering, or None."""
    m = EP_MULTI_RX.search(title)
    if m:
        a = m.group(1) or m.group(2) or m.group(3)
        b = m.group(4) or m.group(5) or m.group(6)
        va = int(a) if a.isdigit() else heb_num(a)
        vb = int(b) if b.isdigit() else heb_num(b)
        if va and vb:
            return (va, vb)
    for m in EP_RX.finditer(title):
        g = next((x for x in m.groups() if x is not None), None)
        if g is None:
            continue
        if g.isdigit():
            v = int(g)
            if 0 < v <= 350:
                return (v, 0)
        else:
            v = heb_num(g)
            if v and 0 < v <= 350:
                return (v, 0)
    return None

def is_intro(title):
    return bool(re.search(r"(?:^|[\s\-–—|:])(מבוא|הקדמה|פתיחה|שיעור פתיחה|שיעור מבוא)(?:$|[\s\-–—|:])", title))

# Broad/umbrella/container path names that are NOT a series
UMBRELLA_RX = re.compile(
    r"^(יוטיוב\s*·.*|ספוטיפיי\s*·.*|יוטיוב|פודקאסטים?|ספוטיפיי|שיעורים|שיעורים נוספים|"
    r"שיעורים ומפגשים|שיעורי .*|כל שיעורי .*|שונות|כללי|וידאו|סרטונים|אודיו|הקלטות|"
    r"ארכיון|כל השיעורים|מאמרים|מאמרים ושיעורים.*|שיחות|שיחה שבועית|שיעור כללי|שיעורים כלליים|"
    r"שיעור תנ\"?ך|גמרא והלכה|תורת הר עציון|אתר התנ\"ך.*|אתר הרב .*|ישיבת .*|מכללת .*|מכון .*|ערוץ .*|"
    r"English|הרצאות ברדיו|הרצאות מוקלטות|טורים באתר .*|הפטרות|עיון בהפטרות|מחשבה|"
    r"חגים וזמנים|מועדים|חגים|הלכה|תנ\"ך|גמרא|חינוך|חינוך,.*|אקטואליה|אקטואליה ופוליטיקה|"
    r"קורונה|מגיפת הקורונה|מלחמת חרבות ברזל|ימי עיון בתנ\"?ך.*|שיעורים לימי הרחמים|"
    r"שיעור לשישי.*|לזכרו של .*|פרשת ה?שבוע.*|פרשות ה?שבוע.*|עיונים בפרשת השבוע.*|"
    r"שיעורי פשט בפרשת השבוע.*|חסידות בפרשיות השבוע.*|פרשה חסידית|חידוש מהגוש.*|"
    r"גושפוד.*|אחרון חביב.*|אורי וישעי.*|בר-דעת.*|שיח בשדה.*|תורות מבית הועד.*|"
    r"בימת שיח.*|צירופים חדשים.*|תורת הרב שג\"ר זצ\"ל|ברסלב|קבלה|השואה|מחשבת ישראל|"
    r"אמונה|חסידות|מוסר|תפילה|קדשים|בראשית|שמות|ויקרא|במדבר|דברים|"
    r"ספר בראשית|ספר שמות|ספר ויקרא|ספר במדבר|ספר דברים|"
    r"פודקאסט\s*·\s*(שיעורי הרב|כל שיעורי הרב|שיעורים עם הרב|ישיבת |גושפוד|אחרון חביב|"
    r"אורי וישעי|בר-דעת|שיח בשדה|תורות מבית הועד|חידוש מהגוש|פרשת שבוע|מוסיף והולך|שובו אלי).*)$",
    re.I
)

PARASHA_COMMENTARY_ALLOW = re.compile(
    r'שפת אמת|בעל שם טוב|רמב"ן|מי השילוח|רבי צדוק|מדרש רבה|זוהר|ספורנו|אור החיים|שם משמואל|נפש הפרשה|תורה אור'
)

BAD_STEM = {
    "שיעור","שיעורים","הרצאה","פרק","חלק","סדרה","שיחה","דרשה","ביאור","קריאה","פשט","עיון",
    "סיכום","פתיחה","מבוא","הקדמה","שיעור כללי","שיחה שבועית","שיעורים ומפגשים",
    "שיעור מספר","שיעור מס","שיעור תנך","שיעור תנ ך","שיעור אמונה","שיעור הלכה","שיעור מוסר",
    "פרשת השבוע","שיעור לפרשה","שיעור בפרשת השבוע","הפטרת","הפטרות","עיון בהפטרות",
    "מאמר","מאמרים","שאלות ותשובות","שו ת","חידוש מהגוש","בימת שיח","חדש מן הארכיון","מן הארכיון",
    "הלכה","גמרא","תנך","תנ ך","מחשבה","חסידות","אמונה","מוסר","קבלה","תפילה","חינוך","אקטואליה",
    "אקטואליה ופוליטיקה","מועדים","חגים","חגים וזמנים","שבת","פסח","פורים","חנוכה","סוכות",
    "שבועות","ראש השנה","יום כיפור","יום הכיפורים","תשעה באב","ט באב","אלול","תשובה",
    "ימים נוראים","ספירת העומר","עשרת ימי תשובה","יום העצמאות","יום ירושלים","יום הזיכרון",
    "יום השואה","בין המצרים","טו בשבט","ט ו בשבט","יז בתמוז","י ז בתמוז","לג בעומר","ל ג בעומר",
    "עשרה בטבת","צום גדליה","תענית אסתר","שבת הגדול","שבת שובה","שבת חזון","שבת נחמו",
    "פרשת שקלים","פרשת זכור","פרשת פרה","פרשת החודש","שמיני עצרת","שמחת תורה","ראש חודש",
    "חודש אלול","חודש אדר","חודש כסלו","חודש ניסן","חודש תשרי","חודש אב","חודש אייר","חודש תמוז",
    "בראשית","שמות","ויקרא","במדבר","דברים","ספר בראשית","ספר שמות","ספר ויקרא","ספר במדבר","ספר דברים",
    "ישיבת ברוכין","ישיבת אבינועם","ישיבת אורות שאול","ישיבת הר עציון","ישיבת אלון מורה",
    "ישיבת עתניאל","ישיבת שיח יצחק","ישיבת ברכת משה","מכון מאיר","ערוץ מאיר","מכון אורה",
    "תשפ א","תשפ ב","תשפ ג","תשפ ד","תשפ ה","תשפ ו","תשפ ז","תשע ח","תשע ט",
    "חסידות בפ ש","שיעור הכנה לחנוכה","שיעור הכנה לפסח","שיעור הכנה לפורים","שיעור הכנה לשבועות",
    "הלכות שבת","דף יומי","ערוץ מאיר","הלכה למעשה",
}

def _strip_yud_vav(s):
    return s.replace("י", "").replace("ו", "")

def _matches_rav(seg, ravname):
    if not ravname:
        return False
    sur = ravname.split()[-1]
    if len(sur) < 3:
        return False
    if sur in seg:
        return True
    # Hebrew spelling tolerance (e.g. אמיתי / אמתי, איל / אייל)
    s_nv = _strip_yud_vav(sur)
    if len(s_nv) >= 3 and s_nv in _strip_yud_vav(seg):
        return True
    return False

def norm_key(s, ravname=""):
    s = re.sub(r"^(?:סדרת|סדרה:?)\s+", "", s.strip())
    if ravname:
        s = s.replace(ravname, " ")
    s = re.sub(r"(?:מו\"ר\s+)?(?:הרב|הרבנית|ר'|ד\"ר|פרופ'?)\s+[א-ת\"'׳״]+\s+[א-ת\"'׳״\-]+(?:\s+(?:שליט\"א|זצ\"ל))?", " ", s)
    s = re.sub(r"\s*[-–—:,]\s*(?:שיעור|חלק|פרק|מס'|מספר)\s*$", "", s)
    s = re.sub(r"[\"'״׳＂()\[\]|:\-–—,.!?#_/]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def clean_series_name(s, ravname):
    s = re.sub(r"^פודקאסט\s*·\s*", "", s).strip()
    s = re.sub(r"^סדרת\s+", "", s).strip()
    parts = [x.strip() for x in re.split(r"\s*[|｜/]\s*|\s+[-–—]\s+", s) if x.strip()]
    kept = []
    for x in parts:
        if _matches_rav(x, ravname) and (re.match(r"^(מו\"ר\s+)?(הרב|הרבנית|ר'|ד\"ר|פרופ|עם )", x) or len(x) <= len(ravname) + 10):
            continue
        if re.match(r"^(ישיבת |ערוץ מאיר|מכון מאיר|מכון אורה|תש[עפ][\"'״׳]?[א-ת]|שיעור|חלק|פרק)$", x):
            continue
        kept.append(x)
    if kept:
        s = " - ".join(kept)
    s = re.sub(r"\s*\((שמע|אודיו|וידאו|Spotify)\)\s*$", "", s, flags=re.I).strip()
    s = re.sub(r"\s*[-–—:,]\s*(?:שיעור|חלק|פרק|מס'|מספר)\s*$", "", s).strip()
    s = re.sub(r"\s*[-–—:,]\s*$", "", s).strip()
    return s

def is_rav_or_inst(seg, ravname):
    if not seg:
        return True
    if _matches_rav(seg, ravname) and (re.match(r"^(מו\"ר\s+)?(הרב|הרבנית|ר'|ד\"ר|פרופ|עם )", seg) or len(seg) < 30):
        return True
    if re.search(r"(?:שליט\"א|זצ\"ל)\s*$", seg) and ":" not in seg and len(seg) < 36:
        return True
    if re.match(r"^(ישיבת |מכון |ערוץ |תש[עפ][\"'״׳]?[א-ת]|שיעור כללי|חדש!? מן הארכיון|מן הארכיון|שידור חי)", seg):
        return True
    return False

def title_candidates(t, ravname):
    """Return list of (stem_display, is_numbered, priority) from a shiur title."""
    # Remove leading rav name
    t2 = re.sub(r"^(?:מו\"ר\s+)?(?:הרב|הרבנית|ר'|ד\"ר|פרופ'?)\s+[א-ת\"'׳״]+\s+[א-ת\"'׳״\-]+(?:\s+(?:שליט\"א|זצ\"ל))?\s*(?:[|｜:\-–—]\s*)", "", t).strip()
    t2_clean = re.sub(r"\s*[-–—]\s*(?:מו\"ר\s+)?(?:הרב|ר'|ד\"ר|פרופ'?)\s+[א-ת\"'׳״]+\s+[א-ת\"'׳״\-]+(?:\s+(?:שליט\"א|זצ\"ל))?\s*(?=[|｜])", "", t2).strip()
    out = []
    # 1. Explicit numbered stem before episode keyword
    m = re.match(
        rf"^(.{{3,65}}?)\s*(?:[-–—,|:]\s*)?(?:שיעור|חלק|פרק|הרצאה|מפגש|סימן|מזמור|טור|#)\s*"
        rf"(?:{ORD_PAT}|\d{{1,3}}|[א-ת]{{1,2}}['\"׳״]?)(?![א-ת\d])",
        t2_clean
    )
    if m:
        st = clean_series_name(m.group(1), ravname)
        if len(st) >= 3 and not is_rav_or_inst(st, ravname):
            out.append((st, True, 1))
    # 2. Stem followed directly by episode number
    m = re.match(r"^(.{3,65}?)\s*(?:[-–—]\s*|\s+)(\d{1,3})(?:\s*[-–—|:,]|$)", t2_clean)
    if m and 0 < int(m.group(2)) <= 350:
        st = clean_series_name(m.group(1), ravname)
        if len(st) >= 3 and not is_rav_or_inst(st, ravname):
            out.append((st, True, 1))
    # 3. Pipe-separated segments (first OR middle segment)
    p_segs = [x.strip() for x in re.split(r"\s*[|｜]\s*", t2) if x.strip()]
    p_segs = [x for x in p_segs if not is_rav_or_inst(x, ravname)]
    has_ep = bool(parse_ep(t2))
    if len(p_segs) >= 2:
        for idx, seg in enumerate(p_segs[:3]):
            st = re.sub(r"\s*[-–—]?\s*\d{1,3}\s*$", "", seg).strip(" -–—|:,")
            st = re.sub(r"\s+פרק\s+(?:\d{1,3}|[א-ת]{1,2}['\"׳״]?)$", "", st).strip()
            st = clean_series_name(st, ravname)
            if 3 <= len(st) <= 55 and not is_rav_or_inst(st, ravname):
                out.append((st, has_ep, 2 if idx == 0 else 3))
    else:
        d_segs = [x.strip() for x in re.split(r"\s+[-–—]\s+|:\s", t2) if x.strip()]
        d_segs = [x for x in d_segs if not is_rav_or_inst(x, ravname)]
        if len(d_segs) >= 2 and 3 <= len(d_segs[0]) <= 55:
            st = re.sub(r"\s*[-–—]?\s*\d{1,3}\s*$", "", d_segs[0]).strip(" -–—|:,")
            st = clean_series_name(st, ravname)
            if len(st) >= 3 and not is_rav_or_inst(st, ravname):
                out.append((st, has_ep, 2))
    return out

def src_series_name(opath, ravname):
    if not opath:
        return None
    for p in reversed(opath):
        raw = p["title"].strip()
        if UMBRELLA_RX.match(raw):
            continue
        cl = clean_series_name(raw, ravname)
        if not cl or UMBRELLA_RX.match(cl) or len(cl) < 3:
            continue
        k = norm_key(cl, ravname)
        if k in BAD_STEM or len(k) < 3:
            continue
        if re.search(r"פרש(ת|ות)\s+ה?שבוע", cl) and not PARASHA_COMMENTARY_ALLOW.search(cl):
            continue
        return cl
    return None

def _sub_stem(title):
    s = re.sub(r"\(\s*(?:\d{1,3}|[א-ת]{1,2}['\"׳״]?)\s*\)", "", title)
    s = re.sub(rf"(?:שיעור|חלק|פרק|מפגש)\s*(?:{ORD_PAT}|\d{{1,3}}|[א-ת]{{1,2}}['\"׳״]?)(?![א-ת\d])", "", s)
    return re.sub(r"[\s\-–—|:,]+", " ", s).strip()

def order_episodes(items):
    """Order shiurim within a series: numbered episodes in numeric order, else chronological."""
    eps = {s["uid"]: parse_ep(s["title"]) for s in items}
    vals = [v for v in eps.values() if v is not None]
    num_count = len(vals)
    distinct = len(set(vals))
    use_num = num_count >= max(2, int(0.4 * len(items)))
    # If episode numbers repeat heavily (e.g. "זהירות (1),(2)", "זריזות (1),(2)"), keep sub-chapters together
    if use_num and num_count >= 6 and distinct < 0.6 * num_count:
        def sub_key(s):
            ep = eps[s["uid"]] or (9999, 9999)
            return (0 if is_intro(s["title"]) else 1, s.get("date") or "9999", _sub_stem(s["title"]), ep[0], ep[1], s["title"])
        return sorted(items, key=sub_key), True
    if use_num:
        def key(s):
            ep = eps[s["uid"]]
            if ep is not None:
                return (1, ep[0], ep[1], s.get("date") or "9999", s["title"])
            if is_intro(s["title"]):
                return (0, 0, 0, s.get("date") or "9999", s["title"])
            return (2, 9999, 9999, s.get("date") or "9999", s["title"])
        return sorted(items, key=key), True
    else:
        return sorted(items, key=lambda s: (s.get("date") or "9999", s["title"])), False

def detect_series(items, ravnames, parashot):
    """Detect series across all shiurim.
    items: list of shiur dicts (must have uid, rav, title, date, opath, _par).
    Returns list of series dicts: {id, title, rav, num, items: [uid, ...]}."""
    bad = set(BAD_STEM)
    for p in parashot:
        nm = p["name"] if isinstance(p, dict) else p[0]
        bad.add(norm_key(nm))
        bad.add(norm_key("פרשת " + nm))

    by_rav = collections.defaultdict(list)
    for r in items:
        by_rav[r["rav"]].append(r)

    result = []
    for rav, arr in by_rav.items():
        ravname = ravnames.get(rav, "")
        src_groups = collections.defaultdict(list)
        src_labels = {}
        title_cands = collections.defaultdict(list)
        title_disp = collections.defaultdict(collections.Counter)

        for r in arr:
            op = r.get("opath") or []
            sn = src_series_name(op, ravname)
            if sn:
                sk = norm_key(sn, ravname)
                if sk and sk not in bad and len(sk) >= 3:
                    sp = None
                    if rav == "siach" and op:
                        p0 = op[0]["title"].strip()
                        if p0 != sn and not p0.startswith(("פודקאסט", "יוטיוב", "ישיבת")) and sn not in p0:
                            sp = p0
                    full_sk = f"{sp}||{sk}" if sp else sk
                    src_labels.setdefault(full_sk, f"{sn} · {sp}" if sp else sn)
                    src_groups[full_sk].append(r)

            seen_tk = set()
            for disp, is_num, prio in title_candidates(r["title"], ravname):
                tk = norm_key(disp, ravname)
                if not tk or tk in bad or len(tk) < 3 or re.match(r"^\d+$", tk):
                    continue
                if re.search(r"פרש(ת|ות)\s+ה?שבוע", disp) and not PARASHA_COMMENTARY_ALLOW.search(disp):
                    continue
                if tk in seen_tk:
                    continue
                seen_tk.add(tk)
                title_cands[tk].append((r, is_num, prio))
                title_disp[tk][disp] += 1

        assigned = {}  # uid -> (key, label)

        # Pass 1: Dedicated source series (>= MIN_SERIES)
        for sk, grp in sorted(src_groups.items(), key=lambda kv: -len(kv[1])):
            if len(grp) < MIN_SERIES:
                continue
            par_n = sum(1 for x in grp if x.get("_par") or x.get("par"))
            num_n = sum(1 for x in grp if parse_ep(x["title"]))
            lbl = src_labels[sk]
            if par_n >= 0.75 * len(grp) and num_n < 0.3 * len(grp) and len(grp) > 12:
                if not PARASHA_COMMENTARY_ALLOW.search(lbl):
                    continue
            for x in grp:
                assigned[x["uid"]] = ("src:" + sk, lbl)

        # Pass 2: Numbered title series
        for tk, cands in sorted(title_cands.items(), key=lambda kv: (-sum(1 for _, n, _ in kv[1] if n), -len(kv[1]))):
            unass = [(x, n, p) for x, n, p in cands if x["uid"] not in assigned]
            if len(unass) < MIN_SERIES:
                continue
            num_n = sum(1 for _, n, _ in unass if n)
            if num_n < 2:
                continue
            lbl = title_disp[tk].most_common(1)[0][0]
            for x, _, _ in unass:
                assigned[x["uid"]] = ("tnum:" + tk, lbl)

        # Pass 3: Shared non-generic title prefix / middle segment
        for tk, cands in sorted(title_cands.items(), key=lambda kv: -len(kv[1])):
            unass = [(x, n, p) for x, n, p in cands if x["uid"] not in assigned]
            if len(unass) < MIN_SERIES:
                continue
            lbl = title_disp[tk].most_common(1)[0][0]
            words = tk.split()
            if len(words) < 2 and len(unass) < 5:
                continue
            par_n = sum(1 for x, _, _ in unass if x.get("_par") or x.get("par"))
            if par_n >= 0.75 * len(unass) and not PARASHA_COMMENTARY_ALLOW.search(lbl):
                continue
            for x, _, _ in unass:
                assigned[x["uid"]] = ("tpfx:" + tk, lbl)

        ser_map = collections.defaultdict(list)
        ser_lbl = {}
        for r in arr:
            if r["uid"] in assigned:
                k, lbl = assigned[r["uid"]]
                mk = k.split(":", 1)[1]
                ser_map[mk].append(r)
                if mk not in ser_lbl or k.startswith("src:"):
                    ser_lbl[mk] = lbl

        for k, grp in ser_map.items():
            if len(grp) < MIN_SERIES:
                continue
            ordered, is_num = order_episodes(grp)
            sid = hashlib.sha1(f"{rav}|{k}".encode()).hexdigest()[:10]
            rec = {
                "id": sid,
                "title": ser_lbl[k],
                "rav": rav,
                "items": [x["uid"] for x in ordered],
            }
            if is_num:
                rec["num"] = 1
            result.append(rec)

    result.sort(key=lambda x: (-len(x["items"]), x["rav"], x["title"]))
    return result
