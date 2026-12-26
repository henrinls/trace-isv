import sys, json; from base import *
D = json.load(open(D('20261226_Solenzara_Henri_2.json')))
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("""async (dd) => { impAny(dd); await new Promise(r => setTimeout(r, 1500)); const Z = zones.find(z => z.name === 'Solenzara'); loadZone(Z.id); const X = current.isvs.find(i => /FL 295/.test(i.name)) || current.isvs[0]; openIsv(X.id); }""", D)
    page.wait_for_timeout(5000)
    r = page.evaluate("async () => { openSheet('brief'); await new Promise(r => setTimeout(r, 1500)); return [sortiesOf(isv()), (document.body.innerText.match(/Sorties[^\\n]*\\n?[^\\n]*/) || [''])[0]]; }")
    print(r)
    t.ok(r[0] == '• (4s) 3s · 5s · 5s · 5s · 5s · 5s · (10s) •', f'sorties : un point par para, après la marge du vert et son temps de sortie {r[0]}')
    t.ok('(4s) 3s · 5s' in r[1], f'même ligne dans le Briefing (le PDF reprend ses lignes) {r[1]}')
    return t
t, errs = run(fn); t.end(errs)
