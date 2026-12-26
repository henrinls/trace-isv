import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => new Promise(r => { const s = document.createElement('script'); s.src = 'tests/donnees/boom.js'; s.onload = r; document.head.append(s); })"); page.evaluate("() => { setTimeout(() => boomFile(0), 10); }"); page.wait_for_timeout(500)
    m = page.evaluate("() => $('toast').textContent"); print(m)
    t.ok('RangeError' in m or 'call stack' in m, 'message'); t.ok('boomRec' in m, 'nom de la fonction dans le message'); return t
t, errs = run(fn); t.end([e for e in errs if 'stack' not in e])
