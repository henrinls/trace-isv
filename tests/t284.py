import sys; from base import *
SW = """(a) => { const [sel, dx, dy] = a, el = document.querySelector(sel), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(10, r.height / 2);
  const T = (X, Y) => new Touch({ identifier: 1, target: el, clientX: X, clientY: Y });
  el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [T(x, y)], changedTouches: [T(x, y)] }));
  el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [T(x + dx, y + dy)] })); return lastTab; }"""
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => openSheet('isv')"); page.wait_for_timeout(400)
    t.ok(page.evaluate("() => [...document.querySelectorAll('#sheet .tabs [data-tab]')].every(b => !b.offsetWidth)"), 'plus d\x27onglets bleus dans la fenêtre')
    r = page.evaluate("() => { const b = $('btnClose').getBoundingClientRect(), g = $('grab').getBoundingClientRect(); return [b.width > 0, b.top >= g.top - 1, b.bottom <= g.bottom + 2, getComputedStyle($('sheet')).getPropertyValue('--h3top')]; }")
    t.ok(r[0] and r[1] and r[2] and r[3].strip() == '24px', f'✕ dans la poignée, titres collés sous la poignée {r}')
    page.screenshot(path=S('t284.png'))
    t.ok(page.evaluate(SW, ['#stepList .sth', -120, 10]) == 'brief', 'glisser vers la gauche : Prépa ISV → Briefing')
    t.ok(page.evaluate(SW, ['#tab-brief h3', -120, 5]) == 'brief', 'au bout : reste sur Briefing')
    t.ok(page.evaluate(SW, ['#tab-brief h3', 130, 5]) == 'isv', 'glisser vers la droite : Briefing → Prépa ISV')
    t.ok(page.evaluate(SW, ['#stepList .sth', 110, 0]) == 'params', 'Prépa ISV → Param.')
    t.ok(page.evaluate(SW, ['#tab-params h3', -60, 0]) == 'params', 'geste trop court : rien')
    t.ok(page.evaluate(SW, ['#tab-params h3', -100, 90]) == 'params', 'geste plutôt vertical (défilement) : rien')
    t.ok(page.evaluate(SW, ['#tab-params input', -150, 0]) == 'params', 'depuis un champ : rien')
    page.click('#btnClose'); t.ok(page.evaluate("() => $('sheet').classList.contains('hidden')"), '✕ ferme la fenêtre')
    return t
t, errs = run(fn); t.end(errs)
