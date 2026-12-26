import sys; from base import *
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { $('jumpBox').classList.remove('hidden'); syncJump(); }"); page.wait_for_timeout(300)
    r = page.evaluate("() => [$('j_tFall').value, $('j_hOpen').value, String(Math.round(sol.hCmd))]")
    t.ok(r[0] and r[1] == r[2], f'fenêtre du bouton vert : temps de chute et CDO affichés {r}')
    page.fill('#j_tFall', '8'); page.dispatch_event('#j_tFall', 'change'); page.wait_for_timeout(1200)
    r = page.evaluate("() => [isv().tFall, Math.round(sol.tFall * 10) / 10, $('j_hOpen').value]")
    t.ok(r[0] == 8 and abs(r[1] - 8) < 0.2, f'temps de chute 8 s appliqué {r}')
    h = int(r[2]) - 600
    page.fill('#j_hOpen', str(h)); page.dispatch_event('#j_hOpen', 'change'); page.wait_for_timeout(1500)
    r = page.evaluate("() => [Math.round(sol.hCmd), isv().tFall]")
    t.ok(abs(r[0] - h) <= 30 and r[1] > 8, f'CDO {h} m appliquée (temps de chute recalculé) {r}')
    page.screenshot(path=S('t290.png'), clip={'x': 0, 'y': 0, 'width': 393, 'height': 520})
    # avant la ZMT : gardée puis appliquée
    page.evaluate("() => { const I = isv(); I.hOpenWant = 2500; sol = { ok: false }; fillInputs(); }")
    page.evaluate("() => { solKey = null; compute(); draw(); fillInputs(); }"); page.wait_for_timeout(1500)
    r = page.evaluate("() => [Math.round(sol.hCmd), isv().hOpenWant]")
    t.ok(abs(r[0] - 2500) <= 30 and not r[1], f'CDO saisie avant la trace appliquée dès qu\x27elle existe {r}')
    return t
t, errs = run(fn); t.end(errs)
