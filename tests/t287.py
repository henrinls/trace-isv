import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { current.net = ZF.NET_NONE(); current.offline = null; persist(); toggleIsvMenu(true); }"); page.wait_for_timeout(300)
    r = page.evaluate("() => { const b = document.querySelector('#isvTree .lieuH.cur .lact button[data-k^=off]'); return b ? [b.dataset.k, b.classList.contains('dim')] : null; }")
    t.ok(r == ['offno', True], f'sans Internet : ⤓ présent et grisé {r}')
    page.evaluate("() => { let m = ''; const st = window.toast; window.toast = x => { m = x; }; document.querySelector('#isvTree .lieuH.cur .lact button[data-k=offno]').click(); window.__m = m; window.toast = st; }"); page.wait_for_timeout(200)
    t.ok('Rien à télécharger' in page.evaluate("() => window.__m"), 'le toucher explique pourquoi')
    page.evaluate("() => { current.net = ZF.NET_ALL(); persist(); renderIsvTree(); }"); page.wait_for_timeout(200)
    r = page.evaluate("() => { const b = document.querySelector('#isvTree .lieuH.cur .lact button[data-k^=off]'); return b ? [b.dataset.k, b.classList.contains('dim')] : null; }")
    t.ok(r == ['off', False], f'avec Internet : ⤓ actif {r}')
    return t
t, errs = run(fn); t.end(errs)
