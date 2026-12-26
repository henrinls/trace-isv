# v0.94.41 : vents en un point choisi sur la carte = déclinaison de ce point, pas celle du lieu ; téléphone couché : la figure ne passe pas sous les boutons du haut.
import wxgen
from base import *
t = T()
def fn(page):
    r = page.evaluate("""async () => { const p = { lat: 40.0, lng: -70.0 }; closeSheet(); $('qWinds').click(); windPt = p; await setTWhen(current.when);
      for (let i = 0; i < 40 && !$('windsTable').querySelector('tbody td:nth-child(3)'); i++) { await new Promise(r => setTimeout(r, 100)); renderWinds(); }
      const td = $('windsTable').querySelector('tbody td:nth-child(3)'), rec = pickMem[pickKey(p, current.when.slice(0, 10))], w = rec && windRows(fieldOf(rec, current.when), p, rec.nodes[0].elev)[0];
      const d = magDeclination(p.lat, p.lng, new Date()), f = x => String(Math.round(n360(x)) % 360).padStart(3, '0') + '°';
      return { txt: td && td.textContent, bon: w && f(w.dir - d), lieu: w && f(w.dir - declCur()), d, dl: declCur() }; }""")
    print(r); t.ok(abs(r['d'] - r['dl']) > 10, 'point choisi loin du lieu : déclinaisons bien différentes')
    t.ok(r['txt'] == r['bon'] and r['txt'] != r['lieu'], 'caps du tableau avec la déclinaison du point choisi')
    t.ok(page.evaluate("() => { windPt = null; renderWinds(); const td = $('windsTable').querySelector('tbody td:nth-child(3)'); return !td || /°/.test(td.textContent); }"), 'retour à la ZMT : tableau normal')
    page.evaluate("() => $('t_close').click()")
    n = page.evaluate("""() => { current.name = 'Une zone au nom vraiment très long pour voir'; fillInputs(); draw(); let n = 0, B = 0;
      for (let b = 0; b < 360; b += 30) { map.setBearing(b); fitFigure(); draw(); const A = freeRect(), c = map.getContainer().getBoundingClientRect(); if (freeRects().length > 1) B++;
        const E = figurePoints().map(p => map.latLngToContainerPoint([p.lat, p.lng])).map(p => [p.x, p.y, p.x, p.y]).concat([...document.querySelectorAll(FIT_LABELS)].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height).map(r => [r.left - c.left, r.top - c.top, r.right - c.left, r.bottom - c.top]));
        n += E.filter(a => A.tops.some(q => a[0] < q.right - 1 && a[2] > q.left + 1 && a[1] < q.bottom - 1 && a[3] > q.top + 1)).length; }
      map.setBearing(0); return [n, B]; }""")
    t.ok(n[0] == 0, f'téléphone couché 780 × 360, nom de lieu long : rien sous les boutons du haut ({n[0]})')
wxgen.CFG = {'dir': 305, 'vmax': 30}
r, e = run(fn, zone=D('20261210_Solenzara.json'), vp=(780, 360), mobile=True, relief=True, scale=1); t.end(e)
