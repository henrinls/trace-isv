import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000); page.wait_for_timeout(400)
    page.click('#qIsv'); page.wait_for_timeout(400)
    r = page.evaluate("() => { const L = [...document.querySelectorAll('#stepList > li')].filter(l => l.style.display !== 'none'); return { n: L.length, t: L.map(l => l.querySelector('.sn').textContent), open: L.filter(l => l.classList.contains('open')).map(l => l.dataset.id), cur: (document.querySelector('#stepList > li.cur') || {}).dataset }; }")
    t.ok(r['n'] == 14 and r['t'][0].startswith('1. Fichiers') and r['t'][4].startswith('5. Vecteur'), f"14 étapes dans l'ordre {r['t']}")
    t.ok(r['open'] == ['files'], f"seule l'étape en cours est dépliée {r['open']}")
    loc = page.evaluate("() => ({ fl: $('v_fl').closest('#stepList > li').dataset.id, alt: [...document.querySelectorAll('#tab-isv h3')].find(h => h.textContent.startsWith('Altimétrie')).closest('#stepList > li').dataset.id, zmt: $('btnPlaceZ').closest('#stepList > li').dataset.id, ptu: $('btnPlaceP').closest('#stepList > li').dataset.id, team: $('teamCount').closest('#stepList > li').dataset.id, files: $('zfList').closest('#stepList > li').dataset.id, zdr: $('x_zdr').closest('#stepList > li').dataset.id, zpn: $('x_zpn').closest('#stepList > li').dataset.id, pts: !$('ptList').closest('#stepList') })")
    t.ok(loc == {'fl': 'vec', 'alt': 'vec', 'zmt': 'zmt', 'ptu': 'ptu', 'team': 'team', 'files': 'files', 'zdr': 'zdr', 'zpn': 'zpn', 'pts': True}, f'réglages rangés dans leur étape {loc}')
    page.click('#stepAllOpen'); page.wait_for_timeout(200); n1 = page.evaluate("() => document.querySelectorAll('#stepList > li.open').length")
    page.click('#stepAllClose'); page.wait_for_timeout(200); n0 = page.evaluate("() => document.querySelectorAll('#stepList > li.open').length")
    t.ok(n1 == 14 and n0 == 0, f'Tout déplier ({n1}) / Tout replier ({n0})')
    page.click('#stepList > li[data-id=vec] .sth'); page.wait_for_timeout(200)
    r = page.evaluate("() => { const li = document.querySelector('#stepList > li[data-id=vec]'); return [li.classList.contains('open'), [...li.querySelectorAll('.sbtn button')].map(b => b.textContent), li.querySelector('.ssum').textContent]; }")
    t.ok(r[0] and 'Passer' in r[1] and 'cap avion' in r[2], f'déplier Vecteur : boutons et résumé {r}')
    page.click("#stepList > li[data-id=vec] .sbtn button:has-text('Passer')"); page.wait_for_timeout(300)
    r = page.evaluate("() => { const li = document.querySelector('#stepList > li[data-id=vec]'); return [li.className, getComputedStyle(li.querySelector('.sn')).color]; }")
    t.ok('skip' in r[0] and r[1] == 'rgb(153, 153, 153)', f'Passer : titre gris {r}')
    # ⓘ du bandeau : ouvre l'étape dépliée
    page.evaluate("() => closeSheet()"); page.wait_for_timeout(300)
    page.evaluate("() => { $('stepBar').querySelector('.sinfo').click(); }"); page.wait_for_timeout(400)
    r = page.evaluate("() => [!$('sheet').classList.contains('hidden'), [...document.querySelectorAll('#stepList > li.open')].map(l => l.dataset.id)]")
    t.ok(r[0] and 'files' in r[1], f"ⓘ du bandeau : Prépa ISV ouverte, étape dépliée {r}")
    # goSec vers Altimétrie : déplie Vecteur
    page.evaluate("() => { closeSheet(); goSec('isv', 'Altimétrie'); }"); page.wait_for_timeout(500)
    t.ok(page.evaluate("() => document.querySelector('#stepList > li[data-id=vec]').classList.contains('open')"), 'aller à Altimétrie déplie l\'étape Vecteur')
    # Briefing : Export en haut
    page.click('#qBrief'); page.wait_for_timeout(300)
    t.ok(page.evaluate("() => { const T = $('tab-brief'); return T.querySelector('h3').textContent === 'Export' && T.querySelector('#btnPdf').compareDocumentPosition($('briefSteps')) & Node.DOCUMENT_POSITION_FOLLOWING; }"), 'Briefing : Export en haut')
    return t
t, errs = run(fn); t.end(errs)
