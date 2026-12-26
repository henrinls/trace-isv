import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => ['ph', 'p490', 'p260'].map(canOso)")
    t.ok(r == [1900, 2500, 1000], f'défauts par voile {r}')
    r = page.evaluate("() => ['ph', 'p490', 'p260'].map(id => newPara(id).osoFt)")
    t.ok(r == [1900, 2500, 1000], f'nouveau para : ouvreur de sa voile {r}')
    page.evaluate("() => { openSheet('isv'); stepOpenTo('team'); }"); page.wait_for_timeout(400)
    r = page.evaluate("() => { const s = document.querySelector('#teamList .pcan'); s.value = 'p490'; s.dispatchEvent(new Event('change')); return [isv().team[0].osoFt, document.querySelector('#teamList .poso').value]; }")
    t.ok(r[0] == 2500 and r[1] == '2500', f'changer la voile en Ph 490 : ouvreur 2 500 ft {r}')
    page.evaluate("() => openSheet('params')"); page.wait_for_timeout(300)
    r = page.evaluate("() => { const i = document.querySelectorAll('#canList .coso'); i[2].value = '1100'; i[2].dispatchEvent(new Event('change')); return [i.length, canOso('p260')]; }")
    t.ok(r == [3, 1100], f'modifiable dans la fiche de la voile {r}')
    return t
t, errs = run(fn); t.end(errs)
