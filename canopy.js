/* canopy.js — v0.63.0 (Henri, 02/12/2026) : performances des voiles.
   Une voile = un modèle (ex. « Phantom ») + une surface (ft²). Ses performances viennent de MESURES, mises en commun entre toutes les
   tailles d'un même modèle : chaque mesure (MTE, QFE, température au sol, hauteurs) est ramenée à la densité de référence (1 000 m en
   atmosphère standard) et à la charge alaire de 150 kg sur la surface de la voile visée (V ∝ √(charge / densité) ; la finesse ne dépend
   ni de l'une ni de l'autre). Vx = finesse × Vz. La perte à l'ouverture (chute stabilisée) est ramenée à 1 000 m et 150 kg.
   Import : une trace horodatée (Garmin : position + heure) et une trace avec altitude (Impact : position + altitude), recalées par la
   position, donnent l'altitude en fonction du temps ; la Vz sort d'une droite de régression, la vitesse air et le vent d'un cercle ajusté
   sur les vitesses sol par tranche de 500 m, quand le para a assez changé de cap. */
(function () {
  const RD = 287.05, L = 0.0065, EXP = 5.25588;
  const stdP = h => 1013.25 * Math.pow(1 - L * h / 288.15, EXP);
  const RHO_REF = stdP(1000) * 100 / (RD * (288.15 - L * 1000)); // même référence que calc.js (1,112 kg/m³)
  const MTE_REF = 150;
  const num = v => (v === '' || v == null || !isFinite(+v) ? null : +v);
  const altOfQfe = q => 288.15 / L * (1 - Math.pow((+q > 0 ? +q : 1013.25) / 1013.25, 1 / EXP)); // altitude 1013,25 du terrain
  // densité à h m au-dessus d'un terrain de QFE donné ; température au sol en °C (vide = atmosphère standard), décroissance 6,5 °C/km
  function rhoAt(qfe, tC, h) {
    const q = +qfe > 0 ? +qfe : 1013.25, t = num(tC), T0 = t != null ? t + 273.15 : 288.15 - L * altOfQfe(q);
    const T = T0 - L * h, p = q * Math.pow(T / T0, EXP); return p * 100 / (RD * T);
  }
  const modelKey = c => String(c.model || c.name || '').trim().toLowerCase();
  const mesVz = m => { const a = num(m.h1), b = num(m.h2), d = num(m.dur); return a != null && b != null && d > 0 && a > b ? (a - b) / d : null; };
  const mesLoss = m => { const a = num(m.cdo), b = num(m.ouv); return a != null && b != null && a > b && b >= 0 ? a - b : null; };
  /* Performances d'une voile, ramenées à 1 000 m et 150 kg : toutes les mesures des voiles du même modèle */
  function perf(c, canopies) {
    const k = modelKey(c), pool = k ? canopies.filter(x => modelKey(x) === k) : [c], sT = +c.surf > 0 ? +c.surf : null;
    const vz = [], fin = [], loss = []; let n = 0;
    pool.forEach(x => (x.mes || []).forEach(m => {
      const mte = +m.mte > 0 ? +m.mte : null; if (!mte) return; n++;
      const sM = +x.surf > 0 ? +x.surf : null, sr = sT && sM ? sM / sT : 1; // rapport des surfaces (mesure / voile visée)
      const v = mesVz(m); if (v) { const h = (+m.h1 + +m.h2) / 2; vz.push(v * Math.sqrt(rhoAt(m.qfe, m.tC, h) / RHO_REF) * Math.sqrt(MTE_REF * sr / mte)); }
      const f = num(m.fin); if (f > 0) fin.push(f);
      const l = mesLoss(m); if (l != null) { const h = (+m.cdo + +m.ouv) / 2; loss.push(l * Math.sqrt(rhoAt(m.qfe, m.tC, h) / RHO_REF) * Math.sqrt(MTE_REF / mte)); }
    }));
    const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    const r = { vz: avg(vz), fin: avg(fin), loss: avg(loss), nVz: vz.length, nFin: fin.length, nLoss: loss.length, n, model: c.model || c.name, pool: pool.length };
    r.vx = r.vz && r.fin ? r.vz * r.fin : null; return r;
  }
  /* Valeurs lues par calc.js (canRef / canOpenRef) : déjà ramenées à 1 000 m et 150 kg */
  function derive(c, canopies) {
    const p = perf(c, canopies);
    Object.assign(c, { vx: p.vx || 0, vz: p.vz || 0, hM: 1000, mteM: MTE_REF, hOpenM: 1000, mteOpenM: MTE_REF, lossM: p.loss != null ? Math.round(p.loss) : null });
    return p;
  }

  // ---------- Import de traces ----------
  function parseGpx(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml'), out = [];
    doc.querySelectorAll('trkpt, rtept').forEach(e => {
      const lat = +e.getAttribute('lat'), lon = +e.getAttribute('lon'); if (!isFinite(lat) || !isFinite(lon)) return;
      const te = e.getElementsByTagName('time')[0], ze = e.getElementsByTagName('ele')[0];
      const t = te ? Date.parse(te.textContent.trim()) : NaN, z = ze ? parseFloat(ze.textContent) : NaN;
      out.push({ lat, lon, t: isFinite(t) ? t / 1000 : null, z: isFinite(z) ? z : null });
    });
    return out;
  }
  const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
  /* timed : points avec heure ; alt : points avec altitude (la trace de saut). Rend les points sous voile : { t, x, y, z }, sol, etc. */
  function match(timed, alt) {
    const T = timed.filter(p => p.t != null).sort((a, b) => a.t - b.t), A = alt.filter(p => p.z != null);
    if (T.length < 10 || A.length < 10) return { err: 'Il faut une trace avec les heures (Garmin) et une trace avec l\'altitude (Impact).' };
    const lat0 = A[0].lat, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 111320, xy = p => ({ x: (p.lon - A[0].lon) * kx, y: (p.lat - lat0) * ky });
    let iMax = 0; A.forEach((p, i) => { if (p.z > A[iMax].z) iMax = i; });
    const D = A.slice(iMax), g0 = median(D.slice(Math.floor(D.length * 0.8)).map(p => p.z)); // sol : fin de la trace
    const S = D.filter(p => p.z > g0 + 30).map(p => Object.assign(xy(p), { z: p.z })); // descente, sans le sol
    if (S.length < 5) return { err: 'La trace avec l\'altitude ne contient pas de descente.' };
    const proj = q => { let best = null;
      for (let j = 0; j < S.length - 1; j++) { const a = S[j], b = S[j + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
        const d = Math.hypot(q.x - a.x - u * dx, q.y - a.y - u * dy); if (!best || d < best.d) best = { d, z: a.z + u * (b.z - a.z), j }; }
      return best; };
    const runs = []; let cur = [];
    T.forEach(p => { const q = xy(p), r = proj(q), last = cur[cur.length - 1];
      if (r.d < 30 && (!last || p.t - last.t < 40)) cur.push({ t: p.t, x: q.x, y: q.y, z: r.z, d: r.d });
      else { if (cur.length) runs.push(cur); cur = r.d < 30 ? [{ t: p.t, x: q.x, y: q.y, z: r.z, d: r.d }] : []; } });
    if (cur.length) runs.push(cur);
    const drop = r => r[0].z - r[r.length - 1].z, run = runs.filter(r => r.length >= 8).sort((a, b) => drop(b) - drop(a))[0];
    if (!run || drop(run) < 150) return { err: 'Les deux traces ne se recouvrent pas : ce n\'est pas le même saut, ou la trace avec les heures ne couvre pas la descente sous voile.' };
    return { pts: run, g0 };
  }
  // ajustement d'un cercle (vitesses sol = vitesse air de module constant + vent) : méthode algébrique puis quelques itérations
  function circle(V) {
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sz = 0, sxz = 0, syz = 0; const n = V.length;
    V.forEach(([x, y]) => { const z = x * x + y * y; sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sz += z; sxz += x * z; syz += y * z; });
    const M = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], b = [-sxz, -syz, -sz];
    const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d0 = det(M); if (!d0) return null;
    const col = (i) => M.map((r, k) => r.map((v, j) => (j === i ? b[k] : v)));
    const Dd = det(col(0)) / d0, E = det(col(1)) / d0, F = det(col(2)) / d0;
    let wu = -Dd / 2, wv = -E / 2, va = Math.sqrt(Math.max(0, wu * wu + wv * wv - F));
    for (let it = 0; it < 20; it++) { // Gauss-Newton sur (wu, wv, va)
      let A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
      V.forEach(([x, y]) => { const r = Math.hypot(x - wu, y - wv) || 1e-6, res = r - va, J = [-(x - wu) / r, -(y - wv) / r, -1];
        for (let i = 0; i < 3; i++) { g[i] += J[i] * res; for (let j = 0; j < 3; j++) A[i][j] += J[i] * J[j]; } });
      const dA = det(A); if (!dA) break; const s = [0, 1, 2].map(i => det(A.map((r, k) => r.map((v, j) => (j === i ? -g[k] : v)))) / dA);
      wu += s[0]; wv += s[1]; va += s[2]; if (Math.hypot(s[0], s[1], s[2]) < 1e-4) break; }
    const rms = Math.sqrt(V.reduce((a, [x, y]) => a + (Math.hypot(x - wu, y - wv) - va) ** 2, 0) / n);
    return { wu, wv, va, rms };
  }
  function analyse(timed, alt) {
    const m = match(timed, alt); if (m.err) return m;
    const P = m.pts.map(p => Object.assign({}, p, { h: p.z - m.g0 })), F = P.filter(p => p.h > 50); // sans l'arrondi final
    if (F.length < 8) return { err: 'Trop peu de points sous voile au-dessus de 50 m.' };
    // Vz : régression z(t)
    const n = F.length, mt = F.reduce((a, p) => a + p.t, 0) / n, mz = F.reduce((a, p) => a + p.z, 0) / n;
    let num_ = 0, den = 0; F.forEach(p => { num_ += (p.t - mt) * (p.z - mz); den += (p.t - mt) ** 2; });
    const vz = -num_ / den, h1 = Math.max(...F.map(p => p.h)), h2 = 50;
    // vitesses sol sur ~15 s, puis vent et vitesse air par tranche de 500 m
    const W = F.filter(p => p.h > 200), vec = []; let i = 0; // pas de tour de piste ni de finale freinée dans le calcul du vent
    while (i < W.length - 1) { let j = i; while (j < W.length - 1 && W[j].t - W[i].t < 15) j++; const a = W[i], b = W[j], dt = b.t - a.t;
      if (dt >= 9 && dt <= 40) vec.push({ u: (b.x - a.x) / dt, v: (b.y - a.y) / dt, w: (a.z - b.z) / dt, h: (a.h + b.h) / 2 }); i = j; }
    const bands = [];
    for (let top = Math.ceil(h1 / 500) * 500; top > 200; top -= 500) {
      const V = vec.filter(q => q.h < top && q.h >= Math.max(200, top - 500)); if (V.length < 5) continue;
      const hd = V.map(q => (Math.atan2(q.u, q.v) * 180 / Math.PI + 360) % 360).sort((a, b) => a - b);
      let gap = 360 - hd[hd.length - 1] + hd[0]; for (let k = 1; k < hd.length; k++) gap = Math.max(gap, hd[k] - hd[k - 1]);
      const spread = 360 - gap, c = circle(V.map(q => [q.u, q.v])), vzb = V.reduce((a, q) => a + q.w, 0) / V.length;
      const ok = !!c && spread >= 120 && c.va > 3 && c.va < 30 && c.rms < 3;
      bands.push({ top, bot: Math.max(200, top - 500), n: V.length, spread: Math.round(spread), vz: vzb, va: c ? c.va : null, wind: c ? Math.hypot(c.wu, c.wv) : null, from: c ? (Math.atan2(c.wu, c.wv) * 180 / Math.PI + 540) % 360 : null, rms: c ? c.rms : null, fin: ok ? c.va / vzb : null, ok });
    }
    const good = bands.filter(b => b.ok), fin = good.length ? good.reduce((a, b) => a + b.fin * b.n, 0) / good.reduce((a, b) => a + b.n, 0) : null;
    return { vz, h1: Math.round(h1), h2, dur: Math.round((h1 - h2) / vz), fin, bands, date: new Date(F[0].t * 1000), n: F.length, g0: m.g0 };
  }
  window.Can = { perf, derive, parseGpx, analyse, rhoAt, altOfQfe, mesVz, mesLoss, RHO_REF, MTE_REF };
})();
