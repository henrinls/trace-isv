import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""() => { const T = sol.trace; let L = 0; const cum = [0]; for (let i = 1; i < T.length; i++) { L += Calc.dist(T[i - 1], T[i]); cum.push(L); }
      const at = f => { const p = Calc.pointAt(T, f * L); return { lat: p.lat, lng: p.lng }; }, e0 = elev0();
      const I = isv(); I.points = I.points.filter(p => p.kind !== 'zd' && p.auto !== 'S');
      placing = { kind: 'zd', stage: 'deb' }; addZd(at(0.25), placing); addZd(at(0.50), placing); placing = { kind: 'zd', stage: 'deb' }; addZd(at(0.55), placing); addZd(at(0.80), placing); placing = null; closePtPop();
      I.points.filter(p => p.kind === 'zd' && p.role === 'fin').forEach(p => { p.elev = e0 + 100; });
      const P = zdPairs().sort((a, b) => Calc.nearestOn(T, a.d).s - Calc.nearestOn(T, b.d).s), d2 = P[1].d;
      const kOf = q => sumVertex(T, q).k, live = () => { const M = traceMini(); return M.map((v, k) => v != null ? k : null).filter(k => k != null); };
      const before = live(); const s1 = Calc.nearestOn(T, P[0].f).s;
      let n = 0; while (cum[kOf(d2)] >= s1 && n < 50) { d2.back = (d2.back || 0) + 1; n++; }
      const k2 = kOf(d2), inside = cum[k2] < s1 && cum[k2] > Calc.nearestOn(T, P[0].d).s, after = live();
      /* cas emboîté (v0.73.0) : sommet juste avant ZD1, point d'alerte de ZD1 reculé avant celui du sommet → un seul point */
      d2.back = 0; const S = { id: 'qS', kind: 'free', auto: 'S', name: 'S', elev: e0 + 300, ...at(0.22) }; I.points.push(S);
      const d1 = P[0].d; let m = 0; while (kOf(d1) >= kOf(S) && m < 50) { d1.back = (d1.back || 0) + 1; m++; }
      const M3 = traceMini(), nest = M3.kOf.get('qS') === M3.kOf.get(d1.id);
      return { before, after, k2, inside, n, nest }; }""")
    print(r)
    t.ok(len(r['before']) == 2, f"deux zones délicates : deux points d'alerte {r['before']}")
    t.ok(r['inside'] and len(r['after']) == 2 and r['k2'] in r['after'], f"ZD2 reculé jusque dans ZD1 : son point d'alerte reste (on décide dans ZD1 de se poser après) {r}")
    t.ok(r['nest'], "cible emboîtée (sommet avant ZD1, point de ZD1 reculé avant celui du sommet) : un seul point d'alerte (v0.73.0)")
    return t
t, errs = run(fn); t.end(errs)
