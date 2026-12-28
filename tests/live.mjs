// live check against the local server: node tests/live.mjs
import { readFileSync } from 'node:fs';
import { normalise } from '../site/assets/source.js';
import * as E from '../site/assets/engine.js';
const base = process.argv[2] ?? 'http://127.0.0.1:8790', cfg = JSON.parse(readFileSync(new URL('../site/assets/sources.json', import.meta.url)));
const now = Date.now();
for (const [n, la, lo] of [['Tel Aviv', 32.08, 34.77], ['Jerusalem', 31.77, 35.21], ['Mitzpe Ramon', 30.61, 34.8], ['Paris', 48.86, 2.35], ['New York', 40.7, -74]]) {
  const t0 = Date.now();
  const az = Math.round(E.sunsets(now, la, lo, 1)[0].az / 5) * 5, r = await (await fetch(`${base}/api.php?a=wx&lat=${la}&lon=${lo}&az=${az}`)).json();
  const f = E.forecast(normalise(r, Object.keys(cfg.models)), now, la, lo, { issued: r.fetched * 1000 });
  console.log(n, r.tz, 'sea', r.sea, 'sat', !!r.sat, 'here', !!r.here, Date.now() - t0, 'ms');
  for (const d of f) console.log('  ', new Date(d.t).toLocaleString('he-IL', { timeZone: r.tz ?? 'UTC' }), E.points(d.score), E.LEVELS[d.level], E.reason(d), `conf ${d.conf} ${d.agree}/${d.n}`, d.models.map(m => Math.round(m.score)).join(' '), 'sat', !!d.sat);
}
