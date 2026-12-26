# Passage à trois équipes sur la vraie préparation Solenzara d'Henri (26/12) : deux équipes sur la même ZMT, une sur une ZMT à part.
# Les Param. d'Henri ne sont pas dans le fichier du lieu : sa marge sur le vent est à 0 % (20 % par défaut), à régler avant d'importer.
import json
from base import *
t = T(); DD = json.load(open(D('20261226_Solenzara_passage_3_equipes.json')))
def fn(page):
    page.evaluate("(dd) => { prm.margin = 0; saveProfile(); impAny(dd); }", DD); page.wait_for_timeout(800)
    page.evaluate("() => { const Z = zones.find(z => /Solenzara/.test(z.name)); loadZone(Z.id); const X = current.isvs.find(i => /É3/.test(i.name)); openIsv(X.id); }")
    page.wait_for_function('() => sol && sol.ok', timeout=40000); page.wait_for_timeout(2500)
    P = page.evaluate("() => passSols(passLead(isv())).map(p => p.sol && p.sol.ok ? { cap: hdg(p.sol.cap), km: Math.round(p.sol.length / 100) / 10, out: (p.sol.outIdx || []).length, vh: hdg(p.sol.acHeading) } : { err: p.sol && p.sol.err })"); print(P)
    t.ok(len(P) == 3 and all('cap' in p for p in P), 'trois équipes calculées')
    t.ok(all(p.get('out') == 0 for p in P), 'toutes les ouvertures dans leur zone de relaxation')
    t.ok([p.get('cap') for p in P] == ['123° M', '102° M', '033° M'] and [p.get('km') for p in P] == [62.5, 71.5, 63.8], 'caps para et longueurs des traces (123° / 102° / 033° M ; 62,5 / 71,5 / 63,8 km)')
    t.ok(len(set(p.get('vh') for p in P)) == 1, 'même cap avion pour tout le passage')
    page.evaluate("() => { openSheet('brief'); renderBrief(); }"); page.wait_for_timeout(800)
    tx = page.evaluate("() => $('sheet').innerText.replace(/\\u00a0/g, ' ')")
    t.ok('0 / +42 s' in tx and '+102 s / +128 s' in tx and '+188 s / +214 s' in tx, 'Briefing : créneaux de largage cumulés des trois équipes')
    t.ok('[60s]' in tx and tx.count('[60s]') >= 2, 'Briefing : sorties du passage avec le délai entre crochets')
    m = page.evaluate("(dd) => { prm.margin = 20; saveProfile(); solKey = null; passMem = {}; compute(); return sol && sol.ok ? Math.round(sol.length) : null; }", DD)
    t.ok(m is None or m != 63829, f'marge sur le vent remise à 20 % : la trace change ({m} m) — les Param. ne voyagent pas avec le lieu')
r, e = run(fn, zone=None, vp=(393, 852), mobile=True); t.end(e)
