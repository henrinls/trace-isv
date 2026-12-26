"""Extrait d'un export « XML SIA » (zip du SIA, ~6 Mo) limité aux secteurs des tests : Corse, Pyrénées-Atlantiques / Landes, Lapalisse, et deux parachutages des Alpes (t271).
Garde les Espace / Partie / Volume (ENR 5) et les Ad dont l'emprise touche un secteur ; même structure, même encodage, même nom de fichier.
Usage : python3 extrait_sia.py export_xml_bd_sia_AAAA-MM-JJ-vNN.zip sortie.zip"""
import re, sys, zipfile, os
BOX = [(41.2, 8.3, 43.2, 9.8), (42.6, -2.0, 44.0, 0.9), (45.8, 3.0, 46.8, 4.3),  # (sud, ouest, nord, est) : Corse, Pyrénées-Atlantiques / Landes, Lapalisse
       (44.55, 6.1, 44.7, 6.3), (45.5, 6.55, 45.6, 6.75)]  # Pje 427 Ancelle et Pje 431 Aime (rayons « cir(…) », t271)
def hit(s, w, n, e): return any(not (n < a or s > c or e < b or w > d) for a, b, c, d in BOX)
src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
name = [n for n in zin.namelist() if n.startswith('XML_SIA_')][0]
x = zin.read(name)
el = lambda k: re.compile(rb'(\s*)<' + k + rb' pk="(\d+)" lk="[^"]*">.*?</' + k + rb'>', re.S)
parts, keepP, keepE = {}, set(), set()
for m in el(b'Partie').finditer(x):
    b = m.group(0); g = re.search(rb'<Geometrie>(.*?)</Geometrie>', b, re.S)
    pts = [tuple(map(float, c.split(b','))) for c in (g.group(1).split() if g else []) if c.count(b',') == 1]
    if pts and hit(min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)):
        keepP.add(m.group(2)); e = re.search(rb'<Espace pk="(\d+)"', b)
        if e: keepE.add(e.group(1))
def keep_ad(b):
    la, lo = re.search(rb'<ArpLat>([-\d.]+)', b), re.search(rb'<ArpLong>([-\d.]+)', b)
    return bool(la and lo) and hit(float(la.group(1)), float(lo.group(1)), float(la.group(1)), float(lo.group(1)))
def keep_vol(b):
    p = re.search(rb'<Partie pk="(\d+)"', b); return bool(p) and p.group(1) in keepP
rules = {b'Espace': lambda b, pk: pk in keepE, b'Partie': lambda b, pk: pk in keepP, b'Volume': lambda b, pk: keep_vol(b), b'Ad': lambda b, pk: keep_ad(b)}
head = x[:x.index(b'<AdS>')]
out = [head]
for k, f in rules.items():
    sec = re.search(rb'<' + k + rb'S>(.*?)</' + k + rb'S>', x, re.S).group(1)
    kept = [m.group(0) for m in el(k).finditer(sec) if f(m.group(0), m.group(2))]
    out.append(b'<' + k + b'S>' + b''.join(kept) + b'\n        </' + k + b'S>\n        ')
    print(k.decode(), len(kept))
out.append(b'</Situation>\n</SiaExport>\n')
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr(name, b''.join(out))
    if 'Lisez_moi.txt' in zin.namelist(): z.writestr('Lisez_moi.txt', zin.read('Lisez_moi.txt'))
print(dst, os.path.getsize(dst) // 1024, 'Ko')
