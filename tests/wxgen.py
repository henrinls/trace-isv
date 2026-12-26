import json, re
from urllib.parse import urlparse, parse_qs
CFG = {'dir': 270, 'vmax': 30}
PL = [1000, 950, 925, 900, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 275, 250, 225, 200]
Z = lambda p: 44330 * (1 - (p / 1013.25) ** 0.19)
def spd(z):  # m/s à l'altitude z (m) : 15 % au sol, linéaire jusqu'au plein vent vers 9 000 m
    f = 0.15 + 0.85 * min(1.0, max(0.0, z / 9000)); return round(CFG['vmax'] * f, 2)
def val(k):
    if k == 'temperature_2m': return 8
    if k == 'relative_humidity_2m': return 70
    m = re.match(r'(wind_speed|wind_direction|temperature|geopotential_height|relative_humidity)_(\d+)(hPa|m)$', k)
    if not m: return 0
    v, n, u = m.group(1), int(m.group(2)), m.group(3); z = n if u == 'm' else Z(n)
    return {'wind_speed': spd(z), 'wind_direction': CFG['dir'], 'temperature': 15 - 6.5 * z / 1000, 'geopotential_height': round(z), 'relative_humidity': 50}[v]
def wx(route):
    u = route.request.url
    if '/elevation' in u: return route.continue_()
    q = parse_qs(urlparse(u).query); d = q['start_date'][0]; n = len(q['latitude'][0].split(','))
    h = {'time': [f'{d}T{i:02d}:00' for i in range(24)]}
    for k in q['hourly'][0].split(','): h[k] = [val(k)] * 24
    one = {'latitude': 43.16, 'longitude': -0.55, 'elevation': 250, 'utc_offset_seconds': 3600, 'timezone': 'Europe/Paris', 'hourly': h}
    route.fulfill(body=json.dumps([one] * n if n > 1 else one), content_type='application/json', headers={'Access-Control-Allow-Origin': '*'})
