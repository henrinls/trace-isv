import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""() => { const T = sol.trace; let L = 0; for (let i = 1; i < T.length; i++) L += Calc.dist(T[i - 1], T[i]);
      const at = f => { const p = Calc.pointAt(T, f * L); return { lat: p.lat, lng: p.lng }; };
      isv().points = isv().points.filter(p => p.kind !== 'zd' && p.auto !== 'S'); const e0 = elev0();
      const pk = [[0.10, 1500], [0.82, 1600]], stn = [];
      for (let f = 0; f <= 1.0001; f += 0.005) { let z = e0 + 50; pk.forEach(([c, h]) => { const d = Math.abs(f - c); if (d < 0.02) z = Math.max(z, h - d / 0.02 * (h - e0 - 50)); }); const p = at(Math.min(f, 1)); stn.push({ s: Math.min(f, 1) * L, z, tl: p.lat, tg: p.lng }); }
      const I = isv(), keep0 = I.alti; const o = at(0.10);
      I.alti = Object.assign({}, I.alti || {}, { max: { lat: o.lat + 0.002, lng: o.lng, elev: 1500 }, key: altiKey() });
      const R1 = sumChoose({ stn: stn.map(x => Object.assign({}, x)) }, sol);
      I.alti = keep0;
      const R2 = sumChoose({ stn: stn.map(x => Object.assign({}, x)) }, sol);
      const f = R => [R.keep.map(q => Math.round(q.z)), R.rej.filter(q => q.ar).map(q => q.why)];
      return [f(R1), f(R2), VERSION]; }""")
    print(r)
    a, b, v = r
    t.ok(v == VER, 'version')
    t.ok(a[0] == [1600] and a[1] == ['point haut du réglage altimétrique'], f'sommet à 220 m du point haut écarté avec la raison {a}')
    t.ok(1500 in b[0] and 1600 in b[0] and not b[1], f'sans point haut calculé, rien d écarté {b}')
    return t
t, errs = run(fn); t.end(errs)
