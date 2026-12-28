"""Can every word be read, whatever the sky does?  python tests/contrast.py [case ...]   cases: start sheets, or <sky>-<scene> such as low-city
Real rendering: hides the letters, photographs what is behind them, and takes the WORST tenth of the pixels (WCAG contrast)."""
import io, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from saved import weather
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')
here = os.path.dirname(os.path.abspath(__file__)); B = os.environ.get('BASE', 'http://localhost/sunset/')
FIND = """() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
 while (n = w.nextNode()) { if (!n.textContent.trim()) continue; const p = n.parentElement, s = getComputedStyle(p); if (s.visibility !== 'visible' || +s.opacity === 0 || p.closest('script,style,[hidden],dialog:not([open])')) continue;
  const r = document.createRange(); r.selectNodeContents(n); for (const b of r.getClientRects()) { if (b.width < 3 || b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) continue;
   const e = document.elementFromPoint(Math.min(innerWidth-1,Math.max(0,b.x+b.width/2)), Math.min(innerHeight-1,Math.max(0,b.y+b.height/2))); if (e && !p.contains(e) && !e.contains(p) && !e.matches('input')) continue; const D = p.closest('dialog'); if (D && (b.top < D.getBoundingClientRect().top || b.bottom > innerHeight)) continue;
   out.push({ t: n.textContent.trim().slice(0, 28), c: s.color, x: b.x, y: b.y + (parseFloat(s.fontSize) >= 40 ? b.height * .16 : 0), w: b.width, h: b.height * (parseFloat(s.fontSize) >= 40 ? .84 : 1), big: parseFloat(s.fontSize) >= 24 }); } } return out; }"""
lin = lambda a: np.where(a <= .03928, a / 12.92, ((a + .055) / 1.055) ** 2.4)
lum = lambda rgb: (lin(np.asarray(rgb, float) / 255) * [.2126, .7152, .0722]).sum(-1)
def measure(g, name, bad):
    T = g.evaluate(FIND); st = g.add_style_tag(content='*{color:transparent!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important}'); g.wait_for_timeout(60)
    im = np.asarray(Image.open(io.BytesIO(g.screenshot(scale='css'))).convert('RGB')); st.evaluate('e=>e.remove()'); worst = 99
    for t in T:
        x, y, X, Y = [int(max(0, v)) for v in (t['x'], t['y'], t['x'] + t['w'], t['y'] + t['h'])]; a = im[y:Y, x:X]
        if a.size == 0: continue
        c = lum([float(v) for v in t['c'][t['c'].index('(') + 1:-1].replace(',', ' ').replace('/', ' ').split()[:3]]); L = lum(a).ravel()
        r = (np.maximum(L, c) + .05) / (np.minimum(L, c) + .05); v = float(np.quantile(r, .1)); worst = min(worst, v)
        if v < (3 if t['big'] else 4.5): bad.setdefault(t['t'], []).append((round(v, 1), name))
    return worst
SKY = {'clear': (0, 0, 0), 'high': (0, 0, 95), 'mid': (0, 90, 40), 'low': (95, 30, 0), 'all': (60, 80, 80)}
SCENE = {'sea': ('חוף גורדון, תל אביב', 32.083, 34.767), 'land': ('מצפה רמון', 30.61, 34.801), 'city': ('ירושלים', 31.777, 35.225)}
def run(case):
    bad, low = {}, 99; sky, _, scene = case.partition('-'); scene = scene or 'sea'
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        c = b.new_context(viewport={'width': 390, 'height': 700}, is_mobile=True, has_touch=True, locale='he-IL', timezone_id='Asia/Jerusalem', service_workers='block', reduced_motion='reduce' if case == 'sheets' else 'no-preference'); g = c.new_page(); g.set_default_timeout(15000)
        w = weather(SKY.get(sky, (0, 0, 60)), sea=scene == 'sea'); g.route('**/api.php?a=wx*', lambda r: r.fulfill(json=w)); g.route('**/api.php?a=tonight*', lambda r: r.fulfill(status=503, json={}))
        if case != 'start': n, la, lo = SCENE[scene]; c.add_init_script(f"localStorage.setItem('sky.place', {json.dumps(json.dumps(dict(name=n, lat=la, lon=lo)))})")
        g.goto(B); g.wait_for_selector('[data-state=welcome]' if case == 'start' else '[data-state=result]')
        if case == 'start':
            for t in (300, 1200, 1500, 2500, 2500): g.wait_for_timeout(t); low = min(low, measure(g, f'start +{t}', bad))
        elif case == 'sheets':
            h = g.evaluate('document.documentElement.scrollHeight'); g.evaluate("document.getElementById('srcBox').open = true")
            for y in range(0, h, 600): g.evaluate(f'scrollTo(0,{y})'); g.wait_for_timeout(250); low = min(low, measure(g, f'details {y}', bad))
            g.evaluate('scrollTo(0,0)'); g.click('#placeBtn'); g.wait_for_timeout(500); low = min(low, measure(g, 'search', bad)); g.go_back(); g.wait_for_timeout(300)
            g.click('#whereBtn'); g.wait_for_timeout(3500); low = min(low, measure(g, 'map', bad)); g.locator('#spotList button').first.click(); g.wait_for_timeout(1200); low = min(low, measure(g, 'spot', bad))
            g.evaluate("document.getElementById('spot').scrollTo(0, 9999)"); g.wait_for_timeout(300); low = min(low, measure(g, 'spot end', bad))
        else:
            g.wait_for_timeout(5000)
            for m in (-45, -30, -15, -5, 0, 8, 20, 38):
                g.evaluate("m => { const s = document.getElementById('scrub'); s.value = m; s.dispatchEvent(new Event('input')); }", m); g.wait_for_timeout(450); low = min(low, measure(g, f'{case} {m}', bad))
        b.close()
    print(f'{case}: worst {low:.1f}, texts below the limit: {len(bad)}')
    for t, v in bad.items(): print('   FAIL', repr(t), sorted(v)[:3])
    return bad
if __name__ == '__main__': sys.exit(any([run(c) for c in (sys.argv[1:] or ['start', 'sheets', *(f'{k}-{s}' for k in SKY for s in SCENE)])]))
