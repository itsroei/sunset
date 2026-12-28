"""Contact sheets of the best candidate photos for each spot, to choose by eye. python tools/spots_contact.py"""
import io, json, os, re, sys, time, urllib.request, math, datetime as dt
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
sys.stdout.reconfigure(encoding='utf-8'); here=os.path.dirname(os.path.abspath(__file__)); R=f'{here}/../research'; os.makedirs(f'{R}/th',exist_ok=True)
D=json.load(open(f'{R}/spot_photos.json',encoding='utf8')); K={l.split('|')[0]:l.split('|') for l in open(f'{here}/spots_source.txt',encoding='utf8') if '|' in l and l[0]!='#'}
def rank(x,k):
    s=0; t=(x['title']+' '+x['desc']+' '+x['cat']).lower()
    if re.search(r'sunset|שקיעה|dusk|twilight|afterglow|закат',t): s+=60
    m=re.match(r'(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)',x['date'])
    if m:
        mo=int(m[2]); h=int(m[4])+int(m[5])/60; ss=17.7+1.95*math.cos((mo-6.7)/12*2*math.pi)+(.6 if 3<mo<11 else -.3)
        if abs(h-ss)<.8: s+=35
        elif h>ss-2 and h<ss: s+=10
    if x['w']>x['h']*1.2 and x['w']<x['h']*2.6: s+=12
    if re.search(r'view|נוף|panoram|תצפית|beach|חוף|coast|landscape|sea of galilee|crater|מכתש|aerial',t): s+=14
    if re.search(r'map|sign|plaque|שלט|memorial|אנדרטה|inscription|flower|פרח|bird|insect|coin|grave|קבר|bus|train|רכבת|museum|portrait|people|dog|cat |street|interior|plan|document|1[89]\d\d|black.and.white',t): s-=26
    if not re.match(r'(cc|public|pd|cc0|no rest)',x['lic'].lower()): s-=200
    return s-x['d']/110
C={i:sorted(range(len(p)),key=lambda q:-rank(p[q],K[i][2]))[:5] for i,p in D.items() if i in K}
jobs=[(i,q) for i,c in C.items() for q in c if rank(D[i][q],0)>-60]
def get(j):
    f=f'{R}/th/{j[0]}_{j[1]}.jpg'
    if os.path.exists(f): return
    for k in range(6):
        try: b=urllib.request.urlopen(urllib.request.Request(D[j[0]][j[1]]['thumb'],headers={'User-Agent':'sunset-app/1.0'}),timeout=30).read(); open(f,'wb').write(b); return
        except Exception as e: time.sleep(4+4*k)
    print('miss',j)
with ThreadPoolExecutor(2) as ex: list(ex.map(get,jobs))
ids=list(C); W,H=250,170
for n in range(0,len(ids),16):
    im=Image.new('RGB',(W*5*2+20,(H+20)*8),'#222'); d=ImageDraw.Draw(im)
    for r,i in enumerate(ids[n:n+16]):
        ox=(r//8)*(W*5+20); y=(r%8)*(H+20); d.text((ox+4,y+3),i,fill='#fc6',font_size=16)
        for c,q in enumerate(C[i]):
            f=f'{R}/th/{i}_{q}.jpg'
            if not os.path.exists(f): continue
            try: t=Image.open(f).convert('RGB')
            except Exception: continue
            t.thumbnail((W-4,H-2)); im.paste(t,(ox+c*W,y+20)); d.text((ox+c*W+90,y+3),f"#{q} {D[i][q]['d']}m",fill='#fff',font_size=14)
    im.save(f'{R}/contact{n//16}.jpg',quality=82)
print(len(ids),len(jobs))
