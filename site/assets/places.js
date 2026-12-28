// places.js: instant, forgiving search over 3,700 Israeli towns, beaches and viewpoints. Works offline.
export const km = (a, b, c, d) => Math.hypot((a - c) * 111.2, (b - d) * 111.2 * Math.cos(a * Math.PI / 180));

/** Same word, however it is typed: final letters, doubled yod/vav, quotes, hyphens and "ה" of the article are ignored. */
export const norm = s => s.toLowerCase().replace(/[\u0591-\u05c7"'`׳״.,]/g, '').replace(/[-–־/()]/g, ' ')
  .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
  .replace(/קרית/g, 'קריית').replace(/יי+/g, 'י').replace(/וו+/g, 'ו').replace(/\s+/g, ' ').trim();

function near(a, b) {                       // at most one typo between a and the beginning of b
  if (a.length < 3) return false;
  for (const len of [a.length, a.length - 1, a.length + 1]) {
    const t = b.slice(0, len); let i = 0, j = 0, bad = 0;
    while (i < a.length && j < t.length) {
      if (a[i] === t[j]) { i++; j++; continue; }
      if (++bad > 1) break;
      if (a[i + 1] === t[j] && a[i] === t[j + 1]) { i += 2; j += 2; }
      else if (a.length > t.length) i++; else if (a.length < t.length) j++; else { i++; j++; }
    }
    if (bad + (a.length - i) + (t.length - j) <= 1) return true;
  }
  return false;
}

/** rows: [name, context, lat, lon, kind, weight]. here: { lat, lon } lifts closer places. */
export function search(rows, query, here = null, limit = 7) {
  const q = norm(query); if (!q) return [];
  const words = q.split(' '), out = [];
  for (const r of rows) {
    const n = r.n ??= norm(r[0]), all = r.w ??= (n + ' ' + norm(r[1])).split(' ');
    let s = 0;
    if (n === q || n === 'ה' + q) s = 100; else if (n.startsWith(q)) s = 78;
    else if (n.includes(' ' + q)) s = 64;
    else {
      let sum = 0;
      for (const w of words) {
        let b = 0;
        for (const x of all) b = Math.max(b, x === w ? 60 : x.startsWith(w) ? 54 : x === 'ה' + w || x.startsWith('ה' + w) ? 50 : near(w, x) ? 30 : 0);
        if (!b) { sum = 0; break; } sum += b;
      }
      s = sum / words.length;
    }
    if (!s) continue;
    s += r[5] * .3 - (here ? Math.min(12, km(here.lat, here.lon, r[2], r[3]) / 20) : 0);
    out.push([s, r]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1]);
}
export function nearest(rows, lat, lon, max = 12) {
  let best = null, d = max;
  for (const r of rows) if (r[4] === 'c' && r[5] >= 20) { const k = km(lat, lon, r[2], r[3]); if (k < d) { d = k; best = r; } }
  return best;
}
