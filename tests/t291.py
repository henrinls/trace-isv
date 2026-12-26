import sys; from base import *
AIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { Object.keys(localStorage).filter(k => k.startsWith('isv.') && !/^isv\\.(profile|author|basemap)/.test(k)).forEach(k => localStorage.removeItem(k)); location.reload(); }"); page.wait_for_timeout(2500)
    page.evaluate("() => { $('jumpOk').click(); }"); page.wait_for_timeout(300)
    asked = page.evaluate("async () => { let q = null; const a = window.ask; window.ask = async (m) => { q = m; return 'X'; }; const ok = await askZoneName(); window.ask = a; return [ok, q, current.name, current.nameAuto, !!current.id]; }")
    t.ok(asked[0] and asked[1] is None and asked[2] == 'Nouveau lieu' and asked[3] and asked[4], f'charger des fichiers avant la ZMT : lieu enregistré sans question, « Nouveau lieu » {asked}')
    page.set_input_files('#zfFile', AIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=60000); page.click('#zdOk'); page.wait_for_timeout(800)
    page.evaluate("() => { map.setView([41.92131, 9.40168], 13); startPlacing('Z'); }"); page.wait_for_timeout(400)
    page.evaluate("() => { map.fire('click', { latlng: L.latLng(41.92131, 9.40168) }); }"); page.wait_for_timeout(2500)
    r = page.evaluate("() => [current.name, current.nameAuto, (zones.find(z => z.id === current.id) || {}).name, !!zmtOf(isv())]")
    t.ok(r[0] == 'Solenzara' and not r[1] and r[2] == r[0] and r[3], f'ZMT posée : le lieu prend le nom du terrain le plus proche {r}')
    return t
t, errs = run(fn); t.end(errs)
