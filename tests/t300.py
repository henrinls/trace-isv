import sys, json; from base import *
D = json.load(open(D('20261224_Solenzara_Henri.json')))
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async (dd) => { impAny(dd); await new Promise(r => setTimeout(r, 1500));
      const Z = zones.find(z => z.name === 'Solenzara'); loadZone(Z.id); const X = current.isvs.find(i => i.wxf && i.wxf.time); openIsv(X.id); await new Promise(r => setTimeout(r, 1500));
      setCap(104); setAcH(183); compute(); const I = isv(); I.steps = {}; stepSet('vec', 'done'); const SV = STEPS.find(x => x.id === 'vec'), a = stepState(SV);
      const g0 = { ...sol.vec.green }; window.ask = async () => true; roundCaps(); await new Promise(r => setTimeout(r, 1200));
      syncSumWarn(); const why = stepList().filter(st => st.mv && (stepHost(st).steps || {})[st.id] && stepHost(st).steps[st.id].s === 'done' && stepMoved(st, stepHost(st).steps[st.id])).map(st => st.id); window._why = [why, Object.keys(I.steps)]; return [JSON.stringify(window._why), a, stepState(SV), hdg(sol.cap), hdg(sol.acHeading), Math.round(Calc.dist(g0, sol.vec.green)), $('sumWarn').classList.contains('hidden')]; }""", D)
    print(r)
    r = r[1:]; t.ok(r[0] == 'done', 'vecteur fait avant l’arrondi')
    t.ok(r[2] == '100° M' and r[3] == '180° M', f'caps arrondis {r[2]} / {r[3]}')
    t.ok(r[4] > 50, f'le vert a bougé de {r[4]} m avec l’arrondi (cas d’Henri)')
    t.ok(r[1] == 'recheck' and not r[5], 'après l’arrondi : Vecteur « à revérifier » + bandeau « La trace a bougé » (voulu par Henri, v0.94.13)')
    return t
t, errs = run(fn); t.end(errs)
