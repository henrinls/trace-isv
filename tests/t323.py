# v0.96.1 : le texte des sources sur deux lignes (lignes électriques) recouvrait l'échelle ; téléphone couché, les bandeaux du bas couvraient le zoom.
from base import *
t = T()
TOUCH = """() => { const q = c => document.querySelector('#map ' + c).getBoundingClientRect(), a = q('.leaflet-control-attribution'), s = q('.leaflet-control-scale');
  return a.left < s.right && s.bottom > a.top && s.top < a.bottom; }"""
def fn(page):
    E, w = page.evaluate, page.wait_for_timeout; E("() => closeSheet()"); w(400); vp = page.viewport_size['width']
    TXT = 'Lignes électriques © contributeurs OpenStreetMap, Carte © OpenTopoMap (CC-BY-SA), données © contributeurs OpenStreetMap, SRTM'
    E("t => map.attributionControl.addAttribution(t)", TXT); w(500); t.ok(not E(TOUCH), f'{vp} : texte long, échelle visible')
    E("t => map.attributionControl.removeAttribution(t)", TXT); w(500); t.ok(not E(TOUCH), f'{vp} : texte court, échelle visible')
    E("() => $('banner').classList.add('hidden')")
    for i in ('stepBar', 'sumWarn', 'relWarn', 'zxBar'):
        o = E("""i => { const e = document.getElementById(i), c = e.className, h = e.innerHTML; e.classList.remove('hidden', 'off'); if (!h.trim()) e.innerHTML = 'essai';
          const r = e.getBoundingClientRect(), z = document.querySelector('.leaflet-control-zoom').getBoundingClientRect(); e.className = c; if (!h.trim()) e.innerHTML = h;
          return r.width > 0 && z.width > 0 && (r.right <= z.left || r.top >= z.bottom || r.bottom <= z.top); }""", i)
        t.ok(o, f'{vp} : {i} ne couvre pas le zoom')
r, e = run(fn, vp=(393, 700), mobile=True)
r, e2 = run(fn, vp=(852, 393), mobile=True); t.end(e + e2)
