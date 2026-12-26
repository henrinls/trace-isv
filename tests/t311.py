import sys, json, re; from base import *
D = json.load(open(D('20261226_Solenzara_Henri_2.json')))
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => [1206, 1900, 2500, 12345, -1500, 999, 0].map(fmtInt)")
    t.ok(r == ['1\u00a0206', '1\u00a0900', '2\u00a0500', '12\u00a0345', '-1\u00a0500', '999', '0'], f'fmtInt groupe tous les nombres de 4 chiffres et plus {r}')
    v = page.evaluate("() => { const i = document.createElement('input'); i.value = fmtInt(1900); return numIn(i); }")
    t.ok(v == 1900, f'numIn relit « 1 900 » {v}')
    page.evaluate("""async (dd) => { impAny(dd); await new Promise(r => setTimeout(r, 1500)); const Z = zones.find(z => z.name === 'Solenzara'); loadZone(Z.id); const X = current.isvs.find(i => /FL 295/.test(i.name)) || current.isvs[0]; openIsv(X.id); }""", D)
    page.wait_for_timeout(5000)
    g = page.evaluate("() => [gpxText(), isvFull(), current.name]")
    print(g[1], g[2])
    names = re.findall(r'<name>([^<]*)</name>', g[0])
    meta = names[0]; vec = 'VECTEUR' in names; zpn = [n for n in names if n.startswith('ZPN-')]
    wn = re.findall(r'<wpt[^>]*>.*?<name>([^<]*)</name>', g[0])
    dup = sorted(set(n for n in wn if wn.count(n) > 1))
    t.ok(not meta.startswith(g[2] + ' - ' + g[2]) and g[1] == meta, f'nom du GPX sans le lieu en double {meta}')
    t.ok(vec, 'ligne du vecteur nommée VECTEUR')
    t.ok(len(zpn) >= 2 and not dup, f'points de la ZPN ZPN-… et aucun nom de point en double {zpn} {dup}')
    fnm = page.evaluate("() => `${dateStamp()}_Trace_ISV_${safeName(isvFull())}.pdf`")
    t.ok('Solenzara_Solenzara' not in fnm, f'nom de fichier sans le lieu en double {fnm}')
    return t
t, errs = run(fn); t.end(errs)
