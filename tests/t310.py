import sys, json; from base import *
D = json.load(open(D('20261226_Solenzara_Henri_1.json')))
PT = '''(arg) => { const [p, W] = [arg, map.getSize()]; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; for (let f = .15; f < 1; f += .1) { const q = map.latLngToContainerPoint([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); if (q.x > 130 && q.x < W.x - 60 && q.y > 300 && q.y < 680 && !document.elementFromPoint(q.x, q.y).closest('.zrtl')) return [q.x, q.y]; } } return null; }'''
def fn(page):
    t = T(); page.set_viewport_size({ 'width': 393, 'height': 852 }); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("""async (dd) => { impAny(dd); await new Promise(r => setTimeout(r, 1500));
      const Z = zones.find(z => z.name === 'Solenzara'); loadZone(Z.id); const X = current.isvs.find(i => i.wxf && i.wxf.time) || current.isvs[0]; openIsv(X.id); await new Promise(r => setTimeout(r, 2500)); }""", D)
    page.wait_for_timeout(4000); page.evaluate("() => { $('banner').classList.add('hidden'); map.setView([41.80, 9.33], 10); }"); page.wait_for_timeout(3000)
    labs = page.evaluate("() => edgeLab.filter(e => /ZRT DSV/.test(e.html) && !/exclu/.test(e.html)).map(e => !!e.cb)")
    t.ok(labs == [True], f'un seul texte pour la ZRT du SUP AIP, et il est touchable {labs}')
    z = page.evaluate("() => current.zrt.find(x => x.sup).lines[0]")
    c = page.evaluate(PT, z['p']); page.evaluate("() => selClear()"); page.mouse.click(c[0], c[1]); page.wait_for_timeout(600)
    s1 = page.evaluate("() => $('selName').textContent + ' | ' + $('selInfo').textContent")
    t.ok(s1.startswith('ZRT · ZRT DSV SOLENZARA SUP AIP 003/24') and 'FL 245' in s1, f'toucher le contour de la ZRT = la sélectionner {s1} @ {c}')
    page.evaluate("() => { selClear(); const p = current.zrt.find(x => x.sup).lines[0].ex[0].p; map.fitBounds(p, { padding: [120, 120] }); }"); page.wait_for_timeout(2500)
    c2 = page.evaluate(PT, z['ex'][0]['p']); page.mouse.click(c2[0], c2[1]); page.wait_for_timeout(600)
    s2 = page.evaluate("() => $('selName').textContent + ' | ' + $('selInfo').textContent")
    t.ok(s2.startswith('Volume exclu') and '5000' in s2, f'toucher le contour du volume exclu = le sélectionner {s2} @ {c2}')
    # deux zones de SUP AIP au bord commun : toucher deux fois = l autre
    page.evaluate("""() => { selClear(); current.zrt.push({ id: 'zB', name: 'B', show: true, sup: { num: '999/26', from: '2026-01-01', to: '2026-12-31' }, lines: [{ c: true, n: 'ZRT TEST B', lo: 'SFC', hi: 'FL 100', p: [[41.80, 9.30], [41.80, 9.40], [41.70, 9.40], [41.70, 9.30]] }] });
      current.zrt.push({ id: 'zC', name: 'C', show: true, sup: { num: '998/26', from: '2026-01-01', to: '2026-12-31' }, lines: [{ c: true, n: 'ZRT TEST C', lo: 'SFC', hi: 'FL 50', p: [[41.80, 9.40], [41.80, 9.50], [41.70, 9.50], [41.70, 9.40]] }] }); redraw(); map.setView([41.75, 9.40], 11); }""")
    page.wait_for_timeout(2500)
    q = page.evaluate("() => { const a = map.latLngToContainerPoint([41.735, 9.40]); return [a.x, a.y]; }")
    names = []
    for k in range(3):
        page.mouse.click(q[0], q[1]); page.wait_for_timeout(500); names.append(page.evaluate("() => $('selName').textContent"))
    print(names)
    t.ok('ZRT TEST B' in ' '.join(names) and 'ZRT TEST C' in ' '.join(names) and names[0] != names[1] and names[2] == names[0], f'bord commun : toucher de nouveau au même endroit = l autre zone, tour à tour {names}')
    page.screenshot(path=S('t310.png'))
    return t
t, errs = run(fn); t.end(errs)
