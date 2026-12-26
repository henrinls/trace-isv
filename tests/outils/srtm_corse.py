"""Relief de la Corse (SRTM GL1, 30 m) pour le banc du relief.
1) Télécharge les 4 dalles N41-42 E008-009 du dépôt GitHub fafa1899/srtm (clone partiel, ~16 Mo) ;
2) écrit donnees/srtm_corse.npy (mosaïque complète 7201 × 7201, ~200 Mo, ignorée par git) ;
3) écrit donnees/srtm_corse_extrait.npz (gardé dans le dépôt) : Calacuccia à pleine résolution + toute la Corse à 30″ (~1 km).
Usage : python3 outils/srtm_corse.py [dossier_de_travail]"""
import os, sys, subprocess, numpy as np
from PIL import Image
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); DON = os.path.join(H, 'donnees')
W = sys.argv[1] if len(sys.argv) > 1 else '/tmp/srtm'
R = os.path.join(W, 'srtm'); L = ['SRTM-GL1/Eurasia/%s.tif' % k for k in ('N41E008', 'N41E009', 'N42E008', 'N42E009')]
if not all(os.path.exists(os.path.join(R, f)) for f in L):
    os.makedirs(W, exist_ok=True)
    if not os.path.exists(R): subprocess.run(['git', 'clone', '--depth', '1', '--filter=blob:none', '--no-checkout', 'https://github.com/fafa1899/srtm', R], check=True)
    subprocess.run(['git', '-C', R, 'sparse-checkout', 'set', '--no-cone'] + L, check=True); subprocess.run(['git', '-C', R, 'checkout'], check=True)
t = {k: np.array(Image.open(os.path.join(R, 'SRTM-GL1/Eurasia/%s.tif' % k))).astype(np.float32) for k in ('N42E008', 'N42E009', 'N41E008', 'N41E009')}
M = np.zeros((7201, 7201), np.float32)   # ligne 0 = 43° N, colonne 0 = 8° E, pas 1″
M[0:3601, 0:3601] = t['N42E008']; M[0:3601, 3600:] = t['N42E009']; M[3600:, 0:3601] = t['N41E008']; M[3600:, 3600:] = t['N41E009']
M[M < -50] = 0
np.save(os.path.join(DON, 'srtm_corse.npy'), M)
F = dict(lat0=42.45, lon0=8.85, n=720, m=900)   # zone fine : 42,25-42,45 N, 8,85-9,10 E
r0 = int(round((43 - F['lat0']) * 3600)); c0 = int(round((F['lon0'] - 8) * 3600))
fine = M[r0:r0 + F['n'] + 1, c0:c0 + F['m'] + 1].astype(np.int16)
coarse = M[::30, ::30].astype(np.int16)   # toute la Corse, pas 30″
np.savez_compressed(os.path.join(DON, 'srtm_corse_extrait.npz'), fine=fine, fine_lat0=F['lat0'], fine_lon0=F['lon0'], coarse=coarse)
print('ok', fine.shape, coarse.shape, os.path.getsize(os.path.join(DON, 'srtm_corse_extrait.npz')) // 1024, 'Ko')
