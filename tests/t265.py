import sys, json, time; from base import *; from wx22 import wx
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    t.ok(page.evaluate("() => VERSION") == VER, 'version')
    page.route('**/*open-meteo.com/**', wx)
    page.evaluate("async () => { const I = isv(); current.net = Object.assign({}, current.net, { wx: true }); current.when = '2026-12-22T09:00'; I.fl = 250; I.manual = null; I.capManual = null; I.keepH = false; persist(); await ensureWx(true); }")
    page.wait_for_timeout(300)
    t.ok(page.evaluate("() => { solKey = null; compute(); return !outBad(); }"), 'solution automatique : toute la file dans la zone, pas d\'alerte')
    # cas de la capture : cap para 020 imposé, ouverture baissée
    page.evaluate("() => { const I = isv(); I.capManual = trueOf(20); I.tFall = 30; solKey = null; persist(); compute(); draw(); updateInfo(); renderBrief(); renderVol(); }")
    page.wait_for_timeout(400)
    r = page.evaluate("""() => { let rings = 0; fig.eachLayer(l => { if (l instanceof L.CircleMarker && l.options.color === C_BAD) rings++; }); const b = $('banner');
      const st = STEPS.find(x => x.id === 'vec'); stepSet('vec', 'done');
      return { out: sol.outIdx, max: Math.round(sol.outMax), rings, bad: b.classList.contains('bad') && !b.classList.contains('hidden'), x: !!b.querySelector('.bcancel'), txt: b.dataset.t, step: stepState(st), prep: $('v_warn').innerHTML.includes('⛔'), brief: (document.getElementById('briefBody') || document.body).innerHTML.includes('Ouvertures hors de la zone de relaxation') }; }""")
    print(r)
    t.ok(r['out'] == [0, 1, 2] and r['max'] > 500, 'cap 020 : vert, n° 2 et n° 3 dehors (cas de la capture)')
    t.ok(r['bad'] and not r['x'] and 'le vert' in r['txt'], 'bandeau rouge sans croix, qui nomme les paras')
    t.ok(r['rings'] == 3, 'anneaux rouges sur les trois ouvertures dehors')
    t.ok(r['step'] in ('todo', 'recheck'), 'étape Vecteur non validable (' + r['step'] + ')')
    t.ok(r['prep'], 'ligne rouge dans Prépa ISV')
    # Trace couverte : zones et relief simulés (tout couvert), on vérifie que la file rentre et que le cap avion est tourné si besoin
    page.evaluate("""() => { window.__txt = []; aipKey = () => 'test'; aipFile = () => null; aipZonesFor = () => ({ zones: [1] }); aipCover = async () => ({ n: 0, lg: 0, tr: 0 }); reliefOf = async () => ({ ok: true, parts: [] });
      choose = async (txt, b) => { window.__txt.push(txt); return b && b.length ? 'ok' : null; }; }""")
    t0 = time.time(); page.evaluate("async () => { await coverSearch(); }"); dt = time.time() - t0
    r = page.evaluate("() => { solKey = null; compute(); return { txt: window.__txt.join(' | '), out: sol.outIdx, vh: isv().vecHeading != null ? hdg(isv().vecHeading) : null, drop: sol.dropIdx, cap: hdg(sol.cap), ach: hdg(sol.acHeading), L: Math.round(sol.vec.length), auto: isv().vecAutoH != null }; }")
    print(r, round(dt, 1), 's')
    t.ok(r['out'] == [], 'après « Trace couverte » : toute la file dans la zone')
    t.ok('Toute la file s\'ouvre dans la zone' in r['txt'], 'la fenêtre le dit')
    # forcer le cas où il faut tourner : on garde le cap para 020 seul possible
    page.evaluate("() => { const I = isv(); I.capManual = trueOf(20); I.vecHeading = null; I.vecAutoH = null; I.dropId = null; solKey = null; compute(); window.__txt = []; const sv = Calc.solve; Calc.solve = (inp, ...a) => { if (inp.capManual != null && Math.abs(((inp.capManual - trueOf(20) + 540) % 360) - 180) > 1) return { ok: false }; return sv(inp, ...a); }; window.__sv = sv; }")
    t0 = time.time(); page.evaluate("async () => { await coverSearch(); Calc.solve = window.__sv; }"); dt = time.time() - t0
    r = page.evaluate("() => { solKey = null; compute(); return { txt: window.__txt.join(' | '), out: sol.outIdx, ach: hdg(sol.acHeading), drop: sol.dropIdx, L: Math.round(sol.vec.length), auto: isv().vecAutoH != null }; }")
    print(r, round(dt, 1), 's')
    t.ok(r['out'] == [] and r['auto'] and 'cap avion' in r['txt'] and r['drop'] in (0, 5), 'cap 020 seul : vecteur tourné, vert ou rouge sur la trace, toute la file dedans')
    t.ok(r['ach'] in ('340° M', '330° M', '350° M'), 'le plus face au vent (' + r['ach'] + ')')
    # cap avion fixé à la main : pas tourné
    page.evaluate("() => { const I = isv(); I.capManual = trueOf(20); I.vecHeading = trueOf(104); I.vecAutoH = null; I.dropId = null; solKey = null; compute(); window.__txt = []; const sv = window.__sv; Calc.solve = (inp, ...a) => { if (inp.capManual != null && Math.abs(((inp.capManual - trueOf(20) + 540) % 360) - 180) > 1) return { ok: false }; return sv(inp, ...a); }; }")
    page.evaluate("async () => { await coverSearch(); Calc.solve = window.__sv; }")
    r = page.evaluate("() => ({ txt: window.__txt.join(' | '), vh: hdg(isv().vecHeading) })"); print(r)
    t.ok(r['vh'] == '104° M' and 'fixé à la main' in r['txt'], 'cap avion fixé à la main : gardé, et la fenêtre le dit')
    return t
t, errs = run(fn); t.end(errs)
