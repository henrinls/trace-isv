from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
def load(page, zone_id, cap=None):
    page.set_input_files('#importZonesFile', D('20261210_Lapalisse.json' if 'lapa' in zone_id else '20261210_Oloron.json')); page.wait_for_timeout(400)
    page.evaluate(f"() => {{ loadZone('{zone_id}'); {'isv().capManual = ' + str(cap) + ';' if cap is not None else ''} solKey = null; persist(); redraw(); }}"); page.wait_for_timeout(600)
    page.wait_for_function("() => sol && sol.ok && !!aipNow()", timeout=20000); page.wait_for_timeout(300)
def run_search(page):
    return page.evaluate("""async () => { const t0 = performance.now(); let txt = null, btns = null; const orig = window.choose; window.choose = (tx, b) => { txt = tx; btns = b.map(x => x[1]); return Promise.resolve(b.length ? b[b.length - 1][0] : null); };
      const before = { cap: magOf(sol.cap), fl: sol.fl, h: Math.round(sol.hOpen), L: sol.length }; window.dispatchEvent(new PointerEvent('pointerdown')); /* v0.96.0 : une action = un geste */ await coverSearch(); window.choose = orig; compute(); await new Promise(r => setTimeout(r, 200));
      return { ms: Math.round(performance.now() - t0), txt, btns, before, after: { cap: magOf(sol.cap), fl: sol.fl, h: Math.round(sol.hOpen), L: Math.round(sol.length), capM: isv().capManual } }; }""")
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk'); page.evaluate("() => closeSheet()")
    # bouton
    b = page.evaluate("() => ({ lab: $('qVec').textContent, sub: [...document.querySelectorAll('#vecPop button')].map(x => x.textContent) })"); print(b)
    t.ok(b['lab'] == 'Ajuster' and b['sub'] == ['Trace la plus longue', '⇅ Sens vecteur', 'Trace couverte'], 'bouton « Ajuster » avec trois choix, dont « Trace couverte »')
    # Oloron cap 225 : hors zone → un cap rond suffit, FL et ouverture gardés
    load(page, 'zoloron1', 225)
    h0 = page.evaluate("() => aipNow().holes.length")
    r = run_search(page); print(json.dumps(r, ensure_ascii=False))
    page.wait_for_function("() => !!aipNow()", timeout=15000); h1 = page.evaluate("() => aipNow().holes.length")
    t.ok(h0 > 0 and r['txt'] and 'entièrement couverte' in r['txt'] and 'sans rouge' not in r['txt'] and r['btns'] == ['Appliquer'], 'Oloron cap 225 : propose une trace « entièrement couverte », bouton Appliquer')
    t.ok(r['after']['cap'] % 10 == 0 and r['after']['cap'] in (270, 180) and r['after']['fl'] == r['before']['fl'] and abs(r['after']['h'] - r['before']['h']) < 30, f"un cap rond suffit ({r['after']['cap']}°), FL et ouverture gardés")
    t.ok(h1 == 0, 'après « Appliquer » : plus rien hors zone')
    t.ok(r['ms'] < 20000, f"durée de la recherche : {r['ms']} ms")
    page.click('#btnUndo'); page.wait_for_timeout(500); page.evaluate("() => compute()")
    u = page.evaluate("() => magOf(sol.cap)"); t.ok(abs(u - r['before']['cap']) <= 1, f'↶ annule ({u}°)')
    # Lapalisse FL 180 : FL baissé en dernier recours
    load(page, 'zlapa1')
    r = run_search(page); print(json.dumps(r, ensure_ascii=False))
    page.wait_for_function("() => !!aipNow()", timeout=15000); h2 = page.evaluate("() => aipNow().holes.map(h => h.txt)"); print(h2)
    t.ok(r['after']['fl'] < 180 and r['after']['fl'] <= 140 and r['after']['fl'] % 5 == 0 and 'dernier recours' in (r['txt'] or ''), f"Lapalisse : FL baissé de 5 en 5 en dernier recours (FL {r['after']['fl']})")
    t.ok(not h2, 'Lapalisse : trace appliquée entièrement couverte')
    # sans fichier
    page.evaluate("async () => { await aipRemove(aipFiles()[0].id); }"); page.wait_for_timeout(200)
    m = page.evaluate("""async () => { let tx = null; const o = window.choose; window.choose = t => { tx = t; return Promise.resolve(null); }; await coverSearch(); window.choose = o; return tx; }""")
    t.ok(m and 'fichier des zones de l\'AIP' in m, 'sans fichier AIP : le dit')
res, errs = run(fn); t.end(errs)
