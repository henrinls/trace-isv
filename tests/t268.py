import sys, json, base64; from base import *
G = base64.b64encode(open(D('20261223_Oloron_vent_285_40ms.grib2'), 'rb').read()).decode()
LAPA = open(D('20261210_Lapalisse.json')).read()
DROP = """async ([files, target]) => { const dt = new DataTransfer(); for (const [n, b64, txt] of files) { const u = b64 ? Uint8Array.from(atob(b64), c => c.charCodeAt(0)) : new TextEncoder().encode(txt); dt.items.add(new File([u], n)); }
  const el = document.querySelector(target) || document.body; const fire = t => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
  fire('dragenter'); const shown = !$('dropHint').classList.contains('hidden'); const ov = fire('dragover'); const dp = fire('drop'); return { shown, overPrevented: !ov, dropPrevented: !dp, hidden: $('dropHint').classList.contains('hidden') }; }"""
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    n0 = page.evaluate('() => zones.length')
    # 1. export de zones glissé sur la carte, onglet Paramètres ouvert
    page.evaluate("() => openSheet('prm')"); page.wait_for_timeout(300)
    r = page.evaluate(DROP, [[['20261210_zones_Lapalisse.json', None, LAPA]], '#map'])
    page.wait_for_timeout(500)
    t.ok(r['shown'] and r['overPrevented'] and r['dropPrevented'] and r['hidden'], f'cadre « Lâche le fichier » affiché puis retiré, ouverture par le navigateur empêchée {r}')
    t.ok(page.evaluate('() => zones.length') == n0 + 1, 'export de zones importé (une zone de plus)')
    t.ok('lieu' in page.inner_text('#toast') if page.query_selector('#toast') else True, 'message des zones importées')
    # 2. une question ouverte : annulée, puis le GRIB passe par « Fichiers du lieu »
    page.evaluate("() => { ask('Question test ?', 'x').then(v => window.__askRes = v); }"); page.wait_for_timeout(200)
    r = page.evaluate(DROP, [[['20261223_Oloron_vent_285_40ms.grib2', G, None]], '#dialog'])
    page.wait_for_selector('#zfDlg:not(.hidden)', timeout=20000)
    t.ok(page.evaluate('() => window.__askRes') is None and page.evaluate("() => $('dialog').classList.contains('hidden')"), 'la question ouverte est annulée')
    rep = page.inner_text('#zdRep'); t.ok('GRIB' in rep or 'grib' in rep.lower(), 'GRIB importé par Fichiers du lieu : ' + rep[:120].replace('\n', ' / '))
    page.click('#zdOk'); page.wait_for_timeout(300)
    # 3. export d'une ISV glissé dans l'onglet Prépa ISV
    page.evaluate("() => openSheet('isv')"); page.wait_for_timeout(200)
    iso = page.evaluate("() => JSON.stringify(isvExportObj(passTeams(isv()), 'Test'))"); k0 = page.evaluate('() => current.isvs.length')
    page.evaluate(DROP, [[['zone_ISV.json', None, iso]], '#sheet']); page.wait_for_timeout(500)
    t.ok(page.evaluate('() => current.isvs.length') == k0 + 1, 'ISV importée dans la zone ouverte')
    # 4. un JSON qui n'est pas de l'appli (GeoJSON) part vers Fichiers du lieu
    gj = json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'name': 'Test'}, 'geometry': {'type': 'Polygon', 'coordinates': [[[-0.6, 43.1], [-0.5, 43.1], [-0.5, 43.2], [-0.6, 43.1]]]}}]})
    page.evaluate(DROP, [[['zone.geojson', None, gj]], 'body']); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=20000)
    t.ok(True, 'GeoJSON envoyé à Fichiers du lieu : ' + page.inner_text('#zdRep')[:100].replace('\n', ' / ')); page.click('#zdOk')
    # 5. pendant un import en cours : rien n'est lancé
    r = page.evaluate("async (gj) => { const T = []; const o = window.toast; window.toast = t => { T.push(t); o(t); }; const n = current.zrt.length; window.ZFdrop([new File([gj], 'a.geojson')]); await new Promise(r => setTimeout(r, 0)); await dropFiles([new File([gj], 'b.geojson')]); const c = $('chX'); if (c.onclick) c.onclick(); await new Promise(r => setTimeout(r, 800)); window.toast = o; return T; }", gj)
    t.ok(any('déjà en cours' in x for x in r), f'deuxième glisser pendant un import : « déjà en cours » {r}')
    if page.query_selector('#zfDlg:not(.hidden)'): page.click('#zdOk')
    # 6. un glisser de texte (pas de fichier) n'est pas intercepté
    r = page.evaluate("""() => { const dt = new DataTransfer(); dt.setData('text/plain', 'abc'); const ev = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }); document.body.dispatchEvent(ev); return ev.defaultPrevented; }""")
    t.ok(not r, 'glisser du texte : rien d\'intercepté')
    return t
t, errs = run(fn); t.end(errs)
