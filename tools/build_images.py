"""Draws every static image (rating scale, link previews, icons) with the real sky renderer. Needs the local server on 8790."""
import base64, os, shutil
from playwright.sync_api import sync_playwright
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site'); tmp = os.path.join(root, '_images.html')
shutil.copy(os.path.join(root, '..', 'tools', 'images.html'), tmp)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); g = b.new_page()
        g.on('pageerror', lambda e: print('ERR', e)); g.goto('http://127.0.0.1:8790/_images.html'); g.wait_for_function('window.OUT', timeout=40000)
        for n, d in g.evaluate('window.OUT').items():
            raw = base64.b64decode(d.split(',')[1]); open(f'{root}/assets/img/{n}', 'wb').write(raw); print(n, len(raw) // 1024, 'KB')
        b.close()
finally: os.remove(tmp)
