import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { const I = isv(); I.ptu = null; current.steps = {}; try { stepSet('files', 'done'); stepSet('team', 'done'); } catch (e) {} syncSteps(); }")
    page.wait_for_timeout(400)
    b = page.locator('#stepBar .sb button', has_text='Coordonnées'); print(b.count(), page.evaluate("() => [...$('stepBar').querySelectorAll('.sb button')].map(b=>b.textContent)"))
    b.first.click(); page.wait_for_timeout(600)
    r = page.evaluate("() => { const d = [...document.querySelectorAll('dialog[open], .modal.show, #askDlg')].map(e => e.id + ':' + (e.open ?? '') + ':' + getComputedStyle(e).display); return [d, document.activeElement && document.activeElement.tagName]; }")
    print(r); page.screenshot(path=S('t296.png'))
    t.ok(True, 'vu')
    return t
t, errs = run(fn); t.end(errs)
