// track.js: what happened in this visit, in a few words. Counted without names; the server keeps no IP address (lib_stats.php).
const box = (k, d) => { try { return JSON.parse(localStorage.getItem('sky.' + k)) ?? d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem('sky.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
const q = new URLSearchParams(location.search), ua = navigator.userAgent, ref = document.referrer;
const from = () => {
  const own = /^[a-z0-9_-]{2,24}$/i.exec(q.get('from') ?? ''); if (own) return own[0];     // ?from=insta : a link of our own, counted by name
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'app';
  if (q.has('p') || q.has('spot')) return 'share';
  for (const [k, r] of [['instagram', /Instagram|instagram\.com/], ['facebook', /FBAN|FBAV|facebook\.com/], ['whatsapp', /whatsapp/i], ['tiktok', /tiktok/i], ['telegram', /t\.me|telegram/i], ['google', /google\./]]) if (r.test(ua) && k !== 'google' || r.test(ref)) return k;
  return 'direct';
};
let queue = [], seen = new Set(), ms = 0, shown = 0, since = document.hidden ? 0 : Date.now(), timer = 0, visit = null, device = '';
function send() {
  clearTimeout(timer); timer = 0; if (!visit || !device) return;
  const dur = Math.round((shown + (since ? Date.now() - since : 0)) / 1000);
  const body = JSON.stringify({ d: device, s: visit.s, n: visit.n, src: visit.src, dur, ms, ev: queue.splice(0, 60) });
  try { if (!navigator.sendBeacon?.('api.php?a=ev', body)) fetch('api.php?a=ev', { method: 'POST', body, keepalive: true }).catch(() => {}); } catch { /* counting never breaks the app */ }
}
/** Each action is counted once a visit (per value). */
export function track(name, value = '') {
  const k = name + '|' + value; if (seen.has(k) || seen.size > 80) return; seen.add(k); queue.push([name, String(value).slice(0, 160)]);
  timer ||= setTimeout(send, 4000);
}
export const loaded = t => { ms ||= Math.round(t); };
export function startVisit(id) { device = id; const n = box('visits', 0) + 1; put('visits', n); visit = { s: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), n, src: from() }; timer ||= setTimeout(send, 4000); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (since) shown += Date.now() - since; since = 0; send(); } else since = Date.now();
});
addEventListener('error', e => track('err', `${e.message} ${(e.filename ?? '').split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', e => track('err', String(e.reason?.message ?? e.reason)));
