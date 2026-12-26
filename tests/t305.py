import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async () => { const T = sol.trace; let L = 0; for (let i = 1; i < T.length; i++) L += Calc.dist(T[i - 1], T[i]);
      const at = f => { const p = Calc.pointAt(T, f * L); return { lat: p.lat, lng: p.lng }; };
      isv().points = isv().points.filter(p => p.kind !== 'zd' && p.auto !== 'S'); placing = { kind: 'zd', stage: 'deb' }; addZd(at(0.30), placing); addZd(at(0.62), placing); placing = null; closePtPop();
      const fin = isv().points.find(p => p.kind === 'zd' && p.role === 'fin'), e0 = elev0(); fin.elev = e0 + 6000;
      const pk = [[0.36, 1500], [0.45, 2600]], stn = [];
      for (let f = 0; f <= 1.0001; f += 0.005) { let z = e0 + 50; pk.forEach(([c, h]) => { const d = Math.abs(f - c); if (d < 0.02) z = Math.max(z, h - d / 0.02 * (h - e0 - 50)); }); const p = at(Math.min(f, 1)); stn.push({ s: Math.min(f, 1) * L, z, tl: p.lat, tg: p.lng }); }
      const rn = window.relNow; window.relNow = () => ({ ok: true, stn }); window.openCut = async () => {}; cutData = null; window.toast = m => { window._m = m; }; await proposeSummits(); window.relNow = rn; return window._m; }""")
    print(r)
    t.ok(r.startswith('Aucun sommet retenu.') and 'Écartés (en gris) : ' in r and 'domine son entourage' not in r, f'message quand tout est écarté {r}')
    return t
t, errs = run(fn); t.end(errs)
