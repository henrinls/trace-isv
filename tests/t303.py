import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""() => { const T = sol.trace; let L = 0; for (let i = 1; i < T.length; i++) L += Calc.dist(T[i - 1], T[i]);
      const at = f => { const p = Calc.pointAt(T, f * L); return { lat: p.lat, lng: p.lng }; };
      isv().points = isv().points.filter(p => p.kind !== 'zd' && p.auto !== 'S'); placing = { kind: 'zd', stage: 'deb' }; addZd(at(0.30), placing); addZd(at(0.62), placing); placing = null; closePtPop();
      const fin = isv().points.find(p => p.kind === 'zd' && p.role === 'fin'), e0 = elev0();
      const pk = [[0.295, 3200], [0.36, 1500], [0.45, 2600], [0.52, 1900], [0.82, 1600]], stn = [];
      for (let f = 0; f <= 1.0001; f += 0.005) { let z = e0 + 50; pk.forEach(([c, h]) => { const d = Math.abs(f - c); if (d < 0.02) z = Math.max(z, h - d / 0.02 * (h - e0 - 50)); }); const p = at(Math.min(f, 1)); stn.push({ s: Math.min(f, 1) * L, z, tl: p.lat, tg: p.lng }); }
      const run = fe => { fin.elev = fe; const R = sumChoose({ stn }, sol); const inZ = q => { const n = Calc.nearestOn(T, q); return n.s > 0.30 * L && n.s < 0.62 * L; };
        return [R.keep.filter(inZ).map(q => Math.round(q.z)), R.keep.filter(q => !inZ(q)).map(q => Math.round(q.z)), R.rej.filter(q => q.zr).map(q => q.why)]; };
      return [run(e0 + 10), run(e0 + 6000)]; }""")
    print(r)
    a, b = r
    t.ok(len(a[0]) <= 1 and len(a[2]) >= 1 and 'plus contraignant' in a[2][0], f'fin basse : seul le sommet le plus contraignant (2600) dans la zone, les autres écartés {a}')
    t.ok(1600 in a[1], 'le sommet loin après la zone (son propre point d alerte) reste')
    grp = [z for z in a[0] + a[1] if z in (3200, 2600, 1500, 1900)]
    t.ok(len(grp) == 1, f'sommet juste avant la zone (même point d alerte) + sommets de la zone : un seul gardé {grp}')
    t.ok(len(b[0]) == 0 and 3200 not in b[1] and all('la fin de ZD' in w for w in b[2]), f'fin très haute : aucun sommet dans la zone, tous écartés « fin plus contraignante » {b}')
    return t
t, errs = run(fn); t.end(errs)
