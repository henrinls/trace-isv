from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    # ancienne zone avec le fichier AIP dans ses fichiers (avant v0.78.0) : passe au registre commun
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk'); page.wait_for_timeout(300)
    m = page.evaluate("() => { const L = store.get('isv.aipFiles', []); const f = L[0]; store.set('isv.aipFiles', []); current.files.push(f); persist(); aipShareInit(); return { reg: store.get('isv.aipFiles', []).length, inZone: current.files.filter(x => x.type === 'aip').length, zs: zones.every(z => !(z.files || []).some(x => x.type === 'aip')) }; }"); print(m)
    t.ok(m['reg'] == 1 and m['inZone'] == 0 and m['zs'], 'fichier AIP d\'une ancienne zone : rangé dans le registre commun, retiré des zones')
    # une autre zone le voit sans rien recharger
    page.set_input_files('#importZonesFile', D('20261210_Lapalisse.json')); page.wait_for_timeout(500); page.evaluate("() => loadZone('zlapa1')"); page.wait_for_timeout(1200)
    page.wait_for_function("() => sol && sol.ok && !!aipNow()", timeout=15000)
    r = page.evaluate("() => ({ zone: current.name, need: aipNow().need.map(z => z.id), pje: aipNow().pje.map(z => z.id), holes: aipNow().holes.map(h => h.txt), alts: aipNow().alts.map(a => a.id + ' ' + a.txt), files: current.files.length })"); print(r)
    t.ok(r['zone'] == 'Lapalisse' and r['need'] == ['R 137 B', 'R 137 A'] and r['files'] == 0, 'autre zone : le fichier AIP sert sans rien recharger')
    # parachutage du terrain = couverture : plus de rouge à l'arrivée
    t.ok(r['pje'] == ['Pje 433'] and not any('600 à 300' in h or 'plancher' in h for h in r['holes']), 'Lapalisse : fin de la trace sous le plancher de la R 137 A couverte par le parachutage du terrain (Pje 433), plus de rouge')
    t.ok(not any(a.startswith('qB') for a in r['alts']) and any(a.startswith('qA') for a in r['alts']), 'zone de posé près du terrain : couverte par le parachutage ; zone de posé loin : texte orange')
    # parachutage : rayon réglable
    page.evaluate("() => { prm.aipPjeNm = 0.3 / 1.852; redraw(); }"); page.wait_for_timeout(200); page.wait_for_function("() => !!aipNow()", timeout=15000)
    h2 = page.evaluate("() => aipNow().holes.map(h => h.txt)"); print(h2)
    t.ok(any('600 à' in h and ('plancher de la R 137 A' in h or 'en dessous de 3' in h) for h in h2), 'rayon du parachutage à 300 m : la fin de trace hors du cercle redevient rouge (sous le plancher de la R 137 A)')
    page.evaluate("() => { prm.aipPjeNm = 2; redraw(); }"); page.wait_for_function("() => !!aipNow()", timeout=15000)
    # Briefing, PDF (page Espace aérien et carte)
    b = page.evaluate("() => { openSheet('brief'); renderBrief(); const S = briefSections().filter(s => s.aip); return S.length ? S[0].rows.map(r => r[0] + ' = ' + r[1].replace(/<[^>]+>/g, '')) : []; }"); print(b)
    t.ok(any(x.startswith('Zone de posé INT') and 'hors zone de' in x for x in b) and any(x.startswith('Couvert par le parachutage') for x in b), 'Briefing (donc page Espace aérien du PDF) : la zone de posé non couverte et le parachutage')
    calls = page.evaluate("""async () => { closeSheet(); const C = []; const orig = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { C.push(String(t)); return orig.apply(this, arguments); };
      try { await renderPdfCanvas({ W: 1200, H: 900 }); } catch (e) { C.push('ERR ' + e.message); } CanvasRenderingContext2D.prototype.fillText = orig; return C.filter(t => /hors zone|ERR/.test(t)); }""")
    print(calls)
    t.ok(any('hors zone de' in c for c in calls), 'carte du PDF : le texte orange à côté de la zone de posé')
    # carte : zones des autres traces en pointillé (Oloron)
    page.set_input_files('#importZonesFile', D('20261210_Oloron.json')); page.wait_for_timeout(500); page.evaluate("() => { loadZone('zoloron1'); isv().capManual = 290; solKey = null; persist(); redraw(); }"); page.wait_for_timeout(800)
    page.wait_for_function("() => sol && sol.ok && !!aipNow()", timeout=15000); page.wait_for_timeout(300)
    d = page.evaluate("() => { const pj = new Set([].concat(aipNow().pje || [], aipNow().pjeFam || []).map(z => z.g[0] + ',' + z.g[1])), isPj = l => { const p = l.getLatLngs()[0][0]; return pj.has(p.lat + ',' + p.lng); }; let full = 0, dash = 0; fig.eachLayer(l => { if (l instanceof L.Polygon && l.options.color === C_AIP && !isPj(l)) { if (l.options.dashArray) dash++; else full++; } }); return { full, dash, need: aipNow().need.map(z => z.id), fam: aipNow().fam.map(z => z.id) }; }"); print(d)
    t.ok(d['need'] == ['R 201 C2', 'R 201 C1'] and d['full'] == 1 and d['dash'] >= 2, 'Oloron : à activer C2 et C1 (contour plein) ; zones des autres traces en pointillé')
    # ZDR plus comptée
    z = page.evaluate("() => { const C = relCorr(sol, isv()); return aipSamples(sol, isv(), C).Q.filter(p => p.part === 'zdr').length; }")
    t.ok(z == 0, 'ZDR plus comptée à part (elle est dans le couloir)')
    # retirer le fichier : retiré de partout
    page.evaluate("() => openSheet('isv')"); page.wait_for_timeout(300)
    li = page.evaluate("() => [...document.querySelectorAll('#zfStatus .zfSub li')].map(l => l.innerText)"); print(li)
    t.ok(any('Zones de l\'AIP' in x for x in li), 'Fichiers du lieu : le fichier commun apparaît dans la liste')
    page.evaluate("async () => { await aipRemove(aipFiles()[0].id); }"); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => aipFiles().length === 0 && aipKey() === ''"), 'fichier retiré : plus de zones de l\'AIP dans aucune zone')
res, errs = run(fn); t.end(errs)
