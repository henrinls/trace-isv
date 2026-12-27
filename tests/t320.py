# v0.95.0 : fonds de carte réunis dans Affichage (import, photo, fond Internet autour) ; pendant le calage d'une photo, la barre d'étape et sa
# bulle sont masquées (couché, elles couvraient presque toute la carte) ; ↶ ↷ du calage.
import io
from PIL import Image
from base import *
t = T()
def fn(page):
    page.evaluate("() => { closeSheet(); syncSteps(); }"); page.wait_for_timeout(300)
    shown = "i => { const e = $(i), r = e.getBoundingClientRect(); return r.width > 0 && getComputedStyle(e).visibility === 'visible'; }"
    t.ok(page.evaluate(shown, 'stepBar'), "au repos : barre d'étape affichée")
    page.evaluate("() => $('qShow').click()"); page.wait_for_timeout(300)
    t.ok(all(page.evaluate(shown, i) for i in ('bgZf', 'bgGeoref', 'p_bgUnder')), 'Affichage : import, photo et fond Internet autour')
    t.ok(page.evaluate("() => $('showPop').scrollWidth <= $('showPop').clientWidth"), 'Affichage : rien ne dépasse en largeur')
    page.evaluate("() => { const e = $('p_bgUnder'); e.value = 'topo'; e.dispatchEvent(new Event('change')); }")
    t.ok(page.evaluate("() => prm.bgUnder") == 'topo', 'fond Internet autour : choix rangé')
    f = io.BytesIO(); Image.new('RGB', (200, 150), (90, 140, 90)).save(f, 'PNG')
    page.set_input_files('#photoFile', {'name': 'photo.png', 'mimeType': 'image/png', 'buffer': f.getvalue()}); page.wait_for_timeout(600)
    t.ok(not page.evaluate(shown, 'showPop') and page.evaluate(shown, 'calBox'), 'photo choisie : menu refermé, calage ouvert')
    page.evaluate("() => { const b = $('calScroll'), r = b.getBoundingClientRect(); ['pointerdown', 'pointerup'].forEach(k => b.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))); }"); page.wait_for_timeout(150)
    t.ok(page.evaluate("() => !$('calNext').disabled && !$('calUndo').disabled"), 'croix posée : Valider et ↶ actifs')
    page.evaluate("() => $('calUndo').click()"); t.ok(page.evaluate("() => $('calNext').disabled && !$('calRedo').disabled"), '↶ : croix retirée')
    page.evaluate("() => $('calRedo').click()"); page.wait_for_timeout(200); page.evaluate("() => $('calNext').click()"); page.wait_for_timeout(400)
    t.ok(not page.evaluate(shown, 'stepBar') and not page.evaluate(shown, 'stepInfo'), "point attendu sur la carte : barre d'étape et bulle masquées")
    page.evaluate("() => $('banner').querySelector('.bcancel').click()"); page.wait_for_timeout(300)
    t.ok(page.evaluate(shown, 'stepBar'), "calage annulé : barre d'étape revenue")
r, e = run(fn, vp=(852, 393), mobile=True); t.end(e)
