// spots.js: viewpoints. The map, the list, one spot, adding a spot. Leaflet is loaded only when the map opens.
import { points } from './engine.js';
import { km, norm } from './places.js';
import { loadTonight } from './source.js';

let ctx, L, map, layer, meMark, all = null, night = null, nightAt = 0, here = null, sort = 'near', kinds = new Set(), focus = null, marks = new Map(), picked = null, groupsReady;
export const onGroups = fn => groupsReady = fn;
export function setHere(lat, lon) { here = { lat, lon, me: true }; if (map) drawMe(); }

const ready = async () => all ??= (async () => {
  const [base, extra] = await Promise.all([(await fetch('assets/spots.json')).json(), fetch('api.php?a=spots').then(r => r.json()).catch(() => ({ spots: [], photos: {}, hidden: [], groups: {}, owner: 'צוות האפליקציה' }))]);
  groupsReady?.(extra.groups ?? {});
  return [...base, ...extra.spots].filter(s => !extra.hidden.includes(s.id)).map(s => ({ ...s, by: s.by || extra.owner, p: [...s.p, ...(extra.photos[s.id] ?? [])] }));
})();
async function tonight() {
  if (!night || Date.now() - nightAt > 18e5) { nightAt = Date.now(); night = loadTonight().catch(() => { night = null; return null; }); }
  return night;
}
const score = (n, s) => n?.at(s.id) ?? null;
const badge = f => ctx.el('span', { className: 'pt' + (f ? ' l' + f.level : ''), textContent: f ? points(f.score) : '' });
const pic = (s, small) => ctx.el('span', { className: 'ph' }, ...(s.p[0] ? [ctx.el('img', { src: small && s.p[0].t ? s.p[0].t : s.p[0].f, alt: '', loading: 'lazy', decoding: 'async' })] : []));
export const far = d => d < .95 ? `${Math.max(50, Math.round(d * 20) * 50)} מטר` : `${Math.round(d)} ק"מ`;
const walk = s => s.w <= 1 ? 'עד הנקודה ברכב' : s.w <= 5 ? 'כמה צעדים מהחניה' : `${s.w} דקות הליכה`;

/** The closest spots to a place. */
export async function near(lat, lon, n) { return (await ready()).map(s => ({ s, d: km(lat, lon, s.lat, s.lon) })).filter(x => x.d < 60).sort((a, b) => a.d - b.d).slice(0, n); }

// ---------- the map ----------
const icon = (f, cls) => L.divIcon({ className: 'dot ' + cls, html: `<span class="pt${f ? ' l' + f.level : ''}">${f ? points(f.score) : ''}</span>`, iconSize: [34, 34] });
async function leaflet() {
  if (L) return L;
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'assets/leaflet/leaflet.css' }); const wait = new Promise((ok, no) => { css.onload = ok; css.onerror = no; }); document.head.prepend(css); await wait;
  return L = await import('./leaflet/leaflet.js');
}
const tiles = m => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
const HOME = [[29.45, 34.2], [33.3, 35.9]];
export async function openMap() {
  const list = await ready().catch(() => null); if (!list) { ctx.$('mnote').textContent = 'המפה לא נטענה. כדאי לבדוק את החיבור.'; all = null; return; }
  draw();
  try {
    await leaflet();
    if (!map) {
      map = L.map('lmap', { zoomControl: false, attributionControl: true, minZoom: 6, zoomSnap: .25 }); map.attributionControl.setPrefix(false); tiles(map); map.fitBounds(HOME, { padding: [4, 4] }); map.on('zoomend moveend', declutter);
      const p = ctx.here(); if (p && !focus && sort === 'near') map.setView([p.lat, p.lon], 11);
      if (here) drawMe();
    }
    map.invalidateSize(); draw();
  } catch (e) { console.warn(e); }
  if (!night) ctx.$('mnote').textContent = 'בודק את השמיים בכל הנקודות';
  await tonight(); draw();
}
function drawMe() { if (!L || !map) return; meMark?.remove(); meMark = L.marker([here.lat, here.lon], { icon: L.divIcon({ className: 'me', iconSize: [18, 18] }), interactive: false, zIndexOffset: 2000 }).addTo(map); }
let rows = [];
async function draw() {
  const t = await (night ?? null), list = await ready(), q = norm(ctx.$('mq').value), from = focus ?? here ?? ctx.here();
  rows = list.filter(s => !kinds.size || kinds.has(s.k) || kinds.has('hill') && s.k === 'city').map(s => ({ s, f: score(t, s), d: from ? km(from.lat, from.lon, s.lat, s.lon) : null }));
  if (q && !focus) rows = rows.filter(({ s }) => (norm(s.n) + ' ' + norm(s.t)).split(' ').some((w, i, a) => a.slice(i).join(' ').startsWith(q)) );
  const byDist = (sort === 'near' || focus) && from; rows.sort((a, b) => byDist ? a.d - b.d : (b.f?.score ?? -1) - (a.f?.score ?? -1) || (a.d ?? 0) - (b.d ?? 0));
  const n = ctx.$('mnote'), when = t ? ctx.dayName(t.t, true) : '';
  const score10 = t ? `הציון: הצפי ל${when === 'הערב' ? 'ערב' : when}, מתוך 10.` : nightAt ? 'הציונים לא זמינים כרגע.' : '';
  n.textContent = !rows.length ? 'לא מצאתי נקודה כזו. אפשר לחפש שם של עיר ולראות מה קרוב אליה.' : `${focus ? `הכי קרוב ל${focus.name}.` : sort === 'near' && from ? (from.me ? 'מהקרובה אליכם לרחוקה.' : `מהקרובה ל${from.name} לרחוקה.`) : ''} ${score10}`.trim();
  ctx.$('spotList').replaceChildren(...rows.map(({ s, f, d }) => ctx.el('li', {}, ctx.el('button', { onclick: () => openSpot(s.id) }, pic(s, true), ctx.el('span', {}, s.n, ctx.el('small', { textContent: [d != null ? far(d) : '', s.t !== s.n ? s.t : ''].filter(Boolean).join(', ') }), ctx.el('small', { className: 'say', textContent: s.d })), badge(f)))));
  if (!map) return;
  layer?.remove(); layer = L.layerGroup().addTo(map); marks.clear();
  for (const { s, f } of rows) { const m = L.marker([s.lat, s.lon], { icon: icon(f, ''), title: s.n, alt: s.n, riseOnHover: true }).on('click', () => openSpot(s.id)); marks.set(s.id, { m, s, f }); layer.addLayer(m); }
  declutter();
}
/** Pins that would cover each other: the better evening keeps its number, the others become small dots until you zoom in. */
function declutter() {
  const put = []; if (!map) return;
  [...marks.values()].sort((a, b) => (b.s.id === picked) - (a.s.id === picked) || (b.f?.score ?? 0) - (a.f?.score ?? 0)).forEach(({ m, s, f }) => {
    const p = map.latLngToContainerPoint([s.lat, s.lon]), hit = put.some(o => Math.abs(o.x - p.x) < 30 && Math.abs(o.y - p.y) < 30); if (!hit) put.push(p);
    m.setIcon(icon(f, (hit ? 'min ' : '') + (s.id === picked ? 'on' : ''))); m.setZIndexOffset(hit ? 0 : 20000 + Math.round((f?.score ?? 0) * 100));
  });
}
const fit = () => { if (!map || !rows.length) return; const top = rows.slice(0, sort === 'near' || focus ? 5 : rows.length).map(({ s }) => [s.lat, s.lon]); const from = focus ?? (sort === 'near' ? here ?? ctx.here() : null); if (from) top.push([from.lat, from.lon]); map.fitBounds(top, { padding: [26, 26], maxZoom: 13 }); };
export async function sortBy(k, ask = false) {
  sort = k; document.querySelectorAll('#pills [data-sort]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sort === k));
  if (k === 'near') {
    ctx.track('near'); focus = null;
    if (ask && !here && navigator.geolocation) { ctx.$('mnote').textContent = 'מחפש איפה אתם'; await new Promise(r => navigator.geolocation.getCurrentPosition(p => { ctx.track('gps'); setHere(p.coords.latitude, p.coords.longitude); r(); }, () => { ctx.track('nogps'); ctx.toast(ctx.here() ? `לא קיבלתי מיקום. מראה קרוב ל${ctx.here().name}.` : 'לא קיבלתי מיקום. אפשר לחפש עיר.'); r(); }, { timeout: 9000, maximumAge: 6e5 })); }
  }
  await draw(); fit(); ctx.$('spotList').parentElement.scrollTo(0, 0);
}

// ---------- one spot ----------
export async function openSpot(id) {
  const s = (await ready().catch(() => { all = null; return []; })).find(x => x.id === id); if (!s) return ctx.toast('הנקודה הזו כבר לא מופיעה.');
  const { $, el } = ctx; picked = id; ctx.track('spot', s.n);
  $('gal').replaceChildren(...(s.p.length ? s.p.map(p => el('figure', {}, el('img', { src: p.f, alt: `הנוף מ${s.n}`, loading: 'lazy' }), el('figcaption', {}, 'צילום: ', p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener', textContent: p.by }) : p.by || 'אורח', ...(p.lic ? [', ' + p.lic] : [])))) : [el('figure', {}, el('span', { className: 'ph' }), el('figcaption', { textContent: 'עוד אין תמונה מכאן. הייתם? אפשר להוסיף.' }))])); $('gal').scrollLeft = 0;
  $('spotT').textContent = s.n; const from = here ?? ctx.here(), d = from ? km(from.lat, from.lon, s.lat, s.lon) : null;
  $('spotAt').textContent = [s.t, d != null ? far(d) + (from.me ? ' מכם' : ` מ${from.name}`) : '', walk(s)].filter(Boolean).join(' · '); $('spotBy').textContent = s.by;
  $('spotD').textContent = s.d; $('spotH').textContent = s.h || 'אפשר לנווט לנקודה ישירות.'; $('spotXBox').hidden = !s.x; $('spotX').textContent = s.x ?? ''; $('spotSBox').hidden = !s.s?.length; $('spotS').replaceChildren(...(s.s ?? []).flatMap(([n, u], i) => [i ? ', ' : '', el('a', { href: u, target: '_blank', rel: 'noopener', textContent: n })])); $('spotCo').textContent = `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`;
  $('waze').href = `https://waze.com/ul?ll=${s.lat},${s.lon}&navigate=yes`; $('gmaps').href = `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`;
  $('waze').onclick = $('gmaps').onclick = () => ctx.track('nav', s.n);
  $('spotCo').onclick = async () => { try { await navigator.clipboard.writeText(`${s.lat}, ${s.lon}`); ctx.toast('נקודת הציון הועתקה'); } catch { ctx.toast('לא הצלחתי להעתיק'); } };
  $('spotSky').onclick = () => ctx.afterClose(() => ctx.open({ name: s.n, lat: s.lat, lon: s.lon }));
  $('spotPhoto').onclick = () => ctx.afterClose(() => openAdd('photo', s)); $('spotReport').onclick = () => ctx.afterClose(() => openAdd('report', s));
  $('spotShare').onclick = async () => { ctx.track('spotshare', s.n); const url = `${ctx.base}?spot=${s.id}`, text = `${s.n}, מקום לראות ממנו שקיעה. באים?`; if (navigator.share) { try { await navigator.share({ text, url }); } catch (e) { if (e.name !== 'AbortError') ctx.copy(text, url); } } else ctx.copy(text, url); };
  $('spotScore').hidden = true; ctx.sheet('spot'); $('spot').scrollTop = 0;
  if (map && !document.getElementById('map').hidden) { map.setView([s.lat, s.lon], Math.max(map.getZoom(), 10), { animate: false }); declutter(); }
  const t = await tonight(), f = score(t, s); if (picked !== id || !f) return;
  $('spotScore').hidden = false; $('spotScore').replaceChildren(badge(f), el('span', {}, `${ctx.dayName(f.t, true)}: ${ctx.VERDICT[f.level]}`, el('small', { textContent: `שקיעה ב-${ctx.time(f.t)}, השיא ב-${ctx.time(f.best.peak)}. כדאי להגיע עד ${ctx.time(f.t - 25 * 6e4)}` })));
}

// ---------- adding ----------
let mode = 'new', target = null, files = [], pmap = null;
async function openAdd(m, s = null) {
  const { $ } = ctx; mode = m; target = s; files = []; $('addForm').reset(); $('aPrev').replaceChildren(); $('addForm').hidden = false; $('addDone').hidden = true; $('aCredit').value = ctx.store.get('name', '');
  $('addT').textContent = m === 'new' ? 'נקודה חדשה' : m === 'photo' ? `תמונה מ${s.n}` : `תיקון ל${s.n}`;
  $('addWhere').hidden = $('addHow').hidden = m !== 'new'; $('addPhotos').hidden = m === 'report'; $('addBy').hidden = m === 'report';
  $('aDescL').textContent = m === 'new' ? 'מה מיוחד בה' : m === 'photo' ? 'רוצים להוסיף משהו? (לא חובה)' : 'מה לא מדויק?';
  $('addNote').textContent = m === 'report' ? 'ההערה מגיעה רק אלינו.' : ctx.me.admin ? 'אתם מחוברים כמנהלים: זה עולה למפה מיד, בלי אישור.' : 'כל שליחה נבדקת לפני שהיא עולה. שולחים רק תמונות שצילמתם, ומאשרים להציג אותן כאן עם הקרדיט.';
  ctx.sheet('add'); $('add').scrollTop = 0;
  if (m !== 'new') return;
  try { await leaflet(); const c = here ?? ctx.here() ?? { lat: 32.08, lon: 34.77 }; if (!pmap) { pmap = L.map('pmap', { zoomControl: false }); pmap.attributionControl.setPrefix(false); tiles(pmap); } pmap.invalidateSize(); pmap.setView(map && !here ? map.getCenter() : [c.lat, c.lon], map && !here ? Math.max(12, Math.round(map.getZoom())) : 14); }
  catch { ctx.toast('המפה לא נטענה. כדאי לבדוק את החיבור.'); }
}
const previews = () => ctx.$('aPrev').replaceChildren(...files.map((f, i) => ctx.el('button', { type: 'button', ariaLabel: 'להסיר תמונה', onclick() { files.splice(i, 1); previews(); } }, ctx.el('img', { src: URL.createObjectURL(f), alt: '' }))));
async function submit(e) {
  e.preventDefault(); const { $ } = ctx, b = $('aSend'), d = new FormData();
  if (mode === 'new') {
    if ($('aName').value.trim().length < 2) { $('aName').focus(); return ctx.toast('איך קוראים לנקודה?'); }
    if (!pmap) return ctx.toast('המפה עוד נטענת. רגע ומנסים שוב.');
    if (pmap.getZoom() < 12) return ctx.toast('כדאי להתקרב עוד במפה, כדי שהמיקום יהיה מדויק.');
    const c = pmap.getCenter(); d.append('lat', c.lat.toFixed(5)); d.append('lon', c.lng.toFixed(5)); d.append('name', $('aName').value); d.append('how', $('aHow').value); d.append('kind', new FormData($('addForm')).get('kind'));
    try { const near = (await ctx.getRows()).filter(r => r[4] === 'c' && r[5] >= 20).sort((x, y) => km(c.lat, c.lng, x[2], x[3]) - km(c.lat, c.lng, y[2], y[3]))[0]; d.append('town', near?.[0] ?? ''); } catch { /* the owner fills it in */ }
  } else d.append('spot', target.id);
  if (mode === 'photo' && !files.length) return ctx.toast('קודם בוחרים תמונה.'); if (mode === 'report' && !$('aDesc').value.trim()) return $('aDesc').focus();
  d.append('type', mode); d.append('desc', $('aDesc').value); d.append('credit', $('aCredit').value); files.forEach(f => d.append('photos[]', f, 'spot.jpg'));
  if (mode !== 'report' && $('aCredit').value.trim()) { ctx.store.set('name', $('aCredit').value.trim()); ctx.keep(); }
  b.disabled = true; b.textContent = 'שולח';
  try { const r = await fetch('api.php?a=spot', { method: 'POST', body: d }), j = await r.json(); if (!r.ok) throw new Error(j.error); if (mode !== 'report') ctx.track(mode === 'new' ? 'spotadd' : 'spotphoto', mode === 'new' ? '' : target.n); $('addForm').hidden = true; $('addDone').hidden = false; $('addDoneT').textContent = j.live ? 'עלה למפה.' : 'קיבלנו, תודה.'; $('addDoneS').textContent = j.live ? 'כל מי שפותח את המפה רואה את זה.' : mode === 'report' ? 'נבדוק ונתקן.' : 'נבדוק ונעלה. זה יכול לקחת יום או יומיים.'; if (j.live) { all = null; night = null; ready().then(() => draw()); } $('add').scrollTop = 0; }
  catch (x) { ctx.toast(x.message && !/fetch|JSON|network/i.test(x.message) ? x.message : 'לא נשלח. כדאי לבדוק את החיבור ולנסות שוב.'); }
  b.disabled = false; b.textContent = 'לשלוח';
}

export const add = () => openAdd('new');
/** The owner publishes straight to the map. */
export function owner() { if (ctx.me.admin) ctx.$('addSpotT').replaceChildren('לפרסם נקודה', ctx.el('small', { textContent: 'אתם מחוברים כמנהלים: עולה מיד' })); }
export function setup(c) {
  ctx = c; const { $ } = c;
  document.querySelectorAll('#pills button').forEach(b => b.onclick = async () => { if (b.dataset.sort) return sortBy(b.dataset.sort, true); const k = b.dataset.kind, on = kinds.has(k); kinds.clear(); if (!on) kinds.add(k); document.querySelectorAll('#pills [data-kind]').forEach(x => x.setAttribute('aria-pressed', kinds.has(x.dataset.kind))); await draw(); fit(); });
  let wait; const find = async () => {
    const q = $('mq').value.trim(); $('mqx').hidden = !q; focus = null; await draw(); if (!q) return fit();
    // a town name shows what is closest to it, unless a spot carries that very name
    let town = null; try { town = c.search(await c.getRows(), q, c.here(), 1)[0]; } catch { /* spots only */ }
    if (town && q.length > 1 && (rows.length < 3 || norm(town[0]) === norm(q)) && town[4] !== 'v') { focus = { name: town[0], lat: town[2], lon: town[3] }; await draw(); rows = rows.slice(0, 100); }
    fit();
  };
  $('mq').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(find, 180); }); $('mq').addEventListener('keydown', e => e.key === 'Enter' && $('mq').blur()); $('mqx').onclick = () => { $('mq').value = ''; find(); };
  $('addSpot').onclick = () => openAdd('new'); $('addForm').onsubmit = submit;
  $('addGps').onclick = () => navigator.geolocation?.getCurrentPosition(p => { setHere(p.coords.latitude, p.coords.longitude); pmap?.setView([p.coords.latitude, p.coords.longitude], 17); }, () => c.toast('לא קיבלתי מיקום. אפשר להזיז את המפה.'), { enableHighAccuracy: true, timeout: 12000 });
  $('aPhotos').onchange = async e => {
    for (const f of [...e.target.files].slice(0, 4 - files.length)) try { files.push(await c.shrink(f, 1600, .82)); } catch { c.toast('לא הצלחתי לפתוח את אחת התמונות.'); }
    e.target.value = ''; previews();
  };
  ready().catch(() => { all = null; });
}
