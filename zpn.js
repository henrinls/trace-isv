/* v0.66.0 (Henri, 08/12/2026) : ZPN (zone de perte de niveau) et ZDR (zone de descente rapide) — géométrie pure, testable sous node.
   Deux dessins facultatifs à côté de la trace, calculés à partir d'elle (ils la suivent donc si elle bouge) :
   - ZPN : circuit d'attente du para arrivé trop haut à un point de la trace (1 500 m par défaut). Du point de la trace part un segment
     PERPENDICULAIRE (400 m) jusqu'à un second point de même nom ; de là une ligne parallèle à la trace repart EN SENS INVERSE, avec un
     point tous les 100 m de hauteur sur 500 m. Chaque point est EN FACE du point de même hauteur de la trace : le demi-tour n'est pas
     compté (décision d'Henri, comme CASPER : le para l'anticipe lui-même ; ne pas ajouter de réglage pour ça).
   - ZDR : ligne où prendre les oreilles à l'écart de la trace. Elle quitte la trace à 30° vers l'avant (vers la ZMT) au premier point
     situé au moins 1 000 m sous OUV, longe la trace à 200 m SANS point de passage, et y revient à 30° sur le point où commence la ZPN.
   Côté : s = +1 à droite de la trace en regardant vers la ZMT, −1 à gauche. La ZDR est TOUJOURS du côté opposé à la ZPN (app.js).
   trace = [{ lat, lng, h }] du haut (ouverture) vers le PTU, hauteurs décroissantes. Entre deux points la trace est droite et la
   hauteur varie comme la distance (le calcul avance par tranches) : la position à une hauteur quelconque s'obtient par interpolation. */
(function () {
  const C = () => (typeof Calc !== 'undefined' ? Calc : (typeof window !== 'undefined' ? window.Calc : global.Calc));
  const EPS = 1e-6;
  /* position de la trace à la hauteur h (null si la trace n'y passe pas) */
  function at(trace, h) {
    for (let i = 0; i < trace.length - 1; i++) { const a = trace[i], b = trace[i + 1]; if (h <= a.h + EPS && h >= b.h - EPS) { const k = a.h - b.h < EPS ? 0 : Math.min(1, Math.max(0, (a.h - h) / (a.h - b.h)));
      return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k, h }; } }
    return null;
  }
  /* portion de la trace de la hauteur hi (haute) à lo (basse), dans le sens du saut */
  function slice(trace, hi, lo) { const A = at(trace, hi), B = at(trace, lo); if (!A || !B) return null;
    return [A].concat(trace.filter(p => p.h < hi - EPS && p.h > lo + EPS).map(p => ({ lat: p.lat, lng: p.lng, h: p.h })), [B]); }
  /* parallèle à une ligne (coordonnées locales), à d mètres à DROITE du sens de parcours (d < 0 : à gauche) ; coins en onglet, bornés */
  function offset(P, d) { const n = P.length, N = [];
    for (let i = 0; i < n - 1; i++) { const dx = P[i + 1].x - P[i].x, dy = P[i + 1].y - P[i].y, l = Math.hypot(dx, dy) || 1; N.push({ x: dy / l, y: -dx / l }); }
    return P.map((p, i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(n - 2, i)]; let mx = a.x + b.x, my = a.y + b.y; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
      const c = Math.max(1 / 3, mx * a.x + my * a.y); /* cosinus du demi-angle : l'onglet ne dépasse pas 3 fois l'écart */ return { x: p.x + mx * d / c, y: p.y + my * d / c }; }); }
  const loc = (ref, L) => L.map(p => C().toLocal(ref, p)), geo = (ref, q) => C().fromLocal(ref, q);
  const lens = P => { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); return S; };
  /* point à l'abscisse s d'une ligne locale, et rang du segment */
  function along(P, S, s) { s = Math.max(0, Math.min(S[S.length - 1], s)); let i = 0; while (i < P.length - 2 && S[i + 1] < s) i++; const l = S[i + 1] - S[i], k = l > 0 ? (s - S[i]) / l : 0;
    return { i, k, x: P[i].x + (P[i + 1].x - P[i].x) * k, y: P[i].y + (P[i + 1].y - P[i].y) * k }; }

  /* ZPN. o = { h départ, off écart (m), span étendue (m), step pas (m), side ±1 } → { ok, line (du point de la trace au second point, puis
     vers le haut), pts [{ lat, lng, h }] (second point de départ puis un point par pas), start, top } ou { ok: false, err } */
  function zpn(trace, o) {
    if (!trace || trace.length < 2) return { ok: false, err: 'Pas de trace.' };
    const h0 = +o.h, off = Math.max(1, +o.off || 0), step = Math.max(1, +o.step || 100), top = trace[0].h, lowest = trace[trace.length - 1].h;
    if (!(h0 > lowest + EPS) || !(h0 < top - EPS)) return { ok: false, err: `La trace ne passe pas par ${Math.round(h0)} m : pas de ZPN possible à cette hauteur.` };
    const hs = []; for (let h = h0 + step; h <= Math.min(top, h0 + Math.max(0, +o.span || 0)) + EPS; h += step) hs.push(h);
    if (!hs.length) return { ok: false, err: `La trace commence moins de ${Math.round(step)} m au-dessus de ${Math.round(h0)} m : pas de place pour la ZPN.` };
    const hTop = hs[hs.length - 1], S = slice(trace, hTop, h0), ref = S[S.length - 1], P = loc(ref, S), O = offset(P, (o.side < 0 ? -1 : 1) * off), n = P.length;
    /* point de la parallèle en face de la hauteur h : même rang de segment et même proportion que sur la trace */
    const face = h => { for (let i = 0; i < n - 1; i++) { const a = S[i].h, b = S[i + 1].h; if (h <= a + EPS && h >= b - EPS) { const k = a - b < EPS ? 0 : (a - h) / (a - b); return geo(ref, { x: O[i].x + (O[i + 1].x - O[i].x) * k, y: O[i].y + (O[i + 1].y - O[i].y) * k }); } } return geo(ref, O[0]); };
    const second = geo(ref, O[n - 1]);
    return { ok: true, h: h0, off, side: o.side < 0 ? -1 : 1, start: { lat: ref.lat, lng: ref.lng, h: h0 }, top: hTop,
      line: [{ lat: ref.lat, lng: ref.lng }, second].concat(O.slice(0, n - 1).reverse().map(q => geo(ref, q))),
      pts: [Object.assign({ h: h0 }, second)].concat(hs.map(h => Object.assign({ h }, face(h)))) };
  }

  /* ZDR. o = { h1 départ, h2 fin, off écart (m), ang angle de sortie et de retour (°), side ±1 } → { ok, line, start, end } ou { ok: false, err } */
  function zdr(trace, o) {
    if (!trace || trace.length < 2) return { ok: false, err: 'Pas de trace.' };
    const h1 = +o.h1, h2 = +o.h2, off = Math.max(1, +o.off || 0), ang = Math.min(85, Math.max(5, +o.ang || 30)), top = trace[0].h, lowest = trace[trace.length - 1].h;
    if (!(h1 > h2 + EPS)) return { ok: false, err: `Ouverture trop basse : le départ de la ZDR (${Math.round(h1)} m) n'est pas au-dessus de sa fin (${Math.round(h2)} m).` };
    if (h1 > top + EPS || h2 < lowest - EPS) return { ok: false, err: `La trace ne va pas de ${Math.round(h1)} m à ${Math.round(h2)} m : pas de ZDR possible entre ces deux points.` };
    const S = slice(trace, h1, h2), ref = S[0], P = loc(ref, S), L = lens(P), tot = L[L.length - 1], run = off / Math.tan(ang * Math.PI / 180);
    if (tot < 2 * run + 10) return { ok: false, err: `Trace trop courte entre ${Math.round(h1)} m et ${Math.round(h2)} m pour s'écarter de ${Math.round(off)} m à ${Math.round(ang)}° et revenir.` };
    const a = along(P, L, run), b = along(P, L, tot - run), mid = [{ x: a.x, y: a.y }].concat(P.filter((p, i) => L[i] > run + 1 && L[i] < tot - run - 1), [{ x: b.x, y: b.y }]);
    const O = offset(mid, (o.side < 0 ? -1 : 1) * off);
    return { ok: true, h1, h2, off, ang, side: o.side < 0 ? -1 : 1, start: { lat: S[0].lat, lng: S[0].lng, h: h1 }, end: { lat: S[S.length - 1].lat, lng: S[S.length - 1].lng, h: h2 },
      line: [{ lat: S[0].lat, lng: S[0].lng }].concat(O.map(q => geo(ref, q)), [{ lat: S[S.length - 1].lat, lng: S[S.length - 1].lng }]) };
  }
  /* Départ par défaut de la ZDR : le plus haut point de passage situé au moins « drop » mètres sous le point OUV (5 800 → 4 800 → 4 500).
     marks = hauteurs des points de passage (ni le haut de la trace, ni le PTU). null si aucun. */
  function zdrStart(marks, hOpen, drop) { const L = marks.filter(h => h <= hOpen - drop + EPS); return L.length ? Math.max(...L) : null; }
  const api = { at, slice, offset, zpn, zdr, zdrStart };
  if (typeof window !== 'undefined') window.ZX = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
