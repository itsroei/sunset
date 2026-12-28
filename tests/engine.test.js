import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../site/assets/engine.js';

const line = (near, far = near, cut = 100) => E.KM.map(k => ({ low: 0, mid: 0, high: 0, ...(k < cut ? near : far) }));
const S = (p, o = {}) => E.scoreModel(p, { aod: .2, rh: 60, ...o }).score;
const close = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m ?? ''} got ${a}, expected ${b} ±${tol}`);

test('score vectors from the research', () => {
  const v = [
    ['clear', line({}), 35], ['clear + bank', line({}, { low: 1 }), 30], ['20% high', line({ high: .2 }), 60], ['50% high', line({ high: .5 }), 82],
    ['50% high + bank', line({ high: .5 }, { high: .5, low: 1 }), 37], ['100% mid everywhere', line({ mid: 1 }), 11],
    ['100% high everywhere', line({ high: 1 }), 73], ['100% low everywhere', line({ low: 1 }), 3],
  ];
  for (const [n, p, want] of v) close(S(p), want, 2.5, n);
  close(S(line({ high: .5 }), { aod: .5 }), 63, 2.5, 'aod .5');
  close(S(line({ high: .5 }), { aod: 1 }), 40, 2.5, 'aod 1');
});
test('a full middle layer overhead is grey, half of it is still a canvas', () => {
  const mid = v => E.KM.map(k => ({ low: 0, high: 0, mid: k <= 50 ? v : 0 }));
  assert.ok(S(mid(1)) < S(mid(.5)) - 15, `${S(mid(1))} ${S(mid(.5))}`);
});
test('direction of every factor', () => {
  const good = line({ high: .5 });
  assert.ok(S(good, { rain: 1 }) < S(good) * .5);
  assert.ok(S(good, { rh: 95 }) < S(good));
  assert.ok(S(line({ high: .5, low: .8 })) < S(good));
  assert.ok(S(good, { aod: null }) >= S(good) - 1e-9, 'missing dust data is not punished');
  for (const p of [line({}), line({ low: 1, mid: 1, high: 1 })]) { const s = S(p, { aod: 5, rain: 9, rh: 100 }); assert.ok(s >= 0 && s <= 100); }
});
test('median of scores, not of clouds', () => {
  const m = [0, 0, 1].map((h, i) => ({ id: i, ...E.scoreModel(line({ high: h }), {}) }));
  close(E.combine(m).score, 35, 2.5);
  assert.equal(E.combine([]), null);
});
test('confidence follows the disagreement and the lead time', () => {
  const m = a => a.map(score => ({ score, high: 0, mid: 0, low: 0, path: 1, view: 1, air: 1, wet: 1 }));
  assert.equal(E.combine(m([60, 62, 64, 66, 65])).conf, 2);
  assert.equal(E.combine(m([20, 40, 60, 80, 95])).conf, 0);
  assert.equal(E.combine(m([60, 62, 64, 66, 65]), 90).conf, 1);
  assert.equal(E.combine(m([60, 61])).conf, 0, 'two sources are never confident');
});
test('sunset times (same as the Open-Meteo astronomy tables, to the minute or two)', () => {
  const at = (iso, lat, lon) => E.sunsets(Date.parse(iso), lat, lon, 1)[0];
  const il = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
  const mins = s => +s.slice(0, 2) * 60 + +s.slice(3);
  close(mins(il(at('2026-12-24T08:00Z', 32.08, 34.78).t)), mins('16:41'), 2, 'Tel Aviv winter');
  close(mins(il(at('2026-06-21T08:00Z', 32.08, 34.78).t)), mins('19:50'), 2, 'Tel Aviv summer');
  close(at('2026-12-24T08:00Z', 32.08, 34.78).az, 242, 2, 'azimuth winter');
  close(at('2026-06-21T08:00Z', 32.08, 34.78).az, 299, 2, 'azimuth summer');
  assert.equal(E.sunsets(Date.parse('2026-06-21T08:00Z'), 78, 15, 2).length, 0, 'midnight sun: no sunset, no crash');
});
test('after the show the list moves to tomorrow', () => {
  const t = E.sunsets(Date.parse('2026-12-24T08:00Z'), 32, 34.8, 1)[0].t;
  assert.equal(E.sunsets(t + 30 * 6e4, 32, 34.8, 1)[0].t, t);
  close((E.sunsets(t + 50 * 6e4, 32, 34.8, 1)[0].t - t) / 36e5, 24, .1);
  close(E.lastSunset(t + 50 * 6e4, 32, 34.8), t, 1000);
  close(E.lastSunset(t + 14 * 36e5, 32, 34.8), t, 6e4 * 2);
});
test('light path geometry', () => {
  const [la, lo] = E.dest(32.08, 34.77, 270, 100);
  close(la, 32.08, .02); close(lo, 34.77 - 100 / (111.2 * Math.cos(32.08 * Math.PI / 180)), .02);
});
test('whole forecast, missing data and best window', () => {
  const now = Date.parse('2026-12-24T08:00Z'), t0 = Date.parse('2026-12-24T00:00Z');
  const times = Array.from({ length: 120 }, (_, i) => t0 + i * 36e5), fill = v => times.map(() => v);
  const src = (id, h, holes) => ({ id, times, rh: fill(60), rain: fill(0), pts: E.KM.map(() => ({ low: fill(0), mid: fill(0), high: holes ? fill(null) : fill(h) })) });
  const f = E.forecast({ sources: [src('a', 50), src('b', 45), src('c', 55), src('d', 0, true)], aod: null }, now, 32.08, 34.77);
  assert.equal(f.length, 4); assert.equal(f[0].n, 3, 'a source with holes is dropped');
  assert.ok(f[0].score > 75); assert.equal(E.reason(f[0]), 'highlit');
  const m = x => (x - f[0].t) / 6e4;
  assert.ok(m(f[0].best.from) > 0 && m(f[0].best.to) < 25 && m(f[0].best.peak) > 5, `${m(f[0].best.from)} ${m(f[0].best.to)}`);
});

test('satellite correction: only near sunset, in the right direction, never outside the scale', () => {
  const t0 = Date.parse('2026-12-24T00:00Z'), times = Array.from({ length: 48 }, (_, i) => t0 + i * 36e5), fill = v => times.map(() => v);
  const src = h => [{ id: 'a', times, rh: fill(60), rain: fill(0), pts: E.KM.map(() => ({ low: fill(0), mid: fill(0), high: fill(h) })) }];
  const T = t0 + 15 * 36e5, sat = (h, v) => ({ t: T - h * 36e5, v: Array(8).fill(v) });
  assert.equal(E.satShift(src(50), sat(4, 100), T), null, 'four hours before it is worth nothing');
  assert.equal(E.satShift(src(50), null, T), null);
  const more = E.modelAt(src(0)[0], T, .1, E.satShift(src(0), sat(1, 100), T)), none = E.modelAt(src(0)[0], T, .1);
  assert.ok(more.high > .5 && more.score > none.score);
  const less = E.modelAt(src(80)[0], T, .1, E.satShift(src(80), sat(1, 0), T));
  assert.ok(less.high < .5 && less.high >= 0);
  assert.deepEqual([0.2, 1, 2, 3, 9].map(E.satTrust).map(x => +x.toFixed(2)), [.55, .55, .2, 0, 0]);
});
test('points and verdicts share the same five steps', () => {
  assert.deepEqual([0, 24, 25, 44, 45, 64, 65, 84, 85, 100].map(E.level), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(E.points(0), 1);
});
