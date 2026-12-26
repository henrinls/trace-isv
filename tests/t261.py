from base import *
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    st = lambda: page.evaluate("() => ({ cur: curStepId, power: !!current.show.power, tmp: !!current.show.pwTmp, relax: !!current.show.relax, aip: current.show.aip })")
    page.evaluate("() => { stepList().forEach(s => { if (['zone','files','team','zmt','ptu'].includes(s.id)) stepSet(s.id, 'done'); }); }"); page.wait_for_timeout(500)
    print('début', st())
    click = lambda k: page.evaluate(f"() => {{ if ($('showPop').classList.contains('hidden')) $('qShow').click(); const b = [...document.querySelectorAll('#showPop button')].find(x => x.dataset.k === '{k}' || x.textContent.includes('{ {'power':'Lignes','relax':'relaxation','aip':'AIP'}[k] }')); b.click(); }}")
    for k, lab in [('power', 'lignes électriques'), ('relax', 'zone de relaxation')]:
        s0 = st(); click(k); page.wait_for_timeout(400); s1 = st(); click(k); page.wait_for_timeout(400); s2 = st(); click(k); page.wait_for_timeout(400); s3 = st()
        print(k, s0, s1, s2, s3)
        t.ok(s0['cur'] == 'vec' and s1[k] != s0[k] and s2[k] == s0[k] and s3[k] != s0[k], f"étape Vecteur, {lab} : chaque appui inverse l'affichage, et ça tient ({s0[k]} → {s1[k]} → {s2[k]} → {s3[k]})")
    # le choix tient après un redessin et un passage du pas à pas
    page.evaluate("() => { redraw(); syncSteps(); }"); page.wait_for_timeout(300); s4 = st(); print(s4)
    t.ok(s4['power'] == s3['power'], 'le choix à la main tient après un redessin')
    # en quittant l'étape puis en revenant sur une étape qui les affiche d'office, l'appli reprend la main
    page.evaluate("() => stepSet('vec', 'done')"); page.wait_for_timeout(300); s5 = st(); page.evaluate("() => stepSet('vec', null)"); page.wait_for_timeout(300); s6 = st(); print(s5, s6)
    t.ok(s6['cur'] == 'vec' and s6['power'] and s6['relax'], 'nouvelle entrée dans l\'étape Vecteur : affichées d\'office de nouveau')
res, errs = run(fn); t.end(errs)
