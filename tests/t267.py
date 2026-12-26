import sys, json, time; from base import *; from wx22 import wx
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
t = T()
def fn(page):
    page.wait_for_function('() => sol && sol.ok', timeout=8000)
    t.ok(page.evaluate("() => VERSION") == VER, 'version')
    page.evaluate("() => { openSheet('isv'); }"); page.wait_for_timeout(300)
    page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk')
    page.route('**/*open-meteo.com/**', wx)
    page.evaluate("async () => { closeSheet(); const I = isv(); current.net = Object.assign({}, current.net, { wx: true }); current.when = '2026-12-22T09:00'; I.fl = 295; I.manual = null; I.capManual = null; I.keepH = false; I.vecHeading = null; persist(); await ensureWx(true); solKey = null; compute(); draw(); }")
    page.wait_for_function("() => !!aipNow()", timeout=20000); page.wait_for_timeout(500)
    page.evaluate("() => { window.__txt = []; window.__cvLog = []; choose = async (txt, b) => { window.__txt.push(txt); return b && b.length ? 'ok' : null; }; }")
    t0 = time.time(); page.evaluate("async () => { await coverSearch(); }"); dt = time.time() - t0
    r = page.evaluate("() => { solKey = null; compute(); return { log: window.__cvLog, txt: window.__txt.join(' | '), fl: isv().fl, out: sol.outIdx, cap: hdg(sol.cap), ach: hdg(sol.acHeading), len: Math.round(sol.length) }; }")
    print(r, round(dt, 1), 's')
    t.ok(r['out'] == [] and 'entièrement couverte' in r['txt'], 'Oloron, vent fort, FL 295 : une trace couverte est trouvée, toute la file dans la zone')
    t.ok(r['fl'] < 295 and 'FL' in r['txt'], 'trouvée en baissant le FL (' + str(r['fl']) + ')')
    t.ok(dt < 120, 'durée raisonnable (' + str(round(dt)) + ' s)')
    return t
t, errs = run(fn); t.end(errs)
