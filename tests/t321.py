# v0.96.0 (règle d'Henri, 27/12/2026) : ↶ ↷ = la toute dernière petite action, y compris dans un travail en cours : tracé point par point, pose ouverte,
# zone délicate, Déformer, mesure, champ tapé ; ce que l'appli fait d'elle-même (altitude reçue, lignes électriques allumées d'office) ne compte pas.
from base import *
t = T()
def fn(page):
    page.set_default_timeout(5000)
    E, w = page.evaluate, page.wait_for_timeout
    def tap(x, y): page.touchscreen.tap(x, y); w(420)
    def B(i): page.tap('#' + i); w(250)
    def U(): page.tap('#btnUndo'); w(350)
    def R(): page.tap('#btnRedo'); w(350)
    n = lambda: E("() => Undo.size()"); J = lambda: E("() => JSON.stringify(undoMode())"); ban = lambda: E("() => $('banner').classList.contains('hidden') ? '' : $('banner').textContent")
    E("() => { closeSheet(); const z = zmtOf(isv()); map.setView([z.lat + .05, z.lng + .05], 15, { animate: false }); }"); w(500)
    E("() => { ['stepBar', 'stepInfo', 'sumWarn', 'relWarn'].forEach(i => { $(i).style.display = 'none'; }); }")
    # --- mesure
    n0 = n(); B('qMeasure'); t.ok(n() == n0 + 1, 'mesure ouverte : une action'); tap(200, 340); tap(300, 420); m2 = J(); t.ok(E("() => !!meas.a && !!meas.b") and n() == n0 + 3, 'deux points de mesure : deux actions')
    U(); t.ok(E("() => !!meas.a && !meas.b && measLayer.getLayers().length === 1"), '↶ : 2e point retiré, le 1er reste'); R(); t.ok(J() == m2 and E("() => measLayer.getLayers().length === 5"), '↷ : 2e point revenu')
    B('qMeasure'); t.ok(not E("() => meas.active"), '📏 efface la mesure'); U(); t.ok(J() == m2, '↶ : la mesure effacée revient')
    U(); U(); t.ok(E("() => meas.active && !meas.a"), '↶ ↶ : on attend de nouveau le 1er point'); U(); t.ok(not E("() => meas.active") and n() == n0, '↶ : mesure fermée, rien d\'autre')
    # --- tracé d'une zone
    def forme():
        B('qPoint'); B('ptShape'); B('shPoly')
    forme(); t.ok(n() == n0 + 1 and E("() => placing.kind") == 'shape', 'tracé ouvert')
    for p in ((180, 340), (300, 340), (300, 460), (180, 460)): tap(*p)
    t.ok(E("() => placing.pts.length") == 4 and n() == n0 + 5, 'quatre points : quatre actions'); U(); t.ok(E("() => placing.pts.length") == 3 and '3 points' in ban(), '↶ : le dernier point seulement, le tracé continue')
    U(); U(); t.ok(E("() => placing.pts.length") == 1, '↶ ↶ : un point'); R(); R(); R(); t.ok(E("() => placing.pts.length") == 4, '↷ : les quatre points')
    page.tap('#banner .bdone'); w(300); page.fill('#dlgInput', 'champ'); page.tap('#dlgOk'); w(500); s0 = E("() => isv().shapes.length"); t.ok(E("() => isv().shapes.slice(-1)[0].name") == 'CHAMP' and n() == n0 + 6, 'forme nommée : une seule action')
    U(); t.ok(E("() => isv().shapes.length") == s0 - 1 and E("() => placing && placing.pts.length") == 4, '↶ : forme retirée, tracé de nouveau ouvert'); R(); t.ok(E("() => isv().shapes.length") == s0 and not E("() => placing"), '↷ : forme remise')
    # --- déformer
    E("() => { const f = isv().shapes.slice(-1)[0]; selShape(f).menu()[1].fn(); }"); w(300); t.ok(E("() => placing.kind") == 'shapeEdit', 'Déformer ouvert'); k = n()
    c = E("() => { const r = mk.sh_v0.getElement().getBoundingClientRect(); return [r.left + 13, r.top + 13]; }"); cdp = page.context.new_cdp_session(page)
    def drag(c, dx, dy):
        T1 = lambda k, x=None, y=None: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if x is None else [{'x': x, 'y': y}]})
        T1('touchStart', *c); w(650); T1('touchMove', c[0] + dx / 2, c[1] + dy / 2); w(60); T1('touchMove', c[0] + dx, c[1] + dy); w(60); T1('touchEnd'); w(500)
    P0 = E("() => JSON.stringify(isv().shapes.slice(-1)[0].pts)"); drag(c, 30, 30); P1 = E("() => JSON.stringify(isv().shapes.slice(-1)[0].pts)"); t.ok(P0 != P1 and n() == k + 1, 'poignée glissée : une action')
    U(); t.ok(E("() => JSON.stringify(isv().shapes.slice(-1)[0].pts)") == P0 and E("() => placing && placing.kind") == 'shapeEdit' and 'Déformer' in ban(), '↶ : poignée remise, toujours en mode Déformer')
    page.tap('#banner .bdone'); w(400); t.ok(not E("() => placing"), '✓ Fini')
    # --- pose ouverte puis fermée, point libre avec altitude reçue ensuite
    k = n(); B('qPoint'); B('ptFree'); t.ok(n() == k + 1, 'pose ouverte : une action'); page.tap('#banner .bcancel'); w(300); t.ok(n() == k, 'fermée sans rien poser : aucune trace')
    np = E("() => isv().points.length"); B('qPoint'); B('ptFree'); tap(240, 400); page.fill('#dlgInput', 'pont'); page.tap('#dlgOk'); w(1500)
    t.ok(E("() => isv().points.length") == np + 1 and E("() => isv().points.slice(-1)[0].elev") == 250 and n() == k + 2, 'point posé, altitude reçue : une seule action')
    U(); t.ok(E("() => isv().points.length") == np and 'point libre' in ban(), '↶ : le point part, la pose est de nouveau ouverte'); U(); t.ok(not E("() => placing") and n() == k, '↶ : pose fermée, action d\'avant intacte')
    # --- zone alternative : lignes électriques allumées d'office
    B('qPoint'); B('ptAlt'); w(500); t.ok(n() == k + 1 and E("() => !!current.show.pwTmp") , 'lignes allumées d\'office : pas une action de plus'); page.tap('#banner .bcancel'); w(500); t.ok(n() == k and not E("() => current.show.power"), 'pose fermée : lignes éteintes, aucune trace')
    # --- zone délicate
    E("() => { const q = sol.trace[Math.floor(sol.trace.length / 2)]; map.setView(LL(q), 13, { animate: false }); }"); w(500); B('qPoint'); B('ptZd'); k = n(); np = E("() => isv().points.length"); tap(196, 426)
    t.ok(E("() => placing && placing.stage") == 'fin' and E("() => isv().points.length") == np + 1, 'zone délicate : début posé'); w(600); t.ok(n() == k + 1, 'début : une action'); U(); t.ok(E("() => placing && placing.stage") == 'deb' and E("() => isv().points.length") == np, '↶ : on attend de nouveau le début')
    U(); t.ok(not E("() => placing"), '↶ : pose fermée')
    # --- interrupteur, deux appuis rapides, champ
    k = n(); B('qShow'); SH = "() => JSON.stringify(undoNorm('show', current.show))"; c0 = E(SH); E("() => { [...document.querySelectorAll('#showPop > button')].find(b => /Cercle PTU/.test(b.textContent)).id = 'tstPtu'; }"); page.tap('#tstPtu'); w(60); E("() => { [...document.querySelectorAll('#showPop > button')].find(b => /Cercle PTU/.test(b.textContent)).id = 'tstPtu'; }"); page.tap('#tstPtu'); w(300)
    t.ok(n() == k + 2, 'deux appuis rapprochés : deux actions'); E("() => closeShowPop()"); w(200); U(); t.ok(E(SH) != c0, '↶ : un seul des deux'); U(); t.ok(E(SH) == c0, '↶ : l\'autre')
    E("() => openSheet('isv')"); w(300); k = n(); h0 = E("() => isv().hPtu"); f = 'i_hPtu'
    E("i => { let e = $(i); while (e && e.id !== 'sheet') { e.classList.remove('hidden'); if (getComputedStyle(e).display === 'none') e.style.display = 'block'; e = e.parentElement; } }", f); page.click('#' + f); page.fill('#' + f, ''); page.type('#' + f, '450', delay=500); E("i => $(i).blur()", f); w(500)
    t.ok(E("() => isv().hPtu") == 450 and n() == k + 1, 'champ tapé lentement : une action'); E("() => closeSheet()"); w(200); U(); t.ok(E("() => isv().hPtu") == h0, '↶ : ancienne valeur')
    # --- attente « Déplacer » et point des vents
    np = J(); k = n(); E("() => { window._x = 0; LPMove.pick('', () => { _x = 1; }); }"); w(100); U(); tap(240, 400); t.ok(E("() => !LPMove.active && _x === 0") and n() == k, '↶ pendant « Déplacer » : arrête l\'attente, rien d\'autre')
    B('qWinds'); w(300); E("() => $('t_pick').click()"); w(200); U(); t.ok(not E("() => WindPick.isActive()") and n() == k, '↶ pendant le choix du point des vents : arrête le choix, rien d\'autre')
r, e = run(fn, vp=(393, 852), mobile=True, zone=D('20261210_Solenzara.json')); t.end(e)
