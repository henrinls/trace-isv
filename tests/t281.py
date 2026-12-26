import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => openSheet('isv')")
    t.ok(page.evaluate("() => ['btnPwGet','btnPwDel','btnPwExp','btnPwImp'].every(id => !document.getElementById(id))"), 'plus de boutons Télécharger / Retirer / Exporter / Importer')
    page.set_input_files('#zfFile', [D('Lignes_RTE_63kV.kml'), D('chemins.gpx')]); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=20000)
    rep = page.evaluate("() => $('zdRep').innerText"); page.click('#zdOk'); page.wait_for_timeout(600)
    r = page.evaluate("() => [window.pwSrc(), isv().layers.map(l => l.name)]")
    t.ok(r[0] and r[0]['src'] == 'import' and r[0]['n'] == 1 and 'chemins' in r[1] and 'Lignes_RTE_63kV' not in r[1], f'KML de lignes → lignes électriques, GPX ordinaire → calque {r} {rep[:200]}')
    opt = page.evaluate("() => { const s = [...$('zfStatus').querySelectorAll('.zfs')].find(d => d.firstChild.textContent === 'Lignes électriques').querySelector('select'); return [s.value, [...s.options].map(o => o.textContent)]; }")
    t.ok(opt[0] == 'f' and any('Lignes_RTE_63kV' in o for o in opt[1]), f'ligne de l\x27état : fichier importé {opt}')
    page.evaluate("() => { const s = [...$('zfStatus').querySelectorAll('.zfs')].find(d => d.firstChild.textContent === 'Lignes électriques').querySelector('select'); s.value = '0'; s.dispatchEvent(new Event('change')); }"); page.wait_for_timeout(600)
    t.ok(page.evaluate("() => window.pwSrc() === null && !current.net.pw"), '« Ne pas afficher » efface les lignes gardées')
    t.ok(page.evaluate("() => !document.querySelector('#stepList > li[data-id=team] .sbtn button.go')"), 'étape Équipe : plus de bouton Aller')
    return t
t, errs = run(fn); t.end(errs)
