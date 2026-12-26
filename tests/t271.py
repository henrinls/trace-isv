import sys, json; from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk'); page.wait_for_timeout(800)
    r = page.evaluate("""async () => { closeSheet(); const f = aipFile(), d = await aipLoad(f), P = d.zones.filter(z => z.t === 'Pje'), wr = P.filter(z => z.r).map(z => [z.id, z.r]);
      const I = isv(), Z = aipZonesFor(I, d, []).zones.filter(z => z.t === 'Pje' && z.free), z308 = Z.find(z => z.id === 'Pje 308'), c = z308.pt, R = Calc.dist(c, { lat: z308.g[0], lng: z308.g[1] });
      const fake = Object.assign({}, P.find(z => z.id === 'Pje 308'), { r: 4000 }), Z2 = aipZonesFor(I, Object.assign({}, d, { zones: d.zones.map(z => z.id === 'Pje 308' ? fake : z) }), []).zones.find(z => z.id === 'Pje 308' && z.free), R2 = Calc.dist(Z2.pt, { lat: Z2.g[0], lng: Z2.g[1] });
      prm.aipPjeNm = 1; const Z3 = aipZonesFor(I, d, []).zones.find(z => z.id === 'Pje 308' && z.free), R3 = Calc.dist(Z3.pt, { lat: Z3.g[0], lng: Z3.g[1] }); prm.aipPjeNm = 2;
      return { wr, R: Math.round(R), R2: Math.round(R2), R3: Math.round(R3), def: DEFAULT_PARAMS.aipPjeNm, lab: document.querySelector('label[for], #p_aipPjeNm') ? $('p_aipPjeNm').parentNode.textContent.trim() : '', val: $('p_aipPjeNm').value }; }""")
    print(r)
    t.ok(r['def'] == 2 and abs(r['R'] - 3704) < 15, f"par défaut : 2 NM ({r['R']} m) autour de la Pje 308")
    t.ok(sorted(r['wr']) == [['Pje 427', 4000], ['Pje 431', 2000]], f"rayons lus dans le fichier : {r['wr']}")
    t.ok(abs(r['R2'] - 4000) < 15, f"rayon du fichier prioritaire ({r['R2']} m)")
    t.ok(abs(r['R3'] - 1852) < 10, f"réglable dans Paramètres (1 NM → {r['R3']} m)")
    t.ok('NM' in r['lab'] and r['val'] == '2', f"Paramètres : « {r['lab']} » = {r['val']}")
    return t
t, errs = run(fn); t.end(errs)
