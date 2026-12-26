"""Lance tous les tests (ou ceux donnés) et résume.  python3 tests/lancer.py [t252 t310 …]"""
import sys, os, re, glob, subprocess, time
H = os.path.dirname(os.path.abspath(__file__))
L = [a if a.endswith('.py') else a + '.py' for a in sys.argv[1:]] or sorted(os.path.basename(f) for f in glob.glob(os.path.join(H, 't*.py')))
bad = []; t0 = time.time()
for f in L:
    try: out = subprocess.run([sys.executable, os.path.join(H, f)], capture_output=True, text=True, timeout=600, cwd=H).stdout
    except subprocess.TimeoutExpired: out = 'TIMEOUT'
    m = re.findall(r'^(\d+)/(\d+) ERREURS: (.*)$', out, re.M); ok = bool(m) and all(a == b and e in ('aucune', '[]') for a, b, e in m)
    print(('OK  ' if ok else 'ÉCHEC ') + f + '  ' + (' ; '.join(f'{a}/{b}' for a, b, _ in m) or out.strip().splitlines()[-1:] and out.strip().splitlines()[-1][:150] or 'aucune sortie'), flush=True)
    if not ok: bad.append(f)
print(f'{len(L) - len(bad)}/{len(L)} bons en {round(time.time() - t0)} s' + (' — échecs : ' + ' '.join(bad) if bad else ''))
sys.exit(1 if bad else 0)
