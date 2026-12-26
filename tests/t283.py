import sys; from base import *
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); stepOpenTo('files'); }"); page.wait_for_timeout(500)
    r = page.evaluate("""() => ['btnZf','btnZfNet'].map(id => { const b = document.getElementById(id), r = b.getBoundingClientRect(); return [Math.round(r.height), b.scrollHeight <= b.clientHeight + 1]; })""")
    t.ok(all(x[1] for x in r), f'le texte tient dans les boutons {r}')
    page.evaluate("() => document.getElementById('btnZf').scrollIntoView({block:'center'})"); page.wait_for_timeout(300)
    page.screenshot(path=S('t283.png'))
    return t
t, errs = run(fn); t.end(errs)
