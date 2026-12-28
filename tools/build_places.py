"""Builds site/assets/places.json from OpenStreetMap extracts in tools/osm/ (ODbL, credited in the app).
Row: [name, context, lat, lon, kind, weight]   kind: c=locality s=suburb b=beach v=viewpoint
"""
import json, math, os, re, sys
sys.stdout.reconfigure(encoding='utf-8')
here = os.path.dirname(os.path.abspath(__file__))
HE = re.compile('[\u0590-\u05ff]')
def load(n): return json.load(open(f'{here}/osm/{n}.json', encoding='utf8'))['elements']
def km(a, b):
    return math.hypot((a[2]-b[2])*111.2, (a[3]-b[3])*111.2*math.cos(math.radians(a[2])))
def name(t):
    n = (t.get('name:he') or t['name']).strip()
    n = re.sub('[\u0591-\u05c7]', '', n).replace('–', '-').replace('־', '-')
    return re.sub(r'\s+', ' ', n)
W = {'city': 90, 'town': 70, 'village': 40, 'hamlet': 20, 'suburb': 30, 'isolated_dwelling': 10}
rows, seen = [], set()
for e in load('o1') + load('o3') + load('o2'):
    if (e['type'], e['id']) in seen: continue
    seen.add((e['type'], e['id']))
    t = e['tags']; n = name(t)
    if not HE.search(n) or len(n) > 40: continue
    c = e.get('center', e); lat, lon = round(c['lat'], 3), round(c['lon'], 3)
    p = t.get('place')
    if p: kind, w = ('s' if p == 'suburb' else 'c'), W.get(p, 20)
    elif t.get('natural') == 'beach' or t.get('leisure') == 'beach_resort':
        kind, w = 'b', 50
        if not n.startswith('חוף'): n = 'חוף ' + n
    elif t.get('tourism') == 'viewpoint': kind, w = 'v', 25
    else: continue
    try: w += min(9, int(math.log10(max(1, int(t.get('population', '1').replace(',', ''))))) )
    except ValueError: pass
    rows.append([n, '', lat, lon, kind, w])
EXTRA = [('חוף סידני עלי', 32.189, 34.807, 'b'), ('נמל יפו', 32.052, 34.75, 'v'), ('חוף האקוודוקט, קיסריה', 32.514, 34.896, 'b'), ('נמל תל אביב', 32.097, 34.773, 'v'),
         ('הכנרת', 32.80, 35.60, 'v'), ('ים המלח', 31.5, 35.47, 'v'), ('מצדה', 31.315, 35.354, 'v'), ('הר ארבל', 32.824, 35.499, 'v'), ('טיילת ארמון הנציב', 31.754, 35.235, 'v'), ('ראש הנקרה', 33.093, 35.104, 'v')]
rows += [[n, '', a, o, k, 62] for n, a, o, k in EXTRA]
rows.sort(key=lambda r: -r[5])
out = []
byname = {}
for r in rows:
    if any(km(r, o) < 3 for o in byname.get(r[0], [])): continue
    byname.setdefault(r[0], []).append(r); out.append(r)
towns = [r for r in out if r[4] == 'c' and r[5] >= 40]
big = [r for r in towns if r[5] >= 70]
for r in out:
    dup = len(byname[r[0]]) > 1
    if r[4] == 'c' and not dup: continue
    pool = big if r[4] in 'sc' else towns
    near = min((t for t in pool if t is not r), key=lambda t: km(r, t) / (3.2 if t[5] >= 95 else 2 if t[5] >= 70 else 1))
    if near[0] not in r[0] and km(r, near) < 25: r[1] = near[0]
json.dump(out, open(f'{here}/../site/assets/places.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(out), Counter(r[4] for r in out), os.path.getsize(f'{here}/../site/assets/places.json')//1024, 'KB')
for q in ('תל אביב','חיפה','אכזיב','הבונים','פלמחים','דדו','גורדון','מצפה רמון','ירושלים','אילת','נתניה','אריאל','סידני','בית ינאי','קיסריה','ארבל','מצדה'):
    print(q, [(r[0], r[1], r[4]) for r in out if q in r[0]][:5])
