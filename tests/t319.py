# v0.94.42 : poser un point n'efface plus la mesure (en pause pendant la pose, puis elle reprend ; seuls 📏 et un changement de lieu l'effacent) ;
# téléphone couché : le zoom optimisé peut utiliser la bande du haut entre les boutons de gauche et ceux de droite.
from base import *
t = T(); KEEP = "() => meas.active && !!meas.a && !!meas.b && measLayer.getLayers().length >= 5"
BOX = "() => $('measureBox').classList.contains('hidden') ? '' : $('measureBox').textContent"
TAP = "d => { const c = map.getCenter(); map.fire('click', { latlng: L.latLng(c.lat + d[0], c.lng + d[1]) }); }"
def fn(page):
    E = page.evaluate
    E("() => { closeSheet(); $('qMeasure').click(); }"); E(TAP, [.002, .002]); E(TAP, [-.002, -.003])
    t.ok(E(KEEP), 'mesure faite')
    E("() => startPlacing('P')")
    t.ok(E(KEEP) and E("() => placing === 'P'"), 'pose du PTU lancée : la mesure reste')
    t.ok(not E("() => map.getContainer().classList.contains('measuring')"), 'pendant la pose, les autres points répondent au doigt')
    E("() => $('qShow').click()"); page.wait_for_timeout(200); E("() => closeShowPop()"); page.wait_for_timeout(300); E("() => resumePlacing()")
    t.ok(E("() => placing === 'P'") and E(KEEP), 'menu Affichage pendant la pose : elle reprend, mesure gardée')
    a = E("() => meas.a.lat"); E("() => meas.ma.fire('click', { latlng: meas.ma.getLatLng(), originalEvent: new MouseEvent('click') })"); page.wait_for_timeout(500)
    t.ok(abs(E("() => isv().ptu.lat") - a) < 1e-9, 'toucher un point de la mesure pose le PTU dessus')
    t.ok(E(KEEP) and 'Cap' in E(BOX), 'pose finie : mesure toujours affichée')
    E("() => $('btnUndo').click()"); page.wait_for_timeout(500); t.ok(E(KEEP), '↶ : mesure toujours là')
    E("() => $('qMeasure').click()"); page.wait_for_timeout(100); t.ok(not E("() => meas.active"), '📏 efface la mesure')
    E("() => $('qMeasure').click()"); E(TAP, [.002, .002]); E("() => startPlacing('P')")
    t.ok(E(BOX) == '', 'mesure inachevée : sa consigne est cachée pendant la pose'); E("() => cancelPlacing()"); t.ok('2e' in E(BOX), 'puis elle revient')
    E("() => { const z = clone(current); z.id = 'zautre'; z.name = 'Autre'; zones.push(z); loadZone('zautre'); }"); page.wait_for_timeout(500)
    t.ok(not E("() => meas.active"), 'autre lieu : mesure effacée')
r, e = run(fn, vp=(393, 852), mobile=True)
def paysage(page):
    page.evaluate("() => { closeSheet(); fitFigure(); }")
    R = page.evaluate("() => freeRects()"); t.ok(any(q['t'] < 20 for q in R), 'téléphone couché : la bande du haut est proposée au cadrage')
    t.ok(page.evaluate("() => { const A = freeRect(); return freeRects().every(R => A.tops.every(q => q.right <= R.l || q.left >= R.r || q.bottom <= R.t)); }"), 'aucune zone libre ne passe sous un bouton du haut')
r, e2 = run(paysage, vp=(844, 390), mobile=True); t.end(e + e2)
