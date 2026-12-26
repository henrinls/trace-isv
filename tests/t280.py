import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => { const I = isv(); return [ +I.tGreen, I.team.map(p => +p.dt), sol.ex.te, +I.tRed, sol.ex.total ]; }")
    g, dts, te, rd, tot = r
    t.ok(abs(te[0] - (g + dts[0])) < 1e-6 and abs(tot - (g + sum(dts) + rd)) < 1e-6, f'1er para : marge + son temps de sortie ; rouge : marge après le dernier {r}')
    page.click('#qIsv'); page.wait_for_timeout(300); page.evaluate("() => stepOpenTo('team')"); page.wait_for_timeout(300)
    n = page.evaluate("() => document.querySelectorAll('#teamList .pdtin').length"); t.ok(n == len(dts), f'champ Temps de sortie pour chaque para, 1er compris ({n})')
    page.fill('#i_dtAll', '5'); page.click('#btnDtPick'); page.wait_for_timeout(300)
    page.evaluate("() => { const L = document.querySelectorAll('#teamList li.para'); L[0].click(); }"); page.wait_for_timeout(200); page.evaluate("() => { const L = document.querySelectorAll('#teamList li.para'); L[2].click(); }"); page.wait_for_timeout(200)
    page.click('#teamList .adone'); page.wait_for_timeout(300)
    d2 = page.evaluate("() => isv().team.map(p => +p.dt)")
    t.ok(d2[0] == 5 and d2[2] == 5 and d2[1] == dts[1], f'« Choisir à qui… » : seuls les paras touchés prennent 5 s {d2}')
    page.click('#btnDtAll'); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => isv().team.every(p => +p.dt === 5)"), '« À tous »')
    t.ok(page.evaluate("() => !document.querySelector('#teamList .pcopy')"), 'plus de bouton ⧉ par para')
    return t
t, errs = run(fn); t.end(errs)
