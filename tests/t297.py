import sys, json; from base import *
D = json.load(open(D('20261224_Solenzara_Henri.json')))
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async (dd) => { impAny(dd); await new Promise(r => setTimeout(r, 1500));
      const Z = zones.find(z => z.name === 'Solenzara'); loadZone(Z.id); const X = current.isvs.find(i => i.wxf && i.wxf.time); openIsv(X.id); await new Promise(r => setTimeout(r, 800));
      window._msgs = []; const T0 = window.toast; window.toast = (m, ms) => { _msgs.push(m); T0(m, ms); };
      const L = passLead(isv()) || isv(), rec = JSON.parse(JSON.stringify(L.wxf)); delete L.wxf; ZF.netOk = () => true; const d = current.when.slice(0, 10);
      window.wxFetch = async (z, date) => { await new Promise(r => setTimeout(r, 400)); const w = wxWanted(), r = JSON.parse(JSON.stringify(rec)); r.date = date; r.halfKm = w.halfKm; r.fetched = Date.now(); wxMem[wxKey(current.id, date)] = r; return r; };
      const small = JSON.parse(JSON.stringify(rec)); small.date = d; small.halfKm = 2; small.center = wxWanted().center; wxMem[wxKey(current.id, d)] = small; current.gridKm = 0; gridAsked = '';
      wxBusy = true; setTimeout(() => { wxBusy = false; }, 700); /* téléchargement déjà en cours au moment de la demande */
      solKey = null; draw(); const n = () => fig.getLayers().filter(l => l instanceof window.L.Polyline).length, w1 = [$('capInfo').textContent, n()];
      await new Promise(r => setTimeout(r, 2500)); return [_msgs, wxFor(d).halfKm, current.gridKm, !!(sol && sol.ok), w1, [$('capInfo').textContent, n()]]; }""", D)
    print(r)
    t.ok('Vents en cours de téléchargement sur 65 km' in r[4][0], f'pendant le téléchargement : message à la place des caps {r[4]}')
    t.ok(r[1] == r[2] and r[3] and 'Cap para' in r[5][0] and r[5][1] > r[4][1], f'après : grille agrandie, trace affichée {r[5]} (avant {r[4][1]} lignes)')
    t.ok(not any('impossibles' in x for x in r[0]), 'pas de message d’échec')
    return t
t, errs = run(fn); t.end(errs)
