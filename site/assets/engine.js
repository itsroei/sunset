// engine.js: the forecast. Pure functions, no DOM and no network, so every rule here is covered by tests/.
//
// Method (docs/ACCURACY.md has the sources):
//  1. Eight points are sampled from the viewer towards the setting sun, 0 to 400 km. That is the path the light takes.
//  2. Every weather model gets its own score. The result is the MEDIAN of the scores. Clouds are never averaged
//     between models: one model with 0% and one with 100% do not mean a perfect 50%.
//  3. The spread between the models becomes the confidence.
//  4. In the last three hours the clouds are corrected towards what the satellite really sees (measured gain: docs/ACCURACY.md).
export const VERSION = 2;
export const KM = [0, 25, 50, 100, 150, 200, 300, 400];
const RAD = Math.PI / 180, DAY = 864e5;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---------- sun ----------
/** Sun position. Returns { el, az } in degrees (az clockwise from north). el includes refraction near the horizon. */
export function sun(ms, lat, lon) {
  const n = ms / DAY + 2440587.5 - 2451545;
  const g = (357.529 + .98560028 * n) * RAD, L = 280.459 + .98564736 * n;
  const l = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * n) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const H = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * RAD - ra, f = lat * RAD;
  const h = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) / RAD;
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H)) / RAD;
  const refr = h > -1.5 ? 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD) / 60 : 0;
  return { el: h + refr * smooth(-1.5, -.6, h), az: (az + 360) % 360 };
}
/** Geometric time when the centre of the sun goes down through `alt` degrees, searched from local solar noon. null if never. */
export function sinks(noon, lat, lon, alt = -.833) {
  const at = t => { const s = sun(t, lat, lon); return trueEl(t, lat, lon, s) - alt; };
  let a = noon, b = noon + DAY / 2;
  if (at(a) < 0 || at(b) > 0) return null;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (at(m) > 0) a = m; else b = m; }
  return (a + b) / 2;
}
function trueEl(ms, lat, lon) {
  const n = ms / DAY + 2440587.5 - 2451545, g = (357.529 + .98560028 * n) * RAD, L = 280.459 + .98564736 * n;
  const l = (L + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * n) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const H = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * RAD - ra, f = lat * RAD;
  return Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)) / RAD;
}
/** Solar noon of the solar day that contains `ms`. */
export function solarNoon(ms, lon) {
  const shift = lon / 360 * DAY, d = Math.floor((ms + shift) / DAY);
  return d * DAY + DAY / 2 - shift;
}
/** Sunsets for `count` days. If tonight's show ended more than `grace` minutes ago, the list starts tomorrow. */
export function sunsets(now, lat, lon, count = 4, grace = 45) {
  const out = []; let noon = solarNoon(now, lon);
  for (let i = 0; i < count + 2 && out.length < count; i++, noon += DAY) {
    const t = sinks(noon, lat, lon);
    if (t && now < t + grace * 6e4) out.push({ t, az: sun(t, lat, lon).az });
  }
  return out;
}
export function lastSunset(now, lat, lon) {
  const noon = solarNoon(now, lon);
  for (const n of [noon, noon - DAY]) { const t = sinks(n, lat, lon); if (t && t <= now) return t; }
  return null;
}
/** Point `km` away in direction `az`. */
export function dest(lat, lon, az, km) {
  const d = km / 6371, f = lat * RAD, a = az * RAD;
  const f2 = Math.asin(Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(a));
  const l2 = lon * RAD + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(f), Math.cos(d) - Math.sin(f) * Math.sin(f2));
  return [f2 / RAD, ((l2 / RAD + 540) % 360) - 180];
}

// ---------- one model ----------
/** p[i] = { low, mid, high } cover 0..1 at KM[i], aod (or null), rh in %, rain in mm/h. Returns { score, ...parts }. */
export function scoreModel(p, { aod = null, rh = null, rain = 0 } = {}) {
  const w = (k, m) => Object.entries(m).reduce((s, [km, v]) => s + v * p[KM.indexOf(+km)][k], 0);
  const near = { 0: .4, 25: .25, 50: .2, 100: .15 };
  const H = w('high', near), M = w('mid', near), U = 1 - (1 - H) * (1 - M);
  // the light that reaches a cloud passes low above the ground 150 to 400 km away. Clouds there switch it off
  const tHigh = (1 - .8 * w('low', { 200: .3, 300: .4, 400: .3 })) * (1 - .6 * w('mid', { 150: .2, 200: .25, 300: .3, 400: .25 }));
  const tMid = (1 - .8 * w('low', { 100: .25, 150: .3, 200: .3, 300: .15 })) * (1 - .9 * w('mid', { 200: .3, 300: .4, 400: .3 }));
  const lit = 1 - (1 - .85 * H * tHigh) * (1 - M * tMid);
  const color = (1 - Math.exp(-lit / .3)) / (1 - Math.exp(-1 / .3)) * (1 - .25 * smooth(.85, 1, U));
  const glow = .35 * (1 - U) * (1 - .15 * w('low', { 100: .2, 150: .25, 200: .25, 300: .3 }));
  const view = 1 - .9 * smooth(.4, .95, .6 * p[0].low + .4 * p[1].low);
  // a full middle layer overhead is a grey evening, lit or not (measured on 130 camera evenings, docs/ACCURACY.md)
  const grey = 1 - .5 * smooth(.5, 1, .5 * p[0].mid + .3 * p[1].mid + .2 * p[2].mid);
  const air = Math.min(aod == null ? 1 : Math.exp(-.9 * Math.max(0, aod - .2)), rh == null ? 1 : 1 - .15 * clamp((rh - 75) / 20));
  const wet = rain < .1 ? 1 : rain < .5 ? .75 : .4;
  const path = H + M < .05 ? (tHigh + tMid) / 2 : (H * tHigh + M * tMid) / (H + M);
  return { score: 100 * clamp((glow + (1 - glow) * color) * view * grey * air * wet), high: H, mid: M, low: .6 * p[0].low + .4 * p[1].low, path, view, air, wet };
}

// ---------- all models ----------
const at = (times, vals, t) => {                       // linear interpolation between hourly values
  if (!vals) return null;
  const i = Math.floor((t - times[0]) / 36e5); if (i < 0 || i + 1 >= vals.length) return null;
  const a = vals[i], b = vals[i + 1]; if (a == null || b == null) return a ?? b ?? null;
  return a + (b - a) * ((t - times[i]) / 36e5);
};
/** How much to trust "the satellite sees something else" by hours left. Fitted on 54 evenings, held-out days: 1h .55, 2h .2, 4h 0. */
export const satTrust = h => h <= 1 ? .55 : h <= 2 ? .55 - .35 * (h - 1) : h < 3 ? .2 * (3 - h) : 0;
const coverAt = (src, i, t) => {
  const [low, mid, high] = ['low', 'mid', 'high'].map(k => at(src.times, src.pts[i][k], t));
  return low == null || mid == null || high == null ? null : { low: low / 100, mid: mid / 100, high: high / 100 };
};
/** Cloud shift per point on the light path: (satellite - models) x trust. sat = { t (ms), v: grey above clear background }. */
export function satShift(sources, sat, t) {
  const trust = sat ? satTrust((t - sat.t) / 36e5) : 0;
  if (!trust || t < sat.t) return null;
  return KM.map((_, i) => {
    const c = sources.map(s => coverAt(s, i, sat.t)).filter(Boolean).map(p => 1 - (1 - .9 * p.high) * (1 - p.mid));
    return sat.v[i] == null || !c.length ? 0 : trust * (clamp((sat.v[i] - 14) / 50) - median(c));
  });
}
function shifted(p, d) {
  if (!d) return p;
  const c = 1 - (1 - p.high) * (1 - p.mid), n = clamp(c + d);
  if (n < c) return { ...p, high: p.high * n / c, mid: p.mid * n / c };
  return { ...p, high: 1 - (1 - p.high) * (1 - n) / Math.max(1 - c, 1e-6) };
}
/**
 * src: { id, times[], pts: [ {low[],mid[],high[]} x 8 ], rh[], rain[] }  cover in %.
 * A source without the whole light path is skipped for that evening instead of being guessed.
 */
export function modelAt(src, t, aod, shift = null) {
  const p = src.pts.map((_, i) => coverAt(src, i, t));
  if (p.includes(null)) return null;
  return { id: src.id, p, ...scoreModel(p.map((x, i) => shifted(x, shift?.[i])), { aod, rh: at(src.times, src.rh, t), rain: at(src.times, src.rain, t) ?? 0 }) };
}

/** 0..100 becomes 1..10 for people. Two points per verdict, the same five steps people rate with. */
export const points = score => Math.min(10, Math.max(1, Math.round(score / 10)));
export const LEVELS = ['skip', 'calm', 'nice', 'go', 'rare'];
export const level = score => Math.ceil(points(score) / 2) - 1;

/** Median of the models, honest range, and confidence that also drops with the lead time. */
export function combine(models, hoursAhead = 0) {
  if (!models.length) return null;
  const s = models.map(m => m.score).sort((a, b) => a - b), n = s.length;
  const q = x => { const i = x * (n - 1), k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
  const score = clamp(median(s), 0, 100), lo = q(.2), hi = q(.8), spread = hi - lo;
  let conf = spread <= 15 ? 2 : spread <= 30 ? 1 : 0;
  if (hoursAhead > 72) conf--;
  if (n < 3) conf = Math.min(conf, 0);
  // agreement counts models that land in the same or the neighbouring verdict
  const agree = models.filter(m => Math.abs(m.score - score) <= 15).length;
  const mid = k => median(models.map(m => m[k]));
  return {
    score, lo, hi, conf: Math.max(0, conf), agree, n, level: level(score),
    high: mid('high'), mid: mid('mid'), low: mid('low'), path: mid('path'), view: mid('view'), air: mid('air'), wet: mid('wet'), models,
  };
}

/** Best minutes after sunset (t0): when the lit clouds peak. High clouds hold the light longest. */
export function bestWindow(f, t0, lat, lon) {
  const [a, b] = f.high >= .2 && f.high >= f.mid * .6 ? [-1.5, -3.8] : f.mid >= .2 ? [-.8, -2.4] : [-.833, -3];
  const noon = solarNoon(t0 - 36e5, lon), from = sinks(noon, lat, lon, a) ?? t0, to = sinks(noon, lat, lon, b) ?? t0 + 15 * 6e4;
  return { from, to, peak: from + (to - from) * .55 };
}

/** The whole forecast. raw = { sources: [...], aod: { times[], vals[] } | null, sat: { t, v[8] } | null }. */
export function forecast(raw, now, lat, lon, { days = 4, issued = now, sets = sunsets(now, lat, lon, days) } = {}) {
  return sets.map(({ t, az }) => {
    const when = t + 10 * 6e4, aod = raw.aod ? at(raw.aod.times, raw.aod.vals, when) : null;
    const shift = satShift(raw.sources, raw.sat, when);
    const f = combine(raw.sources.map(s => modelAt(s, when, aod, shift)).filter(Boolean), (t - issued) / 36e5);
    return f && { t, az, aod, ...f, sat: shift ? raw.sat.t : null, best: bestWindow(f, t, lat, lon) };
  }).filter(Boolean);
}

/** The one reason that decides the evening, as a key for the texts. */
export function reason(f) {
  if (f.wet < 1) return 'rain';
  if (f.view < .6) return 'lowcloud';
  if (f.air < .75) return 'haze';
  const canvas = 1 - (1 - f.high) * (1 - f.mid);
  if (canvas < .12) return 'clear';
  if (f.path < .55) return 'blocked';
  if (f.score >= 65) return f.high >= f.mid ? 'highlit' : 'midlit';
  return canvas > .9 ? 'thick' : 'some';
}
/** How vivid the drawn sky should be (0..1). */
export const vivid = f => clamp(.12 + f.path * .95) * f.view * (.55 + .45 * f.air) * (f.wet < 1 ? .5 : 1);
