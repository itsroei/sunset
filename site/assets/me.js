// me.js: this browser is remembered by our own server (a cookie only the server can read), so the chosen place and name
// survive an update of the app and a phone that clears its storage. No account, no password. Private browsing starts clean.
export const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('sky.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('sky.' + k, JSON.stringify(v)); } catch { /* full or private mode */ } } };
const KEEP = ['device', 'place', 'recent', 'name', 'log', 'hint', 'visits'];
export const me = { admin: false };
let timer = 0;
/** What the server remembers. Fills only what is missing here. */
export async function recall(ms) {
  try {
    const j = await (await fetch('api.php?a=me', { signal: AbortSignal.timeout(ms) })).json(); me.admin = !!j.admin;
    for (const k of KEEP) if (j.v?.[k] != null && store.get(k) == null) store.set(k, j.v[k]);
    return !!j.v;
  } catch { return null; }
}
export function keep() {
  clearTimeout(timer); timer = setTimeout(() => {
    const v = {}; for (const k of KEEP) { const x = store.get(k); if (x != null) v[k] = k === 'log' ? x.slice(0, 60) : x; }
    fetch('api.php?a=me', { method: 'POST', body: JSON.stringify(v), keepalive: true }).catch(() => {});
  }, 1200);
}
export async function forget() { clearTimeout(timer); await fetch('api.php?a=forget', { method: 'POST' }); for (const k of Object.keys(localStorage)) if (k.startsWith('sky.')) localStorage.removeItem(k); }
