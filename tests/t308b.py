# v0.94.28-29 : lecture du SUP AIP réel 003/24 (ZRT DSV Solenzara)
import sys, json; from base import *
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    r = page.evaluate("""async () => { const L = await new Promise((res, rej) => { if (window.pdfjsLib) return res(window.pdfjsLib); const s = document.createElement('script'); s.src = 'vendor/pdfjs/pdf.min.js'; s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; res(pdfjsLib); }; s.onerror = rej; document.head.append(s); });
      const buf = await (await fetch('tests/donnees/20240104_SUP_AIP_003-24_ZRT_DSV_Solenzara.pdf')).arrayBuffer(), doc = await L.getDocument({ data: buf }).promise, P = SupAip.parse((await SupAip.itemsOf(doc)).items);
      return { num: P.num, from: P.from, to: P.to, zones: P.zones.map(z => ({ name: z.name, n: z.pts.length, lo: z.lo, hi: z.hi, warn: z.warn, ex: (z.ex || []).map(e => ({ n: e.pts.length, lo: e.lo, hi: e.hi })), first: z.pts.slice(0, 2) })) }; }""")
    print(json.dumps(r, ensure_ascii=False)[:600])
    t.ok(r['num'] == '003/24' and r['from'] == '2024-01-29' and r['to'] == '2024-02-01', 'v0.94.29 : numéro et période (date sans année = année de la suivante)')
    z = r['zones']; t.ok(len(z) == 1 and z[0]['name'] == 'ZRT DSV SOLENZARA', 'nom de la zone = intitulé seul')
    t.ok(z and z[0]['n'] == 6 and z[0]['lo'] == 'SFC' and z[0]['hi'] == 'FL 245', 'contour de 6 points, SFC / FL 245')
    t.ok(z and len(z[0]['ex']) == 1 and z[0]['ex'][0]['hi'] == '5000ft AMSL' and z[0]['ex'][0]['n'] > 10, 'volume exclu à part (SFC / 5000 ft AMSL, arc interpolé)')
    return t
t, errs = run(fn); t.end(errs)
