"""Banc d'essai de trace-isv : Chromium sans écran (Playwright) sur l'appli servie en local.
run(fn, zone=…) ouvre l'appli, importe un lieu (export JSON de l'appli ; Oloron par défaut, zone=None = appli vide), l'ouvre, puis appelle fn(page).
Hors localhost, tout est bloqué, sauf :
  - relief=False (défaut) : toute tuile d'altitude « terrarium » = dem250.png (terrain PLAT à 250 m) ;
  - relief=True : altitudes, API d'altitude d'Open-Meteo et fond de carte tirés du SRTM de la Corse (relief_tuiles.py),
    vents d'Open-Meteo simulés par wxgen.py (wxgen.CFG = direction et vent max).
D(nom) = fichier de tests/donnees ; S(nom) = fichier de sortie dans tests/sorties (captures, PDF ; ignoré par git) ;
VER = version lue dans app.js (les tests comparent VERSION à VER, rien à changer à chaque version)."""
import sys, os, json, re, time, socket, subprocess
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
PORT = int(os.environ.get('ISV_PORT', 8811))
def D(n): return os.path.join(HERE, 'donnees', n)
def S(n): os.makedirs(os.path.join(HERE, 'sorties'), exist_ok=True); return os.path.join(HERE, 'sorties', n)
VER = re.search(r"const VERSION = '([^']+)'", open(os.path.join(ROOT, 'app.js'), encoding='utf-8').read()).group(1)

def serve():
    """serveur HTTP sur la racine du dépôt (lancé une fois, reste en tâche de fond)"""
    s = socket.socket()
    try:
        s.settimeout(0.5); s.connect(('127.0.0.1', PORT)); return
    except OSError: pass
    finally: s.close()
    subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(50):
        time.sleep(0.1)
        try: socket.create_connection(('127.0.0.1', PORT), 0.3).close(); return
        except OSError: pass

def _relief_route(r):
    import wxgen, relief_tuiles as RT
    from urllib.parse import urlparse, parse_qs
    u = r.request.url; m = re.search(r'/(\d+)/(\d+)/(\d+)(?:\.png)?(?:\?.*)?$', u); H = {'Access-Control-Allow-Origin': '*'}
    if 'open-meteo.com' in u and '/elevation' in u:
        q = parse_qs(urlparse(u).query); la = [float(v) for v in q['latitude'][0].split(',')]; lo = [float(v) for v in q['longitude'][0].split(',')]
        return r.fulfill(body=json.dumps({'elevation': [round(float(v), 1) for v in RT.sample(la, lo)]}), content_type='application/json', headers=H)
    if 'open-meteo.com' in u: return wxgen.wx(r)
    if m and 'terrarium' in u: z, x, y = map(int, m.groups()); return r.fulfill(body=RT.terrarium(z, x, y), content_type='image/png', headers=H)
    if m and 'arcgisonline' in u: z, y, x = map(int, m.groups()); return r.fulfill(body=RT.shade(z, x, y), content_type='image/png', headers=H)
    return r.abort()

def run(fn, zone='oloron', vp=(1280, 900), mobile=False, dem=True, relief=False, scale=None):
    serve()
    if zone == 'oloron': zone = D('20261210_Oloron.json')   # zone=None : aucun lieu importé (appli vide)
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('ISV_CHANNEL') or None, args=(['--js-flags=--stack-size=' + os.environ['STK']] if os.environ.get('STK') else []))
        ctx = b.new_context(viewport={'width': vp[0], 'height': vp[1]}, device_scale_factor=scale or (2 if mobile else 1), has_touch=mobile, is_mobile=mobile, service_workers='block')
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('PAGE ' + str(e) + ' @ ' + (e.stack or '')[:400]))
        page.on('console', lambda m: errs.append('CONS ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'net::' not in m.text else None)
        DEM = open(D('dem250.png'), 'rb').read()
        if relief: page.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url or 'localhost' in r.request.url else _relief_route(r))
        else: page.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else (r.fulfill(body=DEM, content_type='image/png', headers={'Access-Control-Allow-Origin': '*'}) if dem and 'terrarium' in r.request.url else r.abort()))
        page.goto(f'http://localhost:{PORT}/index.html'); page.wait_for_timeout(800)
        page.evaluate("() => { try { openWhenFirst = () => {}; whenFirst = false; $('jumpBox').classList.add('hidden'); syncSteps(); } catch (e) {} }")
        if zone:
            page.set_input_files('#importZonesFile', zone); page.wait_for_timeout(500)
            zid = json.load(open(zone))['zones'][0]['id']
            page.evaluate(f"() => {{ loadZone('{zid}'); }}"); page.wait_for_timeout(1500)
        res = fn(page)
        b.close(); return res, errs

class T:
    def __init__(s): s.n = 0; s.bad = 0
    def ok(s, c, t): s.n += 1; s.bad += 0 if c else 1; print(('OK  ' if c else 'ERR ') + t)
    def end(s, errs): print(f'{s.n - s.bad}/{s.n}', 'ERREURS:', 'aucune' if not errs and not s.bad else errs[:6])
