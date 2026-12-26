import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    t.ok(page.evaluate("() => $('jumpBox').classList.contains('hidden')"), 'ISV déjà posée : pas de fenêtre date au lancement')
    page.evaluate("() => { Object.keys(localStorage).filter(k => k.startsWith('isv.') && !/^isv\\.(profile|author|basemap)/.test(k)).forEach(k => localStorage.removeItem(k)); location.reload(); }")
    page.wait_for_timeout(2500)
    r = page.evaluate("() => [!$('jumpBox').classList.contains('hidden'), $('stepBar').classList.contains('hidden') || getComputedStyle($('stepBar')).display === 'none']")
    t.ok(r[0] and r[1], f'après Tout effacer : la fenêtre date, heure, FL s\x27ouvre d\x27abord, bandeau jaune caché {r}')
    page.click('#jumpOk'); page.wait_for_timeout(600)
    r = page.evaluate("() => [$('jumpBox').classList.contains('hidden'), !$('stepBar').classList.contains('hidden'), $('stepBar').innerText.slice(0, 40), isv().whenAsked]")
    t.ok(r[0] and r[1] and 'Fichiers du lieu' in r[2] and r[3], f'OK : puis l\x27étape 1 {r}')
    page.evaluate("() => location.reload()"); page.wait_for_timeout(2500)
    t.ok(page.evaluate("() => $('jumpBox').classList.contains('hidden')"), 'au lancement suivant : plus demandé')
    return t
t, errs = run(fn); t.end(errs)
