// source.js: gets raw weather data (through our cached server, or straight from Open-Meteo if the server is down)
// and turns it into the shape engine.js needs.
import { KM, dest, forecast, sunsets, solarNoon, sinks, sun } from './engine.js';

let cfg;
export const config = async () => cfg ??= await (await fetch('assets/sources.json')).json();

const series = (h, name, id, only) => h[`${name}_${id}`] ?? (only ? h[name] : undefined);
export function normalise(raw, ids) {
  const sources = [];
  if (raw.path) {
    const pts = [].concat(raw.path), times = pts[0].hourly.time.map(t => t * 1000), here = raw.here?.hourly;
    const off = here ? (times[0] / 1000 - here.time[0]) / 3600 : 0;
    const line = (name, id) => { const a = here && series(here, name, id); return a ? times.map((_, i) => a[i + off] ?? null) : null; };
    for (const id of ids) {
      const p = pts.map(q => ({ low: series(q.hourly, 'cloud_cover_low', id), mid: series(q.hourly, 'cloud_cover_mid', id), high: series(q.hourly, 'cloud_cover_high', id) }));
      if (p.some(q => !q.low || !q.mid || !q.high)) continue;
      sources.push({ id, times, pts: p, rh: line('relative_humidity_2m', id), rain: line('precipitation', id) });
    }
  } else if (raw.met) {                       // backup service. Hourly part only: later steps are 6 hours apart
    const n = raw.met[0].findIndex((r, i, a) => i && r[0] - a[i - 1][0] !== 3600), m = n < 0 ? raw.met[0].length : n;
    const col = (p, k) => p.slice(0, m).map(r => r[k]);
    sources.push({ id: 'met_norway', times: col(raw.met[0], 0).map(t => t * 1000), pts: raw.met.map(p => ({ low: col(p, 1), mid: col(p, 2), high: col(p, 3) })), rh: col(raw.met[0], 4), rain: col(raw.met[0], 5) });
  }
  const a = raw.air?.hourly;
  return { sources, aod: a ? { times: a.time.map(t => t * 1000), vals: a.aerosol_optical_depth } : null, sat: raw.sat ? { t: raw.sat.t * 1000, v: raw.sat.v } : null };
}

async function getJson(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function direct(lat, lon, az, ids) {
  const p = KM.map(k => dest(lat, lon, az, k).map(v => v.toFixed(2))), q = 'forecast_days=5&timezone=GMT&timeformat=unixtime', m = ids.join(',');
  const om = 'https://api.open-meteo.com/v1/forecast?';
  const [path, here, air] = await Promise.all([
    getJson(`${om}latitude=${p.map(x => x[0])}&longitude=${p.map(x => x[1])}&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high&models=${m}&${q}`, 15000),
    getJson(`${om}latitude=${lat}&longitude=${lon}&hourly=relative_humidity_2m,precipitation&models=${m}&${q}`, 15000).catch(() => null),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=aerosol_optical_depth&${q}`, 15000).catch(() => null),
  ]);
  return { path, here, air, fetched: Date.now() / 1000 };
}

/** → { days[], past (tonight's forecast when it is already over), sea, tz, fetched } */
export async function load(place, { short = false, now = Date.now() } = {}) {
  const ids = Object.keys((await config()).models), lat = +place.lat.toFixed(2), lon = +place.lon.toFixed(2);
  const next = sunsets(now, lat, lon, 1)[0];
  if (!next) return { days: [], polar: true };
  const az = Math.round(next.az / 5) * 5 % 360;
  let raw;
  const url = `api.php?a=wx&lat=${lat}&lon=${lon}&az=${az}${short ? '&short=1' : ''}`;
  try { raw = await getJson(url, 20000); }
  catch (e) {
    if (short) throw e;
    try { raw = await direct(lat, lon, az, ids); } catch { raw = await getJson(url + '&backup=1', 25000); }
  }
  const data = normalise(raw, ids), o = { issued: raw.fetched * 1000 };
  const days = forecast(data, now, lat, lon, { ...o, days: short ? 1 : 4 });
  const noon = solarNoon(now, lon), t = sinks(noon, lat, lon);
  const past = !short && t && t < now ? forecast(data, now, lat, lon, { ...o, sets: [{ t, az: sun(t, lat, lon).az }] })[0] : null;
  return { days, past: past ?? null, sea: raw.sea ?? null, tz: raw.tz ?? null, fetched: o.issued };
}

/** Tonight at every viewpoint: { t (Tel Aviv's sunset), fetched, at(id) → forecast or null }. One small answer, same formula as the main screen. */
export async function loadTonight() {
  const raw = await getJson('api.php?a=tonight', 40000), times = raw.time.map(t => t * 1000), memo = [];
  const night = i => {
    if (i in memo) return memo[i];
    const c = raw.c[i], t = sinks(solarNoon(raw.sunset * 1000 - 6 * 36e5, c.lon), c.lat, c.lon);
    const sources = Object.entries(c.m).filter(([, m]) => m.p.every(p => p[0] && p[1] && p[2])).map(([id, m]) => ({ id, times, pts: m.p.map(([low, mid, high]) => ({ low, mid, high })), rh: m.rh, rain: m.rain }));
    const data = { sources, aod: c.aod ? { times, vals: c.aod } : null, sat: c.sat ? { t: c.sat.t * 1000, v: c.sat.v } : null };
    return memo[i] = t && sources.length ? forecast(data, Date.now(), c.lat, c.lon, { issued: raw.fetched * 1000, sets: [{ t, az: c.az }] })[0] ?? null : null;
  };
  return { t: raw.sunset * 1000, fetched: raw.fetched * 1000, at: id => raw.map[id] == null ? null : night(raw.map[id]) };
}
