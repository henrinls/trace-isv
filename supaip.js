'use strict';
// v0.64.0 (Henri, 08/12/2026) — import en une fois : lecture d'un SUP AIP (PDF du SIA) pour en tirer les zones (ZRT, ZDT…).
// SupAip.parse(items) travaille sur le texte du PDF avec sa position ({ p: page, s: texte, x, y, w, h }, y compté depuis le haut) :
// aucun accès à l'écran ici (testé avec node). Tout ce qui n'est pas compris est rendu dans « notes » / « unread », jamais ignoré.
(function (root) {
  const MONTHS = { janvier: 1, jan: 1, 'février': 2, fevrier: 2, 'fév': 2, fev: 2, feb: 2, mars: 3, mar: 3, avril: 4, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juillet: 7, juil: 7, jul: 7, 'août': 8, aout: 8, aug: 8, septembre: 9, sept: 9, sep: 9, octobre: 10, oct: 10, novembre: 11, nov: 11, 'décembre': 12, decembre: 12, 'déc': 12, dec: 12 };
  const Q1 = "['’′‘`´]", Q2 = "(?:''|’’|′′|\"|″|”|“|‘‘|´´)", NUM = '(\\d{1,2}(?:[.,]\\d+)?)';
  const RE_DMS = new RegExp(`(\\d{1,2})\\s*°\\s*(\\d{1,2})\\s*${Q1}\\s*(?:${NUM}\\s*${Q2}?)?\\s*([NS])\\s*[-–—,;/]?\\s*(\\d{1,3})\\s*°\\s*(\\d{1,2})\\s*${Q1}\\s*(?:${NUM}\\s*${Q2}?)?\\s*([EWO])(?![A-Za-zÀ-ÿ])`, 'g');
  /* pas de « regard en arrière » dans cette expression (illisible par les Safari d'avant 16.4) : le caractère d'avant est vérifié à la main */
  const RE_CMP = /(\d{2})(\d{2})(\d{2}(?:[.,]\d+)?)\s*([NS])\s*[-–—,;/]?\s*(\d{3})(\d{2})(\d{2}(?:[.,]\d+)?)\s*([EWO])(?![A-Za-zÀ-ÿ])/g;
  const f = s => (s == null || s === '' ? 0 : parseFloat(String(s).replace(',', '.')));
  function coordsIn(txt) { const out = []; let m;
    const push = (m, i) => { const lat = (+m[1] + +m[2] / 60 + f(m[3]) / 3600) * (m[4] === 'S' ? -1 : 1), lng = (+m[5] + +m[6] / 60 + f(m[7]) / 3600) * (m[8] === 'E' ? 1 : -1);
      if (+m[1] <= 90 && +m[2] < 60 && f(m[3]) < 60 && +m[5] <= 180 && +m[6] < 60 && f(m[7]) < 60) out.push({ lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, txt: m[0].trim(), i, n: m[0].length }); };
    RE_DMS.lastIndex = 0; while ((m = RE_DMS.exec(txt))) push(m, m.index);
    RE_CMP.lastIndex = 0; while ((m = RE_CMP.exec(txt))) { if (m.index > 0 && /[\d.,]/.test(txt[m.index - 1])) { RE_CMP.lastIndex = m.index + 1; continue; } if (!out.some(c => m.index >= c.i && m.index < c.i + c.n)) push(m, m.index); }
    return out.sort((a, b) => a.i - b.i); }
  const rest = (txt, C) => { let s = txt; C.slice().sort((a, b) => b.i - a.i).forEach(c => { s = s.slice(0, c.i) + ' ' + s.slice(c.i + c.n); }); return s.replace(/[-–—,;:.\s]+/g, ' ').trim(); };
  /* v0.94.29 (SUP AIP 003/24 : « Du lundi 29 janvier au jeudi 1er février 2024 ») : une date sans année prend celle de la date suivante ;
     avant, seule la 2de était lue (« valable le 01/02/2024 »). */
  function dates(txt) { const out = [], re = /(\d{1,2})\s*(?:er)?\s+([A-Za-zéûÉÛ]{3,9})\.?(?:\s+(\d{4}))?/g, raw = []; let m; while ((m = re.exec(txt))) { const mo = MONTHS[m[2].toLowerCase()]; if (mo && +m[1] >= 1 && +m[1] <= 31) raw.push([m[3] || null, mo, +m[1]]); }
    for (let i = raw.length - 1, y = null; i >= 0; i--) { if (raw[i][0]) y = raw[i][0]; else raw[i][0] = y; }
    raw.forEach(r => { if (r[0]) out.push(`${r[0]}-${String(r[1]).padStart(2, '0')}-${String(r[2]).padStart(2, '0')}`); });
    const re2 = /(\d{1,2})\/(\d{1,2})\/(\d{4})/g; while ((m = re2.exec(txt))) out.push(`${m[3]}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`); return out; }
  const isLat = s => /^\s*LIMITES?\s+LAT[ÉE]RALES?\s*:?\s*$/i.test(s), isVer = s => /^\s*LIMITES?\s+VERTICALES?\s*:?\s*$/i.test(s);
  const JUNK = /^(SUP AIP|Date de publication|Page \d|©|FR$|EN$|Extrait carte)/i;
  function circle(c, rM, n) { const out = [], R = 6371008.8, la = c.lat * Math.PI / 180, lo = c.lng * Math.PI / 180, d = rM / R; n = n || 72;
    for (let k = 0; k < n; k++) { const b = 2 * Math.PI * k / n, la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b)), lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
      out.push({ lat: Math.round(la2 * 180 / Math.PI * 1e6) / 1e6, lng: Math.round(lo2 * 180 / Math.PI * 1e6) / 1e6 }); } return out; }
  /* lignes d'une liste d'éléments : mêmes y (à 3 points près), collés de gauche à droite */
  function lines(items) { const L = []; items.slice().sort((a, b) => a.p - b.p || a.y - b.y || a.x - b.x).forEach(it => { const l = L[L.length - 1]; if (l && l.p === it.p && Math.abs(l.y - it.y) < 3) { l.s += (it.x - l.x1 > Math.max(1, (it.h || 10) * 0.2) ? ' ' : '') + it.s; l.x1 = it.x + it.w; l.items.push(it); } else L.push({ p: it.p, y: it.y, x: it.x, x1: it.x + it.w, s: it.s, h: it.h || 10, items: [it] }); });
    L.forEach(l => { l.items.sort((a, b) => a.x - b.x); let s = '', x1 = null; l.items.forEach(it => { s += (x1 != null && it.x - x1 > Math.max(1, (it.h || 10) * 0.2) ? ' ' : '') + it.s; x1 = it.x + it.w; }); l.s = s; l.x = l.items[0].x; l.x1 = x1; }); return L; }
  function limits(txt) { const t = String(txt || '').replace(/\s+/g, ' ').trim(), m = /^(.*?)\s*\/\s*(.*)$/.exec(t); return m ? { lo: m[1].trim(), hi: m[2].trim(), txt: t } : { lo: '', hi: '', txt: t }; }
  /* v0.94.28 (capture d'Henri, SUP AIP 003/24 DSV Solenzara) : le nom pris était une phrase entière (« …la ZRT interfère. LIMITES
     LATERALES ET VERTICALES ZRT DSV SOLENZARA »). Quand la ligne contient du texte courant avant un intitulé en majuscules, on garde
     l'intitulé à partir du DERNIER ZRT / ZDT / ZIT / TSA / TRA. */
  function zoneName(n) { n = String(n || '').replace(/\s+/g, ' ').trim(); if (!/[a-zà-ÿ]{3}/.test(n) && n.length < 60) return n;
    const re = /\b(Z[RDI]T|TSA|TRA)\b[A-Z0-9À-Ý '’\-\/.]*$/g; let m, last = null; while ((m = re.exec(n))) { last = m; if (m.index === re.lastIndex) re.lastIndex++; }
    const t = last ? last[0].replace(/[\s.\-]+$/, '').trim() : ''; return t.length >= 6 ? t : n; }
  /* v0.94.29 : points d'un contour, ARCS compris : « arc (anti-)horaire de 2.00 NM de rayon centré sur <centre> » entre le point d'avant et
     le point d'après → points intermédiaires tous les 5° (anti-horaire = cap décroissant vu du centre). */
  function ptsOf(L, notes) { const tok = [];
    L.forEach(l => { const s = l.s, am = /arc\s+(anti[\s-]?horaire|horaire)\s+de\s+([\d.,]+)\s*(NM|km|m)\b[^]*?centr[ée]+\s+sur/i.exec(s), C = coordsIn(s);
      if (am && C.length) { tok.push({ arc: { ccw: /anti/i.test(am[1]), rM: f(am[2]) * (/NM/i.test(am[3]) ? 1852 : /km/i.test(am[3]) ? 1000 : 1), c: C[C.length - 1] } }); return; }
      const r = rest(s, C); C.forEach(c => tok.push({ lat: c.lat, lng: c.lng, txt: c.txt })); if (r && notes) notes.push(r); });
    const out = []; tok.forEach((t, i) => { if (!t.arc) { out.push(t); return; } const a = out[out.length - 1], b = tok.slice(i + 1).find(x => !x.arc); if (!a || !b) { if (notes) notes.push('arc incomplet'); return; }
      const c = t.arc.c, k = Math.cos(c.lat * Math.PI / 180), ang = p => Math.atan2((p.lng - c.lng) * k, p.lat - c.lat), a0 = ang(a); let a1 = ang(b);
      if (t.arc.ccw) { while (a1 > a0) a1 -= 2 * Math.PI; } else { while (a1 < a0) a1 += 2 * Math.PI; }
      const rD = t.arc.rM / 111320, n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (5 * Math.PI / 180)));
      for (let j = 1; j < n; j++) { const q = a0 + (a1 - a0) * j / n; out.push({ lat: c.lat + rD * Math.cos(q), lng: c.lng + rD * Math.sin(q) / k, txt: '' }); }
      tok.arcDone = true; });
    if (tok.arcDone && notes) notes.arcOk = true; return out; }
  function zoneFrom(name, colLines, limTxt, meta) { /* colLines : lignes de la colonne entre les deux titres */
    const z = Object.assign({ name: zoneName(name), pts: [], notes: [], warn: [] }, limits(limTxt), meta || {}), all = colLines.map(l => l.s).join('\n'); let cen = null;
    /* v0.94.29 (SUP AIP 003/24 DSV Solenzara) : « A l'exclusion de la zone … aux limites verticales SFC / 5000ft AMSL et aux limites
       latérales suivantes : » → ce qui suit est un VOLUME EXCLU (z.ex), plus mélangé au contour de la zone (13 points au lieu de 7). */
    const iEx = colLines.findIndex(l => /\bexclusion\b/i.test(l.s));
    if (iEx >= 0) { const exL = colLines.slice(iEx + 1), head = colLines[iEx].s, lm = /\b(SFC|GND|FL\s*\d{2,3}|\d{3,5}\s*ft(?:\s*AMSL|\s*ASFC)?)\s*\/\s*(FL\s*\d{2,3}|\d{3,5}\s*ft(?:\s*AMSL|\s*ASFC)?|UNL)/i.exec(head);
      colLines = colLines.slice(0, iEx); const e = { pts: ptsOf(exL, []), lo: lm ? lm[1].trim() : '', hi: lm ? lm[2].trim() : '', txt: head.replace(/\s+/g, ' ').trim() };
      if (e.pts.length > 1) { const a = e.pts[0], b = e.pts[e.pts.length - 1]; if (Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6) e.pts.pop(); }
      z.ex = [e]; if (!lm) z.warn.push('limites verticales du volume exclu non lues'); if (e.pts.length < 3) z.warn.push('volume exclu : moins de 3 points lus'); }
    z.pts = ptsOf(colLines, z.notes); if (z.notes.arcOk) z.arcOk = true;
    const allM = colLines.map(l => l.s).join('\n'), cm = /cercle\s+de\s+([\d.,]+)\s*(NM|km|m)\s+de\s+rayon/i.exec(allM.replace(/\n/g, ' ')), arc = /\barc\b/i.test(allM) && !z.arcOk;
    if (cm && z.pts.length === 1 && !arc) { cen = z.pts[0]; const rM = f(cm[1]) * (/NM/i.test(cm[2]) ? 1852 : /km/i.test(cm[2]) ? 1000 : 1); z.circle = { c: { lat: cen.lat, lng: cen.lng }, rM, txt: cm[0] }; z.pts = circle(cen, rM).map(p => Object.assign(p, { txt: '' })); z.notes = z.notes.filter(n => !/cercle|rayon|centr/i.test(n)); }
    if (arc) z.warn.push('arc de cercle non lu : contour à corriger à la main');
    if (z.pts.length > 1) { const a = z.pts[0], b = z.pts[z.pts.length - 1]; if (Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6) z.pts.pop(); else if (!z.circle) z.warn.push('le dernier point ne revient pas au premier (contour refermé par l\'appli)'); }
    if (z.pts.length < 3) z.warn.push(z.pts.length ? 'moins de 3 points lus' : 'aucune coordonnée lue');
    if (z.notes.length) z.warn.push('texte non interprété : ' + z.notes.join(' · '));
    if (!z.txt) z.warn.push('limites verticales non lues');
    z.kind = /^\s*ZDT\b/i.test(z.name) ? 'danger' : 'zrt'; if (/ZRT\s*\/\s*ZDT|ZDT\s*\/\s*ZRT/i.test(z.name)) z.mixed = true;
    return z; }
  function parse(items) {
    items = items.filter(it => it && it.s && String(it.s).trim()); const L = lines(items), text = L.map(l => l.s).join('\n'), out = { num: '', title: '', pub: '', from: null, to: null, validText: '', zones: [], unread: [] };
    let m = /SUP\s+AIP\s*(?:N[°o]\s*)?(\d{1,4})\s*\/\s*(\d{2,4})/i.exec(text); if (m) out.num = `${m[1]}/${m[2]}`;
    m = /Date de publication\s*:\s*([^\n]+)/i.exec(text); if (m) out.pub = m[1].trim();
    /* objet et période de validité : lignes de la 1re page entre les étiquettes */
    const p1 = L.filter(l => l.p === L[0].p), iO = p1.findIndex(l => /^\s*Objet\s*:?/i.test(l.s) || l.items.some(it => /^Objet\s*:?$/i.test(it.s.trim()))), iV = p1.findIndex(l => /En vigueur\s*:?/i.test(l.s)), iL = p1.findIndex(l => /^\s*Lieux?\s*:?/i.test(l.s));
    if (iO >= 0 || iV > 0) { const a = Math.max(0, (iO >= 0 ? iO : iV) - 1), b = iV > 0 ? iV : Math.min(p1.length, a + 4); out.title = p1.slice(a, b).filter(l => !JUNK.test(l.s.trim()) && !/Internet\s*:|^www\./i.test(l.s.trim())).map(l => l.s.replace(/^\s*Objet\s*:?\s*/i, '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' '); }
    if (iV >= 0) { const b = iL > iV ? iL : Math.min(p1.length, iV + 3), vt = p1.slice(iV, b).map(l => l.s).join(' ').replace(/^.*?En vigueur\s*:?\s*/i, '').replace(/\s+/g, ' ').trim(); out.validText = vt; const D = dates(vt);
      if (D.length) { out.from = D[0]; out.to = D.length > 1 ? D[D.length - 1] : (/compter|partir|from/i.test(vt) ? null : D[0]); } }
    /* tableaux de zones : un titre « LIMITES LATÉRALES » par colonne */
    const heads = items.filter(it => isLat(it.s)).map(it => ({ p: it.p, y: it.y, xc: it.x + it.w / 2, it })), vheads = items.filter(it => isVer(it.s)).map(it => ({ p: it.p, y: it.y, xc: it.x + it.w / 2 })), used = new Set();
    const bands = []; heads.sort((a, b) => a.p - b.p || a.y - b.y || a.xc - b.xc).forEach(h => { const b = bands[bands.length - 1]; if (b && b.p === h.p && Math.abs(b.y - h.y) < 4) b.cols.push(h); else bands.push({ p: h.p, y: h.y, cols: [h] }); });
    bands.forEach((B, bi) => { B.cols.sort((a, b) => a.xc - b.xc); const prev = bands[bi - 1] && bands[bi - 1].p === B.p ? bands[bi - 1] : null, next = bands[bi + 1] && bands[bi + 1].p === B.p ? bands[bi + 1] : null;
      B.cols.forEach((h, ci) => { const xa = ci ? (B.cols[ci - 1].xc + h.xc) / 2 : -Infinity, xb = ci < B.cols.length - 1 ? (h.xc + B.cols[ci + 1].xc) / 2 : Infinity, inCol = it => it.p === B.p && it.x + it.w / 2 >= xa && it.x + it.w / 2 < xb;
        const vh = vheads.filter(v => v.p === B.p && v.y > h.y && v.xc >= xa && v.xc < xb && (!next || v.y < next.y)).sort((a, b) => a.y - b.y)[0] || null, col = items.filter(inCol);
        const yEnd = vh ? vh.y : next ? next.y - 40 : Infinity, body = col.filter(it => it.y > h.y + 1 && it.y < yEnd - 1 && !JUNK.test(it.s.trim()) && !isLat(it.s) && !isVer(it.s));
        /* limites verticales : lignes juste sous leur titre */
        let lim = ''; if (vh) { const under = lines(col.filter(it => it.y > vh.y + 1 && it.y < vh.y + 40 && (!next || it.y < next.y - 30) && !JUNK.test(it.s.trim()) && !isLat(it.s))); if (under.length) { lim = under[0].s; if (under[1] && under[1].y - under[0].y < 16 && !/\//.test(under[0].s)) lim += ' / ' + under[1].s; under.slice(0, /\//.test(under[0].s) ? 1 : 2).forEach(l => l.items.forEach(it => used.add(it))); } }
        /* nom : lignes juste au-dessus du titre, sous le tableau précédent */
        const yTop = prev ? Math.max(...items.filter(it => it.p === B.p && it.y < B.y - 1 && it.y > prev.y).filter(it => isVer(it.s)).map(it => it.y + 14), prev.y) : -Infinity;
        const tl = lines(col.filter(it => it.y < h.y - 1 && it.y > Math.max(yTop, h.y - 70) && !JUNK.test(it.s.trim()) && !isVer(it.s) && !coordsIn(it.s).length && !used.has(it))); tl.forEach(l => l.items.forEach(it => used.add(it)));
        body.forEach(it => used.add(it)); used.add(h.it);
        const bl = lines(body), ys = bl.map(l => l.y), xs = body.map(it => it.x), x1 = body.map(it => it.x + it.w);
        out.zones.push(zoneFrom(tl.map(l => l.s).join(' '), bl, lim, { page: B.p, box: { x0: Math.min(h.it.x, ...xs) - 6, x1: Math.max(h.it.x + h.it.w, ...x1) + 6, y0: (tl.length ? tl[0].y : h.y) - 14, y1: (vh ? vh.y + 26 : ys.length ? Math.max(...ys) + 8 : h.y + 20) } })); }); });
    /* coordonnées restées hors d'un tableau : autre mise en page → lecture approximative, par suites de coordonnées */
    const leftover = lines(items.filter(it => !used.has(it) && !JUNK.test(it.s.trim()))); let run = null, lastName = '';
    const flush = () => { if (run && run.L.length) { const cnt = run.L.reduce((n, l) => n + coordsIn(l.s).length, 0); if (cnt >= 3 || /cercle/i.test(run.L.map(l => l.s).join(' '))) { const z = zoneFrom(run.name || 'Zone sans nom', run.L, run.lim || '', { page: run.L[0].p, box: { x0: Math.min(...run.L.map(l => l.x)) - 6, x1: Math.max(...run.L.map(l => l.x1)) + 6, y0: run.L[0].y - 26, y1: run.L[run.L.length - 1].y + 20 } }); z.warn.unshift('mise en page inhabituelle : lecture approximative'); out.zones.push(z); } else run.L.forEach(l => { if (coordsIn(l.s).length) out.unread.push(`page ${l.p} : ${l.s}`); }); } run = null; };
    leftover.forEach(l => { const C = coordsIn(l.s), lim = /\b(SFC|GND|FL\s*\d{2,3}|\d{3,5}\s*(?:ft|m)\b)[^/\n]*\/\s*(FL\s*\d{2,3}|\d{3,5}\s*(?:ft|m)\b|UNL|ILL)/i.exec(l.s), isName = !C.length && !lim && l.s.length < 90 && /\b(Z[RDI]T|ZIT|TSA|TRA|ZONE)\b/i.test(l.s);
      if (C.length) { if (run && run.lim) flush(); if (!run) run = { name: lastName, L: [], lim: '' }; run.L.push(l); }
      else if (lim) { const t = l.s.slice(lim.index).trim(); if (run && !run.lim) run.lim = t; else if (!run && out.zones.length && !out.zones[out.zones.length - 1].txt) Object.assign(out.zones[out.zones.length - 1], limits(t)); }
      else if (isName) { flush(); lastName = l.s.trim(); }
      else if (run && !run.lim && /cercle|rayon|\barc\b|\bpuis\b|jusqu/i.test(l.s)) run.L.push(l);
      else flush(); }); flush();
    return out; }
  /* Texte positionné d'un PDF ouvert par pdf.js */
  async function itemsOf(doc) { const out = [], pages = [];
    for (let p = 1; p <= doc.numPages; p++) { const pg = await doc.getPage(p), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent(); pages.push({ w: vp.width, h: vp.height });
      tc.items.forEach(it => { if (it.str && it.str.trim()) out.push({ p, s: it.str, x: it.transform[4], y: vp.height - it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) || 10 }); }); }
    return { items: out, pages }; }
  root.SupAip = { parse, itemsOf, coordsIn, dates, circle, limits, zoneName };
})(typeof window !== 'undefined' ? window : globalThis);
