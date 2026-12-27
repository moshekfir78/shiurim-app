'use strict';
/* Personal transcription: the user's own Gemini key (stored ONLY in this browser's localStorage, sent only to Google's
   Gemini API). Results are stored on the device (IndexedDB 'shiurim-ptr') and synced to the user's own Drive (sync.js,
   one file per shiur in appDataFolder). A personal transcript takes precedence over the public one. */
(() => {
const KEYK = 'gemini_key_personal', API = 'https://generativelanguage.googleapis.com';
const LABEL = 'Gemini · אישי (נשמר בדרייב שלך)';
const cleanKey = v => (String(v || '').match(/AIza[0-9A-Za-z_\-]{30,}|AQ\.[0-9A-Za-z_.\-]{20,}/) || [String(v || '').replace(/[^0-9A-Za-z_.\-]/g, '')])[0];
const key = () => cleanKey(localStorage.getItem(KEYK));
// ---------- transcript cleanup (same rules as tr_clean.py): stutters, filler sounds, needless repetition ----------
const trClean = (() => {
  const KEEP = new Set(['לך לך', 'קדוש קדוש', 'קדוש קדוש קדוש', 'צדק צדק', 'אברהם אברהם', 'משה משה', 'יעקב יעקב', 'שמואל שמואל',
    'נחמו נחמו', 'עורי עורי', 'אלי אלי', "ה' ה'", 'ה׳ ה׳', 'אבי אבי', 'בני בני', 'ארץ ארץ', 'ארץ ארץ ארץ', 'שלום שלום',
    'איש איש', 'שנים שנים', 'שניים שניים', 'שבעה שבעה', 'מעט מעט', 'לאט לאט', 'אט אט', 'מאד מאד', 'מאוד מאוד',
    'סוף סוף', 'בין בין', 'צעד צעד', 'אחד אחד', 'יום יום', 'שנה שנה', 'דור דור', 'טיפה טיפה', 'קמעא קמעא',
    'עמוק עמוק', 'עמק עמק', 'רע רע', 'הוי הוי', 'אמן אמן', 'שבוע שבוע', 'חודש חודש', 'פעם פעם', 'למעלה למעלה',
    'מטה מטה', 'יחד יחד', 'זוג זוג', 'איי איי איי', 'אוי אוי אוי', 'נורא נורא', 'המון המון', 'ממש ממש', 'הרבה הרבה',
    'אותו אותו', 'אותה אותה', 'אותם אותם', 'אותן אותן']);
  const FILLER = /^(?:א+ה+|א+מ+|ה+מ+|מ{2,}|אה+מ+|אֶה)$/, PUNCT = '.,;:!?()[]{}…–—"״«»-*', QCH = '"״«»“”';
  const STUTTER = /(?<![\p{L}\p{N}_\-־])(([א-ת])-(?:\2-)*)(?=\2[א-ת])|(?<![\p{L}\p{N}_\-־])(([א-ת]{2,4})-(?:\4-)+)(?=\4[א-ת])/gu;
  const strip = (s, ch) => { let a = 0, b = s.length; while (a < b && ch.includes(s[a])) a++; while (b > a && ch.includes(s[b - 1])) b--; return s.slice(a, b) };
  const lstrip = (s, ch) => { let a = 0; while (a < s.length && ch.includes(s[a])) a++; return s.slice(a) };
  const core = t => strip(t, PUNCT + '“”').replace(/[\u0591-\u05C7]/g, '');
  const tail = t => { const c = core(t); return c ? t.slice(t.lastIndexOf(c) + c.length) : t };
  const rstripP = s => { let b = s.length; while (b && '.,;:!?)…'.includes(s[b - 1])) b--; return s.slice(0, b) };
  const quoted = toks => { const m = []; let inq = false;
    for (const t of toks) { const start = QCH.includes(t[0] || '\0') || ['("', '(״'].includes(t.slice(0, 2));
      const end = /["״»”][.,;:!?)\]…]*$/.test(t) && core(t).length > 0 && !/[א-ת]["״][א-ת]$/.test(rstripP(t));
      if (start) inq = true; m.push(inq); if (end && inq && !(start && t.length < 2)) inq = false }
    return m };
  const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  function once(t) {
    if (!t || !t.trim()) return t;
    if (t.trimStart().startsWith('>')) return t;
    const t2 = t.replace(STUTTER, '');
    let toks = t2.split(' ').filter(x => x !== ''); let q = quoted(toks); const out = [];
    toks.forEach((tok, i) => { const c = core(tok), nxt = i + 1 < toks.length ? core(toks[i + 1]) : '', last = tok.trimEnd().slice(-1);
      if (c && FILLER.test(c) && !q[i] && !tok.includes('*') && !(last && '!?'.includes(last)) && !(c === 'אהה' && (nxt.startsWith('ה') || nxt.startsWith('אד') || nxt.startsWith('אל')))) {
        if (last && '.:'.includes(last) && out.length && !'.?!:,'.includes(out[out.length - 1].slice(-1) || '\0')) out[out.length - 1] += last;
        return }
      out.push(tok) });
    toks = out; let changed = true;
    while (changed) { changed = false;
      for (const n of [1, 2, 3, 4]) { q = quoted(toks); let i = 0; const res = [];
        while (i < toks.length) {
          const ph = toks.slice(i, i + n).map(core);
          if (ph.length === n && ph.every(Boolean) && !q.slice(i, i + 2 * n).some(Boolean) && !toks.slice(i, i + 2 * n).some(x => x.includes('*'))) {
            const inner = k => toks.slice(k, k + n - 1).every(x => tail(x) === '' && !(QCH + '([').includes(x[0]));
            let j = i + n, reps = 1; const seps = [];
            while (inner(i) && eq(toks.slice(j, j + n).map(core), ph) && inner(j) && !q.slice(j, j + n).some(Boolean) && !toks.slice(j, j + n).some(x => x.includes('*'))
                   && /^(?:[,…\-–—]*|\.\.\.)$/.test(tail(toks[j - 1])) && !(QCH + '([').includes(toks[j][0])) { seps.push(tail(toks[j - 1])); j += n; reps++ }
            const rep = k => Array(k).fill(ph).flat().join(' ');
            let ok = reps > 1 && !KEEP.has(rep(reps)) && !KEEP.has(rep(2)) && !(n === 1 && /^\d+$/.test(ph[0]));
            if (ok && n === 1 && reps === 2 && seps.some(Boolean)) ok = false;
            if (ok && n > 1 && new Set(ph).size === 1) ok = false;
            if (ok && ph[0].startsWith('ו') && i >= n) { const prev = toks.slice(i - n, i).map(core); if (eq(prev, [ph[0].slice(1), ...ph.slice(1)]) || eq(prev, ph)) ok = false }
            if (ok && n === 1 && ph[0].length === 1) ok = false;
            if (ok && n > 1) { const win = toks.slice(Math.max(0, i - n), i + n).map(core); if (ph.some(x => x.startsWith('ו') && win.includes(x.slice(1)))) ok = false }
            if (reps > 1 && !ok) { res.push(...toks.slice(i, j)); i = j; continue }
            if (ok) { const first = toks[i], last = toks.slice(j - n, j), lead = first.slice(0, first.length - lstrip(first, PUNCT).length);
              res.push(lead + lstrip(last[0], PUNCT), ...last.slice(1)); i = j; changed = true; continue }
          }
          res.push(toks[i]); i++ }
        toks = res } }
    while (toks.length && !core(toks[0]) && /^[.,;:…]+$/.test(toks[0])) toks.shift();
    toks = toks.filter((x, k) => !(k && /^[.,;:]+$/.test(x) && /[.,;:?!…]$/.test(toks[k - 1])));
    const s = toks.join(' ');
    if (s === t.trim() && t2 === t) return t;
    return s.replace(/ {2,}/g, ' ').trim();
  }
  // stray Arabic letters (Gemini drift on Hebrew speech) -> Hebrew letters; same as tr_clean.de_arabic
  const AR_ANY = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/, AR_MAP = {}, FIN = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
  Object.entries({ 'א': 'اأإآٱ', 'ב': 'ب', 'ג': 'جغگ', 'ד': 'دذ', 'ה': 'هة', 'ו': 'وؤ', 'ז': 'ز', 'ח': 'حخ', 'ט': 'طظ', 'י': 'يىئی', 'כ': 'كک', 'ל': 'ل',
    'מ': 'م', 'נ': 'ن', 'ס': 'س', 'ע': 'ع', 'פ': 'فپ', 'צ': 'صضچ', 'ק': 'ق', 'ר': 'ر', 'ש': 'ش', 'ת': 'تث' }).forEach(([h, a]) => [...a].forEach(c => AR_MAP[c] = h));
  Object.assign(AR_MAP, { 'ء': '', 'ـ': '', '،': ',', '؛': ';', '؟': '?', '٪': '%' });
  const deAr = t => !t || !AR_ANY.test(t) ? t : t.split(/(\s+)/).map(tok => { if (!AR_ANY.test(tok)) return tok;
    tok = [...tok].map(c => c >= '\uFB50' && c <= '\uFEFF' ? c.normalize('NFKC') : c).join('').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
    tok = [...tok].map(c => c in AR_MAP ? AR_MAP[c] : c).join('').replace(new RegExp(AR_ANY.source, 'g'), '');
    return tok.replace(/([כמנפצ])(?=[^א-ת\u0591-\u05C7]*$)/, (m, c) => FIN[c]) }).join('').replace(/ {2,}/g, ' ');
  const text = t => { t = deAr(t); for (let k = 0; k < 4; k++) { const c = once(t); if (c === t) return t; t = c } return t };
  const segs = a => { const o = (a || []).map(g => ({ ...g, t: text(g.t || '') })); const f = o.filter(g => (g.t || '').trim()); return f.length ? f : o };
  return { text, segs };
})();
// ---------- IndexedDB ----------
const db = () => new Promise((ok, no) => { const r = indexedDB.open('shiurim-ptr', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('ptr', { keyPath: 'uid' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) });
const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('ptr', mode); const q = f(t.objectStore('ptr')); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error) }) };
const get = uid => tx('readonly', st => st.get(uid)), all = () => tx('readonly', st => st.getAll());
const put = (rec, fromSync) => tx('readwrite', st => st.put(rec)).then(() => { if (!fromSync) window.dispatchEvent(new Event('ptr-changed')) });
// content json with the personal transcript (if any) taking precedence
async function content(s) {
  const c = await fetch('data/content/' + s.c + '.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({}));
  const p = await get(s.uid).catch(() => null);
  if (c.transcript) c.transcript = trClean.segs(c.transcript);
  if (p && !p.deleted && p.segments && p.segments.length) Object.assign(c, { transcript: trClean.segs(p.segments), trSources: p.sources || [], trStories: p.stories || [],
    trSource: LABEL, trModel: p.model, trMode: 'personal', trRaw: false, personal: true, trAt: p.at ? new Date(p.at).toISOString() : null, publicTranscript: c.transcript || null });
  return c;
}
// ---------- prompt + output parsing (same as the worker) ----------
let PROMPT = null, MODELS = null;
const prompt = async ref => (PROMPT = PROMPT || await fetch('data/prompt_he.txt').then(r => r.text())).replace('{referenceText}', ref);
const models = async () => MODELS = MODELS || await fetch('data/gemini_models.json').then(r => r.json()).catch(() => [['gemini-3.1-pro-preview', false], ['gemini-3.8-flash', false], ['gemini-3-flash-preview', false], ['gemini-flash-latest', false]]);
function split3(text) {
  const sec = { tr: [], src: [], st: [] }; let cur = 'tr';
  for (const ln of text.split('\n')) { const h = ln.trim().replace(/^#+/, '').trim();
    if (ln.trim().startsWith('#')) { cur = h.includes('סיפור') ? 'st' : h.includes('מקורות') ? 'src' : h.startsWith('תמלול') ? 'tr' : cur; continue }
    sec[cur].push(ln) }
  const cl = l => l.replace(/^\s*(?:[-•]|\*(?!\*))\s*/, '').replace(/\*\*/g, '').trim();
  const L = a => a.map(cl).filter(x => x && x !== 'אין');
  return [sec.tr.join('\n'), L(sec.src), L(sec.st)];
}
const TS = /^\s*\[?(\d{1,2}):(\d{2})(?::(\d{2}))?\]?\s*/;
function parse(text, offset = 0, span = 0) {
  const out = []; const total = Math.max(1, text.length); let pos = 0; const anyts = TS.test(text.trimStart().slice(0, 20));
  for (let para of text.split(/\n\s*\n|\n/)) { para = para.trim(); if (!para) continue;
    const m = para.match(TS); let s = offset + (span && !anyts ? span * pos / total : 0); pos += para.length + 1;
    if (m) { const [a, b, c] = [m[1], m[2], m[3]]; s = offset + (c ? +a * 3600 + +b * 60 + +c : +a * 60 + +b); para = para.slice(m[0].length).trim() }
    else if (out.length && anyts) s = out[out.length - 1].s;
    if (para) out.push({ s: Math.round(s * 10) / 10, t: para }) }
  return out;
}
// ---------- Gemini REST ----------
class Busy extends Error {}
async function req(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { 'x-goog-api-key': key(), ...(opt.headers || {}) } });
  if (!r.ok) { const t = await r.text().catch(() => ''); const e = new Error(`Gemini ${r.status}: ${t.slice(0, 160)}`); e.status = r.status; throw e }
  return r;
}
// every answer is checked like the worker's quality(): Arabic letters, unformatted text, loops, truncation -> next model
const MIN_HE_PER_MIN = 250;
const AR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
function quality(out, span) {
  const tr = split3(out)[0], he = (tr.match(/[א-ת]/g) || []).length, bad = [];
  if (!he) return ['empty'];
  if (AR.test(out)) bad.push('arabic');
  const paras = tr.split(/\n+/).map(p => p.trim()).filter(Boolean);
  if ((tr.match(/[.,?!:;]/g) || []).length * 1000 < he * 4 || Math.max(...paras.map(p => p.length)) > 4000) bad.push('unformatted');
  const long = paras.filter(p => p.length > 25).map(p => p.replace(/^\[?[\d:]+\]?\s*/, ''));
  if (long.length && long.length - new Set(long).size >= Math.max(3, Math.floor(long.length / 10))) bad.push('loop');
  if (span > 180 && he / (span / 60) < MIN_HE_PER_MIN) bad.push('short');   // full verbatim shiurim: ~310-600 Hebrew letters/min; summarized parts: ~130-220
  return bad;
}
async function generate(part, ref, onStep, span = 0) {
  const txt = await prompt(ref.slice(0, 8000)), errs = [], cands = [];
  for (const [m, search] of await models()) {
    if (cands.length >= 3) break;
    onStep && onStep(m);
    const body = { contents: [{ parts: [part, { text: txt }] }], generationConfig: { temperature: 0, maxOutputTokens: 65536 } };
    if (search) body.tools = [{ google_search: {} }];
    let t = '', fr = '';
    try {
      const j = await (await req(`${API}/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
      const cand = (j.candidates || [])[0] || {}; const out = cand.content; t = out ? out.parts.filter(p => !p.thought).map(p => p.text || '').join('') : '';
      fr = cand.finishReason || '';
    } catch (e) { if (e.status === 400 && /API key/i.test(e.message)) throw new Error('מפתח Gemini לא תקין'); if (e.status === 403) throw new Error('המפתח חסום לשימוש הזה (403)'); errs.push(m + ':' + (e.status || 'net')); continue }
    const bad = t.trim() ? quality(t, span) : ['empty'];
    if (fr && fr !== 'STOP' && bad[0] !== 'empty') bad.push('truncated');   // MAX_TOKENS or other early stop
    if (bad[0] === 'empty') { errs.push(m + ':empty'); continue }
    if (!bad.length) return { text: t, model: m + (search ? ' +search' : ''), bad: [] };
    errs.push(m + ':' + bad.join('/')); cands.push({ bad, text: t, model: m + (search ? ' +search' : '') });
  }
  if (cands.length) { const W = { arabic: 1, short: 3, unformatted: 4, loop: 5 }, sc = c => c.bad.reduce((a, b) => a + (W[b] || 2), 0);
    return cands.sort((a, b) => sc(a) - sc(b))[0] }   // least-bad answer; stray Arabic letters are mapped to Hebrew by trClean
  if (errs.every(e => /:(429|503|500|404|net|empty)$/.test(e))) throw new Busy('כל המודלים החינמיים של Gemini עמוסים או שהמכסה היומית נגמרה. נסו שוב מאוחר יותר.');
  throw new Error('Gemini: ' + errs.join(', '));
}
async function upload(blob, mime) {
  const r = await req(`${API}/upload/v1beta/files`, { method: 'POST', headers: { 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
    'X-Goog-Upload-Header-Content-Length': String(blob.size), 'X-Goog-Upload-Header-Content-Type': mime, 'Content-Type': 'application/json' }, body: JSON.stringify({ file: { display_name: 'shiur' } }) });
  const url = r.headers.get('X-Goog-Upload-URL'); if (!url) throw new Error('Gemini upload: missing upload URL (CORS)');
  let f = (await (await fetch(url, { method: 'POST', headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: blob })).json()).file;
  while (f && f.state === 'PROCESSING') { await new Promise(x => setTimeout(x, 4000)); f = await (await req(`${API}/v1beta/${f.name}`)).json() }
  if (!f || f.state === 'FAILED') throw new Error('Gemini לא הצליח לעבד את קובץ השמע');
  return f;
}
const delFile = f => req(`${API}/v1beta/${f.name}`, { method: 'DELETE' }).catch(() => {});
class Cors extends Error {}
async function fetchAudio(urls) {
  let last;
  for (const u of urls) { try { const r = await fetch(u, { mode: 'cors' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.blob() } catch (e) { last = e } }
  throw new Cors('שרת השמע של השיעור לא מאפשר הורדה ישירה מהדפדפן (CORS). ' + (last ? '(' + last.message + ')' : ''));
}
const CHUNK_SEC = 12 * 60;   // 12-minute parts: on long (40-60 min) inputs Gemini tends to stop early or compress the second half
const MIN_PART = 5 * 60;     // a part that still comes back short/truncated is split in half, down to ~5 minutes
const incomplete = res => !!res && (res.bad || []).some(b => b === 'short' || b === 'truncated');
const blobDur = blob => new Promise(ok => { try { const a = document.createElement('audio'); const u = URL.createObjectURL(blob);
  const done = d => { URL.revokeObjectURL(u); ok(isFinite(d) ? d : 0) };
  a.preload = 'metadata'; a.onloadedmetadata = () => done(a.duration); a.onerror = () => done(0); setTimeout(() => done(0), 8000); a.src = u } catch { ok(0) } });
async function transcribe(s, onStep) {
  if (!key()) throw new Error('אין מפתח Gemini אישי');
  const c = await fetch('data/content/' + s.c + '.json').then(r => r.json()).catch(() => ({}));
  const ref = s.title + '\n' + (c.html || c.excerpt || '').replace(/<[^>]+>/g, ' ');
  const t0 = Date.now(); let segs = [], src = [], st = [], used = '', partial = false;
  const add = (res, off, span) => { const [tr, a, b] = split3(res.text); segs = segs.concat(parse(tr, off, span)); src = src.concat(a); st = st.concat(b); used = res.model; if (incomplete(res)) partial = true };
  const partsOf = dur => { const out = []; if (!(dur > CHUNK_SEC * 1.25)) return [[0, dur || 0]];
    for (let off = 0; off < dur; off += CHUNK_SEC) out.push([off, Math.min(CHUNK_SEC, dur - off)]); return out.filter(x => x[1] >= 1) };
  if (s.youtube && !s.audio.length) {
    const dur = s.duration || 0, parts = partsOf(dur);
    // long videos: each part is a time clip of the YouTube video (videoMetadata offsets)
    const clip = async (off, ln, depth, label) => {
      onStep(`שולח ל־Gemini${label}…`);
      const fd = { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + s.youtube } };
      if (parts.length > 1 || depth) fd.videoMetadata = { startOffset: Math.floor(off) + 's', endOffset: Math.round(off + ln) + 's' };
      const res = await generate(fd, ref, m => onStep(`מתמלל${label} עם ${m}…`), ln);
      if (incomplete(res) && ln > MIN_PART * 1.5 && depth < 2) { const h = ln / 2; return (await clip(off, h, depth + 1, label)).concat(await clip(off + h, ln - h, depth + 1, label)) }
      return [[res, off, ln]];
    };
    for (let i = 0; i < parts.length; i++) for (const [res, off, ln] of await clip(parts[i][0], parts[i][1], 0, parts.length > 1 ? ` (חלק ${i + 1}/${parts.length})` : '')) add(res, off, ln);
  } else {
    onStep('מוריד את קובץ השמע…');
    const blob = await fetchAudio(s.audio), mime = blob.type && blob.type.startsWith('audio') ? blob.type : 'audio/mpeg';
    const dur = s.duration || await blobDur(blob), n = dur > CHUNK_SEC * 1.25 ? Math.ceil(dur / CHUNK_SEC) : 1;   // long mp3: byte-slice into ~12-min parts
    const piece = (a, b) => (a === 0 && b === 1) ? blob : blob.slice(Math.floor(blob.size * a), Math.floor(blob.size * b), mime);
    const one = async (a, b, off, ln, depth, label) => {
      onStep(`מעלה ל־Gemini${label}…`);
      const f = await upload(piece(a, b), mime); let res;
      try { res = await generate({ file_data: { mime_type: f.mimeType, file_uri: f.uri } }, ref, m => onStep(`מתמלל${label} עם ${m}…`), ln) }
      finally { delFile(f) }
      if (incomplete(res) && ln > MIN_PART * 1.5 && depth < 2) { const mid = (a + b) / 2; return (await one(a, mid, off, ln / 2, depth + 1, label)).concat(await one(mid, b, off + ln / 2, ln / 2, depth + 1, label)) }
      return [[res, off, ln]];
    };
    for (let i = 0; i < n; i++) {
      const label = n > 1 ? ` (חלק ${i + 1}/${n})` : '';
      for (const [res, off, ln] of await one(i / n, (i + 1) / n, n === 1 ? 0 : dur * i / n, n === 1 ? dur : dur / n, 0, label)) add(res, off, ln);
    }
  }
  if (!segs.length) throw new Error('Gemini החזיר תשובה ריקה');
  segs = trClean.segs(segs);   // quick cleanup pass: stutters, filler sounds, needless repetition
  const rec = { uid: s.uid, segments: segs, sources: src, stories: st, model: used, at: Date.now(), seconds: Math.round((Date.now() - t0) / 1000) };
  if (partial) rec.partial = true;
  await put2(rec); return rec;
}
// ---------- AI transcript editing -> organized shiur (uses user's free Gemini key) ----------
const EDIT_CHUNK = 10000, EDIT_MAX = 12000;
const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EDIT_META = /^(?:להלן|הנה)\s+(?:השיעור|התמלול|הטקסט|הקטע)\s+(?:הערוך|המסודר|לאחר\s+עריכה)[^:\n]*:?\s*$/;

function chunkTranscript(segments) {
  const paras = (segments || []).map(g => String((g && g.t) || '').replace(TS, '').trim()).filter(Boolean);
  const full = paras.join('\n\n');
  if (!full) return [];
  if (full.length <= EDIT_MAX) return [full];
  const chunks = [];
  let buf = '';
  const flush = () => { if (buf.trim()) { chunks.push(buf.trim()); buf = ''; } };
  for (const para of paras) {
    if (para.length > EDIT_MAX) {
      flush();
      const sents = para.split(/(?<=[.?!…])\s+/);
      for (const sent of sents) {
        if (buf && buf.length + sent.length + 1 > EDIT_CHUNK) flush();
        buf = buf ? buf + ' ' + sent : sent;
      }
      flush();
      continue;
    }
    if (buf && buf.length + para.length + 2 > EDIT_CHUNK) flush();
    buf = buf ? buf + '\n\n' + para : para;
  }
  flush();
  if (chunks.length > 1 && chunks[chunks.length - 1].length < 1500 &&
      chunks[chunks.length - 2].length + chunks[chunks.length - 1].length + 2 <= EDIT_MAX) {
    const tail = chunks.pop();
    chunks[chunks.length - 1] += '\n\n' + tail;
  }
  return chunks;
}

function buildEditPrompt(title, chunk, idx, total, prevTail, strict) {
  const partNote = total > 1
    ? `\nזהו חלק ${idx + 1} מתוך ${total} של השיעור — החזר רק את הטקסט הערוך של חלק זה, בלי כותרת ראשית ובלי משפטי פתיחה או סיום מלאכותיים.`
    : '';
  const ctxNote = prevTail
    ? `\n\nהקשר בלבד — סוף החלק הקודם (אל תעתיק אותו ואל תחזור עליו בפלט; הוא נועד רק לרצף ולכותרות):\n"""\n${prevTail}\n"""`
    : '';
  const strictNote = strict
    ? '\n\nשים לב: הפלט הקודם קוצר מדי — החזר את כל הטקסט המלא בלי לסכם ובלי להשמיט דבר. כל משפט של המרצה חייב להופיע.'
    : '';
  return `אתה עורך לשון של שיעורי תורה בעברית.
המשימה שלך היא עריכת לשון ועימוד בלבד של התמלול הבא, כך שייצא כמו שיעור כתוב מסודר, קריא וטבעי. זו אינה משימת סיכום.

כללים מחייבים:
1. עריכה בלבד, לא סיכום: אסור לסכם, אסור לקצר, ואסור להשמיט אף רעיון, נושא, הסבר, שאלה, תשובה, סיפור, דוגמה, מקור או ציטוט. כל נושא שמופיע בתמלול חייב להופיע בעריכה, באותו סדר.
2. שמור על כ־85%–100% מהתוכן ועל המילים של הרב ועל סגנון הדיבור והקול האישי שלו. אל תשכתב לשפה אחרת ואל תחליף הסבר במשפט מסכם. מותר רק לסדר מעט את התחביר המדובר לעברית כתובה נקייה.
3. מחק רק מילות מילוי ("אה", "אממ", "אהה", "כאילו" כמילת מילוי וכדומה), גמגומים, התחלות משפט שנקטעו, ומילים או ביטויים שהמרצה חזר עליהם בטעות מיד (שמור חזרות מכוונות של הדגשה או פסוקים).
4. הוסף פיסוק תקני וסדר לפסקאות ברורות ונעימות לקריאה.
5. רק כשיש מעבר נושא מובהק, הוסף כותרת משנה קצרה בשורה נפרדת בפורמט: ## כותרת קצרה — בלי למחוק את הטקסט שמתחתיה.
6. אם יש ציטוט של פסוק או מאמר חז"ל בשורה נפרדת, אפשר לסמן אותו ב־> בתחילת השורה.
7. החזר אך ורק את הטקסט הערוך באותיות עבריות בלבד (ללא אותיות ערביות). בלי הקדמה, בלי סיום, בלי הערות עריכה (אל תכתוב "להלן השיעור הערוך" וכדומה) ובלי חותמות זמן.${partNote}${strictNote}${ctxNote}

שם השיעור: ${title || ''}

התמלול לעריכה:
${chunk}`;
}

const words = t => String(t || '').replace(/[#>*_`]/g, ' ').split(/\s+/).filter(Boolean).length;
function editQuality(out, inChunk) {
  const he = (out.match(/[א-ת]/g) || []).length, inHe = (inChunk.match(/[א-ת]/g) || []).length, bad = [];
  if (!he) return ['empty'];
  if (AR.test(out)) bad.push('arabic');
  const paras = out.split(/\n+/).map(p => p.trim()).filter(Boolean);
  if ((out.match(/[.,?!:;]/g) || []).length * 1000 < he * 4 || Math.max(...paras.map(p => p.length)) > 4000) bad.push('unformatted');
  const long = paras.filter(p => p.length > 25);
  if (long.length && long.length - new Set(long).size >= Math.max(3, Math.floor(long.length / 10))) bad.push('loop');
  const wi = words(inChunk), wo = words(out);
  if (wi >= 40 && wo < wi * 0.65) bad.push('short');          // copy-editing keeps ~85-100% of the words; < 65% = summarized / topics dropped
  else if (inHe >= 300 && he < inHe * 0.65) bad.push('short');
  if (inHe >= 300 && he > inHe * 1.45) bad.push('bloated');
  return bad;
}

async function generateEditChunk(title, chunk, idx, total, prevTail, onModel, strict) {
  const txt = buildEditPrompt(title, chunk, idx, total, prevTail, strict), errs = [], cands = [];
  const uniqModels = [...new Set((await models()).map(([m]) => m))];
  for (const m of uniqModels) {
    if (cands.length >= 3) break;
    onModel && onModel(m);
    const body = { contents: [{ parts: [{ text: txt }] }], generationConfig: { temperature: 0.1, maxOutputTokens: 65536 } };
    let t = '', fr = '';
    try {
      const j = await (await req(`${API}/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
      const cand = (j.candidates || [])[0] || {};
      const out = cand.content;
      fr = cand.finishReason || '';
      t = out ? out.parts.filter(p => !p.thought).map(p => p.text || '').join('') : '';
    } catch (e) {
      if (e.status === 400 && /API key/i.test(e.message)) throw new Error('מפתח Gemini לא תקין');
      if (e.status === 403) throw new Error('המפתח חסום לשימוש הזה (403)');
      errs.push(m + ':' + (e.status || 'net')); continue;
    }
    const bad = t.trim() ? editQuality(t, chunk) : ['empty'];
    if (fr && fr !== 'STOP' && bad[0] !== 'empty') bad.push('truncated');
    if (bad[0] === 'empty') { errs.push(m + ':empty'); continue }
    if (!bad.length) return { text: t, model: m, bad: [] };
    errs.push(m + ':' + bad.join('/')); cands.push({ bad, text: t, model: m });
  }
  if (cands.length) {
    const W = { arabic: 1, bloated: 2, short: 4, truncated: 4, unformatted: 4, loop: 5 };
    const sc = c => c.bad.reduce((a, b) => a + (W[b] || 2), 0);
    // prefer the fullest answer among the candidates when any of them was shortened
    const sorted = cands.sort((a, b) => sc(a) - sc(b) || words(b.text) - words(a.text));
    return sorted[0];
  }
  if (errs.every(e => /:(429|503|500|404|net|empty)$/.test(e))) throw new Busy('כל המודלים החינמיים של Gemini עמוסים או שהמכסה היומית נגמרה. נסו שוב מאוחר יותר.');
  throw new Error('Gemini: ' + errs.join(', '));
}
const editBad = r => (r.bad || []).some(b => b === 'short' || b === 'truncated');
const tailSentences = text => { const ss = String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[.?!…])\s+/).filter(Boolean); return ss.slice(-2).join(' ') };
// a chunk that stayed summarized after retries: keep the original wording (light paragraph formatting only) instead of a summary
function verbatimHtml(chunk) {
  return chunk.split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean).map(p => /^>/.test(p) ? `<blockquote>${escH(p.replace(/^>\s*/, ''))}</blockquote>` : `<p>${escH(p)}</p>`).join('');
}
function editMdToHtml(text) {
  const out = [];
  const lines = String(text || '').replace(/\r/g, '').split(/\n+/);
  for (let i = 0; i < lines.length; i++) {
    let ln = lines[i].trim();
    if (!ln || /^[-*_]{3,}$/.test(ln)) continue;
    if (i === 0 && EDIT_META.test(ln)) continue;
    ln = ln.replace(TS, '').trim();
    if (!ln) continue;
    const hm = ln.match(/^#{1,3}\s+(.+)$/);
    if (hm) {
      const h = trClean.text(hm[1].replace(/\*\*/g, '').trim());
      if (h) out.push(`<h2>${escH(h)}</h2>`);
      continue;
    }
    if (/^>\s*/.test(ln)) {
      const q = trClean.text(ln.replace(/^>\s*/, '').trim());
      if (q) out.push(`<blockquote>${escH(q).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</blockquote>`);
      continue;
    }
    const cleanLine = trClean.text(ln);
    if (cleanLine) out.push(`<p>${escH(cleanLine).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`);
  }
  return out.join('');
}

async function editTranscript(s, segments, onStep) {
  if (!key()) throw new Error('אין מפתח Gemini אישי');
  const chunks = chunkTranscript(segments);
  if (!chunks.length) throw new Error('אין טקסט תמלול לעריכה');
  const t0 = Date.now(), htmlParts = []; let used = '', shortened = 0;
  for (let i = 0; i < chunks.length; i++) {
    const prefix = chunks.length > 1 ? `עורך לשיעור מסודר… חלק ${i + 1} מתוך ${chunks.length}` : 'עורך לשיעור מסודר…';
    onStep && onStep(prefix);
    const prevTail = i ? tailSentences(chunks[i - 1]) : '';
    let res = await generateEditChunk(s.title, chunks[i], i, chunks.length, prevTail, m => onStep && onStep(`${prefix} (${m})`), false);
    if (editBad(res)) {   // summarized or cut off: retry this chunk once with a stricter instruction
      onStep && onStep(`${prefix} — בודק שהעריכה מלאה…`);
      const again = await generateEditChunk(s.title, chunks[i], i, chunks.length, prevTail, m => onStep && onStep(`${prefix} (${m})`), true);
      if (!editBad(again) || words(again.text) > words(res.text)) res = again;
    }
    used = res.model;
    if (editBad(res) && words(res.text) < words(chunks[i]) * 0.65) {   // still shortened: keep the original text of this part, never a summary
      shortened++; htmlParts.push(verbatimHtml(chunks[i])); continue;
    }
    const h = editMdToHtml(res.text);
    if (h) htmlParts.push(h);
  }
  const html = htmlParts.join('');
  if (!html) throw new Error('Gemini החזיר תשובה ריקה');
  return { html, model: used, chunks: chunks.length, shortened, seconds: Math.round((Date.now() - t0) / 1000) };
}
function keyBox() {
  const el = document.createElement('div'); el.className = 'card syncbox'; el.id = 'gemKeyBox';
  const fill = () => { const k = key();
    el.innerHTML = `<b>מפתח Gemini אישי</b>
      <div class="muted">עם מפתח אישי, "⚡ תמלול מהיר" ו־"✨ ערוך לשיעור מסודר" עובדים ישירות מהמכשיר שלך, והתוצאה נשמרת אצלך וב־Google Drive שלך.</div>
      <div class="muted">1. היכנסו ל־<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> ולחצו Create API key.<br>2. העתיקו את המפתח והדביקו כאן. הוא נשמר רק במכשיר הזה ונשלח רק ל־Google.</div>
      <div class="row">${k ? `<span class="muted">✓ מפתח שמור (…${k.slice(-4).replace(/./g, '•')})</span><button class="btn" id="gkClear">מחק מפתח</button>`
        : `<input id="gkIn" type="password" autocomplete="off" placeholder="הדביקו מפתח Gemini" style="flex:1;min-width:180px;padding:8px 12px;border:1px solid var(--line);border-radius:999px;font:inherit"><button class="btn on" id="gkSave">שמור</button>`}</div>`;
    const b = id => el.querySelector('#' + id);
    b('gkSave') && (b('gkSave').onclick = () => { const v = cleanKey(b('gkIn').value); if (v.length < 20) return alert('המפתח לא נראה תקין'); localStorage.setItem(KEYK, v); fill() });
    b('gkClear') && (b('gkClear').onclick = () => { if (confirm('למחוק את מפתח Gemini מהמכשיר?')) { localStorage.removeItem(KEYK); fill() } });
  };
  fill(); return el;
}
const wrap = () => { if (!window.Study || Study._keyWrapped) return; const orig = Study.notesView; Study._keyWrapped = true;
  Study.notesView = async app => { await orig(app); const box = keyBox(); const anchor = app.querySelector('#syncBox') || app.querySelector('.row'); anchor ? anchor.after(box) : app.prepend(box) } };
wrap();
const PHAS = {}; all().then(rs => rs.forEach(r => { if (r.segments && r.segments.length) PHAS[r.uid] = 1 })).catch(() => {});
const _put0 = put; 
async function put2(rec, fromSync) { await _put0(rec, fromSync); if (rec.segments && rec.segments.length) PHAS[rec.uid] = 1; else delete PHAS[rec.uid]; if (!fromSync && window.render) try { render() } catch {} }
// tombstone: empty segments + deleted, so Drive sync (newer `at`) keeps the removal on every device
async function del(uid) {
  await put({ uid, segments: [], sources: [], stories: [], deleted: true, at: Date.now() }, false);
  delete PHAS[uid];
}
window.PTR = { clean: trClean, get, all, put: put2, del, content, transcribe, editTranscript, hasKey: () => !!key(), Busy, Cors, LABEL, _wrap: wrap, _has: uid => !!PHAS[uid] };
})();
