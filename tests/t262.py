import sys, json, re; from base import *
from urllib.parse import urlparse, parse_qs
MODE = {'m': 'gfs'}
def resp(route):
    u = route.request.url; q = parse_qs(urlparse(u).query); m = q.get('models', [''])[0]; d = q.get('start_date', [''])[0]
    H = {'Access-Control-Allow-Origin': '*'}
    if 'api.open-meteo.com' in u and '/elevation' not in u and MODE['m'] == 'future':
        return route.fulfill(status=400, body=json.dumps({'error': True, 'reason': "Parameter 'start_date' is out of allowed range from 2026-09-19 to 2027-01-05"}), content_type='application/json', headers=H)
    if 'historical-forecast-api' in u:
        vars_ = q['hourly'][0].split(','); n = len(q['latitude'][0].split(','))
        empty = MODE['m'] == 'none' or (m == 'ecmwf_ifs025' and MODE['m'] == 'gfs')
        def val(k):
            if empty: return None
            if 'geopotential' in k: p = int(re.findall(r'_(\d+)hPa', k)[0]); return round(44330 * (1 - (p / 1013.25) ** 0.19))
            if 'direction' in k: return 270
            if 'temperature' in k: return 5
            if 'humidity' in k: return 50
            return 12
        h = {'time': [f'{d}T{i:02d}:00' for i in range(24)]}
        for k in vars_: h[k] = [val(k)] * 24
        one = {'latitude': 43.2, 'longitude': -0.6, 'elevation': 250, 'hourly': h}
        return route.fulfill(body=json.dumps([one] * n if n > 1 else one), content_type='application/json', headers=H)
    return route.continue_()
def fn(page):
    t = T(); page.route('**/*open-meteo.com/**', resp); page.evaluate("() => { current.net = Object.assign({}, current.net, { wx: true }); }")
    v = page.evaluate("() => VERSION"); t.ok(v == VER, 'version ' + v)
    # dates comptées depuis aujourd'hui (le test ne vieillit plus) : −400 j archives, −30 j et aujourd'hui Météo-France, +6 j ECMWF
    k = page.evaluate("() => { const d = n => dayStr(new Date(Date.now() + n * 864e5)); return [wxSource(d(-400)).kind, wxSource(d(-30)).kind, wxSource(d(6)).kind, wxSource(d(0)).kind]; }")
    t.ok(k == ['hist', 'mf', 'ec', 'mf'], 'sources ' + str(k))
    t.ok(page.evaluate("() => ZF.netCat(new URL('https://historical-forecast-api.open-meteo.com/v1/forecast'))") == 'wx', 'archives = météo')
    MODE['m'] = 'gfs'
    r = page.evaluate("async () => { const R = await wxFetch(current, '2023-06-10'); return [R.model, R.nodes.length, R.nodes[0].h.wind_speed_500hPa[10]]; }")
    t.ok(r[0] == 'GFS (archives Open-Meteo)' and r[1] == 9 and r[2] == 12, 'ECMWF vide → GFS ' + str(r))
    MODE['m'] = 'ec'
    r = page.evaluate("async () => { const R = await wxFetch(current, '2025-11-18'); return R.model; }")
    t.ok(r == 'ECMWF IFS (archives Open-Meteo)', 'ECMWF archives ' + r)
    MODE['m'] = 'none'
    r = page.evaluate("async () => { try { await wxFetch(current, '2019-06-10'); return 'pas d\\'erreur'; } catch (e) { return e.why; } }")
    t.ok(r == 'avant mars 2021', 'tout vide → ' + str(r))
    m = page.evaluate("async () => { delete wxMem[wxKey(current.id, '2019-06-10')]; await ensureWx(true, '2019-06-10'); return wxStatus(null, '2019-06-10T10:00'); }")
    t.ok('Date trop ancienne' in m and 'mars 2021' in m, 'message ' + m)
    MODE['m'] = 'future'
    m = page.evaluate("async () => { await ensureWx(true, '2027-03-01'); return wxStatus(null, '2027-03-01T10:00'); }")
    t.ok('trop loin dans le futur' in m and '05/01/2027' in m, 'message ' + m)
    t.ok(page.evaluate("() => wxWhy(\"Parameter 'start_date' is out of allowed range from 2026-09-19 to 2027-01-05\", '2025-11-18')").startswith('Date trop ancienne'), 'wxWhy passé')
    return t
t, errs = run(fn); t.end(errs)
