from base import *
# régression rapide sans fichier AIP : rien ne change, aucune erreur ; pas à pas, onglets, coupe, GPX, annuler
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { ['params', 'zones', 'isv', 'brief'].forEach(openSheet); closeSheet(); syncSteps(); }"); page.wait_for_timeout(400)
    t.ok(page.evaluate("() => !aipKey() && !aipNow() && aipBrief().length === 0 && !briefSections().some(s => s.aip)"), 'sans fichier AIP ni ZRT : aucun calcul, pas de paragraphe')
    h = page.evaluate("() => { openSheet('isv'); return $('aipBox').innerText; }"); t.ok('Aucun fichier des zones de l\'AIP' in h and 'tape « XML »' in h, 'Prépa ISV : bulle seulement')
    labs = page.evaluate("() => { closeSheet(); showOpen = true; syncShowPop(); const l = [...document.querySelectorAll('#showPop > button span')].map(s => s.textContent); closeShowPop(); return l; }")
    t.ok('Zones de l\'AIP à activer' not in labs and 'Cercle PTU' in labs and 'ZDR (descente rapide)' in labs, 'Affichage : pas d\'interrupteur AIP sans fichier ; Cercle PTU présent')
    page.evaluate("() => { openCut(); }"); page.wait_for_timeout(2000); t.ok(page.evaluate("() => !!cutData"), 'coupe'); page.evaluate("() => closeCut()")
    n = page.evaluate("() => gpxItems().length"); t.ok(n > 10, f'liste du GPX ({n} éléments)')
    page.evaluate("() => { window.dispatchEvent(new PointerEvent('pointerdown')); /* v0.96.0 : une action = un geste */ const I = isv(); I.hPtu = 400; changed(); }"); page.wait_for_timeout(600); page.evaluate("() => { Undo.undo(); }"); page.wait_for_timeout(600)
    t.ok(page.evaluate("() => isv().hPtu") == 300, 'annuler marche toujours')
    px = page.evaluate("async () => { const { canvas } = await renderPdfCanvas({ W: 800, H: 1000, u: 1.5 }); return canvas.width; }"); t.ok(px == 800, 'carte du PDF')
    t.ok(page.evaluate("() => { let n = 0; fig.eachLayer(l => { if (l instanceof L.Circle && l.options.dashArray === '3 6') n++; }); return n; }") == 1, 'cercle PTU dessiné sur la zone d\'Henri (ancienne zone : interrupteur allumé par défaut)')
r, errs = run(fn, zone=D('20261210_Solenzara.json')); t.end(errs)
