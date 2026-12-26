import sys, json, re; from base import *
from urllib.parse import urlparse, parse_qs
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
SPD = {1000: 8, 950: 10, 925: 12, 900: 14, 850: 18, 800: 22, 750: 26, 700: 30, 650: 33, 600: 36, 550: 40, 500: 45, 450: 48, 400: 50, 350: 53, 300: 55, 275: 55, 250: 55, 225: 50, 200: 45}
def wx(route):
    u = route.request.url
    if '/elevation' in u: return route.continue_()
    q = parse_qs(urlparse(u).query); d = q['start_date'][0]; n = len(q['latitude'][0].split(','))
    h = {'time': [f'{d}T{i:02d}:00' for i in range(24)]}
    for k in q['hourly'][0].split(','):
        m = re.findall(r'_(\d+)hPa', k); p = int(m[0]) if m else None
        if 'geopotential' in k: v = round(44330 * (1 - (p / 1013.25) ** 0.19))
        elif 'direction' in k: v = 270
        elif 'temperature' in k: v = 15 - 6.5 * (44330 * (1 - (p / 1013.25) ** 0.19)) / 1000 if p else 8
        elif 'humidity' in k: v = 40
        else: v = SPD.get(p, 5) if p else 5
        h[k] = [v] * 24
    one = {'latitude': 43.2, 'longitude': -0.6, 'elevation': 250, 'hourly': h}
    route.fulfill(body=json.dumps([one] * n if n > 1 else one), content_type='application/json', headers={'Access-Control-Allow-Origin': '*'})
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    t.ok(page.evaluate("() => VERSION") == VER, 'version')
    # ---- glissement direct : hauteur gardée, cercle fixe, pas de question
    r = page.evaluate("""async () => { const I = isv(), c0 = sol.circleOuv.z ? sol.circleOuv.z.c : sol.circleOuv.c, a = sol.vec.attach;
        if (!vecHit) return { err: 'pas de vecHit' }; vecHit.off = null; vecHit.mode = null; vecHit.gl = null; const ll = Calc.fromLocal(a, { x: 1500, y: 800 });
        vecMoveFn(L.latLng(a.lat, a.lng)); vecMoveFn(L.latLng(ll.lat, ll.lng)); compute(); const kDuring = I.keepH, c1 = sol.circleOuv.z ? sol.circleOuv.z.c : sol.circleOuv.c;
        const p = vecEndFn(); await new Promise(r => setTimeout(r, 300)); const D = $('dlg'), dlg = !!D && !D.classList.contains('hidden') && getComputedStyle(D).display !== 'none' ? (D.textContent || '').slice(0, 120) : ''; await p; compute();
        return { kDuring, kAfter: I.keepH, moved: Calc.dist(c0, c1), dlg, manual: !!I.manual }; }""")
    print(r)
    t.ok(r['kDuring'] and r['kAfter'] and r['moved'] < 1 and not r['dlg'] and r['manual'], 'glissement direct : hauteur gardée pendant et après, cercle immobile, aucune question')
    # ---- Changer par vent fort (PTU hors de la zone des ouvertures)
    page.route('**/*open-meteo.com/**', wx)
    page.evaluate("() => { const I = isv(); I.manual = null; I.keepH = false; I.capManual = null; I.along = null; current.net = Object.assign({}, current.net, { wx: true }); persist(); }")
    page.evaluate("async () => { await ensureWx(true); solKey = null; compute(); draw(); }"); page.wait_for_timeout(500)
    r = page.evaluate("""() => { const Z = sol.zoneOuv; return { ok: sol.ok, ptuOut: Calc.zoneOut(Z, isv().ptu), model: (wxFor(current.when.slice(0, 10)) || {}).model, R: Math.round(Z.R) }; }""")
    print(r); t.ok(r['ok'] and r['ptuOut'] > 0, 'vent fort simulé : PTU hors de la zone des ouvertures (cas de la capture)')
    r = page.evaluate("""() => { const I = isv(), Z0 = sol.zoneOuv, c0 = Z0.z ? Z0.z.c : Z0.c, a = sol.vec.attach, o = sol.attachOuv, dr = sol.rse;
        const tgt = Calc.fromLocal(o, (v => ({ x: v.x * 0.5, y: v.y * 0.5 }))(Calc.toLocal(o, c0))); /* ouverture du para choisi à mi-chemin du centre */
        I.manual = Calc.fromLocal(tgt, { x: -dr.x, y: -dr.y }); I.keepH = false; I.capManual = null; I.along = null; solKey = null; compute();
        const Z = sol.zoneOuv, sh = p => Calc.fromLocal(p, sol.rse), g = sh(sol.vec.green), rd = sh(sol.vec.red), m = sh(sol.vec.attach);
        const outs = [g, m, rd].map(p => Math.round(Calc.zoneOut(Z, p)));
        return { ok: sol.ok, warn: sol.warn || '', low: sol.openLowered, hOpen: Math.round(sol.hOpen), plan: Math.round(sol.hOpenPlan), outs }; }""")
    print(r)
    t.ok(r['ok'] and 'ne rentre pas' not in r['warn'] and r['low'] and r['hOpen'] < r['plan'], 'Changer par vent fort : ouverture abaissée, plus de « ne rentre pas »')
    t.ok(max(r['outs']) <= 1 and max(r['outs']) > -400, 'Changer : vert, para choisi et rouge dans la zone, le plus exigeant près du bord ' + str(r['outs']))
    page.unroute('**/*open-meteo.com/**')
    # ---- parachutages comme les zones de l'AIP
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk'); page.wait_for_timeout(300)
    page.set_input_files('#importZonesFile', D('20261210_Lapalisse.json')); page.wait_for_timeout(500); page.evaluate("() => loadZone('zlapa1')"); page.wait_for_timeout(1200)
    page.wait_for_function("() => sol && sol.ok && !!aipNow()", timeout=15000)
    page.evaluate("() => { current.show.aip = true; draw(); }"); page.wait_for_timeout(600)
    r = page.evaluate("""() => { const r = aipNow(), lays = []; fig.eachLayer(l => lays.push(l));
        const pol = lays.filter(l => l instanceof L.Polygon && l.options.color === C_AIP), yel = lays.filter(l => l instanceof L.CircleMarker && l.options.fillColor === '#ffd54f'),
          dots = lays.filter(l => l instanceof L.CircleMarker && l.options.fillColor === C_AIP), pt = (r.pje[0] || {}).pt;
        return { pje: r.pje.map(z => z.id), fam: (r.pjeFam || []).map(z => z.id), actPje: r.act.filter(a => a.t === 'Pje').map(a => a.id), yelPje: yel.filter(l => r.act.some(a => a.t === 'Pje' && Math.abs(a.at.lat - l.getLatLng().lat) < 1e-6)).length,
          dot: !!pt && dots.some(l => Math.abs(l.getLatLng().lat - pt.lat) < 1e-6), lab: edgeLab.some(e => /Pje 433/.test(e.html) && /SFC/.test(e.html)), oldYellow: lays.some(l => l instanceof L.Polygon && l.options.color === '#ffd54f'), npol: pol.length }; }""")
    print(r)
    t.ok(r['pje'] == ['Pje 433'] and r['dot'] and r['lab'] and not r['oldYellow'], 'parachutage qui couvre la trace : contour bleu des zones, point bleu au centre, nom et limites le long du contour')
    t.ok(r['yelPje'] == 0, 'plus de point jaune pour un parachutage')
    t.ok(not (set(r['fam']) & set(r['pje'])), 'parachutages des autres traces séparés de ceux de la trace affichée')
    return t
if __name__ == '__main__':
    t, errs = run(fn); t.end(errs)
