import sys; from base import *
def fn(page):
    t = T(); page.set_viewport_size({'width': 393, 'height': 852}); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => { openSheet('isv'); stepOpenTo('team'); }"); page.wait_for_timeout(500)
    r = page.evaluate("() => { const s = document.querySelector('#teamList .pcan'), o = [...s.options].map(x => x.textContent), cv = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(s); cv.font = cs.fontSize + ' ' + cs.fontFamily; return [o, Math.round(cv.measureText(s.options[s.selectedIndex].textContent).width), s.clientWidth]; }")
    t.ok(any(x == 'Ph 400' for x in r[0]) and any(x == 'Ph 490' for x in r[0]) and r[1] + 30 <= r[2], f'« Ph 400 » / « Ph 490 », texte entier dans la liste {r}')
    page.evaluate("() => document.querySelector('#teamList .pcan').scrollIntoView({block:'center'})"); page.screenshot(path=S('t292.png'))
    return t
t, errs = run(fn); t.end(errs)
