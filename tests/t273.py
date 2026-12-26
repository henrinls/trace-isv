import sys, json; from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => openSheet('isv')")
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk')
    page.evaluate("() => closeSheet()"); page.wait_for_function("() => !!aipNow()", timeout=20000)
    page.evaluate("() => { const I = isv(); I.ozmt = null; I.ptu = null; solKey = null; persist(); redraw(); }"); page.wait_for_timeout(1500)
    r = page.evaluate("() => { let d = 0, h = 0; fig.eachLayer(l => { if (l.options && l.options.dashArray === '6 6') d++; if (l.options && l.options.aipHit) h++; }); return { d, h, at: !!aipLooseAt, ok: !!(sol && sol.ok) }; }")
    t.ok(r['d'] > 5 and r['h'] == r['d'] and r['at'] and not r['ok'], f'zones AIP en pointillés touchables avant la ZMT {r}')
    page.screenshot(path=S('t273a.png'))
    # toucher un contour : bandeau
    tx = page.evaluate("() => { let L0 = null; fig.eachLayer(l => { if (!L0 && l.options && l.options.aipHit) L0 = l; }); L0.fire('click', { latlng: L0.getLatLngs()[0] }); return ($('selName').textContent + ' · ' + $('selInfo').textContent); }")
    t.ok(len(tx) > 5, f'toucher un contour : bandeau « {tx[:80]} »')
    # pose de la ZMT : le clic sur un contour pose quand même
    page.evaluate("() => startPlacing('Z')")
    pl = page.evaluate("() => { let L0 = null; fig.eachLayer(l => { if (!L0 && l.options && l.options.aipHit) L0 = l; }); const ll = L0.getLatLngs()[0]; L0.fire('click', { latlng: ll }); return [ll.lat, ll.lng]; }"); page.wait_for_timeout(800)
    z = page.evaluate("() => zmtOf()")
    t.ok(z and abs(z['lat'] - pl[0]) < 1e-6, f'pendant la pose, toucher un contour pose la ZMT {z}')
    return t
t, errs = run(fn); t.end(errs)
