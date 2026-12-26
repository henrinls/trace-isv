import sys, json; from base import *
CH = "(lbl) => { const b = [...document.querySelectorAll('#chBtns button')].find(x => x.textContent.includes(lbl)); if (!b) return [...document.querySelectorAll('#chBtns button')].map(x => x.textContent); b.click(); return 'ok'; }"
def chtext(page): return page.evaluate("() => $('chDlg').classList.contains('hidden') ? null : $('chText').textContent + ' | ' + [...document.querySelectorAll('#chBtns button')].map(x => x.textContent).join(' / ')")
def mapclick(page, lat, lng): page.evaluate("([a, b]) => map.fire('click', { latlng: L.latLng(a, b) })", [lat, lng]); page.wait_for_timeout(700)
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("() => ({ z: !!isv().ozmt, cz: current.zmt, name: isv().name, nz: zones.length })")
    t.ok(r['z'] and r['cz'] is None, f"migration : ZMT de la zone recopiée dans l'ISV, plus de ZMT de lieu {r}")
    t.ok(r['name'].startswith('Oloron · ') and ' h · FL ' in r['name'], f"nom automatique « Lieu · date heure · FL » : {r['name']}")
    # barre d'onglets
    page.click('#qBrief'); page.wait_for_timeout(200); on = page.evaluate("() => [...document.querySelectorAll('#tabBar .on')].map(b => b.dataset.t)")
    page.click('#qBrief'); page.wait_for_timeout(200); off = page.evaluate("() => $('sheet').classList.contains('hidden')")
    t.ok(on == ['brief'] and off, f'barre : Briefing allumé puis refermé ({on}, fermé={off})')
    # nouvelle ISV, même ZMT
    page.click('#btnZones'); page.click('#btnNewIsv'); page.wait_for_timeout(300)
    t.ok('Même ZMT que' in (chtext(page) or ''), 'question « Même ZMT que … ? »')
    page.evaluate(CH, 'Même ZMT'); page.wait_for_timeout(500)
    r = page.evaluate("() => ({ n: current.isvs.length, same: Calc.dist(current.isvs[0].ozmt, isv().ozmt), pl: placing })")
    t.ok(r['n'] == 2 and r['same'] < 1 and r['pl'] == 'P', f'même ZMT : 2e ISV, ZMT recopiée, pose du PTU {r}')
    page.evaluate("() => { placing = null; placeBanner(); }")
    # nouvelle ISV, autre ZMT à 12 km : rangée dans Oloron
    page.click('#btnZones'); page.click('#btnNewIsv'); page.wait_for_timeout(300); page.evaluate(CH, 'Autre ZMT'); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => !$('nzDlg').classList.contains('hidden')"), 'autre ZMT : fenêtre « où ? »')
    page.click('#nzMap'); page.wait_for_timeout(300)
    mapclick(page, 43.27, -0.56); q = chtext(page) or ''
    t.ok('Ranger dans Oloron' in q and 'Nouveau lieu' in q, f'ZMT à 12 km : « Ranger dans Oloron / Nouveau lieu » ({q})')
    page.evaluate(CH, 'Ranger dans Oloron'); page.wait_for_timeout(500)
    r = page.evaluate("() => ({ n: current.isvs.length, nz: zones.length, lieu: current.name })")
    t.ok(r['n'] == 3 and r['nz'] == 1, f'rangée dans Oloron {r}')
    page.evaluate("() => { placing = null; placeBanner(); }")
    # nouvelle ISV, autre ZMT à 300 km : nom du lieu demandé, nouveau lieu
    page.click('#btnZones'); page.click('#btnNewIsv'); page.wait_for_timeout(300); page.evaluate(CH, 'Autre ZMT'); page.wait_for_timeout(300); page.click('#nzMap'); page.wait_for_timeout(300)
    mapclick(page, 43.69, 6.68); page.wait_for_timeout(400)
    dlg = page.evaluate("() => $('dialog').classList.contains('hidden') ? null : [$('dlgText').textContent, $('dlgInput').value]")
    t.ok(dlg and 'Nom du lieu' in dlg[0], f'ZMT à 300 km : nom du lieu demandé ({dlg})')
    page.fill('#dlgInput', 'Canjuers'); page.click('#dlgOk'); page.wait_for_timeout(1200)
    r = page.evaluate("() => ({ lieu: current.name, n: current.isvs.length, nz: zones.length, olo: zones.find(z => z.name === 'Oloron').isvs.length, name: isv().name })")
    t.ok(r['lieu'] == 'Canjuers' and r['n'] == 1 and r['nz'] == 2 and r['olo'] == 3 and r['name'].startswith('Canjuers · '), f'nouveau lieu Canjuers, ISV déplacée {r}')
    page.evaluate("() => { placing = null; placeBanner(); }")
    # liste par lieu
    page.click('#btnZones'); page.wait_for_timeout(300)
    tree = page.evaluate("() => [...document.querySelectorAll('#isvTree .lieuH .ln, #isvTree .zn')].map(x => x.textContent.trim().slice(0, 40))")
    page.screenshot(path=S('t272a.png'))
    t.ok(tree.count('Canjuers') == 1 and tree.count('Oloron') == 1 and len(tree) == 6, f'liste : 2 lieux, 4 ISV {tree}')
    # ouvrir une ISV d'Oloron depuis la liste
    page.evaluate("() => { const li = [...document.querySelectorAll('#isvTree .zn')].find(x => x.textContent.startsWith('Oloron')); li.click(); }"); page.wait_for_timeout(800)
    t.ok(page.evaluate("() => current.name") == 'Oloron', 'ouvrir une ISV d\'un autre lieu charge ce lieu')
    # FL : H1 / H2 côte à côte
    page.evaluate("() => { const A = current.isvs[0], B = current.isvs[1]; A.when = B.when = '2026-12-23T10:00'; A.fl = 180; B.fl = 295; persist(); }")
    page.click('#btnZones'); page.wait_for_timeout(300)
    names = page.evaluate("() => [...document.querySelectorAll('#isvTree .zn')].map(x => x.firstChild.textContent.trim())")
    i295 = next(i for i, n in enumerate(names) if 'FL 295' in n and '23/12' in n); i180 = next(i for i, n in enumerate(names) if 'FL 180' in n and '23/12' in n)
    t.ok(any('(1)' in n for n in names) or len(set(names)) == len(names), f'noms identiques numérotés {names}')
    t.ok(i180 == i295 + 1, f'H1 (FL 295) puis H2 (FL 180) côte à côte {names}')
    page.click('#isvMenuX')
    # ZMT déplacée loin : « Rester dans Oloron ? »
    page.evaluate("() => openIsv(current.isvs[0].id)"); page.wait_for_timeout(300)
    page.evaluate("() => { lieuCheck(isv(), { lat: 44.5, lng: 1.4 }); }"); page.wait_for_timeout(300); q = chtext(page) or ''
    t.ok('Rester dans Oloron' in q and 'Nouveau lieu' in q, f'ZMT déplacée à 150 km : question ({q[:120]})')
    page.evaluate(CH, 'Rester dans Oloron'); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => current.name") == 'Oloron', 'reste dans Oloron')
    # calque KML typé ZRT : ne compte plus
    r = page.evaluate("() => { current.zrt.push({ id: 'k1', name: 'zrt main', kind: 'zrt', show: true, lines: [{ c: true, p: [[43, -1], [43.4, -1], [43.4, 0], [43, 0]] }] }); const n = aipZrtZones().length; current.zrt.push({ id: 'k2', name: 'SUP', kind: 'zrt', show: true, sup: { num: '1/26', from: '2020-01-01', to: '2030-01-01' }, lines: [{ c: true, p: [[43, -1], [43.4, -1], [43.4, 0], [43, 0]], lo: 'SFC', hi: 'FL 195' }] }); const m = aipZrtZones().length; current.zrt = current.zrt.filter(z => z.id !== 'k1' && z.id !== 'k2'); return [n, m]; }")
    t.ok(r == [0, 1], f'couverture : calque KML ignoré, SUP AIP compté {r}')
    return t
t, errs = run(fn); t.end(errs)
