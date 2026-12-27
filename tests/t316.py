# v0.94.39 : la consigne d'un mode qui se sert du bandeau sans passer par placing (point des vents, calage d'une photo) reste affichée au zoom,
# et l'appli ne se recharge pas après une mise à jour tant qu'une fenêtre ou un travail est en cours (busyNow).
import io
from PIL import Image
from base import *
t = T(); BAN = "() => $('banner').classList.contains('hidden') ? '' : $('banner').textContent"
def zoom(page): page.evaluate("() => map.setZoom(map.getZoom() - 1, { animate: false })"); page.wait_for_timeout(400)
def busy(page): return page.evaluate("() => busyNow()")
def fn(page):
    page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    t.ok('Trace sans vent' in page.evaluate(BAN), 'au repos : alerte de calcul dans le bandeau')
    t.ok(busy(page) is False, 'au repos : rechargement permis')
    page.evaluate("() => $('t_pick').click()"); zoom(page)
    t.ok('où tu veux les vents' in page.evaluate(BAN), 'point des vents : consigne gardée après un zoom')
    t.ok(busy(page), 'point des vents : pas de rechargement')
    page.evaluate("() => $('banner').querySelector('.bcancel').click()"); page.wait_for_timeout(200); page.evaluate("() => $('t_close').click()"); zoom(page)
    t.ok('Trace sans vent' in page.evaluate(BAN), "point des vents annulé : l'alerte de calcul revient")
    f = io.BytesIO(); Image.new('RGB', (200, 150), (90, 140, 90)).save(f, 'PNG')
    fid = page.evaluate("() => [...document.querySelectorAll('input[type=file]')].find(e => /image/.test(e.accept)).id")
    page.set_input_files('#' + fid, {'name': 'photo.png', 'mimeType': 'image/png', 'buffer': f.getvalue()}); page.wait_for_timeout(600)
    t.ok(busy(page), 'calage de photo, photo affichée : pas de rechargement')
    page.evaluate("() => { const b = $('calScroll'), r = b.getBoundingClientRect(); ['pointerdown', 'pointerup'].forEach(k => b.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))); }"); page.wait_for_timeout(150); page.evaluate("() => $('calNext').click()"); page.wait_for_timeout(400); zoom(page)
    t.ok('point 1 sur la carte' in page.evaluate(BAN), 'calage de photo : consigne gardée après un zoom')
    t.ok(busy(page), 'calage de photo, point attendu sur la carte : pas de rechargement')
    page.evaluate("() => $('banner').querySelector('.bcancel') && $('banner').querySelector('.bcancel').click()")
    for w in ['nzDlg', 'chDlg', 'expDlg', 'ptEdit', 'zfDlg']:
        page.evaluate("i => $(i).classList.remove('hidden')", w); a = busy(page); page.evaluate("i => $(i).classList.add('hidden')", w)
        t.ok(a and not busy(page), f'#{w} : pas de rechargement tant que la fenêtre est ouverte')
r, e = run(fn, vp=(393, 852), mobile=True); t.end(e)
