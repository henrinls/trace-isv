import sys; from base import *
SETUP = "async () => { const I = isv(); current.net = Object.assign(ZF.NET_NONE(), { alt: true }); current.when = '2026-12-23T10:00'; I.when = current.when; persist(); await ensureWx(false); solKey = null; compute(); draw(); }"
DROPGRIB = "async () => { for (const f of current.files.filter(f => f.type === 'wx')) await ZF.removeFile(f.id); ZF.MEM.grib.clear(); ZF.MEM.key = null; ZF.dataChanged(true); await ZF.load(); }"
IMP = """async (o) => { let err = null; const st = window.toast; window.toast = m => { if (/impossible/i.test(m)) err = m; return st(m); };
  const before = current.isvs.length; impAny(o); await new Promise(r => setTimeout(r, 2500)); window.toast = st;
  const saved = JSON.parse(localStorage.getItem('isv.zones')).some(z => z.isvs.some(i => i.id === current.cur)), W = wxFor(current.when.slice(0, 10));
  return [err, saved, current.isvs.length - before, sol && sol.ok && Math.round(sol.length), W && W.src, current.files.filter(f => f.type === 'wx').length]; }"""
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => openSheet('isv')")
    page.set_input_files('#zfFile', [D('20261223_Oloron_vent_285_40ms.grib2')]); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=20000); page.click('#zdOk'); page.wait_for_timeout(800)
    page.evaluate(SETUP); page.wait_for_timeout(1500)
    L0 = page.evaluate("() => Math.round(sol.length)")
    new = page.evaluate("() => JSON.stringify(isvExportObj(passTeams(isv()), 'x'))")
    old = page.evaluate("() => { const o = isvExportObj(passTeams(isv()), 'x'); delete o.gribs; o.wx = wxFor(current.when.slice(0, 10)); return JSON.stringify(o); }")
    t.ok(len(new) < 1.5e6 and len(old) > 4e6, f'export avec GRIB : {len(new)} caractères (avant : {len(old)})')
    page.evaluate(DROPGRIB); page.wait_for_timeout(500)
    r = page.evaluate(IMP, __import__('json').loads(new))
    t.ok(r[0] is None and r[1] and r[2] == 1 and r[3] == L0 and r[4] == 'grib' and r[5] == 1, f'import (lieu sans le GRIB) : enregistré, GRIB rangé dans le lieu, même trace {r} {L0}')
    page.evaluate(DROPGRIB); page.wait_for_timeout(500)
    r = page.evaluate(IMP, __import__('json').loads(old))
    t.ok(r[0] is None and r[1] and r[2] == 1 and r[3] == L0 and r[4] == 'grib', f'ancien export (grille dans wx) relu et rangé {r}')
    # Exporter… : liste à cocher
    page.evaluate("() => { window.__sh = null; window.shareJson = async (o, n) => { window.__sh = [o, n]; }; window.ask = async () => 'Henri'; }")
    page.evaluate("() => { exportPick(); }"); page.wait_for_timeout(300)
    r = page.evaluate("() => [!$('expDlg').classList.contains('hidden'), $('exList').querySelectorAll('label.grp').length, $('exList').querySelectorAll('label.sub').length, $('exList').querySelectorAll('label.sub input:checked').length, $('exOk').textContent]")
    t.ok(r[0] and r[1] >= 1 and r[2] >= 3 and r[3] == 1, f'liste par lieu, ISV ouverte cochée {r}')
    page.click('#exAll'); page.click('#exOk'); page.wait_for_timeout(1500)
    r = page.evaluate("() => { const [o, n] = window.__sh || [null, '']; return [n, o && o.zones.length, o && o.zones.reduce((s, z) => s + z.isvs.length, 0), o && Object.keys(o.gribs).length, o ? JSON.stringify(o).length : 0]; }")
    t.ok(r[1] and r[1] >= 1 and r[3] >= 1 and r[4] < 2e6, f'export coché : un fichier {r}')
    # réimport : rien n'est doublé ; puis une ISV supprimée revient dans son lieu
    o = page.evaluate("() => JSON.parse(JSON.stringify(window.__sh[0]))")
    r = page.evaluate("async (o) => { const n0 = current.isvs.length; impAny(o); await new Promise(r => setTimeout(r, 800)); return [n0, current.isvs.length]; }", o)
    t.ok(r[0] == r[1], f'réimport du même fichier : rien en double {r}')
    r = page.evaluate("async (o) => { const z = o.zones.find(z => z.id === current.id), gone = current.isvs.find(i => i.id !== current.cur && !i.link); current.isvs = current.isvs.filter(i => i !== gone); persist(); const n0 = current.isvs.length; impAny(o); await new Promise(r => setTimeout(r, 800)); return [n0, current.isvs.length, current.isvs.some(i => i.id === gone.id)]; }", o)
    t.ok(r[1] == r[0] + 1 and r[2], f'une ISV effacée revient dans son lieu d\x27origine {r}')
    t.ok(page.evaluate("() => !document.getElementById('btnExportZones') && !!document.querySelector('#isvMenu #btnWipe')"), 'Param. sans sauvegarde des lieux ; Tout effacer dans Mes ISV')
    return t
t, errs = run(fn); t.end(errs)
