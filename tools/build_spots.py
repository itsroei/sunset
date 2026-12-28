"""Builds site/assets/spots.json and site/assets/spots/*.jpg from spots_source.txt and spots_keep.json.
spots_keep.json: { spot id: { pics: [index in research/spot_photos.json, or a Commons page address], src: [[who recommends it for sunset, address]] } }, chosen by eye. Other spots are not shipped. Every photo keeps its author, licence and page."""
import io, json, os, sys, time, urllib.request, urllib.parse
from PIL import Image, ImageOps
sys.stdout.reconfigure(encoding='utf-8'); here = os.path.dirname(os.path.abspath(__file__)); out = f'{here}/../site/assets/spots'; os.makedirs(out, exist_ok=True)
load = lambda p: json.load(open(f'{here}/{p}', encoding='utf8')) if os.path.exists(f'{here}/{p}') else {}
found, picks, spots, used = load('../research/spot_photos.json'), load('spots_keep.json'), [], set()
extra = {x['page']: x for x in (load('../research/extra.json') or [])}
for l in open(f'{here}/spots_source.txt', encoding='utf8'):
    if l[0] == '#' or '|' not in l: continue
    i, r, k, n, t, ll, w, d, h, x = [v.strip() for v in l.rstrip('\n').split('|')]; la, lo = map(float, ll.split(',')); ph = []
    if i not in picks: continue
    for j, q in enumerate(picks[i]['pics'], 1):
        m = extra[q] if isinstance(q, str) else found[i][q]; f = f'{out}/{i}-{j}.jpg'
        if not os.path.exists(f):
            u = m['thumb'].replace('/330px-', '/960px-') if m['w'] > 960 else m['url']
            for k2 in range(3):
                try: b = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'sunset-app/1.0'}), timeout=40).read(); break
                except Exception as e: print(i, e); time.sleep(6)
            else: continue
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(b))).convert('RGB'); im.thumbnail((900, 900)); im.save(f, quality=74, optimize=True, progressive=True)
            if j == 1: th = ImageOps.fit(im, (420, 290)); th.save(f'{out}/{i}-t.jpg', quality=68, optimize=True)
            time.sleep(1.2)
        used |= {f'{i}-{j}.jpg', f'{i}-t.jpg'}
        ph.append({'f': f'assets/spots/{i}-{j}.jpg', **({'t': f'assets/spots/{i}-t.jpg'} if j == 1 else {}), 'by': m['by'], 'lic': m['lic'], 'url': m['page']})
    spots.append(dict(id=i, r=r, k=k, n=n, t=t, lat=la, lon=lo, w=int(w), d=d, h=h, x=x, p=ph, s=picks[i]['src']))
for f in os.listdir(out):
    if f not in used: os.remove(f'{out}/{f}')
json.dump(spots, open(f'{here}/../site/assets/spots.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(spots), Counter(s['r'] for s in spots), 'with photo', sum(bool(s['p']) for s in spots), sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out)) // 1024, 'KB')
