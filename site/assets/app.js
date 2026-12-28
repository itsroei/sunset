// app.js: the screen. State, gestures, sheets. The forecast is in engine.js, the drawing in sky.js, the map in spots.js.
import { createSky, palette, css } from './sky.js';
import { sun, points, level, reason, vivid, clamp, lastSunset, VERSION } from './engine.js';
import { load, config } from './source.js';
import { search, nearest, km } from './places.js';
import { track, startVisit, loaded } from './track.js';
import * as spots from './spots.js';
import { store, me, recall, keep, forget } from './me.js';

const $ = id => document.getElementById(id), body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const icon = n => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`; return t.content.firstChild; };

// ---------- words ----------
const VERDICT = ['אפשר לוותר', 'שקיעה רגועה', 'שקיעה יפה', 'שווה לצאת', 'ערב נדיר'];
const RATE = ['כלום', 'רגועה', 'יפה', 'מהממת', 'נדירה'];
const REASON = {
  rain: 'צפוי גשם סביב השקיעה.',
  lowcloud: 'עננים נמוכים צפויים לכסות את השמש.',
  haze: 'אובך באוויר מעמעם את הצבעים.',
  clear: 'שמיים נקיים. שמש עגולה ויפה, בלי הרבה צבע אחריה.',
  blocked: 'יש עננים, אבל עננים רחוקים במערב חוסמים את האור שצובע אותם.',
  highlit: 'עננים גבוהים והמערב פתוח. הצבע החזק מגיע אחרי שהשמש יורדת.',
  midlit: 'עננים בגובה בינוני והמערב פתוח. הצבע החזק מגיע דקות אחרי השקיעה.',
  thick: 'שכבת עננים רציפה. אולי ייפתח פס של צבע באופק.',
  some: 'קצת עננים שיכולים להידלק אחרי השקיעה.',
};

// ---------- state ----------
if (!store.get('device')) await recall(1500);                        // cleared storage: the server still knows this browser
let place = null, data = null, day = 0, rows = null, minute = -45, view = 'home', phase = 'boot', city = false, resting = -10, geo = null, loading = 0;
const deviceId = store.get('device') ?? (() => { const d = crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('device', d); return d; })();
startVisit(deviceId);
const tz = () => data?.tz ?? 'Asia/Jerusalem';
const time = t => new Date(t).toLocaleTimeString('he-IL', { timeZone: tz(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateKey = (t, z = tz()) => new Date(t).toLocaleDateString('en-CA', { timeZone: z });
const dayName = (t, long) => {
  const n = Math.round((Date.parse(dateKey(t)) - Date.parse(dateKey(Date.now()))) / 864e5);
  if (n === 0) return long ? 'הערב' : 'היום'; if (n === 1) return 'מחר'; if (n === -1) return 'אתמול';
  const w = new Date(t).toLocaleDateString('he-IL', { timeZone: tz(), weekday: 'long' }); return long ? w : w.replace('יום ', '');
};
const cur = () => data?.days[day];
const getRows = async () => rows ??= await (await fetch('assets/places.json')).json();
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 3200); }

// ---------- the sky ----------
const canvas = $('sky'), sky = createSky(canvas);
const small = Object.assign(document.createElement('canvas'), { width: 220, height: 170 }), mini = createSky(small, { preserve: true });
const look = f => ({ low: f.low, mid: f.mid, high: f.high, glow: vivid(f), haze: clamp(.06 + (1 - f.air) * 1.7) });
const WELCOME = { low: 0, mid: .32, high: .55, glow: 1, haze: .08 };
let now = { ...WELCOME }, goal = { ...WELCOME }, land = 0, horizon = .5, words = .4, scale = Math.min(devicePixelRatio || 1, 1.5) * .8, slow = 0, frame = 0, last = 0, t0 = performance.now(), tween = null, dirty = true, waveAt = -1e9;

const elevation = m => { const f = view === 'start' ? null : cur(); return f ? sun(f.t + m * 6e4, place.lat, place.lon).el : .6 - m * .2; };
function resize() {
  const r = canvas.getBoundingClientRect(), w = Math.round(r.width * scale), h = Math.round(r.height * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const a = $('air').getBoundingClientRect();
  const top = $('words').getBoundingClientRect().top - r.top;             // some bright sea stays visible between the horizon and the words
  words = 1 - top / r.height; horizon = clamp(1 - (top - a.height * .25) / r.height, .3, .8); dirty = true;
}
function animate(from, to, ms) { if (calm.matches) { setMinute(to); return; } tween = { from, to, ms, at: performance.now() }; wake(); }
function tick(ts) {
  frame = 0;
  const hidden = document.hidden || view === 'map' || document.querySelector('dialog[open]') || scrollY > innerHeight * .8;
  if (hidden || !sky) return;
  const busy = tween || drag || dirty || ts - waveAt < 2600, gap = busy ? 15 : 45;     // full speed while something moves, a slow drift otherwise
  if (ts - last >= gap) {
    const dt = Math.min(.1, (ts - last) / 1000);
    if (tween) {
      const p = clamp((performance.now() - tween.at) / tween.ms); setMinute(tween.from + (tween.to - tween.from) * (1 - (1 - p) ** 2.6), true);
      slow = dt > .034 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 12 && scale > .5) { scale *= .78; slow = 0; resize(); }  // weaker phone: fewer pixels, same sky
      if (p === 1) tween = null;
    }
    last = ts; let moving = false;
    for (const k in goal) { const d = goal[k] - now[k]; if (Math.abs(d) > .003) { now[k] += d * (calm.matches ? 1 : Math.min(1, dt * 4)); moving = true; } }
    dirty = moving;
    const e = elevation(minute);
    sky.draw({ ...now, el: e, sunX: .02 + minute * .0042, land, horizon, text: words, time: calm.matches ? 0 : (ts - t0) / 1000, wave: calm.matches ? 0 : clamp((ts - waveAt) / 2600), life: calm.matches ? 0 : 1 });
    if (!canvas.classList.contains('on')) canvas.classList.add('on');
  }
  if (!calm.matches || dirty || tween) wake();
}
const wake = () => { frame ||= requestAnimationFrame(tick); };

function thumb(f, w = 220, h = 170) {                            // the real sky of that evening, in small
  const c = el('canvas', { width: w, height: h });
  if (mini) { mini.draw({ ...look(f), el: -1.6, sunX: 0, land: f.land ? (city ? 2 : 1) : 0, horizon: .3, time: 9 }); c.getContext('2d').drawImage(small, 0, 0, w, h); }
  return c;
}

// ---------- the timeline ----------
const pct = m => (m + 45) / 83;
function setMinute(m, auto) {
  const before = minute; minute = clamp(m, -45, 38); dirty = true;
  if (before < 0 !== minute < 0) { if (before < 0) waveAt = performance.now(); if (!auto && drag) navigator.vibrate?.(8); }
  const f = view === 'start' ? null : cur(), s = $('scrub'); s.value = minute;
  if (f) {
    const t = f.t + minute * 6e4, n = Math.round(minute), c = $('clock');
    c.textContent = time(t); c.style.left = `calc(11px + (100% - 22px) * ${pct(minute)})`;
    s.setAttribute('aria-valuetext', `${time(t)}, ${n === 0 ? 'רגע השקיעה' : n < 0 ? `${-n} דקות לפני השקיעה` : `${n} דקות אחרי השקיעה`}`);
  }
  wake();
}
let drag = null;
const air = $('air');
air.addEventListener('pointerdown', e => { if (body.dataset.state !== 'result') return; tween = null; drag = { x: e.clientX, m: minute, moved: false }; air.setPointerCapture(e.pointerId); });
air.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true; setMinute(drag.m + dx / Math.min(innerWidth, 560) * 80); });
const drop = e => { if (!drag) return; const tap = !drag.moved && e.type === 'pointerup'; drag = null; if (tap) animate(-45, resting, 4200); else hideHint(); };
air.addEventListener('pointerup', drop); air.addEventListener('pointercancel', drop);
$('scrub').addEventListener('input', e => { tween = null; setMinute(+e.target.value); hideHint(); });
function hideHint() { $('hint').hidden = true; store.set('hint', 1); }

// ---------- render ----------
const state = (s = phase) => { phase = s; body.dataset.state = view === 'start' ? 'welcome' : s; requestAnimationFrame(() => { resize(); wake(); }); };
function countTo(n, play) {
  const e = $('score'); clearInterval(countTo.t); if (!play || calm.matches) { e.textContent = n; return; }
  let i = 1; e.textContent = i; if (n > 1) countTo.t = setInterval(() => { e.textContent = ++i; if (i >= n) { clearInterval(countTo.t); e.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' }); } }, 1500 / n);
}
function renderDay(play) {
  const f = cur(); if (!f) return;
  goal = look(f); land = data.sea === false ? (city ? 2 : 1) : 0;
  const wd = new Date(f.t).toLocaleDateString('he-IL', { timeZone: tz(), weekday: 'long' }), dn = dayName(f.t, true);
  $('when').textContent = dn === wd ? wd : `${dn}, ${wd}`;
  $('verdict').textContent = VERDICT[f.level]; countTo(points(f.score), play);
  $('reason').textContent = REASON[reason(f)] + (f.before && Math.abs(f.before - points(f.score)) >= 2 ? ` קודם זה היה ${f.before}.` : '');
  $('conf').textContent = f.n < 3 ? 'רוב המקורות לא זמינים כרגע, אז הציון פחות בטוח.' : `${f.agree === f.n ? 'כל' : f.agree + ' מתוך'} ${f.n} המקורות קרובים לציון שלנו. ${['הם חלוקים הערב, שווה לבדוק שוב קרוב לשקיעה.', 'אפשר לתכנן לפי זה, ולבדוק שוב קרוב לשקיעה.', 'זה סימן טוב לתחזית יציבה.'][f.conf]}`;
  const m = t => (t - f.t) / 6e4, a = pct(m(f.best.from)), b = pct(m(f.best.to)), z = pct(0), peak = m(f.best.peak);
  Object.assign($('glowZone').style, { left: a * 100 + '%', width: (b - a) * 100 + '%' }); $('setMark').style.left = z * 100 + '%';
  $('setLabel').textContent = `שקיעה ${time(f.t)}`; $('setLabel').style.left = `calc(11px + (100% - 22px) * ${z} + 5px)`;
  $('peakLabel').textContent = `השיא ${time(f.best.peak)}`; $('peakLabel').style.left = `calc(11px + (100% - 22px) * ${z} + 15px)`;
  resting = peak;
  document.querySelectorAll('#days button').forEach((x, i) => x.setAttribute('aria-pressed', i === day));
  // details
  const word = (v, w) => w[v < .06 ? 0 : v < .3 ? 1 : v < .7 ? 2 : 3], C = ['אין', 'מעט', 'חלקי', 'הרבה'];
  $('factors').replaceChildren(...[
    ['עננים גבוהים (הם נצבעים)', f.high, word(f.high, C), 'var(--sun)'], ['עננים בינוניים (גם הם)', f.mid, word(f.mid, C), 'var(--sun)'],
    ['עננים נמוכים (מסתירים)', f.low, word(f.low, C)], ['דרך האור מהמערב', f.path, f.path > .8 ? 'פתוחה' : f.path > .5 ? 'פתוחה חלקית' : 'חסומה', 'var(--sun)'],
    ['אובך', clamp((f.aod ?? 0) / .8), f.aod == null ? 'אין נתון' : f.aod < .2 ? 'אוויר נקי' : f.aod < .4 ? 'מעט' : 'כבד'],
  ].map(([n, v, w, c]) => { const i = el('i'); i.style.cssText = `--v:${Math.round(v * 100)};${c ? `--c:${c}` : ''}`; return el('div', {}, el('dt', { textContent: n }), el('dd', { textContent: w }), i); }));
  renderSources(f);
  $('updated').textContent = data.fetched ? `עודכן ב-${time(data.fetched)}. שקיעה בכיוון ${Math.round(f.az)}°.` : '';
  if (play) animate(-45, peak, 4200); else animate(Math.min(minute, peak - 22), peak, 1500);
}
/** Seven opinions: first one line of dots, then in words what each service expects. */
const heard = m => {                                             // what one model says, in the words of the reasons above
  if (m.wet < 1) return 'גשם סביב השקיעה';
  if (m.view < .6) return 'עננים נמוכים שמסתירים';
  const c = 1 - (1 - m.high) * (1 - m.mid), n = m.high >= m.mid ? 'גבוהים' : 'בינוניים';
  if (c < .12) return 'שמיים נקיים, בלי עננים להיצבע';
  return `${c < .35 ? 'מעט עננים ' + n : c < .85 ? 'עננים ' + n : 'כיסוי עננים מלא'}, ${m.path < .55 ? 'והמערב חסום' : 'והמערב פתוח'}`;
};
async function renderSources(f) {
  const { models } = await config(), all = [...f.models].sort((x, y) => y.score - x.score), x = s => `calc(9px + (100% - 18px) * ${clamp(s / 100)})`, name = id => models[id] ?? ['נורווגיה', 'גיבוי, כשהשאר לא זמינים'];
  const dots = all.map((m, i) => { const e = el('i', { title: `${name(m.id)[0]}: ${points(m.score)}` }), row = all.slice(0, i).filter(o => Math.abs(o.score - m.score) < 5).length; e.style.left = x(m.score); e.style.translate = `0 ${row ? (row % 2 ? 1 : -1) * Math.ceil(row / 2) * 6 : 0}px`; return e; });
  const us = el('b', { textContent: `הציון שלנו: ${points(f.score)}` }); us.style.left = `clamp(58px, ${x(f.score)}, calc(100% - 58px))`;
  $('strip').replaceChildren(us, ...dots, el('span', { textContent: 'אפור ופשוט' }), el('span', { textContent: 'ערב נדיר' }));
  $('strip').setAttribute('role', 'img'); $('strip').setAttribute('aria-label', all.map(m => `${name(m.id)[0]} ${points(m.score)}`).join(', '));
  $('sources').replaceChildren(...all.map(m => el('li', {}, el('span', {}, name(m.id)[0], el('small', { textContent: `צופים: ${heard(m)}` }), el('small', { textContent: name(m.id)[1] })), el('b', { textContent: points(m.score) }))));
  $('srcNote').textContent = 'אנחנו לוקחים את הציון האמצעי, כדי ששירות אחד שטועה לא יזיז את התחזית.' + (f.sat ? ` את העננים תיקנו לפי תמונת הלוויין מ-${time(f.sat)}.` : '');
}
$('srcBox').addEventListener('toggle', () => $('srcBox').open && track('sources'));
function render(play) {
  $('placeName').textContent = place.name; document.title = `השקיעה ב${place.name}`;
  $('days').replaceChildren(...data.days.map((f, i) => {
    const b = el('button', { onclick() { day = i; renderDay(); track('day', i); } }, thumb(f), el('span', {}, dayName(f.t), el('b', { textContent: points(f.score) })));
    b.setAttribute('aria-label', `${dayName(f.t)}: ${points(f.score)} מתוך 10, ${VERDICT[f.level]}`); return b;
  }));
  state('result'); if (view !== 'start') renderDay(play); renderAsk(); renderWhere(); track('view', place.name);
  $('hint').hidden = !!store.get('hint') || calm.matches;
}

// ---------- loading ----------
const spot = p => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
async function open(p, { play = true, save = true, url = false } = {}) {
  const id = ++loading; place = p; day = 0; leaveStart();
  if (save) { store.set('place', p); store.set('recent', [p, ...store.get('recent', []).filter(x => spot(x) !== spot(p))].slice(0, 5)); keep(); }
  if (!url && location.search) history.replaceState(history.state, '', location.pathname);
  $('placeName').textContent = p.name;
  const c = store.get('last'), fresh = c && c.spot === spot(p) && Date.now() - c.fetched < 6 * 36e5 && c.days?.[0]?.t > Date.now() - 45 * 6e4;
  if (fresh) { data = c; city = await isCity(p); render(play); play = false; if (Date.now() - c.fetched < 15 * 6e4) return; }
  else { $('waitText').textContent = `בודק את השמיים ב${p.name}`; $('retry').hidden = true; state('wait'); }
  const began = performance.now();
  try {
    const d = await load(p); if (id !== loading) return;
    if (d.polar) { $('waitText').textContent = 'אין שם שקיעה בתקופה הזו. השמש לא יורדת, או לא עולה.'; return state('wait'); }
    if (!d.days.length) throw new Error('empty');
    city = await isCity(p); remember(p, d); data = { ...d, spot: spot(p) }; store.set('last', data); loaded(performance.now() - began); render(play);
  } catch (e) {
    console.warn(e); if (id !== loading) return; track('nowx');
    if (fresh) return toast('אין חיבור כרגע. זו התחזית האחרונה שנשמרה.');
    $('waitText').textContent = navigator.onLine ? 'שירותי מזג האוויר לא עונים כרגע.' : 'אין חיבור לאינטרנט.'; $('retry').hidden = false; state('wait');
  }
}
/** Inside a town, away from the sea, the skyline is a skyline. */
const isCity = async p => { try { return (await getRows()).some(r => r[4] === 'c' && (r[5] >= 90 || r[5] >= 74 && r[2] > 31.7 && r[2] < 32.5 && r[3] < 35) && km(p.lat, p.lon, r[2], r[3]) < 4); } catch { return false; } };
/** Keeps the last forecast shown before each sunset: it feeds "it was 8 before" and is saved with the rating. */
function remember(p, d) {
  const seen = store.get('seen', {}), at = Date.now();
  for (const k in seen) if (seen[k].t < at - 3 * 864e5) delete seen[k];
  for (const f of [d.past, ...d.days].filter(Boolean)) {
    const k = `${spot(p)}|${dateKey(f.t, d.tz ?? undefined)}`, old = seen[k];
    f.before = old?.points ?? null; f.land = d.sea === false;
    if (old && f.t < at) continue;                               // after the sunset the forecast is closed
    const r = v => v == null ? null : +v.toFixed(2);
    seen[k] = { t: f.t, points: points(f.score), snap: { score: r(f.score), raw: r(f.score), v: VERSION, lead: r((f.t - at) / 36e5), high: r(f.high), mid: r(f.mid), low: r(f.low), path: r(f.path), view: r(f.view), air: r(f.air), aod: r(f.aod), conf: f.conf, models: Object.fromEntries(f.models.map(m => [m.id, r(m.score)])), in: Object.fromEntries(f.models.map(m => [m.id, ['low', 'mid', 'high'].map(k => m.p.map(x => Math.round(x[k] * 100)))])) } };
  }
  store.set('seen', seen);
}
$('retry').onclick = () => open(place);

// ---------- sheets (the phone's back button closes them) ----------
function sheet(id) { const d = $(id); if (d.open) return; d.showModal(); history.pushState({ sheet: id, view }, ''); }
function closeSheet() { if (document.querySelector('dialog[open]')) history.back(); }
addEventListener('popstate', e => { const k = e.state?.sheet; document.querySelectorAll('dialog[open]').forEach(d => d.id === k || d.close()); if (!k) show(e.state?.view ?? first, false); wake(); });
/** Three places: the opening screen, the forecast, the map. The phone's back button walks back through them. */
let first = 'home';
function show(v, push = true) {
  if (v === view) return; view = v; body.dataset.view = v; $('home').hidden = v === 'map'; $('map').hidden = v !== 'map';
  if (push) history.pushState({ view: v, pushed: true }, '');
  scrollTo(0, 0); tween = null;
  if (v === 'map') { track('map'); spots.openMap(); return; }
  if (v === 'start') { goal = { ...WELCOME }; land = 0; renderStart(); state(); animate(-45, 9, 5200); }
  else if (!data && phase === 'boot') { view = 'home'; show('start', false); }
  else { state(); if (data && phase === 'result') renderDay(); }
}
/** Choosing a place on the opening screen leads to the forecast. */
function leaveStart() { if (view !== 'start') return; if (phase === 'boot') phase = 'wait'; if (history.state?.pushed && first === 'home') { view = 'home'; body.dataset.view = 'home'; state(); history.back(); } else { view = 'map'; show('home'); } }
function renderStart() {
  const l = store.get('recent', []).slice(0, 4); $('lastBox').hidden = !l.length;
  $('lastBox').replaceChildren(el('p', { textContent: 'המקומות האחרונים שלכם' }), el('div', {}, ...l.map(p => el('button', { textContent: p.name, onclick: () => open(p) }))));
}
$('startBtn').onclick = () => show('start'); $('mapBack').onclick = () => history.state?.pushed ? history.back() : show(data ? 'home' : 'start');
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) closeSheet(); });
});
document.querySelectorAll('dialog').forEach(d => new MutationObserver(() => d.open || wake()).observe(d, { attributes: true, attributeFilter: ['open'] }));
const afterClose = fn => { addEventListener('popstate', () => setTimeout(fn, 0), { once: true }); closeSheet(); };

// ---------- choosing a place ----------
const POPULAR = [['חוף גורדון, תל אביב', 32.083, 34.767], ['חיפה', 32.794, 34.99], ['ירושלים', 31.777, 35.235], ['חוף בית ינאי', 32.387, 34.862], ['אשדוד', 31.804, 34.655], ['מצפה רמון', 30.61, 34.801], ['אילת', 29.557, 34.952]];
const toPlace = ([name, lat, lon]) => ({ name, lat, lon });
let hits = [], active = -1, online = 0;
function showHits(list) {
  hits = []; active = -1;
  $('hits').replaceChildren(...list.map(x => {
    if (x.label) return el('li', { className: 'label', textContent: x.label, role: 'presentation' });
    const i = hits.push(x) - 1, li = el('li', { id: 'h' + i, className: x.gps ? 'gps' : '', onclick: () => pick(x) }, icon(x.gps ? 'gps' : 'pin'), el('span', {}, x.name, ...(x.sub ? [el('small', { textContent: x.sub })] : [])));
    li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false'); return li;
  }));
}
function idle() {
  const rec = store.get('recent', []);
  showHits([{ gps: true, name: 'איפה שאני עכשיו' }, ...(rec.length ? [{ label: 'אחרונים' }, ...rec] : []), { label: 'מקומות אהובים לשקיעה' }, ...POPULAR.map(toPlace).filter(p => !rec.some(r => spot(r) === spot(p)))]);
}
async function openSearch() { track('search'); $('q').value = ''; idle(); sheet('search'); $('q').focus(); try { await getRows(); } catch { /* online search still works */ } }
function pick(x) { if (x.gps) return afterClose(locate); afterClose(() => open({ name: x.name, lat: x.lat, lon: x.lon })); }
let wait;
$('q').addEventListener('input', async () => {
  const q = $('q').value.trim(), id = ++online; clearTimeout(wait); if (!q) return idle();
  let local = [];
  try { local = search(await getRows(), q, place).map(r => ({ name: r[0], sub: r[1], lat: r[2], lon: r[3] })); } catch { /* fall through to online */ }
  if (id !== online) return;
  const wide = q.length > 2 && local.length < 6;
  showHits(local.length ? local : [{ label: wide ? 'מחפש בכל העולם' : 'עוד אות אחת' }]);
  if (wide) wait = setTimeout(async () => {
    let more = []; try { more = (await (await fetch('api.php?a=geo&q=' + encodeURIComponent(q))).json()).r ?? []; } catch { /* offline */ }
    if (id !== online) return;
    const all = [...local, ...more.map(([name, sub, lat, lon]) => ({ name, sub, lat, lon })).filter(m => !local.some(l => l.name === m.name && km(l.lat, l.lon, m.lat, m.lon) < 12))];
    showHits(all.length ? all : [{ label: 'לא מצאתי מקום כזה. אפשר לנסות שם של עיר קרובה.' }]);
  }, 350);
});
$('q').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); const x = hits[Math.max(0, active)]; if (x && !(x.gps && $('q').value)) pick(x); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
  active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
  hits.forEach((_, i) => $('h' + i).setAttribute('aria-selected', i === active)); $('h' + active).scrollIntoView({ block: 'nearest' }); $('q').setAttribute('aria-activedescendant', 'h' + active);
});
function locate() {
  if (!navigator.geolocation) { openSearch(); return toast('הטלפון לא נותן מיקום. אפשר לחפש מקום.'); }
  const back = phase; leaveStart(); $('waitText').textContent = 'מחפש איפה אתם'; $('retry').hidden = true; state('wait');
  navigator.geolocation.getCurrentPosition(async ({ coords: c }) => {
    track('gps'); spots.setHere(c.latitude, c.longitude);
    const lat = +c.latitude.toFixed(2), lon = +c.longitude.toFixed(2);  // about a kilometre: enough for a sky, and private
    let name = 'המיקום שלי'; try { name = nearest(await getRows(), c.latitude, c.longitude)?.[0] ?? name; } catch { /* keep */ }
    open({ name, lat, lon });
  }, () => { track('nogps'); if (back === 'result' && data) state('result'); else { phase = 'boot'; view = 'map'; show('start', false); } openSearch(); toast('לא קיבלתי מיקום. אפשר לחפש מקום בשם.'); }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 6e5 });
}
$('placeBtn').onclick = openSearch; $('pickBtn').onclick = openSearch; $('gpsBtn').onclick = locate;

// ---------- sharing ----------
const base = location.origin + location.pathname.replace(/[^/]*$/, '');
const link = f => `${base}?p=${place.lat},${place.lon}&n=${encodeURIComponent(place.name)}&d=${dateKey(f.t)}&s=${points(f.score)}`;
async function shareLink(f = cur()) {
  if (!f) return; track('share');
  const text = `השקיעה ${dayName(f.t, true)} ב${place.name}: ${points(f.score)} מתוך 10, ${VERDICT[f.level]}. השיא ב-${time(f.best.peak)}. באים לראות?`, url = link(f);
  if (navigator.share) { try { await navigator.share({ text, url }); } catch (e) { if (e.name !== 'AbortError') copy(text, url); } } else copy(text, url);
}
async function copy(text, url) { try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('הקישור הועתק'); } catch { toast('לא הצלחתי להעתיק. אפשר להעתיק מהכתובת למעלה.'); } }
$('shareBtn').onclick = () => shareLink();

function drawCard(f) {
  const W = 1080, H = 1920, g = Object.assign(document.createElement('canvas'), { width: W, height: H }), s = createSky(g, { preserve: true });
  const c = el('canvas', { width: W, height: H }), x = c.getContext('2d');
  if (s) { s.draw({ ...look(f), el: -2.2, sunX: 0, land, horizon: .4, time: 9 }); x.drawImage(g, 0, 0); g.getContext('webgl').getExtension('WEBGL_lose_context')?.loseContext(); }
  else { const p = palette(-2), gr = x.createLinearGradient(0, 0, 0, H); [3, 2, 1, 0].forEach((k, i) => gr.addColorStop(i * .2, css(p[k]))); gr.addColorStop(1, '#0e1228'); x.fillStyle = gr; x.fillRect(0, 0, W, H); }
  const sh = x.createLinearGradient(0, H * .58, 0, H); sh.addColorStop(0, 'rgb(14 18 40 / 0)'); sh.addColorStop(.6, 'rgb(14 18 40 / .8)'); x.fillStyle = sh; x.fillRect(0, 0, W, H);
  x.direction = 'rtl'; x.textAlign = 'right'; x.fillStyle = '#fff4e4';
  const line = (t, font, y, max = W - 180) => { let n = parseInt(font.match(/(\d+)px/)[1]); x.font = font; while (x.measureText(t).width > max && n > 30) { n -= 4; x.font = font.replace(/\d+px/, n + 'px'); } x.fillText(t, W - 90, y); };
  line(`${place.name}, ${dayName(f.t, true)}`, '600 52px Assistant', 1330);
  line(VERDICT[f.level], '400 150px Suez', 1490);
  line(`${points(f.score)} מתוך 10. השיא ב-${time(f.best.peak)}`, '600 58px Assistant', 1590);
  x.globalAlpha = .8; line(`מה השקיעה?  ${location.host}`, '600 40px Assistant', 1740);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
}
$('cardBtn').onclick = async () => {
  track('card');
  const f = cur(); await Promise.all([document.fonts.load('150px Suez', 'ש'), document.fonts.load('600 52px Assistant', 'ש0')]);
  const file = new File([await drawCard(f)], 'sunset.jpg', { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = el('a', { href: URL.createObjectURL(file), download: 'sunset.jpg' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2e4); toast('התמונה נשמרה');
};

// ---------- viewpoints ----------
spots.setup({ $, el, icon, track, sheet, closeSheet, afterClose, toast, shrink, time, dayName, getRows, search, copy, base, deviceId, VERDICT, store, keep, me, open: p => { if (view === 'map') { if (history.state?.pushed) { view = 'home'; $('home').hidden = false; $('map').hidden = true; body.dataset.view = 'home'; scrollTo(0, 0); history.back(); } else show('home'); } open(p); }, here: () => place });
$('whereBtn').onclick = () => { show('map'); spots.sortBy('near'); };
$('mapBtn').onclick = () => { show('map'); spots.sortBy('near', true); };
async function renderWhere() {
  const at = place, [n] = await spots.near(at.lat, at.lon, 1).catch(() => []); if (place !== at) return;
  $('whereSub').textContent = n ? `${spots.far(n.d)}: ${n.s.n}` : 'נקודות תצפית לשקיעה בכל הארץ';
  const p = n?.s.p[0]; $('wherePic').replaceChildren(...(p ? [el('img', { src: p.t ?? p.f, alt: '' })] : []));
}
spots.onGroups(g => {
  const names = { n: 'צפון', c: 'מרכז', j: 'ירושלים', s: 'דרום' }, list = Object.entries(g).filter(([k, u]) => names[k] && /^https:\/\/chat\.whatsapp\.com\//.test(u));
  $('groupBox').hidden = !list.length; $('groups').replaceChildren(...list.map(([k, u]) => el('a', { className: 'second', href: u, target: '_blank', rel: 'noopener', textContent: names[k], onclick: () => track('group', names[k]) })));
});

// ---------- how was it ----------
let review = null;
const rated = () => store.get('log', []);
/** The sunset that can be rated now: from ten minutes after it until the next afternoon. */
function rateable() {
  if (!place || !data) return null;
  const t = lastSunset(Date.now(), place.lat, place.lon); if (!t) return null;
  const age = (Date.now() - t) / 6e4, key = `${spot(place)}|${dateKey(t)}`;
  return { t, key, age, done: rated().find(r => r.key === key), snap: store.get('seen', {})[key]?.snap ?? null };
}
const scaleButtons = (box, on) => box.replaceChildren(...RATE.map((n, i) => { const b = el('button', { type: 'button', onclick: () => on(i + 1) }, el('img', { src: `assets/img/l${i + 1}.jpg`, alt: '', width: 120, height: 120 }), n); b.setAttribute('aria-pressed', 'false'); return b; }));
function renderAsk() {
  const r = rateable(), show = r && !r.done && r.age > 10 && r.age < 20 * 60 && r.snap && !store.get('skip', []).includes(r.key);
  $('ask').hidden = !show;
  if (show) { $('askText').textContent = `ראיתם את השקיעה ${dayName(r.t, true)} ב${place.name}?`; scaleButtons($('askScale'), n => rate(n)); }
  $('rateBtn').hidden = !r || r.age < 10 || r.age > 20 * 60; $('rateSub').textContent = r ? `${place.name}, ${dayName(r.t, true)} ב-${time(r.t)}` : '';
  requestAnimationFrame(resize);
}
function openRate() {
  const r = rateable(); if (!r) return;
  $('rateWhat').textContent = `${place.name}, ${dayName(r.t, true)} ב-${time(r.t)}`;
  $('rateForm').hidden = true; $('rateDone').hidden = true; $('rateForm').reset(); $('nick').value = store.get('name', ''); setPhoto(null); $('rateScale').hidden = false; $('rateT').textContent = 'איך הייתה השקיעה?';
  scaleButtons($('rateScale'), n => rate(n));
  if (r.done) { mark(r.done.rating); }
  sheet('rate');
}
const mark = n => [...$('rateScale').children].forEach((b, i) => b.setAttribute('aria-pressed', i + 1 === n));
$('rateBtn').onclick = openRate;
async function rate(n) {
  const r = rateable(); if (!r) return;
  if (!$('rate').open) openRate(); mark(n); navigator.vibrate?.(8);
  const at = { ...place }; review = null;
  $('savedText').textContent = 'שומר'; $('rateForm').hidden = false; $('rateDone').hidden = true; $('sendMore').disabled = true;
  try {
    const res = await fetch('api.php?a=rate', { method: 'POST', body: JSON.stringify({ rating: n, lat: at.lat, lon: at.lon, place: at.name, sunset: Math.round(r.t / 1000), date: dateKey(r.t), device: deviceId, forecast: r.snap }) }), j = await res.json();
    if (!res.ok) throw new Error(j.error);
    review = j;
    store.set('log', [{ key: r.key, t: r.t, name: at.name, rating: n, told: r.snap ? points(r.snap.score) : null }, ...rated().filter(x => x.key !== r.key)].slice(0, 80));
    track('rate', n); $('savedText').textContent = 'נשמר, תודה.'; $('sendMore').disabled = false; $('ask').hidden = true; keep(); requestAnimationFrame(resize);
    if (r.snap) $('savedText').textContent += ` אנחנו אמרנו ${points(r.snap.score)} מתוך 10.`;
  } catch (e) { mark(0); $('rateForm').hidden = true; toast(e.message && !/fetch|JSON|network/i.test(e.message) ? e.message : 'הדירוג לא נשמר. כדאי לבדוק את החיבור ולנסות שוב.'); }
}
let photo = null;
function setPhoto(blob) { photo = blob; const i = $('photoPrev'); if (i.src) URL.revokeObjectURL(i.src); i.hidden = !blob; if (blob) i.src = URL.createObjectURL(blob); else i.removeAttribute('src'); $('photoText').textContent = blob ? 'להחליף תמונה' : 'להוסיף תמונה'; }
async function shrink(file, max, q) {                             // also drops the location and camera details
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }));
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', q));
}
$('photo').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { setPhoto(await shrink(f, 1600, .82)); } catch { toast('לא הצלחתי לפתוח את התמונה הזו. אפשר לנסות אחרת.'); } e.target.value = ''; };
$('rateForm').onsubmit = async e => {
  e.preventDefault(); const btn = $('sendMore'), d = new FormData($('rateForm')); d.append('id', review.id); d.append('token', review.token); d.append('device', deviceId); if (photo) d.append('photo', photo, 'sunset.jpg');
  btn.disabled = true; btn.textContent = 'שולח';
  try {
    const res = await fetch('api.php?a=more', { method: 'POST', body: d }), j = await res.json(); if (!res.ok) throw new Error(j.error);
    if (photo) track('photo'); if ($('nick').value.trim()) { store.set('name', $('nick').value.trim()); keep(); }
    $('rateForm').hidden = true; $('rateScale').hidden = true; $('rateWhat').textContent = ''; $('rateT').textContent = 'קיבלנו'; $('rateDone').hidden = false;
  } catch (x) { toast(x.message && !/fetch|JSON|network/i.test(x.message) ? x.message : 'לא נשלח. כדאי לבדוק את החיבור ולנסות שוב.'); }
  btn.disabled = false; btn.textContent = 'לשלוח';
};
$('rateShare').onclick = () => shareLink(data.days[0]);
// ---------- home screen ----------
let prompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('installBtn').hidden = false; });
if (isIOS && !installed) $('installBtn').hidden = false;
$('installBtn').onclick = async () => { if (prompt) { track('install'); prompt.prompt(); const r = await prompt.userChoice; prompt = null; if (r.outcome === 'accepted') $('installBtn').hidden = true; } else $('installSub').textContent = 'בספארי: כפתור השיתוף, ואז "הוספה למסך הבית"'; };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- go ----------
$('scrub').addEventListener('change', () => track('drag')); air.addEventListener('pointerup', () => $('hint').hidden && track('drag'));
addEventListener('resize', () => { resize(); wake(); }); addEventListener('scroll', () => { wake(); if (view === 'home' && scrollY > 300) track('more'); }, { passive: true }); calm.addEventListener('change', () => { dirty = true; wake(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; wake(); if (place && data && (Date.now() - data.fetched > 30 * 6e4 || data.days[0].t < Date.now() - 45 * 6e4)) open(place, { play: false }); else if (data) renderAsk(); });
document.fonts.ready.then(resize);

body.dataset.view = 'home'; $('forget').onclick = async () => { try { await forget(); location.replace(base); } catch { toast('לא הצלחתי. כדאי לבדוק את החיבור.'); } };
const q = new URLSearchParams(location.search), m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(q.get('p') ?? ''), wantsMap = q.has('add') || /^[a-z0-9-]{2,40}$/.test(q.get('spot') ?? '');
history.replaceState({ view: 'home' }, '');
if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) {
  const p = { name: (q.get('n') ?? '').slice(0, 60), lat: +m[1], lon: +m[2] };
  (async () => { if (!p.name) p.name = nearest(await getRows().catch(() => []), p.lat, p.lon)?.[0] ?? 'המקום ששותף'; open(p, { save: false, url: true }); })();
} else if (store.get('place')) open(store.get('place'), { save: false, url: wantsMap });
else { first = 'start'; history.replaceState({ view: 'start' }, ''); show('start', false); }
const known = recall(8000);                                          // also renews the cookie, and tells whether the owner is here
if (wantsMap) { show('map'); if (q.get('spot')) spots.openSpot(q.get('spot')); else known.then(() => spots.add()); }
known.then(v => { if (v === false && store.get('place')) keep(); spots.owner(); });
