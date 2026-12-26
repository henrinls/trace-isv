import sys, json; from base import *
CH = "(lbl) => { const b = [...document.querySelectorAll('#chBtns button')].find(x => x.textContent.includes(lbl)); if (!b) return [...document.querySelectorAll('#chBtns button')].map(x => x.textContent); b.click(); return 'ok'; }"
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    t.ok(page.evaluate("() => !SHOW_ITEMS.some(x => x[0] === 'free' || x[0] === 'shape')"), 'interrupteurs Points libres / Formes libres supprimés')
    # migration : ancien point libre + forme + couche ZRT du lieu
    page.evaluate("""() => { const z = clone(current); const I = z.isvs[0]; I.layers = undefined; I.points.push({ id: 'qOld', kind: 'free', name: 'VIEUX', lat: 43.2, lng: -0.6, color: '#ff0' }); I.shapes = [{ id: 'fOld', type: 'line', name: 'T', pts: [{ lat: 43.2, lng: -0.6 }, { lat: 43.21, lng: -0.62 }] }];
      z.zrt.push({ id: 'rOld', kind: 'zrt', name: 'ancienne ZRT', show: true, lines: [{ c: true, p: [[43.1, -0.7], [43.2, -0.7], [43.2, -0.5]] }] }); delete z.zrtNote89; z.id = 'zmig'; z.name = 'Migr'; zones.push(z); store.set('isv.zones', zones); }""")
    page.reload(); page.wait_for_function('() => typeof current !== "undefined" && zones.some(z => z.id === "zmig")', timeout=10000); page.wait_for_timeout(800)
    page.evaluate("() => loadZone('zmig')"); page.wait_for_timeout(1500)
    r = page.evaluate("() => { const I = isv(); return { L: I.layers.map(l => [l.name, l.t]), pl: (I.points.find(p => p.id === 'qOld') || {}).lay === I.layers[0].id, sl: I.shapes[0].lay === I.layers[0].id, zrt: current.zrt.length, act: I.layAct === I.layers[0].id, note: !$('chDlg').classList.contains('hidden') && $('chText').textContent.includes('ne comptent plus') }; }")
    t.ok(r['L'] == [['Mes dessins', 'draw'], ['ancienne ZRT', 'imp']] and r['pl'] and r['sl'] and r['zrt'] == 0 and r['act'], f'migration : « Mes dessins » + calque importé, plus de couche du lieu {r}')
    t.ok(r['note'], 'message unique « ne comptent plus »')
    page.evaluate("() => $('chX').click()")
    # Affichage › Calques
    page.click('#qShow'); page.wait_for_timeout(300)
    rows = page.evaluate("() => [...document.querySelectorAll('#showPop .layRow .layNm')].map(b => b.innerText.replace(/\\n/g, ' | '))")
    t.ok(len(rows) == 2 and 'Mes dessins' in rows[0] and 'actif' in rows[0], f'Affichage › Calques : une ligne par calque {rows}')
    page.screenshot(path=S('t274a.png'))
    page.click('#showPop .layRow .laySw'); page.wait_for_timeout(300)
    vis = page.evaluate("() => ({ show: isv().layers[0].show, mk: !!mk['pt_qOld'] })")
    t.ok(vis['show'] is False and not vis['mk'], f'interrupteur : calque masqué, point libre masqué {vis}')
    page.click('#showPop .layRow .laySw'); page.wait_for_timeout(300)
    # nouveau calque, actif
    page.evaluate("() => { const b = [...document.querySelectorAll('#showPop .layAdd')].find(x => x.textContent.includes('Nouveau')); b.click(); }"); page.wait_for_timeout(300)
    page.fill('#dlgInput', 'Repères'); page.click('#dlgOk'); page.wait_for_timeout(400)
    r = page.evaluate("() => { const I = isv(); return [I.layers.map(l => l.name), (I.layers.find(l => l.id === I.layAct) || {}).name]; }")
    t.ok(r[1] == 'Repères', f'nouveau calque actif {r}')
    page.evaluate("() => closeShowPop()")
    # dessin d'un point libre : va dans le calque actif ; puce affichée
    page.evaluate("() => { placing = { kind: 'free', color: '#ffffff' }; placeBanner(); }"); page.wait_for_timeout(200)
    chip = page.evaluate("() => (document.querySelector('#banner .laychip') || {}).textContent")
    t.ok(chip and 'Repères' in chip, f'puce « Calque : Repères ▾ » ({chip})')
    page.evaluate("() => map.fire('click', { latlng: L.latLng(43.22, -0.58) })"); page.wait_for_timeout(400); page.fill('#dlgInput', 'R1'); page.click('#dlgOk'); page.wait_for_timeout(400)
    r = page.evaluate("() => { const I = isv(), p = I.points.find(q => q.name === 'R1'); return p && (I.layers.find(l => l.id === p.lay) || {}).name; }")
    t.ok(r == 'Repères', f'point posé dans le calque actif ({r})')
    # déplacer le point vers Mes dessins
    page.evaluate("() => { const p = isv().points.find(q => q.name === 'R1'); layElemTo('pt', p); }"); page.wait_for_timeout(300)
    page.evaluate(CH, 'Mes dessins'); page.wait_for_timeout(300); page.evaluate(CH, 'Déplacer'); page.wait_for_timeout(300)
    r = page.evaluate("() => { const I = isv(), p = I.points.find(q => q.name === 'R1'); return (I.layers.find(l => l.id === p.lay) || {}).name; }")
    t.ok(r == 'Mes dessins', f'point déplacé vers Mes dessins ({r})')
    # contour importé copié vers un calque de dessin
    page.evaluate("() => { layLineCopy(isv().layers.find(l => l.t === 'imp'), 0); }"); page.wait_for_timeout(300); page.evaluate(CH, 'Repères'); page.wait_for_timeout(300)
    r = page.evaluate("() => { const I = isv(), f = I.shapes.slice(-1)[0]; return [f.type, f.pts.length, (I.layers.find(l => l.id === f.lay) || {}).name]; }")
    t.ok(r == ['poly', 3, 'Repères'], f'contour importé copié en zone fermée dans Repères {r}')
    # export KML et GPX
    k = page.evaluate("() => { const l = isv().layers.find(l => l.name === 'Mes dessins'); return [layKml(l), layGpx(l)]; }")
    t.ok('<Placemark><name>VIEUX</name>' in k[0] and '<color>ff' in k[0] and '<LineString>' in k[0] and '<wpt' in k[1] and '<trk>' in k[1] and 'color' not in k[1].lower(), 'export KML (couleurs) et GPX (sans couleurs) ' + k[0][:900] + ' ### ' + k[1][:400])
    # copier le calque vers une autre ISV (autre lieu)
    n0 = page.evaluate("() => zones.find(z => z.id !== 'zmig').isvs[0].layers ? zones.find(z => z.id !== 'zmig').isvs[0].layers.length : 0")
    page.evaluate("() => { layActions(isv().layers.find(l => l.name === 'Repères')); }"); page.wait_for_timeout(300); page.evaluate(CH, 'Copier vers'); page.wait_for_timeout(300)
    page.evaluate("() => { const b = [...document.querySelectorAll('#chBtns button')].find(x => x.textContent.startsWith('Oloron')); b.click(); }"); page.wait_for_timeout(500)
    r = page.evaluate("() => { const z = zones.find(z => z.id !== 'zmig'), I = z.isvs[0]; const l = (I.layers || []).find(l => l.name === 'Repères'); return l ? [l.id !== isv().layers.find(x => x.name === 'Repères').id, (I.shapes || []).filter(f => f.lay === l.id).length] : null; }")
    t.ok(r and r[0] and r[1] == 1, f"calque copié dans une ISV d'un autre lieu, avec ses éléments {r}")
    # import d'un GeoJSON : calque de l'ISV ouverte
    gj = json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {}, 'geometry': {'type': 'LineString', 'coordinates': [[-0.6, 43.1], [-0.5, 43.2]]}}]})
    page.evaluate("(gj) => window.ZFdrop([new File([gj], 'routes.geojson')])", gj); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=20000); page.click('#zdOk')
    r = page.evaluate("() => [isv().layers.map(l => l.name), current.zrt.length]")
    t.ok('routes' in r[0] and r[1] == 0, f"GeoJSON importé = calque de l'ISV {r}")
    # supprimer un calque
    page.evaluate("() => { layActions(isv().layers.find(l => l.name === 'routes')); }"); page.wait_for_timeout(300); page.evaluate(CH, 'Supprimer'); page.wait_for_timeout(300); page.click('#dlgOk'); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => !isv().layers.some(l => l.name === 'routes')"), 'calque supprimé')
    page.click('#qShow'); page.wait_for_timeout(300); page.evaluate("() => { const p = $('showPop'); p.scrollTop = 0; const h = [...p.querySelectorAll('.layh')][0]; h.scrollIntoView(); }"); page.wait_for_timeout(200); page.screenshot(path=S('t274b.png'))
    return t
t, errs = run(fn); t.end(errs)
