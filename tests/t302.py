import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async () => { const T = sol.trace, q = T[Math.floor(T.length / 2)]; const st = STEPS.find(x => x.id === 'zd');
      st.go(); addZd({ lat: q.lat, lng: q.lng }, placing); const a = placing && placing.stage;
      $('qShow').click(); await new Promise(r => setTimeout(r, 200)); const b = [!!placing, showOpen, $('topBanner') ? $('topBanner').textContent : ''];
      closeShowPop(); await new Promise(r => setTimeout(r, 300)); const c = placing && placing.stage;
      $('qCut').click(); await new Promise(r => setTimeout(r, 300)); const d = !!placing; if (typeof closeCut === 'function') closeCut(); await new Promise(r => setTimeout(r, 300));
      return [a, b, c, d, placing && placing.stage]; }""")
    print(r)
    t.ok(r[0] == 'fin', 'après le début : pose de la fin')
    t.ok(not r[1][0] and r[1][1], 'menu Affichage ouvert : pose mise de côté (pas de point posé par erreur)')
    t.ok(r[2] == 'fin', 'menu Affichage fermé : retour à la pose de la FIN')
    t.ok(r[4] == 'fin', 'coupe ouverte puis fermée : toujours la FIN')
    return t
t, errs = run(fn); t.end(errs)
