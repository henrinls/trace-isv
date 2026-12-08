'use strict';
// v0.64.0 (Henri, 08/12/2026) — import en une fois : lecture d'un fichier météo GRIB2 (AROME, ARPEGE… sur grille latitude / longitude).
// Grib.parse(buf) → prévision compacte (grille, heures, champs par niveau) ; Grib.field(g, t, box) → champ de vent au format de calc.js.
// Lus : vent (u, v), température, humidité, géopotentiel et pression, sur niveaux de pression, hauteurs au-dessus du sol et surface.
// Compressions lues : simple (5.0), complexe (5.2) et complexe avec différences spatiales (5.3). JPEG 2000 et PNG : signalés illisibles.
(function (root) {
  const G0 = 9.80665;
  const sm = (v, bits) => { const top = 2 ** (bits - 1); return v >= top ? -(v - top) : v; }; /* entier « signe + valeur absolue » de GRIB */
  const TUNIT = { 0: 60, 1: 3600, 2: 86400, 10: 10800, 11: 21600, 12: 43200, 13: 1 };
  function bitsAt(u8, bit, n) { /* n bits (≤ 32) à partir du bit donné */ if (n === 0) return 0; let v = 0, o = bit >> 3, r = bit & 7, left = n;
    while (left > 0) { const take = Math.min(8 - r, left), b = (u8[o] >> (8 - r - take)) & ((1 << take) - 1); v = v * (1 << take) + b; left -= take; r = 0; o++; } return v; }
  function unpackSimple(u8, o, n, nb, R, E, D) { const out = new Float32Array(n), s = 2 ** E, d = 10 ** -D;
    if (nb === 0) { out.fill(R * d); return out; }
    for (let i = 0, bit = o * 8; i < n; i++, bit += nb) out[i] = (R + bitsAt(u8, bit, nb) * s) * d; return out; }
  function unpackComplex(u8, o, n, T, R, E, D, spatial) { /* T = octets de la section 5 (DataView, base = début de section) */
    const nb = T.getUint8(19), miss = T.getUint8(22), NG = T.getUint32(31), refW = T.getUint8(35), bW = T.getUint8(36), refL = T.getUint32(37), incL = T.getUint8(41), lastL = T.getUint32(42), bL = T.getUint8(46);
    let p = o, i1 = 0, i2 = 0, minsd = 0, order = 0;
    if (spatial) { order = T.getUint8(47); const nx = T.getUint8(48); const rd = () => { let v = 0; for (let k = 0; k < nx; k++) v = v * 256 + u8[p + k]; p += nx; return v; };
      if (nx) { i1 = sm(rd(), nx * 8); if (order === 2) i2 = sm(rd(), nx * 8); minsd = sm(rd(), nx * 8); } }
    const refs = new Float64Array(NG), W = new Uint8Array(NG), Ln = new Uint32Array(NG); let bit = p * 8;
    for (let g = 0; g < NG; g++, bit += nb) refs[g] = bitsAt(u8, bit, nb); bit = Math.ceil(bit / 8) * 8;
    for (let g = 0; g < NG; g++, bit += bW) W[g] = refW + bitsAt(u8, bit, bW); bit = Math.ceil(bit / 8) * 8;
    for (let g = 0; g < NG; g++, bit += bL) Ln[g] = refL + bitsAt(u8, bit, bL) * incL; bit = Math.ceil(bit / 8) * 8; if (NG) Ln[NG - 1] = lastL;
    const X = new Float64Array(n), M = miss ? new Uint8Array(n) : null; let k = 0;
    for (let g = 0; g < NG && k < n; g++) { const w = W[g], all = w ? 2 ** w - 1 : 2 ** nb - 1;
      for (let j = 0; j < Ln[g] && k < n; j++, k++) { if (w === 0) { if (miss && refs[g] === all) M[k] = 1; else X[k] = refs[g]; } else { const v = bitsAt(u8, bit, w); bit += w; if (miss && v === all) M[k] = 1; else X[k] = refs[g] + v; } } }
    if (order) { /* différences spatiales : les valeurs manquantes sont sautées */ let a = null, b = null, c = 0;
      for (let i = 0; i < n; i++) { if (M && M[i]) continue; if (c === 0) X[i] = i1; else if (c === 1 && order === 2) X[i] = i2; else X[i] = order === 1 ? X[i] + minsd + a : X[i] + minsd + 2 * a - b; b = a; a = X[i]; c++; } }
    const out = new Float32Array(n), s = 2 ** E, d = 10 ** -D; for (let i = 0; i < n; i++) out[i] = M && M[i] ? NaN : (R + X[i] * s) * d; return out; }
  const PARAM = { '0.0': 't', '2.2': 'u', '2.3': 'v', '1.1': 'r', '3.4': 'z', '3.5': 'gh', '3.6': 'oro', '3.0': 'pres', '3.1': 'pres' };
  function modelName(centre, d) { const r = String(Math.round(d * 1000) / 1000).replace('.', ',') + '°';
    if (centre === 84 || centre === 85) return (d <= 0.03 ? 'AROME ' : 'ARPEGE ') + r; if (centre === 98) return 'ECMWF IFS ' + r; if (centre === 7) return 'GFS ' + r; if (centre === 78) return 'ICON ' + r; if (centre === 74) return 'UKMO ' + r; return `Modèle (centre ${centre}) ${r}`; }
  function parse(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), N = u8.length; let pos = 0, nMsg = 0, skip = 0, why = {};
    const g = { v: 1, model: '', centre: 0, run: 0, grid: null, times: [], steps: {}, oro: null }; let gk = '';
    const bad = k => { skip++; why[k] = (why[k] || 0) + 1; };
    while (pos + 16 <= N) {
      if (!(u8[pos] === 71 && u8[pos + 1] === 82 && u8[pos + 2] === 73 && u8[pos + 3] === 66)) { pos++; continue; }
      const ed = u8[pos + 7]; if (ed !== 2) { if (ed === 1) { bad('GRIB édition 1'); const len = (u8[pos + 4] << 16) | (u8[pos + 5] << 8) | u8[pos + 6]; pos += Math.max(8, len); continue; } pos += 4; continue; }
      const disc = u8[pos + 6], total = dv.getUint32(pos + 8) * 4294967296 + dv.getUint32(pos + 12), end = pos + total; if (!(total > 16) || end > N) break;
      let p = pos + 16, S1 = null, S3 = null, S4 = null, S5 = null, bmp = null; nMsg++;
      while (p + 5 <= end - 4) { const len = dv.getUint32(p), sec = u8[p + 4]; if (len < 5 || p + len > end) break;
        if (sec === 1) S1 = p; else if (sec === 3) S3 = p; else if (sec === 4) S4 = p; else if (sec === 5) S5 = p;
        else if (sec === 6) { const ind = u8[p + 5]; if (ind === 0) bmp = p + 6; else if (ind === 255) bmp = null; /* 254 : la même que le champ d'avant */ }
        else if (sec === 7) field(p + 5, len - 5);
        p += len; }
      pos = end;
      function field(dOff, dLen) {
        if (S1 == null || S3 == null || S4 == null || S5 == null) return bad('message incomplet');
        if (disc !== 0) return bad('autre que météo');
        if (dv.getUint16(S3 + 12) !== 0) return bad('grille autre que latitude / longitude');
        const pdt = dv.getUint16(S4 + 7); if (pdt !== 0 && pdt !== 1) return bad('champ non instantané');
        const name = PARAM[u8[S4 + 9] + '.' + u8[S4 + 10]]; if (!name) return bad('paramètre non utilisé');
        const lt = u8[S4 + 22], lsf = u8[S4 + 23], lsv = dv.getUint32(S4 + 24), lv = lsv === 0xffffffff ? 0 : lsv / 10 ** sm(lsf, 8);
        let kind = null, lev = 0; if (lt === 100) { kind = 'p'; lev = Math.round(lv / 100 * 100) / 100; } else if (lt === 103) { kind = 'h'; lev = Math.round(lv * 10) / 10; } else if (lt === 1) { kind = 's'; lev = 0; } else return bad('niveau non utilisé');
        const ni = dv.getUint32(S3 + 30), nj = dv.getUint32(S3 + 34), ba = dv.getUint32(S3 + 38), sub = dv.getUint32(S3 + 42), un = ba === 0 || ba === 0xffffffff ? 1e-6 : ba / (sub || 1);
        const la1 = sm(dv.getUint32(S3 + 46), 32) * un, lo1 = dv.getUint32(S3 + 50) * un, la2 = sm(dv.getUint32(S3 + 55), 32) * un, di = dv.getUint32(S3 + 63) * un, dj = dv.getUint32(S3 + 67) * un, scan = u8[S3 + 71];
        if (scan & 0x30) return bad('ordre de grille non géré'); if (!(ni > 1) || !(nj > 1) || ni * nj > 400000) return bad(ni * nj > 400000 ? 'grille trop grande (plus de 400 000 points) : demande un extrait' : 'grille illisible');
        const DI = di > 0 ? di : Math.abs(((dv.getUint32(S3 + 59) * un - lo1 + 540) % 360 - 180)) / (ni - 1), DJ = dj > 0 ? dj : Math.abs(la2 - la1) / (nj - 1);
        const jPos = !!(scan & 0x40), iNeg = !!(scan & 0x80), lat0 = jPos ? la1 : la1 - (nj - 1) * DJ; let lng0 = iNeg ? lo1 - (ni - 1) * DI : lo1; lng0 = ((lng0 + 540) % 360) - 180;
        const key = [ni, nj, lat0.toFixed(4), lng0.toFixed(4), DI.toFixed(5), DJ.toFixed(5)].join('|');
        if (!g.grid) { g.grid = { lat0, lng0, dLat: DJ, dLng: DI, ni: nj, nj: ni }; gk = key; g.centre = dv.getUint16(S1 + 5); g.model = modelName(g.centre, Math.max(DI, DJ)); } else if (key !== gk) return bad('grille différente de la première');
        const run = Date.UTC(dv.getUint16(S1 + 12), u8[S1 + 14] - 1, u8[S1 + 15], u8[S1 + 16], u8[S1 + 17], u8[S1 + 18]), tu = TUNIT[u8[S4 + 17]]; if (!tu) return bad('unité de temps non gérée');
        const t = run + dv.getUint32(S4 + 18) * tu * 1000; if (!g.run || run > g.run) g.run = run;
        const tpl = dv.getUint16(S5 + 9), nPts = dv.getUint32(S5 + 5), R = dv.getFloat32(S5 + 11), E = sm(dv.getUint16(S5 + 15), 16), D = sm(dv.getUint16(S5 + 17), 16), nb = u8[S5 + 19];
        let vals; const T5 = new DataView(buf, S5);
        try { if (tpl === 0) vals = unpackSimple(u8, dOff, nPts, nb, R, E, D); else if (tpl === 2 || tpl === 3) vals = unpackComplex(u8, dOff, nPts, T5, R, E, D, tpl === 3); else return bad(tpl === 40 ? 'compression JPEG 2000 non lue' : tpl === 41 ? 'compression PNG non lue' : `compression ${tpl} non lue`); }
        catch (e) { return bad('données illisibles'); }
        const tot = ni * nj; let full = vals;
        if (bmp != null) { full = new Float32Array(tot).fill(NaN); let k = 0; for (let i = 0; i < tot; i++) if ((u8[bmp + (i >> 3)] >> (7 - (i & 7))) & 1) full[i] = vals[k++]; } else if (vals.length !== tot) return bad('nombre de points incohérent');
        /* remise dans l'ordre de l'appli : lignes du sud au nord, points d'ouest en est */
        const out = new Float32Array(tot); for (let r = 0; r < nj; r++) { const sr = jPos ? r : nj - 1 - r; for (let c = 0; c < ni; c++) out[r * ni + c] = full[sr * ni + (iNeg ? ni - 1 - c : c)]; }
        const S = g.steps[t] || (g.steps[t] = { p: {}, h: {}, s: {} }), near = kind === 'h' && ((lev <= 2.5 && (name === 't' || name === 'r')) || (Math.abs(lev - 10) < 0.6 && (name === 'u' || name === 'v'))), L = kind === 's' || near ? S.s : (S[kind][lev] || (S[kind][lev] = {}));
        if (kind === 'h' && lev <= 2.5 && (name === 't' || name === 'r')) S.s[name + '2'] = out; else if (kind === 'h' && Math.abs(lev - 10) < 0.6 && (name === 'u' || name === 'v')) { S.s[name + '10'] = out; }
        else if (kind === 's') { /* relief : valable pour toutes les heures (souvent donné une seule fois, à l'heure du run) */ if (name === 'oro' || name === 'gh') g.oro = out; else if (name === 'z') { const o2 = new Float32Array(tot); for (let i = 0; i < tot; i++) o2[i] = out[i] / G0; g.oro = o2; } else if (name === 'pres') S.s.pres = out; else return bad('champ de surface non utilisé'); }
        else L[name] = out;
      }
    }
    g.times = Object.keys(g.steps).map(Number).filter(t => { const S = g.steps[t]; return Object.keys(S.p).some(k => S.p[k].u && S.p[k].v) || Object.keys(S.h).some(k => S.h[k].u && S.h[k].v) || (S.s.u10 && S.s.v10); }).sort((a, b) => a - b);
    Object.keys(g.steps).forEach(t => { if (!g.times.includes(+t)) delete g.steps[t]; });
    g.nMsg = nMsg; g.skipped = skip; g.why = why;
    if (!g.grid || !g.times.length) { const w = Object.keys(why).sort((a, b) => why[b] - why[a])[0]; throw new Error(nMsg ? `aucun vent lisible${w ? ' (' + w + ')' : ''}` : 'pas un fichier GRIB'); }
    const S0 = g.steps[g.times[0]]; g.plev = Object.keys(S0.p).map(Number).sort((a, b) => b - a); g.hlev = Object.keys(S0.h).map(Number).sort((a, b) => a - b);
    const G = g.grid; g.bounds = { s: G.lat0, n: G.lat0 + (G.ni - 1) * G.dLat, w: G.lng0, e: G.lng0 + (G.nj - 1) * G.dLng };
    g.res = Math.sqrt(G.dLat * 110950 * G.dLng * 111320 * Math.cos((g.bounds.s + g.bounds.n) / 2 * Math.PI / 180));
    return g; }
  /* v0.64.1 (Henri, 08/12) : heure absente du fichier mais comprise entre deux heures qu'il contient (écart ≤ maxGap ms) → les deux
     encadrantes et le poids de la seconde. Heure présente : { a, b: null }. Hors du fichier ou écart trop grand : null. */
  function bracket(g, t, maxGap) { if (g.steps[t]) return { a: t, b: null, w: 0 }; const T = g.times; if (!(maxGap > 0)) return null;
    for (let k = 1; k < T.length; k++) if (T[k - 1] < t && t < T[k]) return T[k] - T[k - 1] <= maxGap ? { a: T[k - 1], b: T[k], w: (t - T[k - 1]) / (T[k] - T[k - 1]) } : null; return null; }
  /* Champ de vent à une heure (ms UTC), au format de calc.js : { lat0, lng0, dLat, dLng, ni, nj, nodes[i * nj + j] = { elev, lv, pz } }.
     box { s, w, n, e } (facultatif) : seule la partie de la grille qui touche ce rectangle est construite.
     Entre deux heures du fichier : chaque grandeur (vent est-ouest et nord-sud, température, humidité, géopotentiel, pression) est
     prise au prorata du temps entre les deux, AVANT de bâtir les niveaux (c'est le vent en composantes qui est interpolé, pas sa direction). */
  function field(g, t, box, maxGap) { const br = bracket(g, t, maxGap); if (!br) return null; const A = g.steps[br.a], B = br.b != null ? g.steps[br.b] : null, w = br.w, G = g.grid; let i0 = 0, i1 = G.ni - 1, j0 = 0, j1 = G.nj - 1;
    if (box) { i0 = Math.max(0, Math.floor((box.s - G.lat0) / G.dLat)); i1 = Math.min(G.ni - 1, Math.ceil((box.n - G.lat0) / G.dLat)); j0 = Math.max(0, Math.floor((box.w - G.lng0) / G.dLng)); j1 = Math.min(G.nj - 1, Math.ceil((box.e - G.lng0) / G.dLng));
      if (i1 - i0 < 1) { if (i0 > 0) i0--; else i1++; } if (j1 - j0 < 1) { if (j0 > 0) j0--; else j1++; } if (i0 > i1 || j0 > j1 || i1 > G.ni - 1 || j1 > G.nj - 1 || i0 < 0 || j0 < 0) return null; }
    const ni = i1 - i0 + 1, nj = j1 - j0 + 1;
    /* extrait de la grille (et mélange des deux heures) : tout le reste travaille sur cet extrait */
    const pick = (a, b) => { if (!a || (B && !b)) return null; const o = new Float32Array(ni * nj); let k = 0; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const q = i * G.nj + j; o[k++] = B ? a[q] * (1 - w) + b[q] * w : a[q]; } return o; };
    const lay = (LA, LB) => { const o = {}; for (const n in LA) { const v = pick(LA[n], LB ? LB[n] : null); if (v) o[n] = v; } return o; };
    const S = { p: {}, h: {}, s: lay(A.s, B ? B.s : null) }; ['p', 'h'].forEach(kd => { for (const lev in A[kd]) if (!B || B[kd][lev]) S[kd][lev] = lay(A[kd][lev], B ? B[kd][lev] : null); });
    const oro = g.oro ? (() => { const o = new Float32Array(ni * nj); let k = 0; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) o[k++] = g.oro[i * G.nj + j]; return o; })() : null;
    const P = Object.keys(S.p).map(Number).sort((a, b) => b - a), H = Object.keys(S.h).map(Number).sort((a, b) => a - b), s = S.s, nodes = [], ok = v => v != null && v === v;
    for (let q = 0; q < ni * nj; q++) { const lv = [], pz = [];
      const zOf = p => { const L = S.p[p]; return L.gh ? L.gh[q] : L.z ? L.z[q] / G0 : NaN; };
      P.forEach(p => { const z = zOf(p); if (ok(z)) pz.push({ p, z }); });
      let elev = oro && ok(oro[q]) ? oro[q] : null;
      if (elev == null) { /* pas de relief dans le fichier : déduit de la pression à la plus basse hauteur au-dessus du sol */
        const h0 = H.find(h => S.h[h].pres && ok(S.h[h].pres[q])); if (h0 != null && pz.length > 1) { const pr = S.h[h0].pres[q] / 100; let a = pz[0], b = pz[1]; for (let k = 1; k < pz.length; k++) { b = pz[k]; a = pz[k - 1]; if (pr >= b.p) break; }
          elev = a.z + (b.z - a.z) * (Math.log(pr) - Math.log(a.p)) / (Math.log(b.p) - Math.log(a.p)) - h0; } }
      if (elev == null) elev = 0;
      const add = (z, u, v, T, RH) => { if (ok(u) && ok(v) && ok(z)) lv.push({ z, u, v, T: ok(T) ? T - 273.15 : null, RH: ok(RH) ? RH : null }); };
      if (s.u10 && s.v10) add(elev + 10, s.u10[q], s.v10[q], s.t2 ? s.t2[q] : NaN, s.r2 ? s.r2[q] : NaN);
      H.forEach(h => { const L = S.h[h]; if (L.u && L.v && h > 10.5) add(elev + h, L.u[q], L.v[q], L.t ? L.t[q] : NaN, L.r ? L.r[q] : NaN); });
      P.forEach(p => { const L = S.p[p], z = zOf(p); if (L.u && L.v && ok(z) && z > elev + 15) add(z, L.u[q], L.v[q], L.t ? L.t[q] : NaN, L.r ? L.r[q] : NaN); });
      lv.sort((a, b) => a.z - b.z); for (let k = lv.length - 1; k > 0; k--) if (lv[k].z - lv[k - 1].z < 1) lv.splice(k, 1);
      if (pz.length < 2) { pz.length = 0; H.forEach(h => { const L = S.h[h]; if (L.pres && ok(L.pres[q])) pz.push({ p: L.pres[q] / 100, z: elev + h }); }); }
      pz.sort((a, b) => b.p - a.p);
      nodes.push({ elev, lv, pz }); }
    if (!nodes.length || nodes.some(nd => nd.lv.length < 2)) return null;
    return { lat0: G.lat0 + i0 * G.dLat, lng0: G.lng0 + j0 * G.dLng, dLat: G.dLat, dLng: G.dLng, ni, nj, nodes, res: g.res, interp: B ? [br.a, br.b] : null }; }
  root.Grib = { parse, field, bracket };
})(typeof window !== 'undefined' ? window : globalThis);
