'use strict';
const $ = s => document.querySelector(s), app = $('#app');
let DB = null, byUid = {}, seriesById = {}, seriesByUid = {}, seriesByRav = {};
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)) }
};
const favs = () => LS.get('favs', []);
const positions = () => LS.get('pos', {});
const recents = () => LS.get('recent', {});
function touch(uid) { if (!uid) return; const r = recents(); if (Date.now() - (r[uid] || 0) < 2000) return; r[uid] = Date.now(); const k = Object.keys(r).sort((a, b) => r[b] - r[a]).slice(0, 200); LS.set('recent', Object.fromEntries(k.map(u => [u, r[u]]))) }
const whenStr = ts => new Date(ts).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const lastHeard = uid => { const p = positions()[uid]; return p && p.at ? 'נשמע לאחרונה: ' + whenStr(p.at) + (p.t > 5 ? ' · נעצר ב־' + fmtTime(p.t) : '') : '' };
const trWhen = iso => { if (!iso) return ''; const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T12:00:00Z' : iso); if (isNaN(d)) return '';
  return d.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) };
const hasMine = uid => !!(window.Study && Study.mine && Study.mine(uid));
const badges = s => { const b = []; if (s.tr || (window.PTR && PTR._has && PTR._has(s.uid))) b.push('<span class="badge trb">📝 תמלול</span>');
  if (s.txt) b.push('<span class="badge txb">📄 טקסט</span>'); else if (s.tx) b.push('<span class="badge txb">📄 גם בכתב</span>');
  if (hasMine(s.uid)) b.push('<span class="badge mineb">📎 שלי</span>'); return b.length ? `<div class="badges">${b.join('')}</div>` : '' };
window.touchShiur = touch;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' }) : '';
const fmtTime = t => { t = Math.floor(t || 0); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') };
const catPath = id => { const out = []; while (id) { const c = DB.categories[id]; if (!c) break; out.unshift(c); id = c.parent } return out };
const srcName = id => (DB.sources.find(s => s.id === id) || {}).name || id;
const isSk = id => { const p = catPath(id)[0]; return !!(p && DB.extras && DB.extras.some(r => 'rav:' + r.id === p.id)) };
const extrasSec = () => '';  // sketches moved to the radio app
const skCard = () => '';
const ravName = id => (DB.ravs.find(r => r.id === id) || {}).name || '';
let Q = new URLSearchParams();
const curRav = () => Q.has('r') ? Q.get('r') : LS.get('rav', '');
const byRav = arr => { const r = curRav(); return r ? arr.filter(s => s.rav === r) : arr };
const PAL = ['#2f4a6d', '#4f6d7a', '#5a5f7d', '#3f6b63', '#6b5e4e', '#56657f', '#41575f', '#6a6f7a', '#4a5d73', '#5e6b5a'];
const ravColor = id => PAL[Math.max(0, DB.ravs.findIndex(r => r.id === id)) % PAL.length];
const initials = n => (n || '').replace(/^הרב\s+/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('');
const av = id => `<i class="av" style="--c:${ravColor(id)}" aria-hidden="true">${esc(initials(ravName(id)))}</i>`;
const TICON = { parasha: '📜', chag: '🎉', tanach: '📖', gemara: '🕯️', mishna: '📚', halacha: '⚖️', emuna: '💡', chasidut: '🔥', kabbala: '✨', kook: '🌅', musar: '🌱', tefila: '🙏', eretz: '🇮🇱', chinuch: '👨‍👩‍👧', current: '📰',
  'chag:rosh-hashana': '🍎', 'chag:kippur': '🤍', 'chag:sukkot': '🌿', 'chag:chanuka': '🕎', 'chag:tuBshvat': '🌳', 'chag:purim': '🎭', 'chag:pesach': '🍷', 'chag:omer': '🔥', 'chag:atzmaut': '🇮🇱', 'chag:shavuot': '🌾', 'chag:tisha': '🕊️', 'chag:shabbat': '🕯️', 'chasidut:tanya': '📘' };
const TCOL = ['#ff6b6b', '#ffa94d', '#fab005', '#82c91e', '#20c997', '#15aabf', '#4d96ff', '#7950f2', '#be4bdb', '#f06595'];
const tColor = id => TCOL[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TCOL.length];
window.setRav = r => { LS.set('rav', r); setF('r', r) };
function ravChips() {
  const r = curRav();
  const option = (id, name, count) => {
    const selected = r === id;
    return '<button type="button" class="rf-option' + (selected ? ' selected' : '') + '" data-rf-id="' + esc(id) + '"' + (selected ? ' aria-current="true"' : '') + '>' +
      (id ? av(id) : '<i class="rf-all" aria-hidden="true"></i>') +
      '<span class="rf-name">' + esc(name) + '</span><span class="rf-count">' + esc(count) + '</span>' +
      '<span class="rf-check" aria-hidden="true">' + (selected ? '✓' : '') + '</span></button>';
  };
  return '<div class="rf" dir="rtl">' +
    '<div class="rf-bar"><button type="button" class="rf-trigger' + (r ? ' active' : '') + '" aria-haspopup="dialog" aria-expanded="false" aria-controls="rfPanel">' +
    '<svg class="rf-filter-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>' +
    '<span class="rf-label">רב:</span><span class="rf-current">' + esc(r ? (ravName(r) || r) : 'כל הרבנים') + '</span>' +
    '<svg class="rf-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
    (r ? '<button type="button" class="rf-clear" data-rf-id="" aria-label="ניקוי הסינון והצגת כל הרבנים">ניקוי סינון</button>' : '') +
    '</div><div class="rf-overlay" hidden>' +
    '<div class="rf-backdrop" data-rf-close></div>' +
    '<div class="rf-panel" id="rfPanel" role="dialog" aria-labelledby="rfTitle" tabindex="-1">' +
    '<div class="rf-head"><span id="rfTitle">סינון לפי רב או מוסד</span><button type="button" class="rf-close" data-rf-close aria-label="סגירה">×</button></div>' +
    '<input type="search" class="rf-search" placeholder="חיפוש רב או מוסד…" aria-label="חיפוש רב או מוסד" autocomplete="off" enterkeyhint="search">' +
    '<div class="rf-list">' + option('', 'כל הרבנים', DB.shiurim.length) +
    DB.ravs.filter(x => x.count).map(x => option(x.id, x.name, x.count)).join('') +
    '<div class="rf-empty" role="status" hidden>לא נמצאו רבנים או מוסדות התואמים לחיפוש</div></div>' +
    '</div></div></div>';
}

const rfMobile = window.matchMedia('(max-width: 699px)');
const rfNorm = s => String(s || '').normalize('NFKD').replace(/[\u0591-\u05c7\u0300-\u036f\u200e\u200f]/g, '').replace(/["'״׳“”‘’\-־]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
function rfFilter(root) {
  const words = rfNorm(root.querySelector('.rf-search').value).split(' ').filter(Boolean);
  let n = 0;
  root.querySelectorAll('.rf-option').forEach(o => {
    const id = o.dataset.rfId;
    const match = !words.length || (id !== '' && words.every(w => rfNorm(o.querySelector('.rf-name').textContent).includes(w)));
    // The option to return to all rabbis always remains available.
    o.hidden = id !== '' && !match;
    if (!o.hidden && id !== '') n++;
  });
  root.querySelector('.rf-empty').hidden = !words.length || n > 0;
  root.querySelector('.rf-list').scrollTop = 0;
}
function rfIsOpen() { const o = document.querySelector('.rf-overlay'); return !!o && !o.hidden; }
function rfSync() {
  const open = rfIsOpen(), panel = document.querySelector('.rf-panel');
  document.body.classList.toggle('rf-locked', open && rfMobile.matches);
  if (panel) {
    if (open && rfMobile.matches) panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');
  }
}
function rfSetOpen(root, open, restoreFocus = false) {
  root.querySelector('.rf-overlay').hidden = !open;
  root.querySelector('.rf-trigger').setAttribute('aria-expanded', String(open));
  if (open) {
    root.querySelector('.rf-search').value = '';
    rfFilter(root);
    rfSync();
    const panel = root.querySelector('.rf-panel'), list = root.querySelector('.rf-list');
    if (rfMobile.matches) panel.focus({ preventScroll: true });
    else root.querySelector('.rf-search').focus({ preventScroll: true });
    const selected = root.querySelector('.rf-option.selected');
    if (selected && selected.offsetTop > list.offsetTop) {
      const top = selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top + selected.offsetHeight > list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
    }
  } else {
    rfSync();
    if (restoreFocus) root.querySelector('.rf-trigger').focus({ preventScroll: true });
  }
}
let rfRestoreFocus = null;
function rfSelect(id) {
  const root = document.querySelector('.rf');
  if (root) rfSetOpen(root, false, true);
  const before = location.hash;
  window.setRav(id);
  if (location.hash !== before) rfRestoreFocus = location.hash;
  else { const t = document.querySelector('.rf-trigger'); if (t) t.focus({ preventScroll: true }); }
}
document.addEventListener('click', e => {
  const root = document.querySelector('.rf');
  if (!root) return;
  const path = e.composedPath();
  if (path.includes(root.querySelector('.rf-trigger'))) {
    rfSetOpen(root, !rfIsOpen(), true);
    return;
  }
  const choice = path.find(n => n instanceof Element && n.matches('[data-rf-id]'));
  if (choice && root.contains(choice)) { rfSelect(choice.dataset.rfId); return; }
  if (path.some(n => n instanceof Element && n.hasAttribute('data-rf-close'))) {
    rfSetOpen(root, false, true); return;
  }
  if (rfIsOpen() && !path.includes(root.querySelector('.rf-panel'))) rfSetOpen(root, false);
});
document.addEventListener('input', e => {
  if (e.target.matches('.rf-search')) rfFilter(e.target.closest('.rf'));
});
document.addEventListener('keydown', e => {
  const root = document.querySelector('.rf');
  if (!root) return;
  if (!rfIsOpen()) {
    if (e.key === 'ArrowDown' && e.target.matches('.rf-trigger')) { e.preventDefault(); rfSetOpen(root, true); }
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation(); rfSetOpen(root, false, true); return;
  }
  const panel = root.querySelector('.rf-panel');
  const visible = [...root.querySelectorAll('.rf-option')].filter(o => !o.hidden);
  const search = root.querySelector('.rf-search');
  if (e.isComposing) return;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && panel.contains(e.target)) {
    const i = visible.indexOf(e.target);
    if (i >= 0 || e.target === search || e.target === panel) {
      e.preventDefault();
      if (e.key === 'ArrowDown') visible[Math.min(i + 1, visible.length - 1)]?.focus();
      else if (i > 0) visible[i - 1].focus();
      else search.focus();
    }
  } else if (e.key === 'Enter' && e.target === search) {
    e.preventDefault();
    if (rfNorm(search.value)) {
      const first = visible.find(o => o.dataset.rfId !== '');
      if (first) rfSelect(first.dataset.rfId);
    }
  } else if (e.key === 'Tab' && rfMobile.matches) {
    const items = [...panel.querySelectorAll('button,input')].filter(o => !o.hidden && o.getClientRects().length);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel || !panel.contains(document.activeElement))) {
      e.preventDefault(); last?.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
      e.preventDefault(); first?.focus();
    }
  }
});
document.addEventListener('focusin', e => {
  const root = document.querySelector('.rf');
  if (root && rfIsOpen() && !rfMobile.matches && !root.contains(e.target)) rfSetOpen(root, false);
});
rfMobile.addEventListener('change', rfSync);

// ---------- YouTube embed ----------
// The embed always carries origin + widget_referrer (YouTube refuses embeds without a referrer - error 153) and
// playsinline (iOS PWA). Videos whose owner disabled embedding (checked daily: data/yt_embed.json -> ytNoEmbed),
// and any video that reports an error in the player, show a clear card with "watch on YouTube" instead of a dead player.
const ytUrl = id => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
const YT_ERR = { 100: 'הסרטון הוסר מיוטיוב או שהוגדר כפרטי.', 101: 'בעל הסרטון לא מאפשר לנגן אותו מחוץ ליוטיוב.', 150: 'בעל הסרטון לא מאפשר לנגן אותו מחוץ ליוטיוב, או שהוא חסום באזור שלך.',
  152: 'יוטיוב לא מאפשר לנגן את הסרטון כאן.', 153: 'יוטיוב לא מאפשר לנגן את הסרטון כאן.', 2: 'נגן יוטיוב לא הצליח לטעון את הסרטון.', 5: 'נגן יוטיוב לא הצליח לנגן את הסרטון בדפדפן הזה.', noembed: 'בעל הסרטון לא מאפשר לנגן אותו מחוץ ליוטיוב.', stuck: 'הנגן לא נטען.' };
function ytFallback(id, why, retry) {
  return `<div class="yt-fb" style="background-image:url('https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg')"><div class="yt-fb-in">
    <p>${esc(YT_ERR[why] || YT_ERR[2])}</p><p class="prow" style="justify-content:center"><a class="btn pri" href="${ytUrl(id)}" target="_blank" rel="noopener">▶ צפייה ביוטיוב ↗</a>${retry ? '<button class="btn" id="ytRetry">נסו שוב</button>' : ''}</p></div></div>`;
}
// Sketches may carry ytAlt: other uploads of the same sketch that play embedded. When the main video can't play here
// (owner/region block), the player quietly moves to the next copy; only when none plays does the fallback card appear.
// The chosen copy is remembered for the session (s._yi), so a blocked upload is not retried on every visit.
const ytIds = s => [s.youtube, ...(s.ytAlt || [])];
const ytCur = s => { if (s._yi == null) s._yi = s.ytNoEmbed && s.ytAlt && s.ytAlt.length ? 1 : 0; return ytIds(s)[s._yi] || s.youtube };
const ytFrame = (s, uid) => `<iframe id="ytf" src="${ytSrc(s, uid)}" title="YouTube" allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
function ytSrc(s, uid) {
  const o = encodeURIComponent(location.origin), ref = encodeURIComponent(location.href.split('#')[0]);
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytCur(s))}?rel=0&enablejsapi=1&playsinline=1&origin=${o}&widget_referrer=${ref}${ytStart(uid)}`;
}
const ytBlock = (s, uid) => s.ytNoEmbed && !s.audio.length && !(s.ytAlt || []).length ? `<div class="yt-wrap fb" id="ytw">${ytFallback(s.youtube, 'noembed')}</div>` :
  `<div class="yt-wrap" id="ytw">${ytFrame(s, uid)}</div><div class="muted yt-hint" id="ytHint" hidden>הסרטון לא נטען? <a href="${ytUrl(ytCur(s))}" target="_blank" rel="noopener">צפייה ביוטיוב ↗</a></div>`;
function ytStart(uid) { const p = positions()[uid]; return p && p.t > 5 && (!p.d || p.t < p.d - 10) ? '&start=' + Math.floor(p.t) : '' }
function item(s) {
  const p = positions()[s.uid], c = catPath(s.cat).slice(curRav() ? 1 : 0).map(x => x.title).join(' › ');
  const pct = p && p.d ? Math.min(100, p.t / p.d * 100) : 0;
  // title rendered verbatim (white-space:pre-wrap keeps leading/trailing/multiple spaces)
  return `<a class="item" href="#/s/${encodeURIComponent(s.uid)}">
    <div style="--c:${ravColor(s.rav)}" class="play ${!s.audio.length ? (s.youtube ? 'yt' : s.spotify ? 'sp' : s.txt ? 'txp' : '') : ''}">${s.audio.length || s.youtube || s.spotify || s.soundcloud ? '▶' : '📄'}</div>
    <div class="body"><div class="title">${esc(s.title)}</div>${s.sub ? `<div class="sub">${esc(s.sub)}</div>` : ''}${badges(s)}${p && p.at ? `<div class="sub heard">${esc(lastHeard(s.uid))}</div>` : ''}
    <div class="meta">${s.duration ? fmtTime(s.duration).replace(/:\d\d$/, '') + (s.duration >= 3600 ? ' שע׳' : ' דק׳') + ' · ' : ''}${esc(fmtDate(s.date))}${c ? ' · ' + esc(c) : ''}</div>
    ${pct ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}</div></a>`;
}
function pagedList(arr, key, step = 30) {
  const n = window['_n_' + key] || step;
  return `<div class="list">${arr.slice(0, n).map(item).join('')}</div>` +
    (arr.length > n ? `<button class="btn more" onclick="window['_n_${key}']=${n + step};render()">עוד (${arr.length - n})</button>` : '');
}
function descendantsShiurim(catId) {
  const ids = new Set(); const walk = id => { ids.add(id); DB.categories[id].children.forEach(walk) }; walk(catId);
  return DB.all.filter(s => ids.has(s.cat));
}
function tiles(ids) {
  return `<div class="grid">${ids.map(id => DB.categories[id]).map(c =>
    `<a class="tile ${c.rav ? 'ravt' : ''}" style="--c:${c.rav ? ravColor(c.rav) : tColor(c.id)}" href="#/cat/${encodeURIComponent(c.id)}">${c.rav ? av(c.rav) : ''}<div class="t">${esc(c.title)}</div><div class="n">${c.count} ${isSk(c.id) ? 'סרטונים' : 'שיעורים'}</div></a>`).join('')}</div>`;
}

function currentParasha() {
  // upcoming Shabbat (Israel) reading; today counts if it is Shabbat
  const t = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return (DB.schedule || []).find(w => w.date >= t);
}
const parShiurim = i => byRav(DB.shiurim).filter(s => (s.par || []).includes(i));
function parCard() {
  const w = currentParasha(); if (!w || !w.par.length) return '';
  const n = w.par.reduce((k, i) => k + parShiurim(i).length, 0);
  return `<a class="parcard" href="#/par/${w.par[0]}"><div class="lbl">פרשת השבוע · שבת ${esc(new Date(w.date + 'T12:00:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'long' }))}</div>
    <div class="nm">${esc(w.name)}</div><div class="lbl">${n} שיעורים ›</div></a>`;
}
// ---------- filters (persisted in URL query: #/view/arg?r=&t=&m=&len=&from=&to=&src=&sort=) ----------
const LEN = [['0', 'עד 15 דק׳', 0, 900], ['1', '15–30 דק׳', 900, 1800], ['2', '30–60 דק׳', 1800, 3600], ['3', 'מעל שעה', 3600, 1e9]];
const topicName = id => (DB.topics.find(t => t.id === id) || {}).name || id;
const isVideo = s => !!(s.youtube || s.spotifyVideo), isAudio = s => !!(s.audio.length || s.soundcloud || (s.spotify && !s.spotifyVideo)), isText = s => !!(s.txt || s.tx);
// media type (הכל / שמע / וידאו / טקסט): remembered on this device, applies to every list until changed
const mOf = () => Q.has('m') ? Q.get('m') : LS.get('mt', '');
const MT = [['', 'הכל'], ['a', '🎧 שמע'], ['v', '🎬 וידאו'], ['t', '📄 טקסט']];
const mOk = (s, m) => !m || (m === 'v' ? isVideo(s) : m === 't' ? isText(s) : isAudio(s));
const year = s => (s.date || '').slice(0, 4);
function setF(k, v) {
  if (k === 'm') LS.set('mt', v || '');
  if (v === '' || v == null) Q.delete(k); else Q.set(k, v);
  const base = location.hash.split('?')[0] || '#/'; const qs = Q.toString(), h = base + (qs ? '?' + qs : '');
  if (h === location.hash || (h === '#/' && !location.hash)) render(); else location.hash = h;   // same URL (e.g. remembered media type changed): re-render in place
}
window.setF = setF;
window.clearF = () => { LS.set('mt', ''); ['t', 'm', 'len', 'from', 'to', 'src', 'sort', 'tr'].forEach(k => Q.delete(k)); setF('x', '') };
function applyF(arr) {
  const t = Q.get('t'), m = mOf(), len = LEN.find(l => l[0] === Q.get('len')), from = Q.get('from'), to = Q.get('to'), src = Q.get('src'), tr = Q.get('tr');
  let out = byRav(arr).filter(s => (!t || (s.tp || []).includes(t)) && mOk(s, m) &&
    (!len || (s.duration && s.duration >= len[2] && s.duration < len[3])) && (!from || year(s) >= from) && (!to || (year(s) && year(s) <= to)) && (!src || s.source === src) &&
    (!tr || (tr === '1' && (s.tr || (window.PTR && PTR._has && PTR._has(s.uid)))) || (tr === 'mine' && hasMine(s.uid))));
  if (Q.get('sort') === 'old') out = out.slice().sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  return out;
}
const fKey = () => ['r', 't', 'len', 'from', 'to', 'src', 'sort', 'tr'].map(k => Q.get(k) || '').join('|') + '|' + mOf();
function mseg(base) {   // calm switch: הכל / שמע / וידאו / טקסט (with counts; empty types hidden)
  const m = mOf(), mc = {}; MT.forEach(([v]) => mc[v] = v ? base.filter(s => mOk(s, v)).length : base.length);
  return `<div class="mseg" role="group" aria-label="סוג">${MT.filter(([v]) => !v || mc[v] || m === v).map(([v, l]) => `<button class="${m === v ? 'on' : ''}" aria-pressed="${m === v}" onclick="setF('m','${v}')">${l}${v ? ` <b>${mc[v]}</b>` : ''}</button>`).join('')}</div>`;
}
function filterUI(base) {
  base = byRav(base);
  const cnt = {}; base.forEach(s => (s.tp || []).forEach(t => cnt[t] = (cnt[t] || 0) + 1));
  const srcs = {}; base.forEach(s => srcs[s.source] = (srcs[s.source] || 0) + 1);
  const years = [...new Set(base.map(year).filter(Boolean))].sort();
  const opt = (k, v, label, n) => `<option value="${esc(v)}" ${(Q.get(k) || '') === v ? 'selected' : ''}>${esc(label)}${n != null ? ' (' + n + ')' : ''}</option>`;
  const sel = (k, label, opts) => `<label class="fl"><span>${label}</span><select onchange="setF('${k}',this.value)">${opts}</select></label>`;
  const tops = DB.topics.filter(t => cnt[t.id]).map(t => opt('t', t.id, (t.parent ? '— ' : '') + t.name, cnt[t.id])).join('');
  const active = [['r', v => ravName(v)], ['t', topicName], ['len', v => (LEN.find(l => l[0] === v) || [])[1]],
    ['from', v => 'משנת ' + v], ['to', v => 'עד ' + v], ['src', srcName], ['sort', v => v === 'old' ? 'מהישן לחדש' : ''],
    ['tr', v => v === '1' ? 'עם תמלול' : v === 'mine' ? 'שלי' : '']].filter(([k]) => Q.get(k));
  const n = active.filter(([k]) => k !== 'r').length, m = mOf();
  return mseg(base) + `<div class="fbar"><button class="btn ${n ? 'on' : ''}" onclick="document.getElementById('fsheet').classList.add('open')">⚙ סינון${n ? ' (' + n + ')' : ''}</button>
    <div class="chips act">${active.map(([k, f]) => `<a class="chip sel" onclick="setF('${k}','')">${esc(f(Q.get(k)))} ✕</a>`).join('')}</div></div>
  <div id="fsheet" class="sheet" onclick="if(event.target===this)this.classList.remove('open')"><div class="sheet-in">
    <div class="sheet-h"><b>סינון ומיון</b><button class="btn" onclick="document.getElementById('fsheet').classList.remove('open')">סגור</button></div>
    ${sel('r', 'רב', opt('r', '', 'כל הרבנים') + DB.ravs.filter(x => x.count).map(x => opt('r', x.id, x.name)).join(''))}
    ${sel('t', 'נושא', opt('t', '', 'כל הנושאים') + tops)}
    ${sel('len', 'אורך', opt('len', '', 'כל אורך') + LEN.map(l => opt('len', l[0], l[1])).join(''))}
    <div class="frow">${sel('from', 'משנה', opt('from', '', '—') + years.map(y => opt('from', y, y)).join(''))}${sel('to', 'עד שנה', opt('to', '', '—') + years.map(y => opt('to', y, y)).join(''))}</div>
    ${sel('sort', 'מיון', opt('sort', '', 'מהחדש לישן') + opt('sort', 'old', 'מהישן לחדש'))}
    ${sel('src', 'מקור', opt('src', '', 'כל המקורות') + Object.entries(srcs).sort((a, b) => b[1] - a[1]).map(([id, k]) => opt('src', id, srcName(id), k)).join(''))}
    ${sel('tr', 'תמלול / שלי', opt('tr', '', 'הכול') + opt('tr', '1', 'עם תמלול', base.filter(s => s.tr).length) + opt('tr', 'mine', 'עם תוכן שלי'))}
    <button class="btn" onclick="clearF()">נקה הכול</button></div></div>`;
}
// group a big flat list by its most specific topic (parasha / masechet / book / holiday / Tanya …)
function groupsOf(arr) {
  const fine = groupsOf1(arr, false);
  return fine.length > 20 ? groupsOf1(arr, true) : fine;
}
const seriesOf = s => { const segs = s.title.split(/\s[|｜]\s|\s-\s/).map(x => x.trim().replace(/\s*#?\d+#?\s*$/, '').replace(/^#|#$/g, '').trim()).filter(x => x && !/^הרב /.test(x) && x.length < 40); return segs.length > 1 ? segs[0] : '' };
function groupsOf1(arr, coarse) {
  const ser = {}; arr.forEach(s => { const x = seriesOf(s); if (x) ser[x] = (ser[x] || 0) + 1 });
  const freq = {}; arr.forEach(s => (s.tp || []).forEach(t => freq[t] = (freq[t] || 0) + 1));
  const g = {};
  arr.forEach(s => {
    let k, label, ord = 1e6;
    if (s.par && s.par.length) { if (coarse) { k = 'parasha'; label = 'פרשת השבוע'; ord = 1000 } else { k = 'p' + s.par[0]; label = 'פרשת ' + DB.parashot[s.par[0]].name; ord = s.par[0] } }
    else {
      const tp = (s.tp || []).filter(t => t !== 'parasha'), leaf = coarse ? [] : tp.filter(t => t.includes(':'));
      const pick = (leaf.length ? leaf : coarse ? tp.filter(t => !t.includes(':')) : tp).sort((a, b) => freq[b] - freq[a])[0];
      const sr = seriesOf(s);
      if (pick) { k = pick; label = topicName(pick); ord = 1000 }
      else if (sr && ser[sr] >= 4) { k = 'sr:' + sr; label = sr; ord = 2000 }
      else { k = '~'; label = 'שונות'; ord = 1e7 }
    }
    (g[k] = g[k] || { k, label, ord, items: [] }).items.push(s);
  });
  return Object.values(g).sort((a, b) => a.ord !== b.ord ? a.ord - b.ord : b.items.length - a.items.length);
}
// ---------- v67: parsha shiurim in groups (לפי רב / לפי נושא / רשימה מלאה) ----------
// Topic of a parsha shiur = its most telling topic besides "פרשת השבוע" itself. A specific topic (חסידות, קבלה, אמונה…)
// wins over the general תנ"ך tag that most parsha shiurim carry; shiurim with no other topic go to "שיעורים כלליים בפרשה".
const PT_ORDER = ['chasidut', 'kabbala', 'kook', 'emuna', 'musar', 'halacha', 'gemara', 'mishna', 'chag', 'tefila', 'eretz', 'chinuch', 'current', 'tanach'];
const PT_GENERAL = 'שיעורים כלליים בפרשה';
function parTopic(s) {
  const tp = (s.tp || []).filter(t => t !== 'parasha');
  const par = t => t.split(':')[0];
  const spec = PT_ORDER.filter(p => p !== 'tanach' && tp.some(t => par(t) === p));
  const pick = spec[0] || (tp.some(t => par(t) === 'tanach') ? 'tanach' : '');
  if (!pick) return { k: '~', label: PT_GENERAL, ord: 999 };
  const leaf = tp.find(t => t.startsWith(pick + ':'));
  // holiday / Tanya leaves are telling; a chumash book (תנ"ך:בראשית) is not, inside a parsha
  const useLeaf = leaf && (pick === 'chag' || pick === 'chasidut');
  return useLeaf ? { k: leaf, label: topicName(leaf), ord: PT_ORDER.indexOf(pick) + 0.5 } : { k: pick, label: topicName(pick), ord: PT_ORDER.indexOf(pick) };
}
function parGroups(arr, mode) {
  const g = {};
  if (mode === 'rav') {
    const order = DB.ravs.map(r => r.id);
    arr.forEach(s => { const k = 'r:' + s.rav; (g[k] = g[k] || { k, label: ravName(s.rav) || 'ללא רב', rav: s.rav, ord: 0, items: [] }).items.push(s) });
    return Object.values(g).sort((a, b) => b.items.length - a.items.length || order.indexOf(a.rav) - order.indexOf(b.rav));
  }
  arr.forEach(s => { const t = parTopic(s); (g[t.k] = g[t.k] || { ...t, items: [] }).items.push(s) });
  return Object.values(g).sort((a, b) => a.ord - b.ord || b.items.length - a.items.length);
}
// chosen grouping is remembered on this device; with one rav already selected, "לפי רב" would be a single group, so "לפי נושא" is the default
const parMode = () => { const g = Q.get('g'); if (['rav', 'topic', 'flat'].includes(g)) return g; const s = LS.get('pg', ''); if (['rav', 'topic', 'flat'].includes(s) && !(s === 'rav' && curRav())) return s; return curRav() ? 'topic' : 'rav' };
window.setPG = m => { LS.set('pg', m); setF('g', m) };
const parOpen = {};   // which groups the user opened / closed (kept across re-renders such as "עוד")
window.pgTog = (k, open) => { parOpen[k] = open };
function parGroupSwitch(arr, mode) {
  const opts = [['rav', 'לפי רב', parGroups(arr, 'rav').length], ['topic', 'לפי נושא', parGroups(arr, 'topic').length], ['flat', 'רשימה מלאה', 0]];
  return '<div class="pgbar"><span class="pg-lbl">תצוגה:</span><div class="mseg pgseg" role="group" aria-label="קיבוץ השיעורים">' +
    opts.map(([v, l, n]) => '<button class="' + (mode === v ? 'on' : '') + '" aria-pressed="' + (mode === v) + '" onclick="setPG(\'' + v + '\')">' + l + (n ? ' <b>' + n + '</b>' : '') + '</button>').join('') + '</div></div>';
}
function parList(base, key) {
  const arr = applyF(base), mode = parMode(), k = key + fKey() + mode;
  let body;
  if (!arr.length) body = '<div class="empty">אין שיעורים התואמים לסינון</div>';
  else if (mode === 'flat') body = pagedList(arr, k);
  else {
    const gs = parGroups(arr, mode), pre = key + '|' + mode + '|' + curRav() + '|';
    const dflt = i => gs.length <= 2 || i === 0;   // first group open, the rest closed so every group header is reachable at a glance
    body = '<div class="pgroups">' + gs.map((g, i) => {
      const id = pre + g.k, open = id in parOpen ? parOpen[id] : dflt(i);
      return '<details class="grp pgrp"' + (open ? ' open' : '') + ' ontoggle="pgTog(' + JSON.stringify(id).replace(/"/g, '&quot;') + ',this.open)"><summary>' +
        (mode === 'rav' ? av(g.rav) : '<i class="pgic" aria-hidden="true">' + (TICON[g.k] || (g.k === '~' ? '📜' : '•')) + '</i>') +
        '<span class="pg-name">' + esc(g.label) + '</span> <b>' + g.items.length + '</b></summary>' + pagedList(g.items, k + g.k, 20) + '</details>';
    }).join('') + '</div>';
  }
  return filterUI(base) + parGroupSwitch(arr, mode) + '<div class="muted pcount">' + arr.length + ' שיעורים' +
    (arr.length && mode !== 'flat' ? ' · ' + (mode === 'rav' ? 'מקובצים לפי רב' : 'מקובצים לפי נושא') : '') + '</div>' + body;
}

function list(base, key, grouped) {
  const arr = applyF(base), k = key + fKey();
  let body;
  const gs = grouped && arr.length > 40 ? groupsOf(arr) : null;
  if (gs && gs.length > 1 && gs[0].items.length < arr.length * 0.9 && !Q.get('flat'))
    body = `<div class="muted gnote">מחולק ל־${gs.length} קבוצות · <a onclick="setF(&quot;flat&quot;,&quot;1&quot;)">הצג כרשימה אחת</a></div>` +
      gs.map(g => `<details class="grp" ${gs.length <= 3 ? 'open' : ''}><summary>${esc(g.label)} <b>${g.items.length}</b></summary>${pagedList(g.items, k + g.k, 20)}</details>`).join('');
  else body = (Q.get('flat') && grouped ? `<div class="muted gnote"><a onclick="setF('flat','')">הצג בקבוצות</a></div>` : '') + (arr.length ? pagedList(arr, k) : '<div class="empty">אין שיעורים התואמים לסינון</div>');
  return filterUI(base) + `<div class="muted">${arr.length} שיעורים</div>` + body;
}
function topicTiles(ids, base, other = 0) {
  const qs = location.hash.includes('?') ? '?' + Q : '';
  return '<div class="grid">' + ids.map(id => { const n = base.filter(s => (s.tp || []).includes(id)).length; const ns = topicSeries(id, curRav()).length;
    return n || ns ? '<a class="tile tt" style="--c:' + tColor(id) + '" href="#/topics/' + encodeURIComponent(id) + qs + '"><div class="t">' + esc(topicName(id)) + '</div><div class="n">' + n + ' שיעורים' + (ns ? ' · ' + ns + ' סדרות' : '') + '</div></a>' : '' }).join('') +
    (other ? '<a class="tile tt" href="#/topics/other' + qs + '"><div class="t">אחר</div><div class="n">' + other + ' סדרות</div></a>' : '') + '</div>';
}
// ---------- holiday shortcuts (beside the weekly-parsha card) ----------
// Hebrew dates are computed on the device with the built-in Hebrew calendar (Intl, Israel time), so it is free and offline.
// Each holiday has a "window": from `lead` days before its first day until its last day. While a window is open, a card
// like the parsha card links to #/chag/<id>, a list of the shiurim about that holiday (title / tags / category keywords).
const HEB_FMT = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jerusalem' });
const IL_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' });
const DAY = 86400000;
const hebLeap = y => ((7 * y + 1) % 19) < 7;
function hebOf(ms) {
  const p = Object.fromEntries(HEB_FMT.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  const y = +p.year, leap = hebLeap(y), n = p.month;
  let m;
  if (n === 'Tishri') m = 1; else if (n === 'Heshvan') m = 2; else if (n === 'Kislev') m = 3; else if (n === 'Tevet') m = 4; else if (n === 'Shevat') m = 5;
  else if (n === 'Adar' || n === 'Adar I') m = 6; else if (n === 'Adar II') m = 7;
  else m = ({ Nisan: 7, Iyar: 8, Sivan: 9, Tamuz: 10, Av: 11, Elul: 12 })[n] + (leap ? 1 : 0);
  return { y, m, d: +p.day, leap, adar: leap ? 7 : 6, name: n };
}
const ilNoon = ms => Date.parse(IL_FMT.format(new Date(ms)) + 'T12:00:00Z');   // noon UTC of the Israel calendar day
// debug / testing: ?today=YYYY-MM-DD (query string, before the #) pretends it is that day
function todayMs() { const q = new URLSearchParams(location.search).get('today'); return ilNoon(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? Date.parse(q + 'T12:00:00Z') : Date.now()) }
const HP = "(?<![א-ת])[והבלמשכ]?(?:", HE = ")(?![א-ת])";
const hw = (...a) => new RegExp(HP + a.join('|') + HE);
const hnorm = x => String(x || '').replace(/[״“”]/g, '"').replace(/[׳’]/g, "'").replace(/\u00a0/g, ' ');
// dow: 0=Sunday … 6=Saturday
const HOLIDAYS = [
  { id: 'elul', name: 'חודש אלול', icon: '📯', start: h => [h.leap ? 13 : 12, 1], end: h => [h.leap ? 13 : 12, 29], lead: 0,
    t: hw('אלול', 'סליחות'), c: hw('אלול', 'סליחות'), dateOnly: true },
  { id: 'rh', name: 'ראש השנה', icon: '🍎', start: () => [1, 1], end: () => [1, 2], lead: 21,
    t: hw('ראש השנה', 'ר"ה', 'ימים נוראים', 'שופר', 'תקיעת שופר', 'תשליך'), c: hw('ראש השנה', 'ימים נוראים'), neg: hw('מסכת ראש השנה') },
  { id: 'kippur', name: 'יום הכיפורים', icon: '🤍', start: () => [1, 10], end: () => [1, 10], lead: 7,
    t: hw('יום כיפור', 'יום הכיפורים', 'יום כפור', 'יום הכפורים', 'יוה"כ', 'יו"כ', 'עשרת ימי תשובה', 'שבת שובה', 'שבת תשובה', 'כל נדרי', 'ספר יונה'),
    c: hw('יום כיפור', 'יום הכיפורים') },
  { id: 'sukkot', name: 'סוכות ושמחת תורה', icon: '🌿', start: () => [1, 15], end: () => [1, 22], lead: 10,
    t: hw('סוכות', 'סוכה', 'ארבעת המינים', 'ארבעה מינים', 'שמיני עצרת', 'שמחת תורה', 'הושענא רבה', 'הושענות', 'שמחת בית השואבה', 'אושפיזין'),
    c: hw('סוכות', 'שמחת תורה', 'שמיני עצרת'), neg: hw('מסכת סוכה') },
  { id: 'chanuka', name: 'חנוכה', icon: '🕎', start: () => [3, 25], len: 8, lead: 14,
    t: hw('חנוכה', 'דחנוכה', 'חנוכת', 'חשמונא[יהםת]+', 'מתתיהו', 'מכבים', 'פך השמן', 'על הניסים', 'אנטיוכוס'), c: hw('חנוכה'),
    neg: /חנוכת[\s\-]+(?:הבית|התערוכה|המשכן|המקדש|המזבח|בית)/ },
  { id: 'tu', name: 'ט"ו בשבט', icon: '🌳', start: () => [5, 15], end: () => [5, 15], lead: 10,
    t: hw('ט"ו בשבט', 'טו בשבט', 'חמשה עשר בשבט', 'ראש השנה לאילנות'), c: hw('ט"ו בשבט', 'טו בשבט') },
  { id: 'purim', name: 'פורים וארבע פרשיות', icon: '🎭', start: h => [h.adar, 14], end: h => [h.adar, 15], lead: 21,
    t: hw('פורים', 'מגילת אסתר', 'מגילה בגולה', 'משלוח מנות', 'מתנות לאביונים', 'תענית אסתר', 'ארבע פרשיות', 'פרשת זכור', 'פרשת שקלים', 'פרשת פרה', 'פרשת החודש',
      'שבת זכור', 'שבת שקלים', 'חודש אדר', 'משנכנס אדר'),
    c: hw('פורים', 'מגילת אסתר', 'תענית אסתר', 'ארבע פרשיות') },
  { id: 'pesach', name: 'פסח', icon: '🍷', start: h => [h.leap ? 8 : 7, 15], end: h => [h.leap ? 8 : 7, 21], lead: 30,
    t: hw('פסח', 'הגדה של פסח', 'ההגדה', 'ליל הסדר', 'יציאת מצרים', 'חמץ', 'מצה', 'שבת הגדול', 'קריעת ים סוף', 'שביעי של פסח'), c: hw('פסח'),
    neg: hw('פסח שני', 'מסכת פסחים') },
  { id: 'omer', name: 'ספירת העומר', icon: '🌾', start: h => [h.leap ? 8 : 7, 16], end: h => [h.leap ? 10 : 9, 5], lead: 0,
    t: hw('ספירת העומר', 'העומר', 'ל"ג בעומר', 'לג בעומר', 'רבי שמעון בר יוחאי', 'רשב"י', 'תלמידי רבי עקיבא'), c: hw('ספירת העומר', 'עומר') },
  { id: 'atzmaut', name: 'ימי הזיכרון, העצמאות וירושלים', icon: '🇮🇱', start: h => [h.leap ? 8 : 7, 27], end: h => [h.leap ? 9 : 8, 28], lead: 7, national: true,
    t: hw('יום העצמאות', 'יום ירושלים', 'יום הזיכרון', 'יום הזכרון', 'יום השואה', 'הקמת המדינה', 'שחרור ירושלים', 'איחוד ירושלים'),
    c: hw('יום העצמאות', 'יום ירושלים', 'יום הזיכרון', 'זיכרון ועצמאות', 'יום השואה') },
  { id: 'shavuot', name: 'שבועות', icon: '📜', start: h => [h.leap ? 10 : 9, 6], end: h => [h.leap ? 10 : 9, 6], lead: 10,
    t: hw('שבועות', 'מתן תורה', 'מגילת רות', 'מעמד הר סיני', 'קבלת התורה'), c: hw('שבועות ומתן תורה', 'חג השבועות'),
    neg: hw('שלושת השבועות', 'שלשת השבועות', 'מסכת שבועות', 'נדרים שבועות', 'שבועות ונדרים', 'שלש שבועות', 'שבועת', 'שבועה') },
  { id: 'tisha', name: 'בין המצרים ותשעה באב', icon: '🕊️', start: h => [h.leap ? 11 : 10, 17], end: h => [h.leap ? 12 : 11, 10], lead: 7,
    t: hw('תשעה באב', "ט' באב", 'ט באב', 'בין המצרים', 'שלושת השבועות', 'שלשת השבועות', 'החורבן', 'חורבן הבית', 'חורבן בית המקדש', 'מגילת איכה', 'קינות', 'י"ז בתמוז'),
    c: hw('תשעה באב', 'בין המצרים', 'שלושת השבועות', 'שלשת השבועות', 'מגילת איכה') },
];
// civil dates (Israel) of every Hebrew [month, day] within ±450 days of today, keyed "y|m|d"
let HC = { key: '', map: null };
function hebCal(t0) {
  const key = String(t0); if (HC.key === key) return HC.map;
  const map = new Map();
  for (let ms = t0 - 450 * DAY; ms <= t0 + 450 * DAY; ms += DAY) { const h = hebOf(ms); const k = h.y + '|' + h.m + '|' + h.d; if (!map.has(k)) map.set(k, { ms, dow: new Date(ms).getUTCDay(), h }) }
  HC = { key, map }; return map;
}
function holWindow(H, t0) {
  const cal = hebCal(t0), th = hebOf(t0);
  let best = null;
  for (const y of [th.y - 1, th.y, th.y + 1]) {
    const hy = { leap: hebLeap(y), adar: hebLeap(y) ? 7 : 6 };
    const [sm, sd] = H.start(hy); const s = cal.get(y + '|' + sm + '|' + sd); if (!s) continue;
    let e;
    if (H.len) e = { ms: s.ms + (H.len - 1) * DAY };
    else { const [em, ed] = H.end(hy); e = cal.get(y + '|' + em + '|' + ed) }
    if (!e) continue;
    let from = s.ms - (H.lead || 0) * DAY;
    if (H.from) { const [fm, fd] = H.from(hy); const f = cal.get(y + '|' + fm + '|' + fd); if (f) from = f.ms }
    let end = e.ms;
    if (H.national) {   // civil days move to avoid Shabbat: Yom HaShoah (Thu if Fri), Yom HaZikaron/Atzmaut (Wed if Thu/Fri), Yom Yerushalayim (Thu if Fri/Shabbat)
      const dow = ms => new Date(ms).getUTCDay();
      if (dow(s.ms) === 5) from -= DAY;
      if (dow(end) === 5 || dow(end) === 6) end -= dow(end) === 5 ? DAY : 2 * DAY;
    }
    const w = { start: s.ms, end, from };
    if (t0 >= from && t0 <= end) return { ...w, active: true };
    if (t0 < from && (!best || from < best.from)) best = w;
  }
  return best ? { ...best, active: false } : null;
}
function activeHolidays(t0 = todayMs()) {
  return HOLIDAYS.map(H => ({ H, w: holWindow(H, t0) })).filter(x => x.w && x.w.active)
    .sort((a, b) => (a.w.start - b.w.start) || (a.w.end - b.w.end));
}
// matching: title keywords, or a tag / category named after the holiday; `neg` drops known false friends
// (e.g. "חנוכת הבית" is not Hanukkah) unless the shiur sits in a category of that holiday.
function holCatSegs(s) { return catPath(s.cat).slice(1).map(c => hnorm(c.title)) }
const ELUL_DATE = /(?:מתאריך|מיום)\s[^|]{0,30}אלול|(?:^|[\s\-|])[א-ת]{1,2}"?[א-ת]?\s+ב?אלול\s+תש/g;
function holMatch(H, s) {
  const title = hnorm(s.title), tg = (s.tags || []).map(hnorm), segs = holCatSegs(s);
  let tTitle = title;
  // Elul: a date stamp like "שיעור מתאריך כ״ו באלול תשס״ו" is not a shiur about Elul
  if (H.dateOnly) tTitle = title.replace(ELUL_DATE, ' ');
  const inTitle = H.t.test(tTitle), inTag = tg.some(x => H.c.test(x)), inCat = segs.some(x => H.c.test(x));
  if (!inTitle && !inTag && !inCat) return false;
  if (H.neg) {
    const full = [tTitle, ...tg, ...segs].join(' ');
    if (H.neg.test(full) && !(inCat && !segs.some(x => H.neg.test(x)))) return false;
  }
  return true;
}
const holShiurim = H => byRav(DB.shiurim).filter(s => holMatch(H, s));
const holById = id => HOLIDAYS.find(H => H.id === id);
const hebDayLabel = ms => { const h = hebOf(ms); const M = { Tishri: 'תשרי', Heshvan: 'חשוון', Kislev: 'כסלו', Tevet: 'טבת', Shevat: 'שבט', Adar: 'אדר', 'Adar I': 'אדר א׳', 'Adar II': 'אדר ב׳', Nisan: 'ניסן', Iyar: 'אייר', Sivan: 'סיוון', Tamuz: 'תמוז', Av: 'אב', Elul: 'אלול' }; const D = ['', 'א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ז׳', 'ח׳', 'ט׳', 'י׳', 'י״א', 'י״ב', 'י״ג', 'י״ד', 'ט״ו', 'ט״ז', 'י״ז', 'י״ח', 'י״ט', 'כ׳', 'כ״א', 'כ״ב', 'כ״ג', 'כ״ד', 'כ״ה', 'כ״ו', 'כ״ז', 'כ״ח', 'כ״ט', 'ל׳']; return D[h.d] + ' ב' + (M[h.name] || h.name) };
function holWhen(w, t0) {
  if (t0 < w.start) { const n = Math.round((w.start - t0) / DAY); return n === 1 ? 'מתחיל מחר' : 'בעוד ' + n + ' ימים' }
  if (w.end > w.start) return 'עכשיו · עד ' + hebDayLabel(w.end);
  return 'היום';
}
// at most 2 holiday cards: holidays in progress first (the one that ends soonest first), then the nearest upcoming
function shownHolidays(t0 = todayMs()) {
  const act = activeHolidays(t0).filter(({ H }) => holShiurim(H).length);
  const now = act.filter(x => t0 >= x.w.start).sort((a, b) => a.w.end - b.w.end);
  const soon = act.filter(x => t0 < x.w.start).sort((a, b) => a.w.start - b.w.start);
  return [...now, ...soon].slice(0, 2);
}
function holCards() {
  const t0 = todayMs();
  return shownHolidays(t0).map(({ H, w }) => `<a class="parcard holcard" href="#/chag/${H.id}"><div class="lbl">${esc(holWhen(w, t0))}</div>
    <div class="nm">${H.icon} ${esc(H.name)}</div><div class="lbl">${holShiurim(H).length} שיעורים ›</div></a>`).join('');
}
function shortcutCards() { const p = parCard(), h = holCards(); return h ? `<div class="scards">${p}${h}</div>` : p }

// ---------- series helpers ----------
function indexSeries() {
  seriesById = {}; seriesByUid = {}; seriesByRav = {};
  (DB.series || []).forEach(ser => {
    ser.items = (ser.items || []).filter(u => byUid[u]);
    if (ser.items.length < 2) return;
    seriesById[ser.id] = ser;
    (seriesByRav[ser.rav] = seriesByRav[ser.rav] || []).push(ser);
    ser.items.forEach((u, i) => { if (!seriesByUid[u]) seriesByUid[u] = { ser, i } });
  });
}
// ---------- v66: series belong to topics ----------
// Each series gets one topic: the top-level topic most of its shiurim are classified under; if the shiurim carry no clear
// topic, the series name, its source category and finally the episode titles are checked for topic keywords.
// A series that fits no topic goes to "אחר" (#/topics/other). It is always listed under the series button (#/series).
let seriesTopic = {}, seriesByTopic = {};
const SER_KW = [
  ['chasidut', /חסידות|חסידי|תניא|ליקוטי מוהר|רבי נחמן|ר' נחמן|בעל שם טוב|בעש["״]ט|שפת אמת|מי השילוח|קבצנים|סיפורי מעשיות|קוצק|איזביצ|פשיסח|רבי צדוק|ברסלב|חב["״]ד|אדמו["״]ר/],
  ['kabbala', /קבלה|זוהר(?! מאור)|ספירות|האר["״]י|עץ חיים|תורת הסוד|מיסטיקה|צמצום/],
  ['kook', /הרב קוק|הראי["״]ה|ראי["״]ה|עין אי["״]ה|אורות|לנבוכי הדור/],
  ['musar', /מוסר|מידות|מסילת ישרים|חובות הלבבות|שערי תשובה/],
  ['gemara', /גמרא|תלמוד|סוגי|מסכת|דף יומי|למדנ|פרק הכונס|פרק הזהב|אוקימתות|מיגו/],
  ['mishna', /משניות|משנה(?! תורה| ברורה)|פרקי אבות/],
  ['halacha', /הלכה|הלכות|הלכתי|פסיק|שו["״]ע|שולחן ערוך|מצוות|מצוה|מצווה|גיור|חילול שבת/],
  ['parasha', /פרשת|פרשה|מדרש רבה/],
  ['chag', /חנוכה|פורים|פסח|סוכות|שבועות|ראש השנה|יום כיפור|יום הכיפורים|תשעה באב|אלול|תשובה|סליחות|הושענא|ל["״]ג בעומר|יום העצמאות|חגים|מועדים/],
  ['tanach', /תנ["״]ך|נביאים|נביא|ספר (בראשית|שמות|ויקרא|במדבר|דברים|שמואל|מלכים|יהושע|שופטים|ישעיהו|ירמיהו|יחזקאל|תהילים|איוב)|מגילת|תהילים|תהלים|ישעיהו|ירמיהו|יחזקאל|שמואל|מלכים|יהושע|שופטים|איוב|משלי|קהלת|דניאל|עזרא|נחמיה|דברי הימים|שיר השירים|פרקי אלישע/],
  ['emuna', /אמונה|מחשב|הגות|פילוסופ|אפלטונ|לוגיק|ספק|אפיסטמ|רצון חופשי|בחירה|סולובייצ|שג["״]ר|משיחיות|נבואה|תארים|מטאפיז|אתיקה|שכל|מהות/],
  ['tefila', /תפילה|תפילת|סידור|פיוט|ברכות השחר/],
  ['eretz', /ארץ ישראל|ציונות|מדינת ישראל/],
  ['chinuch', /חינוך|הורים|זוגיות|משפחה|נישואין/],
  ['current', /מלחמה|חטופים|אקטואלי|קורונה|גלצ|שאלה קשה/],
];
const SER_BOOKS = ['בראשית', 'שמות', 'ויקרא', 'במדבר', 'דברים', 'יהושע', 'שופטים', 'שמואל', 'מלכים', 'ישעיהו', 'ירמיהו', 'יחזקאל', 'תהילים', 'איוב', 'משלי', 'קהלת', 'יונה', 'רות', 'אסתר', 'דניאל', 'עזרא', 'נחמיה'];
const SER_MAS = ['ברכות', 'שבת', 'עירובין', 'פסחים', 'יומא', 'סוכה', 'ביצה', 'חגיגה', 'יבמות', 'כתובות', 'נדרים', 'נזיר', 'סוטה', 'גיטין', 'קידושין', 'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'מכות', 'שבועות', 'עבודה זרה', 'זבחים', 'מנחות', 'חולין', 'תמורה', 'תמיד', 'נידה'];
function serKw(text) {
  text = String(text || '');
  for (const [id, re] of SER_KW) if (re.test(text)) return id;
  const t = text.trim();
  if (SER_BOOKS.some(b => new RegExp('^' + b + "( [אב]['׳]?)?$").test(t))) return 'tanach';
  if (SER_MAS.includes(t)) return 'gemara';
  return null;
}
function seriesTopicOf(ser) {
  const its = ser.items.map(u => byUid[u]).filter(Boolean), n = its.length || 1;
  const cnt = {};
  its.forEach(x => new Set((x.tp || []).filter(t => !t.includes(':'))).forEach(t => cnt[t] = (cnt[t] || 0) + 1));
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] / n >= 0.3) return top[0];
  const byTitle = serKw(ser.title); if (byTitle) return byTitle;
  const pc = {};
  its.forEach(x => { const k = serKw(catPath(x.cat).slice(1).map(c => c.title).join(' / ')); if (k) pc[k] = (pc[k] || 0) + 1 });
  const pcTop = Object.entries(pc).sort((a, b) => b[1] - a[1])[0];
  if (pcTop && pcTop[1] / n >= 0.5) return pcTop[0];
  if (top && top[1] / n >= 0.15) return top[0];
  const ec = {};
  its.forEach(x => { const k = serKw(x.title); if (k) ec[k] = (ec[k] || 0) + 1 });
  const ecTop = Object.entries(ec).sort((a, b) => b[1] - a[1])[0];
  if (ecTop && ecTop[1] / n >= 0.4) return ecTop[0];
  return 'other';
}
function indexSeriesTopics() {
  seriesTopic = {}; seriesByTopic = {};
  Object.values(seriesById).forEach(ser => {
    const t = seriesTopicOf(ser); seriesTopic[ser.id] = t;
    (seriesByTopic[t] = seriesByTopic[t] || []).push(ser);
  });
}
const topicLabel = id => id === 'other' ? 'אחר' : topicName(id);
// series shown inside a topic: for a top-level topic, the series assigned to it; for a sub-topic, series of the parent
// whose shiurim are mostly in that sub-topic (or whose name mentions it)
function topicSeries(id, rav) {
  const t = DB.topics.find(x => x.id === id);
  let arr;
  if (id === 'other') arr = seriesByTopic.other || [];
  else if (!t) return [];
  else if (!t.parent) arr = seriesByTopic[id] || [];
  else {
    const nm = t.name.replace(/^מסכת\s+/, '');
    arr = (seriesByTopic[t.parent] || []).concat(seriesByTopic.other || []).filter(ser => {
      const its = ser.items.map(u => byUid[u]).filter(Boolean);
      const k = its.filter(x => (x.tp || []).includes(id)).length;
      return (its.length && k / its.length >= 0.3) || ser.title.includes(nm);
    });
  }
  return rav ? arr.filter(s => s.rav === rav) : arr;
}
function topicSeriesSection(id) {
  const arr = topicSeries(id, curRav());
  if (!arr.length) return '';
  return '<h2 class="sec">סדרות בנושא (' + arr.length + ')</h2>' + pagedSeries(arr, 'ts' + id + curRav(), !curRav(), 6);
}

function serProgress(ser) {
  const pos = positions();
  let heard = 0, lastIdx = -1, lastAt = 0;
  ser.items.forEach((u, i) => {
    const p = pos[u];
    if (p && p.t > 15) {
      heard++;
      if ((p.at || 0) > lastAt) { lastAt = p.at || 0; lastIdx = i }
    }
  });
  return { heard, lastIdx };
}
function seriesCard(ser, showRav) {
  const { heard } = serProgress(ser);
  const pct = heard ? Math.round(heard / ser.items.length * 100) : 0;
  return `<a class="ser-card" href="#/series/${encodeURIComponent(ser.id)}">
    <div class="ser-top"><span class="ser-lbl">סדרה</span><span class="ser-cnt">${ser.items.length} שיעורים</span></div>
    <div class="ser-t">${esc(ser.title)}</div>
    ${showRav ? `<div class="ser-rav">${av(ser.rav)}<span>${esc(ravName(ser.rav))}</span></div>` : ''}
    ${heard ? `<div class="ser-pr"><span>${heard} מתוך ${ser.items.length} נשמעו</span><div class="prog"><i style="width:${pct}%"></i></div></div>` : ''}
  </a>`;
}
function featuredSeries(limit = 6) {
  const all = (DB.series || []).filter(s => seriesById[s.id]);
  const out = [], usedRav = new Set();
  for (const s of all) {
    if (out.length >= limit) break;
    if (s.num && !usedRav.has(s.rav)) { out.push(s); usedRav.add(s.rav) }
  }
  for (const s of all) {
    if (out.length >= limit) break;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}
function seriesEpisodeItem(s, idx) {
  const p = positions()[s.uid];
  const pct = p && p.d ? Math.min(100, p.t / p.d * 100) : 0;
  const done = p && p.d && p.t >= p.d - 20;
  return `<a class="item ep-item${done ? ' ep-done' : ''}" href="#/s/${encodeURIComponent(s.uid)}">
    <div class="ep-num" aria-label="שיעור ${idx + 1}">${done ? '✓' : idx + 1}</div>
    <div class="body"><div class="title">${esc(s.title)}</div>
      <div class="meta">${s.date ? esc(fmtDate(s.date)) : ''}${s.duration ? (s.date ? ' · ' : '') + fmtTime(s.duration) : ''}</div>${badges(s)}
      ${pct ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}</div></a>`;
}
function shiurSeriesBox(uid) {
  const ref = seriesByUid[uid];
  if (!ref) return '';
  const { ser, i } = ref, n = ser.items.length;
  const prev = i > 0 ? byUid[ser.items[i - 1]] : null;
  const next = i < n - 1 ? byUid[ser.items[i + 1]] : null;
  return `<section class="ser-box" aria-label="סדרת שיעורים">
    <div class="ser-box-head">
      <div><span class="ser-lbl">חלק מסדרה</span> <a class="ser-box-title" href="#/series/${encodeURIComponent(ser.id)}">${esc(ser.title)}</a></div>
      <span class="ser-pos">שיעור ${i + 1} מתוך ${n}</span>
    </div>
    <div class="ser-nav">
      ${prev ? `<a class="ser-nav-btn" href="#/s/${encodeURIComponent(prev.uid)}"><span class="ser-nav-dir">› השיעור הקודם</span><span class="ser-nav-t">${esc(prev.title)}</span></a>` : '<span class="ser-nav-empty"></span>'}
      ${next ? `<a class="ser-nav-btn ser-nav-next" href="#/s/${encodeURIComponent(next.uid)}"><span class="ser-nav-dir">השיעור הבא ‹</span><span class="ser-nav-t">${esc(next.title)}</span></a>` : '<span class="ser-nav-empty"></span>'}
    </div>
    <div class="ser-box-foot"><a href="#/series/${encodeURIComponent(ser.id)}">כל ${n} השיעורים בסדרה ›</a></div>
  </section>`;
}
let _serDeb;
window._serF = v => {
  clearTimeout(_serDeb);
  _serDeb = setTimeout(() => {
    setF('sq', v.trim());
    const el = $('#serQ');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
  }, 220);
};
function pagedSeries(arr, key, showRav, step = 36) {
  const n = window['_ns_' + key] || step;
  return `<div class="ser-grid">${arr.slice(0, n).map(s => seriesCard(s, showRav)).join('')}</div>` +
    (arr.length > n ? `<button class="more" onclick="window['_ns_${key}']=${n + step};render()">הצג עוד (${arr.length - n})</button>` : '');
}
// ---------- v66: main menu ----------
const MI = {
  rav: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c.6-3.8 3.6-6 7.2-6s6.6 2.2 7.2 6"/></svg>',
  topic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h6.5a2 2 0 0 1 2 2V19a2 2 0 0 0-2-1.5H4z"/><path d="M20 5.5h-6.5a2 2 0 0 0-2 2V19a2 2 0 0 1 2-1.5H20z"/></svg>',
  par: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v16l-5-3-5 3z"/></svg>',
  ser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/><circle cx="18" cy="17" r="1.6"/></svg>',
};
function mainMenu() {
  const w = currentParasha();
  const nr = DB.ravs.filter(x => x.count).length, nt = DB.topics.filter(t => !t.parent).length;
  const card = (href, ic, t, sub) => '<a class="mcard" href="' + href + '"><span class="mi">' + MI[ic] + '</span><span class="mt">' + t + '</span><span class="ms">' + sub + '</span></a>';
  return '<nav class="mmenu" aria-label="תפריט ראשי">' +
    card('#/cat', 'rav', 'רבנים', nr + ' רבנים') +
    card('#/topics', 'topic', 'נושאים', 'חסידות, קבלה ועוד · ' + nt + ' נושאים') +
    card('#/par', 'par', 'פרשת שבוע', w && w.name ? esc(w.name) : 'לפי פרשות') +
    '</nav>';
}
function seriesEntry() {
  const n = Object.keys(seriesById).length;
  if (!n) return '';
  return '<a class="serentry" href="#/series"><span class="mi">' + MI.ser + '</span><span class="se-t"><b>סדרות שיעורים</b><span>' + n + ' סדרות, מסודרות לפי נושאים</span></span><span class="se-go" aria-hidden="true">‹</span></a>';
}
function ravFilterNote() {
  const r = curRav();
  return r ? '<div class="rnote">מסונן לפי: <b>' + esc(ravName(r)) + '</b> <a onclick="setRav(\'\')">הצג את כל הרבנים ✕</a></div>' : '';
}
function mineLinks() {
  const nf = favs().filter(u => byUid[u]).length;
  return '<nav class="mine" aria-label="האזור האישי"><a href="#/fav">★ מועדפים' + (nf ? ' <b>' + nf + '</b>' : '') + '</a><a href="#/notes">✎ הערות ושלי</a></nav>';
}

const views = {
  series(id) {
    if (id) {
      const ser = seriesById[id];
      if (!ser) return '<div class="empty">הסדרה לא נמצאה</div>';
      const eps = ser.items.map(u => byUid[u]).filter(Boolean);
      const { heard, lastIdx } = serProgress(ser);
      const resumeIdx = lastIdx >= 0 ? lastIdx : 0;
      const resumeShiur = eps[resumeIdx];
      const hm = mOf();
      const shown = eps.map((s, idx) => ({ s, idx })).filter(({ s }) => mOk(s, hm));
      const serCrumbs = `<nav class="crumbs"><a href="#/">בית</a><span class="sep">›</span><a href="#/cat/rav:${encodeURIComponent(ser.rav)}">${esc(ravName(ser.rav))}</a><span class="sep">›</span><a href="#/series?r=${encodeURIComponent(ser.rav)}">סדרות</a></nav>`;
      return serCrumbs +
        `<div class="ser-hero">
          <div class="ser-top"><span class="ser-lbl">סדרת שיעורים</span><span class="ser-cnt">${eps.length} שיעורים</span></div>
          <h1 class="page">${esc(ser.title)}</h1>
          <div class="ser-rav"><a href="#/cat/rav:${encodeURIComponent(ser.rav)}">${av(ser.rav)}<span>${esc(ravName(ser.rav))}</span></a>${heard ? ` · <span class="muted">${heard} מתוך ${eps.length} נשמעו</span>` : ''}</div>
          ${resumeShiur ? `<div class="prow" style="margin-top:12px"><a class="btn pri" href="#/s/${encodeURIComponent(resumeShiur.uid)}">${lastIdx >= 0 ? `▶ המשך משיעור ${resumeIdx + 1}` : '▶ התחל מהשיעור הראשון'}</a></div>` : ''}
        </div>` +
        mseg(eps) +
        `<h2 class="sec">שיעורי הסדרה (${shown.length})</h2>` +
        (shown.length ? `<div class="list">${shown.map(({ s, idx }) => seriesEpisodeItem(s, idx)).join('')}</div>` : '<div class="empty">אין שיעורים מסוג זה בסדרה</div>');
    }
    const r = curRav();
    const sq = (Q.get('sq') || '').trim();
    let arr = r ? (seriesByRav[r] || []) : (DB.series || []).filter(s => seriesById[s.id]);
    if (sq) {
      const ws = sq.split(/\s+/);
      arr = arr.filter(s => { const hay = s.title + ' ' + ravName(s.rav); return ws.every(w => hay.includes(w)) });
    }
    if (!r && !sq && !Q.get('flat')) {
      const order = DB.topics.filter(t => !t.parent).map(t => t.id).concat('other');
      let h = ravChips() + '<h1 class="page">סדרות שיעורים</h1>' +
        '<div class="muted">' + arr.length + ' סדרות · ' + arr.reduce((a, s) => a + s.items.length, 0) + ' שיעורים · לפי נושאים · <a onclick="setF(&quot;flat&quot;,&quot;1&quot;)">הצג כרשימה אחת</a></div>' +
        '<div class="ser-filter"><input type="search" id="serQ" placeholder="סינון סדרות לפי שם…" value="" oninput="window._serF(this.value)"></div>';
      order.forEach(t => { const g = arr.filter(x => seriesTopic[x.id] === t); if (g.length) h += '<h2 class="sec">' + esc(topicLabel(t)) + ' (' + g.length + ') <a href="#/topics/' + encodeURIComponent(t) + '">לנושא ›</a></h2>' + pagedSeries(g, 'stg' + t, true, 6) });
      return h;
    }
    return ravChips() +
      `<h1 class="page">סדרות שיעורים${r ? ' · ' + esc(ravName(r)) : ''}</h1>` +
      `<div class="muted">${arr.length} סדרות · ${arr.reduce((a, s) => a + s.items.length, 0)} שיעורים${!r && !sq ? ` · <a onclick="setF('flat','')">הצג לפי נושאים</a>` : ''}</div>` +
      `<div class="ser-filter"><input type="search" id="serQ" placeholder="סינון סדרות לפי שם…" value="${esc(sq)}" oninput="window._serF(this.value)"></div>` +
      (arr.length ? pagedSeries(arr, 'all' + r + sq, !r, 36) : '<div class="empty">לא נמצאו סדרות תואמות</div>');
  },
  chag(id) {
    const H = holById(id); if (!H) return '<div class="empty">החג לא נמצא</div>';
    const t0 = todayMs(), w = holWindow(H, t0), pool = holShiurim(H);
    const when = w && t0 >= w.from && t0 <= w.end ? holWhen(w, t0) : '';
    return `<nav class="crumbs"><a href="#/">בית</a><span class="sep">›</span><span>חגים ומועדים</span></nav>` + ravChips() +
      `<h1 class="page">${H.icon} ${esc(H.name)}${when ? ` <span class="badge">${esc(when)}</span>` : ''}</h1>` +
      (pool.length ? list(DB.shiurim.filter(s => holMatch(H, s)), 'chag' + H.id, false) : '<div class="empty">אין עדיין שיעורים לחג זה</div>');
  },
  topics(id) {
    const base = byRav(DB.shiurim);
    if (!id) {
      const n = base.filter(s => s.tp).length;
      const oth = topicSeries('other', curRav()).length;
      return ravChips() + '<h1 class="page">נושאים</h1><div class="muted">' + n + ' מתוך ' + base.length + ' שיעורים מסווגים לנושא · כל נושא כולל את הסדרות שלו</div>' +
        topicTiles(DB.topics.filter(t => !t.parent).map(t => t.id), base, oth) + seriesEntry();
    }
    if (id === 'other') {
      const arr = topicSeries('other', curRav());
      return '<nav class="crumbs"><a href="#/">בית</a><span class="sep">›</span><a href="#/topics">נושאים</a></nav>' + ravChips() +
        '<h1 class="page">אחר</h1><div class="muted">סדרות שלא שויכו לנושא מסוים</div>' +
        (arr.length ? pagedSeries(arr, 'tsother' + curRav(), !curRav(), 36) : '<div class="empty">אין סדרות כאן</div>');
    }
    const t = DB.topics.find(x => x.id === id); if (!t) return '<div class="empty">נושא לא נמצא</div>';
    const kids = DB.topics.filter(x => x.parent === id).map(x => x.id);
    const pool = DB.shiurim.filter(s => (s.tp || []).includes(id));
    return `<nav class="crumbs"><a href="#/">בית</a><span class="sep">›</span><a href="#/topics">נושאים</a>${t.parent ? `<span class="sep">›</span><a href="#/topics/${encodeURIComponent(t.parent)}">${esc(topicName(t.parent))}</a>` : ''}</nav>` +
      ravChips() + `<h1 class="page">${esc(t.name)}</h1>` + (id === 'parasha' ? '<p><a class="btn" href="#/par">לתצוגת הפרשות ›</a></p>' : '') +
      (kids.length ? `<h2 class="sec">תתי־נושאים</h2>` + topicTiles(kids, base) : '') + topicSeriesSection(id) + `<h2 class="sec">שיעורים</h2>` + list(pool, 'tp' + id, true);
  },
  par(i) {
    const cur = (currentParasha() || { par: [] }).par;
    if (i === '' || i === undefined) {
      const wk = currentParasha() || { par: [], name: '' };
      const wkS = DB.shiurim.filter(s => (s.par || []).some(x => wk.par.includes(x)));
      let h = ravChips() + shortcutCards() + `<h1 class="page">פרשת השבוע</h1>`;
      if (wk.par.length) h += `<h2 class="sec pwk">${esc(wk.name)} <span class="badge">השבוע</span>` +
        (wk.par.length === 1 ? ` <a href="#/par/${wk.par[0]}">לעמוד הפרשה ›</a>` : ' ' + wk.par.map(x => `<a href="#/par/${x}">פרשת ${esc(DB.parashot[x].name)} ›</a>`).join(' ')) + `</h2>` +
        (byRav(wkS).length ? parList(wkS, 'parw' + wk.par.join('_')) : '<div class="empty">אין עדיין שיעורים לפרשה זו</div>');
      h += '<h2 class="sec">כל הפרשות</h2>';
      ['בראשית', 'שמות', 'ויקרא', 'במדבר', 'דברים'].forEach(book => {
        h += `<h2 class="sec">ספר ${book}</h2><div class="pgrid">` + DB.parashot.map((p, k) => [p, k]).filter(([p]) => p.book === book).map(([p, k]) => {
          const n = parShiurim(k).length;
          return `<a class="ptile ${cur.includes(k) ? 'cur' : ''} ${n ? '' : 'none'}" href="#/par/${k}"><span>${esc(p.name)}</span><b>${n}</b></a>`;
        }).join('') + '</div>';
      });
      return h;
    }
    i = +i; const p = DB.parashot[i]; if (!p) return '<div class="empty">פרשה לא נמצאה</div>';
    const plist = parShiurim(i);
    const nav = `<div class="prow">${i > 0 ? `<a class="btn" href="#/par/${i - 1}">› פרשת ${esc(DB.parashot[i - 1].name)}</a>` : ''}<span style="flex:1"></span>${i < 53 ? `<a class="btn" href="#/par/${i + 1}">פרשת ${esc(DB.parashot[i + 1].name)} ‹</a>` : ''}</div>`;
    return `<nav class="crumbs"><a href="#/">בית</a><span class="sep">›</span><a href="#/par">פרשת השבוע</a><span class="sep">›</span><span>ספר ${esc(p.book)}</span></nav>` + ravChips() +
      `<h1 class="page">פרשת ${esc(p.name)}${cur.includes(i) ? ' <span class="badge">השבוע</span>' : ''}</h1>` + nav +
      (plist.length ? parList(DB.shiurim.filter(s => (s.par || []).includes(i)), 'par' + i) : '<div class="empty">אין עדיין שיעורים לפרשה זו</div>') + nav;
  },
  home() {
    const pos = positions();
    const cont = Object.entries(pos).filter(([u]) => !curRav() || (byUid[u] || {}).rav === curRav()).filter(([u, p]) => byUid[u] && p.d && p.t > 15 && p.t < p.d - 20)
      .sort((a, b) => b[1].at - a[1].at).slice(0, 5).map(([u]) => byUid[u]);
    const r = curRav();
    let h = skCard() + mainMenu() + ravFilterNote() + shortcutCards() + seriesEntry() + mineLinks();
    const rc = recents(), recent = Object.keys(rc).filter(u => byUid[u] && (!curRav() || byUid[u].rav === curRav())).sort((a, b) => rc[b] - rc[a]).slice(0, 10).map(u => byUid[u]);
    if (recent.length) h += '<h2 class="sec">לאחרונה</h2><div class="list">' + recent.map(item).join('') + '</div>';
    else if (cont.length) h += '<h2 class="sec">המשך האזנה</h2><div class="list">' + cont.map(item).join('') + '</div>';
    if (r && DB.categories['rav:' + r]) {
      const rs = seriesByRav[r] || [];
      if (rs.length) h += '<h2 class="sec">סדרות (' + rs.length + ') <a href="#/series?r=' + encodeURIComponent(r) + '">כל הסדרות ›</a></h2><div class="ser-grid">' + rs.slice(0, 6).map(s => seriesCard(s, false)).join('') + '</div>';
      h += '<h2 class="sec">נושאים <a href="#/cat/rav:' + r + '">הכול</a></h2>' + tiles(DB.categories['rav:' + r].children.slice(0, 12));
    }
    const all = byRav(DB.shiurim), hm = mOf();
    h += '<h2 class="sec">שיעורים אחרונים</h2>' + mseg(all) + pagedList(all.filter(s => mOk(s, hm)), 'home' + r + hm, 15);
    return h;
  },
  cat(id) {
    if (!id) {
      if (curRav()) id = 'rav:' + curRav();
      else return ravChips() + `<h1 class="page">רבנים</h1>` + tiles(DB.ravs.filter(x => x.count).map(x => 'rav:' + x.id)) + extrasSec();
    }
    const c = DB.categories[id]; if (!c) return `<div class="empty">הנושא לא נמצא</div>`;
    const path = catPath(id);
    let h = crumbs(path.slice(0, -1)) + `<h1 class="page">${esc(c.title)}</h1><div class="muted">${c.count} ${isSk(id) ? 'סרטונים' : 'שיעורים'}</div>`;
    if (c.rav && (seriesByRav[c.rav] || []).length) {
      const rs = seriesByRav[c.rav];
      h += `<h2 class="sec">סדרות (${rs.length}) <a href="#/series?r=${encodeURIComponent(c.rav)}">כל הסדרות ›</a></h2><div class="ser-grid">${rs.slice(0, 6).map(s => seriesCard(s, false)).join('')}</div>`;
    }
    if (c.children.length) h += `<h2 class="sec">תתי־נושאים</h2>` + tiles(c.children);
    if (isSk(id)) return c.children.length ? h : h + `<h2 class="sec">סרטונים</h2>` + pagedList(DB.all.filter(s => s.cat === id), 'sk' + id, 100);
    let own = DB.all.filter(s => s.cat === id);
    if (own.some(s => s.o != null)) own = own.slice().sort((a, b) => ((a.o ?? 9999) - (b.o ?? 9999)) || (a.date || '').localeCompare(b.date || ''));
    const lst = own.length ? own : descendantsShiurim(id);
    h += `<h2 class="sec">${own.length ? 'שיעורים' : 'כל השיעורים בנושא'}</h2>` + list(lst, 'c' + id, !own.length);
    return h;
  },
  search(q) {
    q = (q || '').trim(); $('#q').value = q;
    if (!q) return `<div class="empty">הקלידו מילה לחיפוש בכותרות ובתגיות השיעורים</div>`;
    const words = q.split(/\s+/);
    if (!TRSEARCH) { fetch('data/transcripts-search.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { TRSEARCH = j; render() }).catch(() => TRSEARCH = {}); TRSEARCH = {} }
    const inTr = s => (s.tr && TRSEARCH[s.c] && words.every(w => TRSEARCH[s.c].includes(w))) || (window.Study && Study.has(s.uid, words));
    const res = DB.shiurim.filter(s => { if (inTr(s)) return true; const hay = s.title + ' ' + s.tags.join(' ') + ' ' + catPath(s.cat).map(c => c.title).join(' '); return words.every(w => hay.includes(w)) });
    const serMatches = (DB.series || []).filter(s => seriesById[s.id] && (!curRav() || s.rav === curRav()) && words.every(w => (s.title + ' ' + ravName(s.rav)).includes(w)));
    const serSec = serMatches.length ? `<h2 class="sec">סדרות תואמות (${serMatches.length})</h2><div class="ser-grid">${serMatches.slice(0, 6).map(s => seriesCard(s, !curRav())).join('')}</div>` : '';
    return ravChips() + serSec + `<h2 class="sec">תוצאות עבור "${esc(q)}"</h2>` + (res.length ? list(res, 'q' + q, false) : '<div class="empty">לא נמצאו שיעורים</div>');
  },
  fav() {
    const f = favs().map(u => byUid[u]).filter(Boolean);
    return `<h1 class="page">מועדפים</h1>` + (f.length ? `<div class="list">${f.map(item).join('')}</div>` : '<div class="empty">עדיין אין מועדפים. לחצו ☆ בעמוד שיעור כדי לשמור.</div>');
  },
  s(uid) {
    const s = byUid[uid]; if (!s) return `<div class="empty">השיעור לא נמצא</div>`;
    const isFav = favs().includes(uid);
    setTimeout(() => setupShiur(s), 0);
    return crumbs(catPath(s.cat)) +
      `<h1 class="page">${esc(s.title)}</h1>
      <div class="muted">${esc(ravName(s.rav))}${s.date ? ' · ' + esc(fmtDate(s.date)) : ''}</div>${badges(s)}
      ${s.sub ? `<div class="sub big">${esc(s.sub)}</div>` : ''}
      ${s.spotify && !s.youtube ? `<div class="sp-wrap ${s.spotifyVideo ? 'vid' : ''}"><iframe id="spf" src="https://open.spotify.com/embed/episode/${encodeURIComponent(s.spotify)}${s.spotifyVideo ? '/video' : ''}?utm_source=generator" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Spotify"></iframe></div>` : ''}
      ${s.soundcloud && !s.youtube && !s.spotify && !s.audio.length ? `<div class="sc-wrap"><iframe id="scf" width="100%" height="166" scrolling="no" frameborder="no" allow="autoplay" loading="lazy" title="SoundCloud" src="https://w.soundcloud.com/player/?url=${encodeURIComponent('https://soundcloud.com/' + s.soundcloud)}&color=%235b7a99&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=false"></iframe></div>` : ''}
      ${s.youtube ? ytBlock(s, uid) : ''}
      ${s.tags.length ? `<div class="tags">${s.tags.map(t => `<a class="tag" href="#/search/${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
      ${s.audio.length ? `<div class="player"><audio id="au" controls preload="metadata"></audio>
        <div class="prow"><button class="btn" id="b15">↻ 15 שנ׳</button><button class="btn" id="f15">30 שנ׳ ↺</button>
        <button class="btn ${isFav ? 'on' : ''}" id="fav">${isFav ? '★ במועדפים' : '☆ למועדפים'}</button>
        <select class="btn speed" id="spd">${[0.75, 1, 1.25, 1.5, 1.75, 2].map(v => `<option value="${v}" ${v == (LS.get('speed', 1)) ? 'selected' : ''}>×${v}</option>`).join('')}</select></div>
        <div class="muted" id="resume" style="margin-top:6px"></div></div>` :
        `<div class="prow" style="margin:12px 0"><button class="btn ${isFav ? 'on' : ''}" id="fav">${isFav ? '★ במועדפים' : '☆ למועדפים'}</button></div>`}
      <div class="muted heard" id="heard">${esc(lastHeard(uid))}${s.youtube && !s.audio.length && ytStart(uid) ? ' · ממשיכים מ־' + fmtTime(positions()[uid].t) : ''}</div>
      ${isText(s) ? `<h2 class="sec">${s.txt ? 'השיעור' : 'השיעור בכתב'}</h2><div class="text article" id="body"><span class="muted">טוען…</span></div>` : ''}
      ${shiurSeriesBox(uid)}
      <div id="trbox"></div><div id="study"></div>
      ${isText(s) ? '' : `<h2 class="sec">${s.source.startsWith('haravhendler') ? 'מקורות השיעור' : 'תיאור'}</h2><div class="text" id="txt"><span class="muted">טוען…</span></div>`}
      <p class="prow">${s.doc ? `<a class="btn" href="${esc(s.doc)}" target="_blank" rel="noopener">📄 ${s.txt || s.tx ? 'קריאה במקור (PDF)' : 'הדף הכתוב (PDF)'} ↗</a>` : ''}<a class="btn ${s.txt && s.doc ? '' : 'pri'}" href="${esc(s.pageUrl)}" target="_blank" rel="noopener">${s.txt ? (s.doc ? 'לעמוד השיעור ↗' : 'קריאה במקור ↗') : s.youtube && !s.audio.length ? 'צפייה ביוטיוב ↗' : s.spotify && !s.audio.length ? 'האזנה בספוטיפיי ↗' : 'לעמוד המקורי ↗'}</a>
      ${(s.alsoAt || []).map(u => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">גם ב${u.includes('youtube') ? 'יוטיוב' : 'מקור נוסף'} ↗</a>`).join('')}</p>`;
  }
};
function crumbs(path) {
  return `<nav class="crumbs"><a href="#/">בית</a>${path.map(c => `<span class="sep">›</span><a href="#/cat/${encodeURIComponent(c.id)}">${esc(c.title)}</a>`).join('')}</nav>`;
}
// One YouTube bridge for the page: handshake (retried until the player answers - a single early 'listening'
// message is sometimes lost, which broke resume/position saving), error -> fallback card, position saving.
let YTB = null;
window.addEventListener('message', e => {
  if (!YTB || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
  const f = $('#ytf'); if (!f || e.source !== f.contentWindow) return;
  let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
  if (!d || !d.event) return; YTB.alive = true;
  if (d.event === 'onError') return YTB.fail(+d.info);
  YTB.info(d.info && typeof d.info === 'object' ? d.info : {});
});
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && YTB && YTB.save());
window.addEventListener('pagehide', () => YTB && YTB.save());
window.addEventListener('hashchange', () => { if (!YTB) return; YTB.save(); setTimeout(() => { if (YTB && !$('#ytf')) { YTB.stop(); YTB = null } }, 0) });
function ytWire(s, yf) {
  if (YTB) { YTB.save(); YTB.stop() }
  window.ytTime = 0;
  const own = !s.audio.length, pos = { t: 0, d: 0 }; let last = 0, tries = 0, ready = false;
  const hello = () => { if (ready || !yf.isConnected) return; yf.contentWindow && yf.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*') };
  const tick = setInterval(() => { if (ready || ++tries > 15 || !yf.isConnected) { clearInterval(tick); if (!ready && yf.isConnected) { const h = $('#ytHint'); h && (h.hidden = false) } return } hello() }, 1000);
  yf.addEventListener('load', hello);
  const me = YTB = {
    save() { if (!own || !(pos.t > 0)) return; const p = positions(); p[s.uid] = { t: pos.t, d: pos.d, at: Date.now() }; LS.set('pos', p) },
    stop() { clearInterval(tick) },
    info(i) {
      if (!ready) { ready = true; const h = $('#ytHint'); h && (h.hidden = true) }
      if (typeof i.currentTime === 'number') { pos.t = i.currentTime; window.ytTime = i.currentTime }
      if (i.duration) pos.d = i.duration;
      if (i.playerState === 1) touch(s.uid);
      if (i.playerState === 2 || i.playerState === 0 || (pos.t > 0 && Date.now() - last > 5000 && i.playerState !== -1)) { last = Date.now(); me.save() }
    },
    fail(code) {
      me.stop(); const w = $('#ytw'); if (!w) return;
      // blocked here (not a transient player error) and another copy exists -> switch to it silently
      if (code !== 2 && code !== 5 && ytCur(s) && s._yi < ytIds(s).length - 1) {
        s._yi++; w.innerHTML = ytFrame(s, s.uid);
        const a = $('#ytHint a'); a && (a.href = ytUrl(ytCur(s)));
        return ytWire(s, $('#ytf'));
      }
      w.classList.add('fb'); w.innerHTML = ytFallback(s.youtube, code, code === 2 || code === 5);
      const h = $('#ytHint'); h && (h.hidden = true);
      const r = $('#ytRetry'); r && (r.onclick = () => { w.classList.remove('fb'); w.innerHTML = ytFrame(s, s.uid); ytWire(s, $('#ytf')) });
    }
  };
  hello();
}
async function setupShiur(s) {
  touch(s.uid);
  app.onclick = e => { if (e.target.closest('button,a,[data-p],select,.ts')) touch(s.uid) };
  app.oninput = () => touch(s.uid);
  const yf = $('#ytf');
  if (yf) ytWire(s, yf);
  const fb = $('#fav');
  fb && (fb.onclick = () => { let f = favs(); const on = f.includes(s.uid); f = on ? f.filter(u => u !== s.uid) : [s.uid, ...f]; LS.set('favs', f); fb.classList.toggle('on', !on); fb.textContent = on ? '☆ למועדפים' : '★ במועדפים' });
  const au = $('#au');
  if (au) {
    let i = 0; const saved = positions()[s.uid];
    au.src = s.audio[0];
    au.onerror = () => { if (++i < s.audio.length) { au.src = s.audio[i]; au.load() } else $('#resume').textContent = 'לא ניתן לטעון את קובץ השמע' };
    au.onloadedmetadata = () => {
      au.playbackRate = +LS.get('speed', 1);
      if (saved && saved.t > 5 && saved.t < au.duration - 10) { au.currentTime = saved.t; $('#resume').textContent = 'ממשיכים מ־' + fmtTime(saved.t) }
    };
    let last = 0;
    const save = () => { const p = positions(); p[s.uid] = { t: au.currentTime, d: au.duration || 0, at: Date.now() }; LS.set('pos', p) };
    au.ontimeupdate = () => { if (Date.now() - last > 3000) { last = Date.now(); save() } };
    au.onpause = save; au.onended = save; au.onplay = () => touch(s.uid);
    window.addEventListener('pagehide', () => au.currentTime > 0 && save(), { once: true });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && $('#au') === au && au.currentTime > 0 && save());
    $('#b15').onclick = () => au.currentTime = Math.max(0, au.currentTime - 15);
    $('#f15').onclick = () => au.currentTime += 30;
    $('#spd').onchange = e => { au.playbackRate = +e.target.value; LS.set('speed', +e.target.value) };
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: ravName(s.rav), artwork: [{ src: 'icons/icon-512.png', sizes: '512x512' }] });
  }
  Promise.resolve(renderTr(s)).then(() => window.Study && Study.mount(s));
  const t = $('#txt'), bd = $('#body');
  if (bd) {   // a written shiur: the text itself is the page (sanitized by the importer whitelist); otherwise a link to the original
    try {
      const c = await (await fetch('data/content/' + s.c + '.json', { cache: 'no-cache' })).json();
      if (c.html) bd.innerHTML = c.html;
      else if (s.doc) pdfView(bd, s);
      else { bd.classList.add('plain'); bd.innerHTML = (c.excerpt ? `<p>${esc(c.excerpt.trim())}</p>` : '') + `<p class="muted">${s.doc ? 'הטקסט המלא נמצא בקובץ ה־PDF באתר המקור.' : 'הטקסט המלא נמצא באתר המקור.'}</p><p><a class="btn pri" href="${esc(s.doc || s.pageUrl)}" target="_blank" rel="noopener">📄 קריאה במקור ↗</a></p>` }
    } catch { bd.innerHTML = `<span class="muted">לא ניתן לטעון את הטקסט · <a href="${esc(s.doc || s.pageUrl)}" target="_blank" rel="noopener">קריאה במקור ↗</a></span>` }
    return;
  }
  try {
    const c = await (await fetch('data/content/' + s.c + '.json', { cache: 'no-cache' })).json();
    if (c.html) t.innerHTML = c.html; // sanitized by importer whitelist
    else if (c.excerpt) { t.classList.add('plain'); t.textContent = c.excerpt.trim() }
    else t.innerHTML = '<span class="muted">אין טקסט לשיעור זה</span>';
  } catch { t.innerHTML = '<span class="muted">לא ניתן לטעון את המקורות</span>' }
}
const REPO = 'moshekfir78/shiurim-app';
let TRST = null;
const trStatus = async () => TRST || (TRST = await fetch('data/transcripts-status.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({})));
const canTr = s => s.audio.length || s.youtube;
async function clearTrEdit(uid) {
  if (!window.Study || !Study._db) return false;
  const rec = await Study._db.getRec(uid).catch(() => null);
  if (!rec || !rec.trEdit) return false;
  delete rec.trEdit;
  await Study._db.putRec(rec);
  return true;
}
async function refreshTrView(s) {
  if (!location.hash.includes(s.uid) && !location.hash.includes(encodeURIComponent(s.uid))) return;
  const old = document.querySelector('.badges');
  const html = badges(s);
  if (old) { if (html) old.outerHTML = html; else old.remove(); }
  else if (html) {
    const m = document.querySelector('h1.page + .muted');
    if (m) m.insertAdjacentHTML('afterend', html);
  }
  await renderTr(s);
  if (window.Study && Study.mount) {
    await Study.mount(s);
    const tab = document.querySelector('#study [data-p="tr"]');
    if (tab) tab.click();
  }
}
async function renderTr(s) {
  const box = $('#trbox'); if (!box) return;
  if (s.txt) { box.innerHTML = ''; return }   // written shiur: nothing to transcribe
  const st = (await trStatus())[s.uid], asked = LS.get('trReq', {})[s.uid];
  const c = window.PTR ? await PTR.content(s) : await fetch('data/content/' + s.c + '.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({}));
  if (PTRJOB[s.uid]) { box.innerHTML = `<p class="trst" id="ptrSt">⏳ ${esc(PTRJOB[s.uid])}</p>`; return }
  if (c.transcript) {
    const rec = window.Study && Study._db ? await Study._db.getRec(s.uid).catch(() => null) : null;
    const hasEdit = !!(rec && rec.trEdit);
    const pubUnder = !!(c.personal && c.publicTranscript && c.publicTranscript.length);
    const acts = ['<button class="btn" id="trOrganize">✨ ערוך לשיעור מסודר</button>'];
    if (canTr(s)) acts.push('<button class="btn" id="trRedo">תמלל מחדש</button>');
    if (c.personal || hasEdit) acts.push('<button class="btn" id="trDel">מחק תמלול</button>');
    const upWait = !c.personal && c.trMode !== 'accurate' && s.audio.length && asked && asked.mode === 'accurate' && Date.now() - asked.at < 24 * 3600e3;
    if (!c.personal && c.trMode !== 'accurate' && s.audio.length && !upWait) acts.push('<button class="btn" id="trUp">🎯 שדרג לתמלול מדויק</button>');
    let note = '';
    if (c.personal && pubUnder) note = 'התמלול האישי שלך מוצג במקום התמלול הציבורי. אפשר למחוק אותו כדי לחזור לציבורי, או לתמלל מחדש.';
    else if (c.personal) note = 'זה התמלול האישי שלך, שמור במכשיר וב-Google Drive שלך.';
    box.innerHTML = `<h2 class="sec">תמלול <span class="muted">(אוטומטי, עשוי להכיל שגיאות)</span> ${c.trSource ? `<span class="trsrc">מקור: ${esc(c.trSource)}</span>` : ''}${c.trAt || c.trDate ? `<span class="trsrc">נוסף: ${esc(trWhen(c.personal && c.trAt ? c.trAt : (c.trAt || c.trDate)))}</span>` : ''}${c.trRaw ? '<span class="trsrc">טרם עוצב</span>' : ''}</h2>${acts.length ? `<p class="prow tr-actions">${acts.join('')}</p>` : ''}${note ? `<p class="muted tr-note" style="font-size:.8rem">${note}</p>` : ''}${upWait ? '<p class="trst">⏳ ביקשת תמלול מדויק — הוא יחליף את הנוכחי כשיסתיים.</p>' : ''}<div class="text tr">${c.transcript.map(g => { const q = /^\s*>/.test(g.t), h = esc(g.t.replace(/^\s*>\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); return q ? `<blockquote class="trq">${h}</blockquote>` : `<p><a class="ts" data-t="${g.s}">${fmtTime(g.s)}</a> ${h}</p>` }).join('')}</div>`;
    box.querySelectorAll('.ts').forEach(x => x.onclick = () => { const au = $('#au'); if (au) { au.currentTime = +x.dataset.t; au.play() } });
    $('#trUp') && ($('#trUp').onclick = () => reqTr(s, 'accurate'));
    $('#trDel') && ($('#trDel').onclick = async () => {
      let msg;
      if (c.personal && pubUnder) msg = 'למחוק את התמלול האישי? יוצג שוב התמלול הציבורי של השיעור. המחיקה תסונכרן ל-Google Drive שלך.';
      else if (c.personal) msg = 'למחוק את התמלול האישי? לא יוצג תמלול עד שתתמלל שוב. המחיקה תסונכרן ל-Google Drive שלך.';
      else msg = 'למחוק את העריכה המקומית ולחזור לתמלול המקורי?';
      if (c.personal && hasEdit) msg += ' גם העריכה המקומית תימחק.';
      if (!confirm(msg)) return;
      if (c.personal && window.PTR && PTR.del) await PTR.del(s.uid);
      if (hasEdit) await clearTrEdit(s.uid);
      await refreshTrView(s);
    });
    $('#trRedo') && ($('#trRedo').onclick = async () => {
      if (!canTr(s)) return;
      if (!(window.PTR && PTR.hasKey())) { alert('כדי לתמלל מחדש יש להזין מפתח Gemini בהערות שלי (נשמר רק במכשיר הזה). התמלול החדש יישמר אצלך ולא ישנה את התמלול הציבורי.'); return }
      const msg = c.personal
        ? 'לתמלל מחדש? התמלול האישי הנוכחי יוחלף בתמלול חדש, ויישמר אצלך וב-Google Drive שלך.'
        : 'לתמלל מחדש עם המפתח שלך? התמלול החדש יישמר אצלך בלבד ויוצג במקום התמלול הציבורי.';
      if (!confirm(msg)) return;
      if (hasEdit) await clearTrEdit(s.uid);
      personalTr(s);
    });
    $('#trOrganize') && ($('#trOrganize').onclick = async () => {
      if (!(window.PTR && PTR.hasKey())) { alert('כדי לערוך תמלול לשיעור מסודר יש להזין מפתח Gemini חינמי בהערות שלי (נשמר רק במכשיר הזה). התוצאה תישמר אצלך וב-Google Drive שלך.'); return }
      if (hasEdit && !confirm('כבר יש לך עריכה מקומית לתמלול הזה. להחליף אותה בעריכה חדשה לשיעור מסודר? התמלול המקורי יישמר.')) return;
      organizeTr(s, c);
    });
    return;
  }
  if (!canTr(s)) { box.innerHTML = `<p class="muted">תמלול לא זמין: השיעור זמין רק בספוטיפיי ואין גישה ציבורית לקובץ השמע.</p>`; return }
  if (st && st.status === 'working') { box.innerHTML = `<p class="trst">⏳ בתמלול… התמלול יופיע כאן כשיסתיים.</p>`; clearTimeout(window._trPoll); window._trPoll = setTimeout(() => { if (location.hash.includes(s.uid)) { TRST = null; renderTr(s) } }, 30000); return }
  if (st && st.status === 'failed') { box.innerHTML = `<p class="muted">התמלול נכשל: ${esc(st.reason || '')}</p>`; return }
  const POLL = () => { clearTimeout(window._trPoll); window._trPoll = setTimeout(() => { if ($('#trbox') && location.hash.includes(encodeURIComponent(s.uid).replace(/%3A/g, ':')) || location.hash.includes(s.uid)) { TRST = null; renderTr(s) } }, 30000) };
  if (asked && Date.now() - (asked.at || asked) < 6 * 3600e3) { box.innerHTML = `<p class="trst">⏳ הבקשה נשלחה — התמלול יופיע כאן תוך כמה דקות.</p>`; POLL(); return }
  box.innerHTML = `<p class="prow"><button class="btn" id="trFast">⚡ תמלול מהיר</button>${s.audio.length ? '<button class="btn" id="trAcc">🎯 תמלול מדויק</button>' : ''}</p>
    <p class="muted" style="font-size:.8rem">מהיר: כמה דקות. מדויק: כ־45 דקות לכל שעת שיעור.</p>`;
  if (window.PTR && PTR.hasKey()) { $('#trFast').textContent = '⚡ תמלול מהיר (עם המפתח שלי)'; $('#trFast').onclick = () => personalTr(s) }
  else $('#trFast').onclick = () => reqTr(s, 'fast');
  $('#trAcc') && ($('#trAcc').onclick = () => reqTr(s, 'accurate'));
}
const PTRJOB = {};
async function personalTr(s) {
  touch(s.uid); const t0 = Date.now();
  const step = m => { PTRJOB[s.uid] = m + ` (${Math.round((Date.now() - t0) / 1000)} שנ׳)`; const el = $('#ptrSt'); if (el) el.textContent = '⏳ ' + PTRJOB[s.uid]; else if ($('#trbox')) renderTr(s) };
  const tick = setInterval(() => { const el = $('#ptrSt'); if (el && PTRJOB[s.uid]) el.textContent = '⏳ ' + PTRJOB[s.uid].replace(/\(\d+ שנ׳\)$/, `(${Math.round((Date.now() - t0) / 1000)} שנ׳)`) }, 1000);
  step('מתחיל…');
  try { const rec = await PTR.transcribe(s, step); delete PTRJOB[s.uid]; clearInterval(tick); console.log('personal transcript', rec.model, rec.seconds + 's');
    if (location.hash.includes(s.uid) || location.hash.includes(encodeURIComponent(s.uid))) render() }
  catch (e) { delete PTRJOB[s.uid]; clearInterval(tick); const box = $('#trbox');
    const cors = e instanceof PTR.Cors;
    if (box) { box.innerHTML = `<p class="trst">⚠ ${esc(e.message)}</p>${cors ? '<p class="prow"><button class="btn" id="trGh">שלח בקשת תמלול לשרת הציבורי במקום</button></p>' : '<p class="prow"><button class="btn" id="trRetry">נסה שוב</button></p>'}`;
      $('#trGh') && ($('#trGh').onclick = () => reqTr(s, 'fast')); $('#trRetry') && ($('#trRetry').onclick = () => personalTr(s)) } }
}
window.personalTr = personalTr;
async function organizeTr(s, c) {
  touch(s.uid); const t0 = Date.now();
  const step = m => { PTRJOB[s.uid] = m + ` (${Math.round((Date.now() - t0) / 1000)} שנ׳)`; const el = $('#ptrSt'); if (el) el.textContent = '⏳ ' + PTRJOB[s.uid]; else if ($('#trbox')) renderTr(s) };
  const tick = setInterval(() => { const el = $('#ptrSt'); if (el && PTRJOB[s.uid]) el.textContent = '⏳ ' + PTRJOB[s.uid].replace(/\(\d+ שנ׳\)$/, `(${Math.round((Date.now() - t0) / 1000)} שנ׳)`) }, 1000);
  step('עורך לשיעור מסודר…');
  try {
    const res = await PTR.editTranscript(s, c.transcript, step);
    if (window.Study && Study._db && Study._db.saveTrEdit) await Study._db.saveTrEdit(s.uid, res.html);
    delete PTRJOB[s.uid]; clearInterval(tick);
    console.log('organized transcript', res.model, res.chunks + ' chunks', res.seconds + 's');
    await refreshTrView(s);
    if (res.shortened) alert(`ב־${res.shortened} מתוך ${res.chunks} חלקים העריכה האוטומטית קיצרה את הטקסט גם אחרי ניסיון נוסף, ולכן בחלקים האלה נשמר הנוסח המקורי של התמלול במקום סיכום. התמלול המקורי שמור במלואו.`);
  } catch (e) {
    delete PTRJOB[s.uid]; clearInterval(tick);
    const box = $('#trbox');
    if (box) {
      box.innerHTML = `<p class="trst">⚠ ${esc(e.message)}</p><p class="prow"><button class="btn" id="trOrgRetry">נסה שוב</button><button class="btn" id="trOrgBack">חזור לתמלול</button></p>`;
      $('#trOrgRetry') && ($('#trOrgRetry').onclick = () => organizeTr(s, c));
      $('#trOrgBack') && ($('#trOrgBack').onclick = () => refreshTrView(s));
    }
  }
}
window.organizeTr = organizeTr;
// ntfy.sh started rejecting requests that come from a web browser (403 "blocked"), so the app sends requests to
// public ntfy mirrors that still accept browser requests; the workers read the topic from all of these servers.
const NTFY_SERVERS = ['https://ntfy.envs.net', 'https://ntfy.adminforge.de', 'https://ntfy.mzte.de'];
async function ntfySend(topic, body) {
  const rs = await Promise.allSettled(NTFY_SERVERS.map(async h => { const r = await fetch(h + '/' + topic, { method: 'POST', body, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('ntfy ' + r.status) }));
  if (!rs.some(x => x.status === 'fulfilled')) throw new Error('request not delivered');
}
async function reqTr(s, mode) {
  touch(s.uid); document.querySelectorAll('#trbox button').forEach(b => b.disabled = true);
  try { await ntfySend('sh-tr-eda8b9c188a97097a43564f400f7a2d2', s.uid + '|' + mode) } catch (e) { document.querySelectorAll('#trbox button').forEach(b => b.disabled = false); alert('שליחת הבקשה נכשלה, נסו שוב'); return }
  const r = LS.get('trReq', {}); r[s.uid] = { at: Date.now(), mode }; LS.set('trReq', r); TRST = null; renderTr(s);
}
let TRSEARCH = null;
let rfRenderedHash = null;
function render() {
  if (!DB) return;
  const [h0, qs] = location.hash.replace(/^#\/?/, '').split('?'); Q = new URLSearchParams(qs || ''); Q.delete('x');
  const parts = h0.split('/');
  const view = views[parts[0]] ? parts[0] : 'home';
  const arg = parts.slice(1).map(decodeURIComponent).join('/');
  let savedFilter = null;
  if (rfRenderedHash === location.hash && rfIsOpen()) {
    const prev = document.querySelector('.rf'), input = prev.querySelector('.rf-search');
    savedFilter = { query: input.value, scroll: prev.querySelector('.rf-list').scrollTop,
      focus: prev.contains(document.activeElement), searching: document.activeElement === input,
      start: input.selectionStart, end: input.selectionEnd };
  }
  app.innerHTML = views[view](arg);
  rfRenderedHash = location.hash;
  const nextFilter = document.querySelector('.rf');
  if (savedFilter && nextFilter) {
    nextFilter.querySelector('.rf-overlay').hidden = false;
    nextFilter.querySelector('.rf-trigger').setAttribute('aria-expanded', 'true');
    const input = nextFilter.querySelector('.rf-search');
    input.value = savedFilter.query;
    rfFilter(nextFilter);
    nextFilter.querySelector('.rf-list').scrollTop = savedFilter.scroll;
    if (savedFilter.focus) {
      if (savedFilter.searching) {
        input.focus({ preventScroll: true });
        if (savedFilter.start !== null) input.setSelectionRange(savedFilter.start, savedFilter.end);
      } else nextFilter.querySelector('.rf-panel').focus({ preventScroll: true });
    }
  }
  rfSync();
  if (rfRestoreFocus !== null) {
    const t = document.querySelector('.rf-trigger');
    if (t && rfRestoreFocus === location.hash) t.focus({ preventScroll: true });
    rfRestoreFocus = null;
  }
  const tabOf = { s: '', chag: 'par', series: 'series' };
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('act', a.dataset.tab === (view in tabOf ? tabOf[view] : view)));
}
window.render = render;
views.notes = () => { setTimeout(() => Study.notesView(app), 0); return '<div class="loading">טוען…</div>' };
// ---------- back navigation ----------
const navD = () => (history.state && history.state.d) || 0;
let lastD = navD();
if (!history.state) history.replaceState({ d: 0 }, '');
function parentRoute() {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0], p = h.split('/');
  if (p[0] === 's') { const s = byUid[decodeURIComponent(p.slice(1).join('/'))]; return s && s.cat ? '#/cat/' + encodeURIComponent(s.cat) : '#/' }
  if (p[0] === 'cat' && p[1]) { const c = DB.categories[decodeURIComponent(p.slice(1).join('/'))]; return c && c.parent ? '#/cat/' + encodeURIComponent(c.parent) : '#/cat' }
  if ((p[0] === 'topics' || p[0] === 'par' || p[0] === 'chag' || p[0] === 'series') && p[1]) return '#/' + p[0];
  return '#/';
}
window.goBack = () => { const sh = document.querySelector('.sheet.open'); if (sh) { sh.classList.remove('open'); return } navD() > 0 ? history.back() : (location.hash = parentRoute()) };
function updBack() { const h = location.hash.replace(/^#\/?/, '').split('?')[0]; $('#backBtn').hidden = !h; }
window.addEventListener('popstate', () => { const sh = document.querySelector('.sheet.open'); if (sh) sh.classList.remove('open') });
document.addEventListener('click', e => { if (e.target.closest('.fbar .btn')) setTimeout(() => { if (document.querySelector('.sheet.open')) history.pushState({ d: navD() + 1, sheet: 1 }, '') }, 0) });
window.addEventListener('hashchange', () => { if (!history.state) history.replaceState({ d: lastD + 1 }, ''); lastD = navD(); render(); updBack(); scrollTo(0, 0) });
$('#searchForm').onsubmit = e => { e.preventDefault(); location.hash = '#/search/' + encodeURIComponent($('#q').value.trim()) + (location.hash.includes('?') ? '?' + Q : '') };
let deb; $('#q').oninput = e => { clearTimeout(deb); deb = setTimeout(() => { const v = e.target.value.trim(); if (v.length > 1) (location.hash.startsWith('#/search/') ? history.replaceState(history.state, '', '#/search/' + encodeURIComponent(v)) : history.pushState({ d: navD() + 1 }, '', '#/search/' + encodeURIComponent(v))), render() }, 300) };
fetch('data/index.json', { cache: 'no-cache' }).then(r => r.json()).then(d => { DB = d; window.byUidRef = byUid; window.DBravName = ravName; d.shiurim.forEach(s => byUid[s.uid] = s); const SKR = new Set(d.ravs.filter(r => r.kind === 'sketches').map(r => r.id)); d.all = d.shiurim; d.extras = d.ravs.filter(r => SKR.has(r.id) && r.count); d.shiurim = d.shiurim.filter(s => !SKR.has(s.rav)); d.ravs = d.ravs.filter(r => !SKR.has(r.id)); indexSeries(); indexSeriesTopics(); render(); updBack() })
  .catch(() => app.innerHTML = '<div class="empty">שגיאה בטעינת הנתונים</div>');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update());
  let reloaded = false; // when a new version takes over, reload once so fresh code + data are used
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && navigator.serviceWorker.controller) { reloaded = true; location.reload() } });
}

// A written shiur kept as a PDF is shown INSIDE the app (pdf.js, bundled in vendor/pdfjs). The publishers' servers send
// no CORS headers, so the file is read from the copy in the repo's `pdf` branch (raw.githubusercontent.com allows it);
// a missing copy is requested from the pdf-on-demand job and shown as soon as it lands. The link to the original stays
// as the fallback.
function joinPdfLine(items) {
  if (!items.length) return '';
  let s = items[0].str;
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1], b = items[i];
    const ax = a.transform[4], bx = b.transform[4];
    const gap = ax >= bx ? ax - (bx + (b.width || 0)) : bx - (ax + (a.width || 0));
    const em = Math.max(Math.abs(a.transform[0]) || 0, Math.abs(b.transform[0]) || 0, a.height || 0, b.height || 0, 8);
    const aEnd = s.slice(-1), b0 = b.str[0] || '';
    const punctNext = /[\s.,;:!?%)\]\}”’"״׳-]/.test(b0);
    const punctPrev = /[(\[\{“‘"״׳]/.test(aEnd);
    const sentence = /[.!?]/.test(aEnd) && /[\u0590-\u05FFa-zA-Z0-9]/.test(b0);
    const beforeSlash = b0 === '/' && /[\u0590-\u05FFa-zA-Z0-9]/.test(aEnd);
    const needSpace = sentence || beforeSlash || !(gap < em * 0.12 || punctNext || punctPrev || /[\s\u00a0]$/.test(s));
    s += (needSpace ? ' ' : '') + b.str;
  }
  return s.replace(/[ \t\u00a0]+/g, ' ').trim();
}
function pdfItemsToHtml(items) {
  const lines = [];
  let buf = [];
  const flush = () => { if (buf.length) { lines.push(buf); buf = [] } };
  for (const it of items) {
    if (it.str) buf.push(it);
    if (it.hasEOL) flush();
  }
  flush();
  const objs = lines.map(its => ({
    y: its[0].transform[5],
    fs: Math.abs(its[0].transform[0]) || 12,
    x0: Math.min(...its.map(i => i.transform[4])),
    x1: Math.max(...its.map(i => i.transform[4] + (i.width || 0))),
    text: joinPdfLine(its)
  })).filter(l => l.text);
  if (!objs.length) return '';
  const sizes = objs.map(l => l.fs).sort((a, b) => a - b);
  const bodyFs = sizes[Math.floor(sizes.length / 2)] || 12;
  const gaps = [];
  for (let i = 1; i < objs.length; i++) gaps.push(Math.abs(objs[i - 1].y - objs[i].y));
  gaps.sort((a, b) => a - b);
  const medLh = gaps[Math.floor(gaps.length / 2)] || bodyFs * 1.3;
  const minX = Math.min(...objs.map(l => l.x0));
  const maxX = Math.max(...objs.map(l => l.x1));
  const mid = (minX + maxX) / 2;
  const width = maxX - minX || 1;
  let html = '', para = [];
  const flushPara = () => {
    const t = para.join(' ').replace(/ +/g, ' ').trim();
    para = [];
    if (t) html += `<p>${esc(t)}</p>`;
  };
  for (let i = 0; i < objs.length; i++) {
    const L = objs[i], prev = objs[i - 1];
    const gap = prev ? Math.abs(prev.y - L.y) : 0;
    const short = (L.x1 - L.x0) < width * 0.64;
    const centered = Math.abs((L.x0 + L.x1) / 2 - mid) < width * 0.2 && short;
    const heading = (L.fs > bodyFs * 1.12 || centered) && short && L.text.length < 90;
    if (heading) {
      flushPara();
      html += `<p class="pdfc">${esc(L.text)}</p>`;
    } else {
      if (prev && gap > medLh * 1.55) flushPara();
      para.push(L.text);
    }
  }
  flushPara();
  return html;
}
async function pdfToArticle(doc) {
  let html = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    html += pdfItemsToHtml((await pg.getTextContent()).items);
  }
  return html;
}

const PDF_TOPIC = 'sh-pdf-3f86b91fc843691629ccb3f3b5e2a3bf';
const pdfCopy = c => 'https://raw.githubusercontent.com/moshekfir78/shiurim-app/pdf/p/' + c + '.pdf';
let _pdfjs;
async function pdfLib() {
  if (!_pdfjs) _pdfjs = import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href; return m });
  return _pdfjs;
}
async function pdfBytes(s) {
  // jsDelivr mirrors the same branch (also CORS *) in case raw.githubusercontent.com is unreachable from this network
  for (const u of [pdfCopy(s.c), 'https://cdn.jsdelivr.net/gh/moshekfir78/shiurim-app@pdf/p/' + s.c + '.pdf', s.doc]) {
    try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x25 && b[1] === 0x50) return b } } catch (e) { }
  }
  return null;
}
async function pdfView(bd, s, tries = 0) {
  const link = `<a class="btn" href="${esc(s.doc)}" target="_blank" rel="noopener">📄 פתיחת ה־PDF באתר המקור ↗</a>`;
  if (!tries) bd.innerHTML = '<span class="muted">טוען את הקובץ…</span>';
  const b = await pdfBytes(s);
  if (!document.body.contains(bd)) return;
  if (!b) {
    if (!tries) { const k = 'pdfReq', r = LS.get(k, {}); if (!r[s.uid] || Date.now() - r[s.uid] > 3600e3) { try { await ntfySend(PDF_TOPIC, s.uid); r[s.uid] = Date.now(); LS.set(k, r) } catch (e) { } } }
    bd.innerHTML = `<p class="muted">הקובץ מועתק עכשיו כדי שיוצג כאן באפליקציה — זה לוקח בדרך כלל כמה דקות. אפשר להשאיר את העמוד פתוח; הוא ייטען לבד.</p><p>${link}</p>`;
    if (tries < 40) setTimeout(() => document.body.contains(bd) && pdfView(bd, s, tries + 1), 30e3);
    return;
  }
  try {
    const lib = await pdfLib();
    const base = new URL('vendor/pdfjs/', location.href).href;
    const doc = await lib.getDocument({ data: b, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', isEvalSupported: false }).promise;
    const article = await pdfToArticle(doc);
    if ((article.match(/[\u0590-\u05FF]/g) || []).length > 40) {
      bd.classList.add('article');
      bd.innerHTML = article + `<p>${link}</p>`;
      return;
    }
    bd.classList.add('pdfv'); bd.innerHTML = `<div class="pdfbar"><span class="muted">${doc.numPages} עמודים</span><span><button class="btn" data-z="-1" aria-label="הקטנה">−</button><button class="btn" data-z="1" aria-label="הגדלה">+</button></span></div><div class="pdfpages"></div><p>${link}</p>`;
    const box = bd.querySelector('.pdfpages'); let zoom = 1; const done = new Map();
    const draw = async (i, cv) => {
      const pg = await doc.getPage(i), w = box.clientWidth || 600, v0 = pg.getViewport({ scale: 1 });
      const sc = w * zoom / v0.width, dpr = Math.min(window.devicePixelRatio || 1, 2), v = pg.getViewport({ scale: sc * dpr });
      cv.width = v.width; cv.height = v.height; cv.style.width = (v.width / dpr) + 'px'; cv.style.height = (v.height / dpr) + 'px';
      await pg.render({ canvasContext: cv.getContext('2d'), canvas: cv, viewport: v }).promise;
    };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { const cv = e.target, i = +cv.dataset.p; if (done.get(i) !== zoom) { done.set(i, zoom); draw(i, cv).catch(() => { }) } } }), { rootMargin: '600px 0px' });
    const first = await doc.getPage(1), r0 = first.getViewport({ scale: 1 }), ratio = r0.height / r0.width;
    for (let i = 1; i <= doc.numPages; i++) { const cv = document.createElement('canvas'); cv.dataset.p = i; cv.className = 'pdfpg'; cv.style.aspectRatio = `1 / ${ratio}`; box.appendChild(cv); io.observe(cv) }
    bd.querySelectorAll('[data-z]').forEach(x => x.onclick = () => { zoom = Math.min(3, Math.max(1, zoom + (+x.dataset.z) * .5)); box.querySelectorAll('canvas').forEach(cv => { io.unobserve(cv); io.observe(cv) }) });
  } catch (e) { bd.innerHTML = `<p class="muted">לא ניתן להציג את הקובץ כאן.</p><p>${link}</p>` }
}
