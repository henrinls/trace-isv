from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok && sol.elev0 > 100', timeout=8000)
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk')
    page.evaluate("() => { closeSheet(); isv().capManual = 290; solKey = null; persist(); redraw(); }"); page.wait_for_timeout(400); page.wait_for_function("() => !!aipNow()", timeout=15000); page.wait_for_timeout(300)
    # plus de comptage jusqu'au sol, bords = couloir du relief
    r = page.evaluate("""() => { const C = relCorr(sol, isv()), { Q } = aipSamples(sol, isv(), C), tr = Q.filter(p => p.part === 'trace'), ax = tr.filter(p => p.ln === 't0'), ed = tr.filter(p => p.ln === 't1'), up = +prm.aipUp;
      const mid = ed[Math.floor(ed.length / 3)], a0 = C.at(mid.s), d = Calc.dist(a0, mid);
      return { n: Q.length, allFinite: Q.every(p => isFinite(p.zb) && p.zb === p.zn), band: ax.slice(5, -5).every(p => Math.abs((p.zt - p.zb) - up) < 1 || p.zt === sol.altRel), lg: Q.filter(p => p.part === 'vec').every(p => Math.abs(p.zb - (sol.elev0 + sol.hOpen)) < 1 && p.zt === sol.altRel), w: Math.round(C.w(mid.s)), d: Math.round(d), wTop: Math.round(C.w(0)), nEdge: ed.length, nAx: ax.length, side: 'aipSide' in prm, inp: !!document.getElementById('p_aipSide') }; }"""); print(r)
    t.ok(r['allFinite'] and r['band'] and r['lg'], 'volume : de la trace à la trace + marge (largage : de l\'ouverture à l\'altitude de largage), plus rien jusqu\'au sol')
    t.ok(abs(r['w'] - r['d']) <= 2 and r['wTop'] > 600 and r['nEdge'] < r['nAx'], f"bords de la trace = couloir du contrôle du relief ({r['d']} m à cet endroit, {r['wTop']} m en haut, fermé au PTU)")
    t.ok(not r['side'] and not r['inp'], 'Param : plus de « marge de chaque côté »')
    a = page.evaluate("() => { const r = aipNow(); return { need: r.need.map(z => [z.id, z.cur, z.where]), fam: r.fam.length, famW: r.fam.map(z => z.where), holes: r.holes.map(h => h.txt), lines: r.lines.map(l => l.nom), famOut: r.famOut, nFam: r.nFam }; }"); print(json.dumps(a, ensure_ascii=False))
    t.ok(not a['holes'] and a['nFam'] > 3000 and len(a['need']) == 2 and a['fam'] >= 3, 'à faire activer : la trace affichée seulement ; les zones des autres traces à part, pour la carte')
    t.ok(all('caps para' in w or 'largage ailleurs' in w or 'toutes les traces' in w for w in a['famW']), 'zone des autres traces : dit pour quels caps para')
    # le croisement de toutes les traces ne dépend pas de la place du vecteur
    k = page.evaluate("""async () => { const W = ms => new Promise(r => setTimeout(r, ms)); window._f0 = aipFam; const ids0 = aipNow().need.map(z => z.id).sort().join();
      isv().capManual = 300; solKey = null; draw(); const t0 = performance.now(); while (!aipNow() && performance.now() - t0 < 4000) await W(20); const same = window._f0 === aipFam, ids1 = aipNow().need.map(z => z.id).sort().join();
      isv().capManual = 290; solKey = null; draw(); const t1 = performance.now(); while (!aipNow() && performance.now() - t1 < 4000) await W(20); await W(150); return { same, ids0, ids1 }; }"""); print(k)
    t.ok(k['same'] and k['ids0'] == k['ids1'], 'cap para changé : mêmes zones à faire activer, les autres traces ne sont pas recroisées')
    # cap 225 : trace hors zone, sans « sous l'ISV »
    page.evaluate("() => { isv().capManual = 225; solKey = null; draw(); }"); page.wait_for_function("() => !!aipNow()", timeout=8000); page.wait_for_timeout(200)
    b = page.evaluate("() => { const r = aipNow(); return { holes: r.holes.map(h => [h.nom, h.txt]), lines: r.lines.map(l => l.nom), cut: r.cut.filter(q => q.hole.length).every(q => q.hole.every(h => h[0] >= q.zt - (+prm.aipUp) - 2)) && r.cut.some(q => q.hole.length) }; }"); print(json.dumps(b, ensure_ascii=False))
    t.ok(b['holes'] and all(h[0] for h in b['holes']) and all(b['lines']) and b['cut'], 'cap 225 : rouge sur la trace affichée seulement à sa hauteur (plus de pointillé « en dessous »)')
    h = (page.evaluate("() => { openSheet('isv'); aipFill(); return $('aipBox').innerText; }")); page.evaluate("() => closeSheet()")
    t.ok('Trace affichée hors de toute zone activable' in h and 'Sous l\'ISV' not in h, 'Prépa ISV : « trace affichée hors de toute zone », plus de rubrique « sous l\'ISV »')
    page.evaluate("() => { isv().capManual = 290; solKey = null; draw(); }"); page.wait_for_function("() => !!aipNow()", timeout=8000)
    # zones de posé alternatives : une couverte du sol à la trace (dans la R 201 C1), une hors zone
    z = page.evaluate("() => { const Z = zmtOf(), T = sol.trace, m = T[Math.floor(T.length * 0.7)]; return { z: Z, m: { lat: m.lat, lng: m.lng }, e0: sol.elev0 }; }")
    page.evaluate("""(z) => { const I = isv(); I.points.push({ id: 'qIN', kind: 'alt', name: 'DEDANS', lat: z.m.lat + 0.004, lng: z.m.lng, color: '#ff2020', elev: 260 });
      I.points.push({ id: 'qOUT', kind: 'alt', name: 'DEHORS', lat: z.z.lat + 0.02, lng: z.z.lng + 0.75, color: '#ff2020', elev: 310 }); persist(); redraw(); }""", z)
    page.wait_for_timeout(300); page.wait_for_function("() => !!aipNow()", timeout=8000); page.wait_for_timeout(300)
    page.evaluate("() => { map.setZoom(9, { animate: false }); redraw(); }"); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => document.querySelectorAll('.aipalt').length") == 0, 'v0.94.21 : carte dézoomée (zoom 9 < 11) : texte « hors zone » masqué')
    page.evaluate("() => { const q = isv().points.find(x => x.id === 'qOUT'); map.setView([q.lat, q.lng], 12, { animate: false }); redraw(); }"); page.wait_for_timeout(400)
    al = page.evaluate("() => ({ alts: aipNow().alts, p: isv().points.filter(q => q.kind === 'alt').map(q => [q.id, pointLabel(q)]), dom: [...document.querySelectorAll('.aipalt span')].map(e => { const c = getComputedStyle(e); return { t: e.textContent, color: c.color, bg: c.backgroundColor, sh: c.textShadow !== 'none' }; }), nr: Math.round(Calc.nearestOn(sol.trace, isv().points.find(q => q.id === 'qOUT')).h) })"); print(json.dumps(al, ensure_ascii=False))
    out = [x for x in al['alts'] if x['id'] == 'qOUT']
    t.ok(len(out) == 1 and not [x for x in al['alts'] if x['id'] == 'qIN'], 'zone de posé dans la R 201 C1 (SFC) : rien ; zone de posé hors des zones : signalée')
    import re
    m = re.match(r'hors zone de (-?[\d\s\u202f\u00a0]+) à ([\d\s\u202f\u00a0]+) m$', out[0]['txt']) if out else None; print(out, m)
    num = lambda x: int(re.sub(r'\D', '', x)) * (-1 if x.strip().startswith('-') else 1)
    t.ok(m and abs(num(m.group(1)) - 60) <= 3 and abs(num(m.group(2)) - al['nr']) <= 15, f"texte : du sol de la zone (lu {m and m.group(1)} m à l'alti, zone 60 m plus haut que la ZMT) à la hauteur de la trace au plus près ({al['nr']} m)")
    d = [x for x in al['dom'] if x['t'] == out[0]['txt']]
    t.ok(len(al['dom']) == 1 and d and d[0]['color'] == 'rgb(255, 140, 0)' and d[0]['bg'] in ('rgba(0, 0, 0, 0)', 'transparent'), 'carte : texte orange, sans fond, une seule étiquette')
    pos = page.evaluate("() => { const e = document.querySelector('.aipalt span').getBoundingClientRect(), q = isv().points.find(x => x.id === 'qOUT'), c = map.latLngToContainerPoint([q.lat, q.lng]), m = map.getContainer().getBoundingClientRect(); return { dx: Math.round(e.left - m.left - c.x), dy: Math.round(e.top - m.top - c.y) }; }"); print(pos)
    t.ok(0 < pos['dx'] < 40 and 0 <= pos['dy'] < 30, f"carte : juste à côté de la zone de posé ({pos['dx']} px à droite, {pos['dy']} px dessous)")
    h = page.evaluate("() => { openSheet('isv'); aipFill(); return $('aipBox').innerText; }"); page.evaluate("() => closeSheet()")
    t.ok('Zones de posé alternatives pas couvertes' in h and 'DEHORS' in h, 'Prépa ISV : la même information, en une ligne')
    page.evaluate("() => { current.show.alt = false; redraw(); }"); page.wait_for_timeout(250)
    t.ok(page.evaluate("() => document.querySelectorAll('.aipalt').length") == 0, 'zones de posé masquées dans Affichage : texte masqué aussi')
    page.evaluate("() => { current.show.alt = true; map.setView([isv().points.find(x => x.id === 'qOUT').lat, isv().points.find(x => x.id === 'qOUT').lng], 13); redraw(); }"); page.wait_for_timeout(900)
    page.add_style_tag(content='#toast{display:none!important}'); page.screenshot(path=S('t257a.png'))
    # zone de posé déplacée : recalcul
    page.evaluate("() => { const q = isv().points.find(x => x.id === 'qOUT'), Z = zmtOf(); q.lat = Z.lat + 0.01; q.lng = Z.lng + 0.01; q.elev = 255; persist(); redraw(); }"); page.wait_for_timeout(300); page.wait_for_function("() => !!aipNow()", timeout=8000)
    t.ok(page.evaluate("() => aipNow().alts.length") == 0, 'zone de posé ramenée dans la R 201 C1 : le texte disparaît')
    # PDF et Briefing toujours cohérents
    s = page.evaluate("() => { openSheet('brief'); renderBrief(); const S = briefSections().filter(s => s.title.toUpperCase() === 'ESPACE AÉRIEN'); return S.length ? S[0].rows.map(r => r[0]) : []; }"); print(s)
    t.ok(len([x for x in s if x.startswith('À faire activer')]) == 2 and any(x.startswith('Couvert par le parachutage') for x in s), 'Briefing : une ligne par zone à faire activer, plus le parachutage')
res, errs = run(fn); t.end(errs)
