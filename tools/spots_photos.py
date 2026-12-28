"""Finds free photos (Wikimedia Commons) taken at each spot. One request at a time. Output: research/spot_photos.json"""
import json, os, re, sys, time, math, urllib.parse, urllib.request, urllib.error
here=os.path.dirname(os.path.abspath(__file__)); UA={'User-Agent':'sunset-app/1.0'}; OUT=f'{here}/../research/spot_photos.json'
def api(**p):
    p.update(format='json',action='query',maxlag=5)
    for k in range(5):
        try:
            r=json.load(urllib.request.urlopen(urllib.request.Request('https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode(p),headers=UA),timeout=40)); time.sleep(1)
            if 'error' not in r: return r
            time.sleep(5)
        except urllib.error.HTTPError as e: time.sleep(int(e.headers.get('Retry-After') or 10)+1)
        except Exception: time.sleep(4)
    return {}
strip=lambda s: re.sub(r'\s+',' ',re.sub('<[^>]+>','',s or '')).strip()
D=json.load(open(OUT,encoding='utf8')) if os.path.exists(OUT) else {}
for l in open(f'{here}/spots_source.txt',encoding='utf8'):
    if l[0]=='#' or '|' not in l: continue
    p=l.split('|'); 
    if p[0] in D: continue
    la,lo=map(float,p[5].split(',')); R=1200 if p[2] in ('sea','city') else 1500; got=[]
    r=api(generator='geosearch',ggscoord=f'{la}|{lo}',ggsradius=R,ggslimit=50,ggsnamespace=6,prop='coordinates|imageinfo',colimit=50,iiprop='extmetadata|url|size|mime',iiurlwidth=330,iiextmetadatafilter='DateTimeOriginal|LicenseShortName|LicenseUrl|Artist|ImageDescription|Categories')
    for x in r.get('query',{}).get('pages',{}).values():
        i=(x.get('imageinfo') or [{}])[0]; m={k:strip(v.get('value','')) if isinstance(v.get('value'),str) else '' for k,v in i.get('extmetadata',{}).items()}; c=(x.get('coordinates') or [{}])[0]
        if i.get('mime')!='image/jpeg' or i.get('width',0)<900: continue
        got.append(dict(title=x['title'],page=i.get('descriptionurl'),url=i['url'],thumb=i.get('thumburl'),w=i['width'],h=i['height'],d=round(math.hypot((c.get('lat',la)-la)*111200,(c.get('lon',lo)-lo)*94000)),lic=m.get('LicenseShortName',''),licurl=m.get('LicenseUrl',''),by=m.get('Artist','')[:80],date=m.get('DateTimeOriginal','')[:20],desc=m.get('ImageDescription','')[:160],cat=m.get('Categories','')[:300]))
    D[p[0]]=got; json.dump(D,open(OUT,'w',encoding='utf8'),ensure_ascii=False,indent=0); print(p[0],len(got),flush=True)
print('DONE',len(D))
