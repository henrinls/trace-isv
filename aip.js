/* trace-isv — zones de l'AIP à faire activer pour une ISV (v0.75.0, Henri, 21/12/2026)
   Source : l'export « XML SIA » du Service de l'information aéronautique (produit gratuit « Données aéronautiques XML AIRAC nn/aa »,
   un .zip qui contient XML_SIA_<date>.xml, la même chose en AIXM 4.5 et un Lisez_moi.txt). Mis à jour tous les 28 jours (cycle AIRAC).
   Dans le fichier : EspaceS (une zone : type + nom), PartieS (contour déjà découpé en points, arcs compris) et VolumeS (tranches :
   plancher, plafond, horaires, activité, remarque). On ne garde que l'ENR 5 : P, R, D (5.1), TRA / TSA / CBA (5.2), activités (5.5).
   Module pur (aucune dépendance) : lecture du fichier par morceaux, limites verticales, croisement d'un volume d'ISV avec les zones. */
(function (root) {
  'use strict';
  const FT = 0.3048, RAD = Math.PI / 180;
  /* classe de chaque type gardé : P = interdite (alerte), C = peut couvrir l'ISV une fois activée, A = activité signalée (information) */
  const KEEP = { P: 'P', R: 'C', D: 'C', TRA: 'C', TSA: 'C', CBA: 'C', Pje: 'A', Vol: 'A', Aer: 'A', TrVL: 'A', TrPla: 'A', TrPVL: 'A', Bal: 'A' };
  const TYPE_T = { P: 'Zone interdite', R: 'Zone réglementée', D: 'Zone dangereuse', TRA: 'TRA', TSA: 'TSA', CBA: 'CBA', Pje: 'Parachutage', Vol: 'Vol à voile', Aer: 'Aéromodélisme', TrVL: 'Treuil vol libre', TrPla: 'Treuil planeurs', TrPVL: 'Treuil', Bal: 'Ballons', ZRT: 'ZRT' };
  const tag = (b, k) => { const m = new RegExp('<' + k + '>([\\s\\S]*?)</' + k + '>').exec(b); return m ? m[1] : ''; };
  const unx = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
  /* textes du SIA : « # » = retour à la ligne, « \\ » sépare le français de l'anglais (le français d'abord) */
  const fr = s => unx(s).split('\\\\')[0].replace(/\s*#\s*/g, ' ').replace(/\s+/g, ' ').trim();
  /* horaires : le fichier ne les donne qu'en abréviations anglaises de l'AIP → abréviations françaises de l'AIP */
  const HOR = [[/\bexcept(?: public)? HOL\b/gi, 'sauf JF'], [/\bpublic HOL\b/gi, 'JF'], [/\bHOL\b/g, 'JF'], [/\bMON\b/g, 'LUN'], [/\bTUE\b/g, 'MAR'], [/\bWED\b/g, 'MER'], [/\bTHU\b/g, 'JEU'], [/\bFRI\b/g, 'VEN'], [/\bSAT\b/g, 'SAM'], [/\bSUN\b/g, 'DIM'],
    [/\bactivation by NOTAM\b/gi, 'activation par NOTAM'], [/\bby NOTAM\b/gi, 'par NOTAM'], [/\bpossible activation\b/gi, 'activable'], [/\bactivation possible\b/gi, 'activable'], [/\bSUM\b/g, 'ETE'], [/\bWIN\b/g, 'HIV'], [/\bexcept\b/gi, 'sauf'], [/\band\b/g, 'et'], [/\bfrom\b/gi, 'du'], [/\bto\b/g, 'au'], [/\baccording to protocol\b/gi, 'selon protocole'], [/\bas per protocol\b/gi, 'selon protocole']];
  const hor = s => { let t = unx(s).split('\\\\')[0].replace(/\s*#\s*/g, ' ').replace(/\s+/g, ' ').trim(); HOR.forEach(([a, b]) => { t = t.replace(a, b); }); return t; };
  const lim = (u, v, v2) => { const o = [u === 'SFC' ? 'SFC' : u === 'UNL' ? 'UNL' : u === 'FL' ? (+v >= 999 ? 'UNL' : 'FL') : u === 'ft ASFC' ? 'ASFC' : 'AMSL', +v || 0]; if (v2 !== '' && v2 != null && isFinite(+v2)) o.push(+v2); return o; };

  /* ---------- lecture par morceaux (le fichier fait une trentaine de Mo : jamais tout en mémoire d'un coup) ---------- */
  function Parser() {
    let buf = '', eff = null, pub = null; const E = new Map(), P = [], V = new Map(), AD = []; /* v0.94.4 : AD = aérodromes (nom, point de référence), pour nommer le lieu */
    const RX = /<(Espace|Partie|Volume|Ad) pk="(\d+)" lk="([^"]*)">([\s\S]*?)<\/\1>/g, OPEN = /<(?:Espace|Partie|Volume|Ad) pk="\d+" lk="[^"]*">/;
    function one(kind, pk, lk, b) {
      if (kind === 'Ad') { const la = +tag(b, 'ArpLat'), lo = +tag(b, 'ArpLong'), n = unx(tag(b, 'AdNomCarto')) || unx(tag(b, 'AdNomComplet')); if (n && isFinite(la) && isFinite(lo) && (la || lo)) AD.push({ n, c: (/\[(\w+)\]\[(\w+)\]/.exec(lk) || []).slice(1).join(''), st: tag(b, 'AdStatut'), lat: la, lng: lo }); return; }
      if (kind === 'Espace') { const t = tag(b, 'TypeEspace'); if (KEEP[t]) E.set(pk, { t, nom: unx(tag(b, 'Nom')), terr: (/^\[(\w+)\]/.exec(lk) || [])[1] || '' }); return; }
      if (kind === 'Partie') { const e = (/<Espace pk="(\d+)"/.exec(b) || [])[1]; if (!E.has(e)) return;
        const g = []; tag(b, 'Geometrie').split(/\s+/).forEach(x => { const c = x.split(','); if (c.length === 2 && isFinite(+c[0]) && isFinite(+c[1])) g.push(Math.round(+c[0] * 1e5) / 1e5, Math.round(+c[1] * 1e5) / 1e5); });
        /* v0.88.0 : rayon d'un cercle donné par le contour (« cir(lat lon:4:KM:…) », géométrie réduite au centre) — ex. Pje 427 Ancelle 4 km, Pje 431 Aime 2 km */
        let r = null; { const m = /cir\([-\d. ]+:([\d.]+):(KM|NM|M)\b/i.exec(tag(b, 'Contour')); if (m) { const u = m[2].toUpperCase(); r = +m[1] * (u === 'NM' ? 1852 : u === 'KM' ? 1000 : 1); if (!(r > 0)) r = null; } }
        if (g.length >= 2) P.push({ pk, e, np: unx(tag(b, 'NomPartie')), nu: unx(tag(b, 'NomUsuel')), g, r }); return; }
      const p = (/<Partie pk="(\d+)"/.exec(b) || [])[1]; if (!p) return;
      const o = { lo: lim(tag(b, 'PlancherRefUnite'), tag(b, 'Plancher'), tag(b, 'Plancher2')), hi: lim(tag(b, 'PlafondRefUnite'), tag(b, 'Plafond'), tag(b, 'Plafond2')), hc: tag(b, 'HorCode'), ht: hor(tag(b, 'HorTxt')).slice(0, 220) };
      const act = fr(tag(b, 'Activite')), raw = unx(tag(b, 'Remarque')).split('\\\\')[0], rem = fr(tag(b, 'Remarque')); if (act) o.act = act.slice(0, 200);
      if (rem) { const m = /Gestionnaire\s*:\s*([^.#\n]+)/i.exec(raw); if (m && !/^NIL$/i.test(m[1].trim())) o.ges = m[1].replace(/\s+/g, ' ').trim().slice(0, 90);
        const t = /planification des activit[ée]s\s*:\s*([^.#\n]{4,60})/i.exec(raw) || /\bT[EÉ]L\.?\s*:?\s*((?:\+?\d[\d ]{7,18})(?:\s*(?:ou|\/)\s*\d[\d ]{1,18})?)/i.exec(raw); if (t) o.tel = t[1].replace(/\s+/g, ' ').trim(); /* à qui demander : le numéro est souvent loin dans la remarque */
        o.rem = rem.slice(0, 500); }
      if (!V.has(p)) V.set(p, []); V.get(p).push(o); }
    return {
      feed(txt) { buf += txt; if (!eff) { const m = /<Situation pubDate="([\d-]+)" effDate="([\d-]+)"/.exec(buf); if (m) { pub = m[1]; eff = m[2]; } }
        RX.lastIndex = 0; let m, end = 0; while ((m = RX.exec(buf))) { one(m[1], m[2], m[3], m[4]); end = RX.lastIndex; }
        const rest = buf.slice(end), k = rest.search(OPEN); buf = k >= 0 ? rest.slice(k) : rest.slice(-300); },
      end() { /* les volumes sont après les parties dans le fichier : l'assemblage se fait à la fin */
        const zones = []; P.forEach(p => { const e = E.get(p.e), v = V.get(p.pk); if (!e || !v) return; const g = p.g; let s = 90, n = -90, w = 180, x = -180; for (let i = 0; i < g.length; i += 2) { s = Math.min(s, g[i]); n = Math.max(n, g[i]); w = Math.min(w, g[i + 1]); x = Math.max(x, g[i + 1]); }
          zones.push(Object.assign({ id: `${e.t} ${e.nom}${p.np && p.np !== '.' ? ' ' + p.np : ''}`, t: e.t, k: KEEP[e.t], terr: e.terr, nm: p.nu, g, b: [s, w, n, x], v }, p.r ? { r: p.r } : {})); });
        return { eff, pub, zones, ads: AD }; } };
  }
  /* dernier jour de validité d'un cycle AIRAC : 28 jours */
  function effEnd(eff) { const d = new Date(eff + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 27); return d.toISOString().slice(0, 10); }

  /* ---------- limites verticales ---------- */
  /* limite [unité, valeur, (2e valeur en ft au-dessus du sol : « la plus haute des deux »)] → altitude vraie (m mer).
     ctx = { fl(n) : altitude vraie du FL n à cet endroit, gnd : altitude du sol à cet endroit (m) } */
  function limZ(L, ctx, top) { const u = L[0], v = L[1]; let z = u === 'SFC' ? -Infinity : u === 'UNL' ? Infinity : u === 'FL' ? ctx.fl(v) : u === 'ASFC' ? ctx.gnd + v * FT : v * FT;
    if (L.length > 2 && isFinite(z)) z = Math.max(z, ctx.gnd + L[2] * FT); return z; }
  const fmtN = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  function limTxt(L) { const u = L[0], v = L[1]; const a = u === 'SFC' ? 'SFC' : u === 'UNL' ? 'UNL' : u === 'FL' ? 'FL ' + String(Math.round(v)).padStart(3, '0') : `${fmtN(v)} ft ${u}`; return L.length > 2 ? `${a} ou ${fmtN(L[2])} ft ASFC` : a; }
  const volTxt = v => `${limTxt(v.lo)} / ${limTxt(v.hi)}`;
  /* limites d'une ZRT de SUP AIP (texte libre : « SFC », « 2000ft AMSL », « FL 195 », « 1000 ft ASFC », « UNL ») → limite, ou null si illisible */
  function parseLim(s, isTop) { const t = String(s || '').toUpperCase().replace(/\s+/g, ' ').trim(); if (!t) return null;
    if (/^(SFC|GND|SOL)\b/.test(t)) return ['SFC', 0]; if (/^(UNL|ILL)/.test(t)) return ['UNL', 0];
    let m = /FL\s*(\d{2,3})/.exec(t); if (m) return ['FL', +m[1]];
    m = /(\d[\d ]*)\s*(FT|M)\b\s*(AMSL|ASFC|AGL|QNH)?/.exec(t); if (m) { const n = +m[1].replace(/ /g, '') / (m[2] === 'M' ? FT : 1); return [m[3] === 'ASFC' || m[3] === 'AGL' ? 'ASFC' : 'AMSL', n]; }
    return null; }

  /* ---------- géométrie ---------- */
  function inPoly(g, lat, lng) { let c = false; for (let i = 0, n = g.length, j = n - 2; i < n; j = i, i += 2) { const y1 = g[i], x1 = g[i + 1], y2 = g[j], x2 = g[j + 1]; if ((y1 > lat) !== (y2 > lat) && lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) c = !c; } return c; }
  function distKm(la1, lo1, la2, lo2) { const x = (lo2 - lo1) * Math.cos((la1 + la2) / 2 * RAD), y = la2 - la1; return Math.hypot(x, y) * 111.2; }
  /* zones à moins de km du point c (au plus près de leur rectangle englobant) */
  function near(zones, c, km) { const dla = km / 111.2, dlo = km / (111.2 * Math.max(0.2, Math.cos(c.lat * RAD)));
    return zones.filter(z => { const la = Math.max(z.b[0], Math.min(z.b[2], c.lat)), lo = Math.max(z.b[1], Math.min(z.b[3], c.lng)); if (Math.abs(la - c.lat) > dla || Math.abs(lo - c.lng) > dlo) return false; return distKm(c.lat, c.lng, la, lo) <= km; }); }

  /* ---------- croisement du volume de l'ISV avec les zones ----------
     S = échantillons du volume : { lat, lng, zt (haut, m mer), zb (bas, m mer ; -Infinity = jusqu'au sol), zn (bas de la partie NOMINALE : la trace, ou l'ouverture
     sous le largage ; en dessous, on n'y passe qu'en secours), gnd (sol, m, ou null), ln (file), s, part }
     zones = zones candidates (classes C, P, A). o = { fl(n, pt), gnd0 (sol de repli), actKm, pref(z) }
     Rend { need : tranches à faire activer (plus petit ensemble), holes, proh : zones P traversées, act : activités proches, S (avec .hole, .cov) } */
  function cross(zones, S, o) {
    o = o || {}; const EPS = 1, C = zones.filter(z => z.k === 'C' && z.g.length >= 6), PZ = zones.filter(z => z.k === 'P' && z.g.length >= 6), AZ = zones.filter(z => z.k === 'A');
    let s0 = 90, n0 = -90, w0 = 180, e0 = -180; S.forEach(p => { s0 = Math.min(s0, p.lat); n0 = Math.max(n0, p.lat); w0 = Math.min(w0, p.lng); e0 = Math.max(e0, p.lng); });
    const boxHit = z => !(z.b[2] < s0 || z.b[0] > n0 || z.b[3] < w0 || z.b[1] > e0);
    const sl = []; /* tranches candidates : une par volume de chaque zone */ C.filter(boxHit).forEach(z => z.v.forEach((v, i) => sl.push({ z, v, i, n: 0, zmax: -Infinity, zmin: Infinity, S: [], parts: {} })));
    const pz = []; PZ.filter(boxHit).forEach(z => z.v.forEach(v => pz.push({ z, v, S: [], Sn: [], parts: {} })));
    const pieces = []; /* morceaux élémentaires de colonne : { i (échantillon), a, b, by : tranches qui le couvrent } */
    S.forEach((p, i) => { const gnd = p.gnd != null ? p.gnd : (o.gnd0 != null ? o.gnd0 : 0), ctx = { gnd, fl: n => (o.fl ? o.fl(n, p) : n * 100 * FT) }, lo = isFinite(p.zb) ? p.zb : gnd, hi = Math.max(lo, p.zt), zn = Math.max(lo, Math.min(hi - EPS, p.zn != null ? p.zn : lo));
      p.hole = []; p.cov = []; p.hn = false; if (hi - lo < EPS) return;
      const here = []; sl.forEach(k => { if (p.lat < k.z.b[0] || p.lat > k.z.b[2] || p.lng < k.z.b[1] || p.lng > k.z.b[3] || !inPoly(k.z.g, p.lat, p.lng)) return; const zh = limZ(k.v.hi, ctx), a = Math.max(lo, limZ(k.v.lo, ctx)), b = Math.min(hi, zh); if (b - a >= EPS) {
        /* v0.94.29 : volume exclu d'une ZRT de SUP AIP (k.z.ex : contour + limites) retiré de la tranche à cet endroit */
        let iv = [[a, b]]; (k.z.ex || []).forEach(e => { if (!inPoly(e.g, p.lat, p.lng)) return; const xa = limZ(e.lo, ctx), xb = limZ(e.hi, ctx); iv = [].concat(...iv.map(([u, w]) => [[u, Math.min(w, xa)], [Math.max(u, xb), w]].filter(([q, r]) => r - q >= EPS))); });
        iv.forEach(([u, w]) => here.push({ k, a: u, b: w })); if (iv.length && zh <= hi + EPS) k.full = true; /* l'ISV monte jusqu'au plafond de la tranche */ } });
      pz.forEach(k => { if (p.lat < k.z.b[0] || p.lat > k.z.b[2] || p.lng < k.z.b[1] || p.lng > k.z.b[3] || !inPoly(k.z.g, p.lat, p.lng)) return; const zl = limZ(k.v.lo, ctx), zh = limZ(k.v.hi, ctx), a = Math.max(lo, zl), b = Math.min(hi, zh); if (b - a >= EPS) { k.S.push(i); k.parts[p.part] = 1; if (Math.min(hi, zh) - Math.max(zn, zl) >= EPS) k.Sn.push(i); } });
      const cuts = [lo, hi]; here.forEach(h => { cuts.push(h.a, h.b); }); cuts.sort((x, y) => x - y);
      for (let j = 1; j < cuts.length; j++) { const a = cuts[j - 1], b = cuts[j]; if (b - a < EPS) continue; const m = (a + b) / 2, by = here.filter(h => h.a <= m && h.b >= m);
        if (by.some(h => h.k.z.free)) { by.filter(h => h.k.z.free).forEach(h => { h.k.used = true; }); continue; } /* v0.78.0 (Henri) : couvert par le parachutage d'un terrain (ENR 5.5) : rien à activer, pas de rouge */
        if (!by.length) { const L = p.hole[p.hole.length - 1]; if (L && Math.abs(L[1] - a) < EPS) L[1] = b; else p.hole.push([a, b]); if (b - Math.max(a, zn) >= EPS) p.hn = true; /* rien à la hauteur même de l'ISV */ } else pieces.push({ i, a, b, by }); } });
    /* plus petit ensemble : d'abord les tranches seules à couvrir un morceau, puis de proche en proche celle qui couvre le plus de ce qui reste */
    const chosen = new Set(), pref = k => (o.pref ? o.pref(k.z) : 0); let left = pieces;
    /* o.pre (Set de clés « id|n° de volume ») : tranches déjà retenues par un autre croisement (toutes les traces de la zone de relaxation) ;
       elles sont prises d'office là où elles couvrent, on n'en ajoute d'autres que pour ce qu'elles laissent découvert */
    left.forEach(q => { if (q.by.length === 1) chosen.add(q.by[0].k); });
    for (let g = 0; g < 200; g++) { left = left.filter(q => !q.by.some(h => chosen.has(h.k))); if (!left.length) break;
      const sc = new Map(); left.forEach(q => q.by.forEach(h => sc.set(h.k, (sc.get(h.k) || 0) + (q.b - q.a)))); let best = null, bs = -1; sc.forEach((v, k) => { const x = v * (1 + 0.05 * pref(k)); if (x > bs) { bs = x; best = k; } }); if (!best) break; chosen.add(best); }
    /* ce que chaque tranche retenue couvre vraiment (un morceau couvert par deux tranches retenues compte pour les deux) */
    pieces.forEach(q => q.by.forEach(h => { if (!chosen.has(h.k)) return; const k = h.k, p = S[q.i]; k.n++; k.zmax = Math.max(k.zmax, q.b); k.zmin = Math.min(k.zmin, q.a); if (k.S[k.S.length - 1] !== q.i) k.S.push(q.i); k.parts[p.part] = 1; p.cov.push({ k, a: q.a, b: q.b }); }));
    const free = sl.filter(k => k.used).map(k => ({ z: k.z, v: k.v }));
    const need = [...chosen].map(k => ({ key: k.z.id + '|' + k.i, z: k.z, v: k.v, zmin: k.zmin, zmax: k.zmax, S: k.S, parts: k.parts, full: !!k.full }));
    const proh = pz.filter(k => k.S.length).map(k => ({ z: k.z, v: k.v, S: k.Sn.length ? k.Sn : k.S, parts: k.parts, nom: k.Sn.length > 0 }));
    /* activités signalées (ENR 5.5) : un point (ou un petit contour) à moins de actKm d'un échantillon dont la colonne recoupe la tranche */
    const act = [], aKm = o.actKm == null ? 3 : +o.actKm; if (aKm > 0) { const dla = aKm / 111.2;
      AZ.forEach(z => { if (z.b[2] < s0 - dla || z.b[0] > n0 + dla || z.b[3] < w0 - 2 * dla || z.b[1] > e0 + 2 * dla) return; let best = null;
        S.forEach(p => { let d = Infinity; if (z.g.length >= 6 && inPoly(z.g, p.lat, p.lng)) d = 0; else for (let i = 0; i < z.g.length; i += 2) d = Math.min(d, distKm(p.lat, p.lng, z.g[i], z.g[i + 1])); if (d > aKm) return;
          const gnd = p.gnd != null ? p.gnd : (o.gnd0 != null ? o.gnd0 : 0), ctx = { gnd, fl: n => (o.fl ? o.fl(n, p) : n * 100 * FT) }, lo = isFinite(p.zb) ? p.zb : gnd;
          if (z.v.some(v => Math.min(p.zt, limZ(v.hi, ctx)) - Math.max(lo, limZ(v.lo, ctx)) >= EPS) && (!best || d < best.d)) best = { d }; });
        if (best) act.push({ z, d: best.d }); }); act.sort((a, b) => a.d - b.d); }
    return { need, free, proh, act, S, nHole: S.filter(p => p.hole.length).length, n: S.length };
  }

  const api = { KEEP, TYPE_T, Parser, effEnd, limZ, limTxt, volTxt, parseLim, inPoly, distKm, near, cross, hor, FT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AIP = api;
})(typeof window !== 'undefined' ? window : globalThis);
