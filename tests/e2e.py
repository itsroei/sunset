"""What a person does on a phone. python tests/e2e.py [part ...]   Weather is a saved fixture and the clock is fixed, so results never drift."""
import json, os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from saved import weather
from playwright.sync_api import sync_playwright, expect
sys.stdout.reconfigure(encoding='utf-8')
here = os.path.dirname(os.path.abspath(__file__)); B = os.environ.get('BASE', 'http://localhost/sunset/')
WX = json.load(open(f'{here}/fixtures/wx.json', encoding='utf8')); PLACE = {'name': 'חוף גורדון, תל אביב', 'lat': 32.083, 'lon': 34.767}
fails = []
def ok(c, n):
    print('ok  ' if c else 'FAIL', n); c or fails.append(n)
def phone(p, at, wx='ok', place=PLACE, engine='chromium', path='', server=False, **kw):
    args = {'args': ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']} if engine == 'chromium' else {}
    b = getattr(p, engine).launch(**args); c = b.new_context(viewport={'width': 390, 'height': 700}, is_mobile=engine != 'firefox', has_touch=True, locale='he-IL', timezone_id='Asia/Jerusalem', service_workers='block', **kw)
    g = c.new_page(); g.set_default_timeout(8000); expect.set_options(timeout=8000); g.errors = []; g.on('pageerror', lambda e: g.errors.append(str(e)))
    g.clock.install(time=at)
    def api(r):
        if 'a=wx' not in r.request.url: return r.fallback()
        if wx == 'ok': return r.fulfill(json=WX)
        r.abort()
    g.route('**/api.php?a=wx*', api); g.route('**/api.php?a=tonight*', lambda r: r.fulfill(status=503, json={})); g.route('**://tile.openstreetmap.org/**', lambda r: r.abort())
    if not server: g.route('**/api.php?a=me*', lambda r: r.fulfill(json={'v': None, 'admin': False}) if r.request.method == 'GET' else r.fulfill(status=204))
    def om(r):
        if wx != 'direct': return r.abort()
        return r.fulfill(json=WX['air'] if 'air-quality' in r.request.url else WX['here'] if 'humidity' in r.request.url else WX['path'])
    g.route(re.compile('open-meteo.com'), om)
    if place: c.add_init_script(f"localStorage.getItem('sky.place') || localStorage.setItem('sky.place', {json.dumps(json.dumps(place))})")
    g.goto(B + path); return b, g
DAY, EVE = '2026-12-24T14:00:00+02:00', '2026-12-24T17:10:00+02:00'
text = lambda g, s: g.locator(s).inner_text()

def forecast(p):
    b, g = phone(p, DAY); g.wait_for_selector('[data-state=result]')
    ok(text(g, '#when').startswith('הערב'), 'before sunset it talks about tonight'); ok(1 <= int(text(g, '#score')) <= 10, 'score 1-10')
    ok('מתוך 7' in text(g, '#conf'), 'agreement of seven sources'); ok(g.locator('#days button').count() == 4, 'four evenings'); ok(g.locator('#ask').is_hidden(), 'no rating request before the sunset')
    ok('16:41' in text(g, '#setLabel') or '16:42' in text(g, '#setLabel'), 'sunset time'); ok(g.locator('#sources li').count() == 7, 'all sources listed')
    g.locator('#days button').nth(2).click(); ok(text(g, '#when').startswith('יום שבת') or 'שבת' in text(g, '#when'), 'other evening'); g.locator('#days button').nth(0).click()
    g.clock.run_for(6000); a = g.locator('#scrub').input_value(); bx = g.locator('#air').bounding_box(); x, y = bx['x'] + 100, bx['y'] + 90
    g.mouse.move(x, y); g.mouse.down(); g.mouse.move(x + 90, y, steps=6); g.mouse.up(); ok(float(g.locator('#scrub').input_value()) > float(a) + 10, 'dragging the sky moves the evening forward')
    g.locator('#scrub').focus(); g.keyboard.press('ArrowLeft'); ok('השקיעה' in g.locator('#scrub').get_attribute('aria-valuetext'), 'timeline works from the keyboard and speaks')
    small = g.evaluate("[...document.querySelectorAll('button,input:not([type=file]):not([type=radio])')].filter(e=>e.offsetParent&&!e.closest('dialog')).filter(e=>e.getBoundingClientRect().height<44).map(e=>e.id||e.className)")
    ok(not small, f'all touch targets are at least 44px {small}'); ok(g.evaluate('document.documentElement.scrollWidth') <= 390, 'no sideways scroll')
    ok(g.locator('.stage').bounding_box()['height'] <= 701, 'the forecast fits one screen'); ok(not g.errors, f'no errors {g.errors}'); b.close()
def rate(p):
    b, g = phone(p, DAY); g.wait_for_selector('[data-state=result]'); g.wait_for_timeout(2500); told = text(g, '#score')
    g.clock.set_fixed_time(EVE); g.reload(); g.wait_for_selector('#ask:not([hidden])'); ok('הערב' in text(g, '#askText'), 'after the sunset it asks gently')
    sent = {}
    def cap(r): sent.update(json.loads(r.request.post_data)); r.fulfill(json={'id': '2026-12-' + '0' * 16, 'token': 't'})
    g.route('**/api.php?a=rate', cap); g.locator('#askScale button').nth(3).click(); expect(g.locator('#savedText')).to_contain_text('נשמר')
    ok(sent['rating'] == 4 and str(max(1, round(sent['forecast']['score'] / 10))) == told and len(sent['forecast']['models']) == 7, 'one tap saves the rating with the forecast that was shown')
    more = []; g.route('**/api.php?a=more', lambda r: (more.append(r.request.post_data_buffer), r.fulfill(json={'ok': True})))
    g.locator('#rate .chips span').first.click(); g.fill('#text', 'היה מושלם'); g.set_input_files('#photo', f'{here}/../site/assets/img/og-5.jpg'); expect(g.locator('#photoPrev')).to_be_visible(); g.click('#sendMore'); expect(g.locator('#rateDone')).to_be_visible()
    ok(b'\xff\xd8\xff' in more[0] and 'היה מושלם'.encode() in more[0] and b'same' in more[0], 'text, photo and chip are sent')
    g.go_back(); expect(g.locator('#rate')).to_be_hidden(); ok(True, 'back button closes the sheet'); ok(g.locator('#ask').is_hidden(), 'not asked again'); ok(not g.errors, f'no errors {g.errors}'); b.close()
def place(p):
    b, g = phone(p, DAY, place=None, geolocation={'latitude': 32.0853, 'longitude': 34.7818}, permissions=['geolocation']); g.wait_for_selector('[data-state=welcome]'); ok(True, 'first visit: welcome, no permission popup')
    g.evaluate("new MutationObserver(() => (window.seen ??= []).push(document.body.dataset.state)).observe(document.body, { attributes: true })"); g.click('#gpsBtn'); g.wait_for_selector('[data-state=result]'); ok('wait' in g.evaluate('seen'), 'while locating it says so'); ok('תל אביב' in text(g, '#placeName'), 'location by GPS gets a real name'); saved = g.evaluate("JSON.parse(localStorage['sky.place'])"); ok(len(str(saved['lat'])) <= 5, 'only an approximate location is kept')
    g.click('#placeBtn'); g.fill('#q', 'אכזב'); expect(g.locator('#hits li').first).to_contain_text('אכזיב'); ok(True, 'search forgives a typo'); g.keyboard.press('Enter'); expect(g.locator('#placeName')).to_contain_text('אכזיב'); g.reload(); g.wait_for_selector('[data-state=result]'); ok('אכזיב' in text(g, '#placeName'), 'remembers the place')
    g.goto(B + '?p=32.794,34.99&n=%D7%97%D7%99%D7%A4%D7%94&s=8'); g.wait_for_selector('[data-state=result]'); ok(text(g, '#placeName') == 'חיפה' and 'אכזיב' in g.evaluate("localStorage['sky.place']"), 'a shared link opens its place without replacing mine'); ok(not g.errors, f'no errors {g.errors}'); b.close()
    b, g = phone(p, DAY, place=None); g.click('#gpsBtn'); expect(g.locator('#search')).to_be_visible(timeout=12000); ok(True, 'GPS refused: search opens instead of an error'); b.close()
def broken(p):
    b, g = phone(p, DAY, wx='direct'); g.wait_for_selector('[data-state=result]'); ok('מתוך 7' in text(g, '#conf'), 'our server is down: the phone asks the sources itself'); b.close()
    b, g = phone(p, DAY, wx='down'); expect(g.locator('#retry')).to_be_visible(); ok('לא עונים' in text(g, '#waitText'), 'everything is down: a clear message and a retry button'); b.close()
    b, g = phone(p, DAY, reduced_motion='reduce'); g.wait_for_selector('[data-state=result]'); g.wait_for_timeout(300); ok(float(g.locator('#scrub').input_value()) > 0, 'reduced motion: goes straight to the best moment'); b.close()
def share(p):
    b, g = phone(p, DAY); g.wait_for_selector('[data-state=result]'); g.evaluate("navigator.share = async d => { window.S = d.files ? { n: d.files[0].size, t: d.files[0].type } : d }; navigator.canShare = () => true")
    g.click('#shareBtn'); s = g.evaluate('S'); ok('מתוך 10' in s['text'] and '?p=32.083,34.767' in s['url'], 'share: text and link'); print('     ', s['text'])
    g.click('#cardBtn'); [g.wait_for_timeout(200) for _ in range(30) if not g.evaluate('S.n')]; ok(g.evaluate('S.n') > 40000, 'share as a picture'); ok(not g.errors, f'no errors {g.errors}'); b.close()
def views(p):
    state = lambda g: g.evaluate('document.body.dataset.state'); W = lambda g, s: g.wait_for_selector(f'[data-state={s}]')
    b, g = phone(p, DAY); W(g, 'result'); g.click('#startBtn'); W(g, 'welcome'); ok(g.locator('#gpsBtn').is_visible(), 'the opening screen opens again any time, from the sun button')
    g.go_back(); W(g, 'result'); ok(True, 'the back button returns to the forecast'); g.click('#startBtn'); W(g, 'welcome'); g.click('#mapBtn'); expect(g.locator('#map')).to_be_visible(); g.click('#mapBack'); W(g, 'welcome'); ok(g.locator('#home').is_visible(), 'opening screen, map, and back')
    g.click('#pickBtn'); g.fill('#q', 'חיפה'); expect(g.locator('#hits li').first).to_contain_text('חיפה'); g.keyboard.press('Enter'); W(g, 'result'); ok('חיפה' in text(g, '#placeName'), 'choosing a place on the opening screen leads to its forecast')
    g.click('#startBtn'); W(g, 'welcome'); ok('חיפה' in text(g, '#lastBox'), 'recent places wait on the opening screen'); g.locator('#lastBox button').first.click(); W(g, 'result')
    ok(g.locator('text=יומן').count() == 0 and g.locator('nav').count() == 0, 'no diary and no tabs'); ok(not g.errors, f'no errors {g.errors}'); b.close()
def spots(p):
    b, g = phone(p, DAY); g.wait_for_selector('[data-state=result]'); expect(g.locator('#whereSub')).to_contain_text('חוף גורדון'); g.click('#whereBtn'); L = g.locator('#spotList li'); expect(L.first).to_contain_text('חוף גורדון'); ok(L.count() == len(json.load(open(f'{here}/../site/assets/spots.json', encoding='utf8'))), 'the map opens with all spots, the closest first')
    d = [float(re.search(r'([\d.]+) (מטר|ק)', t).group(1)) * (1 if 'ק"מ' in t else .001) for t in L.locator('small:not(.say)').all_inner_texts()]; ok(d == sorted(d), 'sorted by distance')
    expect(g.locator('.leaflet-marker-icon').first).to_be_visible(); g.fill('#mq', 'אילת'); expect(L.first).to_contain_text('הר יואש'); ok(True, 'a town name shows what is close to it'); g.click('#mqx'); g.click('[data-kind=desert]'); expect(L.first).not_to_contain_text('חוף'); n = L.count(); ok(2 <= n < 10, f'filter by kind ({n})'); g.click('[data-kind=desert]')
    L.first.locator('button').click(); expect(g.locator('#spot')).to_be_visible(); ok(text(g, '#spotBy') and 'Time Out' in text(g, '#spotS') and g.locator('#gal img').count() == 3 and 'צילום' in text(g, '#gal'), 'a spot shows who published it, who recommends it, photos and credits')
    ok('32.0832' in g.get_attribute('#waze', 'href') and '32.0832' in g.get_attribute('#gmaps', 'href'), 'navigation opens the exact place'); g.click('#spotSky'); g.wait_for_selector('[data-state=result]'); ok('חוף גורדון' in text(g, '#placeName') and g.locator('#home').is_visible(), 'the sky expected from the spot'); ok(not g.errors, f'no errors {g.errors}'); b.close()
    b, g = phone(p, DAY, path='?spot=yoash'); expect(g.locator('#spot')).to_be_visible(); ok('הר יואש' in text(g, '#spotT'), 'a shared spot link opens the spot'); g.go_back(); expect(g.locator('#map')).to_be_visible(); ok(not g.errors, f'no errors {g.errors}'); b.close()
def memory(p):
    b, g = phone(p, DAY, server=True, place=None); g.click('#pickBtn'); g.fill('#q', 'חיפה'); expect(g.locator('#hits li').first).to_contain_text('חיפה'); g.keyboard.press('Enter'); g.wait_for_selector('[data-state=result]')
    with g.expect_response(lambda r: 'a=me' in r.url and r.request.method == 'POST'): g.clock.run_for(2000)
    ok(g.evaluate('document.body.dataset.view') == 'home', 'first visit: a place chosen by name opens its forecast'); g.evaluate('localStorage.clear()'); g.goto(B); g.wait_for_selector('[data-state=result]'); ok('חיפה' in text(g, '#placeName'), 'browser storage wiped: the server still remembers this browser')
    g.click('#forget'); g.wait_for_selector('[data-state=welcome]'); ok(g.locator('#lastBox').is_hidden(), 'what was kept can be deleted'); ok(not g.errors, f'no errors {g.errors}'); b.close()
def webkit(p):
    b, g = phone(p, DAY, engine='webkit'); g.wait_for_selector('[data-state=result]'); ok(g.locator('#days button').count() == 4 and not g.errors, f'Safari engine works {g.errors}'); ok(g.evaluate('document.documentElement.scrollWidth') <= 390, 'Safari: no sideways scroll'); g.click('#placeBtn'); expect(g.locator('#search')).to_be_visible(); b.close()
def offline(p):
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 700}, timezone_id='Asia/Jerusalem'); W = weather(); c.route('**/api.php?a=wx*', lambda r: r.fulfill(json=W)); g = c.new_page(); g.set_default_timeout(8000)
    c.add_init_script(f"localStorage.getItem('sky.place') || localStorage.setItem('sky.place', {json.dumps(json.dumps(PLACE))})")
    g.goto(B); g.wait_for_selector('[data-state=result]'); g.evaluate('navigator.serviceWorker.ready.then(() => 1)'); g.reload(); g.wait_for_selector('[data-state=result]')
    c.unroute('**/api.php?a=wx*'); c.set_offline(True); g.reload(); g.wait_for_selector('[data-state=result]'); ok(int(text(g, '#score')) >= 1, 'no connection: the app opens with the last forecast')
    g.click('#placeBtn'); g.fill('#q', 'חיפ'); expect(g.locator('#hits li').first).to_contain_text('חיפה'); ok(True, 'no connection: place search still works'); b.close()
PARTS = dict(views=views, spots=spots, memory=memory, offline=offline, forecast=forecast, rate=rate, place=place, broken=broken, share=share, webkit=webkit)
with sync_playwright() as p:
    for n in sys.argv[1:] or PARTS:
        try: PARTS[n](p)
        except Exception as e: ok(False, f'{n}: {str(e)[:400]}')
print(f'{len(fails)} FAILED' if fails else 'all passed'); sys.exit(bool(fails))
