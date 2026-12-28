# בונה את sunset.zip מהתיקייה site, בלי דירוגים, תמונות ומטמון, כדי שעדכון לא ידרוס כלום בשרת
import os, zipfile
here = os.path.dirname(os.path.abspath(__file__)); src = os.path.join(here, 'site'); out = os.path.join(here, 'sunset.zip'); n = 0
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src):
        for f in files:
            full = os.path.join(root, f); rel = os.path.relpath(full, src).replace('\\', '/')
            if (rel.startswith('data/') and rel != 'data/.htaccess') or rel.startswith('_'): continue
            z.write(full, rel); n += 1
print(f'OK: {out} ({n} files, {os.path.getsize(out) // 1024} KB)')
