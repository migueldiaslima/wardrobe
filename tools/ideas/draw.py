"""Draws the pictures of the catalogue: python3 tools/ideas/draw.py [slug ...]
Writes public/ideas/<slug>.webp. A photo of a piece may replace its drawing under the same name, then add the slug to KEEP."""
import asyncio, json, os, subprocess, sys
import cv2
import numpy as np
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
OUT = os.path.join(ROOT, 'public', 'ideas')
KEEP = set()

def ideas():
    js = "import(process.argv[1]).then(m => console.log(JSON.stringify(m.IDEAS)))"
    r = subprocess.run(['node', '--experimental-strip-types', '-e', js, os.path.abspath(os.path.join(ROOT, 'src/agent/ideas.ts'))], capture_output=True, text=True, check=True)
    return json.loads(r.stdout)

async def main():
    want = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page(viewport=dict(width=620, height=740))
        await pg.set_content('<body style="margin:0;background:transparent"><div id="x" style="display:inline-block;line-height:0"></div>')
        await pg.add_script_tag(content=open(os.path.join(HERE, 'draw.js')).read().replace('export function draw', 'function draw') + ';window.draw=draw', type='module')
        await pg.wait_for_function('() => !!window.draw')
        for g in ideas():
            if g['slug'] in KEEP or (want and g['slug'] not in want):
                continue
            await pg.evaluate("g => { document.getElementById('x').innerHTML = draw(g) }", g)
            raw = await pg.locator('#x svg').screenshot(omit_background=True)
            im = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_UNCHANGED)
            ys, xs = np.where(im[..., 3] > 8)
            im = im[max(0, ys.min() - 4):ys.max() + 5, max(0, xs.min() - 4):xs.max() + 5]
            cv2.imwrite(os.path.join(OUT, g['slug'] + '.webp'), im, [cv2.IMWRITE_WEBP_QUALITY, 80])
        await b.close()

asyncio.run(main())
