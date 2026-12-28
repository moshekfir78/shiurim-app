#!/usr/bin/env python3
"""Eight Jewish-study institutions (YouTube), modeled on importers/bac.py.

  hartman      מכון שלום הרטמן
  herzog       המכללה האקדמית הרצוג (+ "לימודי החוץ של מכללת הרצוג")
  hadar        מכון הדר ישראל
  nli          הספרייה הלאומית            (extra-strict Jewish-studies allowlist)
  vanleer      מכון ון ליר בירושלים       (extra-strict Jewish-studies allowlist)
  shazar       מרכז זלמן שזר
  maalegilboa  ישיבת מעלה גלבוע
  steinsaltz   מרכז שטיינזלץ

For every channel the playlists, the /videos tab and the /streams tab are listed with
yt-dlp --flat-playlist (lang=iw, so titles are the Hebrew ones). Each playlist is curated:
  series  -> its videos form a series (playlist name, verbatim)
  pool    -> umbrella / mixed playlist: its videos are judged one by one
  deny    -> not used
Videos outside the "series" playlists (loose uploads, pool playlists) are judged one by one and
grouped into a series by a title pattern, else into the institution's general series.
Standing filters: Hebrew title, >= 15 min, no Shorts, no promos / songs / kids / memorials /
interviews / podcasts, and no YouTube id already present in another data/sources/*.json.
All items get rav=<institution id>; path = [topic, series]; titles verbatim.
Writes data/sources/youtube-<institution id>.json.

Usage: institutions.py [--offline] [id ...]
  --offline : use only the cached listings (no yt-dlp)
Cache: $INST_CACHE, else /workspace/inst_cache when present, else a temp dir (never committed).
"""
import sys, os, re, json, time, subprocess, glob, unicodedata, datetime
sys.path.insert(0, os.path.dirname(__file__))
from common import save_json

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CACHE = os.environ.get("INST_CACHE") or ("/workspace/inst_cache" if os.path.isdir("/workspace/inst_cache")
                                        else os.path.join(os.environ.get("RUNNER_TEMP") or "/tmp", "inst_cache"))
MIN_DUR = 900
IDS = ["hartman", "herzog", "hadar", "nli", "vanleer", "shazar", "maalegilboa", "steinsaltz"]

HEB = re.compile(r"[\u0590-\u05FF]"); LAT = re.compile(r"[A-Za-z]")
NIKUD = re.compile(r"[\u0591-\u05C7]")
def plain(s): return NIKUD.sub("", unicodedata.normalize("NFC", s or ""))

def hebrew_ok(t):
    h, l = len(HEB.findall(t or "")), len(LAT.findall(t or ""))
    return h > 0 and not (l >= 3 and h * 2 < l)

def rx(parts): return re.compile("|".join(parts), re.I)

# ---------------------------------------------------------------- shared video exclusions
COMMON_EXCL = rx([
    r"טיזר", r"פרומו", r"טריילר", r"trailer", r"teaser", r"promo", r"shorts", r"קדימון",
    r"ראיון", r"ריאיון", r"מראיין", r"מראיינת", r"מתראיין", r"מתראיינת", r"בראיון", r"באולפן", r"interview",
    r"פודקאסט", r"הסכת", r"podcast",
    r"הופעה", r"קונצרט", r"מופע", r"קליפ", r"בהופעה",
    r"לילדים", r"לילדות", r"ילדים:", r"הצגה ל",
    r"הספד", r"הלוויה", r"לעילוי", r"לע\"נ",
    r"טקס ", r"^טקס", r"טקס הסמכה", r"טקס סיום", r"טקס חלוקת", r"טקס הנחת", r"טקס הענקת",
    r"דברי פתיחה", r"דברי ברכה", r"דברי פתחה", r"ברכות ודברי", r"דברי הקדמה",
    r"פרסומת", r"התרמה", r"דינר", r"גאלה", r"gala", r"בדיקת השידור", r"הצצה ל",
    r"סרטון הדרכה", r"סרטוני הדרכה", r"הדרכה על", r"הדרכה פדגוגית", r"מדריך ל",
    r"סטודנטים מספרים", r"סטודנטיות מספרות", r"סרט תדמית", r"סרטי תדמית",
])

# ---------------------------------------------------------------- topics (same set as bac.py)
TOPIC_RX = [
    ("פרשת שבוע", r"פרשת השבוע|פרשת שבוע|פרשיות השבוע|פרשת [א-ת]|הפטר"),
    ("חסידות וקבלה", r"קבלה|קבלת ה|זוהר|חסיד|בעש\"ט|הבעל שם טוב|ברסלב|נחמן|מקובל|מיסטי|תורת הסוד|תורת הנסתר|אדמו\"ר|חב\"ד|שטיינזלץ|דרך מצוותיך|דרך מצותיך|בונה ירושלים|הבעל שם"),
    ("תפילה ומועדים", r"תפיל|סידור|פיוט|קינה|קינות|סליח|מועד|חג|חגים|חנוכה|פורים|פסח|שבועות|סוכות|ראש השנה|יום הכיפורים|כיפור|תשעה באב|בין המצרים|אלול|שופר|הגדה|הגדות|שבת"),
    ("מחשבת ההלכה", r"הלכ|מצוות|מצוה|מצות|משפט עברי|איסור|דיני|שולחן ערוך"),
    ("תלמוד וחז\"ל", r"תלמוד|חז\"ל|מדרש|משנה|אגד|תוספתא|אמורא|חכמים|חכמי|מסכת|בבלי|ירושלמי|סוגיא|סוגיה|דף יומי|גמרא|רבני|י\.ע\.ל"),
    ("מקרא", r"מקרא|תנ\"ך|תנך|בראשית|שמות|ויקרא|במדבר|דברים|יהושע|שופטים|שמואל|מלכים|ישעיה|ירמיה|יחזקאל|נביא|נבוא|תהילים|תהלים|מזמור|איוב|משלי|קהלת|רות|אסתר|יונה|איכה|דניאל|עזרא|נחמיה|דברי הימים|מגיל|שיר השירים|פרשנ"),
    ("היסטוריה יהודית", r"היסטורי|תולדות|בית שני|ימי הביניים|חשמונא|מרד|קהיל|גניז|כתב יד|כתבי יד|כתבי-יד|גנאלוג|ארכיון|שואה|אנטישמיות|ספרד|אשכנז|תימן|מרוקו|בגדאד|גטו|אינקוויזיציה|ציונ|הרצל|ירושלים|ארץ ישראל|עלייה|גלות|תפוצ"),
    ("הגות יהודית", r"הגות|פילוסופ|מחשב|רמב\"ם|מורה [נה]בוכים|כוזרי|שפינוזה|ליבוביץ|השל|הרב קוק|אמונה|תיאולוג|מוסר|תשובה|בובר|רוזנצוויג|לוינס|זהות|יהדות|יהודית|יהודי"),
]
def topic_of(series, titles, default="הגות יהודית"):
    s = plain(series)
    t = next((name for name, r in TOPIC_RX if re.search(r, s)), None)
    if t: return t
    votes = {}
    for x in titles:
        xp = plain(x)
        for name, r in TOPIC_RX:
            if re.search(r, xp): votes[name] = votes.get(name, 0) + 1; break
    if votes: return max(sorted(votes), key=votes.get)
    return default

DATE_RX = re.compile(r"(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})(?!\d)")
def date_of(t):
    for m in DATE_RX.finditer(t or ""):
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100: y += 2000
        if 1 <= d <= 31 and 1 <= mo <= 12 and 2005 <= y <= 2035:
            try: return datetime.date(y, mo, d).isoformat()
            except ValueError: continue
    return None

def clean_series(t): return re.sub(r"\s+", " ", t or "").strip()

# ---------------------------------------------------------------- institution configs
# playlists: id -> ("series", series_name or None) | ("pool", None) | ("deny", None)
# loose: how to treat videos that are not in a "series" playlist:
#   None                       -> drop
#   {"deny": rx, "need": rx or None, "groups": [(rx, series)], "default": series or None}
S, P, D = "series", "pool", "deny"

CONF = {
 "hartman": {
   "name": "מכון שלום הרטמן", "channels": ["UC9CQ03vzTtt9v9GsFqVbssg"],
   "playlists": {
     "PLLy2_y605tofAm-12_SuaG6dFUVCPWUHo": (S, None),   # שלוש שאלות על היהדות שלנו
     "PLLy2_y605tocAuaXMlWWQ2OkYv4sY0ZU2": (S, None),   # עת לרפוא, מגילת איכה
     "PLLy2_y605tocFBurn0ys9yQ2j6wydOs-7": (S, None),   # חמש על חמש - פרקים חתרניים במקרא
     "PLLy2_y605toe04GIgAeQdUM1zugSD0HsB": (S, None),   # קורס: גיור וזהות יהודית
     "PLLy2_y605tocRQUC1U0u3vppdo26X66_W": (P, None),   # שיעורים וערבי עיון בהרטמן (mixed)
     "PLLy2_y605toe1WAsoeqawoptbMBzlOgep": (P, None),   # Jewish mysticism scholars (mixed languages)
   },
   "loose": {
     "deny": rx([r"כנס", r"מושב", r"מליאת", r"מליאה", r"פאנל", r"טקס", r"הסמכה", r"התכנסות", r"מרחב נשימה",
                 r"והרוח תקום", r"נלחמים על הרוח", r"תוכנית בארי", r"תכנית בארי", r"השקת", r"השקה", r"יום האישה",
                 r"חידון", r"ליווי רוחני", r"שאלון הרוחני", r"מתמודדי נפש", r"אובדנות", r"מוזיקלי", r"דברי שיר",
                 r"עדות", r"בין שמים וארץ", r"ליברמן", r"לפיד", r"יום השואה", r"Hevruta - end", r"סוף שנה",
                 r"אור ישראלי", r"מזור לנפש", r"שברים של תקווה", r"אחריה!", r"הפרט והאומה", r"החטופים",
                 r"ליברליזם", r"בחירות", r"הולכות בחצות", r"גם כן תרבות", r"סוכן תרבות", r"ספרים רבותיי",
                 r"למען השם - פרק", r"אהוד בנאי", r"משוחחת", r"משוחח", r"בין-דתי", r"בין דתי"]),
     "need": rx([r"שיעור", r"עיון", r"לימוד", r"הרצאה", r"קורס", r"מקרא", r"תנ\"ך", r"תלמוד", r"משנה", r"מדרש",
                 r"חז\"ל", r"רמב\"ם", r"זוהר", r"קבלה", r"חסיד", r"רבי נחמן", r"הגות", r"פרש", r"מגילת", r"פרשת",
                 r"עשרת הדברות", r"תשובה", r"איכה", r"אלוהים", r"תורה", r"ספר שמות", r"אגדה", r"פילוסופ", r"אמונה",
                 r"שבועות", r"ט' באב", r"ט״ באב", r"ט באב"]),
     "groups": [
       (rx([r"מהפכת התשובה"]), "מהפכת התשובה"),
       (rx([r"עת לרפוא"]), "עת לרפוא, ממשבר לצמחיה במגילת איכה"),
       (rx([r"קיצור תולדות האלוהים"]), "קיצור תולדות האלוהים"),
       (rx([r"חופש, מחשבה"]), "חופש, מחשבה"),
       (rx([r"חרות על הלוחות"]), "חרות על הלוחות - עיון מחודש בעשרת הדברות"),
     ],
     "default": "שיעורים וערבי עיון",
   },
 },
 "herzog": {
   "name": "המכללה האקדמית הרצוג", "channels": ["UC9xQ2LuOWT__uWZ80YPVjEQ", "UCJcSJDcjNjoiE3kGbAMfosw"],
   "playlists": {
     "PLzsXFkiSmxdqTr6bFyEC0xIbwUlyNBUYX": (S, None),   # ימי העיון בתנ"ך - שיעורים
     "PL48D9298945AE0E0E": (S, None),                  # שיעורים שמע מימי עיון בתנ"ך
     "PLzsXFkiSmxdrao4ULWylf7YzoSMurbN8t": (S, None),   # מסכת מקראות
     "PLzsXFkiSmxdqeYQyxnBhQTL7P-xSqlcnc": (S, None),   # מסכת מקראות - משפטים
     "PLzsXFkiSmxdr97rQ_cdWFGBzTgp48Um2v": (S, None),   # מגילת רות - ד"ר יעל ציגלר
     "PLAB5D4E06A8BD50D3": (S, None),                  # חנן פורת על פרשיות השבוע
     "PLzsXFkiSmxdqxSbKgILDv6hEOYrafSl57": (S, None),   # סרטוני תנ"ך
     "PLAoSPL2-c9WE": (S, None),                       # תורה על השולחן
     "PLzsXFkiSmxdrmypRUWXJmkI1hxuw90CxH": (S, None),   # כנס שבת בעידן החכם
     "PLzsXFkiSmxdo_xMvd1Q_Ugt9dlhZ51wLd": (S, None),   # אבולוציה, אמונה ומה שביניהם
     "PLzsXFkiSmxdrV51FucxnvOAQmjECBnGzO": (S, None),   # כנס מדרש חכמים
     "PLzsXFkiSmxdrGrxV6cq5HNPCrglVF-Cp_": (S, None),   # כנס תלמודם של גאונים
     "PLzsXFkiSmxdqObeGTXEFnKNqL6uuBMEKa": (S, None),   # בתי הכנסת ביהודה
     "PLzsXFkiSmxdp7CrVthqkBEXDE5b4EO2vm": (P, None),   # כנס עין לציון צופיה
     "PLzsXFkiSmxdrjfPsLRqMXu08tJrJAa-3h": (P, None),   # אירועים וכנסים
   },
   "loose": {
     "deny": rx([r"טקס", r"קורצ'אק", r"קורצ'רק", r"מדעי המחשב", r"תאי הגזע", r"פודקאסט", r"צו השעה", r"אזרחות",
                 r"דברי פתיחה", r"מליאה", r"חמ\"ד", r"ל\"ג בעומר$", r"הושענא רבה$", r"שו\"ת", r"שאלות ותשובות",
                 r"תשובות לשאלות", r"ספרי תורה", r"מעשה בראשית$", r"ללמוד וללמד", r"מראיין", r"משוחח", r"יוני משוחח",
                 r"80 לרב יואל בן נון", r"אזכרה", r"הסבר על אתר", r"הגותו החינוכית", r"שמיטת חובות בעולם המודרני -מר",
                 r"עריצות הרוב$", r"האם החקיקות", r"התוועדות", r"כנס רשב\"י", r"מלמדים במה", r"לפני שהמסך עלה",
                 r"דילמות חינוכיות", r"כתיבה יוצרת", r"טוב שאת ליבנו", r"הרצאת הרבנית מרים עמיטל הנושא שיח חינוכי",
                 r"יום הזיכרון", r"ספרני נדירים", r"ערב לכבוד הרב ליכטנשטיין",
                 r"שוסהיים", r"מארח את", r"פרק \d+", r"מורים", r"מורה ", r"המורה", r"הוראה", r"מתמחה", r"כיתה",
                 r"הורים", r"חינוך", r"מחנך", r"100 שנה למכללה", r"כנס 100", r"השקת", r"השקה", r"כנס השפה העברית",
                 r"יום השואה", r"דברי סיום", r"סובלנות", r"משאל עם", r"זהות אזרחית", r"קטגוריזציה", r"מיעוט ורוב",
                 r"דידקטי", r"storytelling", r"התחדשות אביבית", r"מנפלאות המוח", r"הרבנית אסתי רוזנברג$",
                 r"אסירי", r"בהיכלה של עיר"]),
     "need": rx([r"הרב", r"רב ", r"שיעור", r"עיון", r"פרש", r"תנ\"ך", r"מקרא", r"פרשת", r"פרק", r"ספר ", r"מגיל",
                 r"ד''ר", r'ד"ר', r"דר ", r"פרופ", r"משנה", r"תלמוד", r"הלכ", r"אגדה", r"מדרש", r"נביא", r"תהלים",
                 r"משלי", r"איוב", r"רות", r"אסתר", r"קהלת", r"שיר השירים", r"בראשית", r"שמות", r"ויקרא", r"במדבר",
                 r"דברים", r"יהושע", r"שופטים", r"שמואל", r"מלכים", r"ישעיה", r"ירמיה", r"יחזקאל", r"דוד", r"משה",
                 r"אברהם", r"יעקב", r"יוסף", r"שמשון", r"ארץ ישראל", r"ירושלים", r"ציון", r"שמיטה", r"תורה", r"הפטר"]),
     "groups": [
       (rx([r"משלי"]), "משלי"),
       (rx([r"שיר השירים"]), "שיר השירים"),
       (rx([r"תהלים|תהילים|מזמור"]), "תהלים"),
       (rx([r"מגילת רות|רות פרק"]), "מגילת רות"),
       (rx([r"מסכת מקראות|פרשת משפטים שיעור"]), "מסכת מקראות"),
       (rx([r"קהילות לומדות"]), "קהילות לומדות"),
       (rx([r"שמיטה|שביעית"]), "שמיטה"),
       (rx([r"בסולה|צלייניות|מפות|מפה|דרכים|מסעות"]), "ארץ ישראל במקורות ובמפות"),
     ],
     "default": "שיעורים והרצאות",
   },
 },
 "hadar": {
   "name": "מכון הדר ישראל", "channels": ["UC7fuxcogv7d7IJh0fuDx2xg"],
   "playlists": {
     "PLmLY-SPGzajIl93c4SZ85NGLpLgIH5CDK": (S, None),   # הסוד | הר׳ מישאל ציון
   },
   "loose": {
     "deny": rx([r"מפגש למובילי קהילות", r"בשותף", r"שו\"תקציב", r"Days Will Speak", r"מדריך"]),
     "need": None,
     "groups": [
       (rx([r"אם לעת כזאת|אִם־לְעֵת"]), "אם לעת כזאת"),
       (rx([r"אלול"]), "אלול בהדר"),
       (rx([r"דין וחשבון"]), "אלול בהדר"),
     ],
     "default": "שיעורים ומפגשי לימוד",
   },
 },
 "nli": {
   "name": "הספרייה הלאומית", "channels": ["UCYrBUZLONlxm4PMF0_NQfNg"],
   "strict": True,
   "playlists": {
     "PLwVb3w40WCbzkgelqbKex0W5zI0FwdAwz": (S, None),   # ימי תנ"ך 2019
     "PLwVb3w40WCbwlPKiBfWyBDGxjc9Q_XrZd": (S, None),   # ימי תנ"ך
     "PLwVb3w40WCbwz2pQ_FeImDTj90zuSBrqz": (S, None),   # נפגשים בבבלי - סדרת תלמוד
     "PLwVb3w40WCbyfxDLPl06iph9r_2zgZJVN": (S, None),   # ראשית חקר הקבלה בירושלים
     "PLwVb3w40WCbxur5So_taF76wlE8X3QS8w": (S, None),   # גניזה מימים רחוקים
     "PLwVb3w40WCbxQES9mJhVXDHIkLXRAuSBj": (S, None),   # המקורות הערביים של הפילוסופיה (היהודית)
     "PLwVb3w40WCbyv4Z2ZFbPRpiYZ8dzMm5n_": (S, None),   # 120 שנה לגרשם שלום
     "PLA604D69550FB4A3F": (S, None),                  # מכתב גלוי מחכמי ירושלים
     "PL5763162481013EAC": (S, None),                  # 100 שנה להולדת אפרים אלימלך אורבך
     "PLwVb3w40WCbzXRAP2Xv8fC-MudDBRAGbp": (S, None),   # גנאלוגיה רבנית
     "PLwVb3w40WCbxxE2XYbwRL7JIMU_Ia6gVh": (S, None),   # גנאלוגיה רבנית
     "PLwVb3w40WCbxm5Jqro53M3WI-KkDgcyPf": (S, None),   # יהדות אפגניסטן
     "PLwVb3w40WCbw33c1Nj57SUWL33K54ZXdQ": (S, None),   # יהדות אפגניסטן
     "PLwVb3w40WCbzoR2zKI3akK1RdldHyXLc9": (S, None),   # מגורשי ספרד
     "PLwVb3w40WCbyeUS6TMLXH8Qhrp6Kykge7": (P, None),   # אולם קריאה - אירועי תרבות (mixed)
   },
   "loose": {
     "deny": rx([r"קונצרט", r"מופע", r"שירים", r"שירה", r"משורר", r"סופר", r"סופרים", r"ספרות", r"עמיחי", r"אלתרמן",
                 r"גולדברג", r"עגנון", r"קפקא", r"ברוד", r"ברודסקי", r"עוז\b", r"זמר", r"חזנות", r"מרקידה", r"גרוב",
                 r"מאגר", r"הדרכה", r"מקטלגים", r"ספרנים", r"ספריות", r"ביבליוגרפי", r"RDA", r"ארכיוני סרטים",
                 r"טקס", r"אבן הפינה", r"אבן פינה", r"בר מצווה", r"מלחמה:", r"מספרים מלחמה", r"7 באוקטובר",
                 r"אסלאם", r"רמדאן", r"ערבית", r"מוזיאון", r"הרמיטאז", r"שימור", r"דיגיטציה", r"עיתון", r"עיתונות",
                 r"תערוכה", r"גלריה", r"אמנות", r"עיצוב", r"תיאטרון", r"קולנוע", r"סרט", r"ילדים", r"נוער",
                 r"יום האשה", r"יום האישה", r"מחווה", r"זיכרון לר", r"לזכר", r"לזכרו", r"לזכרה", r"זיכרון",
                 r"קוטנר", r"שיחה עם", r"משוחח", r"בשיחה", r"דיפלומטיה", r"יום השואה",
                 r"מרגלים", r"חדר קריאה", r"אבן סינא", r"אפיפיור", r"הוותיקן", r"פיש אנד", r"יהלומים", r"קנסיונרו",
                 r"רומנסירו", r"הצלילים", r"הכתר והיהודים", r'ארה"ב', r"הגנרלים", r"המוזיקה", r"דאלי", r"שאגאל",
                 r"ברוקהאוס", r"השדכנים", r"הזז", r"ספרות פוגשת"]),
     "need": rx([r"תנ\"ך", r"מקרא", r"תלמוד", r"משנה", r"חז\"ל", r"מדרש", r"אגדה", r"קבלה", r"זוהר", r"חסיד", r"חב\"ד",
                 r"הגות", r"פילוסופיה יהודית", r"רמב\"ם", r"רש\"י", r"הלכה", r"ההלכה", r"פיוט", r"תפיל", r"הגד",
                 r"מגילת", r"מגילות", r"כתב יד", r"כתבי יד", r"כתבי-יד", r"גניז", r"יהדות", r"יהודי", r"יהודית",
                 r"יהודים", r"קומראן", r"גרשם שלום", r"ליבוביץ", r"פרשנ", r"רבני", r"חכמי", r"ביתא ישראל",
                 r"אינקוויזיציה", r"גליציה", r"ספרד", r"פנקס", r"קהיל"]),
     "groups": [
       (rx([r"לא קם כמשה|הרמב\"ם"]), "לא קם כמשה: כנס הרמב\"ם"),
       (rx([r"ימי תנ\"ך"]), "ימי תנ\"ך בספרייה הלאומית"),
       (rx([r"נפגשים בבבלי"]), "נפגשים בבבלי - סדרת תלמוד"),
       (rx([r"לומדים בצהר"]), "לומדים בצהריים"),
       (rx([r"פנקס פתוח"]), "פנקס פתוח: מאות שנות תיעוד עצמי של יהדות אירופה"),
       (rx([r"המאיר לארץ גליציה"]), "המאיר לארץ גליציה"),
       (rx([r"קוראן ותורה|תורה ובקוראן|תורה והקוראן"]), "קוראן ותורה במבט השוואתי"),
       (rx([r"אינטלקטואלים יהודים בארצות האסלאם|נר החכמה|נֵר הַחָכְמָה"]), "אינטלקטואלים יהודים בארצות האסלאם"),
     ],
     "default": "הרצאות וערבי עיון",
   },
 },
 "vanleer": {
   "name": "מכון ון ליר בירושלים", "channels": ["UCk_NK7ZMXm2WtlGRdDSWQMg"],
   "strict": True,
   "playlists": {
     "PLHgwT2MoGd826LqPSlL0wePFovThd8xzB": (S, None),   # מקרא מפורש
     "PLHgwT2MoGd8229H_VBclxhfhMWEc4ZLf5": (S, None),   # המקרא כמעצב עבר ועתיד
     "PLHgwT2MoGd824Fj2-D1u5eQw7S9W0Srq4": (S, None),   # פותחים שבוע תשע"ה - המודל המקראי
     "PLHgwT2MoGd804GBXUjXFLuFMzWCtYT9bR": (S, None),   # התורה והקוראן
     "PLHgwT2MoGd81ppO7qrZnMi1Gepg8420ge": (S, None),   # המשנה
     "PLHgwT2MoGd83KtZG2UB8qqHPpV-zDbrxq": (S, None),   # השיח התלמודי
     "PLC89DF7D99753568D": (S, None),                  # תלמוד תורה: לימוד, פרשנות ומחקר
     "PL97B98878A2D4B91C": (S, None),                  # עיונים בחקר הקבלה
     "PLHgwT2MoGd83S7ICZqgb0QgDNX5z0yN3D": (S, None),   # חב"ד המשיחיסטית
     "PLHgwT2MoGd83zLmPK7fwarndM3GPCRtis": (S, None),   # רוחניות יהודית והעידן החדש
     "PLHgwT2MoGd81zCcRyPTAtZVujihepKxg9": (S, None),   # מורה נבוכים
     "PLHgwT2MoGd83u1NrekKIMKHFxvwjZyZ5g": (S, None),   # שפינוזה בהגות היהודית-גרמנית
     "PLHgwT2MoGd82jmUvNRqG-4ReQpCa2JiKB": (S, None),   # בחירה חופשית: עמדה יהודית ופילוסופית
     "PLHgwT2MoGd83155Tr_CyGkvhH4TrMWPm4": (S, None),   # מחשבת ישראל והאינטלקטואל המעורב
     "PLHgwT2MoGd82sRyzxvRp8k3IeBAOsh6Bg": (S, None),   # כנס אברהם יהושע השל 2015
     "PLHgwT2MoGd828MGhGAVFf4x06MALFV1Pa": (S, None),   # כנס אברהם יהושע השל 2014
     "PLHgwT2MoGd821chAbSXHBuYEsDQT29mLK": (S, None),   # אברהם יהושע השל 23-12-2014
     "PLHgwT2MoGd80Souam8P-ZTy25CHIJBL9D": (S, None),   # הגותו של הרב ד"ר אהרן ליכטנשטיין
     "PL0B6E15B9CC31A1E2": (S, None),                  # הרב יוסף דב סולובייצ'יק
     "PL9AC7F4B6E5FEF395": (S, None),                  # החזון איש
     "PL81A9E2BE09BDC3AD": (S, None),                  # למדנות יהודית בזמננו
     "PL7EFD878CED4A7E33": (S, None),                  # פרופ' דוד הלבני
     "PLHgwT2MoGd83oZTX8ZkL75VfEhVX59dBG": (S, None),   # המוות והפילוסופיה של ההלכה
     "PL3E39B79F809AC17E": (S, None),                  # הלכה כהתרחשות
     "PL8A85EDCCF15DA409": (S, None),                  # הלכה ואידיאולוגיה
     "PLD40524A5D1F8CC52": (S, None),                  # מכתב הרבנים
     "PLC2444FC075828134": (S, None),                  # היהדות הקונסרבטיבית
     "PL5C732D4135A84B6F": (S, None),                  # היהדות הרפורמית
     "PL63A07369A7D68DAA": (S, None),                  # חקר האורתודוקסיה
     "PLHgwT2MoGd80Yu5FVtYVPg3i066q5aWdP": (S, None),   # אולטרה-אורתודוקסיה
     "PLHgwT2MoGd835wb7IAdhFMSYuZKCZ2vM_": (S, None),   # המסורתי
     "PLHgwT2MoGd81a5SeeU1wVfE8j6jzstXm9": (S, None),   # גרים ... לעם היהודי
     "PLHgwT2MoGd83U3sshqGRvK-w0d_MmUfaS": (S, None),   # גרים ... לעם היהודי
     "PLHgwT2MoGd80CAJ0s1B6TpinjVi2w4ESb": (S, None),   # יהודי בגדאד
     "PL34836FF3CF61A8D3": (S, None),                  # יהדות מרוקו
     "PLHgwT2MoGd81VikCmWmpm5C8BUTvOeeAS": (S, None),   # יהודים והאימפריות
     "PLHgwT2MoGd80aDw51jDOyJe7Ygnju_iaF": (S, None),   # קריית יואל, עיירה חסידית
     "PLHgwT2MoGd82KxSd4IlFseY5cTrPvaNYk": (S, None),   # מציאת מצרים
     "PLHgwT2MoGd80YSorDdhD0RuqACfOKDuqk": (S, None),   # עשור לחזרתו של הפיוט
     "PL78D0AFF5567A1B92": (S, None),                  # הפיוט כצוהר תרבותי
     "PLHgwT2MoGd80QaFdwvduc7SHjsACmenKh": (P, None),   # קדושה, דת וחילון (umbrella)
     "PLHgwT2MoGd81Y8VbeQszHJpsjiC8aR3ME": (P, None),   # החברה החרדית בישראל (umbrella)
   },
   "loose": {
     "deny": rx([r"פודקאסט", r"יריב ראוי", r"פוליטי", r"בחירות", r"פלסטינ", r"מזרח התיכון", r"מלחמה", r"שלום ישראלי",
                 r"כלכל", r"פמיניז", r"מגדר", r"אמנות", r"קולנוע", r"ספרות", r"שירה", r"מוזיק", r"חינוך", r"דמוקרט",
                 r"זכויות", r"נכבה", r"ערבים", r"החברה הערבית", r"ילדים", r"פתיחה$", r"דברי פתיחה",
                 r"באנגלית", r"משק המים", r"הביוב", r"השכלה הגבוהה", r"מבקשי המקלט", r"מבקשי מקלט", r"פליטים",
                 r"בודהיזם", r"דאע", r"יצוא נשק", r"תכנון ערים", r"עתיקות", r"חשב מסלול", r"ביו-את", r"גזע",
                 r"נתניהו", r"טראמפ", r"דו-לאומיות", r"שותפות יהודית ערבית", r"החברה הערבית", r"תורכיה",
                 r"הרפובליקה", r"מורשת עולמית", r"דיון בהשתתפות הקהל", r"דברי סיום", r"מושב", r"מגיב:",
                 r"על הבר", r"עזה", r"השלום", r"מקוטבת", r"יריד", r'להט"ב', r"הומוסקסואליות"]),
     "need": rx([r"תנ\"ך", r"מקרא", r"תלמוד", r"משנה", r"חז\"ל", r"מדרש", r"אגדה", r"קבלה", r"זוהר", r"חסיד", r"חב\"ד",
                 r"מחשבת ישראל", r"הגות יהודית", r"פילוסופיה יהודית", r"רמב\"ם", r"מורה נבוכים", r"רש\"י", r"הלכה",
                 r"פיוט", r"תפילה", r"יהדות", r"יהודית", r"יהודי", r"יהודים", r"העם היהודי", r"גרים", r"גיור",
                 r"חרדי", r"חרדים", r"אורתודוקס", r"שפינוזה", r"השל\b", r"בובר", r"לוינס", r"רוזנצוויג", r"ליבוביץ",
                 r"סולובייצ", r"הרב קוק", r"ליכטנשטיין", r"תורה", r"פרשנות", r"מסורת", r"חילון", r"חילונ", r"דתית",
                 r"קדושה", r"משיחיות", r"אמונה", r"רבנים", r"ציונות הדתית"]),
     "groups": [
       (rx([r"השל\b|אברהם יהושע השל"]), "אברהם יהושע השל"),
       (rx([r"שפינוזה"]), "שפינוזה"),
       (rx([r"חרדי|חרדים|חרדית"]), "החברה החרדית בישראל"),
       (rx([r"קבלה|זוהר|מיסטי"]), "עיונים בחקר הקבלה"),
       (rx([r"תלמוד|משנה|חז\"ל|מדרש"]), "תלמוד וחז\"ל"),
       (rx([r"מקרא|תנ\"ך"]), "מקרא"),
     ],
     "default": "הרצאות וערבי עיון ביהדות",
   },
 },
 "shazar": {
   "name": "מרכז זלמן שזר", "channels": ["UCLsYEhO4h_olmRYAOmSdQRg"],
   "playlists": {
     "PL_Iu355cXLXs8sUEgm7GwUlOt48jgbXNH": (S, None),   # ערבי השקה לספרי מרכז שזר
     "PL_Iu355cXLXsML_H8_vFg-9tRqdC4yupX": (S, None),   # אוצרות - היסטוריה במכתבים
     "PL_Iu355cXLXtVPjfoPso1RNhNLxzKFRmg": (S, None),   # תקווה באב - תשעה באב
     "PL_Iu355cXLXsWw79_S8ELe669kxoPrN6W": (S, None),   # כנס יצחק טברסקי
   },
   "loose": {
     "deny": rx([r"טקס", r"פרס שזר", r"פרסי", r"הזוכים", r"פאנל", r"ערב חשיפה", r"שבעים שנה למדינה"]),
     "need": None,
     "groups": [
       (rx([r"הרצאת ראש חודש|ראש חודש"]), "הרצאות ראש חודש"),
       (rx([r"השקה|השקת"]), "ערבי השקה לספרי מרכז שזר"),
       (rx([r"אוצרות"]), "אוצרות - היסטוריה במכתבים"),
       (rx([r"שואה|גטו"]), "חקר השואה"),
     ],
     "default": "הרצאות וערבי עיון",
   },
 },
 "maalegilboa": {
   "name": "ישיבת מעלה גלבוע", "channels": ["UC7QYhUcJ3k7F7_g3BbdRm5A"],
   "playlists": {
     "PLLWmeOtJVdFIhbUr2fnUneAtQyrQsHh3g": (S, None),   # שיעורים כלליים
     "PLLWmeOtJVdFJ3vq_YlPXaYkeE7FU6PekX": (S, None),   # שיעורי ישיבת מעלה גלבוע
     "PLLla8h_89R6w": (S, None),                       # שיעורים שונים
     "PLHpuMaK2Artk": (S, None),                       # ספר שמואל | חכם חזי כהן
     "PLL1-_DzgaEFk": (S, None),                       # סוגיות אקטואליות בהלכה
     "PLF2OOGTjbEnY": (S, None),                       # שיחות הרב שמואל
     "PLHfNlYloRQxo": (S, None),                       # שיחות מבית המדרש
     "PLLWmeOtJVdFL4MFh-T5Wt0z97p1GkDEM1": (S, None),   # שיחות אחרי מלחמה
     "PLLWmeOtJVdFJSmNtBJ2l9kyBCEDSmdfOD": (S, None),   # סיפורי משה
     "PLLWmeOtJVdFLHQINWlbbt1o57nxHrj0f1": (S, None),   # שיחה מן ההר
     "PLLWmeOtJVdFI73f9gVWTvwnVIl6EQ_qlQ": (S, None),   # פרשת השבוע והפטרה
     "PLLWmeOtJVdFIBWmK3L5_9kfS1RZhOqvs8": (S, None),   # פרשת השבוע עם חכם ד"ר חזי כהן
     "PLLWmeOtJVdFLIEuD9o2Nlgn-OF-j7BaHx": (S, None),   # סיפור מההפטרה
     "PLLWmeOtJVdFIfVygJvK34H6CFE_KFjqNZ": (S, None),   # תולדות חכמינו
     "PLLWmeOtJVdFIzacE2LAMfR5sgAmu5uwFU": (S, None),   # עיון מהבית | סוגיות שליחות
     "PLLWmeOtJVdFKGFFrUjyNhvrJsdJsqMOYd": (S, None),   # שיעורי הרב יהודה גלעד
     "PLLWmeOtJVdFIyqPazDYUh9whpu20hwk5p": (S, None),   # שיעורי הרב דוד ביגמן
     "PLLWmeOtJVdFIxCfX2-E3ZB40cT6qTf6ro": (S, None),   # יום עיון מדרש ואגדה
     "PLLWmeOtJVdFIqGHugpGhHXSDUv9f-B9sy": (S, None),   # יום עיון לזכר מורדי שטיין (study day)
     "PLLWmeOtJVdFKeNHvaqzoWTC_8IUHkI0-_": (P, None),   # שיחות לפני סליחות
     "PLLWmeOtJVdFIyCqKULEsuShb2tt7da4vT": (P, None),   # ימים נוראים
     "PLLWmeOtJVdFJH9EzKjlZENSpZdJl5GH4Z": (P, None),   # בין המצרים
     "PLLWmeOtJVdFIu7Suqu0gu-ftxRszRgtA_": (P, None),   # חנוכה
     "PLLWmeOtJVdFLsMSCRCykJhk7JRHYEqYNG": (P, None),   # פסח
     "PLLWmeOtJVdFJgOTs08XG8No3Si1bK0Spd": (P, None),   # פורים
     "PLLWmeOtJVdFK2Xd1yomIhfaswlF1u-szZ": (P, None),   # המועדים הלאומיים
     "PLLWmeOtJVdFKu1NXpEBq3rPU_FvqQDMWV": (P, None),   # פאנלים
     "PLLWmeOtJVdFJNU9Fit1xwNv-N3Af3q8u4": (P, None),   # השקה שערי חיים
     "PLLWmeOtJVdFKaXE7cZRiBbeEJAqx9AVRJ": (P, None),   # השקה גישת התמורות
     "PLLWmeOtJVdFJffYZJFZxb897pT712XuLA": (P, None),   # השקה תורה מן ההר
     "PLLWmeOtJVdFIyLUG-vnVBjVXp4xgrqye-": (P, None),   # מלווה מלכה חסידות
     "PLBX2cUQihCxE": (P, None),                       # אל תחמיצו
   },
   "loose": {
     "deny": rx([r"לזכר", r"ז\"ל", r"משפחתו", r"זיכרונות", r"נופלו", r"ראיון", r"בתקשורת", r"שלושים ל"]),
     "need": None,
     "groups": [
       (rx([r"שיעור כללי"]), "שיעורים כלליים"),
       (rx([r"סיפור מההפטרה|הפטרת"]), "סיפור מההפטרה עם חכם ד\"ר חזי כהן"),
       (rx([r"בן איש חי"]), "עוד יוסף חי - מתורתו של הבן איש חי | חכם חזי כהן"),
       (rx([r"שמואל א|ספר שמואל"]), "ספר שמואל | חכם חזי כהן"),
       (rx([r"פרשת השבוע"]), "פרשת השבוע עם חכם ד\"ר חזי כהן"),
     ],
     "default": "שיעורים ושיחות",
   },
 },
 "steinsaltz": {
   "name": "מרכז שטיינזלץ", "channels": ["UCSDBcBFElMfcSTE-zel8smA"],
   "playlists": {
     "PL0qsnZ7fML_DD9Ib9qgkJZpM3TwHDt1xU": (S, None),   # סידור האדמו'ר הזקן
     "PL0qsnZ7fML_CaTOsV8vRXcMWG659zRGsi": (S, None),   # דרך מצוותיך
     "PL0qsnZ7fML_Bc0WJBbVpmu4SFlQykKE3H": (S, None),   # מאמרי אדמו'ר הזקן
     "PL0qsnZ7fML_A22oFT38kcNV7vsqiTj7jJ": (S, None),   # בונה ירושלים
     "PL0qsnZ7fML_Apb-f-j_OqSbsIq--t4qAn": (S, None),   # מסכת תענית
     "PL0qsnZ7fML_ByIZXJoBfgXprEqiIwvdmb": (S, None),   # י.ע.ל. ק.ג.מ.
     "PL0qsnZ7fML_AmAXs1n8z18naRabOS_qUW": (S, None),   # חינוך
     "PL0qsnZ7fML_AFrZ0QZjwq-f9R0We7_Mw1": (S, None),   # הסוגיא האהובה תשע"ח
     "PL0qsnZ7fML_BV9LTtOXEaTlUbcS5N4KPH": (S, None),   # תשע"ז
     "PL0qsnZ7fML_CsyBYHDcxCq7ReoEcMkwRb": (S, None),   # תשע"ו
     "PL0qsnZ7fML_Cp-UjvL8fk8jY3XmxqGiED": (S, None),   # תשע"ה
     "PL0qsnZ7fML_CS2py00d0uQ0REpSpm_rd3": (S, None),   # תשע'ד
     "PL0qsnZ7fML_D6MEfAKc3KcDPkNwL4J_4n": (S, None),   # תשע"ג
     "PL0qsnZ7fML_A1B8JC6hyNmaduhJXaHF3V": (S, None),   # תשע"ב
     "PL0qsnZ7fML_AdUdmR3qRJYRTlXS8XWtAq": (S, None),   # מילים פשוטות
     "PL0qsnZ7fML_ChvvGt5WlkynwDI_eLRB2N": (S, None),   # משנה מסביב לעולם
     "PL0qsnZ7fML_C-iPbsOLFfgYOKNVXK42w4": (P, None),   # אירועים
   },
   "loose": {
     "deny": rx([r"השלושים", r"דינר", r"הדינר", r"גאלה", r"בדיקת השידור", r"התוועדות 80", r"איך ללמוד", r"הדרכה",
                 r"מושגי יסוד", r"איך נבנה שיעור", r"^סליחות", r"^פורים תש", r"התגלות העצמי האמיתי"]),
     "need": None,
     "groups": [
       (rx([r"סידור האדמו"]), "סידור האדמו'ר הזקן"),
       (rx([r"דרך מצוותיך|דרך מצותיך"]), "דרך מצוותיך"),
       (rx([r"בונה ירושלים"]), "בונה ירושלים"),
       (rx([r"מאמרי אדמו|מאמרי האדמו"]), "מאמרי אדמו'ר הזקן"),
       (rx([r"הסוגיא האהובה|סוגיא אהובה"]), "הסוגיא האהובה"),
       (rx([r"מילים פשוטות"]), "מילים פשוטות - עם הרב מני אבן-ישראל ועו\"ד תמיר דורטל"),
       (rx([r"Bereshit|בראשית"]), "בראשית"),
     ],
     "default": "שיעורים והרצאות",
   },
 },
}

# ---------------------------------------------------------------- per-institution exclusions applied to EVERY video
# (also to videos inside curated "series" playlists, which skip the loose deny/need filters)
ALWAYS_DENY = {
 "hartman": rx([r"למען השם", r"אהוד בנאי", r"בין-דתי", r"בין דתי", r"בין-דתית", r"בין דתית"]),
 "herzog": rx([r"שוסהיים", r"לב רן", r"טקס(?!ט)", r"השקה", r"השקת", r"אזרחות", r"יום הזיכרון"]),
 "hadar": None,
 "nli": rx([r"מרגלים", r"המרגל", r"אפיפיור", r"יהלומים", r"הצלילים", r"דאלי", r"שאגאל", r"ספרות פוגשת",
            r"משוררים", r"דברי סיכום"]),
 "vanleer": rx([r"באנגלית", r"Symposium", r"משק המים", r"הביוב", r"השכלה הגבוהה", r"מבקשי מקלט", r"פליטים",
                r"בודהיזם", r"יצוא נשק", r"דברי נעילה", r"דברי סיום", r"הסרטון עלה לקישור",
                r"חילון בחברה הערבית", r"נאצר", "כלת'ום", r"מחפוז", r"תחיית מצרים", r"תרבות ולאומיות במצרים",
                r"היצירה התיאטרונית"]),
 "shazar": None,
 "maalegilboa": rx([r"ערב זיכרון", r"יום הזיכרון", r"ערב הוקרה", r"ערב לכבוד", r"דברי חתימה", r"דברי זיכרון",
                    r"יארצייט", r"והשיר\b"]),
 "steinsaltz": rx([r"^סליחות", r"^פורים", r"איך ללמוד", r"הדרכה", r"איך נבנה שיעור"]),
}
ENGLISH_LEAD = re.compile(r'^[\s"\'“”‘’«»()\[\]{}.,:;!?\-–—|]*[A-Za-z]{2,}')
def english_lead(t):
    t = t or ""
    if not ENGLISH_LEAD.match(t): return False
    lat, heb = len(LAT.findall(t)), len(HEB.findall(t))
    if lat >= 0.35 * (lat + heb): return True
    first = re.split(r"//|\|", t, 1)[0]
    return len(LAT.findall(first)) > len(HEB.findall(first))

# ---------------------------------------------------------------- fetching / cache
def ytdlp(url):
    for i in range(3):
        r = subprocess.run(["yt-dlp", "--flat-playlist", "-J", "--extractor-args", "youtube:lang=iw", url],
                           capture_output=True, text=True)
        if r.stdout.strip():
            try: return json.loads(r.stdout)
            except Exception: pass
        time.sleep(4 * (i + 1))
    return None

def load_json(f):
    try: return json.load(open(f, encoding="utf-8")) or {}
    except Exception: return {}

def ents(d): return [e for e in (d.get("entries") or []) if e and e.get("id")]

def fetch(path, url, offline):
    if not offline:
        d = ytdlp(url)
        if d and d.get("entries") is not None:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            json.dump(d, open(path, "w", encoding="utf-8"), ensure_ascii=False)
            return d
    return load_json(path)

def load_channel(inst, offline):
    """returns (videos: id->entry, shorts: set, playlists: [playlist dict with entries])"""
    vids, shorts, pls = {}, set(), []
    for ch in CONF[inst]["channels"]:
        base = os.path.join(CACHE, inst if ch == CONF[inst]["channels"][0] else inst + "ext")
        for tab in ("videos", "streams"):
            d = fetch(os.path.join(base, tab + ".json"), f"https://www.youtube.com/channel/{ch}/{tab}", offline)
            for e in ents(d): vids.setdefault(e["id"], e)
        d = fetch(os.path.join(base, "shorts.json"), f"https://www.youtube.com/channel/{ch}/shorts", offline)
        shorts |= {e["id"] for e in ents(d)}
        lst = ents(fetch(os.path.join(base, "playlists.json"), f"https://www.youtube.com/channel/{ch}/playlists", offline))
        known = CONF[inst]["playlists"]
        for e in lst:
            pid = e["id"]
            f = os.path.join(base, "playlists", pid + ".json")
            # refresh curated playlists and playlists not seen before (so new series can be reviewed)
            want = (not offline) and (pid in known or not os.path.exists(f))
            d = fetch(f, f"https://www.youtube.com/playlist?list={pid}", not want)
            if want: time.sleep(0.8)
            if d: d.setdefault("id", pid); d.setdefault("title", e.get("title")); pls.append(d)
        # curated playlists that vanished from the playlists tab: still use cached copy
        have = {p.get("id") for p in pls}
        for pid in known:
            f = os.path.join(base, "playlists", pid + ".json")
            if pid not in have and os.path.exists(f):
                d = load_json(f); d.setdefault("id", pid); pls.append(d)
    return vids, shorts, pls

def is_short(e, shorts):
    return e.get("id") in shorts or "/shorts/" in (e.get("url") or "")

def other_yt(inst):
    ids = set()
    for f in glob.glob(os.path.join(ROOT, "data", "sources", "*.json")):
        if os.path.basename(f) == f"youtube-{inst}.json": continue
        try: d = json.load(open(f, encoding="utf-8"))
        except Exception: continue
        for r in (d.get("shiurim") or {}).values():
            if r.get("youtube"): ids.add(r["youtube"])
            for a in r.get("ytAlt") or []: ids.add(a)
    return ids

def node(inst, *parts):
    return [{"id": inst + ":" + "/".join(parts[:i + 1]), "title": p} for i, p in enumerate(parts)]

SEEN_GLOBAL = set()   # dedup across the 8 institutions (same video on two of them)

def run(inst, offline):
    cfg = CONF[inst]
    vids, shorts, pls = load_channel(inst, offline)
    OTHER = other_yt(inst) | SEEN_GLOBAL
    curated = cfg["playlists"]
    # best metadata per video (prefer entries that carry duration/title)
    meta = dict(vids)
    member = {}      # vid -> list of series playlists
    pool = set()     # vids in pool playlists
    denied_only = {}
    for p in pls:
        kind = curated.get(p.get("id"), (D, None))[0]
        for e in ents(p):
            v = e["id"]
            if v not in meta or not meta[v].get("duration"): meta[v] = e
            if kind == S: member.setdefault(v, []).append(p)
            elif kind == P: pool.add(v)
            else: denied_only[v] = denied_only.get(v, True)
    kept = []   # (vid, title, duration, series)
    sk = {}
    def skip(k): sk[k] = sk.get(k, 0) + 1
    loose_cfg = cfg.get("loose")
    for v, e in meta.items():
        t = e.get("title") or (vids.get(v) or {}).get("title") or ""
        if not t or t in ("None", "[Private video]", "[Deleted video]", "[סרטון פרטי]", "[סרטון שנמחק]"): skip("unavailable"); continue
        if is_short(e, shorts) or is_short(vids.get(v) or {}, shorts): skip("short-form"); continue
        dur = e.get("duration") or (vids.get(v) or {}).get("duration") or 0
        if dur < MIN_DUR: skip("short"); continue
        if not hebrew_ok(t): skip("non-hebrew"); continue
        if COMMON_EXCL.search(plain(t)): skip("excluded-title"); continue
        ad = ALWAYS_DENY.get(inst)
        if ad and ad.search(plain(t)): skip("always-denied"); continue
        if english_lead(plain(t)): skip("english-title"); continue
        series = None
        if v in member:
            cands = member[v]
            best = sorted(cands, key=lambda p: len(p.get("entries") or []))[0]
            series = curated[best["id"]][1] or clean_series(best.get("title"))
        else:
            if not loose_cfg: skip("not-in-series"); continue
            if v not in pool and v not in vids and denied_only.get(v): skip("denied-playlist"); continue
            tp = plain(t)
            if loose_cfg.get("deny") and loose_cfg["deny"].search(tp): skip("loose-denied"); continue
            if loose_cfg.get("need") and not loose_cfg["need"].search(tp): skip("loose-not-study"); continue
            for r, name in loose_cfg.get("groups") or []:
                if r.search(tp): series = name; break
            if series is None: series = loose_cfg.get("default")
            if series is None: skip("loose-ungrouped"); continue
        if v in OTHER: skip("already-in-app"); continue
        kept.append((v, t, dur, series))
    by_series = {}
    for v, t, dur, s in kept: by_series.setdefault(s, []).append(t)
    st = {s: topic_of(s, ts, cfg.get("default_topic", "הגות יהודית")) for s, ts in by_series.items()}
    out = {}
    for v, t, dur, s in kept:
        uid = f"yt-{inst}:{v}"
        out[uid] = {"uid": uid, "source": f"youtube-{inst}", "sourceId": v, "rav": inst, "title": t, "excerpt": "", "tags": [],
                    "duration": dur, "path": node(inst, st[s], s), "date": date_of(t), "audio": [],
                    "pageUrl": f"https://www.youtube.com/watch?v={v}", "youtube": v}
        SEEN_GLOBAL.add(v)
    dst = os.path.join(ROOT, "data", "sources", f"youtube-{inst}.json")
    if not out and os.path.exists(dst):
        # listing failed (e.g. YouTube block on CI with an empty cache): keep the previous data
        print(f"{inst}: nothing kept, keeping existing {os.path.basename(dst)}"); return {}
    save_json(dst,
              {"source": {"id": f"youtube-{inst}", "name": cfg["name"] + " – יוטיוב",
                          "site": f"https://www.youtube.com/channel/{cfg['channels'][0]}", "rav": inst}, "shiurim": out})
    print(f"{inst}: {len(out)} shiurim, {len(by_series)} series, {len(set(st.values()))} topics; skipped {sk}")
    return out

def main():
    offline = "--offline" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("--")] or IDS
    for inst in only: run(inst, offline)

if __name__ == "__main__":
    main()
