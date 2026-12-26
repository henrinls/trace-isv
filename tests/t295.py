import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => { const I = isv(); const z = I.ozmt; delete I.ozmt; I.zmt = null; const p = I.ptu; current.steps = {}; try { stepSet('files', 'done'); stepSet('team', 'done'); } catch (e) {} syncSteps(); const t = [...$('stepBar').querySelectorAll('.sb button')].map(b => b.textContent); return t; }")
    print(r)
    t.ok('📍 Toucher la carte' in r and '⌨ Coordonnées' in r and 'Aller' not in r, f'bandeau ZMT : Toucher la carte + Coordonnées {r}')
    return t
t, errs = run(fn); t.end(errs)
