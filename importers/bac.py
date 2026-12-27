#!/usr/bin/env python3
"""בית אבי חי (YouTube channel UCjazC-ZG_ob-cRR16ZljaxQ / @Beit_Avi_Chai).
Study series only: the channel's playlists are listed with yt-dlp --flat-playlist and each playlist is classified
(Hebrew Torah / Jewish-study lecture series, mostly >= 15 min; no podcasts, music, concerts, kids, memorial films,
interviews, literature/poetry/art events, English playlists, promos). Playlist contents are cached in
data/bac_cache/playlists/ and re-fetched when the playlist is new or recently active.
All items get rav="bac" (institution); path = [topic, series (playlist name)]. Titles verbatim.
Writes data/sources/youtube-bac.json.
Usage: bac.py [--offline]   (--offline: use cached playlist data only)"""
import sys, os, re, json, time, subprocess, glob, hashlib, unicodedata
sys.path.insert(0, os.path.dirname(__file__))
from common import save_json
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
# Playlist cache lives outside git (lean repo). Override with BAC_CACHE; default: a temp dir on CI,
# /workspace/bac/cache on the research box when present.
CACHE = os.environ.get("BAC_CACHE") or ("/workspace/bac/cache" if os.path.isdir("/workspace/bac/cache/playlists")
                                       else os.path.join(os.environ.get("RUNNER_TEMP") or "/tmp", "bac_cache"))
PLD = os.path.join(CACHE, "playlists")
os.makedirs(PLD, exist_ok=True)
CH = "UCjazC-ZG_ob-cRR16ZljaxQ"; MIN_DUR = 900

HEB = re.compile(r"[\u0590-\u05FF]"); LAT = re.compile(r"[A-Za-z]")
NIKUD = re.compile(r"[\u0591-\u05C7]")
def plain(s): return NIKUD.sub("", unicodedata.normalize("NFC", s or ""))

# ---- playlist-level exclusions (title of the playlist) ----
PL_EXCL = re.compile("|".join([
    # podcasts / web series / tutorials
    r"פודקאסט", r"הסכת", r"מקור להשראה", r"מפלגת המחשבות", r"על החתום", r"על הדרך", r"מבט לילדים", r"סיפורים משלנו",
    r"האור בקצה", r"סרטוני הדרכה", r"לירן ועופר", r"סדנת פודקאסט", r"חומר נפש", r"HINENI",
    # music / concerts / songs / piyut festival performances
    r"סיפורים במונו", r"שיר תקווה", r"פסטיבל הפיוט", r"אתר הפיוט", r"ג'אז", r"הופעות", r"שיר לערב חג", r"פלייליסט",
    r"שיר געגועים", r"שירי ", r"שירי ערש", r"שיר אחד", r"שיר כאב", r"מוזיקה", r"מוזיקלי", r"הרכב", r"ווקה", r"קלבת שבת",
    r"קבלת שבת", r"יוצאים בשיר", r"שרות ומסמנות", r"הדיי עפאים", r"אדם אדמה", r"מופע", r"הופעה", r"קונצרט", r"ניגונ",
    r"אורח לשבת", r"רד כבר גשם", r"Visionary Music", r"נקודות תרבות", r"קול אישה", r"שירים",
    # shorts / promos / trailers / clips
    r"SHORTS", r"שורטס", r"טיזר", r"פרומו", r"קדימונים",
    # children / family activities
    r"ילדים", r"לילדות", r"לילדים", r"הצגות", r"פעילות ילדים", r"מופע סיפור", r"סופרים מילים", r"הכל נשאר במשפחה",
    r"הפעלות", r"קומיקס",
    # memorial films / tributes
    r"פנים\s*\.?\s*יום\s*\.?\s*זיכרון", r"A Face", r"Un Rostro", r"זיכרון$", r"^זיכרון$", r"ראיית לילה",
    # interviews / conversations / panels / politics
    r"חיים על המדף", r"ראיונות", r"הראיונות", r"ראיון", r"ריאיון", r"שיחות סלון", r"עומק השיח", r"ארץ חפר",
    r"מתחברים וזוכרים", r"מלחמת השבטים", r"נשנה את העולם", r"הקבינט", r"הבחירות", r"מוצ'ש", r"שי לראש חודש",
    r"4X4", r"מארחת", r"מארח את", r"הקשבה רדיקלית", r"מתחדשים",
    # literature / poetry / art / culture events (secular)
    r"טשרניחובסקי", r"רומן", r"ספרות ושירה", r"עונת הספרות", r"משוררי ספרד", r"עיר מקלט", r"לאדינו", r"ביאליק",
    r"עגנון", r"בשדה המוזהב", r"לאונרד כהן", r"צללים מעל ההדסון", r"שבוע הספר", r"משכן לעברית", r"תערוכ", r"אמנות",
    r"אורח בעל כנפיים", r"נקודת מבט", r"הכל יכול לקרות", r"מילים מספרות", r"ספרות עברית", r"ספרים חדשים",
    r"אירועי", r"אירוע", r"לילה של", r"ליל שבועות בבית אבי חי", r"המרזח", r"חממת", r"סיפורי ויקרא", r"שבת 2025",
    r"מתכונים", r"סיגד", r"האירו הדליקו", r"DATA", r"אלבום", r"חדר הקריאה", r"MADE IN", r"המזוודה", r"בית חולים לספרים",
    r"תזה", r"אבות - סדרה דוקומנטרית", r"ירדן מארחת", r"יום הולדת", r"לבד#", r"#אם_כבר_לבד", r"חי לאבי חי",
    r"אבודים", r"פרה שחוטה", r"כתבות", r"מוסף בית אבי חי", r"מוזיאון", r"הושענא רבה 2022", r"ראש חודש$",
    # umbrella / mixed collections (their videos are taken from their own series playlists)
    r"^אצלכם בבית", r"^עיון$", r"^מיוחדים$", r"^ילדים$", r"^פתח שער$", r"ספרות ושירה בבית אבי חי",
    r"סדר בוקר בקונגרס", r"יום עיון סדר בוקר", r"יהדות במבט בינלאומי", r"Beit Avi Chai", r"English",
    # general conversation / non-Torah philosophy / mindfulness
    r"בודהיסט", r"פילוסופיה בעידן הקורונה", r"הנני: נוכחות קשובה", r"נוכחות קשובה",
]), re.I)
PL_INCLUDE = {"לא רק פרשת השבוע"}   # curated parasha series whose titles lack שיעור/מפגש


# ---- per-video exclusions ----
VID_EXCL = re.compile("|".join([
    r"טיזר", r"פרומו", r"טריילר", r"trailer", r"teaser", r"promo", r"SHORTS", r"#shorts",
    r"סיפורים במונו", r"שיר לערב חג", r"שיר תקווה", r"מופע", r"הופעה", r"קונצרט", r"קליפ", r"ניגון",
    r"ילדים", r"לילדים", r"הצגת ילדים", r"הצגה ל", r"פעילות יצירתית", r"קומיקס",
    r"ראיון", r"ריאיון", r"משוחח", r"בשיחה עם", r"לזכר", r"לזכרו", r"לזכרה", r"לזכרם", r"לעילוי", r"לע\"נ", r"הספד",
    r"פנים\s*\.?\s*יום\s*\.?\s*זיכרון", r"A Face", r"In memory", r"In Loving Memory",
    r"סטנדאפ", r"סטנד-אפ", r"פרסומת", r"הרשמה", r"הזמנה ל",
    # stray non-shiur videos that sit inside study playlists
    r"על הדרך", r"פודקאסט", r"הסכת", r"בשדה המוזהב", r"מאיר אריאל", r"סיפורים במונו",
]), re.I)

def hebrew_ok(t):
    h, l = len(HEB.findall(t or "")), len(LAT.findall(t or ""))
    return h > 0 and not (l >= 3 and h * 2 < l)

def ytdlp(url):
    for i in range(3):
        r = subprocess.run(["yt-dlp", "--flat-playlist", "-J", "--extractor-args", "youtube:lang=iw", url],
                           capture_output=True, text=True)
        if r.stdout.strip():
            try: return json.loads(r.stdout)
            except Exception: pass
        time.sleep(4 * (i + 1))
    return None

def sig(entries):
    return hashlib.sha1("|".join(e.get("id", "") for e in entries).encode()).hexdigest()[:12]

def load_playlists(offline=False):
    """returns list of playlist dicts (with entries)"""
    lf = os.path.join(CACHE, "playlists.json")
    if offline:
        lst = json.load(open(lf, encoding="utf-8")).get("entries") or []
    else:
        d = ytdlp(f"https://www.youtube.com/channel/{CH}/playlists")
        if d and d.get("entries"):
            json.dump(d, open(lf, "w"), ensure_ascii=False); lst = d["entries"]
        else:
            print("bac: playlist listing failed, using cache"); lst = json.load(open(lf, encoding="utf-8")).get("entries") or []
    out = []
    for e in lst:
        pid = e["id"]; f = os.path.join(PLD, pid + ".json")
        title = e.get("title") or ""
        cached = json.load(open(f, encoding="utf-8")) if os.path.exists(f) else None
        if not offline and not PL_EXCL.search(plain(title)) and hebrew_ok(title):
            # refresh candidate playlists (cheap: only study-looking ones); excluded ones are never needed
            d = ytdlp(f"https://www.youtube.com/playlist?list={pid}"); time.sleep(1.5)
            if d and d.get("entries") is not None:
                json.dump(d, open(f, "w"), ensure_ascii=False); cached = d
        if cached: out.append(cached)
    return out

def playlist_ok(d):
    t = plain(d.get("title") or "")
    curated = re.sub(r"\s+", " ", t).strip() in PL_INCLUDE
    if not hebrew_ok(t): return False, "english/foreign"
    if PL_EXCL.search(t) and not curated: return False, "excluded-playlist"
    es = [e for e in d.get("entries") or [] if e.get("id")]
    if not es: return False, "empty"
    durs = [e.get("duration") or 0 for e in es]
    known = [x for x in durs if x]
    if not known: return False, "no-duration"
    if sum(1 for x in known if x >= MIN_DUR) < 0.6 * len(known): return False, "mostly-short"
    heb = sum(1 for e in es if hebrew_ok(e.get("title")))
    if heb < 0.6 * len(es): return False, "mostly-foreign-videos"
    lec = sum(1 for e in es if re.search(r"שיעור|שעור|מפגש|הרצאה", e.get("title") or ""))
    med = sorted(known)[len(known) // 2]
    if lec == 0 and not curated and not (len(es) <= 12 and 1500 <= med <= 4800): return False, "not-lecture-series"
    return True, "ok"

# ---- topics ----
TOPICS = ["מקרא", "תלמוד וחז\"ל", "חסידות וקבלה", "הגות יהודית", "תפילה ומועדים", "מחשבת ההלכה", "היסטוריה יהודית", "פרשת שבוע"]
TOPIC_RX = [
    ("פרשת שבוע", r"פרשת השבוע|פרשת שבוע|פרשיות השבוע|נפגשים בבראשית|נפגשים בשמות|לא רק פרשת"),
    ("חסידות וקבלה", r"קבלה|קבלת|זוהר|חסיד|בעש\"ט|הבעל שם טוב|ברסלב|נחמן|מקובל|מיסטי|קורדובירו|אבולעפיה|לובביץ'|חב\"ד|שושני|כוונות|כתר מלכות|אדמו\"ר|סודות ה|הסודות שב"),
    ("תפילה ומועדים", r"תפיל|סידור|פיוט|קינה|קינות|סליח|מועד|חג|חגים|חנוכה|פורים|פסח|שבועות|סוכות|ראש השנה|יום הכיפורים|כיפור|תשעה באב|חודש אב|אלול|שופר|הגדה|אתרוג|שבת"),
    ("מחשבת ההלכה", r"הלכ|מצוות|מצוה|משפט עברי|איסור|מוקצה|שמיטה|דין |הדין|שולחן ערוך|קארו"),
    ("תלמוד וחז\"ל", r"תלמוד|חז\"ל|מדרש|משנה|אגד|תוספתא|אמורא|חכמים|חכמי|יבנה|רבי עקיבא|גאונים|פרקי אבות|מסכת|בבלי|ירושלמי|תנחומא|פסיקתא|בראשית רבה|איכה רבה|אסתר רבה|ניסים|שדים"),
    ("מקרא", r"מקרא|תנ\"ך|בראשית|שמות|ויקרא|במדבר|דברים|יהושע|שופטים|שמואל|מלכים|ישעיה|ירמיה|יחזקאל|נביא|נבוא|תהילים|מזמור|איוב|משלי|קהלת|רות|אסתר|יונה|איכה|דניאל|עזרא|נחמיה|דברי הימים|מיכה|עמוס|מגיל|רש\"י|רמב\"ן|רשב\"ם|פרשנ|נוסח המקרא"),
    ("הגות יהודית", r"הגות|פילוסופ|מחשב|רמב\"ם|מורה הנבוכים|כוזרי|שפינוזה|מנדלסון|ליבוביץ|השל|הרב קוק|אמונה|תיאולוג|מוסר|תשובה|בובר|רוזנצוויג|לוינס|בן אמוזג|מניטו|גורדון|ציונ|מדע|אלוהים"),
    ("היסטוריה יהודית", r"היסטורי|בית שני|ימי הביניים|חשמונא|מרד|גאונים|קהיל|זהות|מצרים|בבל|גליל|עות'מאנ|נצרות|נוצרים|קוראן|ארכיאולוג|כתובות|עלייה|עליות|פולחן|אנטישמיות|שואה|מילה"),
]
# Beit Avi Chai site ("סדר בוקר" library) topic of playlists whose site match score is >= 0.6
SITE_TOPICS = {"PLv2rnAORLiVBvgeY-4YVJUI7qvBr72hJK": ["היסטוריה יהודית"],"PLv2rnAORLiVAVJ3d8ZpJGVkicVVlWm0yq": ["מחשבת ההלכה"],"PLv2rnAORLiVCDxp8oyDKnO38rzP-AGYHW": ["חסידות וקבלה"],"PLv2rnAORLiVAhLeDjfF1sxgxjOeYJIE8L": ["חסידות וקבלה"],"PLv2rnAORLiVChcshnigcEHeusrQi4euL2": ["הגות יהודית"],"PLv2rnAORLiVCeWEmZdE4SVMxz1aO0OJ8w": ["הגות יהודית"],"PLv2rnAORLiVDAWzoA57fEE7_Xm8b9nSnh": ["חסידות וקבלה"],"PLv2rnAORLiVBLKiELstGMPAcFI7BRrwSO": ["היסטוריה יהודית"],"PLv2rnAORLiVB-c27skP__hNMusIBZ4IWw": ["תפילה ומועדים"],"PLv2rnAORLiVDvqL43Wm6XI4dVsLjykJzg": ["הגות יהודית","היסטוריה יהודית"],"PLv2rnAORLiVBLtRDFVR4nkE9j4gyZws5A": ["היסטוריה יהודית"],"PLv2rnAORLiVDLJLGQIsLKVQpDOpm7SFbB": ["היסטוריה יהודית"],"PLv2rnAORLiVALmMuH87N3ZYbSVnhgPYSc": ["היסטוריה יהודית"],"PLv2rnAORLiVCI6SRUETw3ztntG1SrabFt": ["היסטוריה יהודית"],"PLv2rnAORLiVAqGRDulmI08kh71e0X2-r_": ["היסטוריה יהודית"],"PLv2rnAORLiVA3W4Kzd-nsvbhrc6wbJhoJ": ["חסידות וקבלה"],"PLv2rnAORLiVDEab3nag4yHXU2xycZAek6": ["תפילה ומועדים"],"PLv2rnAORLiVDuSV2qrT-dmAAD5Vzo6P_o": ["היסטוריה יהודית"],"PLv2rnAORLiVBN15vuJjLaL1Zukwg7bZm-": ["הגות יהודית","היסטוריה יהודית"],"PLv2rnAORLiVD5lUShdCnf4_IHDDEUejpS": ["היסטוריה יהודית"],"PLv2rnAORLiVArDNYfJhXdf3_ohngpVJuc": ["הגות יהודית","תפילה ומועדים"],"PLv2rnAORLiVADBk0y5nXdYln_aHpu72W-": ["חסידות וקבלה"],"PLv2rnAORLiVCE8qj8X2981e1DMeEfu3T5": ["חסידות וקבלה"],"PLv2rnAORLiVD79LKAgG2bxpEY2FcwfCzZ": ["הגות יהודית"],"PLv2rnAORLiVBKjl7UjOGqbyPSBXbTOeHq": ["הגות יהודית","היסטוריה יהודית"],"PLv2rnAORLiVAM9Oyd62dnzFMpoxgO3mti": ["הגות יהודית"],"PLv2rnAORLiVClLUGeXfE-4cuYJtsHptqj": ["חסידות וקבלה"],"PLv2rnAORLiVDpODXfYTWFWOb-lgmfD6C2": ["היסטוריה יהודית"],"PLv2rnAORLiVBgFmmitjKvltYx6aSVOmO8": ["הגות יהודית"],"PLv2rnAORLiVDvh5BefB28IoUg2E3PoZ86": ["מחשבת ההלכה"],"PLv2rnAORLiVAfBGV9FiJ0ZdW1xL9s6JpV": ["הגות יהודית"],"PLv2rnAORLiVAov3qDHZy4hl89sLJD80W7": ["תפילה ומועדים"],"PLv2rnAORLiVBWOfvqMDUNG-oIPQ47cZVJ": ["מחשבת ההלכה"],"PLv2rnAORLiVC5RZhxwhLe5Cp8rGfaV1pz": ["חסידות וקבלה"],"PLv2rnAORLiVBjuPb9vtbBE8rU0pmainmX": ["תפילה ומועדים","היסטוריה יהודית"],"PLv2rnAORLiVC58zN-lF_SFcGIBhSS83pU": ["היסטוריה יהודית"],"PLv2rnAORLiVAFi3sC3pZwZb5U0JZDcPYT": ["הגות יהודית"],"PLv2rnAORLiVBfmfnKyxuDAt4D4bHcChWv": ["היסטוריה יהודית"],"PLv2rnAORLiVDHMBE1Ym-uoU8JTC8cLl22": ["מחשבת ההלכה"],"PLv2rnAORLiVBSCRtDHlZxSsQscyNY00PB": ["חסידות וקבלה"],"PLv2rnAORLiVDqQh74h7BGG5oZQv0dQW-D": ["הגות יהודית","חסידות וקבלה"],"PLv2rnAORLiVC9JTeAlBHffLFhtgTx-TWU": ["תפילה ומועדים"],"PLv2rnAORLiVDtkdfL7J4k5G50Tt4iO54F": ["היסטוריה יהודית"],"PLv2rnAORLiVDU9ySJ-TeiCJdxNmO7Nsld": ["תלמוד וחז\"ל"],"PLv2rnAORLiVBpBIRNWz-GWI9F1VuJBaA-": ["הגות יהודית"],"PLv2rnAORLiVAmLoyD-PCYGbMywhf9MXOs": ["חסידות וקבלה"],"PLv2rnAORLiVC-EAS44rvkKa5jzHSsrwt-": ["תלמוד וחז\"ל","היסטוריה יהודית"],"PLv2rnAORLiVBAxqNPYKr1hrOeNMcpBIaP": ["הגות יהודית"],"PLv2rnAORLiVAyCfity61zJPdwHj2UhodC": ["תלמוד וחז\"ל","חסידות וקבלה"],"PLv2rnAORLiVCVHGeBKBcv-Evy3wc8JJl6": ["תפילה ומועדים"],"PLv2rnAORLiVCniRYp5gpLQ4gU7Ix7XEaP": ["חסידות וקבלה"],"PLv2rnAORLiVDR1nYpm-iKYv6G1a-Ji33-": ["תלמוד וחז\"ל"],"PLv2rnAORLiVA5Dtn3nVi3QDi1NYySgpvO": ["תלמוד וחז\"ל","מחשבת ההלכה"],"PLv2rnAORLiVAkg48vk_G4KlmIkb7gL3qi": ["תלמוד וחז\"ל"],"PLv2rnAORLiVAGKrpcRXvl6x7jev8C6Qam": ["תלמוד וחז\"ל"],"PLv2rnAORLiVD8oF2u1OQaWgqtc8gF69Ri": ["מקרא"],"PLv2rnAORLiVBIkZ9RiUproMZazdsilGY-": ["תלמוד וחז\"ל"],"PLv2rnAORLiVAVNJg4LOcnClzJtiGXpQgP": ["תלמוד וחז\"ל","מחשבת ההלכה"],"PLv2rnAORLiVD-ZfjhnnLOASbg8vhkFsg1": ["מקרא"],"PLv2rnAORLiVCtZVFftF6EaAP8o7sTbZyx": ["חסידות וקבלה"],"PLv2rnAORLiVDjc4mjIqs1PBowRmyJIKvH": ["מקרא"],"PLv2rnAORLiVBN_rqkY9dN-phjgVmOjQvz": ["מקרא"],"PLv2rnAORLiVDwnadsD7FsGIE9306ie98L": ["תלמוד וחז\"ל"],"PLv2rnAORLiVDYJGH4cMx-8CH-Df3gMK1z": ["תלמוד וחז\"ל","מחשבת ההלכה"],"PLv2rnAORLiVBEXK1xlcWn3nIMhrKNnIFl": ["מקרא"],"PLv2rnAORLiVBd8Hqsjpk-iNguuRbfaKDk": ["מקרא"],"PLv2rnAORLiVCxbR8DKDQAa_C6VdZkeQt9": ["חסידות וקבלה"],"PLv2rnAORLiVBqAD4vvXEgWZGq29EP-zRW": ["מקרא"],"PLv2rnAORLiVCBdV8rJt7bzAdsG0liZvHc": ["תלמוד וחז\"ל","מחשבת ההלכה"],"PLv2rnAORLiVC107tC8UHXgsFHsuhxJB6A": ["מקרא","תפילה ומועדים"],"PLv2rnAORLiVChbhe8pHrgGNSK9vqfsFru": ["מקרא"],"PLv2rnAORLiVBYLzH1hs-kYvVzgsKECfv3": ["מקרא","היסטוריה יהודית"],"PLv2rnAORLiVAJ-MC_SF_RJWX8jKUnLbhj": ["מקרא"],"PLv2rnAORLiVA9v34JTSXcDwDOBiKxC7Ez": ["מקרא"],"PLv2rnAORLiVB1onZxDqqMp6A-aHtlooHi": ["הגות יהודית"],"PLv2rnAORLiVAEQrDByiI83r5ULlhMk5CA": ["מקרא"],"PLv2rnAORLiVC1ynZWph5uvUXlW0sNW8TR": ["תלמוד וחז\"ל"],"PLv2rnAORLiVB_btbUnsMyjbUCGgCgX4-8": ["תלמוד וחז\"ל"],"PLv2rnAORLiVBtTaoKzEjR8HZdpTXBKfDJ": ["תפילה ומועדים"],"PLv2rnAORLiVA0UKGiJB2LLRvWpCRAzy5q": ["תלמוד וחז\"ל"],"PLv2rnAORLiVAKYVja6pur2fc2glKVwCAO": ["מקרא"],"PLv2rnAORLiVC0PArBClv4N3kitlvME6kk": ["מחשבת ההלכה"],"PLv2rnAORLiVCc7YI9ntAcpDTzCmPpc5Bu": ["מקרא"],"PLv2rnAORLiVCVO6IpvG2oXy7N8B_ojFoq": ["תלמוד וחז\"ל"],"PLv2rnAORLiVB8pXASjEYvYCqwvmYwTaU5": ["מחשבת ההלכה"],"PLv2rnAORLiVAwwuO4n2n1_wKHuibHv7lU": ["מקרא"],"PLv2rnAORLiVAGR6h60lWS-7Eq9j1tJlWx": ["מקרא"],"PLv2rnAORLiVCRqjQvpKmqevQRf9NrI8V6": ["תלמוד וחז\"ל","הגות יהודית"],"PLv2rnAORLiVC9b0PeMdpOgrF3MQ0f7bNu": ["תלמוד וחז\"ל"],"PLv2rnAORLiVDuOkIyy9m6PNsVhu1k_Btc": ["חסידות וקבלה"],"PLv2rnAORLiVAJx0Wsh6rGe6E3t_4JUwuK": ["תלמוד וחז\"ל","מחשבת ההלכה"],"PLv2rnAORLiVBD2BvYv-WXg53DMRB8h5Ns": ["מקרא"]}

def topic_of(pid, series, titles):
    """One topic per series: site topic (>=0.6 match) if known, else playlist title, else majority vote of video titles."""
    st = SITE_TOPICS.get(pid)
    s = plain(series)
    title_topic = next((name for name, rx in TOPIC_RX if re.search(rx, s)), None)
    if st:
        if len(st) == 1: return st[0]
        if title_topic in st: return title_topic
        return st[0]
    if title_topic: return title_topic
    votes = {}
    for t in titles:
        tp = plain(t)
        for name, rx in TOPIC_RX:
            if re.search(rx, tp): votes[name] = votes.get(name, 0) + 1; break
    if votes: return max(sorted(votes), key=votes.get)
    return "הגות יהודית"

DATE_RX = re.compile(r"(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?!\d)")
def date_of(t):
    for m in DATE_RX.finditer(t or ""):
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100: y += 2000
        if 1 <= d <= 31 and 1 <= mo <= 12 and 2005 <= y <= 2035:
            try:
                import datetime; return datetime.date(y, mo, d).isoformat()
            except ValueError: continue
    return None

def clean_series(t):
    s = re.sub(r"\s+", " ", t or "").strip()
    s = re.sub(r"^סדר בוקר:\s*", "", s)
    return s

def other_yt():
    ids = set()
    for f in glob.glob(os.path.join(ROOT, "data", "sources", "*.json")):
        if "bac" in os.path.basename(f): continue
        try: d = json.load(open(f, encoding="utf-8"))
        except Exception: continue
        for r in (d.get("shiurim") or {}).values():
            if r.get("youtube"): ids.add(r["youtube"])
            for a in r.get("ytAlt") or []: ids.add(a)
    return ids

def node(*parts):
    return [{"id": "bac:" + "/".join(parts[:i + 1]), "title": p} for i, p in enumerate(parts)]

def main():
    offline = "--offline" in sys.argv
    pls = load_playlists(offline)
    OTHER = other_yt()
    chan = {}
    for fn in ("videos.json", "streams.json"):
        f = os.path.join(CACHE, fn)
        if not offline:
            d = ytdlp(f"https://www.youtube.com/channel/{CH}/" + fn.split(".")[0])
            if d and d.get("entries"): json.dump(d, open(f, "w"), ensure_ascii=False)
        if os.path.exists(f):
            for e in json.load(open(f, encoding="utf-8")).get("entries") or []: chan[e["id"]] = e
    chosen, rejected = [], {}
    for d in pls:
        ok, why = playlist_ok(d)
        if ok: chosen.append(d)
        else: rejected[why] = rejected.get(why, 0) + 1
    # video -> candidate series playlists
    member = {}
    for d in chosen:
        for e in d.get("entries") or []:
            if e.get("id"): member.setdefault(e["id"], []).append((d, e))
    S, sk = {}, {}
    def skip(k): sk[k] = sk.get(k, 0) + 1
    kept = []   # (vid, playlist, title, duration)
    for vid, lst in member.items():
        # prefer the playlist whose name appears in the title, then the most specific (smallest) playlist
        e0 = lst[0][1]
        t = e0.get("title") or (chan.get(vid) or {}).get("title") or ""
        best = sorted(lst, key=lambda de: (0 if clean_series(de[0].get("title")).split(":")[0].split("|")[0].strip()[:12] in t else 1,
                                           len(de[0].get("entries") or [])))[0]
        d, e = best
        dur = e.get("duration") or (chan.get(vid) or {}).get("duration") or 0
        if "/shorts/" in (e.get("url") or ""): skip("shorts"); continue
        if not dur or dur < MIN_DUR: skip("short"); continue
        if not hebrew_ok(t): skip("non-hebrew"); continue
        if VID_EXCL.search(plain(t)): skip("excluded-title"); continue
        if vid in OTHER: skip("already-in-app"); continue
        kept.append((vid, d, t, dur))
    # one topic per series (playlist): site topic, else playlist title, else majority vote over the series' videos
    by_pl = {}
    for vid, d, t, dur in kept: by_pl.setdefault(d["id"], []).append(t)
    pl_topic = {pid: topic_of(pid, clean_series(next(d for v, d, t, du in kept if d["id"] == pid).get("title")), ts)
                for pid, ts in by_pl.items()}
    # playlists that share a cleaned series name share one topic (largest playlist decides)
    name_topic = {}
    for pid in sorted(by_pl, key=lambda p: -len(by_pl[p])):
        nm = clean_series(next(d for v, d, t, du in kept if d["id"] == pid).get("title"))
        name_topic.setdefault(nm, pl_topic[pid])
    for vid, d, t, dur in kept:
        series = clean_series(d.get("title"))
        topic = name_topic[series]
        uid = f"yt-bac:{vid}"
        S[uid] = {"uid": uid, "source": "youtube-bac", "sourceId": vid, "rav": "bac", "title": t, "excerpt": "", "tags": [],
                  "duration": dur, "path": node(topic, series), "date": date_of(t), "audio": [],
                  "pageUrl": f"https://www.youtube.com/watch?v={vid}", "youtube": vid}
    save_json(os.path.join(ROOT, "data", "sources", "youtube-bac.json"),
              {"source": {"id": "youtube-bac", "name": "בית אבי חי – יוטיוב", "site": f"https://www.youtube.com/channel/{CH}", "rav": "bac"}, "shiurim": S})
    print("bac:", len(S), "shiurim from", len(chosen), "playlists; skipped videos", sk, "; rejected playlists", rejected)
    if "--list" in sys.argv:
        for d in sorted(chosen, key=lambda d: d.get("title") or ""):
            print("  +", d["id"], len(d.get("entries") or []), d.get("title"))

if __name__ == "__main__":
    main()
