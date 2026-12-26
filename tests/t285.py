import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); stepOpenTo('files'); }"); page.wait_for_timeout(500)
    r = page.evaluate("() => [aipWant(), document.querySelector('#stepList > li[data-id=files]').innerText]")
    n = r[1].count('tape « XML »')
    t.ok(r[0] and n == 1 and 'cadre bleu' in r[1], f'mode d\x27emploi du SIA une seule fois (AIP manquant) : {n} {r[0]}')
    return t
t, errs = run(fn); t.end(errs)
