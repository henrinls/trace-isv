import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok && vecHit && vecHit.h && vecHit.h.getElement()', timeout=8000)
    r = page.evaluate("""async () => { const el = vecHit.h.getElement(), b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      const cm = (pt) => el.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: pt }));
      cm('touch'); await new Promise(r => setTimeout(r, 100)); const a = !!document.getElementById('lpMenu');
      el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] }));
      cm(''); await new Promise(r => setTimeout(r, 100)); const b2 = !!document.getElementById('lpMenu');
      el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })] }));
      lastTouchT = 0; cm('mouse'); await new Promise(r => setTimeout(r, 100)); const c = !!document.getElementById('lpMenu'); LPMove.close(); return [a, b2, c]; }""")
    print(r)
    t.ok(not r[0], 'contextmenu au doigt (pointerType touch) : pas de menu')
    t.ok(not r[1], 'contextmenu juste après un toucher : pas de menu')
    t.ok(r[2], 'clic droit à la souris : menu')
    return t
t, errs = run(fn); t.end(errs)
