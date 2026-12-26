import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async () => { const z = zmtOf(isv()); meas.active = true; meas.a = { lat: z.lat + 0.01, lng: z.lng }; meas.b = { lat: z.lat + 0.012, lng: z.lng + 0.003 };
      await openCut(); await new Promise(r => setTimeout(r, 2500)); const c = cutData; let m = null; c.full.forEach(q => { if (!m || q.z > m.z) m = q; });
      /* graduations lues : on intercepte fillText pendant un redessin */ const labs = []; const cv = document.querySelector('#cutCanvas, #cut canvas, canvas.cut') || [...document.querySelectorAll('canvas')].find(k => k.offsetParent && k.closest('#cutBox, #cut, .cut'));
      const g = cv.getContext('2d'), F = g.fillText; g.fillText = function (s, x, y) { if (/^-?[\\d\\s ]+ m$/.test(s)) labs.push(s); return F.apply(this, arguments); }; drawCut(); g.fillText = F;
      return [c.mode, Math.round(c.e0), Math.round(m.z), labs, $('cutInfo').textContent.slice(0, 60)]; }""")
    print(r)
    vals = [int(s.replace(' m', '').replace('\u202f', '').replace('\u00a0', '').replace(' ', '')) for s in r[3]]
    t.ok(r[0] == 'meas' and vals and min(vals) <= r[2] + 1 and max(vals) >= r[2] - max(1, (vals[1]-vals[0]) if len(vals) > 1 else 50), f'graduations en altitude encadrent le point le plus haut ({r[2]} m) : {vals}')
    return t
t, errs = run(fn); t.end(errs)
