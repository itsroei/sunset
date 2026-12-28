"""Phone screenshots of the real app. python tools/look.py OUTDIR [step ...]   steps: welcome result more map near spot add rate diary small land wide admin"""
import sys, os, re
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
out, steps = sys.argv[1], sys.argv[2:]; os.makedirs(out, exist_ok=True); URL = os.environ.get('BASE', 'http://localhost/sunset/')
def run(step):
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        w, h = {'small': (360, 620), 'wide': (1280, 800)}.get(step, (390, 780))
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1.5, is_mobile=step != 'wide', has_touch=True, locale='he-IL', timezone_id='Asia/Jerusalem', service_workers='block', geolocation={'latitude': 32.0853, 'longitude': 34.7818}, permissions=['geolocation'], user_agent='Mozilla/5.0 (iPhone) HeadlessLook')
        g = c.new_page(); g.set_default_timeout(20000)
        g.on('console', lambda m: print(step, m.type, m.text) if m.type in ('error', 'warning') and 'Service Worker' not in m.text and 'GPU stall' not in m.text else None); g.on('pageerror', lambda e: print(step, 'ERR', e))
        if step != 'welcome':
            pl = {'land': "{name:'מצפה רמון',lat:30.61,lon:34.801}", 'city': "{name:'ירושלים',lat:31.777,lon:35.225}"}.get(step) or "{name:'חוף גורדון, תל אביב',lat:32.083,lon:34.767}"
            c.add_init_script(f"localStorage.setItem('sky.place', JSON.stringify({pl}))")
        if os.environ.get('FIX', '1') == '1':                                # saved weather, so a picture never waits for a service
            import sys as _s; _s.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + '/../tests'); from saved import weather
            W = weather(sea=step not in ('land', 'city')); g.route('**/api.php?a=wx*', lambda r: r.fulfill(json=W))
        g.goto(URL); g.wait_for_selector('[data-state=welcome]' if step == 'welcome' else '[data-state=result]'); shot = lambda n: g.screenshot(path=f'{out}/s_{n}.png')
        if step in ('welcome', 'result', 'small', 'land', 'city', 'wide'): g.wait_for_timeout(1500); shot(step + '_a'); g.wait_for_timeout(5500); shot(step)
        if step == 'more':
            g.wait_for_timeout(5000); g.click('#srcBox summary'); H = g.evaluate('document.documentElement.scrollHeight')
            for i, y in enumerate(range(600, H - 300, 660)): g.evaluate(f'scrollTo(0,{y})'); g.wait_for_timeout(500); shot(f'more{i}')
        if step in ('map', 'near', 'spot', 'add'):
            g.click('#whereBtn'); g.wait_for_timeout(6000)
            if step == 'near': g.click('[data-sort=best]'); g.wait_for_timeout(3000)
            if step == 'spot': g.locator('#spotList button').nth(1).click(); g.wait_for_timeout(2500); shot('spot'); g.evaluate("document.getElementById('spot').scrollTo(0,9999)"); g.wait_for_timeout(300); step = 'spot2'
            if step == 'add': g.locator('#addSpot').click(); g.wait_for_timeout(3500); shot('add'); g.evaluate("document.getElementById('add').scrollTo(0,9999)"); g.wait_for_timeout(300); step = 'add2'
            shot(step)
        if step == 'back': g.wait_for_timeout(1500); g.click('#startBtn'); g.wait_for_timeout(5500); shot('back'); g.go_back(); g.wait_for_timeout(1500); print('state after back', g.evaluate('document.body.dataset.state'))
        print(step, 'overflow', g.evaluate('document.documentElement.scrollWidth - innerWidth'), 'stage', g.evaluate("(document.querySelector('.stage')?.offsetHeight ?? 0) + '/' + innerHeight")); b.close()
for s in steps: run(s)
