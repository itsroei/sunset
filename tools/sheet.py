"""Puts screenshots side by side: python tools/sheet.py OUT.jpg a.png b.png ..."""
import sys
from PIL import Image
I = [Image.open(f).convert('RGB') for f in sys.argv[2:]]; h = 1000; I = [i.resize((int(i.width * h / i.height), h)) for i in I]
o = Image.new('RGB', (sum(i.width for i in I) + 12 * len(I), h), '#888'); x = 0
for i in I: o.paste(i, (x, 0)); x += i.width + 12
o.save(sys.argv[1], quality=88)
