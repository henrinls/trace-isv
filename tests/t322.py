# v0.96.0 : ↶ sur ce qui sort de l'état du lieu : photo ou fichier retiré (données gardées, effacées à l'ouverture suivante), lieu fermé renommé,
# première ZMT d'un lieu, voile supprimée utilisée ailleurs, corrections pendant la vérification d'un SUP AIP.
from base import *
t = T()
def fn(page):
    page.set_default_timeout(5000); E, w = page.evaluate, page.wait_for_timeout
    U = lambda: (E("() => { $('btnUndo').click(); }"), w(400)); R = lambda: (E("() => { $('btnRedo').click(); }"), w(400)); n = lambda: E("() => Undo.size()")
    G = lambda js: (E("() => window.dispatchEvent(new PointerEvent('pointerdown'))"), E(js), w(300)); ok = lambda: (page.tap('#dlgOk'), w(500))
    E("() => closeSheet()"); w(300)
    # --- première ZMT : lieu pas encore enregistré
    E("() => { zones.length = 0; current = newZone({ lat: 46.6, lng: 2.4 }); resetMarkers(); persist(); draw(); }"); w(300)
    G("() => { map.setView([44.5, 1.7], 13, { animate: false }); startPlacing('Z'); }"); w(200); G("() => { map.fire('click', { latlng: L.latLng(44.5, 1.7) }); }"); w(1200)
    zid = E("() => current.id"); t.ok(bool(zid) and E("() => !!zmtOf(isv())") and n() >= 1, 'première ZMT posée, ↶ possible')
    for _ in range(4):
        if E("() => !!zmtOf(isv())"): U()
    t.ok(not E("() => !!zmtOf(isv())") and E("() => current.id") == zid and E("() => zones.length") == 1, '↶ : ZMT retirée, le lieu reste (un seul)')
    for _ in range(4):
        if not E("() => !!zmtOf(isv())"): R()
    t.ok(E("() => !!zmtOf(isv())") and E("() => zones.length") == 1, '↷ : ZMT revenue'); E("() => { placing = null; placeBanner(); }"); w(100)
    # --- autre lieu fermé renommé
    E("() => { const z = clone(current); z.id = 'zb'; z.name = 'Bis'; z.isvs.forEach(i => { i.id = 'ib'; }); zones.push(z); store.set('isv.zones', zones); }"); k = n()
    G("() => { lieuDo('zb', 'ren'); }"); page.fill('#dlgInput', 'Ter'); ok(); B = "() => zones.find(z => z.id === 'zb').name"; t.ok(E(B) == 'Ter' and n() == k + 1, 'lieu fermé renommé : une action'); U(); t.ok(E(B) == 'Bis', '↶ : ancien nom'); R(); t.ok(E(B) == 'Ter', '↷ : nouveau nom')
    # --- voile utilisée dans un autre lieu
    E("() => { prm.canopies.push(Object.assign(clone(prm.canopies[0]), { id: 'cx', name: 'X', mes: [] })); saveProfile(); zones.find(z => z.id === 'zb').isvs[0].team[0].canopy = 'cx'; renderCans(); }"); w(500); C = "() => zones.find(z => z.id === 'zb').isvs[0].team[0].canopy"; nc = E("() => prm.canopies.length")
    G("() => { [...document.querySelectorAll('.cdel')].pop().click(); }"); ok(); t.ok(E("() => prm.canopies.length") == nc - 1 and E(C) != 'cx', 'voile supprimée partout'); U(); t.ok(E("() => prm.canopies.length") == nc and E(C) == 'cx', '↶ : voile revenue, le para de l\'autre lieu aussi')
    # --- fichier retiré
    E("async () => { current.files.push({ id: 'fx', type: 'bg', name: 'carte.tif', size: 10, state: 'ok', zMin: 10, zMax: 10, res: 5, bounds: { s: 44, n: 45, w: 1, e: 2 } }); await ZF.DB.set('data', 'f:fx', { a: 1 }); persist(); }"); w(500); F = "() => current.files.some(f => f.id === 'fx')"; D = "async () => !!(await ZF.DB.get('data', 'f:fx'))"
    G("() => { ZF.removeFile('fx'); }"); t.ok(not E(F) and E(D), 'fichier retiré, données gardées'); U(); t.ok(E(F) and E(D), '↶ : fichier revenu'); R(); t.ok(not E(F), '↷ : retiré')
    # --- photo supprimée
    E("async () => { const c = document.createElement('canvas'); c.width = c.height = 8; const b = await new Promise(r => c.toBlob(r)); await new Promise((res, rej) => { const q = indexedDB.open(APP_ID + '-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('img'); q.onsuccess = () => { const x = q.result.transaction('img', 'readwrite'); x.objectStore('img').put(b, 'px'); x.oncomplete = () => { q.result.close(); res(); }; }; q.onerror = rej; }); current.photos = [{ id: 'px', key: 'px', name: 'Plan', ver: 1, w: 8, h: 8, u1: 0, v1: 0, u2: 8, v2: 8, ll1: { lat: 44.5, lng: 1.7 }, ll2: { lat: 44.49, lng: 1.71 } }]; persist(); applyBg(); }"); w(500)
    H = "() => new Promise(res => { const q = indexedDB.open(APP_ID + '-photos', 1); q.onsuccess = () => { const g = q.result.transaction('img').objectStore('img').get('px'); g.onsuccess = () => { q.result.close(); res(!!g.result); }; }; })"
    E("() => { if ($('showPop').classList.contains('hidden')) $('qShow').click(); }"); w(300); bt = E("() => [...document.querySelectorAll('#bgBox button')].map(b => (b.title || '') + '|' + b.textContent)"); G("() => { const b = [...document.querySelectorAll('#bgBox button')].find(b => /upprimer|etirer/.test(b.title + b.getAttribute('aria-label'))); if (b) b.click(); }")
    if E("() => $('dialog').classList.contains('hidden')"): t.ok(False, 'bouton de suppression de la photo ' + str(bt))
    else:
        ok(); t.ok(E("() => current.photos.length") == 0 and E(H), 'photo supprimée, image gardée'); U(); t.ok(E("() => current.photos.length") == 1 and E(H), '↶ : photo revenue'); R(); t.ok(E("() => current.photos.length") == 0, '↷ : supprimée')
    E("() => closeShowPop()")
    # --- vérification d'un SUP AIP
    E("""() => { const Zn = (n, a) => ({ name: n, lo: 'SFC', hi: 'FL 65', kind: 'zrt', warn: [], pts: [[44.5 + a, 1.7], [44.52 + a, 1.7], [44.5 + a, 1.73]].map(p => ({ lat: p[0], lng: p[1] })) });
      window._v = ZF.ui.verify({ name: 'sup.pdf', buf: new ArrayBuffer(0), doc: null, parsed: { num: '1/26', title: '', from: null, to: null, unread: [], zones: [Zn('A', 0), Zn('B', .05)] } }, null).then(r => { window._r = r; }); }"""); w(500); k = n(); P = lambda: page.evaluate("() => document.querySelectorAll('.zvPts li').length")
    X = lambda a: (page.tap('#zvBar [data-a=%s]' % a), w(250)); t.ok(E("() => document.querySelector('#zvBar [data-a=undo]').disabled"), 'vérification : rien à annuler'); X('list'); page.tap('#zvList li span'); w(400); page.fill('#zvPanel input', 'ALPHA'); page.dispatch_event('#zvPanel input', 'change'); w(200)
    E("() => document.querySelectorAll('.zvPts li')[0].querySelectorAll('button')[1].click()"); w(200); t.ok(P() == 2, 'point supprimé'); X('undo'); t.ok(P() == 3 and page.input_value('#zvPanel input') == 'ALPHA', '↶ : le point revient, le nom corrigé reste'); X('undo'); t.ok(page.input_value('#zvPanel input') == 'A', '↶ : ancien nom'); X('redo'); t.ok(page.input_value('#zvPanel input') == 'ALPHA', '↷ : nom corrigé')
    page.screenshot(path=os.environ.get('CAP', '/dev/null') + '.png') if os.environ.get('CAP') else None
    E("() => document.querySelector('#zvPanel [data-a=x]').click()"); w(200); wd = E("() => [...document.querySelectorAll('#zvBar button')].every(b => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= innerWidth)"); t.ok(wd, 'barre de vérification : tout tient en largeur')
    X('ok'); w(500); t.ok(E("() => current.zrt.slice(-1)[0].lines[0].n") == 'ALPHA' and E("() => !Undo.scoped || !Undo.scoped()") and n() == k + 1, 'validé : une seule action'); U(); t.ok(E("() => !current.zrt.length"), '↶ : SUP AIP retiré')
    # --- réouverture : données retirées effacées
    page.reload(); w(2500); t.ok(not E(D) and not E(H), 'réouverture : données des fichiers retirés effacées'); t.ok(E("() => JSON.parse(localStorage.getItem('isv.filesBin')).length") == 0, 'liste vidée')
r, e = run(fn, vp=(320, 640), mobile=True); t.end(e)
