import sys, json; from base import *
D = json.load(open(D('20261224_Solenzara_Henri.json')))
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async (d) => { let err = null; const st = window.toast, msgs = []; window.toast = m => { msgs.push(m); if (/impossible/i.test(m)) err = m; return st(m); };
      impAny(d); await new Promise(r => setTimeout(r, 1500)); window.toast = st;
      const Z = JSON.parse(localStorage.getItem('isv.zones')).find(z => z.name === 'Solenzara');
      return [err, msgs, Z && Z.isvs.length, Z && Z.isvs.filter(i => i.wxf && i.wxf.time).length]; }""", D)
    t.ok(r[0] is None and r[2] == 3 and r[3] >= 1, f'export de Henri réimporté : 3 ISV enregistrées avec leurs vents {r}')
    page.evaluate("() => toggleIsvMenu(true)"); page.wait_for_timeout(300)
    r = page.evaluate("() => { const m = $('isvMenu').getBoundingClientRect(), b = $('tabBar').getBoundingClientRect(), z = document.elementFromPoint(b.left + 20, b.top + 10); return [Math.round(m.top), Math.round(b.top), !!z.closest('#isvMenu')]; }")
    t.ok(r[2], f'Mes ISV recouvre la barre des onglets {r}')
    page.screenshot(path=S('t288.png'))
    return t
t, errs = run(fn); t.end(errs)
