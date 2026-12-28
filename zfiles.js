'use strict';
// v0.64.0 (Henri, 08/12/2026) — « Fichiers de la zone » : import en une fois et plus d'Internet par défaut.
// Chargé AVANT app.js (qui s'en sert dès son démarrage) : rien ici ne touche aux variables d'app.js au chargement, seulement à l'appel.
// - une zone garde la liste de ses fichiers (current.files : fond de carte, altitudes, météo) ; les ZRT restent dans current.zrt ;
// - les données lourdes (grilles d'altitudes, prévisions, tuiles) sont dans IndexedDB (base « trace-isv-files »), jamais dans la zone ;
// - current.net = { bg, alt, wx, pw } : ce que la zone a le droit d'aller chercher sur Internet (rien par défaut) ;
// - plusieurs fichiers d'un même type se superposent : là où ils se recouvrent, le plus précis l'emporte ; un fichier passe avant Internet.
(function (root) {
  const RAD = Math.PI / 180;
  // ---------- IndexedDB ----------
  const DB = (() => { let p = null;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('trace-isv-files', 1); r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('tiles'); }; r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; }));
    const tx = (st, m, f) => open().then(db => new Promise((res, rej) => { const t = db.transaction(st, m), q = f(t.objectStore(st)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('stockage plein ?')); }));
    const range = pre => IDBKeyRange.bound(pre, pre + '￿');
    return { get: (st, k) => tx(st, 'readonly', s => s.get(k)), set: (st, k, v) => tx(st, 'readwrite', s => s.put(v, k)), del: (st, k) => tx(st, 'readwrite', s => s.delete(k)),
      putMany: (st, L) => tx(st, 'readwrite', s => { L.forEach(e => s.put(e[1], e[0])); }), delPrefix: (st, pre) => tx(st, 'readwrite', s => s.delete(range(pre))), count: (st, pre) => tx(st, 'readonly', s => s.count(range(pre))) }; })();
  const tileKey = (id, z, x, y) => `${id}/${z}/${x}/${y}`;
  function sinkFor(id) { let pend = []; const mem = new Map();
    const flush = async () => { if (!pend.length) return; const L = pend; pend = []; await DB.putMany('tiles', L); L.forEach(e => mem.delete(e[0])); };
    return { put: async (z, x, y, buf) => { const k = tileKey(id, z, x, y); pend.push([k, buf]); mem.set(k, buf); if (pend.length >= 40) await flush(); }, get: async (z, x, y) => { const k = tileKey(id, z, x, y); return mem.get(k) || (await DB.get('tiles', k)) || null; }, flush }; }

  // ---------- Internet : ce que la zone autorise ----------
  const NET_ALL = () => ({ bg: true, alt: true, wx: true, pw: true }), NET_NONE = () => ({ bg: false, alt: false, wx: false, pw: false });
  const once = {}; /* autorisation ponctuelle (recherche de lieu demandée par un bouton, hors-ligne d'une autre zone) */
  function netOk(cat) { if (root.ISV_STANDALONE) return false; if (once[cat]) return true; return !!(current.net && current.net[cat]); }
  function netCat(url) { const h = url.hostname, p = url.pathname;
    if (h === 'server.arcgisonline.com' || h === 'data.geopf.fr' || /(^|\.)tile\.opentopomap\.org$/.test(h)) return 'bg'; /* v0.67.0 : + OpenTopoMap */ if (h === 's3.amazonaws.com') return 'alt';
    if (h === 'api.open-meteo.com') return /\/elevation/.test(p) ? 'alt' : 'wx'; if (h === 'historical-forecast-api.open-meteo.com') return 'wx'; /* v0.80.2 : archives des prévisions (dates anciennes) */ if (h === 'overpass-api.de') return 'pw'; if (h === 'nominatim.openstreetmap.org') return 'search'; return 'autre'; }
  async function withNet(cats, fn) { cats.forEach(c => { once[c] = (once[c] || 0) + 1; }); try { return await fn(); } finally { cats.forEach(c => { once[c]--; }); } }

  // ---------- État en mémoire de la zone ouverte ----------
  const MEM = { key: null, loading: Promise.resolve(), dem: new Map(), demList: [], grib: new Map(), fields: new Map(), recs: new Map(), layers: new Map(), missing: new Set(), pend: new Map() };
  const files = () => (Array.isArray(current.files) ? current.files : (current.files = []));
  const ofType = t => files().filter(f => f.type === t && f.state === 'ok');
  function load() { const want = files().filter(f => (f.type === 'alt' || f.type === 'wx') && f.state === 'ok').map(f => f.id), key = (current.id || 'tmp') + '|' + want.join(',');
    if (MEM.key === key) return MEM.loading; MEM.key = key;
    MEM.loading = (async () => { let ch = false;
      for (const st of ['dem', 'grib']) for (const id of [...MEM[st].keys()]) if (!want.includes(id)) { MEM[st].delete(id); ch = true; }
      for (const f of files()) { if (f.state !== 'ok' || (f.type !== 'alt' && f.type !== 'wx')) continue; const M = f.type === 'alt' ? MEM.dem : MEM.grib; if (M.has(f.id)) continue;
        let d = null; try { d = await DB.get('data', 'f:' + f.id); } catch (e) { console.error(e); } if (MEM.key !== key) return; if (d) { M.set(f.id, d); MEM.missing.delete(f.id); ch = true; } else MEM.missing.add(f.id); }
      /* fond de carte sans aucune image sur ce téléphone (zone importée d'un autre appareil) : à recharger */
      for (const f of files()) if (f.type === 'bg' && f.state === 'ok') { let n = 1; try { n = await DB.count('tiles', f.id + '/'); } catch (e) {} if (MEM.key !== key) return; if (n) MEM.missing.delete(f.id); else MEM.missing.add(f.id); }
      MEM.demList = Terrain.sortByRes(files().filter(f => f.type === 'alt' && MEM.dem.has(f.id)).map(f => MEM.dem.get(f.id))); MEM.fields.clear(); MEM.recs.clear();
      if (ch) dataChanged(false); })().catch(e => console.error(e));
    return MEM.loading; }
  /* les données de la zone ont changé (chargées, fichier ajouté ou retiré) : tout ce qui en dépend est recalculé */
  function dataChanged(fresh) { try { MEM.fields.clear(); MEM.recs.clear(); solKey = null; if (typeof passMem !== 'undefined') passMem = {};
      if (fresh) { /* nouvelles altitudes : celles de la ZMT, du PTU et du point haut sont reprises dans le fichier */ current.zmtElevKey = null; (current.isvs || []).forEach(I => { I.ptuElevKey = null; I.ozmtElevKey = null; I.alti = null; }); }
      fillInputs(); redraw(); if (fresh) { try { refreshZmtElev(); refreshPtuElev(); } catch (e) {} } } catch (e) { console.error(e); } }

  // ---------- Altitudes ----------
  async function elev(pts) { await load(); const L = MEM.demList; if (!L.length) return null; return pts.map(p => Terrain.elev(L, p.lat, p.lng)); }
  const elevSync = p => (MEM.demList.length ? Terrain.elev(MEM.demList, p.lat, p.lng) : null);
  const hasAlt = () => ofType('alt').length > 0;

  // ---------- Météo ----------
  const whenOf = t => { const d = new Date(t); return `${dayStr(d)}T${pad2(d.getHours())}:00`; };
  const gribs = () => ofType('wx').filter(f => MEM.grib.has(f.id)).map(f => ({ f, g: MEM.grib.get(f.id) })).sort((a, b) => a.g.res - b.g.res || b.g.run - a.g.run);
  const hasWx = () => ofType('wx').length > 0;
  /* v0.64.1 (Henri, 08/12) : entre deux heures d'un fichier, les vents sont interpolés si l'écart ne dépasse pas prm.wxGapH heures */
  const gapMs = () => Math.max(0, +prm.wxGapH || 0) * 3600e3, H1 = 3600e3;
  /* heures rondes utilisables d'un fichier : celles qu'il contient (ex = 1) et celles comprises entre deux d'entre elles (ex = 0) */
  function hoursOf(g) { const out = [], T = g.times, gap = gapMs(); T.forEach((t, k) => { if (new Date(t).getMinutes() === 0) out.push([t, 1]); if (k && T[k] - T[k - 1] <= gap) for (let h = Math.ceil((T[k - 1] + 1) / H1) * H1; h < T[k]; h += H1) if (new Date(h).getMinutes() === 0) out.push([h, 0]); }); return out; }
  /* « prévision » de la zone pour un jour, au format attendu par app.js (model, fetched, time…) ; null = pas de fichier météo utilisable */
  function wxRec(date, netRec) { const G = gribs(); if (!G.length) return null; const key = date + '|' + G.map(x => x.f.id).join(',') + '|' + (netRec ? netRec.fetched : 0) + '|' + gapMs(); if (MEM.recs.has(key)) return MEM.recs.get(key);
    const T = new Set(), X = new Set(); G.forEach(x => hoursOf(x.g).forEach(([t, ex]) => { if (dayStr(new Date(t)) !== date) return; T.add(whenOf(t)); if (ex) X.add(whenOf(t)); }));
    let rec = null; if (T.size || !netRec) { const g0 = G[0].g; rec = { src: 'grib', date, exact: [...X].sort(), fetched: G.reduce((s, x) => s + (x.f.added || 0) % 1e9, 0) + (netRec ? netRec.fetched % 1e9 : 0), run: g0.run, model: g0.model + (G.length > 1 ? ` et ${G.length - 1} autre${G.length > 2 ? 's' : ''}` : '') + ' (fichier)', time: [...T].sort(), center: null, halfKm: 1e6, G, net: netRec || null, nFiles: G.length }; }
    MEM.recs.set(key, rec); return rec; }
  const boxOf = c => { const s = Math.floor((c.lat - 1.25) * 4) / 4, w = Math.floor((c.lng - 1.75) * 4) / 4; return { s, w, n: s + 2.75, e: w + 3.75 }; };
  const zoneCenter = () => { let c = null; try { c = zmtOf() || isv().ptu; } catch (e) {} return c || current.center; };
  function wxField(rec, when, center) { const t = new Date(when + ':00').getTime(), box = boxOf(center || zoneCenter()), gap = gapMs(), ck = rec.fetched + '|' + when + '|' + box.s + ',' + box.w + '|' + gap; if (MEM.fields.has(ck)) return MEM.fields.get(ck);
    const parts = []; rec.G.forEach(x => { const F = Grib.field(x.g, t, box, gap); if (F) parts.push(F); });
    let F = null; if (parts.length) { if (rec.net) { const Fn = fieldOf(rec.net, when); if (Fn) parts.push(Fn); } F = parts.length === 1 ? parts[0] : { parts }; }
    else if (rec.net) F = fieldOf(rec.net, when); /* 28/12/2026 : le fichier n'a pas cette heure → vents d'Internet, si le lieu y a droit (avant : calcul sans vent) */
    if (MEM.fields.size > 40) MEM.fields.clear(); MEM.fields.set(ck, F); return F; }
  /* heures (locales) pour lesquelles un fichier météo de la zone a des vents, tous jours confondus */
  function wxHours(all) { const T = new Set(); gribs().forEach(x => hoursOf(x.g).forEach(([t, ex]) => { if (ex || all) T.add(whenOf(t)); })); return [...T].sort(); } /* all : avec les heures interpolées */
  /* l'heure demandée n'est dans aucun fichier : heures (locales) entre lesquelles le fichier le plus précis qui la couvre est interpolé ; sinon null */
  function wxInterp(rec, when) { if (!rec || rec.src !== 'grib' || !when) return null; const t = new Date(when + ':00').getTime(); if (rec.G.some(x => x.g.steps[t])) return null; for (const x of rec.G) { const b = Grib.bracket(x.g, t, gapMs()); if (b && b.b != null) return [whenOf(b.a), whenOf(b.b)]; } return null; }
  const inB = (B, p) => p.lat >= B.s - 1e-9 && p.lat <= B.n + 1e-9 && p.lng >= B.w - 1e-9 && p.lng <= B.e + 1e-9;
  const wxCovers = (rec, p, when) => { const t = when ? new Date(when + ':00').getTime() : null; return rec.G.some(x => (t == null || Grib.bracket(x.g, t, gapMs())) && inB(x.g.bounds, p)); };
  /* 28/12/2026 : prévision gardée d'un autre endroit (ZMT ou PTU déplacé sans réseau) : avant, vents extrapolés sans le dire */
  function wxFar(rec) { const r = rec && (rec.net || rec); if (!r || !r.center || typeof r.dLat !== 'number') return ''; const c = r.center, I = isv();
    const out = p => p && (Math.abs(p.lat - c.lat) > r.dLat + 0.05 || Math.abs(p.lng - c.lng) > r.dLng + 0.07); const N = [out(zmtOf()) && 'La ZMT', out(I && I.ptu) && 'Le PTU'].filter(Boolean); if (!N.length) return '';
    return `${N.length > 1 ? 'La ZMT et le PTU sont' : N[0] + ' est'} hors de la zone de la prévision gardée (${Math.round(r.halfKm)} km autour d'un point à ${Math.round(Calc.dist(c, zmtOf() || I.ptu) / 1000)} km) : les vents ne valent rien ici, mets la prévision à jour avec du réseau`; }
  /* la trace ou un point sort de la zone couverte par les fichiers météo (et Internet ne complète pas) → texte d'avertissement */
  function wxCoverWarn() { try { if (!sol || !sol.ok) return ''; const rec = typeof wxFor === 'function' ? wxFor(current.when.slice(0, 10)) : null; if (!rec || rec.src !== 'grib' || rec.net) return wxFar(rec);
      const out = [], chk = (p, n) => { if (p && !wxCovers(rec, p, current.when) && !out.includes(n)) out.push(n); }; chk(zmtOf(), 'la ZMT'); chk(isv().ptu, 'le PTU'); (sol.trace || []).forEach(p => chk(p, 'la trace')); if (sol.vec) { chk(sol.vec.green, 'le vecteur'); chk(sol.vec.red, 'le vecteur'); }
      return out.length ? `${out.join(', ')} ${out.length > 1 ? 'sortent' : 'sort'} de la zone couverte par le fichier météo : au-delà, les vents du bord du fichier sont utilisés` : ''; } catch (e) { return ''; } }

  // ---------- Fonds de carte importés ----------
  const IdbLayer = L.GridLayer.extend({ createTile(c, done) { const img = document.createElement('img'); img.alt = ''; img.setAttribute('role', 'presentation');
    DB.get('tiles', tileKey(this.options.fid, c.z, c.x, c.y)).then(buf => { if (!buf) return done(null, img); const url = URL.createObjectURL(new Blob([buf], { type: new Uint8Array(buf, 0, 1)[0] === 0x89 ? 'image/png' : 'image/jpeg' }));
      img.onload = () => { URL.revokeObjectURL(url); done(null, img); }; img.onerror = () => { URL.revokeObjectURL(url); done(null, img); }; img.src = url; }).catch(() => done(null, img)); return img; } });
  const bgFiles = () => files().filter(f => f.type === 'bg' && f.zMax != null && (f.state === 'ok' || f.state === 'part')).sort((a, b) => b.res - a.res); /* du moins précis au plus précis : le plus précis dessiné dessus */
  /* v0.67.0 : les couches des fonds importés sont créées par le choix du fond (app.js, applyBg) : toutes (Automatique, le plus précis
     dessus) ou une seule, dans le plan voulu (1er ou 2e fond) ; MEM.layers garde, par fichier, ses couches affichées (pour les redessiner) */
  const layerSig = () => (current.id || 'tmp') + '|' + bgFiles().map(f => f.id + ':' + f.zMin + '-' + f.zMax + ':' + f.state).join(',');
  function makeLayers(id, pane) { const W = bgFiles().filter(f => !id || f.id === id);
    return W.map((f, k) => { const b = f.bounds, l = new IdbLayer({ fid: f.id, minNativeZoom: f.zMin, maxNativeZoom: f.zMax, minZoom: Math.max(0, f.zMin - 5), maxZoom: 22, bounds: L.latLngBounds([b.s, b.w], [b.n, b.e]), zIndex: 5 + k, keepBuffer: 1, pane });
      l.addTo(map); if (!MEM.layers.has(f.id)) MEM.layers.set(f.id, new Set()); MEM.layers.get(f.id).add(l); return l; }); }
  function forgetLayers(arr) { MEM.layers.forEach((set, id) => { arr.forEach(l => set.delete(l)); if (!set.size) MEM.layers.delete(id); }); }
  function syncLayers() { if (MEM.laySig === layerSig()) return; MEM.laySig = layerSig(); if (typeof applyBg === 'function') applyBg(true); }
  const refreshLayer = id => { const set = MEM.layers.get(id); if (set) set.forEach(l => l.redraw()); };
  const hasBg = () => bgFiles().some(f => f.state === 'ok');
  /* PDF : tuiles importées dessinées par-dessus le fond, dans le repère « pixels monde au zoom Z0 » du canevas g */
  async function drawPdf(g, Z0, z, X0, X1, Y0, Y1, only) { /* X0…Y1 : étendue de la page en pixels monde au zoom Z0 ; only (v0.67.0) : un seul fichier */
    for (const f of bgFiles()) { if (f.state !== 'ok' || (only && f.id !== only)) continue; const zl = Math.max(f.zMin, Math.min(f.zMax, z)), fl = 2 ** (Z0 - zl), sz = 256 * fl, B = f.bounds, n = 2 ** zl;
      const bx0 = Math.floor(Tiler.lngX(B.w, zl)), bx1 = Math.floor(Tiler.lngX(B.e, zl)), by0 = Math.floor(Tiler.latY(B.n, zl)), by1 = Math.floor(Tiler.latY(B.s, zl));
      const tx0 = Math.max(bx0, Math.floor(X0 / sz)), tx1 = Math.min(bx1, Math.floor(X1 / sz)), ty0 = Math.max(by0, Math.floor(Y0 / sz)), ty1 = Math.min(by1, Math.floor(Y1 / sz)); if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 4000) continue;
      for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) { if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue; try { const buf = await DB.get('tiles', tileKey(f.id, zl, tx, ty)); if (!buf) continue; const img = await createImageBitmap(new Blob([buf])); g.drawImage(img, tx * sz, ty * sz, sz + 0.5 * fl, sz + 0.5 * fl); if (img.close) img.close(); } catch (e) {} } } }

  // ---------- SUP AIP : avertissement de validité (seulement pour une couche affichée ; jamais dans le Briefing) ----------
  const frDate = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  const supPeriod = s => (s.from && s.to ? (s.from === s.to ? `le ${frDate(s.from)}` : `du ${frDate(s.from)} au ${frDate(s.to)}`) : s.from ? `à partir du ${frDate(s.from)}` : s.to ? `jusqu'au ${frDate(s.to)}` : '');
  function supWarn() { const d = current.when.slice(0, 10); return (current.zrt || []).filter(z => z.sup && z.show !== false && ((z.sup.from && d < z.sup.from) || (z.sup.to && d > z.sup.to))).map(z => `SUP AIP ${z.sup.num} valable ${supPeriod(z.sup)} : le saut du ${frDate(d)} est hors période`); }

  // ---------- Retirer un fichier, une zone ----------
  async function dropData(f) { try { await DB.del('data', 'f:' + f.id); if (f.type === 'bg') { await DB.delPrefix('tiles', f.id + '/'); await DB.del('data', 'prog:' + f.id); } } catch (e) { console.error(e); } }
  async function removeFile(id) { const f = files().find(x => x.id === id); if (!f) return; current.files = files().filter(x => x.id !== id); MEM.laySig = null; binAdd('f', f);
    const again = () => { MEM.laySig = null; MEM.key = null; setTimeout(async () => { await load(); syncLayers(); dataChanged(f.type === 'alt'); if (root.ZF.ui) root.ZF.ui.render(); }, 0); }; /* v0.96.0 : ↶ remet le fichier, ses données sont encore là */
    Undo.step(() => { current.files = files().concat(f); again(); }, () => { current.files = files().filter(x => x.id !== id); again(); });
    persist(); MEM.key = null; await load(); syncLayers(); dataChanged(f.type === 'alt'); }
  /* v0.96.0 : données d'un fichier ou d'un SUP AIP retiré, gardées pour ↶ ; effacées à l'ouverture suivante si aucun lieu ne s'en sert */
  const BIN = 'isv.filesBin', binGet = () => { try { const v = JSON.parse(localStorage.getItem(BIN)); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  function binAdd(k, x) { try { localStorage.setItem(BIN, JSON.stringify(binGet().filter(b => b.id !== x.id).concat({ k, id: x.id, type: x.type || '' }))); } catch (e) {} }
  async function binPurge() { const B = binGet(); if (!B.length) return; try { const used = new Set(); zones.concat([current]).forEach(q => { (q.files || []).forEach(f => used.add(f.id)); (q.zrt || []).forEach(r => used.add(r.id)); });
      for (const b of B) if (!used.has(b.id)) await (b.k === 'f' ? dropData(b) : dropLayerData({ id: b.id, sup: 1 })); const D = new Set(B.map(b => b.id)); localStorage.setItem(BIN, JSON.stringify(binGet().filter(b => !D.has(b.id)))); } catch (e) { console.error(e); } }
  document.addEventListener('DOMContentLoaded', binPurge);
  const binLayer = z => { if (z && z.sup) binAdd('s', { id: z.id }); };
  async function dropLayerData(z) { if (z && z.sup) { try { await DB.del('data', 'sup:' + z.id); await DB.del('data', 'pdf:' + z.id); } catch (e) {} } }
  /* un fichier peut être partagé par deux zones (zone exportée puis réimportée) : ses données ne partent qu'avec la dernière */
  const usedElse = (id, z) => { try { return zones.some(q => q.id !== z.id && (q.files || []).some(f => f.id === id)); } catch (e) { return false; } };
  async function dropZone(z) { for (const f of (z.files || [])) if (!usedElse(f.id, z)) await dropData(f); for (const r of (z.zrt || [])) await dropLayerData(r); }

  root.ZF = { DB, sinkFor, tileKey, netOk, netCat, withNet, NET_ALL, NET_NONE, MEM, files, ofType, load, dataChanged, elev, elevSync, hasAlt, hasWx, hasBg, wxRec, wxField, wxHours, wxInterp, wxCovers, wxCoverWarn, gribs, syncLayers, refreshLayer, bgFiles, drawPdf, makeLayers, forgetLayers, layerSig,
    supWarn, supPeriod, frDate, removeFile, dropZone, dropLayerData, dropData, binLayer, verifying: false, ui: null, render() { if (this.ui) this.ui.render(); } };
})(typeof window !== 'undefined' ? window : globalThis);
