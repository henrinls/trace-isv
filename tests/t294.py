import sys; from base import *
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); stepOpenTo('team'); }"); page.wait_for_timeout(400)
    page.evaluate("() => { const s = $('sheet'); s.scrollTop += $('btnDtPick').getBoundingClientRect().top - 600; }"); page.wait_for_timeout(300)
    page.fill('#i_dtAll', '4'); page.click('#btnDtPick'); page.wait_for_timeout(600)
    r = page.evaluate("() => { const li = document.querySelector('#stepList > li[data-id=team]'), t = $('sheet').querySelector('.tabs').getBoundingClientRect().bottom, p = document.querySelector('#teamList li.para').getBoundingClientRect(); return [Math.round(li.getBoundingClientRect().top - t), Math.round(p.top), Math.round(p.bottom) < 852]; }")
    t.ok(abs(r[0]) <= 12 and r[2], f'« Choisir à qui… » : étape Équipe en haut, 1er para visible {r}')
    r = page.evaluate("() => { const li = document.querySelector('#teamList li.pick'), a = li.querySelector('.pnm').getBoundingClientRect(), b = li.querySelector('.pdt').getBoundingClientRect(); return [getComputedStyle(li).display, Math.round(b.left - a.right)]; }")
    t.ok(r[0] == 'flex' and r[1] >= 8, f'nom et temps séparés {r}')
    return t
t, errs = run(fn); t.end(errs)
