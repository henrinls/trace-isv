import sys, json; from base import *
def xy(page, js):
    return page.evaluate("(js) => { const p = eval(js), c = map.latLngToContainerPoint(LL(p)), r = map.getContainer().getBoundingClientRect(); return [r.left + c.x, r.top + c.y]; }", js)
def sel(page): return page.evaluate("() => $('selBar').classList.contains('hidden') ? null : $('selName').textContent + ' | ' + $('selInfo').textContent")
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { const I = isv(); I.points.push({ id: 'qT', kind: 'free', name: 'REP', lat: zmtOf().lat - 0.025, lng: zmtOf().lng + 0.06, color: '#ffffff' }); layMigrate(I); persist(); map.setView(LL(sol.trace[Math.floor(sol.trace.length / 2)]), 12); redraw(); }"); page.wait_for_timeout(800)
    t.ok(page.evaluate("() => prm.holdMs === 400 && $('p_holdMs') !== null"), 'Param : appui long 400 ms')
    # ZMT : toucher = sélectionner, retoucher = désélectionner
    x, y = xy(page, 'zmtOf()'); page.mouse.click(x, y); page.wait_for_timeout(300); s1 = sel(page)
    page.mouse.click(x, y); page.wait_for_timeout(300); s2 = sel(page)
    t.ok(s1 and s1.startswith('ZMT') and s2 is None, f'ZMT sélectionnée puis désélectionnée ({s1} / {s2})')
    # point libre : sélection, puis carte vide = désélection
    x, y = xy(page, "isv().points.find(p => p.id === 'qT')"); page.mouse.click(x, y); page.wait_for_timeout(300); s1 = sel(page)
    hl = page.evaluate("() => selLayer.getLayers().length")
    page.mouse.click(60, 860); page.wait_for_timeout(300); s2 = sel(page)
    t.ok(s1 and s1.startswith('REP') and 'Mes dessins' in s1 and hl >= 2 and s2 is None, f'point : sélectionné (souligné, calque), carte vide = désélection ({s1} / {s2})')
    # clic droit : menu avec Supprimer
    page.mouse.click(x, y, button='right'); page.wait_for_timeout(300)
    m = page.evaluate("() => $('lpMenu') ? [...$('lpMenu').querySelectorAll('button')].map(b => b.textContent) : null")
    t.ok(m and any('Supprimer' in b for b in m), f'clic droit : menu ({m})')
    page.keyboard.press('Escape'); page.evaluate("() => LPMove.close()")
    # appui long relâché sans bouger : menu
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(650); page.mouse.up(); page.wait_for_timeout(300)
    m = page.evaluate("() => $('lpMenu') ? [...$('lpMenu').querySelectorAll('button')].map(b => b.textContent) : null")
    t.ok(m and any('Repositionner' in b for b in m), f'appui long relâché : menu ({m})'); page.evaluate("() => LPMove.close()")
    # appui long puis glisser : déplacé
    p0 = page.evaluate("() => { const p = isv().points.find(p => p.id === 'qT'); return [p.lat, p.lng]; }")
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(650); page.mouse.move(x + 40, y + 30, steps=6); page.mouse.up(); page.wait_for_timeout(500)
    p1 = page.evaluate("() => { const p = isv().points.find(p => p.id === 'qT'); return [p.lat, p.lng]; }")
    t.ok(abs(p1[0] - p0[0]) > 1e-4, f'appui long + glisser : point déplacé {p0} → {p1}')
    # glisser sans appui : la carte bouge, le point non
    c0 = page.evaluate("() => [map.getCenter().lat, map.getCenter().lng]"); x, y = xy(page, "isv().points.find(p => p.id === 'qT')")
    page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + 80, y + 50, steps=8); page.mouse.up(); page.wait_for_timeout(400)
    c1 = page.evaluate("() => [map.getCenter().lat, map.getCenter().lng]"); p2 = page.evaluate("() => { const p = isv().points.find(p => p.id === 'qT'); return [p.lat, p.lng]; }")
    t.ok(c1 != c0 and p2 == p1, f'glisser sans appui : la carte bouge, pas le point')
    # trace : segment
    x, y = xy(page, "({ lat: (sol.trace[2].lat + sol.trace[3].lat) / 2, lng: (sol.trace[2].lng + sol.trace[3].lng) / 2 })"); page.mouse.click(x, y); page.wait_for_timeout(300); s1 = sel(page)
    t.ok(s1 and s1.startswith('Trace') and 'Segment' in s1, f'trace : segment sélectionné ({s1})')
    # vecteur
    page.evaluate("() => map.setView(LL(sol.vec.attach || sol.vec.green), 14)"); page.wait_for_timeout(600)
    x, y = xy(page, "({ lat: (sol.vec.green.lat * 0.3 + sol.vec.red.lat * 0.7), lng: (sol.vec.green.lng * 0.3 + sol.vec.red.lng * 0.7) })"); page.mouse.click(x, y); page.wait_for_timeout(300); s1 = sel(page)
    t.ok(s1 and (s1.startswith('Vecteur') or s1.startswith('Ouverture') or s1.startswith('Posé OSO') or 'reporté' in s1), f'vecteur (ou une ouverture dessus) sélectionné ({s1})')
    page.screenshot(path=S('t275a.png'))
    # pendant une pose, toucher la carte pose (et ne sélectionne pas)
    page.evaluate("() => { selClear(); placing = { kind: 'free', color: '#ffffff' }; placeBanner(); }"); x, y = 700, 300
    page.mouse.click(x, y); page.wait_for_timeout(400); d = page.evaluate("() => !$('dialog').classList.contains('hidden')")
    t.ok(d and sel(page) is None, 'pendant une pose : le toucher pose (nom demandé)')
    return t
t, errs = run(fn); t.end(errs)
