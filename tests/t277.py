import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { current.net.bg = true; persist(); applyBg && applyBg(); }"); page.wait_for_timeout(300)
    page.click('#qShow'); page.wait_for_timeout(400)
    st = lambda: page.evaluate("() => [$('bgMixBtn').textContent, $('bgMixBtn').classList.contains('on'), $('bgMixBtn').disabled]")
    s0 = st(); page.evaluate("() => $('bgMixBtn').click()"); page.wait_for_timeout(200); s1 = st()
    page.evaluate("() => $('bgMixBtn').click()"); page.wait_for_timeout(200); s2 = st()
    t.ok(s1[0].startswith('Touche maintenant') and s1[1] and s2[0] == 'Superposer en transparence' and not s2[1], f'2e appui : sortie de l\x27option {s0} {s1} {s2}')
    return t
t, errs = run(fn); t.end(errs)
