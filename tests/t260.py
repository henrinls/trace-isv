from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
CHK = """() => { const c = map.getContainer().getBoundingClientRect(), bn = $('banner'), sb = $('stepBar'), B = bn.classList.contains('hidden') ? null : bn.getBoundingClientRect(), S = sb.classList.contains('hidden') ? null : sb.getBoundingClientRect();
  return edgeLab.filter(o => o.m).map(o => { const a = map.latLngToContainerPoint(o.m.getLatLng()), C = o.P.map(p => map.latLngToContainerPoint(p)); let d = 1e9;
    for (let i = 0; i < C.length; i++) { const p = C[i], q = C[(i + 1) % C.length], dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy; let u = l2 ? ((a.x - p.x) * dx + (a.y - p.y) * dy) / l2 : 0; u = Math.max(0, Math.min(1, u)); d = Math.min(d, Math.hypot(a.x - p.x - u * dx, a.y - p.y - u * dy)); }
    const r = o.m._icon.querySelector('span').getBoundingClientRect(); const ov = (X) => X && r.left < X.right && r.right > X.left && r.top < X.bottom && r.bottom > X.top;
    const sp = o.m._icon.querySelector('span'), m2 = /rotate\(([-\d.]+)deg\) translateY\(([-\d.]+)px\)/.exec(sp.style.transform), g = +m2[1] * Math.PI / 180, of = +m2[2], ux = Math.cos(g), uy = Math.sin(g), ax = -uy, ay = ux, cx = a.x + ax * of, cy = a.y + ay * of, hw = sp.offsetWidth / 2, hh = sp.offsetHeight / 2;
    let tr = 0; (sol.trace || []).forEach(p => { const q = map.latLngToContainerPoint(LL(p)), vx = q.x - cx, vy = q.y - cy; if (Math.abs(vx * ux + vy * uy) < hw && Math.abs(vx * ax + vy * ay) < hh) tr++; }); /* v0.84.0 : cadre incliné du texte, pas le rectangle droit qui l'englobe */
    return { d: Math.round(d * 10) / 10, ban: ov(B) || ov(S), tr, txt: o.m._icon.innerText.slice(0, 20) }; }); }"""
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk')
    page.evaluate("() => { closeSheet(); isv().capManual = 290; solKey = null; persist(); redraw(); }"); page.wait_for_function("() => !!aipNow()", timeout=15000); page.wait_for_timeout(500)
    for v, b in [([43.25, -0.5, 10], 0), ([43.2, -0.62, 12], 0), ([43.2, -0.62, 12], -60)]:
        page.evaluate(f"() => {{ map.setBearing({b}); map.setView([{v[0]}, {v[1]}], {v[2]}); }}"); page.wait_for_timeout(1400)
        L_ = page.evaluate(CHK); print(L_)
        t.ok(len(L_) >= 3 and all(x['d'] < 2 for x in L_), f'vue {v} {b}° : chaque nom posé sur un contour de sa zone ({len(L_)} noms)')
        t.ok(not any(x['ban'] for x in L_) and not any(x['tr'] for x in L_), 'aucun nom sous un bandeau ni sur la trace')
res, errs = run(fn); t.end(errs)
