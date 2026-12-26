import sys, json, re; from base import *
from t263 import wx
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.route('**/*open-meteo.com/**', wx)
    r = page.evaluate("""async () => { const z = { id: 'znew', name: 'Neuve', center: { lat: 44.0, lng: 1.2 }, isvs: [], net: { bg: false, alt: true, wx: true, pw: false } }; return 1; }""")
    # nouvelle zone : on part de la zone ouverte, on efface tout et on change de date pour n'avoir aucune prévision gardée
    page.evaluate("() => { const I = isv(); current.net = Object.assign({}, current.net, { wx: true }); current.zmt = null; I.ptu = null; I.manual = null; current.when = '2026-12-23T10:00'; Object.keys(wxMem).forEach(k => delete wxMem[k]); try { Object.keys(localStorage).filter(k => k.startsWith('isv.wx.')).forEach(k => localStorage.removeItem(k)); } catch (e) {} persist(); solKey = null; draw(); }")
    page.wait_for_timeout(300)
    t.ok(page.evaluate("() => !document.querySelector('.barbIn')"), 'avant : pas de ZMT, pas de barbule')
    page.evaluate("() => { setZmt({ lat: 43.25, lng: -0.62 }); }")
    page.wait_for_function("() => !!document.querySelector('.barbIn')", timeout=8000)
    r = page.evaluate("() => ({ rec: !!wxFor(current.when.slice(0, 10)), ptu: !!isv().ptu, wind: groundWind() })")
    print(r); t.ok(r['rec'] and not r['ptu'] and r['wind'] and abs(r['wind']['dir'] - 270) < 5, 'ZMT posée seule : vents téléchargés et barbule affichée, sans ouvrir l\'onglet Vent')
    return t
t, errs = run(fn); t.end(errs)
