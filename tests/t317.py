# v0.94.40 : l'icône d'un point ne change pas pendant qu'on le glisse (l'altitude arrivée pendant le geste change son nom : setIcon remplaçait
# l'élément touché, le doigt perdait le point et la carte restait bloquée) ; calage d'une photo : la croix de la consigne annule le calage,
# la consigne survit à ↶, et changer de lieu annule le calage.
import io
from PIL import Image
from base import *
t = T(); BAN = "() => $('banner').classList.contains('hidden') ? '' : $('banner').textContent"
def fn(page):
    page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    # --- point tenu au doigt, dessin pendant le geste
    page.evaluate("""() => { const sz = map.getSize(); let c = null; /* un endroit de la carte que rien ne recouvre */
      for (let y = 200; y < sz.y - 200 && !c; y += 20) for (let x = 80; x < sz.x - 100 && !c; x += 20) { if ([[0, 0], [20, 20], [60, 80]].every(d => { const e = document.elementFromPoint(x + d[0], y + d[1]); return e && e.id === 'map' || e && e.closest('#map') && !e.closest('.leaflet-marker-icon,.leaflet-interactive,.leaflet-control'); })) c = map.containerPointToLatLng([x, y]); }
      isv().points.push({ id: 'tst', kind: 'free', name: 'PONT', color: '#fff', lat: c.lat, lng: c.lng }); draw(); }""")
    c = page.evaluate("() => { const r = mk.pt_tst.getElement().querySelector('i').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }")
    t.ok(page.evaluate("p => !!document.elementFromPoint(p[0], p[1]).closest('.crossp')", c), 'le point est bien sous le doigt')
    cdp = page.context.new_cdp_session(page)
    def touch(k, x=None, y=None): cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if x is None else [{'x': x, 'y': y}]})
    touch('touchStart', *c); page.wait_for_timeout(700)
    t.ok(page.evaluate("() => !!mk.pt_tst._lpDragging"), 'appui long : point soulevé')
    touch('touchMove', c[0] + 20, c[1] + 20); page.wait_for_timeout(50)
    page.evaluate("() => { window._ico0 = mk.pt_tst.getElement().firstElementChild; isv().points.find(p => p.id === 'tst').name = 'PONT-P12'; draw(); }")
    t.ok(page.evaluate("() => mk.pt_tst.getElement().firstElementChild === _ico0 && mk.pt_tst.getElement().classList.contains('lifting')"), "dessin pendant le geste : l'élément touché n'est pas remplacé")
    a = page.evaluate("() => mk.pt_tst.getLatLng().lat")
    touch('touchMove', c[0] + 60, c[1] + 80); page.wait_for_timeout(50)
    t.ok(page.evaluate("() => mk.pt_tst.getLatLng().lat") != a, 'le point suit encore le doigt')
    touch('touchEnd'); page.wait_for_timeout(500)
    t.ok(page.evaluate("() => !mk.pt_tst._lpDragging && map.dragging.enabled()"), 'lâché : point posé, la carte se déplace de nouveau')
    t.ok('PONT-P12' in page.evaluate("() => mk.pt_tst.getElement().textContent"), 'lâché : le nouveau nom est affiché')
    # --- calage d'une photo
    f = io.BytesIO(); Image.new('RGB', (200, 150), (90, 140, 90)).save(f, 'PNG')
    def photo():
        page.set_input_files('#photoFile', {'name': 'photo.png', 'mimeType': 'image/png', 'buffer': f.getvalue()}); page.wait_for_timeout(600)
        page.evaluate("() => { const b = $('calScroll'), r = b.getBoundingClientRect(); ['pointerdown', 'pointerup'].forEach(k => b.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))); }"); page.wait_for_timeout(150); page.evaluate("() => $('calNext').click()"); page.wait_for_timeout(400)
    box = "() => !$('calBox').classList.contains('hidden')"
    tap = "() => map.fire('click', { latlng: map.getCenter() })"
    photo(); t.ok('point 1 sur la carte' in page.evaluate(BAN), 'calage : consigne affichée')
    t.ok(page.evaluate("() => $('banner').querySelectorAll('.bcancel').length") == 1, 'calage : une seule croix')
    page.evaluate("() => $('banner').querySelector('.bcancel').click()"); page.wait_for_timeout(200)
    t.ok('point 1' not in page.evaluate(BAN), 'croix : consigne fermée')
    page.evaluate(tap); page.wait_for_timeout(200)
    t.ok(not page.evaluate(box), "croix : le calage n'attend plus l'appui suivant"); page.evaluate("() => $('calCancel').click()")
    photo(); t.ok('point 1 sur la carte' in page.evaluate(BAN), 'nouveau calage après la croix : consigne affichée')
    page.evaluate("() => { isv().points.find(p => p.id === 'tst').name = 'X'; persist(); $('btnUndo').click(); }"); page.wait_for_timeout(500)
    t.ok(page.evaluate(box) and page.evaluate("() => isv().points.find(p => p.id === 'tst').name") == 'X', '↶ pendant le calage (v0.95.0) : annule le dernier geste du calage, pas une action de l\'appli')
    page.evaluate("() => $('calRedo').click()"); page.wait_for_timeout(200); page.evaluate("() => $('calNext').click()"); page.wait_for_timeout(300)
    t.ok('point 1 sur la carte' in page.evaluate(BAN), '↷ puis Valider : consigne de nouveau là')
    page.evaluate("() => { const z = clone(current); z.id = 'zautre'; z.name = 'Autre'; zones.push(z); loadZone('zautre'); }"); page.wait_for_timeout(500)
    t.ok('point 1' not in page.evaluate(BAN), 'autre lieu ouvert : consigne fermée')
    page.evaluate(tap); page.wait_for_timeout(200)
    t.ok(not page.evaluate(box), 'autre lieu ouvert : calage annulé')
r, e = run(fn, vp=(393, 852), mobile=True); t.end(e)
