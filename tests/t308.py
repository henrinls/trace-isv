import sys; from base import *
def fn(page):
    t = T(); page.set_viewport_size({ 'width': 393, 'height': 852 }); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("""() => { current.zrt.push({ id: 'zS', name: 'DSV', show: true, sup: { num: '003/24', from: '2024-02-01', to: '2024-02-01' }, lines: [{ c: true, n: 'des espaces aériens avec lesquels la ZRT interfère. LIMITES LATERALES ET VERTICALES ZRT DSV SOLENZARA', p: [[42,9],[42.1,9],[42.1,9.1]] }] }); persist(); }""")
    page.reload(); page.set_viewport_size({ 'width': 393, 'height': 852 }); page.wait_for_function('() => sol && sol.ok', timeout=8000); page.wait_for_timeout(1500)
    page.evaluate("() => { $('banner').classList.add('hidden'); window.placeSupBar(); }"); page.wait_for_timeout(200)
    r = page.evaluate("""() => { const b = $('supBar'), rb = b.getBoundingClientRect(), c = $('capInfo').getBoundingClientRect(), q = $('quick').getBoundingClientRect(), z = current.zrt.find(x => x.id === 'zS');
      const ov = (a, d) => !(a.right <= d.left || a.left >= d.right || a.bottom <= d.top || a.top >= d.bottom);
      return { disp: getComputedStyle(b).display, h: rb.height, st: b.style.top, txt: b.textContent.slice(0,40), shown: !b.classList.contains('hidden'), capOv: !$('capInfo').classList.contains('hidden') && ov(rb, c), qOv: ov(rb, q), top: rb.top, capBottom: c.bottom, name: z && z.lines[0].n }; }""")
    print(r)
    t.ok(r['shown'] and not r['capOv'] and not r['qOv'], f'avertissement SUP AIP hors période : ni sous le cadre des caps, ni sur la colonne de gauche {r}')
    t.ok(r['name'] == 'ZRT DSV SOLENZARA', f'nom d une zone de SUP AIP déjà importée nettoyé au chargement {r}')
    x = page.evaluate("""() => { const g = [42, 9, 42.2, 9, 42.2, 9.2, 42, 9.2], ex = [{ g: [42.05, 9.05, 42.15, 9.05, 42.15, 9.15, 42.05, 9.15], lo: AIP.parseLim('SFC'), hi: AIP.parseLim('5000 ft AMSL') }];
      const Z = [{ id: 'Z', t: 'ZRT', k: 'C', g, b: [42, 9, 42.2, 9.2], ex, v: [{ lo: AIP.parseLim('SFC'), hi: AIP.parseLim('FL 245'), hc: '', ht: '' }] }];
      const S = [{ lat: 42.1, lng: 9.1, zb: 0, zt: 3000, zn: 0, gnd: 0 }, { lat: 42.01, lng: 9.01, zb: 0, zt: 3000, zn: 0, gnd: 0 }, { lat: 42.1, lng: 9.1, zb: 2000, zt: 3000, zn: 2000, gnd: 0 }];
      const R = AIP.cross(Z, S, { fl: n => n * 30.48 }); return S.map(p => p.hole.map(h => h.map(Math.round))); }""")
    print(x)
    t.ok(len(x[0]) == 1 and x[0][0][0] == 0 and abs(x[0][0][1] - 1524) < 3 and not x[1] and not x[2], f'volume exclu SFC / 5000 ft : trou de 0 à 1524 m dans l exclusion, rien ailleurs ni au-dessus {x}')
    return t
t, errs = run(fn); t.end(errs)
