import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => { try { window.selPower({ id: 'w1', k: 'major', v: '225000', p: [[42, 9], [42.1, 9.1]] }); return $('selName').textContent + ' | ' + $('selInfo').textContent; } catch (e) { return 'ERR ' + e.message; } }")
    print(r); t.ok(r.startswith('Ligne électrique') and '225 kV' in r, f'toucher une ligne électrique : sélectionnée, sans erreur {r}'); return t
t, errs = run(fn); t.end(errs)
