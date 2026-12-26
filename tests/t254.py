from base import *
import base64, os
t = T()
def fn(page):
    html = page.evaluate("async () => { const r = await buildStandalone(true); return typeof r === 'string' ? r : (r && r.html) || (r instanceof Blob ? await r.text() : null); }")
    return html
r, errs = run(fn, zone=None); print(type(r), len(r) if r else None, errs[:3])
if r:
    open(S('sa.html'), 'w', encoding='utf8').write(r)
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('ISV_CHANNEL') or None); pg = b.new_page(); er = []; reqs = []
        pg.on('pageerror', lambda e: er.append(str(e))); pg.on('request', lambda q: reqs.append(q.url) if q.url.startswith('http') else None)
        pg.goto('file://' + S('sa.html')); pg.wait_for_timeout(1500)
        v = pg.evaluate("() => ({ sa: !!window.ISV_STANDALONE, aip: typeof AIP, parser: typeof AIP.Parser, v: VERSION, help: aipHelp().includes('sia.aviation-civile') })"); print(v, er[:3], len(reqs))
        t.ok(v['sa'] and v['aip'] == 'object' and v['v'] == VER and not er and not reqs, 'version autonome : aip.js embarqué, aucune requête, aucune erreur')
        b.close()
t.end(errs)
