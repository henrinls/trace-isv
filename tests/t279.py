import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.click('#qIsv'); page.wait_for_timeout(300)
    page.evaluate("() => { stepOpenTo('zdr'); }"); page.wait_for_timeout(300)
    page.evaluate("() => $('x_zdr').click()"); page.wait_for_timeout(800)
    r = page.evaluate("() => ({ bar: !$('zxBar').classList.contains('hidden'), sheet: !$('sheet').classList.contains('hidden'), form: !document.getElementById('zxF_zdr').classList.contains('hidden'), open: document.querySelector('#stepList > li[data-id=zdr]').classList.contains('open'), h1: document.getElementById('zxF_zdr').querySelector('.h1').options.length, off: document.getElementById('zxF_zdr').querySelector('.off').value })")
    t.ok(not r['bar'] and r['sheet'] and r['form'] and r['open'] and r['h1'] > 2 and r['off'] == '200', f'ZDR cochée : réglages dans l\x27étape, pas de bandeau {r}')
    page.fill('#zxF_zdr .off', '350'); page.press('#zxF_zdr .off', 'Enter'); page.evaluate("() => document.getElementById('zxF_zdr').querySelector('.off').dispatchEvent(new Event('change'))"); page.wait_for_timeout(400)
    t.ok(page.evaluate("() => isv().zx.zdr.off") == 350 and page.evaluate("() => zxCalc().zdr.off") == 350, 'écart modifié dans l\x27étape')
    s0 = page.evaluate("() => zxCalc().zdr.side"); page.evaluate("() => [...document.getElementById('zxF_zdr').querySelectorAll('.seg button')].find(b => !b.classList.contains('on')).click()"); page.wait_for_timeout(400)
    t.ok(page.evaluate("() => zxCalc().zdr.side") == -s0, 'côté changé dans l\x27étape')
    page.evaluate("() => { $('x_zpn').click(); }"); page.wait_for_timeout(700)
    r = page.evaluate("() => [!document.getElementById('zxF_zpn').classList.contains('hidden'), document.getElementById('zxF_zpn').querySelector('.zmsg').textContent, zxCalc().zpn.side * zxCalc().zdr.side]")
    t.ok(r[0] and 'ZDR est à' in r[1] and page.evaluate("() => document.getElementById('zxF_zpn').closest('#stepList > li').dataset.id") == 'zpn' and page.evaluate("() => document.getElementById('zxF_zdr').closest('#stepList > li').dataset.id") == 'zdr' and r[2] == -1, f'ZPN : réglages dans son étape, côté opposé à la ZDR {r}')
    page.evaluate("() => $('x_zdr').click()"); page.wait_for_timeout(400)
    t.ok(page.evaluate("() => !(isv().zx && isv().zx.zdr) && document.getElementById('zxF_zdr').classList.contains('hidden')"), 'décocher la ZDR la supprime (plus de bouton Supprimer)')
    return t
t, errs = run(fn); t.end(errs)
