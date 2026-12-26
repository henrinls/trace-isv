import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""() => { const T = sol.trace, q = T[Math.floor(T.length / 2)]; const st = STEPS.find(x => x.id === 'zd');
      st.go(); const a = placing && placing.stage; addZd({ lat: q.lat, lng: q.lng }, placing); const b = placing && placing.stage;
      placing = null; closePtPop(); st.go(); const c = placing && placing.stage, z1 = placing && placing.zid, d0 = isv().points.find(p => p.kind === 'zd' && p.role === 'deb');
      const q2 = T[Math.floor(T.length / 2) + 2]; addZd({ lat: q2.lat, lng: q2.lng }, placing); placing = null; closePtPop();
      return [a, b, c, z1 === d0.zid, isv().points.filter(p => p.kind === 'zd').map(p => p.role).join(','), zdPairs().length]; }""")
    print(r)
    t.ok(r[0] == 'deb', 'Poser de l’étape : début')
    t.ok(r[2] == 'fin' and r[3], 'sorti de la pose puis Poser de l’étape : reprend à la FIN du début orphelin')
    t.ok(r[4] == 'deb,fin' and r[5] == 1, f'un début et une fin, une zone ({r[4]})')
    return t
t, errs = run(fn); t.end(errs)
