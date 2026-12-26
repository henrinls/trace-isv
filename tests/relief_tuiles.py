"""Tuiles du banc du relief : altitudes « terrarium » et fond de carte en relief ombré, tirées du SRTM de la Corse.
Prend donnees/srtm_corse.npy (pleine résolution, outils/srtm_corse.py) s'il existe, sinon l'extrait du dépôt
(Calacuccia à 1″, reste de la Corse à 30″). Hors de la Corse : niveau de la mer."""
import os, io, math, numpy as np
from PIL import Image
DON = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'donnees')
FULL = os.path.join(DON, 'srtm_corse.npy')
if os.path.exists(FULL):
    M = np.load(FULL); X = None
else:
    M = None; X = np.load(os.path.join(DON, 'srtm_corse_extrait.npz'))
    FINE, CO = X['fine'].astype(np.float32), X['coarse'].astype(np.float32); FL0, FO0 = float(X['fine_lat0']), float(X['fine_lon0'])
CACHE = {}

def _bil(A, r, c, ok):
    r = np.clip(r, 0, A.shape[0] - 1.001); c = np.clip(c, 0, A.shape[1] - 1.001); r0 = r.astype(int); c0 = c.astype(int); fr = r - r0; fc = c - c0
    v = A[r0, c0] * (1 - fr) * (1 - fc) + A[r0 + 1, c0] * fr * (1 - fc) + A[r0, c0 + 1] * (1 - fr) * fc + A[r0 + 1, c0 + 1] * fr * fc
    return np.where(ok, v, 0.0)

def sample(lat, lon):
    lat = np.asarray(lat, float); lon = np.asarray(lon, float)
    inC = (lat > 41) & (lat < 43) & (lon > 8) & (lon < 10)
    if M is not None: return _bil(M, (43 - lat) * 3600, (lon - 8) * 3600, inC)
    v = _bil(CO, (43 - lat) * 120, (lon - 8) * 120, inC)
    rf, cf = (FL0 - lat) * 3600, (lon - FO0) * 3600
    inF = (rf >= 0) & (rf <= FINE.shape[0] - 1) & (cf >= 0) & (cf <= FINE.shape[1] - 1)
    return np.where(inF, _bil(FINE, rf, cf, inF), v)

def grid(z, x, y, n=256):
    px = (np.arange(n) + 0.5) / n; Xg, Yg = np.meshgrid(x + px, y + px); N = 2 ** z
    return np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * Yg / N)))), Xg / N * 360 - 180

def png(a): b = io.BytesIO(); Image.fromarray(a).save(b, 'PNG'); return b.getvalue()

def terrarium(z, x, y):
    k = ('t', z, x, y)
    if k not in CACHE:
        e = sample(*grid(z, x, y)) + 32768; R = np.floor(e / 256); G = np.floor(e - R * 256); B = np.floor((e - np.floor(e)) * 256)
        CACHE[k] = png(np.dstack([R, G, B]).astype(np.uint8))
    return CACHE[k]

def shade(z, x, y):
    """relief ombré coloré (pas une photo) : sert de fond de carte sur les captures du banc"""
    k = ('s', z, x, y)
    if k not in CACHE:
        lat, lon = grid(z, x, y, 258); e = sample(lat, lon)
        res = 40075016 * math.cos(math.radians(float(lat.mean()))) / (2 ** z * 256)
        dzdx = (e[1:-1, 2:] - e[1:-1, :-2]) / (2 * res); dzdy = (e[2:, 1:-1] - e[:-2, 1:-1]) / (2 * res)
        az, alt = math.radians(315), math.radians(40); slope = np.arctan(np.hypot(dzdx, dzdy) * 1.6); aspect = np.arctan2(-dzdx, dzdy)
        hs = np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect), 0, 1); h = e[1:-1, 1:-1]
        stops = [(0, (58, 84, 52)), (400, (78, 102, 60)), (900, (110, 116, 72)), (1500, (128, 112, 84)), (2100, (150, 140, 128)), (2700, (205, 205, 205))]
        col = np.zeros(h.shape + (3,))
        for i in range(len(stops) - 1):
            a0, c0 = stops[i]; a1, c1 = stops[i + 1]; m = (h >= a0) & (h < a1) if i < len(stops) - 2 else (h >= a0)
            f = np.clip((h - a0) / (a1 - a0), 0, 1)[..., None]; col = np.where(m[..., None], np.array(c0) * (1 - f) + np.array(c1) * f, col)
        col = col * (0.32 + 0.72 * hs[..., None]); col[h <= 0.5] = (18, 38, 62)
        CACHE[k] = png(np.clip(col, 0, 255).astype(np.uint8))
    return CACHE[k]
