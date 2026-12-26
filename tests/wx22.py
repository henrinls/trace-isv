import json, re
from urllib.parse import urlparse, parse_qs
L = {1000:(3.98,298,7.6,111,83),950:(7.46,298,4.6,531,90),925:(9.4,294,2.8,748,93),900:(13.24,315,2.0,970,84),850:(18.29,334,-1.1,1429,99),800:(19.25,329,-4.7,1909,98),750:(19.14,323,-7.8,2414,96),700:(21,322,-11,2947,100),650:(23.44,317,-14.5,3513,100),600:(22.83,313,-18.8,4114,100),550:(21.49,310,-23.9,4756,100),500:(17.47,312,-29.2,5444,100),450:(31.88,339,-31,6192.27,12),400:(54.6,341,-31.2,7027.16,5),350:(72.11,346,-34.2,7967.83,7),300:(75.97,348,-40.5,9030.65,12),275:(74.85,348,-44.5,9619.21,15),250:(72.43,349,-48,10251.43,18),225:(66.49,348,-52,10940.32,16),200:(56.51,345,-54.5,11700,10)}
S = {10:(4.31,316),100:(6.67,320),200:(7.26,300)}
def val(k):
    m = re.match(r'(wind_speed|wind_direction|temperature|geopotential_height|relative_humidity)_(\d+)(hPa|m)$', k)
    if k == 'temperature_2m': return 6.3
    if k == 'relative_humidity_2m': return 88
    if not m: return 0
    v, n, u = m.group(1), int(m.group(2)), m.group(3)
    if u == 'm': return S[n][0 if v == 'wind_speed' else 1]
    s, d, t, z, rh = L[n]; return {'wind_speed': s, 'wind_direction': d, 'temperature': t, 'geopotential_height': z, 'relative_humidity': rh}[v]
def wx(route):
    u = route.request.url
    if '/elevation' in u: return route.continue_()
    q = parse_qs(urlparse(u).query); d = q['start_date'][0]; n = len(q['latitude'][0].split(','))
    h = {'time': [f'{d}T{i:02d}:00' for i in range(24)]}
    for k in q['hourly'][0].split(','): h[k] = [val(k)] * 24
    one = {'latitude': 43.16, 'longitude': -0.55, 'elevation': 299, 'utc_offset_seconds': 3600, 'timezone': 'Europe/Paris', 'hourly': h}
    route.fulfill(body=json.dumps([one] * n if n > 1 else one), content_type='application/json', headers={'Access-Control-Allow-Origin': '*'})
