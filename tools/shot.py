import sys
from playwright.sync_api import sync_playwright as P
url,out,w,h=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
with P() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']);g=b.new_page(viewport={'width':w,'height':h})
    g.on('console',lambda m:print('console:',m.text)); g.on('pageerror',lambda e:print('ERR',e))
    g.goto(url);g.wait_for_timeout(2500);g.screenshot(path=out);b.close()
