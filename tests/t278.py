import sys; from base import *
ZIP = D('export_xml_bd_sia_2026-11-26-v03.zip')
def fn(page):
    t = T(); page.wait_for_function('() => sol && sol.ok', timeout=8000)
    page.evaluate("() => openSheet('isv')"); page.set_input_files('#zfFile', ZIP); page.wait_for_selector('#zfDlg:not(.hidden)', timeout=30000); page.click('#zdOk')
    page.evaluate("() => closeSheet()"); page.wait_for_function("() => !!aipNow() && aipNow().ok", timeout=30000)
    n1 = page.evaluate("() => aipBrief().length")
    page.evaluate("() => { current.show.aip = false; persist(); redraw(); }"); page.wait_for_timeout(1500)
    n2 = page.evaluate("() => aipBrief().length"); b = page.evaluate("() => briefSections().some(x => x.aip && x.rows.length)")
    t.ok(n1 > 0 and n2 == n1 and b, f'Espace aérien dans le Briefing même zones masquées ({n1} / {n2}, section {b})')
    return t
t, errs = run(fn); t.end(errs)
