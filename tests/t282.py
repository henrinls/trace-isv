import sys; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async () => { await window.pwSetLines('x.kml', [{ k: 'line', v: '', p: [[43.1, -0.6], [43.2, -0.5]] }]);
      let shared = null; window.shareJson = async (o) => { shared = o; }; window.ask = async () => 'test';
      await exportKind('zone'); const zid = current.id, v = shared && shared.pw && shared.pw[zid];
      const d = JSON.parse(JSON.stringify(shared)); d.zones[0].id = 'zcopy'; d.pw = { zcopy: v }; impZonesData(d); await new Promise(r => setTimeout(r, 300));
      const w = await window.pwOf('zcopy'); return [!!v, v && v.lines.length, w && w.lines.length]; }""")
    t.ok(r == [True, 1, 1], f'export du lieu : lignes jointes ; import : lignes rangées pour le lieu {r}')
    return t
t, errs = run(fn); t.end(errs)
