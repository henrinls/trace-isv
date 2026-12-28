# v0.96.1 (revue du 28/12/2026) : un essai par bug corrigé (vents de l'export, coordonnées, voiles, prévision, hors-ligne, coupe, PTU partagé, SUP AIP, PDF).
import wxgen
from base import *
t = T()
def fn(page):
    E, w = page.evaluate, page.wait_for_timeout
    def ck(n, js, f, wait=0):
        try: r = E(js)
        except Exception as e: r = 'EXC ' + str(e)[:200]
        try: o = bool(f(r))
        except Exception: o = False
        t.ok(o, n + ('' if o else f' · {str(r)[:300]}'))
        if wait: w(wait)
    # 3 coordonnées
    ck('coordonnées', """() => ["43°18'30\\" N 0°25'10\\" O", "43°18'30'' N 0°25'10'' O", "43 18 30 N 0 25 10 O", "N43°18.5' W000°25.1667'", "43.308333° N, 0.419444° W", "43.308333, -0.419444", "43°18'30\\"N 0°25'10\\"O 12", "43°75' N 0°25' O", "Pau"].map(x => { const p = parseCoords(x); return p && [p.lat.toFixed(4), p.lng.toFixed(4)].join(' '); })""",
       lambda r: r == ['43.3083 -0.4194'] * 6 + [None] * 3)
    # 2 vents de l'export : première équipe changée, copie d'une équipe liée
    ck('première équipe changée : vents de l\'export gardés', """() => { const L = passLead(isv()), T = passTeams(L), s = passSnap(L); passSetLead(T[2], L); const a = [!!T[2].wxf, !!L.wxf, !!wxFrozen(current.when.slice(0, 10))]; passRestore(s); compute(); return a.concat(!!L.wxf, !!T[2].wxf); }""", lambda r: r == [True, False, True, True, False])
    # 10 hauteur du PTU d'une équipe qui partage celui d'une autre
    ck('hauteur du PTU partagé', """() => { const X = current.isvs.find(i => i.zsrc), R = zRoot(X); current.cur = X.id; solKey = null; fillInputs(); draw(); const h0 = R.hPtu, f = $('i_hPtu'), h1 = h0 + 150; f.value = String(h1); f.dispatchEvent(new Event('change')); const r = [X.hPtu === h1, R.hPtu === h1]; f.value = String(h0); f.dispatchEvent(new Event('change')); return r; }""", lambda r: r == [True, True], 300)
    # 9 coupe ouverte puis trace changée
    E("() => { current.cur = current.isvs[0].id; solKey = null; draw(); openCut(); }"); w(1200)
    a = E("() => cutData && cutData.line[0].h"); E("() => { isv().tFall = (+sol.tFall || +isv().tFall || 4) + 12; isv().keepH = false; changed(); }"); w(1800)
    ck('coupe refaite quand la trace change', "() => [!!cutData, cutData && Math.round(cutData.line[0].h), sol.ok && Math.round(sol.trace[0].h)]", lambda r: r[0] and r[1] == r[2] and abs(r[1] - a) > 100)
    E("() => { isv().ptuSave = isv().ptu; isv().ptu = null; solKey = null; draw(); }"); w(400)
    ck('coupe fermée quand il n\'y a plus de trace', "() => { const r = $('cutBox').classList.contains('hidden'); isv().ptu = isv().ptuSave; delete isv().ptuSave; solKey = null; draw(); return r; }", lambda r: r, 300)
    # 1 SUP AIP corrigé
    ck('SUP AIP : plafond changé, analyse refaite', """() => { const p = sol.trace[0], q = [[p.lat - .1, p.lng - .1], [p.lat - .1, p.lng + .1], [p.lat + .1, p.lng + .1], [p.lat + .1, p.lng - .1]]; current.zrt.push({ id: 'zt', name: 'ESSAI', kind: 'zrt', show: true, sup: { num: '1/26' }, lines: [{ n: 'ZRT', kd: 'zrt', c: 1, lo: 'SFC', hi: 'FL100', p: q }] });
      const a = aipKey(); current.zrt[current.zrt.length - 1].lines[0].hi = 'FL300'; const b = aipKey(); current.zrt.pop(); return [!!a, a !== b]; }""", lambda r: r == [True, True])
    # 4 voile inconnue
    ck('voile inconnue annoncée', """async () => { const o = { app: 'trace-isv', isvs: [JSON.parse(JSON.stringify(current.isvs[2]))] }; delete o.isvs[0].link; o.isvs[0].team[0].canopy = 'inconnue'; o.isvs[0].team[0].name = 'Para X'; const n = current.isvs.length; impIsvData(o); await new Promise(r => setTimeout(r, 300));
      const r = [current.isvs.length > n, !$('chDlg').classList.contains('hidden') && /Voile inconnue.*Para X/.test($('chText').textContent)]; $('chDlg').querySelectorAll('button').forEach(b => b.click()); return r; }""", lambda r: r == [True, True], 200)
    # 11 altitude d'un point déplacé
    xy = E("""() => { const I = isv(), q0 = sol.trace[Math.floor(sol.trace.length / 2)], q = { lat: q0.lat + 0.02, lng: q0.lng + 0.02 }; I.points.push({ id: 'pt1', kind: 'free', name: 'X', lat: q.lat, lng: q.lng, color: '#ffffff', elev: 999 }); layMigrate(I, current); persist(); map.setView([q.lat, q.lng], 14, { animate: false }); draw(); if (!mk.pt_pt1) return null;
      window.__la = q.lat; const r = mk.pt_pt1._icon.getBoundingClientRect(); window.pointElev = () => {}; return [r.x + r.width / 2, r.y + r.height / 2]; }""")
    if xy:
        page.mouse.move(*xy); page.mouse.down(); w(650); page.mouse.move(xy[0] + 30, xy[1] + 30, steps=4); page.mouse.move(xy[0] + 60, xy[1] + 60, steps=4); w(100); page.mouse.up(); w(100)
    ck('point déplacé : ancienne altitude pas enregistrée', """() => { const z = zones.find(z => z.id === current.id), p = z.isvs.find(i => i.id === isv().id).points.find(p => p.id === 'pt1'); return [Math.abs(p.lat - window.__la) > 1e-4, p.elev]; }""", lambda r: bool(xy) and r[0] and r[1] != 999)
    E("() => fitFigure()")
    # 5 prévision : jour changé pendant un téléchargement ; réseau figé
    E("""() => { delete passLead(isv()).wxf; window.__req = []; const f0 = window.fetch; window.fetch = async (u, o) => { u = String(u && u.url || u); if (/open-meteo/.test(u) && /start_date/.test(u)) { __req.push(/start_date=([\\d-]+)/.exec(u)[1]); await new Promise(r => setTimeout(r, 700)); } return f0(u, o); }; }""")
    ck('jour changé pendant le téléchargement : la bonne prévision arrive', """async () => { const D = i => new Date(Date.now() + i * 864e5).toLocaleDateString('sv') + 'T12:00'; setWhen(D(1)); await new Promise(r => setTimeout(r, 150)); setWhen(D(2)); await new Promise(r => setTimeout(r, 2600)); return [!!wxCached(current.id, D(2).slice(0, 10)), !!wxBusy, wxWaitNow()]; }""", lambda r: r == [True, False, False])
    # 6 et 7 fichier météo sans cette heure ; prévision d'un autre endroit
    ck('fichier météo sans cette heure : vents d\'Internet', """() => { const d = current.when.slice(0, 10), net = wxCached(current.id, d), rec = { src: 'grib', date: d, exact: [], fetched: 1, run: Date.now(), model: 'Essai (fichier)', time: [], G: [], net }; return [!!fieldOf(rec, current.when), typeof wxNetOnly === 'function' && /Internet|n'a pas cette heure/.test(wxLabel(rec))]; }""", lambda r: r == [True, True])
    ck('prévision gardée d\'un autre endroit : annoncée', """() => { const d = current.when.slice(0, 10), a = ZF.wxCoverWarn(), rec = wxCached(current.id, d), c = rec.center; const b = c.lat; c.lat += 5; const w = ZF.wxCoverWarn(); c.lat = b; return [a, w]; }""", lambda r: r[0] == '' and 'hors de la zone' in r[1])
    # 8 hors-ligne d'un lieu
    ck('hors-ligne : ZMT des ISV du lieu', """async () => { current.net = { bg: true, alt: true, wx: true }; persist(); prm.offKm = 5; downloadOffline(current.id); await new Promise(r => setTimeout(r, 400)); const d = [...document.querySelectorAll('.dlg,#dialog,#dlg')].map(e => e.textContent).join(' ') + document.body.innerText; const r = [/Tout télécharger pour/.test(d), typeof lieuZmts === 'function' && lieuZmts(current).length]; [...document.querySelectorAll('button')].filter(b => /^Annuler$/.test(b.textContent) && b.offsetParent).forEach(b => b.click()); return r; }""", lambda r: r[0] and r[1] >= 1, 200)
    # PDF : ISV changée pendant la préparation
    E("() => { window.__f = Fonds.paintPdf; Fonds.paintPdf = async (...a) => { await new Promise(r => setTimeout(r, 900)); return __f(...a); }; $('btnPdf').click(); setTimeout(() => openIsv(current.isvs.find(i => i.id !== current.cur && !i.link).id), 500); }")
    w(1500); page.wait_for_function("() => !$('btnPdf').disabled", timeout=20000)
    ck('PDF : ISV changée pendant la préparation', "() => [$('btnPdf').disabled, $('toast').textContent]", lambda r: not r[0] and 'abandonné' in r[1])
    ck('↶ : liste des ISV à jour', "() => typeof renderZones === 'function' && !!Undo", lambda r: r)
wxgen.CFG = {'dir': 305, 'vmax': 30}
r, e = run(fn, zone=D('20261226_Solenzara_passage_3_equipes.json'), vp=(393, 760), mobile=True, relief=True, scale=1); t.end(e)
