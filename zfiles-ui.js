'use strict';
// v0.64.0 (Henri, 08/12/2026) — « Fichiers de la zone », partie écran (chargé après app.js, comme offline.js) :
// import en une fois (tri des fichiers par leur contenu, zips ouverts), écran noir gardé allumé pendant les longs traitements,
// récapitulatif avec les cases Internet, liste des fichiers de la zone, vérification et correction d'un SUP AIP sur la carte.
(function () {
  const Z = window.ZF, DB = Z.DB, SA = !!window.ISV_STANDALONE, el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const km = v => (v >= 20 ? String(Math.round(v)) : fmt1(v)), ext = B => { const mid = (B.s + B.n) / 2; return `${km((B.e - B.w) * 111.32 * Math.cos(mid * Math.PI / 180))} × ${km((B.n - B.s) * 110.95)} km`; };
  const mo = n => (n >= 1048576 * 1024 ? fmt1(n / 1073741824) + ' Go' : n >= 1048576 ? Math.round(n / 1048576) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' ko');
  const resTxt = r => (r >= 100 ? Math.round(r) : fmt1(r)) + ' m', r5 = v => Math.round(v * 1e5) / 1e5;
  let busy = false, stopFlag = false, resumeFor = null, lastRep = null;

  // ---------- éléments d'écran ----------
  const black = el('div', 'hidden'); black.id = 'zfBlack'; black.innerHTML = '<div class="zb"><b id="zbT"></b><div id="zbBar"><i></i></div><small id="zbS"></small><button id="zbStop" class="hidden">Interrompre</button></div>'; document.body.append(black);
  const dlg = el('div', 'hidden'); dlg.id = 'zfDlg'; dlg.innerHTML = '<div class="box"><p><b id="zdT">Fichiers de la zone</b></p><ul id="zdRep"></ul><div id="zdStatus"></div><div class="dlgbtns"><button id="zdMore">＋ D\'autres fichiers</button><button id="zdOk" class="primary">OK</button></div></div>'; document.body.append(dlg);
  const supBar = el('div', 'hidden'); supBar.id = 'supBar'; $('sumWarn').after(supBar);
  const supIsv = el('p', 'hint warnline hidden'); supIsv.id = 'supWarnIsv'; { const t = $('tab-isv'); t.insertBefore(supIsv, t.firstChild); }
  /* avertissement de validité des SUP AIP affichés : sur la carte et en tête de Prépa ISV (jamais dans le Briefing : Henri, 08/12) */
  function syncWarn() { const W = Z.verifying ? [] : Z.supWarn(), t = W.join(' · '); supBar.textContent = t ? '⚠️ ' + t : ''; supBar.classList.toggle('hidden', !t); supIsv.textContent = t ? '⚠️ ' + t : ''; supIsv.classList.toggle('hidden', !t); placeSupBar(); }
  /* v0.94.29 (capture d'Henri) : #supBar était posé à 132 px du haut (d'avant la barre rose) et passait sous le cadre Cap avion / Cap para.
     Maintenant : sous le cadre des caps (et la barre rose), à droite de la colonne de boutons de gauche. */
  function placeSupBar() { if (supBar.classList.contains('hidden')) return; const r = el => { const e = document.getElementById(el) || document.querySelector(el); if (!e) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? b : null; };
    const cap = r('capInfo'), rc = r('.rightcol'), tabs = r('tabBar') || r('.tabbar'), q = r('quick'), top = Math.max(cap ? cap.bottom : 0, rc ? rc.bottom : 0, tabs ? tabs.bottom : 0, 120) + 8;
    supBar.style.top = top + 'px'; supBar.style.left = ((q ? q.right : 0) + 8) + 'px'; supBar.style.right = '12px'; }
  window.placeSupBar = placeSupBar; window.addEventListener('resize', placeSupBar);

  // ---------- écran noir, écran gardé allumé ----------
  let lock = null, wantLock = false;
  async function keepAwake(on) { wantLock = on; try { if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; } }
  document.addEventListener('visibilitychange', () => { if (wantLock && !document.hidden && !lock) keepAwake(true); });
  function show(title, sub, mode, canStop) { black.className = mode === 'black' ? 'black' : 'dim'; $('zbT').textContent = title; $('zbS').textContent = sub || ''; $('zbBar').firstChild.style.width = '0%'; $('zbBar').classList.toggle('hidden', mode !== 'black'); $('zbStop').classList.toggle('hidden', !canStop); }
  function prog(f, sub) { $('zbBar').firstChild.style.width = `${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%`; if (sub != null) $('zbS').textContent = sub; }
  const hide = () => { black.className = 'hidden'; };
  $('zbStop').addEventListener('click', () => { stopFlag = true; $('zbS').textContent = 'Arrêt à la fin de la ligne en cours…'; });
  const tick = () => new Promise(r => setTimeout(r, 0));

  // ---------- reconnaissance d'un fichier par son contenu ----------
  const head = async (f, n) => new Uint8Array(await f.slice(0, n || 1100).arrayBuffer());
  const str = (u, a, b) => { let s = ''; for (let i = a; i < Math.min(b, u.length); i++) s += String.fromCharCode(u[i]); return s; };
  async function kindOf(f) { const u = await head(f), nm = (f.name || '').toLowerCase(), x = (nm.match(/\.([a-z0-9]+)$/) || [])[1] || '';
    if (u.length < 4) return 'vide';
    if (u[0] === 0x50 && u[1] === 0x4b && (u[2] === 3 || u[2] === 5)) return x === 'kmz' ? 'kmz' : 'zip';
    if ((u[0] === 0x49 && u[1] === 0x49 && (u[2] === 42 || u[2] === 43) && u[3] === 0) || (u[0] === 0x4d && u[1] === 0x4d && u[2] === 0 && (u[3] === 42 || u[3] === 43))) return 'geotiff';
    if (str(u, 0, 15) === 'SQLite format 3') return 'mbtiles';
    if (str(u, 0, 4) === '%PDF') return 'pdf';
    if (str(u, 0, 1100).indexOf('GRIB') >= 0 && (str(u, 0, 4) === 'GRIB' || x === 'grb' || x === 'grib' || x === 'grib2' || x === 'grb2')) return 'grib';
    const t = Terrain.sniff(u, nm); if (t) return t;
    if (x === 'ecw') return 'ecw'; if (x === 'jp2' || (u[4] === 0x6a && u[5] === 0x50)) return 'jp2'; if (x === 'sid') return 'sid';
    if (u[0] === 0xff && u[1] === 0xd8) return 'photo'; if (u[0] === 0x89 && u[1] === 0x50) return 'photo';
    const txt = new TextDecoder().decode(u).replace(/^﻿/, '').trimStart();
    if (/<SiaExport\b/.test(txt)) return 'sia'; if (/<AIXM-Snapshot\b/i.test(txt)) return 'aixm'; /* v0.75.0 : export de données du SIA (zones de l'AIP) */
    if (/^<\?xml|^<kml|^<gpx/i.test(txt) && /<kml|<gpx/i.test(txt + (f.size > 1100 ? await f.slice(0, 20000).text() : ''))) return 'vec';
    if (txt[0] === '{' || txt[0] === '[') return 'json';
    return 'inconnu'; }
  /* contenu d'un .zip : chaque fichier devient un fichier comme un autre (sauf ceux trop gros pour être décompressés en mémoire) */
  async function unzip(f, out, rep) { const n = Math.min(f.size, 66000), tail = new Uint8Array(await f.slice(f.size - n).arrayBuffer()), dv = new DataView(tail.buffer); let eo = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; } if (eo < 0) throw new Error('zip illisible');
    const cnt = dv.getUint16(eo + 10, true), csz = dv.getUint32(eo + 12, true), cof = dv.getUint32(eo + 16, true); if (cof === 0xffffffff || cnt === 0xffff) throw new Error('zip de plus de 4 Go : décompresse-le d\'abord');
    const cd = new Uint8Array(await f.slice(cof, cof + csz).arrayBuffer()), cv = new DataView(cd.buffer); let p = 0;
    for (let k = 0; k < cnt && p + 46 <= cd.length; k++) { if (cv.getUint32(p, true) !== 0x02014b50) break;
      const flags = cv.getUint16(p + 8, true), method = cv.getUint16(p + 10, true), cs = cv.getUint32(p + 20, true), us = cv.getUint32(p + 24, true), nl = cv.getUint16(p + 28, true), xl = cv.getUint16(p + 30, true), cl = cv.getUint16(p + 32, true), lo = cv.getUint32(p + 42, true);
      const name = new TextDecoder(flags & 0x800 ? 'utf-8' : 'utf-8').decode(cd.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const base = name.split('/').pop(); if (!base || name.endsWith('/') || /^__MACOSX\//.test(name) || base.startsWith('._') || base === '.DS_Store') continue;
      if (cs === 0xffffffff || us === 0xffffffff) { rep.push({ name: base, ok: false, txt: 'trop gros dans le zip (plus de 4 Go) : décompresse le zip d\'abord' }); continue; }
      const big = /\.(tif|tiff|mbtiles)$/i.test(base) ? 200e6 : 400e6; if (us > big) { rep.push({ name: base, ok: false, txt: `${mo(us)} dans un zip : le téléphone n'a pas la mémoire pour le décompresser. Décompresse le zip dans l'app Fichiers, puis charge « ${base} » directement.` }); continue; }
      if (method !== 0 && method !== 8) { rep.push({ name: base, ok: false, txt: 'compression du zip non lue' }); continue; }
      const lh = new DataView(await f.slice(lo, lo + 30).arrayBuffer()), ds = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), raw = f.slice(ds, ds + cs);
      try { const blob = method === 0 ? raw : await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); out.push(new File([blob], base)); }
      catch (e) { rep.push({ name: base, ok: false, txt: 'décompression impossible' }); } } }

  // ---------- import ----------
  function pick() { if (busy) return toast('Un import est déjà en cours'); askZoneName().then(ok => { if (!ok) return; resumeFor = null; const i = $('zfFile'); i.multiple = true; i.value = ''; i.click(); }); }
  /* v0.65.0 (Henri, 08/12/2026, iPhone) : en sélectionnant tous les fichiers d'un coup, un seul passait et les autres étaient dits « vides » ;
     un par un, tout passait. Non reproduit sur ordinateur : c'est le téléphone qui ne remet pas (ou pas tout de suite, ou pas longtemps) le
     contenu des fichiers choisis ensemble. Parades, toutes ici : 1. la lecture de TOUS les fichiers part dès la sélection, en même temps,
     sans rien attendre (ne jamais remettre un « await » avant) ; 2. un fichier jusqu'à prm.zfMemMo Mo est copié en mémoire tout de suite :
     il ne dépend plus du fichier temporaire du téléphone (total limité à 3 fois cette taille) ; 3. un fichier reçu vide ou incomplet est
     relu chaque seconde pendant prm.zfWaitS secondes ; 4. sinon le compte rendu dit exactement ce que le téléphone a remis. */
  let memUsed = 0;
  async function secure(f) { const max = Math.max(0, +prm.zfMemMo || 0) * 1048576, wait = Math.max(0, +prm.zfWaitS || 0) * 1000, t0 = Date.now(); let tries = 0, size = 0, got = 0, err = '';
    for (;;) { tries++; err = ''; got = 0;
      try { size = f.size;
        if (size > 0 && size <= max && memUsed + size <= 3 * max) { memUsed += size; let b = null; try { b = await f.arrayBuffer(); } finally { if (!b || b.byteLength < size) memUsed -= size; } got = b.byteLength; if (got >= size) return { f: new File([b], f.name, { type: f.type, lastModified: f.lastModified }), tries, mem: size }; }
        else if (size > 0) { got = (await f.slice(0, 1100).arrayBuffer()).byteLength; if (got >= Math.min(4, size)) return { f, tries, mem: 0, size }; } }
      catch (e) { err = String(e && (e.name || e.message) || 'erreur'); }
      if (Date.now() - t0 >= wait) return { f, tries, mem: 0, bad: { size, got, err, s: Math.round((Date.now() - t0) / 1000) } };
      await new Promise(r => setTimeout(r, 1000)); } }
  const badTxt = (b, tries) => `le téléphone n'a pas remis le contenu de ce fichier (${b.size ? `${mo(b.size)} annoncés, ${fmtInt(b.got)} octet${b.got > 1 ? 's' : ''} lu${b.got > 1 ? 's' : ''}` : 'taille annoncée : 0'}${b.err ? `, erreur ${b.err}` : ''} ; ${tries} essai${tries > 1 ? 's' : ''} en ${b.s} s) : recharge-le seul par « ＋ D'autres fichiers »`;
  /* v0.85.0 : fichiers glissés dans la fenêtre (voir dropFiles dans app.js) : même import que le choix de fichiers ; la lecture part
     tout de suite (comme à la sélection), le nom de la zone n'est demandé qu'ensuite si la zone n'en a pas */
  window.ZFbusy = () => busy;
  window.ZFdrop = L => { if (busy) return toast('Un import est déjà en cours'); resumeFor = null; memUsed = 0; const S = L.map(secure); busy = true; /* v0.89.0 : occupé dès le glisser (le nom du lieu peut être demandé avant l'import) */ askZoneName().then(ok => { busy = false; if (ok) importFiles(L, S); }, () => { busy = false; }); };
  $('zfFile').addEventListener('change', e => { const L = [...(e.target.files || [])]; if (!L.length) return; if (resumeFor) { const id = resumeFor; resumeFor = null; resumeWith(id, L[0]); } else { memUsed = 0; importFiles(L, L.map(secure)); } });
  const UNREAD = { ecw: 'format ECW (fermé) : illisible ici. Dans Global Mapper, exporte en GeoTIFF ou en MBTiles.', jp2: 'JPEG 2000 : illisible ici. Exporte en GeoTIFF ou en MBTiles.', sid: 'MrSID : illisible ici. Exporte en GeoTIFF ou en MBTiles.',
    photo: 'simple image, sans géoréférencement (un GeoTIFF envoyé comme photo est converti par le téléphone : envoie le fichier .tif lui-même). Pour caler une photo à la main : Zones › Fond de carte › Carte géoréf.', vide: 'fichier vide', inconnu: 'format non reconnu', aixm: 'export AIXM 4.5 du SIA : l\'appli lit l\'autre fichier du même .zip (XML_SIA_….xml). Charge le .zip du SIA tel quel.' };
  async function importFiles(list, secured) { if (busy) return; busy = true; stopFlag = false; const rep = [], sup = []; lastRep = rep;
    try { show('Lecture des fichiers…', list.length > 1 ? `${list.length} fichiers` : list[0].name, 'dim');
      const S = await Promise.all(secured || list.map(secure)); list = [];
      const seen = new Map(); S.forEach(r => { if (r.bad) rep.push({ name: r.f.name, ok: false, txt: badTxt(r.bad, r.tries) }); else { list.push(r.f); seen.set(r.f, r.size || 0); } });
      const items = []; for (const f of list) { let k; try { k = await kindOf(f); } catch (e) { k = 'inconnu'; }
        if (k === 'zip') { const inner = []; try { $('zbS').textContent = f.name; await unzip(f, inner, rep); } catch (e) { rep.push({ name: f.name, ok: false, txt: e.message || 'zip illisible' }); } for (const g of inner) { let kk; try { kk = await kindOf(g); } catch (e) { kk = 'inconnu'; } items.push({ f: g, k: kk === 'zip' ? 'inconnu' : kk, from: f.name }); } if (!inner.length && !rep.some(r => r.zipOf === f.name)) rep.push({ name: f.name, ok: false, txt: 'zip sans fichier utilisable', zipOf: f.name }); }
        else if (k === 'vide') rep.push({ name: f.name, ok: false, txt: `le téléphone a retiré ce fichier avant sa lecture (${mo(seen.get(f) || 0)} annoncés à la sélection, plus rien ensuite) : recharge-le seul par « ＋ D'autres fichiers »` }); /* v0.65.0 : lisible à la sélection (secure), vide ensuite */
        else items.push({ f, k }); }
      if (items.some(it => it.k === 'sia')) for (let i = items.length - 1; i >= 0; i--) if (items[i].k === 'aixm' || /^lisez[ _-]?moi\.txt$/i.test(items[i].f.name)) items.splice(i, 1); /* v0.75.0 : le .zip du SIA contient aussi la même chose en AIXM et un Lisez_moi : rien à en dire */
      const of = (...K) => items.filter(it => K.includes(it.k));
      /* 1. zones en KML, KMZ, GPX, GeoJSON */
      const V = of('vec', 'kmz', 'json'); if (V.length) await impVec(V, rep);
      /* 2. SUP AIP */
      for (const it of of('pdf')) { show('Lecture du SUP AIP…', it.f.name, 'dim'); await tick(); try { const job = await readSup(it.f); if (job.parsed.zones.length) sup.push(job); else rep.push({ name: it.f.name, ok: false, txt: 'PDF sans coordonnées de zone lisibles (pas un SUP AIP, ou PDF scanné en image)' }); } catch (e) { console.error(e); rep.push({ name: it.f.name, ok: false, txt: 'PDF illisible' }); } }
      /* 2 bis. zones de l'AIP (export XML du SIA) */
      for (const it of of('sia')) { show('Lecture des zones de l\'AIP…', it.f.name, 'dim'); await tick(); await impAip(it.f, rep); }
      /* 3. météo */
      for (const it of of('grib')) { show('Lecture du fichier météo…', it.f.name, 'dim'); await tick(); await impGrib(it.f, rep); }
      /* 4. altitudes */
      for (const it of of('usgs', 'dted')) { show('Lecture des altitudes…', it.f.name, 'dim'); await tick(); await impDem(it.f, it.k, rep); }
      /* 5. fonds de carte : longs → écran noir gardé allumé */
      const B = of('mbtiles', 'geotiff'); if (B.length) { await keepAwake(true); try { for (const it of B) { if (stopFlag) { rep.push({ name: it.f.name, ok: false, txt: 'pas traité (import interrompu) : recharge-le' }); continue; } if (it.k === 'mbtiles') await impMbt(it.f, rep); else await impTiff(it.f, rep, null); } } finally { await keepAwake(false); } }
      items.filter(it => UNREAD[it.k]).forEach(it => rep.push({ name: it.f.name, ok: false, txt: UNREAD[it.k] }));
    } catch (e) { console.error(e); rep.push({ name: 'import', ok: false, txt: 'erreur : ' + (e && e.message || e) }); }
    finally { hide(); busy = false; memUsed = 0; }
    Z.MEM.key = null; await Z.load(); Z.MEM.laySig = null; Z.syncLayers(); persist(); fillInputs(); redraw();
    for (const job of sup) { const r = await verify(job, null); rep.push(r ? { name: job.name, ok: true, type: 'zrt', txt: `ZRT · SUP AIP ${job.parsed.num || ''} · ${r.n} zone${r.n > 1 ? 's' : ''} gardée${r.n > 1 ? 's' : ''}${r.period ? ' · valable ' + r.period : ''}` } : { name: job.name, ok: false, txt: 'SUP AIP annulé : rien n\'a été gardé' }); }
    fitNew(rep); openDlg(rep); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
  /* la carte se cale sur ce qui vient d'être chargé : le fond de carte le plus précis ; sinon les ZRT ; jamais sur l'étendue des altitudes ou de la météo (trop large), et jamais si la ZMT est déjà posée */
  function fitNew(rep) { if (zmtOf()) return; const ok = rep.filter(r => r.ok && r.bounds), bg = ok.filter(r => r.type === 'bg'), B = (bg.length ? bg.slice(-1) : ok.filter(r => r.type === 'zrt')).map(r => r.bounds); if (!B.length) return; try { map.fitBounds(L.latLngBounds(B.map(b => [b.s, b.w]).concat(B.map(b => [b.n, b.e]))), { padding: [20, 20] }); } catch (e) {} }

  const PW_RX = /lignes?\s*([ée]lectriques?|HT|THT|haute\s*tension)|power\s*lines?|\bRTE\b|\bEnedis\b|\bHT[AB]\b|\d{2,3}\s*kV/i; /* v0.92.1 : fichier KML / GPX reconnu comme lignes électriques */
  async function impVec(V, rep) { const good = []; hide();
    for (const it of V) { const f = it.f; try { const txt = it.k === 'kmz' ? await unzipFirst(await f.arrayBuffer(), '.kml') : await f.text(); let js = null; if (it.k === 'json') { try { js = JSON.parse(txt); } catch (e) { rep.push({ name: f.name, ok: false, txt: 'JSON illisible' }); continue; }
          if (js && js.app === 'trace-isv') { rep.push({ name: f.name, ok: false, txt: 'fichier de l\'appli (zones, ISV ou paramètres) : à importer par son propre bouton « Importer »' }); continue; }
          if (js && ((js.trace_isv && js.trace_isv.kind === 'power') || (Array.isArray(js.features) && js.features.length && js.features.every(ft => ft && ft.properties && /^(line|minor_line|cable)$/.test(ft.properties.power || ''))))) { /* v0.92.1 : lignes électriques (export de l'appli ou OpenStreetMap) */
            const raw = parseGeoJsonLines(txt), F = js.features || [], L = raw.map((q, i) => { const pr = (F[i] && F[i].properties) || {}; return { k: pr.power === 'minor_line' ? 'minor' : 'line', v: pr.voltage || '', p: Array.from(q) }; });
            if (L.length) { await window.pwSetLines(f.name, L, js.trace_isv || {}); rep.push({ name: f.name, ok: true, txt: `Lignes électriques du lieu : ${L.length} tronçon(s)` }); } else rep.push({ name: f.name, ok: false, txt: 'aucune ligne électrique dans ce fichier' }); continue; } }
        const raw = js ? parseGeoJsonLines(txt) : parseTraces(txt); let n = 0; raw.forEach(l => { n += l.length; });
        if (!raw.length) { rep.push({ name: f.name, ok: false, txt: 'aucun contour dans ce fichier' }); continue; } if (n > 50000) { rep.push({ name: f.name, ok: false, txt: 'trop lourd (plus de 50 000 points)' }); continue; }
        if (!js && PW_RX.test(f.name + ' ' + txt.slice(0, 4000))) { const L = raw.map(q => ({ k: 'line', v: (/(\d{2,3})\s*kV/i.exec(f.name) || [])[1] ? (/(\d{2,3})\s*kV/i.exec(f.name)[1] * 1000) + '' : '', p: Array.from(q) })); await window.pwSetLines(f.name, L); rep.push({ name: f.name, ok: true, txt: `Lignes électriques du lieu : ${L.length} tronçon(s) (reconnues par le nom du fichier ou son contenu)` }); continue; } /* v0.92.1 : KML / GPX de lignes électriques */
        good.push({ f, raw, n }); } catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'fichier illisible' }); } }
    if (!good.length) return;
    const kind = 'autre'; /* v0.89.0 (Henri, 22/12/2026) : un KML, GPX ou GeoJSON n'est qu'un calque d'affichage : plus de question de type (seuls le fichier AIP et les SUP AIP comptent) */
    good.forEach(g => { const z = { id: layId(), t: 'imp', kd: kind, name: g.f.name.replace(/\.(kml|kmz|gpx|geojson|json)$/i, ''), show: true, lines: g.raw.map(l => ({ c: !!l.closed, p: Array.from(l) })) }; layersOf(isv()).push(z); /* v0.90.0 : calque importé de l'ISV ouverte */
      const P = [].concat(...z.lines.map(l => l.p)), la = P.map(q => q[0]), lo = P.map(q => q[1]); rep.push({ name: g.f.name, ok: true, type: 'zrt', bounds: { s: Math.min(...la), n: Math.max(...la), w: Math.min(...lo), e: Math.max(...lo) }, txt: `Calque de l'ISV « ${isv().name} » · ${z.lines.length} contour${z.lines.length > 1 ? 's' : ''} (affichage seulement)` }); }); }
  async function impDem(f, k, rep) { try { const d = k === 'dted' ? Terrain.parseDted(await f.arrayBuffer()) : await Terrain.parseUsgs(f, p => { $('zbS').textContent = `${f.name} · ${Math.round(p * 50)} %`; });
      const m = { id: uid('f'), type: 'alt', fmt: k, name: f.name, size: f.size, added: Date.now(), bounds: d.bounds, res: Math.round(d.res * 10) / 10, zmin: Math.round(d.zmin), zmax: Math.round(d.zmax), state: 'ok' };
      await DB.set('data', 'f:' + m.id, d); Z.MEM.dem.set(m.id, d); Z.files().push(m); altFresh = true;
      rep.push({ name: f.name, ok: true, type: 'alt', bounds: d.bounds, txt: descr(m) }); } catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'altitudes : ' + (e.message || 'fichier illisible') }); } }
  let altFresh = false;
  /* v0.75.0 (Henri, 21/12/2026) : zones de l'AIP. Le fichier (une trentaine de Mo, en ISO-8859-1) est lu par morceaux de 4 Mo ; on n'en garde que
     les zones de l'ENR 5 (≈ 2 Mo), pour toute la France : le tri autour de la ZMT se fait au calcul (la ZMT n'est pas encore posée à l'étape Fichiers). */
  async function impAip(f, rep) { try { const P = AIP.Parser(), dec = new TextDecoder('windows-1252'), CH = 4 << 20;
      for (let o = 0; o < f.size; o += CH) { P.feed(dec.decode(await f.slice(o, o + CH).arrayBuffer(), { stream: true })); $('zbS').textContent = `${f.name} · ${Math.round(100 * Math.min(1, (o + CH) / f.size))} %`; await tick(); }
      const d = P.end(); if (!d.eff || !d.zones.length) throw new Error('aucune zone lue (est-ce bien le fichier XML_SIA du SIA ?)');
      const cnt = {}; d.zones.forEach(z => { cnt[z.k] = (cnt[z.k] || 0) + 1; });
      for (const old of aipFiles().filter(x => x.eff === d.eff)) await aipRemove(old.id); /* même cycle rechargé : il remplace l'ancien (v0.78.0 : registre commun à toutes les zones) */
      const m = { id: uid('f'), type: 'aip', fmt: 'xmlsia', name: f.name, size: f.size, added: Date.now(), eff: d.eff, end: AIP.effEnd(d.eff), pub: d.pub, n: d.zones.length, nC: cnt.C || 0, nP: cnt.P || 0, nA: cnt.A || 0, state: 'ok' };
      await DB.set('data', 'f:' + m.id, d); store.set('isv.aipFiles', store.get('isv.aipFiles', []).concat([m])); if (typeof aipForget === 'function') aipForget();
      rep.push({ name: f.name, ok: true, type: 'aip', txt: descr(m) }); } catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'zones de l\'AIP : ' + (e.message || 'fichier illisible') }); } }
  async function impGrib(f, rep) { try { if (f.size > 160e6) throw new Error('plus de 160 Mo : demande un extrait limité à la zone');
      const g = Grib.parse(await f.arrayBuffer()), hrs = g.times.filter(t => new Date(t).getMinutes() === 0);
      const m = { id: uid('f'), type: 'wx', fmt: 'grib', name: f.name, size: f.size, added: Date.now(), bounds: g.bounds, res: Math.round(g.res), model: g.model, run: g.run, t0: g.times[0], t1: g.times[g.times.length - 1], nT: g.times.length, state: 'ok' };
      await DB.set('data', 'f:' + m.id, g); Z.MEM.grib.set(m.id, g); Z.files().push(m);
      rep.push({ name: f.name, ok: true, type: 'wx', bounds: g.bounds, txt: descr(m) + (g.skipped ? ` · ${g.skipped} champ(s) non utilisé(s)` : '') + (hrs.length ? '' : ' · ⚠️ aucune heure ronde') }); } catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'météo : ' + (e.message || 'fichier illisible') }); } }
  async function impMbt(f, rep) { let m = null; try { show('Rangement du fond de carte…', f.name, 'black', false); await tick(); const M = await MBT.open(f);
      m = { id: uid('f'), type: 'bg', fmt: 'mbtiles', name: f.name, size: f.size, added: Date.now(), state: 'part' }; const sink = Z.sinkFor(m.id), R = {}; let n = 0, first = null;
      await M.each(async (z, x, y, d) => { if (!first) first = d[0]; await sink.put(z, x, y, d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); const r = R[z] || (R[z] = { x0: x, x1: x, y0: y, y1: y }); r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); if (++n % 200 === 0) { prog(Math.min(0.99, n * 22000 / f.size), `${f.name} · ${fmtInt(n)} images`); await tick(); } });
      await sink.flush(); const zs = Object.keys(R).map(Number).sort((a, b) => a - b); if (!n || !zs.length) throw new Error('aucune image dans ce fichier');
      if (first === 0x1f || first === 0x78 || first === 0x1a) throw new Error('tuiles vectorielles : seules les images (JPEG, PNG) sont lues');
      const zx = zs[zs.length - 1], r = R[zx]; m.zMin = zs[0]; m.zMax = zx; m.n = n; m.bounds = { w: Tiler.tileLng(r.x0, zx), e: Tiler.tileLng(r.x1 + 1, zx), n: Tiler.tileLat(r.y0, zx), s: Tiler.tileLat(r.y1 + 1, zx) }; m.res = Math.round(156543.03392 * Math.cos((m.bounds.s + m.bounds.n) / 2 * Math.PI / 180) / 2 ** zx * 100) / 100; m.state = 'ok';
      Z.files().push(m); rep.push({ name: f.name, ok: true, type: 'bg', bounds: m.bounds, txt: descr(m) }); }
    catch (e) { console.error(e); if (m) await Z.dropData(m); rep.push({ name: f.name, ok: false, txt: 'MBTiles : ' + (e.message || 'fichier illisible') }); } }
  const codec = (() => { let cv = null, cx = null; const get = () => { if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = 256; cx = cv.getContext('2d', { willReadFrequently: true }); } return cx; };
    return { async encode(px, full) { const c = get(); c.putImageData(new ImageData(px, 256, 256), 0, 0); const q = Math.max(0.4, Math.min(1, (+prm.tileQ || 85) / 100)), b = await new Promise(r => cv.toBlob(r, full ? 'image/jpeg' : 'image/png', q)); return b.arrayBuffer(); },
      async decode(buf) { const c = get(), bmp = await createImageBitmap(new Blob([buf])); c.clearRect(0, 0, 256, 256); c.drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return c.getImageData(0, 0, 256, 256).data; } }; })();
  async function impTiff(f, rep, m) { let I, pl; const isNew = !m;
    try { show('Lecture du fond de carte…', f.name, 'black', false); await tick(); I = await GTiff.open(f); pl = Tiler.plan(I, Math.max(500, Math.round(+prm.tileMax || 60000))); }
    catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'GeoTIFF : ' + (e.message || 'fichier illisible') }); return; }
    if (isNew) { const tr = 156543.03392 * Math.cos((I.bounds.s + I.bounds.n) / 2 * Math.PI / 180) / 2 ** pl.zMax;
      m = { id: uid('f'), type: 'bg', fmt: 'geotiff', name: f.name, size: f.size, added: Date.now(), bounds: I.bounds, res: Math.round(Math.max(I.res, tr * 0.8) * 100) / 100, src: Math.round(I.res * 100) / 100, px: `${I.w} × ${I.h}`, proj: I.projName, zMin: pl.zMin, zMax: pl.zMax, total: pl.total, cut: pl.zMax < pl.zFull ? 1 : 0, state: 'part' };
      Z.files().push(m); persist(); }
    Z.MEM.pend.set(m.id, f); Z.MEM.laySig = null; Z.syncLayers(); stopFlag = false;
    let res0 = null; try { res0 = (await DB.get('data', 'prog:' + m.id)) || null; } catch (e) {}
    show(res0 ? 'Reprise du découpage…' : 'Découpage du fond de carte…', `${f.name} · ${fmtInt(pl.total)} images à fabriquer`, 'black', true); await tick(); const t0 = Date.now();
    try { const r = await Tiler.run(f, I, Z.sinkFor(m.id), codec, { plan: pl, resume: res0, stop: () => stopFlag, onRow: (z, y) => DB.set('data', 'prog:' + m.id, { z, y }),
        onProg: (d, t) => { const el2 = (Date.now() - t0) / 1000, left = d > 50 ? el2 * (t - d) / Math.max(1, d - (res0 ? 0 : 0)) : null; prog(d / t, `${f.name} · ${Math.round(100 * d / t)} %${left != null && left > 20 ? ` · encore ${left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s'}` : ''} · garde l'appli ouverte`); } });
      if (r.stopped) { rep.push({ name: f.name, ok: false, txt: 'découpage interrompu : reprends-le dans ☰ Zones › Fichiers de la zone (▶)' }); Z.MEM.laySig = null; return; }
      m.state = 'ok'; m.n = r.made + (m.n || 0); try { m.n = await DB.count('tiles', m.id + '/'); await DB.del('data', 'prog:' + m.id); } catch (e) {} Z.MEM.pend.delete(m.id); Z.MEM.laySig = null; persist();
      rep.push({ name: f.name, ok: true, type: 'bg', bounds: m.bounds, txt: descr(m) }); }
    catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'découpage arrêté : ' + (e && e.message || 'erreur') + (/quota|plein|space/i.test(String(e && e.message)) ? ' (plus de place sur le téléphone ?)' : '') + ' · ce qui est fait est gardé, reprends dans ☰ Zones › Fichiers de la zone (▶)' }); } }
  /* reprise d'un découpage interrompu : le fichier est encore en mémoire, sinon il faut le resélectionner (l'appli a été fermée) */
  function resume(id) { if (busy) return toast('Un import est déjà en cours'); const m = Z.files().find(x => x.id === id); if (!m) return; const f = Z.MEM.pend.get(id); if (f) return resumeWith(id, f);
    resumeFor = id; toast(`Resélectionne « ${m.name} » pour reprendre où le découpage s'est arrêté`); const i = $('zfFile'); i.multiple = false; i.value = ''; i.click(); }
  async function resumeWith(id, f) { const m = Z.files().find(x => x.id === id); if (!m) return; if (f.size !== m.size) { if (!(await ask(`« ${f.name} » (${mo(f.size)}) n'a pas la taille du fichier attendu, « ${m.name} » (${mo(m.size)}). Ce n'est pas le même fichier.`, undefined, null, 'Choisir un autre fichier'))) return; return resume(id); }
    busy = true; const rep = []; lastRep = rep; await keepAwake(true); try { await impTiff(f, rep, m); } finally { await keepAwake(false); hide(); busy = false; } Z.MEM.laySig = null; Z.syncLayers(); persist(); fillInputs(); redraw(); openDlg(rep); }

  // ---------- descriptions ----------
  const fmtT = t => fmtWhen(`${dayStr(new Date(t))}T${pad2(new Date(t).getHours())}:00`);
  function descr(m) {
    if (m.type === 'bg') return `Fond de carte${m.fmt === 'mbtiles' ? ' (MBTiles)' : ''} · ${ext(m.bounds)} · pixel ${resTxt(m.res)}${m.n ? ` · ${fmtInt(m.n)} images` : ''}${m.zMin != null ? ` · zooms ${m.zMin} à ${m.zMax}` : ''}${m.cut ? ' · détail réduit (nombre maximal d\'images atteint, réglable dans Param.)' : ''}`;
    if (m.type === 'alt') return `Altitudes${m.fmt === 'dted' ? ' (DTED)' : ''} · ${ext(m.bounds)} · maille ${resTxt(m.res)} · de ${fmtInt(m.zmin)} à ${fmtInt(m.zmax)} m`;
    if (m.type === 'wx') return `Météo ${m.model} · run du ${fmtRun(m.run)} · ${m.nT} heure${m.nT > 1 ? 's' : ''} (${m.nT > 1 ? `du ${fmtT(m.t0)} au ${fmtT(m.t1)}` : fmtT(m.t0)}) · ${ext(m.bounds)}`;
    if (m.type === 'aip') return `Zones de l'AIP · cycle AIRAC du ${Z.frDate(m.eff)} au ${Z.frDate(m.end)} · ${fmtInt(m.nC)} zones R, D, TRA · ${fmtInt(m.nP)} zones P · ${fmtInt(m.nA)} activités (parachutage, vol à voile…)`;
    return m.name; }
  const ICON = { bg: '🗺', alt: '⛰', wx: '🌬', zrt: '🚫', aip: '✈️' };

  // ---------- état des 5 données de la zone, avec les cases Internet ----------
  /* v0.91.7 : blocs rangés sous leur ligne de l'état (liste des SUP AIP sous « SUP AIP », réglages des lignes électriques sous « Lignes électriques ») ;
     on les remet chez eux avant de vider l'état, sinon ils seraient détruits */
  const ATT = [['zrtList', 'SUP AIP'], ['pwBox', 'Lignes électriques']], home = {};
  function status(box) { ATT.forEach(([id]) => { const e = $(id); if (e && home[id] && box.contains(e)) home[id].p.insertBefore(e, home[id].n); }); const N = current.net, bg = Z.files().filter(f => f.type === 'bg'), alt = Z.ofType('alt'), wx = Z.ofType('wx'), zmt = zmtOf(); box.innerHTML = '';
    const line = (label, txt, warn, ctl) => { const d = el('div', 'zfs'); d.innerHTML = `<b>${label}</b><span>${txt}${warn ? ` <b class="warn">${warn}</b>` : ''}</span>`; if (ctl) d.append(ctl); box.append(d); };
    const chk = (k, has) => { if (SA) return null; const l = el('label', 'chk'); l.innerHTML = `<input type="checkbox"${N[k] ? ' checked' : ''}> ${has ? 'compléter par Internet' : 'Internet'}`; l.firstChild.addEventListener('change', e => setNet(k, e.target.checked)); return l; };
    const cnt = (L, none) => (L.length ? `${L.length} fichier${L.length > 1 ? 's' : ''}` : none);
    line('Fond de carte', cnt(bg, N.bg ? 'par Internet' : 'aucun fichier : pas de fond de carte'), bg.some(f => f.state === 'part') ? 'découpage à reprendre (▶)' : '', chk('bg', bg.length));
    line('Altitudes', cnt(alt, N.alt ? 'par Internet' : 'aucun fichier : pas d\'altitudes'), alt.length && zmt && Z.MEM.demList.length && Z.elevSync(zmt) == null && !N.alt ? '⚠️ la ZMT est hors des cartes chargées' : '', chk('alt', alt.length));
    const H = wx.length ? Z.wxHours(true) : []; line('Météo', cnt(wx, N.wx ? 'par Internet' : 'aucun fichier : calcul sans vent'), wx.length && H.length && !H.includes(current.when) && !N.wx ? `⚠️ pas de vent dans les fichiers pour le ${fmtWhen(current.when)}` : '', chk('wx', wx.length));
    { const A = aipFiles(), cur = typeof aipFile === 'function' ? aipFile() : null, d = current.when.slice(0, 10), out = cur && (d < cur.eff || d > cur.end); /* v0.75.0 : zones de l'AIP, avec la bulle qui dit où trouver le fichier (Henri) */
      line('Zones de l\'AIP', cur ? `cycle du ${Z.frDate(cur.eff)} au ${Z.frDate(cur.end)}${A.length > 1 ? ` (${A.length} fichiers)` : ''}, commun à tous les lieux` : 'aucun fichier', out ? `⚠️ pas en vigueur le ${Z.frDate(d)} : charge le cycle de cette date` : '', null);
      if (!cur || out) { const b = el('div', 'bulle'); b.innerHTML = 'ⓘ ' + (typeof aipHelp === 'function' ? aipHelp() : ''); box.append(b); } }
    { const ns = current.zrt.filter(z => z.sup).length; line('SUP AIP', ns ? `${ns} PDF` : 'aucun', '', null); }
    { const P = window.pwSrc ? window.pwSrc() : null, imp = P && P.src === 'import', sl = el('select');
      sl.innerHTML = '<option value="0">Ne pas afficher</option>' + (SA ? '' : '<option value="1">Par Internet</option>') + (imp ? `<option value="f">Fichier « ${esc(P.name)} »</option>` : '');
      sl.value = imp ? 'f' : N.pw && !SA ? '1' : '0';
      sl.addEventListener('change', async e => { const v = e.target.value; if (v === 'f') return; if (imp || v === '0') await window.pwClear(); setNet('pw', v === '1'); });
      line('Lignes électriques', SA && !imp ? 'aucun fichier (Charger des fichiers : KML, GPX ou GeoJSON de lignes électriques)' : '', '', sl); } } /* v0.92.1 : « Ne pas afficher » efface les lignes gardées ; un fichier importé a sa propre ligne */
  function setNet(k, v) { current.net[k] = !!v; if (k === 'pw' && !v) { current.show.power = false; delete current.show.pwTmp; }
    persist(); if (k === 'alt') Z.dataChanged(true); else { solKey = null; fillInputs(); redraw(); } if (k === 'wx' && v) ensureWx(false).then(() => { solKey = null; fillInputs(); redraw(); }); if (k === 'pw' && v && window.powerAuto) window.powerAuto(false); refresh(); }
  function netAll() { if (SA) return; current.net = Z.NET_ALL(); persist(); Z.dataChanged(true); ensureWx(false).then(() => { solKey = null; fillInputs(); redraw(); }); toast('Internet autorisé pour tout dans cette zone (fond de carte, altitudes, météo, lignes électriques)'); refresh(); }
  const refresh = () => { if (!dlg.classList.contains('hidden')) status($('zdStatus')); render(); };

  // ---------- récapitulatif après un import ----------
  function openDlg(rep) { const ul = $('zdRep'); ul.innerHTML = ''; $('zdT').textContent = rep && rep.length ? 'Fichiers chargés' : 'Fichiers de la zone';
    (rep || []).forEach(r => { const li = el('li', r.ok ? 'ok' : 'bad'); li.innerHTML = `<span>${r.ok ? (ICON[r.type] || '✓') : '⚠️'}</span><div><b>${esc(r.name)}</b><br>${esc(r.txt)}</div>`; ul.append(li); });
    status($('zdStatus')); dlg.classList.remove('hidden'); }
  $('zdOk').addEventListener('click', () => dlg.classList.add('hidden'));
  $('zdMore').addEventListener('click', () => { dlg.classList.add('hidden'); pick(); });

  // ---------- onglet Zones : « Fichiers de la zone » ----------
  function render() { const box = $('zfStatus'), ul = $('zfList'); if (!box || !ul) return; status(box); ul.innerHTML = '';
    $('btnZfNet').classList.toggle('hidden', SA); const F = Z.files().concat(aipFiles());
    /* v0.91.7 (Henri, 22/12) : chaque fichier sous la ligne qu'il traite (météo sous Météo, fichier AIP sous Zones de l'AIP…), plus de liste à part */
    const LBL = { bg: 'Fond de carte', alt: 'Altitudes', wx: 'Météo', aip: 'Zones de l\'AIP', zrt: 'SUP AIP' }, lineOf = t => [...box.querySelectorAll('.zfs')].find(d => d.firstChild && d.firstChild.textContent === LBL[t]), subs = {};
    const subOf = t => { if (subs[t]) return subs[t]; const ln = lineOf(t); if (!ln) return ul; const u = el('ul', 'zfSub'); ln.after(u); return (subs[t] = u); };
    if (box.id === 'zfStatus') ATT.forEach(([id, lb]) => { const e = $(id), ln = [...box.querySelectorAll('.zfs')].find(d => d.firstChild && d.firstChild.textContent === lb); if (!e || !ln) return; if (!home[id]) home[id] = { p: e.parentNode, n: e.nextSibling }; ln.after(e); e.classList.add('zfSub'); });
    F.forEach(m => { const li = el('li'), part = m.state === 'part', miss = !part && Z.MEM.missing.has(m.id);
      li.innerHTML = `<span class="zn">${ICON[m.type] || ''} <b>${esc(m.name)}</b> <small class="mut">${mo(m.size)} · ${esc(descr(m))}${part ? ' · <b class="warn">découpage interrompu</b>' : ''}${miss ? ' · <b class="warn">données absentes de ce téléphone : recharge le fichier</b>' : ''}</small></span>`;
      if (part) { const b = el('button', '', '▶'); b.title = 'Reprendre le découpage'; b.onclick = () => resume(m.id); li.append(b); }
      const d = el('button', '', '🗑'); d.title = m.type === 'aip' ? 'Retirer ce fichier de tous les lieux' : 'Retirer ce fichier du lieu'; d.onclick = async () => { if (m.type === 'aip') { if (!(await ask(`Retirer « ${m.name} » ? Il est commun à tous les lieux : il sera retiré partout.`))) return; await aipRemove(m.id); render(); return; } if (!(await ask(`Retirer « ${m.name} » du lieu ?`))) return; await Z.removeFile(m.id); render(); }; li.append(d); subOf(m.type).append(li); }); }
  $('btnZf').addEventListener('click', pick);
  $('bgZf').addEventListener('click', () => { closeShowPop(); pick(); }); /* v0.95.0 : même chargement, depuis Affichage › Mes fonds de carte */
  $('btnZfNet').addEventListener('click', async () => { if (await ask('Autoriser Internet pour tout dans ce lieu (fond de carte, altitudes, météo, lignes électriques) ? Ce qui vient d\'un fichier reste prioritaire ; Internet ne fait que compléter.', undefined, null, 'Autoriser')) netAll(); });

  // ====================================================================================================================
  // SUP AIP : lecture, vérification sur la carte, correction
  // ====================================================================================================================
  let pdfLib = null;
  const loadPdf = () => pdfLib || (pdfLib = new Promise((res, rej) => { if (window.pdfjsLib) return res(window.pdfjsLib); const src = typeof saSrc === 'function' ? saSrc : p => p, s = document.createElement('script'); s.src = src('vendor/pdfjs/pdf.min.js');
    s.onload = () => { const Lb = window.pdfjsLib; if (!Lb) return rej(new Error('pdf.js')); Lb.GlobalWorkerOptions.workerSrc = src('vendor/pdfjs/pdf.worker.min.js'); res(Lb); }; s.onerror = () => { pdfLib = null; rej(new Error('pdf.js')); }; document.head.append(s); }));
  async function readSup(f) { const buf = await f.arrayBuffer(), lib = await loadPdf(), doc = await lib.getDocument({ data: buf.slice(0) }).promise, it = await SupAip.itemsOf(doc), parsed = SupAip.parse(it.items);
    parsed.zones.forEach(z => { z.keep = true; }); return { name: f.name, buf, doc, parsed }; }
  const fmtDms = p => { const one = (v, pos, neg, w) => { const a = Math.abs(v), d = Math.floor(a + 1e-9), m = Math.floor((a - d) * 60 + 1e-7), s = Math.round(((a - d) * 60 - m) * 60); const S = s === 60 ? 0 : s, M = s === 60 ? m + 1 : m; return `${String(d).padStart(w, '0')}°${pad2(M)}'${pad2(S)}"${v < 0 ? neg : pos}`; }; return `${one(p.lat, 'N', 'S', 2)} ${one(p.lng, 'E', 'W', 3)}`; };
  const top = el('div', 'hidden'); top.id = 'zvTop'; const bar = el('div', 'hidden'); bar.id = 'zvBar'; bar.innerHTML = '<button data-a="list">☰ Zones</button><button data-a="pdf">📄 PDF</button><button data-a="undo" title="Annuler la dernière correction">↶</button><button data-a="redo" title="Rétablir">↷</button><button data-a="cancel">✕ Annuler</button><button data-a="ok" class="primary">✓ Valider</button>';
  const panel = el('div', 'hidden'); panel.id = 'zvPanel'; const lst = el('div', 'hidden'); lst.id = 'zvList'; document.body.append(top, bar, panel, lst);
  let V = null; const group = L.layerGroup();
  const COL = z => (!z.keep ? '#9a9a9a' : z.kind === 'danger' ? '#ff8c00' : '#ff2020');
  const cen = P => { let a = 0, b = 0; P.forEach(q => { a += q.lat; b += q.lng; }); return [a / P.length, b / P.length]; };
  /* v0.96.0 : ↶ ↷ propres à la vérification (Undo.scope) : zones et période, une correction à la fois */
  const vSnap = () => JSON.stringify({ z: V.zones, a: V.job.parsed.from || null, b: V.job.parsed.to || null });
  function vRec() { const s = vSnap(); if (V.last == null) V.last = s; else if (s !== V.last) { V.back.push(V.last); V.fwd = []; V.last = s; } vSync(); }
  function vSync() { bar.querySelector('[data-a=undo]').disabled = !V.back.length; bar.querySelector('[data-a=redo]').disabled = !V.fwd.length; Undo.scope(vScope); }
  function vMove(from, to) { if (!V || !V[from].length) return; V[to].push(V.last); V.last = V[from].pop(); const s = JSON.parse(V.last); V.job.parsed.from = s.a; V.job.parsed.to = s.b;
    s.z.forEach((q, i) => { const z = V.zones[i]; if (JSON.stringify(z) === JSON.stringify(q)) return; Object.keys(z).forEach(k => { delete z[k]; }); Object.assign(z, q); }); /* mêmes objets : la fiche ouverte et la liste les tiennent */
    drawV(); headV(); panelV(); if (!lst.classList.contains('hidden')) listV(); }
  const vScope = { undo: () => vMove('back', 'fwd'), redo: () => vMove('fwd', 'back'), size: () => (V ? V.back.length : 0), redoSize: () => (V ? V.fwd.length : 0) };
  function drawV() { group.clearLayers(); if (!V) return; vRec();
    V.zones.forEach((z, i) => { if (!z.pts.length) return; const sel = V.sel === i, c = COL(z), ll = z.pts.map(p => [p.lat, p.lng]), hit = e => { L.DomEvent.stop(e); select(i); };
      (z.pts.length > 2 ? L.polygon(ll, { color: c, weight: sel ? 4.5 : 2.5, dashArray: z.keep ? null : '4 7', fillColor: c, fillOpacity: sel ? 0.25 : 0.1 }) : L.polyline(ll, { color: c, weight: 4 })).on('click', hit).addTo(group);
      L.marker(cen(z.pts), { icon: L.divIcon({ className: 'zrtl zvl' + (sel ? ' sel' : ''), iconSize: [0, 0], html: `<span><b style="color:${c}">${esc(z.name || 'sans nom')}${z.warn.length ? ' ⚠️' : ''}</b>${sel ? `<br>${esc(z.lo || '?')} / ${esc(z.hi || '?')}` : ''}</span>` }), zIndexOffset: sel ? 1000 : 0 }).on('click', hit).addTo(group);
      if (sel) z.pts.forEach((p, k) => L.marker([p.lat, p.lng], { interactive: false, icon: L.divIcon({ className: 'zvn', iconSize: [0, 0], html: `<i>${k + 1}</i>` }) }).addTo(group)); }); }
  function headV() { vRec(); const P = V.job.parsed, d = current.when.slice(0, 10), out = (P.from && d < P.from) || (P.to && d > P.to), per = Z.supPeriod(P), nk = V.zones.filter(z => z.keep).length;
    top.innerHTML = `<b>Vérification ZRT · SUP AIP ${esc(P.num || '?')}</b><small>${V.zones.length} zone${V.zones.length > 1 ? 's' : ''} lue${V.zones.length > 1 ? 's' : ''}, ${nk} gardée${nk > 1 ? 's' : ''} · ${per ? 'valable ' + esc(per) : '<u id="zvPer">période de validité non trouvée : la saisir</u>'}${per ? ' <u id="zvPer">✎</u>' : ''}</small>${out ? `<small class="out">⚠️ le saut du ${Z.frDate(d)} est hors période</small>` : ''}${P.unread.length ? `<small class="out">⚠️ ${P.unread.length} ligne(s) de coordonnées hors d'un tableau de zone : voir le PDF</small>` : ''}<small>Touche une zone pour la comparer au PDF et la corriger.</small>`;
    const u = top.querySelector('#zvPer'); if (u) u.onclick = askPeriod; bar.querySelector('[data-a=ok]').textContent = `✓ Valider (${nk})`; }
  async function askPeriod() { const P = V.job.parsed, rd = async (t, def) => { const v = await ask(t, def ? Z.frDate(def) : ''); if (v == null || v === true) return undefined; const m = /^\s*(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})\s*$/.exec(String(v)); if (!String(v).trim()) return null; if (!m) { toast('Date attendue : JJ/MM/AAAA'); return undefined; } return `${m[3]}-${pad2(+m[2])}-${pad2(+m[1])}`; };
    const a = await rd('Début de validité du SUP AIP (JJ/MM/AAAA) :', P.from); if (a === undefined) return; const b = await rd('Fin de validité (JJ/MM/AAAA ; vide = pas de fin) :', P.to); if (b === undefined) return; P.from = a; P.to = b; headV(); }
  function select(i) { V.sel = i; lst.classList.add('hidden'); drawV(); panelV(); }
  function fitZone(z) { if (z.pts.length) try { map.fitBounds(L.latLngBounds(z.pts.map(p => [p.lat, p.lng])), { paddingTopLeft: [30, 110], paddingBottomRight: [30, Math.round(innerHeight * 0.5)], maxZoom: 15 }); } catch (e) {} }
  function panelV() { const i = V.sel; if (i == null) { panel.classList.add('hidden'); return; } const z = V.zones[i]; panel.classList.remove('hidden'); panel.innerHTML = '';
    const hd = el('div', 'zph', `<b>Zone ${i + 1}/${V.zones.length}</b><button data-a="fit" title="Voir la zone">⤢</button><button data-a="prev">‹</button><button data-a="next">›</button><button data-a="x">✕</button>`); panel.append(hd);
    hd.addEventListener('click', e => { const a = e.target.dataset && e.target.dataset.a; if (a === 'x') { V.sel = null; drawV(); panelV(); } if (a === 'fit') fitZone(z); if (a === 'prev' || a === 'next') { const n = V.zones.length, k = (i + (a === 'next' ? 1 : n - 1)) % n; select(k); fitZone(V.zones[k]); } });
    const row = (lab, val, fn, cls) => { const d = el('div', cls || ''); d.innerHTML = `<label>${lab}</label>`; const inp = el('input'); inp.value = val || ''; inp.autocapitalize = 'characters'; inp.autocorrect = 'off'; inp.spellcheck = false; inp.addEventListener('change', () => { fn(inp.value.trim()); z.edited = true; drawV(); headV(); }); d.append(inp); return d; };
    panel.append(row('Nom', z.name, v => { z.name = v; }));
    const kp = el('label', 'chk', `<input type="checkbox"${z.keep ? ' checked' : ''}> Garder cette zone`); kp.firstChild.addEventListener('change', e => { z.keep = e.target.checked; drawV(); headV(); }); panel.append(kp);
    const g = el('div', 'grid2'); g.append(row('Plancher', z.lo, v => { z.lo = v; }), row('Plafond', z.hi, v => { z.hi = v; })); panel.append(g);
    if (z.mixed) panel.append(el('p', 'hint', 'ZRT / ZDT : la zone est affichée entière ; elle est ZDT au-delà de 12 NM des côtes.'));
    if (z.circle) panel.append(el('p', 'hint', `Cercle de ${fmt1(z.circle.rM / 1852)} NM (${fmtInt(z.circle.rM)} m) autour de ${fmtDms(z.circle.c)}, dessiné en ${z.pts.length} points.`));
    z.warn.forEach(w => panel.append(el('p', 'hint warnline', '⚠️ ' + esc(w))));
    const cv = el('canvas', 'zvCrop'); cv.title = 'Passage du PDF d\'où vient cette zone (toucher : ouvrir le PDF)'; cv.onclick = showPdf; panel.append(cv); crop(z, cv);
    panel.append(el('div', 'csub', `Points lus (${z.pts.length}) — corrige une coordonnée en la retapant`)); const ul = el('ul', 'zvPts'); panel.append(ul);
    const setPt = (k, txt, inp) => { const c = SupAip.coordsIn(txt)[0] || (typeof parseCoords === 'function' ? parseCoords(txt) : null); if (!c || !isFinite(c.lat) || !isFinite(c.lng)) { inp.classList.add('bad'); toast('Coordonnée non comprise (ex. 49°34\'43"N 000°55\'07"W, ou degrés décimaux, ou MGRS)'); return; } inp.classList.remove('bad'); inp.classList.add('ed'); z.pts[k] = { lat: c.lat, lng: c.lng, txt, ed: 1 }; z.edited = true; delete z.circle; fixWarn(z); drawV(); headV(); };
    z.pts.forEach((p, k) => { const li = el('li'), n = el('i', '', String(k + 1)), inp = el('input'); inp.value = p.txt || fmtDms(p); inp.autocorrect = 'off'; inp.spellcheck = false; if (p.ed) inp.classList.add('ed'); inp.addEventListener('change', () => setPt(k, inp.value.trim(), inp));
      const add = el('button', '', '＋'); add.title = 'Ajouter un point après celui-ci'; add.onclick = () => { const q = z.pts[(k + 1) % z.pts.length], m = { lat: (p.lat + q.lat) / 2, lng: (p.lng + q.lng) / 2 }; z.pts.splice(k + 1, 0, { lat: m.lat, lng: m.lng, txt: fmtDms(m), ed: 1 }); z.edited = true; delete z.circle; fixWarn(z); drawV(); panelV(); };
      const del = el('button', '', '🗑'); del.title = 'Supprimer ce point'; del.onclick = () => { z.pts.splice(k, 1); z.edited = true; delete z.circle; fixWarn(z); drawV(); headV(); panelV(); };
      li.append(n, inp, add, del); ul.append(li); });
    if (!z.pts.length) { const b = el('button', 'wide', '＋ Ajouter un premier point (centre de la carte)'); b.onclick = () => { const c = map.getCenter(); z.pts.push({ lat: c.lat, lng: c.lng, txt: fmtDms(c), ed: 1 }); z.edited = true; fixWarn(z); drawV(); panelV(); }; panel.append(b); }
    panel.scrollTop = 0; }
  function fixWarn(z) { z.warn = z.warn.filter(w => !/moins de 3 points|aucune coordonnée/.test(w)); if (z.pts.length < 3) z.warn.push(z.pts.length ? 'moins de 3 points lus' : 'aucune coordonnée lue'); }
  async function crop(z, cv) { try { if (!V.job.doc || !z.box) { cv.classList.add('hidden'); return; } const S = 2.2, pg = V.pages[z.page] || (V.pages[z.page] = (async () => { const page = await V.job.doc.getPage(z.page), vp = page.getViewport({ scale: S }), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return c; })());
      const src = await pg, b = z.box, x = Math.max(0, b.x0 * S), y = Math.max(0, b.y0 * S), w = Math.min(src.width - x, (b.x1 - b.x0) * S), h = Math.min(src.height - y, (b.y1 - b.y0) * S); if (!(w > 4 && h > 4)) { cv.classList.add('hidden'); return; } cv.width = Math.round(w); cv.height = Math.round(h); cv.getContext('2d').drawImage(src, x, y, w, h, 0, 0, cv.width, cv.height); } catch (e) { console.error(e); cv.classList.add('hidden'); } }
  function showPdf() { if (V && window.PdfView) PdfView.show(new File([V.job.buf], V.job.name, { type: 'application/pdf' })); }
  function listV() { lst.innerHTML = '<div class="zph"><b>Zones lues dans le SUP AIP</b><button data-a="x">✕</button></div>'; lst.querySelector('button').onclick = () => lst.classList.add('hidden'); const ul = el('ul'); lst.append(ul);
    V.zones.forEach((z, i) => { const li = el('li'); const c = el('input'); c.type = 'checkbox'; c.checked = z.keep; c.addEventListener('change', () => { z.keep = c.checked; drawV(); headV(); });
      const s = el('span', '', `<b>${esc(z.name || 'sans nom')}</b><br><small>${z.pts.length} points · ${esc(z.lo || '?')} / ${esc(z.hi || '?')}${z.edited ? ' · modifiée à la main' : ''}${z.warn.length ? ` · <b class="warn">⚠️ ${esc(z.warn[0])}</b>` : ''}</small>`); s.onclick = () => { select(i); fitZone(z); }; li.append(c, s); ul.append(li); });
    lst.classList.remove('hidden'); }
  bar.addEventListener('click', async e => { const a = e.target.dataset && e.target.dataset.a; if (!a || !V) return;
    if (a === 'list') { if (lst.classList.contains('hidden')) { V.sel = null; drawV(); panelV(); listV(); } else lst.classList.add('hidden'); }
    if (a === 'pdf') showPdf(); if (a === 'undo') vScope.undo(); if (a === 'redo') vScope.redo();
    if (a === 'cancel') { if (await ask(V.layer ? 'Abandonner les corrections ? La couche reste comme elle était.' : 'Annuler : rien ne sera gardé de ce SUP AIP.', undefined, null, V.layer ? 'Abandonner' : 'Ne rien garder', 'Continuer la vérification')) endV(null); }
    if (a === 'ok') { const K = V.zones.filter(z => z.keep), bad = K.filter(z => z.pts.length < 3); if (!K.length) return toast('Aucune zone cochée : coche au moins une zone, ou « Annuler »');
      if (bad.length && !(await ask(`${bad.length} zone${bad.length > 1 ? 's cochées n\'ont' : ' cochée n\'a'} pas 3 points (${bad.map(z => z.name).join(', ')}) : elle${bad.length > 1 ? 's ne seront' : ' ne sera'} pas gardée${bad.length > 1 ? 's' : ''}.`, undefined, null, 'Valider quand même'))) return;
      const good = K.filter(z => z.pts.length >= 3); if (!good.length) return toast('Aucune zone utilisable'); await saveV(good); } });
  async function saveV(good) { const P = V.job.parsed, Lr = V.layer || { id: uid('r'), kind: 'zrt', show: true };
    Lr.name = P.num ? `SUP AIP ${P.num}` : V.job.name.replace(/\.pdf$/i, ''); Lr.sup = { num: P.num || '?', title: P.title || '', from: P.from || null, to: P.to || null, file: V.job.name };
    Lr.lines = good.map(z => ({ c: true, p: z.pts.map(p => [r5(p.lat), r5(p.lng)]), n: z.name, lo: z.lo || '', hi: z.hi || '', kd: z.kind === 'danger' ? 'danger' : 'zrt', mx: z.mixed ? 1 : 0, ed: z.edited ? 1 : 0, ex: (z.ex || []).filter(e => e.pts && e.pts.length >= 3).map(e => ({ p: e.pts.map(p => [r5(p.lat), r5(p.lng)]), lo: e.lo || '', hi: e.hi || '' })) })); /* v0.94.29 : ex = volume exclu */
    if (!V.layer) current.zrt.push(Lr);
    try { await DB.set('data', 'sup:' + Lr.id, { name: V.job.name, parsed: P, zones: V.zones }); await DB.set('data', 'pdf:' + Lr.id, { name: V.job.name, buf: V.job.buf }); } catch (e) { console.error(e); }
    endV({ n: good.length, period: Z.supPeriod(Lr.sup), layer: Lr }); }
  function endV(r) { const done = V.resolve; map.removeLayer(group); group.clearLayers(); [top, bar, panel, lst].forEach(x => x.classList.add('hidden')); document.body.classList.remove('zv'); Z.verifying = false; V = null; Undo.release(vScope); persist(); fillInputs(); redraw(); done(r); }
  /* job = { name, buf, doc, parsed } ; layer = couche existante à corriger (ou null) → { n, period, layer } ou null si annulé */
  function verify(job, layer) { return new Promise(resolve => { closeSheet(); if (typeof closeShowPop === 'function') closeShowPop(); V = { job, layer, zones: job.zones || job.parsed.zones, sel: null, pages: {}, resolve, back: [], fwd: [], last: null }; V.zones.forEach(z => { if (z.keep === undefined) z.keep = true; z.warn = z.warn || []; });
      Z.verifying = true; document.body.classList.add('zv'); [top, bar].forEach(x => x.classList.remove('hidden')); group.addTo(map); headV(); drawV(); syncWarn();
      const P = [].concat(...V.zones.map(z => z.pts.map(p => [p.lat, p.lng]))); if (P.length) try { map.fitBounds(L.latLngBounds(P), { paddingTopLeft: [20, 110], paddingBottomRight: [20, 80] }); } catch (e) {} }); }
  async function reverify(z) { if (busy || V) return; let s = null, p = null; try { s = await DB.get('data', 'sup:' + z.id); p = await DB.get('data', 'pdf:' + z.id); } catch (e) {}
    if (!s) return toast('Le détail de ce SUP AIP n\'est pas sur ce téléphone : recharge le PDF (📂 Charger des fichiers)');
    let doc = null; if (p && p.buf) { try { doc = await (await loadPdf()).getDocument({ data: p.buf.slice(0) }).promise; } catch (e) { doc = null; } }
    await verify({ name: s.name, buf: p ? p.buf : new ArrayBuffer(0), doc, parsed: s.parsed, zones: s.zones }, z); }

  Z.ui = { pick, netAll, render, syncWarn, importFiles, verify, reverify, resume, openDlg, status };
  /* après un import d'altitudes : la ZMT, le PTU et le point haut sont repris dans la nouvelle carte */
  const load0 = Z.load; Z.load = function () { const p = load0.apply(Z, arguments); if (altFresh) { altFresh = false; p.then(() => Z.dataChanged(true)); } return p; };
  try { syncWarn(); render(); } catch (e) { console.error(e); }
})();
