from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
bar = lambda page: page.evaluate("() => { const b = $('stepBar'); return { vis: !b.classList.contains('hidden') && !b.classList.contains('off'), h: b.querySelector('.sh') ? b.querySelector('.sh').innerText : '', btn: [...b.querySelectorAll('.sb button')].map(x => x.textContent), info: !$('stepInfo').classList.contains('hidden'), infoH: $('stepInfo').querySelector('span').innerHTML, cur: curStepId, st: stepList().map(s => s.id + ':' + stepState(s)).join(' ') }; }")
def fn(page):
    page.wait_for_function('() => sol && sol.ok && sol.elev0 > 100', timeout=8000); page.wait_for_timeout(500)
    b = bar(page); print(b)
    t.ok(b['cur'] == 'files' and 'files:todo' in b['st'], 'zone avec Internet mais sans fichier AIP : l\'étape 2 redevient « à faire »')
    t.ok('Fichiers du lieu' in b['h'] and 'il manque le fichier AIP' in b['h'], 'bandeau : « il manque le fichier AIP »')
    t.ok(b['btn'] == ['✈️ Charger le fichier AIP', 'Sans zones de l\'AIP'], 'bandeau : deux boutons, pas de « Passer »')
    t.ok(b['info'] and 'sia.aviation-civile.gouv.fr' in b['infoH'] and '« XML »' in b['infoH'] and '<a ' in b['infoH'], 'la bulle du SIA s\'ouvre toute seule, avec le lien')
    page.screenshot(path=S('p1.png'))
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    li = page.evaluate("() => [...document.querySelectorAll('#stepList li')].map(x => x.innerText.replace(/\\n/g, ' '))"); print(li[:3])
    t.ok(any('Fichiers du lieu' in x and 'il manque le fichier AIP' in x for x in li), 'liste des étapes : mention à côté de l\'étape 2')
    page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    # ✕ ferme la bulle et elle ne revient pas
    b = bar(page)
    if b['info']: page.click('#stepInfoX')
    page.evaluate("() => redraw()"); page.wait_for_timeout(400); b = bar(page)
    t.ok(not b['info'] and b['cur'] == 'files', 'bulle fermée : elle ne revient pas au dessin suivant')
    # ⓘ : explication
    page.click('#stepBar .sinfo'); page.wait_for_timeout(300)
    h = page.evaluate("() => $('sheet').classList.contains('hidden') ? '' : document.querySelector('#stepList > li[data-id=files].open .sd').innerHTML")
    t.ok('Sans zones de l' in h and 'cadre bleu' in h, 'ⓘ : Prépa ISV ouverte, étape dépliée avec l\'explication du fichier AIP (v0.91.0)')
    page.evaluate("() => closeSheet()"); page.wait_for_timeout(200)
    # « Sans zones de l'AIP »
    page.click("#stepBar .sb button:has-text('Sans zones')"); page.wait_for_timeout(400); b = bar(page); print(b)
    t.ok(page.evaluate("() => current.aipSkip === true") and 'files:done' in b['st'] and b['cur'] == 'team', '« Sans zones de l\'AIP » : étape validée, on passe à l\'équipe, plus de rappel')
    t.ok(page.evaluate("() => JSON.parse(JSON.stringify(current)).aipSkip === true"), 'le choix est gardé avec la zone')
    # étape Vecteur sans fichier et sans avoir répondu (étape 2 passée)
    page.evaluate("() => { delete current.aipSkip; stepSet('files', 'skip'); stepSet('team', 'done'); }"); page.wait_for_timeout(500); b = bar(page); print(b)
    t.ok(b['cur'] == 'vec' and 'pas de fichier AIP' in b['h'] and '✈️ Fichier AIP' in b['btn'] and 'Passer' in b['btn'] and '✓ Fait' in b['btn'], 'étape Vecteur sans fichier : rappel et bouton « ✈️ Fichier AIP »')
    page.click('#stepBar .sinfo'); page.wait_for_timeout(300); vd = page.evaluate("() => document.querySelector('#stepList > li[data-id=vec].open .sd').textContent"); page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    t.ok('aucun fichier AIP chargé' not in vd, 'v0.91.4 : plus d\'info des zones aériennes dans l\'étape Vecteur')
    # le bouton ouvre le choix de fichier
    with page.expect_file_chooser(timeout=4000) as fc: page.click("#stepBar .sb button:has-text('Fichier AIP')")
    fc.value.set_files(ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk'); page.wait_for_timeout(300)
    page.wait_for_function("() => !!aipNow()", timeout=8000); page.wait_for_timeout(500); b = bar(page); print(b)
    t.ok(b['cur'] == 'vec' and 'pas de fichier AIP' not in b['h'] and '✈️ Fichier AIP' not in b['btn'], 'fichier chargé depuis le bandeau : plus de rappel')
    page.click('#stepBar .sinfo'); page.wait_for_timeout(300); vd = page.evaluate("() => document.querySelector('#stepList > li[data-id=vec].open .sd').textContent"); page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    bt = page.evaluate("() => aipBrief().map(r => r[0] + ' ' + r[1]).join(' | ')"); t.ok('À faire activer' in bt and 'R 201 C1' in bt and 'Zones aériennes : à faire activer' not in vd, 'v0.91.4 : zones à faire activer dans le Briefing, pas dans Prépa ISV')
    # zones affichées d'office à l'étape Vecteur
    page.evaluate("() => { stepSet('vec', null); current.show.aip = false; delete current.show.aipTmp; stepSet('team', null); }"); page.wait_for_timeout(500)
    a = page.evaluate("() => ({ cur: curStepId, aip: current.show.aip, tmp: !!current.show.aipTmp })"); print(a)
    t.ok(a['cur'] == 'team' and a['aip'] is False, 'hors étape Vecteur : zones masquées si Henri les a masquées')
    page.evaluate("() => stepSet('team', 'done')"); page.wait_for_timeout(500)
    a = page.evaluate("() => ({ cur: curStepId, aip: current.show.aip, tmp: !!current.show.aipTmp, n: (() => { let n = 0; fig.eachLayer(l => { if (l.options && l.options.color === C_AIP) n++; }); return n; })() })"); print(a)
    t.ok(a['cur'] == 'vec' and a['aip'] is True and a['tmp'] and a['n'] >= 1, 'étape Vecteur : zones affichées d\'office')
    page.evaluate("() => stepSet('vec', 'skip')"); page.wait_for_timeout(500)
    a = page.evaluate("() => ({ cur: curStepId, aip: current.show.aip, tmp: !!current.show.aipTmp })"); print(a)
    t.ok(a['aip'] is False and not a['tmp'], 'en quittant l\'étape : remasquées')
    page.evaluate("() => { current.show.aip = true; stepSet('vec', null); }"); page.wait_for_timeout(700)
    # recalcul pendant un déplacement
    r = page.evaluate("""async () => { const W = ms => new Promise(r => setTimeout(r, ms)), cnt = () => { let z = 0, h = 0; fig.eachLayer(l => { if (l.options && l.options.dashArray === '6 6') return; /* v0.84.0 : zones du secteur */ if (l.options && l.options.pane === 'aipHit') return; if (l.options && l.options.color === C_AIP) z++; if (l.options && l.options.color === C_HOLE) h++; }); return { z, h }; };
      const o = { before: cnt(), holes0: aipNow().holes.length };
      isv().capManual = 290; solKey = null; dragT = performance.now(); draw(true);
      o.justAfter = { fresh: !!aipNow(), ...cnt() }; const t0 = performance.now();
      while (!aipNow() && performance.now() - t0 < 3000) await W(10);
      o.ms = Math.round(performance.now() - t0); await W(120); o.after = { fresh: !!aipNow(), holes: aipNow() ? aipNow().holes.filter(h => h.nom).length : -1, ...cnt() };
      o.box0 = $('aipBox').innerText.includes('FL 180'); await W(1100); o.box1 = $('aipBox').innerText.includes('jusqu\\'au FL 180');
      // hors déplacement : ancien délai, contours gardés, pas les traits rouges
      isv().capManual = 225; solKey = null; dragT = 0; draw(); await W(60); o.slow = { fresh: !!aipNow(), ...cnt() }; const t1 = performance.now();
      while (!aipNow() && performance.now() - t1 < 3000) await W(10); o.ms2 = Math.round(performance.now() - t1); await W(120); o.end = { ...cnt(), holes: aipNow().holes.filter(h => h.nom).length };
      return o; }"""); print(json.dumps(r, indent=1))
    t.ok(r['before']['z'] >= 1 and r['justAfter']['fresh'] is False and r['justAfter']['z'] >= 1, 'pendant le déplacement : les zones restent dessinées en attendant le recalcul')
    t.ok(r['ms'] < 250 and r['after']['fresh'], f"pendant le déplacement : recalcul en {r['ms']} ms (600 ms avant)")
    t.ok(r['after']['holes'] == 0 and r['after']['h'] == 0 and r['before']['h'] >= 1, 'cap 290 : le rouge disparaît dès le recalcul')
    t.ok(r['box1'], 'Prépa ISV rattrapée juste après le déplacement')
    t.ok(r['slow']['fresh'] is False and r['slow']['z'] >= 1 and r['slow']['h'] == 0 and r['ms2'] > 350, 'hors déplacement : contours gardés, rouge retiré, calcul après le délai habituel')
    t.ok(r['end']['holes'] >= 1 and r['end']['h'] >= 1, 'cap 225 : le rouge revient')
    page.screenshot(path=S('p3.png'))
res, errs = run(fn); t.end(errs)
