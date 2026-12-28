'use strict';
// Filet de sécurité : toute erreur s'affiche au lieu de laisser une carte vide
window.addEventListener('error', e => {
  const t = document.getElementById('toast');
  /* v0.94.30 : où l'erreur s'est produite (3 premières fonctions de la pile, sans l'adresse), pour la corriger d'après une capture */
  let w = ''; try { const st = String((e.error && e.error.stack) || '').split('\n').map(l => l.trim()).filter(l => /\.js/.test(l)), f = []; st.forEach(l => { const m = /^(?:at\s+)?([^@(\s]*)[@(\s]*.*?\/([\w-]+\.js)[^:]*:(\d+)/.exec(l); if (m && f.length < 4) f.push((m[1] || '?') + ' ' + m[2] + ':' + m[3]); }); w = f.length ? ' [' + f.join(' ← ') + ']' : ''; } catch (x) {}
  if (t) { t.textContent = 'Erreur : ' + (e.message || 'inconnue') + w + ' — ferme et rouvre l\'appli'; t.classList.remove('hidden'); }
});
// iPhone : après la fermeture du clavier, iOS laisse parfois la page décalée et les appuis tombent à côté de ce qu'on voit
// (ex. « −1 » de la longueur qui corrige le cap). On remet la page en place dès qu'une case perd le focus.
document.addEventListener('focusout', e => {
  if (!e.target || !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  setTimeout(() => { const a = document.activeElement; if (!a || !/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) window.scrollTo(0, 0); }, 60);
});
const VERSION = '0.96.2';
const APP_ID = 'isv';
// Fonds de carte : fonds.js (commun aux 4 applis carte, v0.68.0) — BASEMAPS, liste des fonds, superposition, photos géoréférencées
const TILE_CACHE = 'isv-tiles-v1', dlProgress = {}; /* dlProgress : zone → « 120/3 400 » pendant le téléchargement hors-ligne (déclaré tôt : renderZones s'en sert au démarrage) */
const KT = 1.943844; // m/s → nœuds
const C_LOW = '#ffe600', C_START = '#1ec83c', C_END = '#ff2020', C_TRACE = '#ff3fb4', C_RELAX = '#00e5ff', C_PTU = '#ffd400', C_ZMT = '#ff8c00';
const isDark = c => c === '#000000';
/* Vx, Vz et vitesse de chute : vraies à 1 000 m en atmosphère standard, pour une MTE de 150 kg. La MTE est celle du PARA
   (lui + parachute + charge), saisie dans l'équipe, 150 kg par défaut : ce n'est pas une caractéristique de la voile (v0.4.1). */
const MTE_DEF = 150;
/* v0.63.0 (Henri, 02/12) : Phantom 400, 490 et 260 (ft²), même modèle ; mesures de l'ISV de Lapalisse (01/12, QFE 989) et du saut de
   Billy (02/12, QFE 992, 5 °C), traces Garmin (heures) × Impact (altitude). Vz : descente entière au-dessus de 50 m ; finesse : vitesse air
   (vent séparé sur les tranches où le para a changé de cap) ÷ Vz ; ouverture : altimètre de Billy. Pertes d'ouverture de Johanny et
   d'Henri (tandem) seulement estimées : pas saisies. */
const PH_MES = {
  j: { id: 'm_lap_j', date: '2026-12-01', label: 'Johanny, ISV Lapalisse (Garmin + Impact)', mte: 145, qfe: 989, tC: null, h1: 2750, h2: 50, dur: 816, fin: 3.77, cdo: null, ouv: null, src: 'import' },
  h: { id: 'm_lap_h', date: '2026-12-01', label: 'Henri en tandem, ISV Lapalisse (Garmin + Impact)', mte: 230, qfe: 989, tC: null, h1: 2770, h2: 50, dur: 800, fin: 3.62, cdo: null, ouv: null, src: 'import' },
  b: { id: 'm_lap_b', date: '2026-12-02', label: 'Billy, Lapalisse (Garmin + Impact)', mte: 140, qfe: 992, tC: 5, h1: 1270, h2: 50, dur: 373, fin: 3.57, cdo: 1450, ouv: 1300, src: 'import' } };
/* v0.94.0 (Henri, 25/12) : ouvreur de sécurité par défaut selon la voile : Ph 490 2 500 ft, Ph 400 1 900 ft, Ph 260 1 000 ft (modifiable dans la fiche de la voile, et para par para) */
const CAN_OSO = { ph: 1900, p490: 2500, p260: 1000 };
const PHANTOMS = [{ id: 'ph', name: 'Phantom 400', model: 'Phantom', surf: 400, osoFt: 1900, mes: [PH_MES.j, PH_MES.b] }, { id: 'p490', name: 'Phantom 490', model: 'Phantom', surf: 490, osoFt: 2500, mes: [PH_MES.h] }, { id: 'p260', name: 'Phantom 260', model: 'Phantom', surf: 260, osoFt: 1000, mes: [] }];
const DEFAULT_PARAMS = { holdMs: 400, /* v0.90.0 (Henri) : appui long = 0,4 s */ lieuKm: 50, /* v0.89.0 (Henri) : lieux proposés pour une nouvelle ZMT à moins de 50 km */ canopies: PHANTOMS, /* v0.63.0 (Henri, 02/12) : voile = modèle + surface ; performances = moyenne des mesures du modèle (canopy.js) */ margin: 20, perfMargin: 20, openLoss: 100, vff: 50, sumMargin: 300, sumProm: 300, sumGlide: 20, sumDup: 600, /* v0.73.0 : sommets proposés — domination minimale, finesse en moins pour le tri (%), distance sous laquelle un sommet déjà posé n'est pas doublé */ relRound: 10, relCapMax: 90, /* v0.72.0 : contrôle du relief — arrondi des hauteurs proposées (SAUT, PTU), écart de cap maximal essayé */ courtKm: 5, osoKm: 0.5, zdAfterKm: 1, plKm: 15, plTraceKm: 3, gpxTick: 80, gpxZoneSym: 'Waypoint', osoFt: 1900, offKm: 200, tRef: 4, zrtBtnMax: 4, tileQ: 85, tileMax: 60000, bgUnder: 'esri', /* v0.67.0 : fond Internet affiché autour d'un fond qui ne couvre pas tout (esri, ign ou topo) */ zfMemMo: 100, zfWaitS: 15, /* v0.65.0 : fichiers chargés d'un coup — copie en mémoire jusqu'à zfMemMo Mo par fichier (3 fois cette taille au total), et zfWaitS secondes de nouveaux essais pour un fichier reçu vide */ zpnH: 1500, zpnOff: 400, zpnSpan: 500, zpnStep: 100, zdrDrop: 1000, zdrAng: 30, zdrOff: 200, zdrEnd: 1500, zdrSeeM: 800, aipKm: 100, aipPjeNm: 2, aipUp: 300, aipActKm: 3, /* v0.75.0 : zones de l'AIP (rayon de recherche autour de la ZMT, marges de chaque côté et au-dessus de la trace, distance des activités signalées) */ aipAltZoom: 11, /* v0.94.21 (Henri) : texte orange « hors zone de … » des zones de posé masqué sous ce zoom (11 ≈ 5 km à l'écran ; choix de Claude) */ ptuCircle: 300, /* v0.75.0 (Henri) : rayon du cercle repère autour de la ZMT pour poser le PTU */ /* v0.66.0 (Henri, 08/12) : ZPN (départ, écart, étendue, pas) et ZDR (hauteur mini sous OUV, angle de sortie et de retour, écart, fin) */ wxGapH: 6, /* v0.64.1 : écart maximal (h) entre deux heures d'un fichier météo pour interpoler les vents entre elles */ /* v0.64.0 : au-delà de zrtBtnMax couches ZRT, un seul bouton dans Affichage ; qualité JPEG (%) et nombre maximal d'images d'un fond de carte importé */
  def: { hPtu: 300, nParas: 4, mte: 150, dt: 3, tGreen: 4, tRed: 10, fl: 295, acMs: 65, secLong: 1000, secLat: 500, apprNm: 5, exitNm: 3, linkDelay: 60 }, apprV: 1, routeTol: 50, lostVmin: 4, lostVmax: 10 }; /* lostVmin / lostVmax (v0.49.0) : vitesses de chute d'une voile libérée, pour sa zone de recherche */ /* def (v0.45.0, Henri) : valeurs par défaut d'une nouvelle ISV / d'un nouveau para, réglables dans Param › Valeurs par défaut */ /* tRef (v0.37.0, Henri) : temps de chute de référence « 4 s », valeur arbitraire → réglable */ /* v0.32.0 : rayon du hors-ligne d'une zone (km) */ /* v0.30.0 : hauteur de déclenchement de l'ouvreur de sécurité (ft au-dessus du point haut), réglable */ /* v0.28.0 : point court à moins de 5 km de la ZMT */ /* v0.24.0 : marge au-dessus d'un sommet S (m) */
const n360 = h => ((h % 360) + 360) % 360;
const pad2 = n => String(n).padStart(2, '0');
const dayStr = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function nowWhen() { const d = new Date(); return `${dayStr(d)}T${pad2(d.getHours())}:00`; }
function shiftWhen(w, hours) { const d = new Date(w + ':00'); d.setHours(d.getHours() + hours); return `${dayStr(d)}T${pad2(d.getHours())}:00`; }
/* v0.89.0 (Henri, 22/12/2026) : nom par défaut « Lieu · 23/12/26 10 h · FL 295 » (lieu, date, heure, FL : la H1 et la H2 d'un même créneau
   se suivent) ; mis à jour tout seul (autoNames, à chaque enregistrement). zn = nom du lieu (à passer quand current n'existe pas encore). */
const fmtWhenS = w => `${w.slice(8, 10)}/${w.slice(5, 7)}/${w.slice(2, 4)} ${w.slice(11, 13)} h`;
const isvAutoBase = (I, zn) => `${(zn !== undefined ? zn : current.name) || 'ISV'} · ${fmtWhenS(I.when)} · FL ${Math.round(+I.fl || 0)}`;
const isvAutoName = (I, zn) => isvAutoBase(I, zn) + (I.autoSuf ? ` (${I.autoSuf})` : ''); /* v0.26.0 : ISV dupliquées « … (1) », « (2) »… */
function fmtWhenY(w) { const d = new Date(w + ':00'); return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} à ${pad2(d.getHours())}h`; }
function fmtWhen(w) { const d = new Date(w + ':00'); return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}h`; }
const fmt1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
/* v0.94.34 (captures d'Henri, 26/12) : sur iPhone, l'espace fine U+202F de toLocaleString('fr-FR') ne faisait que 3 px :
   « 1900 », « 7770 », « 5920 » paraissaient collés à l'écran (le PDF, lui, l'élargissait) → groupement fait ici, espace insécable U+00A0 (largeur normale). PIÈGE : ne pas revenir à toLocaleString pour les nombres affichés. */
const fmtInt = v => { const n = Math.round(+v || 0), t = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); return (n < 0 ? '-' : '') + t; };
const fmtKm = m => (m / 1000).toFixed(1).replace('.', ',') + ' km';
const fmtMin = s => { const m = Math.floor(s / 60), r = Math.round(s - m * 60); return r === 60 ? `${m + 1} min 00 s` : `${m} min ${pad2(r)} s`; };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- Stockage (clés isv.* : séparées des autres applis, même site) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Enregistrement impossible sur cet appareil'); } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const clone = o => JSON.parse(JSON.stringify(o));
const fmtQ = v => (isFinite(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : ''); /* v0.62.0 : jusqu'à 2 décimales (QFE 1013,25 ; Vz 3,25) */

// ---------- Météo en ligne (Open-Meteo) : grille de 3 × 3 points autour du PTU ----------
const PLEV = [1000, 950, 925, 900, 850, 800, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 275, 250, 225, 200];
const HLEV_MF = [10, 100, 200], HLEV_EC = [10, 100];
const GRID_KM = 45; // demi-côté de la grille par défaut ; agrandie toute seule si la trace en sort
function wxSource(date) {
  const days = Math.round((new Date(date + 'T12:00') - new Date(dayStr(new Date()) + 'T12:00')) / 864e5);
  /* v0.80.2 (Henri, 21/12) : l'API de prévision d'Open-Meteo ne sert que de ~92 jours en arrière à 16 jours en avant ; au-delà dans le passé,
     les ARCHIVES des prévisions (historical-forecast-api : ECMWF depuis février 2024, GFS depuis mars 2021) : mêmes variables. Saut ancien rejoué avec les vents du jour. */
  if (days < -80) return { kind: 'hist', name: 'ECMWF IFS (archives Open-Meteo)', base: 'https://historical-forecast-api.open-meteo.com/v1/forecast', models: 'ecmwf_ifs025', hlev: HLEV_EC };
  if (days <= 3) return { kind: 'mf', name: 'Météo-France (AROME, puis ARPEGE)', base: 'https://api.open-meteo.com/v1/meteofrance', models: 'meteofrance_seamless', hlev: HLEV_MF };
  return { kind: 'ec', name: 'ECMWF IFS (mondial)', base: 'https://api.open-meteo.com/v1/forecast', models: 'ecmwf_ifs025', hlev: HLEV_EC };
}
/* v0.80.2 : une archive trop ancienne répond 200 mais VIDE (que des null) : pas de vent à 500 hPa = rien d'utilisable */
function wxEmpty(js) { const a = Array.isArray(js) ? js[0] : js, h = a && a.hourly; return !h || !(h.wind_speed_500hPa || []).some(x => x != null); }
function wxUrl(lats, lngs, date, src, minimal, lite) {
  const v = [];
  (minimal ? [10] : src.hlev).forEach(h => v.push(`wind_speed_${h}m`, `wind_direction_${h}m`));
  v.push('temperature_2m'); if (!minimal) v.push('relative_humidity_2m'); // humidité : pas dans la requête allégée (secours si refusée)
  PLEV.filter(p => !lite || p >= 250).forEach(p => v.push(`wind_speed_${p}hPa`, `wind_direction_${p}hPa`, `temperature_${p}hPa`, `geopotential_height_${p}hPa`, ...(minimal ? [] : [`relative_humidity_${p}hPa`])));
  return `${src.base}?latitude=${lats.map(x => x.toFixed(4)).join(',')}&longitude=${lngs.map(x => x.toFixed(4)).join(',')}&hourly=${v.join(',')}&models=${src.models}` +
    `&wind_speed_unit=ms&timezone=auto&start_date=${date}&end_date=${date}`;
}
const wxKey = (zid, date) => `isv.wx.${zid || 'tmp'}.${date}`;
const wxMem = {};
function wxCached(zid, date) { const k = wxKey(zid, date); return wxMem[k] || (wxMem[k] = store.get(k, null)); }
/* v0.51.5 (Henri, 25/11) : une ISV importée (export d'ISV ou de zones) garde les VENTS DE L'EXPORT (wxf, porté par la première équipe du
   passage) : rien ne se retélécharge ni ne se recalcule tout seul. « Recalculer avec la prévision actuelle » (fenêtre de l'heure) les libère. */
function wxFrozen(date) { const I = isv(); if (!I) return null; const L = passLead(I) || I; return L.wxf && L.wxf.date === date && L.wxf.time ? L.wxf : null; }
/* v0.64.0 : fichiers météo de la zone d'abord ; la prévision d'Internet seulement si la zone l'autorise (elle complète alors les fichiers) */
function wxFor(date) { const fz = wxFrozen(date); if (fz) return fz; const net = ZF.netOk('wx') ? wxCached(current.id, date) : null; return ZF.wxRec(date, net) || net; }
const fmtRun = t => { const d = new Date(t); return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)} à ${pad2(d.getUTCHours())} h UTC`; };
/* v0.64.1 (Henri, 08/12) : heure du saut entre deux heures du fichier météo → vents interpolés, et c'est écrit partout où la prévision est nommée */
const wxMix = rec => { const m = ZF.wxInterp(rec, current.when); return m ? `vents interpolés entre ${+m[0].slice(11, 13)}h et ${+m[1].slice(11, 13)}h` : ''; };
const wxName = rec => wxNetOnly(rec) ? wxName(rec.net) : rec.model.split(' (')[0] + (rec.src === 'grib' ? ` (fichier${wxMix(rec) ? ', ' + wxMix(rec) : ''})` : '');
/* le fichier météo n'a pas l'heure du saut, Internet l'a : ce sont les vents d'Internet */
const wxNetOnly = rec => rec && rec.src === 'grib' && rec.net && !rec.time.includes(current.when) && (rec.net.time || []).includes(current.when);
const wxLabel = rec => (wxNetOnly(rec) ? `${wxLabel(rec.net)} (le fichier météo n'a pas cette heure)` : rec.src === 'grib' ? `${rec.model}, run du ${fmtRun(rec.run)}${wxMix(rec) ? ', ' + wxMix(rec) : ''}${rec.net ? ', complété par Internet' : ''}` : `${rec.model.split(' (')[0]}, prévision du ${fmtFetched(rec.fetched)}`);
const wxVia = rec => (!rec ? '' : rec.src === 'grib' ? (rec.net ? ' et Open-Meteo' : '') : ' via Open-Meteo');
function wxWanted() { const I = isv(); return { center: I.ptu || zmtOf(I) || { lat: current.center.lat, lng: current.center.lng }, halfKm: Math.max(GRID_KM, current.gridKm || 0) }; }
function wxFits(rec) { if (!rec || !rec.center) return false; const w = wxWanted(); return Calc.dist(rec.center, w.center) < 5000 && rec.halfKm >= w.halfKm - 0.5; }
async function wxFetch(z, date) {
  const src = wxSource(date), w = wxWanted(), c = w.center;
  const dLat = w.halfKm * 1000 / 111320, dLng = dLat / Math.cos(c.lat * Math.PI / 180), lats = [], lngs = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { lats.push(c.lat - dLat + i * dLat); lngs.push(c.lng - dLng + j * dLng); }
  let r = null, js = null, used = src;
  // Essais : modèle prévu, puis requête allégée, puis ECMWF (secours mondial)
  const ec = wxSource('9999-12-31'), old = Object.assign({}, src, { name: 'GFS (archives Open-Meteo)', models: 'gfs_seamless', hlev: HLEV_MF.slice(0, 2) }) /* archives ECMWF depuis février 2024 seulement ; avant, GFS (depuis mars 2021) */, tries = [[src, false, false], [src, true, true]].concat(src.kind === 'mf' ? [[ec, false, false], [ec, true, true]] : src.kind === 'hist' ? [[old, false, false], [old, true, true]] : []);
  let why = '';
  for (const [s2, minimal, lite] of tries) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000); /* 28/12/2026 : réseau figé, abandon après 20 s (avant : trace cachée sans fin) */
    try { r = await fetch(wxUrl(lats, lngs, date, s2, minimal, lite), { signal: ac.signal }); if (r.ok) { const j = await r.json(); if (wxEmpty(j)) { why = 'avant mars 2021'; continue; } js = j; used = s2; break; } try { const e = await r.json(); if (e && e.reason) why = e.reason; } catch (e2) {} } catch (e) { r = null; why = ''; if (navigator.onLine === false || ac.signal.aborted) break; } finally { clearTimeout(tm); }
  }
  const arr = Array.isArray(js) ? js : (js ? [js] : []);
  if (arr.length !== 9 || !arr[0].hourly) { const er = new Error(r ? 'HTTP ' + r.status : 'réseau'); er.why = why; er.http = !!r; throw er; }
  const slim = H => { const o = {}; Object.keys(H).forEach(k => { if (k !== 'time') o[k] = H[k].map(x => typeof x === 'number' ? Math.round(x * 10) / 10 : null); }); return o; };
  const rec = { date, fetched: Date.now(), model: used.name, rh: Object.keys(arr[0].hourly).some(k => /^relative_humidity/.test(k)), center: { lat: c.lat, lng: c.lng }, halfKm: w.halfKm, lat0: c.lat - dLat, lng0: c.lng - dLng, dLat, dLng, n: 3,
    time: arr[0].hourly.time, nodes: arr.map(a => ({ elev: typeof a.elevation === 'number' ? a.elevation : 0, h: slim(a.hourly) })) };
  const k = wxKey(z.id, date); wxMem[k] = rec;
  // ménage avant d'enregistrer : on ne garde que les 2 derniers jours téléchargés de chaque zone
  try { Object.keys(localStorage).filter(x => x.startsWith(`isv.wx.${z.id || 'tmp'}.`) && x !== k).sort().slice(0, -1).forEach(x => { store.del(x); delete wxMem[x]; }); } catch (e) {}
  store.set(k, rec);
  return rec;
}
// Champ de vent pour le calcul, à une heure donnée (altitudes en m au-dessus de la mer)
let zeroWind = false; try { localStorage.removeItem('isv.zeroWind'); } catch (e) {} /* v0.18.0 : essai « Vent 0 » retiré */
const fieldMem = { k: null, F: null };
function fieldOf(rec, when) {
  if (!rec || !rec.time) return null;
  if (rec.src === 'grib') return ZF.wxField(rec, when); /* v0.64.0 : fichiers météo de la zone */
  const key = rec.fetched + '|' + when + '|' + zeroWind; if (fieldMem.k === key) return fieldMem.F;
  const i = rec.time.indexOf(when); let F = null;
  if (i >= 0) {
    const nodes = rec.nodes.map(nd => {
      const H = nd.h, val = k => (H[k] && typeof H[k][i] === 'number') ? H[k][i] : null, lv = [], pz = [];
      const add = (z, spd, dir, T, RH) => { if (spd == null || dir == null) return; const a = dir * Math.PI / 180; lv.push({ z, u: zeroWind ? 0 : -spd * Math.sin(a), v: zeroWind ? 0 : -spd * Math.cos(a), T, RH: RH == null ? null : RH }); };
      Object.keys(H).filter(k => /^wind_speed_\d+m$/.test(k)).map(k => +k.match(/\d+/)[0]).sort((a, b) => a - b)
        .forEach(h => add(nd.elev + h, val(`wind_speed_${h}m`), val(`wind_direction_${h}m`), h === 10 ? val('temperature_2m') : null, h === 10 ? val('relative_humidity_2m') : null));
      const top = lv.length ? lv[lv.length - 1].z : nd.elev;
      PLEV.forEach(p => { const z = val(`geopotential_height_${p}hPa`); if (z == null) return; pz.push({ p, z }); if (z > top + 30) add(z, val(`wind_speed_${p}hPa`), val(`wind_direction_${p}hPa`), val(`temperature_${p}hPa`), val(`relative_humidity_${p}hPa`)); });
      lv.sort((a, b) => a.z - b.z); pz.sort((a, b) => b.p - a.p);
      return { elev: nd.elev, lv, pz };
    });
    if (nodes.every(nd => nd.lv.length > 3)) F = { lat0: rec.lat0, lng0: rec.lng0, dLat: rec.dLat, dLng: rec.dLng, n: rec.n, nodes };
  }
  fieldMem.k = key; fieldMem.F = F; return F;
}

// ---------- Zones, ISV, paramètres ----------
/* v0.45.0 (Henri) : valeurs par défaut réglables (Param › Valeurs par défaut) ; elles ne servent qu'à CRÉER une ISV ou un para,
   jamais à modifier l'existant. try : ces fonctions peuvent être appelées avant que prm soit lu (chargement). */
function dv(k) { let v = NaN; try { v = +prm.def[k]; } catch (e) {} return isFinite(v) && v >= 0 ? v : DEFAULT_PARAMS.def[k]; }
function osoDef() { let v = NaN; try { v = +prm.osoFt; } catch (e) {} return isFinite(v) && v >= 0 ? v : 1900; }
function canOso(id) { let c = null; try { c = prm.canopies.find(x => x.id === id); } catch (e) {} const v = c && c.osoFt !== '' && c.osoFt != null ? +c.osoFt : NaN; return isFinite(v) && v >= 0 ? v : osoDef(); }
function newPara(canopy) { const cid = canopy || (prm && prm.canopies[0] ? prm.canopies[0].id : 'ph'); return { id: uid('p'), name: '', canopy: cid, mte: dv('mte') || MTE_DEF, dt: dv('dt'), osoFt: canOso(cid) }; } /* osoFt (v0.45.0) : hauteur de déclenchement de l'ouvreur de sécurité de CE para (ft au-dessus du point haut) */
function newIsv(name) {
  return { id: uid('i'), name: name || 'ISV 1', ptu: null, hPtu: dv('hPtu'), ptuElev: null, team: Array.from({ length: Math.max(1, Math.min(60, Math.round(dv('nParas')) || 4)) }, () => newPara()),
    tGreen: dv('tGreen'), tRed: dv('tRed'), fl: dv('fl') || 295, acMs: dv('acMs') || 65, apprNm: dv('apprNm'), exitNm: dv('exitNm'), apprV: 1, /* v0.45.0 : approche avant le vert et dégagement après le rouge (NM) */ tFall: (typeof prm !== 'undefined' && +prm.tRef > 0) ? +prm.tRef : 4, capManual: null, vecHeading: null, reversed: false, dropId: null, manual: null, relaxRef: 'green',
    secLong: dv('secLong'), secLat: dv('secLat'), alti: null, points: [], shapes: [], when: null }; /* v0.59.0 : formes libres */
}
function upIsv(I) {
  const d = newIsv(I && I.name); if (!I) return d;
  if (I.apprV === undefined && +I.apprNm === 3 && +I.exitNm === 1) { I.apprNm = undefined; I.exitNm = undefined; } /* v0.45.1 : anciens 3 / 1 NM → nouvelles valeurs par défaut */
  Object.keys(d).forEach(k => { if (I[k] === undefined) I[k] = d[k]; });
  if (Array.isArray(I.points)) I.points = I.points.filter(q => q.auto !== 'P'); /* v0.21.0 : le point P de v0.20.0 est remplacé par le nom du point de la trace */
  if (!Array.isArray(I.team) || !I.team.length) I.team = [newPara()];
  if (!Array.isArray(I.points)) I.points = [];
  I.points.forEach(q => { if (q.kind !== 'alt') q.color = '#ffffff'; }); /* v0.19.1 : points libres tous blancs */
  /* v0.14.0 : nom par défaut = date et heure du saut (« 2026-11-22-20:00 ») tant que l'utilisateur ne l'a pas forcé */
  if (I.nameAuto === undefined) I.nameAuto = /^ISV \d+( \(copie\))?$/.test(String(I.name || ''));
  I.team.forEach(p => { if (!p.id) p.id = uid('p'); if (p.dt === undefined) p.dt = 3; if (p.name === undefined) p.name = ''; if (!(+p.mte > 0)) p.mte = MTE_DEF; if (!(+p.osoFt >= 0) || p.osoFt === null || p.osoFt === '') p.osoFt = osoDef(); if (prm && Array.isArray(prm.canopies) && prm.canopies.length && !prm.canopies.some(c => c.id === p.canopy)) p.canopy = prm.canopies[0].id; });
  return I;
}
function upgrade(z) {
  if (!z) return z;
  z.isvs = Array.isArray(z.isvs) && z.isvs.length ? z.isvs : [newIsv()];
  /* v0.8.0 : les points (zones de posé alternatives, repères) appartiennent à l'ISV, plus à la zone.
     Anciens points de zone recopiés une fois dans chaque ISV existante, pour ne rien perdre. */
  if (Array.isArray(z.points)) { const old = z.points; z.isvs.forEach(i => { if (!Array.isArray(i.points)) i.points = clone(old); }); delete z.points; }
  /* v0.8.0 : la ZMT appartient à la zone (commune à ses ISV) ; reprise de celle de l'ISV ouverte, sinon de la première qui en a une */
  if (z.zmt === undefined) { const c = z.isvs.find(i => i.id === z.cur && i.zmt) || z.isvs.find(i => i.zmt); z.zmt = c ? c.zmt : null; }
  z.isvs.forEach(i => { delete i.zmt; });
  z.isvs = z.isvs.map(upIsv);
  /* v0.89.0 (Henri, 22/12/2026) : la ZMT appartient à l'ISV (le lieu ne garde que les fichiers communs) : celle de la zone est recopiée une fois
     dans chaque ISV qui n'avait pas la sienne (une équipe qui reprend la ZMT d'une autre, zsrc, la suit toujours) */
  if (z.zmt) { z.isvs.forEach(i => { if (!i.ozmt && !i.zsrc && !(i.link && i.zst === 'todo')) { i.ozmt = { lat: z.zmt.lat, lng: z.zmt.lng }; i.ozmtElev = z.zmtElev; i.ozmtElevKey = z.zmtElevKey; } }); }
  z.zmt = null; delete z.zmtElev; delete z.zmtElevKey;
  /* v0.51.0 : passages créés en v0.50.0 → équipes déjà posées ; même PTU que la première équipe et pas de ZMT propre = même zone qu'elle */
  z.isvs.forEach(x => { if (x.link && x.zst === undefined) { const L = z.isvs.find(q => q.id === x.link.to && !q.link); x.zst = x.ptu ? 'ok' : 'todo'; if (L && L.ptu && x.ptu && !x.ozmt && Math.abs(L.ptu.lat - x.ptu.lat) < 1e-5 && Math.abs(L.ptu.lng - x.ptu.lng) < 1e-5) x.zsrc = L.id; } });
  if (!z.isvs.some(i => i.id === z.cur)) z.cur = z.isvs[0].id;
  z.zrt = Array.isArray(z.zrt) ? z.zrt : [];
  if (window.SupAip && SupAip.zoneName) z.zrt.forEach(r => { if (r && r.sup) (r.lines || []).forEach(l => { if (l && l.n) l.n = SupAip.zoneName(l.n); }); }); /* v0.94.29 : nom des zones de SUP AIP déjà importés, comme à l'import (v0.94.28) */
  layZoneMigrate(z); z.isvs.forEach(i => layMigrate(i, z)); /* v0.90.0 : calques */
  /* v0.64.0 : fichiers de la zone (fond, altitudes, météo) et droits Internet ; zone d'avant la v0.64.0 : ce qu'elle avait (prm.netLegacy) */
  z.files = Array.isArray(z.files) ? z.files : [];
  { const d = z.net && typeof z.net === 'object' ? z.net : (prm.netLegacy === 'none' ? ZF.NET_NONE() : ZF.NET_ALL()); z.net = { bg: !!d.bg, alt: !!d.alt, wx: !!d.wx, pw: !!d.pw }; }
  z.show = Object.assign({ relax: true, label: true, trace: true, vec: true, appr: true, ptu: true, oso: true, sec: false, lost: false, reach: false, alt: true, sum: true, free: true, shape: true, zrt: true, power: false, zpn: true, zdr: true, aip: true, ptuc: true }, /* v0.45.0 : bouton Affichage */ typeof z.show === 'object' && z.show ? z.show : {});
  if (!z.reachV) { z.show.reach = false; z.reachV = 1; } /* v0.51.0 : les pointillés du PTU s'affichent pendant la pose, puis seulement par l'interrupteur */
  if (typeof z.when !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:00$/.test(z.when)) z.when = nowWhen(); // date et heure du saut
  /* v0.14.0 : chaque ISV a sa date et son heure (current.when = copie de celle de l'ISV ouverte) */
  z.isvs.forEach(i => { if (typeof i.when !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:00$/.test(i.when)) i.when = z.when; if (i.nameAuto) i.name = isvAutoName(i, z.name || ''); });
  { const c = z.isvs.find(i => i.id === z.cur) || z.isvs[0]; z.when = c.when; }
  return z;
}
let prm = store.get('isv.profile', null) || {};
if (prm.osoV === undefined) { if (+prm.osoKm === 2) prm.osoKm = 0.5; prm.osoV = 1; } /* v0.51.4 (Henri) : OSO à moins de 500 m des points jaunes par défaut (ancienne valeur par défaut 2 km reprise) */
delete prm.keepPct; /* v0.64.0 (Henri, 08/12) : la case « mode autonome » disparaît : chaque zone dit ce qu'elle a le droit d'aller chercher sur Internet (rien par défaut pour une nouvelle zone). Les zones d'avant gardent ce qu'elles avaient : tout Internet, ou rien si la case était cochée (prm.netLegacy, fixé une fois). */ if (prm.netLegacy !== 'none' && prm.netLegacy !== 'all') prm.netLegacy = prm.offline ? 'none' : 'all'; delete prm.offline; /* v0.51.1 (Henri) : règle d'abaissement d'office de l'ouverture supprimée, réglage retiré */
/* v0.45.1 (Henri) : approche 5 NM et dégagement 3 NM par défaut ; les 3 / 1 de la v0.45.0 jamais modifiés sont repris (paramètres et ISV) */
if (prm.apprV === undefined && prm.def && +prm.def.apprNm === 3 && +prm.def.exitNm === 1) { prm.def.apprNm = 5; prm.def.exitNm = 3; }
Object.keys(DEFAULT_PARAMS).forEach(k => { if (prm[k] === undefined) prm[k] = clone(DEFAULT_PARAMS[k]); });
prm.def = Object.assign({}, DEFAULT_PARAMS.def, typeof prm.def === 'object' && prm.def ? prm.def : {});
if (!Array.isArray(prm.canopies) || !prm.canopies.length) prm.canopies = clone(DEFAULT_PARAMS.canopies);
prm.canopies.forEach(c => { if ((c.osoFt == null || c.osoFt === '') && CAN_OSO[c.id] != null) c.osoFt = CAN_OSO[c.id]; }); /* v0.94.0 : voiles déjà enregistrées */
if (!prm.noPbo) { /* v0.4.0 : la PBO d'origine est retirée des données enregistrées (une fois) */
  const keep = prm.canopies.filter(c => !(c.id === 'pbo' && c.name === 'PBO')); prm.canopies = keep.length ? keep : clone(DEFAULT_PARAMS.canopies); prm.noPbo = true;
}
prm.canopies.forEach(c => { delete c.mte; });
if (!prm.ph400) { prm.canopies.forEach(c => { if (String(c.name).trim() === 'Phantom') c.name = 'Phantom 400'; }); prm.ph400 = true; } /* v0.60.1 (Henri, 02/12) : « Phantom » devient « Phantom 400 » (il existe aussi la Phantom 490, pour les tandems) ; une seule fois, un nom changé à la main est gardé */
if (!prm.openV2) { if (+prm.openLoss === 200) prm.openLoss = 100; prm.openV2 = true; } /* v0.5.0 : 100 m en chute stabilisée à 1 000 m (les 200 m d'origine étaient un ordre de grandeur) */
function saveProfile() { store.set('isv.profile', prm); if (typeof Undo !== 'undefined') Undo.record(); }
/* v0.63.0 : ancien format (Vx, Vz, hauteur, MTE de mesure par voile) → une voile = modèle + surface + mesures. Les valeurs saisies
   avant deviennent une mesure « à la main ». Phantom 400 / 490 remplacées par les mesures de Lapalisse, Phantom 260 ajoutée (Henri). */
function canMigrate(list) {
  list.forEach(c => { if (Array.isArray(c.mes)) return;
    c.mes = []; c.model = c.model || c.name; c.surf = +c.surf > 0 ? +c.surf : null;
    const q = +c.qfeM > 0 ? +c.qfeM : 1013.25, h = isFinite(+c.aglM) && c.qfeM ? +c.aglM : isFinite(+c.hM) ? +c.hM : 1000;
    if (+c.vx > 0 && +c.vz > 0) c.mes.push({ id: uid('m'), date: '', label: 'Valeurs saisies avant la v0.63.0', mte: +c.mteM > 0 ? +c.mteM : 150, qfe: q, tC: null, h1: h + 50, h2: h - 50, dur: +(100 / +c.vz).toFixed(2), fin: +(+c.vx / +c.vz).toFixed(3), cdo: null, ouv: null, src: 'main' });
    if (+c.lossM > 0) { const qo = +c.qfeOpenM > 0 ? +c.qfeOpenM : 1013.25, ho = isFinite(+c.aglOpenM) && c.qfeOpenM ? +c.aglOpenM : isFinite(+c.hOpenM) ? +c.hOpenM : 1000;
      c.mes.push({ id: uid('m'), date: '', label: 'Ouverture saisie avant la v0.63.0', mte: +c.mteOpenM > 0 ? +c.mteOpenM : 150, qfe: qo, tC: null, h1: null, h2: null, dur: null, fin: null, cdo: ho, ouv: ho - +c.lossM, src: 'main' }); }
    ['qfeM', 'aglM', 'qfeOpenM', 'aglOpenM'].forEach(k => delete c[k]); });
}
canMigrate(prm.canopies);
if (!prm.cv63) {
  prm.canopies.forEach(c => { const n = String(c.name).trim(), d = PHANTOMS.find(x => x.name.toLowerCase() === n.toLowerCase().replace(/\s+/g, ' '));
    if (d && d.id !== 'p260') Object.assign(c, { model: d.model, surf: d.surf, mes: clone(d.mes) }); });
  PHANTOMS.forEach(d => { if (!prm.canopies.some(c => String(c.name).trim().toLowerCase() === d.name.toLowerCase())) { const c = clone(d); while (prm.canopies.some(q => q.id === c.id)) c.id += 'x'; prm.canopies.push(c); } });
  prm.cv63 = true; }
const canDeriveAll = () => prm.canopies.forEach(c => Can.derive(c, prm.canopies));
canDeriveAll();
function openLossNow() { const I = isv(), v = I.team.map(p => { const c = prm.canopies.find(q => q.id === p.canopy) || prm.canopies[0], r = Calc.canOpenRef(c); return r == null ? null : r * Math.sqrt((+p.mte > 0 ? +p.mte : MTE_DEF) / Calc.MTE_REF); }).filter(x => x != null); return v.length ? Math.max(...v) : +prm.openLoss || 0; } /* la plus forte perte de l'équipe (choix validé par Henri : sécurité), MTE de chaque para comprise */ /* v0.31.0 : anciennes voiles = mesure de référence (1 000 m, 150 kg) */
{ const f0 = window.fetch.bind(window);
  window.fetch = (u, o) => { /* v0.64.0 : rien vers Internet sans l'accord de la zone, par type de donnée (fond, altitudes, météo, lignes électriques) ; la recherche de lieu seulement par son bouton ; version autonome : jamais */
    try { const url = new URL(typeof u === 'string' ? u : u.url, location.href); if (url.origin !== location.origin && /^https?:$/.test(url.protocol) && !ZF.netOk(ZF.netCat(url))) return Promise.reject(new Error('Internet non autorisé pour ce lieu')); } catch (e) {}
    return f0(u, o); }; }
saveProfile();
function newZone(center) { return upgrade({ id: null, name: 'Nouveau lieu', center: center || { lat: 46.6, lng: 2.4 }, zoom: center ? 12 : 6, net: ZF.NET_NONE(), files: [] }); } /* v0.64.0 : une nouvelle zone n'a droit à aucun accès Internet tant qu'on ne le lui donne pas */
let zones = store.get('isv.zones', []).map(upgrade);
let current = upgrade(store.get('isv.current', null)) || newZone(null);
function isv() { return current.isvs.find(i => i.id === current.cur) || current.isvs[0]; }
let stepRaf = 0;
function autoNames() { if (!current || !current.isvs) return;
  /* v0.89.0 : deux ISV au nom automatique identique (même lieu, date, heure et FL) → « (1) », « (2) » ; seule → sans numéro */
  const G = {}; current.isvs.filter(x => !x.link && x.nameAuto).forEach((L, i) => { const b = isvAutoBase(L, current.name); (G[b] = G[b] || []).push([L, i]); });
  Object.values(G).forEach(g => { if (g.length < 2) { g[0][0].autoSuf = 0; return; } g.sort((a, b) => ((a[0].autoSuf || 99) - (b[0].autoSuf || 99)) || a[1] - b[1]).forEach(([L], k) => { L.autoSuf = k + 1; }); });
  current.isvs.filter(x => !x.link && x.nameAuto).forEach(L => { const n = isvAutoName(L, current.name); if (passTeams(L).length > 1) passRename(L, n); else L.name = n; }); }
function persist() {
  try { autoNames(); } catch (e) { console.error(e); }
  if (window._stepsReady && !stepRaf) stepRaf = requestAnimationFrame(() => { stepRaf = 0; syncSteps(); }); /* v0.28.0 : étapes à jour après chaque changement */
  current.center = map.getCenter(); current.zoom = map.getZoom(); current.updated = Date.now();
  store.set('isv.current', current); if (window.onPersist) try { window.onPersist(); } catch (e) { console.error(e); } /* v0.52.0 : archive automatique */
  if (current.id) {
    const i = zones.findIndex(z => z.id === current.id);
    if (i >= 0) { zones[i] = clone(current); store.set('isv.zones', zones); }
  }
  if (typeof Undo !== 'undefined') Undo.record(); /* undo.js : photo de l'état après chaque enregistrement */
}
// Tous les caps affichés sont magnétiques (cap vrai − déclinaison du lieu) ; la géométrie et les vents restent en vrai
let _dz = { k: null, v: 0 };
function declCur() {
  const I = isv(), c = I.ptu || zmtOf(I) || current.center; if (!c) return 0;
  const k = c.lat.toFixed(1) + ',' + c.lng.toFixed(1);
  if (_dz.k !== k) { let v = 0; try { v = magDeclination(c.lat, c.lng, new Date()); } catch (e) { v = 0; } _dz = { k, v: isFinite(v) ? v : 0 }; }
  return _dz.v;
}
const hdgN = h => String(Math.round(n360(h - declCur())) % 360).padStart(3, '0') + '°'; // magnétique, sans suffixe (tableaux)
const hdgAt = (h, p) => { let d; try { d = magDeclination(p.lat, p.lng, new Date()); } catch (e) { d = declCur(); } return String(Math.round(n360(h - d)) % 360).padStart(3, '0') + '°'; }; /* v0.94.41 : magnétique avec la déclinaison du point p (vents en un point choisi), pas celle du lieu ; repris de vecteur-largage v0.32.0 */
const hdg = h => hdgN(h) + ' M';
const magOf = h => Math.round(n360(h - declCur())) % 360;
const trueOf = m => n360(m + declCur());

// ---------- Coordonnées : degrés et minutes décimales, MGRS ----------
function fmtDmm(p) {
  const f = (v, pos, neg, w) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; let ms = m.toFixed(3); let dd = d; if (ms === '60.000') { ms = '0.000'; dd = d + 1; } return `${v >= 0 ? pos : neg} ${String(dd).padStart(w, '0')}°${ms.padStart(6, '0').replace('.', ',')}'`; };
  return f(p.lat, 'N', 'S', 2) + ' ' + f(p.lng, 'E', 'O', 3);
}
function fmtMgrs(p) { try { const s = mgrs.forward([p.lng, p.lat], 5), m = s.match(/^(\d{1,2}[A-Z])([A-Z]{2})(\d{5})(\d{5})$/); return m ? `${m[1]} ${m[2]} ${m[3]} ${m[4]}` : s; } catch (e) { return ''; } }
const fmtPos = p => `${fmtDmm(p)} · ${fmtMgrs(p)}`;
/* 28/12/2026, même fonction dans les quatre applis carte : degrés décimaux, minutes décimales, secondes (", '' ou sans signe), MGRS si la
   bibliothèque est là. Une partie du texte pas comprise → null, jamais une position devinée (avant : secondes ignorées, 950 m d'écart). */
function parseCoords(s0) {
  let s = String(s0 || '').trim(); if (!s) return null;
  const ok = (lat, lng) => (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) ? { lat, lng } : null;
  const d = s.replace(/[,;]/g, ' ').trim().split(/\s+/);
  if (d.length === 2 && d.every(x => /^-?\d+(\.\d+)?$/.test(x))) return ok(+d[0], +d[1]);
  const fr = /^(-?\d+),(\d+)(?:\s*;\s*|\s+)(-?\d+),(\d+)$/.exec(s); if (fr) return ok(+(fr[1] + '.' + fr[2]), +(fr[3] + '.' + fr[4])); /* virgules décimales : 44,3078 1,0811 */
  const mg = s.replace(/\s+/g, '').toUpperCase();
  if (typeof mgrs !== 'undefined' && /^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}(\d\d){1,5}$/.test(mg)) { try { const q = mgrs.toPoint(mg); return ok(q[1], q[0]); } catch (e) { return null; } }
  s = s.replace(/(\d),(\d)/g, '$1.$2').toUpperCase().replace(/W/g, 'O').replace(/''|’’|′′/g, '"');
  const read = (num, val) => { const pre = /^[NSEO]/.test(s), re = new RegExp(pre ? '([NSEO])\\s*' + num : num + '\\s*([NSEO])', 'g'), parts = []; let bad = false;
    const rest = s.replace(re, (...a) => { const g = a.slice(1, -2), h = pre ? g.shift() : g.pop(), v = val(g); if (v == null) bad = true; parts.push({ h, v }); return ' '; });
    if (bad || parts.length !== 2 || /[^\s,;/-]/.test(rest)) return null;
    const la = parts.find(q => /[NS]/.test(q.h)), lo = parts.find(q => /[EO]/.test(q.h));
    return la && lo ? ok(la.v * (la.h === 'S' ? -1 : 1), lo.v * (lo.h === 'O' ? -1 : 1)) : null; };
  return read('(\\d{1,3}(?:\\.\\d+)?)\\s*°?', g => +g[0])
    || read("(\\d{1,3})\\s*[°\\s]\\s*(\\d{1,2}(?:\\.\\d+)?)\\s*['’′]?\\s*(?:(\\d{1,2}(?:\\.\\d+)?)\\s*[\"”″]?)?", g => (+g[1] < 60 && +(g[2] || 0) < 60 ? +g[0] + g[1] / 60 + (g[2] || 0) / 3600 : null));
}

// ---------- Altitude du terrain (Open-Meteo Elevation : relevé Copernicus 90 m) ----------
/* v0.5.7 : altitudes du point haut tirées de tuiles d'altitude (Terrarium, AWS Open Data : SRTM / Copernicus, environ 30 m)
   au lieu de l'API Open-Meteo. Cause du blocage : Open-Meteo compte chaque point comme un appel (limite 600 par minute,
   10 000 par jour) ; avec 1 600 points par calcul, les demandes étaient refusées et le point haut restait sur « … ».
   Une zone de sécurité tient en 1 à 4 tuiles : rapide, et les tuiles sont gardées sur le téléphone (service worker). */
const DEM_Z = 12, DEM_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, demTiles = new Map();
async function demTile(x, y) {
  const k = x + '/' + y; if (demTiles.has(k)) return demTiles.get(k);
  const pr = (async () => {
    const r = await fetch(DEM_URL(DEM_Z, x, y), { mode: 'cors' }); if (!r.ok) throw new Error('tuile ' + r.status);
    const bmp = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    return { w: c.width, d: g.getImageData(0, 0, c.width, c.height).data };
  })();
  demTiles.set(k, pr); pr.catch(() => demTiles.delete(k)); return pr;
}
/* v0.64.0 : altitudes des fichiers de la zone d'abord (le plus précis qui couvre le point) ; Internet seulement pour ce qu'ils ne couvrent
   pas, et seulement si la zone l'autorise. Sans rien : null à cet endroit (les appelants savent déjà s'en passer). */
async function elevMix(pts, net) {
  const loc = await ZF.elev(pts); if (loc && !loc.some(v => v == null)) return loc;
  if (!ZF.netOk('alt')) { if (loc) return loc; throw new Error('pas de carte des altitudes'); }
  if (!loc) return net(pts);
  const idx = []; loc.forEach((v, i) => { if (v == null) idx.push(i); }); let got = null; try { got = await net(idx.map(i => pts[i])); } catch (e) { return loc; }
  idx.forEach((i, k) => { loc[i] = typeof got[k] === 'number' && !isNaN(got[k]) ? got[k] : null; }); return loc;
}
const elevTiles = pts => elevMix(pts, elevTilesNet), fetchElev = pts => elevMix(pts, fetchElevNet);
async function elevTilesNet(pts) {
  const n = 2 ** DEM_Z, pos = pts.map(p => { const la = p.lat * Math.PI / 180; return { fx: (p.lng + 180) / 360 * n, fy: (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n }; });
  const keys = [...new Set(pos.map(q => Math.floor(q.fx) + '/' + Math.floor(q.fy)))];
  await Promise.all(keys.map(k => { const [x, y] = k.split('/').map(Number); return demTile(x, y); }));
  return Promise.all(pos.map(async q => {
    const x = Math.floor(q.fx), y = Math.floor(q.fy), t = await demTile(x, y), px = Math.min(t.w - 1, Math.floor((q.fx - x) * t.w)), py = Math.min(t.w - 1, Math.floor((q.fy - y) * t.w)), i = (py * t.w + px) * 4;
    return (t.d[i] * 256 + t.d[i + 1] + t.d[i + 2] / 256) - 32768;
  }));
}
async function fetchElevNet(pts) {
  /* v0.5.4 : paquets de 100 points demandés 4 par 4 en parallèle (avant : l'un après l'autre, 16 allers-retours pour
     1 600 points). Tout est asynchrone : l'appli reste utilisable pendant le calcul. */
  const parts = []; for (let i = 0; i < pts.length; i += 100) parts.push(pts.slice(i, i + 100));
  const res = new Array(parts.length);
  const one = async k => {
    const part = parts[k];
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${part.map(p => p.lat.toFixed(5)).join(',')}&longitude=${part.map(p => p.lng.toFixed(5)).join(',')}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const js = await r.json(); if (!js || !Array.isArray(js.elevation)) throw new Error('altitudes');
    res[k] = js.elevation.map(e => typeof e === 'number' ? e : null);
  };
  let next = 0; const worker = async () => { while (next < parts.length) await one(next++); };
  await Promise.all([0, 1, 2, 3].map(worker));
  return res.flat();
}
async function refreshPtuElev() {
  const I = isv(); if (!I.ptu) return; const k = I.ptu.lat.toFixed(5) + ',' + I.ptu.lng.toFixed(5);
  if (I.ptuElevKey === k && typeof I.ptuElev === 'number') return;
  try { const [e] = await fetchElev([I.ptu]); if (isv() !== I || !I.ptu || typeof e !== 'number') return; I.ptuElev = Math.round(e); I.ptuElevKey = k; persist(); fillInputs(); redraw(); }
  catch (e) { /* pas de réseau : on garde l'altitude du modèle météo */ }
}
/* v0.8.0 : altitude du terrain à la ZMT (tableau des vents à la verticale de la ZMT), gardée dans la zone */
let zmtElevBusy = null;
/* v0.50.0 (lot 3) : une ISV liée peut avoir SA zone de posé (I.ozmt, avec I.ozmtElev / I.ozmtElevKey) ; sinon c'est celle de la zone.
   zmtOf(I) = la ZMT qui vaut pour cette ISV ; zmtHost(I) = l'objet qui la porte et le nom de ses champs. */
function zmtOf(X) { X = X || isv(); if (X && (X.link || X.zsrc)) { if (X.link && X.zst === 'todo') return null; const R = zRoot(X); if (R !== X) return zmtOf(R); } /* v0.51.0 : équipe sans ZMT encore, ou qui a repris celle d'une autre */ return (X && X.ozmt) || null; } /* v0.89.0 : plus de ZMT de zone */
function zmtHost(X) { X = X || isv(); if (X && X.zsrc) { const R = zRoot(X); if (R !== X) return zmtHost(R); } return X && X.ozmt ? { o: X, p: 'ozmt', e: 'ozmtElev', k: 'ozmtElevKey' } : { o: X, p: 'ozmt', e: 'ozmtElev', k: 'ozmtElevKey' }; } /* v0.89.0 : toujours dans l'ISV */
async function refreshZmtElev(X) {
  const z = current, H = zmtHost(X), c = H.o[H.p]; if (!c) return;
  /* v0.81.0 (Henri, 22/12) : ZMT posée ou déplacée → vents cherchés tout de suite (pour la barbule à côté de la ZMT) ; avant, seulement à
     l'ouverture de l'onglet Vent ou une fois le PTU posé. ensureWx(false) ne retélécharge pas une prévision déjà gardée qui couvre l'endroit. */
  if (!X || X === isv()) ensureWx(false);
  const k = c.lat.toFixed(5) + ',' + c.lng.toFixed(5);
  if ((H.o[H.k] === k && typeof H.o[H.e] === 'number') || zmtElevBusy === k) return;
  zmtElevBusy = k;
  try { const [el] = await fetchElev([c]); const c2 = H.o[H.p]; if (current !== z || !c2 || c2.lat.toFixed(5) + ',' + c2.lng.toFixed(5) !== k || typeof el !== 'number') return; H.o[H.e] = Math.round(el); H.o[H.k] = k; solKey = null; persist(); fillInputs(); redraw(); if (!$('windsBox').classList.contains('hidden')) renderWinds(); }
  catch (err) { /* pas de réseau : altitude du modèle météo en attendant */ }
  finally { if (zmtElevBusy === k) zmtElevBusy = null; }
}
function zmtElev(X) { const H = zmtHost(X), c = H.o[H.p]; return c && typeof H.o[H.e] === 'number' && H.o[H.k] === c.lat.toFixed(5) + ',' + c.lng.toFixed(5) ? H.o[H.e] : null; }
/* v0.10.0 (Henri) : toutes les hauteurs sont comptées au-dessus du sol de la ZMT (avant : sol sous le PTU).
   v0.13.1 : le sol sous le PTU ne sert plus jamais de référence quand il y a une ZMT (en attendant son altitude : modèle météo).
   Sans ZMT seulement : sol sous le PTU, sinon modèle météo. */
function elev0(X) {
  const I = X || isv(), ze = zmtElev(I); if (ze != null) return ze;
  if (zmtOf(I)) refreshZmtElev(I);
  if (!zmtOf(I) && typeof I.ptuElev === 'number') return I.ptuElev;
  const rec = wxFor(current.when.slice(0, 10)); if (rec && rec.nodes && rec.nodes[4]) return Math.round(rec.nodes[4].elev);
  if (rec && rec.src === 'grib') { const Fx = fieldOf(rec, current.when), c = zmtOf(I) || I.ptu; if (Fx && c) return Math.round(Calc.modelElev(Fx, c.lat, c.lng)); } /* v0.64.0 : relief du fichier météo */
  return 0;
}

// ---------- Carte ----------
const map = L.map('map', { zoomControl: false, maxZoom: 22, zoomSnap: 0.05, attributionControl: true,
  rotate: true, touchRotate: true, bearing: current.bearing || 0, rotateControl: false, touchPitch: false, pitchDrag: false, shiftKeyRotate: true })
  .setView([current.center.lat, current.center.lng], current.zoom);
/* v0.68.0 : fonds de carte dans fonds.js ; ici, le fond Internet suit les droits de la zone ouverte (applyBg relit ZF.netOk) */
function syncBase() { try { applyBg(); } catch (e) { console.error(e); } }
const bgAttr = () => bgCredit();
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
map.on('moveend', () => { current.center = map.getCenter(); current.zoom = map.getZoom(); store.set('isv.current', current); });
// Boussole : indique le nord quand la carte est tournée ; un appui remet le nord en haut
function syncCompass() {
  const b = map.getBearing ? map.getBearing() : 0;
  $('compassNeedle').style.transform = `rotate(${b}deg)`; // la carte tourne de +b : le nord aussi
  $('btnNorth').classList.toggle('rotated', Math.abs(((b % 360) + 360) % 360) > 0.5);
}
let rotT = 0;
map.on('rotate', () => { syncCompass(); if (typeof drawBarb === 'function' && zmtOf()) drawBarb(); if (typeof drawGreenBarb === 'function') drawGreenBarb(!!gBarbMk); current.bearing = map.getBearing(); clearTimeout(rotT); rotT = setTimeout(persist, 400); });

const fig = L.layerGroup().addTo(map);     // tracé recalculé à chaque dessin
const handles = L.layerGroup().addTo(map); // points déplaçables, gardés d'un dessin à l'autre
let placing = null, posMarker = null, ptOpen = false, ptPal = false, suspended = null; /* suspended (v0.36.0) : pose de point mise de côté pendant la mesure 📏 / la coupe */ /* ptOpen / ptPal : choix du type de point ouvert, palette ouverte (v0.17.0) */      // placing : null | 'Z' (ZMT) | 'P' (PTU) | { kind, color } (point)
let sol = null, solKey = '', F = null, wxRec = null;
function dotIcon(color, size, label, cls) {
  return L.divIcon({
    className: 'dot ' + (cls || ''),
    html: `<span style="background:${color};width:${size}px;height:${size}px"></span>${label ? `<b class="${isDark(color) ? 'onlight' : ''}" style="color:${color}">${label}</b>` : ''}`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2]
  });
}
const LL = p => [p.lat, p.lng];
let raf = 0;
function redraw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw()); } // draw(false) : dessin complet
let lightT = 0;
function drawLight() { const n = performance.now(); if (n - lightT > 60) { lightT = n; draw(true); } }
const mPerPx = ll => 40075016.686 * Math.cos(ll.lat * Math.PI / 180) / Math.pow(2, map.getZoom() + 8);
const isDragging = m => !!(m && (m._lpDragging || (m.dragging && m.dragging._draggable && m.dragging._draggable._moving)));

// ---------- Appui long pour déplacer un point (portes, mesure) ----------
// Un glissement immédiat déplace la carte ; il faut rester appuyé HOLD_MS sans bouger pour « soulever » le point.
const HOLD_MS = 450, MOVE_TOL = 10;
let suppressClickUntil = 0;
/* v0.94.10 : un « contextmenu » qui vient du doigt (appui long de l'iPhone) n'ouvre rien : au doigt, c'est le relâcher sans avoir bougé
   qui ouvre le menu ; seul le clic droit de la souris l'ouvre tout de suite. Vaut pour tout ce qui a un menu (objets déplaçables et gest()). */
let lastTouchT = 0; document.addEventListener('touchstart', () => { lastTouchT = Date.now(); }, { capture: true, passive: true });
function ctxFromTouch(e) { return !!e && (e.pointerType === 'touch' || e.pointerType === 'pen' || Date.now() - lastTouchT < 3000); }
function longPressDrag(marker, onMove, onEnd, onStart) {
  const el = marker.getElement(); if (!el) return;
  let timer = null, start = null;
  const pt = e => (e.touches ? (e.touches[0] || e.changedTouches[0]) : e);
  const off = () => {
    document.removeEventListener('touchmove', move); document.removeEventListener('mousemove', move);
    document.removeEventListener('touchend', up); document.removeEventListener('touchcancel', up); document.removeEventListener('mouseup', up);
  };
  const down = e => {
    if (e.touches && e.touches.length > 1) return; // deux doigts : c'est pour la carte
    const p = pt(e); start = { x: p.clientX, y: p.clientY }; marker._lpMoved = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null; marker._lpDragging = true; if (onStart) onStart();
      const d = map.dragging && map.dragging._draggable; if (d) d.finishDrag(true); // stoppe le déplacement de carte commencé
      map.dragging.disable(); el.classList.add('lifting');
      if (navigator.vibrate) try { navigator.vibrate(25); } catch (er) {}
    }, holdMs()); /* v0.90.0 : durée réglable (Param., 0,4 s) */
    document.addEventListener('touchmove', move, { passive: false }); document.addEventListener('mousemove', move);
    document.addEventListener('touchend', up); document.addEventListener('touchcancel', up); document.addEventListener('mouseup', up);
  };
  const move = e => {
    if (e.touches && e.touches.length > 1) { clearTimeout(timer); timer = null; return; }
    const p = pt(e); if (!p) return;
    if (!marker._lpDragging) {
      if (timer && Math.hypot(p.clientX - start.x, p.clientY - start.y) > MOVE_TOL) { clearTimeout(timer); timer = null; }
      return;
    }
    e.preventDefault();
    /* 21 nov. 2026 : rien ne bouge tant que le doigt n'a pas glissé (sinon, relâché sur place = menu « Déplacer », lpmove.js) */
    if (!marker._lpMoved) { if (Math.hypot(p.clientX - start.x, p.clientY - start.y) <= MOVE_TOL) return; marker._lpMoved = true; }
    const r = map.getContainer().getBoundingClientRect();
    const ll = map.containerPointToLatLng([p.clientX - r.left, p.clientY - r.top]);
    marker.setLatLng(ll); onMove({ lat: ll.lat, lng: ll.lng });
  };
  /* v0.94.9 (Henri, 25/12) : l'iPhone envoie aussi « contextmenu » à l'appui long au doigt → le menu s'ouvrait PENDANT qu'il glissait le vecteur.
     Le clic droit (souris) ouvre le menu tout de suite ; au doigt, seul le relâcher sans avoir bougé l'ouvre (up). */
  el.addEventListener('contextmenu', e => { /* v0.90.0 : clic droit = le menu tout de suite */ e.preventDefault(); e.stopPropagation(); if (placing || typeof LPMove === 'undefined') return;
    if (ctxFromTouch(e) || marker._lpDragging) return;
    const r = map.getContainer().getBoundingClientRect(), q = map.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]), P = { lat: q.lat, lng: q.lng };
    suppressClickUntil = Date.now() + 400; LPMove.open(e.clientX, e.clientY, marker._lpMenu ? marker._lpMenu(P) : LPMove.defaultItems(marker, P, onMove, onEnd, onStart)); });
  const up = () => {
    clearTimeout(timer); timer = null; off();
    if (marker._lpDragging) {
      marker._lpDragging = false; el.classList.remove('lifting'); map.dragging.enable();
      suppressClickUntil = Date.now() + 400;
      if (marker._lpMoved || typeof LPMove === 'undefined') onEnd();
      else { /* relâché sans glisser : menu « Déplacer » (puis toucher la carte), ou les choix propres à l'objet (marker._lpMenu) */
        const r = map.getContainer().getBoundingClientRect(), q = map.containerPointToLatLng([start.x - r.left, start.y - r.top]), P = { lat: q.lat, lng: q.lng };
        LPMove.open(start.x, start.y, marker._lpMenu ? marker._lpMenu(P) : LPMove.defaultItems(marker, P, onMove, onEnd, onStart)); }
    }
  };
  el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('mousedown', down);
}

// ---------- Calcul ----------
/* v0.54.0 : route figée = son cap ET la voile + MTE qui la définit (sol.wk). Sans la voile, une équipe aux voiles ou MTE différentes
   verrait sa trace changer de voile, donc bouger, en glissant le long de la route ou en changeant de FL. */
function alongAt(cap) { return { cap, can: sol && sol.ok ? sol.wk : undefined }; }
function calcInput(I) {
  const di = I.team.findIndex(p => p.id === I.dropId), ri = I.team.findIndex(p => p.id === I.relaxRef);
  return { ptu: I.ptu, zmt: zmtOf(I), hPtu: +I.hPtu, team: I.team.map(p => ({ name: p.name, canopy: p.canopy, mte: +p.mte > 0 ? +p.mte : null, dt: +p.dt })), tGreen: +I.tGreen, tRed: +I.tRed, fl: +I.fl, acMs: +I.acMs, tFall: +I.tFall, tRef: +prm.tRef > 0 ? +prm.tRef : 4,
    capManual: I.capManual, vecHeading: I.vecHeading, reversed: !!I.reversed, dropIdx: di >= 0 ? di : null, manual: I.manual, keepH: !!(I.manual && I.keepH), sauts: I.sauts && I.sauts.length ? I.sauts.map(j => ({ ha: +j.ha, d: +j.d })) : undefined, /* v0.72.0 : marches de la trace (SAUT) */ along: (I.manual && I.along && I.along.cap != null) ? { cap: +I.along.cap, can: I.along.can } : null, /* v0.54.0 : + la voile de la route (can) */ /* v0.43.0 : aussi en mode Changer */ relaxRef: I.relaxRef === 'red' ? 'red' : (ri >= 0 ? ri : 'green') };
}
let gridAsked = '';
function keepOuvSolve(inp, fl, target, e0) { /* inp peut déjà porter d'autres changements (ex. tFall) */ /* même point d'ouverture sur la trace à un autre FL : on décale le point de largage */
  let m = inp.manual, s = null;
  for (let k = 0; k < 6; k++) { s = Calc.solve(Object.assign({}, inp, { fl, manual: m }), prm, F, e0); if (!s.ok || !s.attachOuv) break;
    const d = Calc.toLocal(s.attachOuv, target); if (Math.hypot(d.x, d.y) < 2) break; m = Calc.fromLocal(m, d); }
  return { s, m };
}
/* v0.41.0 (Henri, 22/11) : tourner un vecteur déplacé à la main ne doit PAS bouger la trace. I.manual est le point de LARGAGE : la
   dérive en chute change avec le cap de l'avion, donc l'ouverture bougeait (200 à 600 m) et la trace était recalculée (cap para
   jusqu'à 3° d'écart). On recale le point de largage pour que l'ouverture qui définit la trace (sol.ouvO) reste où elle était.
   Si une extrémité sort alors du cercle, le vecteur rentre LE LONG DE LA TRACE (en hauteur gardée : passage en I.along). */
function keepO(target) {
  const I = isv(); if (!I.manual || !target) return; const e0 = elev0(), inp = calcInput(I); let m = I.manual;
  for (let k = 0; k < 6; k++) { const s = Calc.solve(Object.assign({}, inp, { manual: m }), prm, F, e0); if (!s.ok || !s.ouvO) break;
    const d = Calc.toLocal(s.ouvO, target); if (Math.hypot(d.x, d.y) < 2) break; m = Calc.fromLocal(m, d); }
  I.manual = m; solKey = null;
}
function ouvONow() { const I = isv(); compute(); return I.manual && sol && sol.ok && sol.ouvO ? { lat: sol.ouvO.lat, lng: sol.ouvO.lng } : null; }
function rotKeep(target) { /* après un changement de cap avion */
  const I = isv(); if (!target || !I.manual) return; const c0 = sol && sol.ok ? alongAt(sol.cap) : null;
  keepO(target); compute();
  if (I.keepH && !I.along && c0 && sol && sol.ok && sol.manualFix) { I.along = c0; solKey = null; } /* hauteur gardée, vecteur hors trace d'origine : il rentre le long de SA trace */
  manualFit();
}
/* ===== v0.51.0 (Henri, 24/11/2026) : REFONTE du lot 3 — PLUSIEURS ÉQUIPES SUR UN MÊME PASSAGE =====
   Modèle : la première équipe est une ISV ordinaire ; chaque équipe suivante est une ISV « liée » (I.link = { to: id de la première
   équipe, delay: secondes }). Même avion : même FL, même vitesse, même cap, même heure. Le VERT d'une équipe est à « delay »
   secondes de vol après le ROUGE de la précédente (ordre = ordre de la liste des ISV). Son point de largage est donc IMPOSÉ :
   I.manual est recalculé à chaque fois (Pass.solveAt, jamais manualFit), hauteur d'ouverture gardée par défaut (4 s de chute).
   Ce qui a changé par rapport à la v0.50.0 (décisions d'Henri, récapitulées dans le questionnaire du 24/11) :
     - une équipe ajoutée n'a NI ZMT NI PTU : I.zst = 'todo' (ZMT à poser) → 'ptu' (PTU à poser) → 'ok'. Tant qu'elle n'est pas posée,
       rien n'est calculé pour elle : on affiche seulement son vecteur, ses points roses et les deux pointillés du PTU (pendSolve) ;
     - une ZMT n'a qu'un PTU : prendre la ZMT d'une autre équipe (I.zsrc = id de cette équipe) reprend aussi son PTU. Les équipes qui
       partagent une ZMT forment un GROUPE (zRoot) ;
     - RÈGLE : tous les points roses (roses clairs compris) de chaque équipe doivent être dans SA zone de relaxation ;
     - même ZMT → RECALAGE : le groupe est traité comme un seul grand vecteur, son milieu sur la trace la plus longue (passAuto) ;
     - ZMT différente → rien ne bouge si le PTU est possible tel quel, sinon « Décaler » = plus petit déplacement (passShift) ;
     - après la pose, rien ne bouge tout seul : avertissement « Décaler » / « Annuler … » (passAfter) ;
     - le cap avion peut tourner (du plus petit angle) pour faire rentrer une équipe, JAMAIS arrondi d'office (étape « Arrondir »).
   Le moteur de recherche est dans pass.js (pur, testé sous node) ; ici on l'alimente et on VÉRIFIE toujours par le calcul complet. */
function passLead(X) { return X && X.link ? (current.isvs.find(x => x.id === X.link.to && !x.link) || null) : X; }
function passTeams(X) { X = X || isv(); const L = passLead(X); if (!L) return [X]; return [L].concat(current.isvs.filter(x => x.link && x.link.to === L.id)); }
function passInfo(X) { X = X || isv(); const T = passTeams(X); return T.length > 1 ? { teams: T, idx: T.indexOf(X), lead: T[0] } : null; }
const teamPlaced = X => !X.link || (X.zst !== 'todo' && X.zst !== 'ptu' && !!X.ptu);
/* Équipe dont on tient la ZMT et le PTU (elle-même, ou celle qu'elle a reprise, en remontant la chaîne) */
function zRoot(X) { let g = 0; while (X && X.zsrc && g++ < 9) { const S = current.isvs.find(x => x.id === X.zsrc); if (!S || S === X) break; X = S; } return X; }
function zSync(X) { if (!X.zsrc) return; const R = zRoot(X); if (R === X || !R.ptu) return;
  if (!X.ptu || X.ptu.lat !== R.ptu.lat || X.ptu.lng !== R.ptu.lng) { X.ptu = { lat: R.ptu.lat, lng: R.ptu.lng }; X.ptuElev = R.ptuElev; } X.hPtu = R.hPtu; }
let passOthMem = [];
function passOthers(light) { const me = isv(), P = passInfo(me); if (!P) { passOthMem = []; return passOthMem; } if (light) return passOthMem.filter(o => current.isvs.includes(o.I) && o.I !== me);
  passOthMem = passSols(me).map((p, k) => ({ I: p.I, sol: p.sol, n: k + 1 })).filter(p => p.I !== me && p.sol && p.sol.vec && (p.sol.ok || p.sol.pend)); return passOthMem; }
/* Chronologie du passage : secondes depuis le vert de la première équipe */
function passTimes(X) { const out = []; let t = 0; passSols(X).forEach((p, k) => { const s2 = p.sol, tot = s2 && s2.ex ? s2.ex.total : null; if (k) t += Math.max(0, +p.I.link.delay || 0); out.push({ I: p.I, sol: s2, n: k + 1, green: t, red: tot != null ? t + tot : null }); if (tot != null) t += tot; }); return out; }
let passMem = {};
const passStamp = e0 => [prm, e0, wxRec && wxRec.fetched, current.when, zeroWind];
const teamOut = s => !!(s && s.ok && (s.manualFix || s.manualGap > 30)); /* un point rose (ou l'ouverture du para sur la trace) est hors de sa zone */
const passRun = (inp, e0) => { try { return Calc.solve(inp, prm, F, e0); } catch (err) { console.error(err); return { ok: false, err: 'Erreur de calcul : ' + (err && err.message) }; } };
/* Équipe pas encore posée : calcul PROVISOIRE (PTU provisoire = sa ZMT si elle est posée, sinon le PTU de la première équipe ; sol à
   l'altitude de sa ZMT si on la connaît, sinon de celle de la première équipe) pour connaître ses temps de sortie, sa dérive sous RSE
   et la forme de sa zone de relaxation. Rendu : pas de trace (ok = false, pend), mais son vecteur et ses points roses. */
function pendSolve(X, target, h, L) {
  const own = X.zst === 'ptu' && X.ozmt, ze = own ? zmtElev(X) : null, e0 = ze != null ? ze : elev0(L), ptu0 = own ? { lat: X.ozmt.lat, lng: X.ozmt.lng } : L.ptu;
  const err = X.zst === 'ptu' ? 'Pose le PTU de cette équipe.' : 'Pose la ZMT de cette équipe.';
  if (!ptu0) return { ok: false, pend: X.zst, err };
  const inp = Object.assign(calcInput(X), { ptu: ptu0, zmt: null, manual: null, keepH: false, along: null, capManual: null, vecHeading: h, reversed: false });
  const key = JSON.stringify([inp, passStamp(e0)]), c = passMem['pv_' + X.id]; let pv = c && c.key === key ? c.sol : null;
  if (!pv) { pv = passRun(inp, e0); passMem['pv_' + X.id] = { key, sol: pv }; }
  if (!pv.ok || !pv.vec) return { ok: false, pend: X.zst, err: pv.err || err };
  const d = Pass.desc(pv, 0, null, false), m = Pass.model(F, [d], target, h)[0], u = Calc.unit(h);
  return { ok: false, pend: X.zst, err, acHeading: h, vg: m.vg, ex: pv.ex, dropIdx: d.idx, prov: pv, Z0: pv.zonePlan, ptu0, e0, ouv: m.ouv, pA: m.pA, pB: m.pB,
    vec: { heading: h, length: Calc.dist(m.green, m.red), green: m.green, red: m.red, attach: m.att, exits: d.te.map((t, i) => Object.assign(Pass.move(m.green, u, m.vg * t), { t, i })) },
    pinks: d.te.map(t => Pass.move(m.pA, u, m.vg * t)) };
}
function teamSolve(X, prev, n, L) {
  if (!X.link) { const e0 = elev0(X), inp = calcInput(X), key = JSON.stringify([inp, passStamp(e0)]), c = passMem[X.id]; if (c && c.key === key) return c.sol; const s = passRun(inp, e0); passMem[X.id] = { key, sol: s }; return s; }
  if (!prev || !prev.vec || !(prev.vg > 0)) return { ok: false, pend: teamPlaced(X) ? undefined : X.zst, err: 'L\'équipe précédente du passage n\'a pas encore de solution : commence par elle.' };
  const h = prev.acHeading, a = Calc.unit(h), d = Math.max(0, +X.link.delay || 0) * prev.vg, target = Calc.fromLocal(prev.vec.red, { x: a.x * d, y: a.y * d });
  X.vecHeading = h; X.reversed = false; X.capManual = null; X.along = null; if (X.keepH == null) X.keepH = true;
  if (!teamPlaced(X)) return pendSolve(X, target, h, L);
  const e0 = elev0(X), inp = Object.assign(calcInput(X), { manual: null, keepH: X.keepH !== false }), key = JSON.stringify([inp, target, h, passStamp(e0)]), c = passMem[X.id];
  if (c && c.key === key) { X.manual = c.m; return c.sol; }
  let r; try { r = Pass.solveAt(prm, F, inp, e0, target, h, prev.vg, c && c.m && c.target && c.sol && c.sol.ok && !teamOut(c.sol) ? Calc.fromLocal(c.m, Calc.toLocal(c.target, target)) : null); /* point gardé en mémoire seulement s'il venait d'une équipe DANS sa zone */ } catch (err) { console.error(err); r = { s: { ok: false, err: 'Erreur de calcul : ' + (err && err.message) }, m: X.manual }; }
  const s = r.s; if (r.m) X.manual = r.m;
  if (s.ok) { s.flMin4 = null; s.linkOut = teamOut(s); if (s.linkOut) s.warn = passWarn(n); }
  passMem[X.id] = { key, sol: s, m: r.m, target }; return s;
}
const passWarn = n => `Équipe ${tl(n)} : des points d'ouverture sont hors de sa zone de relaxation, le PTU ne peut pas être rejoint depuis là. Décale le passage (bouton « Décaler le passage »), change le délai ou déplace sa ZMT et son PTU.`;
function passSols(X) { const T = passTeams(X || isv()), L = T[0]; let prev = null;
  return T.map((Y, k) => { if (Y.link) { Y.fl = L.fl; Y.acMs = L.acMs; Y.when = L.when; } zSync(Y); prev = teamSolve(Y, prev, k + 1, L);
    if (!k && T.length > 1 && prev.ok) { prev.flMin4 = null; prev.linkOut = teamOut(prev); if (prev.linkOut && !/^Équipe 1 :/.test(prev.warn || '')) prev.warn = passWarn(1); } /* la première équipe d'un passage obéit à la même règle */
    return { I: Y, sol: prev }; }); }
const passOuts = P => P.map((p, k) => (teamPlaced(p.I) && teamOut(p.sol) ? k + 1 : 0)).filter(Boolean); /* numéros des équipes hors de leur zone */
/* Descripteurs pour le moteur (pass.js). opt.free = équipe posée à traiter comme si elle ne l'était pas (pointillés par Affichage). */
function passD(P, opt) { const D = [];
  for (const p of P) { const s = p.sol, X = p.I, dl = X.link ? +X.link.delay || 0 : 0;
    if (s && s.ok && s.fallSt) D.push(Pass.desc(s, dl, zRoot(X).id, !(opt && opt.free === X)));
    else if (s && s.pend && s.prov) D.push(Pass.desc(s.prov, dl, null, false));
    else return null; }
  return D; }
/* Met le passage en (O = vert de la première équipe, h = cap avion). La première équipe passe en vecteur posé (hauteur gardée si
   elle était en automatique), cap avion figé à h : sinon il resterait perpendiculaire à SA trace et le passage tournerait tout seul.
   L.pauto = cap figé par l'appli (pas par Henri) ; L.pcap / L.prev = cap para et sens demandés par Henri avant le passage. */
function passPut(L, O, h, D) { const M = Pass.model(F, D, O, h);
  if (L.capManual != null) { L.pcap = L.capManual; L.capManual = null; } if (L.reversed) { L.prev = true; L.reversed = false; }
  const forced = passForced(L); if (!L.manual) L.keepH = true; L.manual = { lat: M[0].att.lat, lng: M[0].att.lng }; L.vecHeading = h; if (!forced) L.pauto = h; L.along = null; solKey = null; }
/* Applique une proposition du moteur puis VÉRIFIE par le calcul complet ; si une équipe dépasse encore (vent différent à l'arrivée),
   on redemande au moteur depuis là, avec plus de marge. */
function passApply(L, fit, refit) { let O = fit.O, h = fit.h;
  for (let k = 0; k < 4; k++) { const D0 = passD(passSols(L)); if (!D0) return false; passPut(L, O, h, D0); const P = passSols(L);
    if (P.every(p => !teamPlaced(p.I) || (p.sol.ok && !teamOut(p.sol)))) return true;
    const D = passD(P); if (!D) return false; const f = refit(D, P[0].sol.vec.green, P[0].sol.acHeading, 15 + 25 * (k + 1)); if (!f || !f.ok) return false; O = f.O; h = f.h; }
  return false; }
const PASS_F = ['manual', 'vecHeading', 'keepH', 'along', 'capManual', 'reversed', 'fl', 'acMs', 'tGreen', 'tRed', 'steps', 'link', 'pauto', 'pcap', 'prev', 'ptu', 'ptuElev', 'hPtu', 'ozmt', 'ozmtElev', 'ozmtElevKey', 'zst', 'zsrc', 'tFall', 'cdoRef', 'wxf'];
function passSnap(L) { L = passLead(L || isv()); if (!L) return null; const P = passSols(L);
  return { lead: L.id, order: current.isvs.map(x => x.id), out: passOuts(P), t: passTeams(L).map(x => ({ id: x.id, has: PASS_F.map(k => k in x), v: JSON.stringify(PASS_F.map(k => (x[k] === undefined ? null : x[k]))) })) }; }
function passRestore(s) { if (!s) return; s.t.forEach(r => { const x = current.isvs.find(q => q.id === r.id); if (!x) return; const v = JSON.parse(r.v); PASS_F.forEach((k, i) => { if (r.has[i]) x[k] = v[i]; else delete x[k]; }); });
  current.isvs.sort((a, b) => s.order.indexOf(a.id) - s.order.indexOf(b.id)); passMem = {}; solKey = null; }
const passForced = L => L.vecHeading != null && L.vecHeading !== L.pauto; /* cap avion choisi par Henri (pas figé par l'appli) */
/* « Décaler » : le plus petit déplacement du passage qui remet toutes les équipes dans leur zone (cap tourné du plus petit angle si
   besoin). Rend { ok, dist, dh, h } ; rien n'est changé si c'est impossible. */
function passShiftPlan(L) { const P = passSols(L), D = passD(P); if (!D || !P[0].sol.vec) return { ok: false }; return Pass.fitShift(F, D, P[0].sol.vec.green, P[0].sol.acHeading); }
function passShift(L, plan) { const snap = passSnap(L), forced = passForced(L), f = plan || passShiftPlan(L); if (!f.ok) return false;
  const ok = passApply(L, f, (D, O, h, m) => Pass.fitShift(F, D, O, h, { margin: m })); if (!ok) { passRestore(snap); return false; }
  if (!forced || f.dh) L.pauto = L.vecHeading; return true; }
/* « Vecteur automatique » d'un passage, et recalage quand une équipe prend la ZMT d'une autre : tout est replacé.
     1. le groupe de la première équipe est placé comme un seul grand vecteur (Pass.virtualSolve) : son milieu sur la trace la plus
        longue (cap para demandé par Henri, sinon le meilleur), rentré le long de cette trace jusqu'à ce que ça tienne ;
     2. passage à une seule ZMT : on vérifie avec la zone de chaque équipe (voiles différentes) et on rentre encore s'il le faut ;
     3. passage mixte : compromis réparti entre les groupes (Pass.fitBalance, « répartir la misère »).
   Garde les ZMT, PTU, délais, FL et hauteurs d'ouverture. Rend { ok, why }. */
function passAuto(L) { L = passLead(L || isv()); const snap = passSnap(L), fail = why => { passRestore(snap); return { ok: false, why }; };
  const forced = passForced(L), hForce = forced ? L.vecHeading : null, cap = L.capManual != null ? L.capManual : (L.pcap != null ? L.pcap : null), rev = !!(L.reversed || L.prev);
  const P0 = passSols(L), D = passD(P0); if (!D) return fail('une équipe du passage n\'a pas de solution');
  const T = P0.map(p => p.I), RL = zRoot(L); let b = 0; T.forEach((x, k) => { if (teamPlaced(x) && zRoot(x) === RL) b = k; });
  const e0 = elev0(L), base = Object.assign(calcInput(L), { manual: null, keepH: false, along: null, capManual: cap, vecHeading: hForce, reversed: forced ? false : rev });
  const alone = passRun(base, e0); if (!alone.ok) return fail(alone.err);
  const V = Pass.virtualSolve(prm, F, base, e0, Pass.span(D, 0, b), base.team[alone.weak && alone.weak.idx >= 0 ? alone.weak.idx : 0]); if (!V.ok || !V.vec) return fail(V.err || 'calcul impossible');
  let O = V.vec.green, h = V.acHeading; const mixed = T.some(x => teamPlaced(x) && zRoot(x) !== RL);
  if (mixed) { const f = Pass.fitBalance(F, D, O, h, forced ? { dhs: [0] } : null); if (!f.ok) return fail('aucune position ne met toutes les équipes dans leur zone'); O = f.O; h = f.h; }
  else { const P = Pass.prep(Pass.model(F, D, O, h), D); let t = null;
    if (Pass.viol(P, 0, 0) <= -15) t = { x: 0, y: 0 };
    else { let tot = 0; for (let i = 1; i < V.trace.length; i++) tot += Calc.dist(V.trace[i - 1], V.trace[i]); /* on rentre encore, le long de la même trace */
      for (let s = V.slide, st = Math.max(10, tot / 3000); s <= tot && !t; s += st) { const q = Calc.toLocal(V.attachOuv, Calc.pointAt(V.trace, s)); if (Pass.viol(P, q.x, q.y) <= -15) t = q; } }
    if (t) O = Calc.fromLocal(O, t);
    else { const f = Pass.fitShift(F, D, O, h, forced ? { dhs: [0] } : null); if (!f.ok) return fail('le passage est plus long que la zone de relaxation : il ne peut pas y rentrer'); O = f.O; h = f.h; } }
  const ok = passApply(L, { O, h }, (D2, O2, h2, m) => (mixed ? Pass.fitBalance(F, D2, O2, h2, { margin: m, dhs: [0] }) : Pass.fitShift(F, D2, O2, h2, { margin: m, dhs: [0] })));
  if (!ok) return fail('une équipe reste hors de sa zone');
  if (cap != null) L.pcap = cap; if (!forced) L.pauto = L.vecHeading; if (rev) L.prev = true;
  return { ok: true, h: L.vecHeading }; }
/* Cap avion choisi par Henri pour un passage : il tourne autour de son milieu, rien d'autre ne bouge (contrôle ensuite : passAfter) */
function passTurn(L, h2) { const P = passSols(L), D = passD(P); if (!D || !P[0].sol.vec) return false; const R = Pass.turned(F, D, P[0].sol.vec.green, P[0].sol.acHeading, h2); passPut(L, R.O, h2, D); L.pauto = null; return true; }
/* Étape « Arrondir » d'un passage : cap avion à la dizaine magnétique la plus proche, passage rentré juste ce qu'il faut ; si ça ne
   passe pas, l'autre dizaine voisine. Jamais fait d'office (Henri). */
function passRound(L) { const P = passSols(L), D = passD(P); if (!D || !P[0].sol.vec) return { ok: false }; const snap = passSnap(L), O = P[0].sol.vec.green, h = P[0].sol.acHeading, m = magOf(h), a = Math.round(m / 10) * 10;
  for (const c of [a, a + (m >= a ? 10 : -10)]) { const h2 = trueOf(n360(c)), R = Pass.turned(F, D, O, h, h2), f = Pass.fitShift(F, D, R.O, h2, { dhs: [0] }); if (!f.ok) continue;
    if (passApply(L, f, (D2, O2, h3, mg) => Pass.fitShift(F, D2, O2, h3, { margin: mg, dhs: [0] }))) { L.pauto = null; return { ok: true, h: h2, dist: f.dist }; } passRestore(snap); }
  return { ok: false }; }
/* Glissement du vecteur (ou d'un point rose / OSO) : équipe suivante = le long de l'axe avion, ce qui change son délai ; première équipe
   d'un passage = tout le passage se déplace d'autant (Henri, questionnaire point 15). */
let linkDg = null;
function linkMove(P0, ll) { const I = isv(); if (!sol || !sol.vec) return;
  if (!I.link) { if (!linkDg) linkDg = { snap: passSnap(I), p0: P0, m0: I.manual ? { lat: I.manual.lat, lng: I.manual.lng } : { lat: sol.vec.attach.lat, lng: sol.vec.attach.lng }, h: sol.acHeading, d: passD(passSols(I)) };
    if (linkDg.d && !I.manual) passPut(I, sol.vec.green, linkDg.h, linkDg.d); /* première équipe encore en automatique : on la fige d'abord là où elle est */
    I.manual = Calc.fromLocal(linkDg.m0, Calc.toLocal(linkDg.p0, ll)); I.along = null; }
  else { if (!linkDg) linkDg = { snap: passSnap(I), d0: +I.link.delay || 0, p0: P0, a: Calc.unit(sol.acHeading), vg: sol.vg };
    const q = Calc.toLocal(linkDg.p0, ll); I.link.delay = Math.max(0, Math.round((linkDg.d0 + (q.x * linkDg.a.x + q.y * linkDg.a.y) / linkDg.vg) * 10) / 10); }
  const n = performance.now(); if (n - dragT > 220) { dragT = n; solKey = null; draw(true); } }
function linkEnd() { const I = isv(), g = linkDg; linkDg = null; if (!g) return;
  if (I.link) { I.link.delay = Math.round(I.link.delay); const P = passInfo(I); toast(`Équipe ${tl(P ? P.idx + 1 : '')} : vert ${I.link.delay} s après le rouge de l'équipe précédente`); }
  passAfter(I.link ? 'le délai' : 'le déplacement', g.snap); }
/* Après un changement fait par Henri sur un passage (déplacement, délai, FL, cap avion) : si une équipe SORT de sa zone, on le dit et
   on propose « Décaler » (s'il existe un décalage) ou d'annuler ce qu'il vient de faire. Rien ne bouge tout seul ; fermer la fenêtre
   garde le changement, l'avertissement reste affiché sur l'équipe. */
async function passAfter(what, snap) { const I = isv(), L = passLead(I); solKey = null; persist(); fillInputs(); draw();
  if (!L || !passInfo(L)) return; const out = passOuts(passSols(L)), was = (snap && snap.out) || []; if (!out.some(n => !was.includes(n))) return;
  const f = passShiftPlan(L), who = out.length > 1 ? `Équipes ${out.map(tl).join(', ')} : des points d'ouverture sortent de leur zone de relaxation.` : `Équipe ${tl(out[0])} : des points d'ouverture sortent de sa zone de relaxation.`;
  const r = await choose(`${who} ${f.ok ? `Décaler le passage de ${fmtInt(Math.round(f.dist))} m${f.dh ? `, cap avion tourné de ${Math.abs(f.dh)}° (${hdg(f.h)})` : ''} les fait rentrer.` : 'Aucun décalage du passage ne les fait rentrer.'}`,
    [snap ? ['undo', `Annuler ${what}`] : null, f.ok ? ['shift', 'Décaler'] : null].filter(Boolean));
  if (r === 'shift') { const ok = passShift(L, f); toast(ok ? `Passage décalé${f.dh ? ` · cap avion ${hdg(L.vecHeading)}` : ''}` : 'Décalage impossible finalement : rien n\'a bougé'); }
  else if (r === 'undo') { passRestore(snap); toast(`Annulé : ${what} est revenu${/^la /.test(what) ? 'e' : ''} comme avant`); }
  solKey = null; persist(); fillInputs(); draw(); }
/* ===== v0.51.0 : pose d'une équipe du passage (ZMT puis PTU), pointillés du PTU, ordre des équipes ===== */
/* Fenêtre à boutons libres, avec une croix : choose(texte, [[clé, libellé], …]) rend la clé choisie, ou null si on ferme.
   Les boutons ont tous la même taille (Henri : « pas un énorme bouton Annuler »). */
function choose(text, buttons) { return new Promise(res => { const d = $('chDlg'), box = $('chBtns'); $('chText').textContent = text; box.innerHTML = '';
  const done = v => { d.classList.add('hidden'); res(v); };
  buttons.forEach(([k, label], i) => { const b = document.createElement('button'); b.textContent = label; if (i === buttons.length - 1) b.className = 'primary'; b.onclick = () => done(k); box.append(b); });
  box.classList.toggle('hidden', !buttons.length); $('chX').onclick = () => done(null); d.classList.remove('hidden'); }); }
const teamNo = X => { const P = passInfo(X); return P ? P.idx + 1 : 1; };
const passMoving = I => !!(I && (I.link || passInfo(I))); /* gestes sur le vecteur : équipe suivante = son délai, première équipe = tout le passage */
function teamDone(msg) { placing = null; placeBanner(); passMem = {}; solKey = null; persist(); fillInputs(); draw(); if (sol && sol.ok) fitFigure(); refreshPtuElev(); ensureWx(false).then(() => { solKey = null; redraw(); }); if (msg) toast(msg); }
/* Bouton « Poser la ZMT » / « Poser le PTU » : retour à la carte, cadrée sur le passage et les pointillés */
async function startTeamPlace() { const I = isv(); if (!I.link) return;
  if (teamPlaced(I)) { if (!(await ask(`Reposer la ZMT et le PTU de l'équipe ${tl(teamNo(I))} ? Sa trace sera recalculée une fois le nouveau PTU posé.`, undefined, null, 'Reposer'))) return;
    delete I.zsrc; delete I.ozmt; delete I.ozmtElev; delete I.ozmtElevKey; I.ptu = null; I.zst = 'todo'; passMem = {}; solKey = null; persist(); }
  placing = I.zst === 'ptu' ? 'TP' : 'TZ'; suspended = null; closeSheet(); current.show.ptu = true; current.show.vec = true; placeBanner(); fillInputs(); draw(); fitFigure(); }
/* Prendre la ZMT (et donc le PTU) d'une autre équipe → toujours recalé : la trace la plus longue au milieu du groupe (Henri, point 7) */
function teamShare(S) { const I = isv(), R = zRoot(S), nR = teamNo(R); if (R === I) return; if (!R.ptu) return toast(`L'équipe ${tl(nR)} n'a pas encore de PTU`);
  const snap = passSnap(I); delete I.ozmt; delete I.ozmtElev; delete I.ozmtElevKey; I.zsrc = R.id; I.ptu = { lat: R.ptu.lat, lng: R.ptu.lng }; I.ptuElev = R.ptuElev; I.hPtu = R.hPtu; I.zst = 'ok'; I.manual = null; passMem = {}; solKey = null;
  const r = passAuto(I);
  if (!r.ok) { passRestore(snap); placing = 'TZ'; placeBanner(); draw(); choose(`Impossible de prendre la ZMT de l'équipe ${tl(nR)} : ${r.why}. Réduis le délai, monte le FL ou pose une autre ZMT pour cette équipe.`, []); return; }
  passStepsTouch(); teamDone(`Même ZMT et même PTU que l'équipe ${tl(nR)} : passage recalé, la trace la plus longue au milieu du groupe`); }
function teamOwnZmt(p) { const I = isv(); delete I.zsrc; I.ozmt = { lat: p.lat, lng: p.lng }; I.ozmtElev = null; I.ozmtElevKey = null; I.ptu = null; I.zst = 'ptu'; current.show.ptu = true; passMem = {}; solKey = null; persist(); refreshZmtElev(I);
  placing = 'TP'; placeBanner(); fillInputs(); draw(); }
/* ZMT touchée : celle d'une autre équipe (à moins de 26 px du doigt) = la même zone ; ailleurs = une nouvelle ZMT */
function teamZmtAt(p) { const I = isv(), cp = map.latLngToContainerPoint(LL(p)); let hit = null, bd = 26;
  passTeams(I).forEach(X => { if (X === I || !teamPlaced(X)) return; const z = zmtOf(X); if (!z) return; const d = cp.distanceTo(map.latLngToContainerPoint(LL(z))); if (d < bd) { bd = d; hit = X; } });
  if (hit) teamShare(hit); else teamOwnZmt(p); }
/* PTU touché (ZMT nouvelle) : possible tel quel → rien ne bouge ; possible en décalant → fenêtre « Ne rien bouger » / « Décaler » ;
   sinon on le dit et on reste en pose. C'est le calcul complet qui tranche, pas le tracé des pointillés. */
async function teamPtuAt(p) { const I = isv(), L = passLead(I), n = teamNo(I), snap = passSnap(I);
  const back = msg => { passRestore(snap); placing = 'TP'; placeBanner(); solKey = null; fillInputs(); draw(); if (msg) toast(msg); };
  I.ptu = { lat: p.lat, lng: p.lng }; I.ptuElev = typeof p.z === 'number' ? Math.round(p.z) : null; I.zst = 'ok'; I.manual = null; passMem = {}; solKey = null;
  const P = passSols(L), me = (P.find(q => q.I === I) || {}).sol;
  if (!me || !me.ok) return back((me && me.err) || 'Calcul impossible avec ce PTU');
  if (!teamOut(me)) { passStepsTouch(); return teamDone(`PTU de l'équipe ${tl(n)} posé : rien n'a bougé`); }
  const f = passShiftPlan(L);
  if (!f.ok) return back('Impossible ici : même en décalant le passage, les points d\'ouverture ne rentrent pas dans leur zone. Touche ailleurs.');
  draw();
  const r = await choose(`Ce PTU n'est possible qu'en décalant le passage de ${fmtInt(Math.round(f.dist))} m${f.dh ? `, cap avion tourné de ${Math.abs(f.dh)}° (${hdg(f.h)})` : ''} : les équipes déjà posées restent dans leur zone.`, [['keep', 'Ne rien bouger'], ['shift', 'Décaler']]);
  if (r !== 'shift') return back('PTU non pris : touche ailleurs');
  if (!passShift(L, f)) return back('Décalage impossible finalement : touche ailleurs');
  passStepsTouch(); teamDone(`PTU de l'équipe ${tl(n)} posé · passage décalé de ${fmtInt(Math.round(f.dist))} m${f.dh ? ` · cap avion ${hdg(L.vecHeading)}` : ''}`); }
function teamZmtMove(p) { const I = isv(); if (I.ozmt) { I.ozmt = { lat: p.lat, lng: p.lng }; I.ozmtElev = null; I.ozmtElevKey = null; passMem = {}; solKey = null; persist(); refreshZmtElev(I); }
  placing = 'TP'; placeBanner(); fillInputs(); draw(); }
/* Une équipe ajoutée ou posée après coup : « Arrondir » repasse à revérifier pour le passage (les étapes de trace le font toutes seules) */
function passStepsTouch() { const L = passLead(isv()); if (L && L.steps && L.steps.caps) L.steps.caps.force = true; }
/* Les deux pointillés du PTU d'une équipe suivante (pass.js › ptuZones), gardés en mémoire tant que rien n'a changé */
const zoneId = (() => { const W = new WeakMap(); let n = 0; return z => { if (!z) return 0; if (!W.has(z)) W.set(z, ++n); return W.get(z); }; })();
let ptuZMem = { key: '', Z: null, id: null }, ptuLab = [];
function ptuZonesOf(I, light) { const L = passLead(I); if (!L || !I.link) return null; if (light && ptuZMem.id === I.id) return ptuZMem.Z;
  const P = passSols(L), k = P.findIndex(p => p.I === I), s = k >= 0 ? P[k].sol : null; if (!s || !P[0].sol || !P[0].sol.vec) return null;
  const pend = !teamPlaced(I), Z0 = pend ? s.Z0 : (s.ok ? (s.zonePlan || s.zoneOuv) : null), ptu0 = pend ? s.ptu0 : I.ptu; if (!Z0 || !ptu0 || !(Z0.R > 0)) return null;
  const D = passD(P, { free: I }); if (!D) return null; const O = P[0].sol.vec.green, h = P[0].sol.acHeading;
  const key = JSON.stringify([O, h, k, ptu0, zoneId(Z0), D.map(d => [d.te, d.total, d.idx, d.delay, Math.round(d.altRel), zoneId(d.zone)])]);
  if (ptuZMem.key !== key || ptuZMem.id !== I.id) { let Z = null; try { Z = Pass.ptuZones(F, D, k, O, h, Z0, ptu0); } catch (e) { console.error(e); } ptuZMem = { key, Z, id: I.id }; }
  return ptuZMem.Z; }
/* Contour lissé pour le dessin (le moteur rend 90 points) : interpolation de Catmull-Rom, fermée */
function smoothRing(R, n) { const out = [], N = R.length, P = R.map(q => Calc.toLocal(R[0], q));
  for (let i = 0; i < N; i++) { const p0 = P[(i + N - 1) % N], p1 = P[i], p2 = P[(i + 1) % N], p3 = P[(i + 2) % N];
    for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push(Calc.fromLocal(R[0], { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) })); } }
  return out; }
function drawPtuZones(light) { ptuLab = []; const I = isv(); if (!I.link) return; const pend = !teamPlaced(I); if (!pend && !current.show.reach) return;
  const Z = ptuZonesOf(I, light); if (!Z) return;
  [[Z.outer, 0.6, 'PTU possible en décalant le passage'], [Z.inner, 1, 'PTU possible sans rien bouger']].forEach(([R, op, txt]) => { if (!R) return; const S = smoothRing(R, 5);
    L.polygon(S.map(LL), { color: '#000', weight: 4.4, opacity: 0.35 * op, dashArray: '9 8', fill: false, interactive: false, smoothFactor: 0.2 }).addTo(fig);
    L.polygon(S.map(LL), { color: C_PTU, weight: 2.3, opacity: op, dashArray: '9 8', fill: false, interactive: false, smoothFactor: 0.2 }).addTo(fig);
    ptuLab.push({ S, txt, op, m: null }); });
  ptuLabels(); }
/* Texte écrit UNE fois le long de chaque pointillé (Henri, point 4), sur la partie visible à l'écran : au milieu du plus long morceau
   de contour visible, incliné comme lui, du côté intérieur. Replacé à chaque déplacement, zoom ou rotation de la carte. */
function ptuLabels() { if (!ptuLab.length) return; const sz = map.getSize(), rc = map.getContainer().getBoundingClientRect(), bot = 96;
  /* partie visible = hors de la colonne de boutons de gauche et du bandeau du haut */
  const qb = [...document.querySelectorAll('#quick button')].map(b => b.getBoundingClientRect()).filter(b => b.height), bn = $('banner').classList.contains('hidden') ? null : $('banner').getBoundingClientRect();
  const pad = 34, left = Math.max(pad, qb.length ? Math.max(...qb.map(b => b.right)) - rc.left + 14 : 0), top = Math.max(64, bn ? bn.bottom - rc.top + 14 : 0);
  const busy = []; passTeams().forEach(X => { if (X.ptu) busy.push(X.ptu); const z = zmtOf(X); if (z) busy.push(z); }); try { passSols().forEach(p => { if (p.sol && p.sol.vec) busy.push(p.sol.vec.green, p.sol.vec.red); }); } catch (e) {}
  for (let i = 0; i < busy.length; i++) busy[i] = map.latLngToContainerPoint(LL(busy[i]));
  ptuLab.forEach(o => { if (o.m) { fig.removeLayer(o.m); o.m = null; } const C = o.S.map(q => map.latLngToContainerPoint(LL(q))), N = C.length, vis = C.map(c => c.x > left && c.x < sz.x - pad && c.y > top && c.y < sz.y - bot);
    if (!vis.some(Boolean)) return; let best = null;
    const start = vis.every(Boolean) ? 0 : vis.findIndex((v, i) => v && !vis[(i + N - 1) % N]);
    for (let i = 0; i < N;) { const a = (start + i) % N; if (!vis[a]) { i++; continue; } let len = 0, n = 1; while (n < N - i && vis[(a + n) % N]) { len += C[(a + n) % N].distanceTo(C[(a + n - 1) % N]); n++; } if (!best || len > best.len) best = { a, n, len }; i += n; }
    if (!best || best.len < 40) return;
    /* dans ce morceau, l'endroit le plus dégagé : loin des vecteurs, des PTU et des ZMT (sinon le texte se pose sur leurs étiquettes), et pas trop près des bouts */
    let k = (best.a + (best.n >> 1)) % N; { const edge = Math.min(best.n >> 1, Math.max(2, Math.round(120 / Math.max(1, best.len / best.n)))); let sc = -1;
      for (let j = edge; j < best.n - edge; j++) { const i = (best.a + j) % N, c = C[i]; let d = 1e9; busy.forEach(b => { d = Math.min(d, c.distanceTo(b)); }); d = Math.min(d, 260) - Math.abs(j - best.n / 2) * 0.02; if (d > sc) { sc = d; k = i; } } }
    const p = C[k], q0 = C[(k + N - 3) % N], q1 = C[(k + 3) % N];
    let ang = Math.atan2(q1.y - q0.y, q1.x - q0.x) * 180 / Math.PI; if (ang > 90) ang -= 180; else if (ang < -90) ang += 180;
    const cx = C.reduce((s, c) => s + c.x, 0) / N, cy = C.reduce((s, c) => s + c.y, 0) / N, r = ang * Math.PI / 180, up = { x: Math.sin(r), y: -Math.cos(r) }, side = up.x * (cx - p.x) + up.y * (cy - p.y) >= 0 ? -1 : 1;
    o.m = L.marker(LL(o.S[k]), { interactive: false, icon: L.divIcon({ className: 'ptulab', iconSize: [0, 0], html: `<span style="transform:translate(-50%,-50%) rotate(${ang.toFixed(1)}deg) translateY(${side * 11}px);opacity:${o.op < 1 ? 0.85 : 1}">${o.txt}</span>` }) }).addTo(fig); }); }
/* Équipe pas encore posée : son vecteur et ses points roses, tels quels (aucun avertissement tant que ZMT et PTU ne sont pas posés),
   et les ZMT des autres équipes, à toucher pour prendre la même zone. */
function drawPending(I) { const s = sol; if (!s || !s.pend || !s.vec) return; const V = s.vec, vl = [LL(V.green), LL(V.red)];
  if (placing === 'TZ' || I.zst === 'todo') { const seen = new Set(); passTeams(I).forEach((X, k) => { if (X === I || !teamPlaced(X)) return; const R = zRoot(X), z = zmtOf(X); if (!z || seen.has(R.id)) return; seen.add(R.id);
    L.marker(LL(z), { zIndexOffset: 320, icon: L.divIcon({ className: 'tgt zmt', iconSize: [34, 34], iconAnchor: [17, 17], html: `<span></span><b>ZMT É${tl(teamNo(R))}</b>` }) }).on('click', ev => { L.DomEvent.stop(ev); if (Date.now() < suppressClickUntil) return; if (placing === 'TZ') teamShare(R); }).addTo(fig); }); }
  L.polyline(vl, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(fig); L.polyline(vl, { color: '#000', weight: 4.5, interactive: false }).addTo(fig);
  V.exits.forEach(e => L.marker(LL(e), { interactive: false, icon: L.divIcon({ className: 'exitp' + (e.i === s.dropIdx ? ' ref' : ''), iconSize: [12, 12], iconAnchor: [6, 6], html: '<span></span>' }) }).addTo(fig));
  [[V.green, C_START], [V.red, C_END]].forEach(([q, c]) => L.marker(LL(q), { interactive: false, icon: dotIcon(c, 13, '', 'big') }).addTo(fig));
  [s.pA, s.pB].forEach(q => L.marker(LL(q), { interactive: false, icon: osoIcon(C_OUV_END) }).addTo(fig));
  s.pinks.forEach(q => L.marker(LL(q), { interactive: false, icon: osoIcon(C_TRACE) }).addTo(fig)); }
/* Ordre des équipes d'un passage (poignée ≡ de la liste). La première équipe porte les réglages communs : si une autre passe en
   tête, elle les reprend et le passage garde sa place (son premier vert ne bouge pas). */
function passSetLead(N, L) { /* N = équipe qui devient la première, L = l'ancienne */ if (N === L) return; const T = passTeams(L), d0 = dv('linkDelay');
  N.fl = L.fl; N.acMs = L.acMs; N.when = L.when; N.apprNm = L.apprNm; N.exitNm = L.exitNm; N.apprV = L.apprV; N.pcap = L.pcap != null ? L.pcap : L.capManual; N.prev = L.prev; N.pauto = L.pauto; N.steps = Object.assign({}, N.steps, L.steps && L.steps.caps ? { caps: L.steps.caps } : {});
  if (L.wxf) { N.wxf = L.wxf; delete L.wxf; } /* 28/12/2026 : les vents de l'export sont ceux du passage, ils suivent la première équipe (avant : calcul sans vent) */
  delete N.link; N.zst = 'ok'; T.forEach(X => { if (X !== N) X.link = { to: N.id, delay: X.link ? X.link.delay : d0 }; }); L.zst = L.ptu ? 'ok' : 'todo'; L.capManual = null; L.reversed = false; if (L.keepH == null || !L.manual) L.keepH = true; }
/* Noms automatiques des équipes (« <nom du passage> · É2 ») : ils suivent l'ordre après un changement d'ordre ou une suppression.
   Un nom saisi par Henri n'est pas touché. */
/* v0.51.4 (Henri) : la première équipe aussi porte « · É1 » dès qu'il y a plusieurs équipes liées ; une ISV seule n'a pas de numéro.
   Un nom tapé par Henri sans « · Én » n'est pas touché (sauf celui de la première équipe, qui donne la base). */
function passRename(L, base) { const T = passTeams(L), re = /^(.*?) · É\d+$/; base = base || ((re.exec(L.name) || [])[1]) || L.name;
  T.forEach((X, k) => { const m = re.exec(X.name); if (X === L || m || X.name === base) { X.name = T.length > 1 ? `${base} · É${k + 1}` : base; if (k) X.nameAuto = false; } }); }
/* v0.51.4 (Henri) : nom d'équipe FACULTATIF (X.teamName), comme les noms des paras ; partout où une équipe est citée : numéro puis nom */
function tl(n) { const k = +n; if (!(k >= 1)) return n; const X = passTeams(isv())[k - 1], nm = X && X.teamName ? String(X.teamName).trim() : ''; return nm ? `${k} ${nm}` : `${k}`; }
function passNames() { if (!current || !current.isvs) return; current.isvs.filter(x => !x.link).forEach(L => passRename(L)); }
async function passReorder(ids) { const L = passLead(isv()), T = passTeams(L), N = ids.map(id => T.find(x => x.id === id)).filter(Boolean);
  if (N.length !== T.length || N.every((x, i) => x === T[i])) return renderIsvList();
  if (!teamPlaced(N[0])) { toast('Pose d\'abord la ZMT et le PTU de cette équipe : la première équipe du passage doit avoir sa trace'); return renderIsvList(); }
  const snap = passSnap(L), P0 = passSols(L), O = P0[0].sol.vec ? P0[0].sol.vec.green : null, h = P0[0].sol.acHeading, forced = passForced(L);
  const slots = current.isvs.map((x, i) => (T.includes(x) ? i : -1)).filter(i => i >= 0); passSetLead(N[0], L); N.forEach((x, k) => { current.isvs[slots[k]] = x; });
  const F1 = N[0]; F1.vecHeading = h; if (!forced) F1.pauto = h; passRename(F1, ((/^(.*?) · É\d+$/.exec(L.name) || [])[1]) || L.name); passMem = {}; solKey = null;
  if (O) { const D = passD(passSols(F1)); if (D) passPut(F1, O, h, D); if (!forced) F1.pauto = h; }
  passStepsTouch(); solKey = null; persist(); fillInputs(); draw();
  const out = passOuts(passSols(F1)); if (!out.length) return toast('Ordre des équipes changé : le passage garde sa place');
  const r = await choose(`Dans ce nouvel ordre, ${out.length > 1 ? `les équipes ${out.map(tl).join(', ')} sortent de leur zone` : `l'équipe ${tl(out[0])} sort de sa zone`} de relaxation. Tout recalculer replace le passage (il rentrera le vecteur pour que ce soit possible).`, [['undo', 'Annuler'], ['auto', 'Tout recalculer']]);
  if (r === 'auto') { const a = passAuto(F1); if (!a.ok) { passRestore(snap); toast(`Impossible : ${a.why}. Ordre remis comme avant.`); } else toast('Passage recalculé dans le nouvel ordre'); }
  else if (r === 'undo') { passRestore(snap); toast('Ordre remis comme avant'); }
  solKey = null; persist(); fillInputs(); draw(); }
function compute() {
  const I = isv();
  wxRec = wxFor(current.when.slice(0, 10));
  F = fieldOf(wxRec, current.when);
  if (I.link && !passLead(I)) { delete I.link; } /* la première équipe a été supprimée : l'ISV redevient indépendante */
  let inp = null, e0 = elev0();
  if (I.link || passInfo(I)) { const P = passSols(I), me = P.find(p => p.I === I), s2 = me ? me.sol : { ok: false, err: 'Passage introuvable' }; if (s2 === sol && solKey === 'link') return; sol = s2; solKey = 'link'; inp = calcInput(I); } /* v0.51.0 : la première équipe d'un passage aussi (même mémoire de calcul que les autres) */
  else {
  inp = calcInput(I);
  const key = JSON.stringify([inp, prm, e0, wxRec && wxRec.fetched, current.when, zeroWind]);
  if (key === solKey) return;
  try { sol = Calc.solve(inp, prm, F, e0); } catch (e) { console.error(e); sol = { ok: false, err: 'Erreur de calcul : ' + (e && e.message) }; }
  solKey = key; }
  /* v0.38.1 (Henri) : vecteur à la main → le FL pour 4 s est cherché en gardant le vecteur tel qu'il est (position du para et cap) :
     plus petit FL (multiple de 5) pour lequel le calcul complet donne au moins le temps de chute de référence */
  /* v0.39.4 (bug photo d'Henri : « hors de portée » après Appliquer) : I.manual est le point de LARGAGE ; à un FL plus bas la chute est
     plus courte, la dérive sous RSE change et le point d'OUVERTURE partait loin de la trace. On garde donc le point d'ouverture du
     para sur la trace (sol.attachOuv) en recalant le point de largage pour chaque FL essayé (keepOuvSolve). */
  if (sol.ok && inp.manual && !inp.keepH && sol.flMin4 != null) { try {
    const tRef = +prm.tRef > 0 ? +prm.tRef : 4; let best = null, bestM = null;
    for (let fl = Math.max(50, sol.flMin4 - 20); fl < sol.fl; fl += 5) { const r = keepOuvSolve(inp, fl, sol.attachOuv, e0), s2 = r.s;
      if (s2.ok && !(s2.manualGap > 100) && s2.tFall >= tRef - 0.05 && s2.hOpen >= sol.attachH - 1) { best = fl; bestM = r.m; break; } }
    sol.flMin4 = best; sol.flMin4Manual = bestM; } catch (e) { console.error(e); } }
  if (sol.ok) {
    // La grille de vents doit couvrir toute la zone utile : sinon on la retélécharge plus grande (une fois par besoin)
    const need = Math.max(Calc.dist(I.ptu, sol.ouv), ...Calc.zonePts(sol.circleOuv, 30).map(q => Calc.dist(I.ptu, q))) / 1000;
    if (wxRec && need > wxRec.halfKm) { const g = Math.ceil(need * 1.15 / 5) * 5; if ((current.gridKm || 0) < g) current.gridKm = g; const k2 = current.id + '|' + current.when.slice(0, 10) + '|' + current.gridKm; if (gridAsked !== k2) { gridAsked = k2; const d0 = current.when.slice(0, 10), h0 = wxRec.halfKm, say = ZF.netOk('wx') && !wxFrozen(d0);
      /* v0.94.6-0.94.7 (Henri, 25/12) : la trace sortait de la grille des vents (Solenzara FL295 : 67 km, grille de 45 km) → grille agrandie et
         retéléchargée. Voulu, mais la trace provisoire s'affichait puis bougeait : on la cache jusqu'au recalcul (gridWait, wxWaitNow). */
      if (say) gridWait = g;
      /* un téléchargement déjà en cours (pose du PTU) rendait l'ancienne grille et la demande était perdue : on attend qu'il finisse */
      const go = () => (wxBusy ? setTimeout(go, 300) : ensureWx(false).then(r => { gridWait = 0; solKey = null; compute(); redraw(); if (sol && sol.ok) fitFigure(); if (say && !(r && r.halfKm >= g - 0.5)) toast(`Vents sur ${fmtInt(g)} km impossibles à télécharger : trace calculée avec ceux des ${fmtInt(h0)} km autour du PTU.`, 5000); })); setTimeout(go, 50); } }
    scheduleAlti();
  }
  scheduleRelief(); /* v0.72.0 : contrôle du relief sous la trace, à chaque recalcul */
}
function pName(i) { const p = isv().team[i]; return p ? `n° ${i + 1}${p.name ? ' ' + p.name : ''}` : ''; }

// ---------- Dessin ----------
/* v0.26.0 (Henri) : barbule du vent au sol de la ZMT (pictogramme des cartes aéronautiques / Windy), en cyan, côté au vent de la ZMT :
   trait dans le sens du vent avec une pointe vers la ZMT, empennage côté au vent : demi-barre = 5 kt, barre = 10 kt, triangle = 50 kt.
   Toujours affichée (carte et PDF), décalée de côté si elle chevauche la trace, le PTU ou le vecteur. */
function groundWind() { const zz = zmtOf(); if (!zz || !F) return null; try { const w = Calc.spdDir(Calc.windAt(F, zz.lat, zz.lng, elev0() + 10)); return isFinite(w.spd) ? w : null; } catch (e) { return null; } }
/* v0.35.3 (Henri) : barbule juste SOUS l'étiquette « ZMT » ; hampe courte et fine, barres et triangles plus larges pour bien les voir.
   Géométrie en pixels × s (1 sur la carte, u dans le PDF), centrée sur C ; d = sens où va le vent (écran). */
function barbGeom(kt, C, d, s) {
  const n = { x: -d.y, y: d.x }, L0 = 16 * s, T = { x: C.x - d.x * L0 / 2, y: C.y - d.y * L0 / 2 }, H = { x: C.x + d.x * L0 / 2, y: C.y + d.y * L0 / 2 };
  const P = (a, m) => ({ x: T.x + d.x * a + n.x * m, y: T.y + d.y * a + n.y * m });
  const lines = [[T, H]], tris = []; /* v0.35.3 (Henri) : plus de pointe de flèche, « inutile » */
  let k5 = Math.round(kt / 5), a = 0; const F50 = Math.floor(k5 / 10); k5 -= F50 * 10; const B10 = Math.floor(k5 / 2), B5 = k5 % 2;
  if (!F50 && !B10 && !B5) return { lines: [], tris, calm: true, T: C };
  for (let i = 0; i < F50; i++) { tris.push([P(a, 0), P(a + 4 * s, 0), P(a, 9 * s)]); a += 5 * s; }
  for (let i = 0; i < B10; i++) { const b = P(a, 9 * s); lines.push([P(a, 0), { x: b.x - d.x * 2.5 * s, y: b.y - d.y * 2.5 * s }]); a += 3.5 * s; }
  if (B5) { if (!F50 && !B10) a += 3.5 * s; const b = P(a, 5 * s); lines.push([P(a, 0), { x: b.x - d.x * 1.4 * s, y: b.y - d.y * 1.4 * s }]); }
  return { lines, tris, T };
}
function barbBox(g) { const pts = g.lines.flat().concat(g.tris.flat()); if (g.calm) pts.push({ x: g.T.x - 3, y: g.T.y - 3 }, { x: g.T.x + 3, y: g.T.y + 3 }); return { x0: Math.min(...pts.map(q => q.x)), y0: Math.min(...pts.map(q => q.y)), x1: Math.max(...pts.map(q => q.x)), y1: Math.max(...pts.map(q => q.y)) }; }
function barbWind(toPx) { /* sens écran du vent au sol et sa force (kt) */
  const w = groundWind(), zz = zmtOf(); if (!w || !zz) return null;
  const z = toPx(zz), r = (w.dir + 180) * Math.PI / 180, far = toPx(Calc.fromLocal(zz, { x: Math.sin(r) * 1000, y: Math.cos(r) * 1000 }));
  let d = { x: far.x - z.x, y: far.y - z.y }; const l = Math.hypot(d.x, d.y) || 1; return { z, d: { x: d.x / l, y: d.y / l }, kt: w.spd * KT };
}
/* place la barbule centrée sous l'étiquette (cx = milieu de l'étiquette, top = bas de l'étiquette + 2) */
function barbUnder(bw, s, cx, top) { const g0 = barbGeom(bw.kt, { x: 0, y: 0 }, bw.d, s), b = barbBox(g0), dx = cx - (b.x0 + b.x1) / 2, dy = top - b.y0, mv = q => ({ x: q.x + dx, y: q.y + dy });
  return { lines: g0.lines.map(l => l.map(mv)), tris: g0.tris.map(t => t.map(mv)), calm: g0.calm, T: mv(g0.T) }; }
let barbMk = null;
function drawBarb() { /* v0.35.7 (Henri) : barbule DANS le marqueur ZMT, pile sous le texte « ZMT » — elle suit l'étiquette au zoom, au pincement et au glissement ; elle peut être recouverte */
  if (barbMk) { map.removeLayer(barbMk); barbMk = null; }
  document.querySelectorAll('.barbIn').forEach(e => e.remove());
  const el = mk.zmt && mk.zmt.getElement(); if (!el) return;
  const bw = barbWind(ll => map.latLngToContainerPoint(LL(ll))); if (!bw) return;
  const lb = el.querySelector('b'); let cx = 52, top = 26; /* repli : étiquette à droite de la cible (ancre 17,17) */
  if (lb && lb.offsetWidth) { const r = lb.getBoundingClientRect(), e = el.getBoundingClientRect(); cx = (r.left + r.right) / 2 - e.left - el.clientLeft; top = r.bottom - e.top - el.clientTop + 1; }
  const g = barbUnder(bw, 1, cx, top), B = barbBox(g), x0 = B.x0 - 2, y0 = B.y0 - 2, x1 = B.x1 + 2, y1 = B.y1 + 2, f = q => `${(q.x - x0).toFixed(1)},${(q.y - y0).toFixed(1)}`;
  const body = g.lines.map(([a, b]) => `M${f(a)}L${f(b)}`).join('');
  const d = document.createElement('div'); d.className = 'barbIn';
  Object.assign(d.style, { position: 'absolute', left: `${x0.toFixed(1)}px`, top: `${y0.toFixed(1)}px`, width: `${(x1 - x0).toFixed(1)}px`, height: `${(y1 - y0).toFixed(1)}px`, pointerEvents: 'none', zIndex: '-1' });
  d.innerHTML = `<svg width="${x1 - x0}" height="${y1 - y0}" style="overflow:visible;display:block"><path d="${body}" stroke="#000" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".55"/>${g.tris.map(t => `<path d="M${t.map(f).join('L')}Z" fill="#00e5ff" stroke="#000" stroke-width=".6"/>`).join('')}<path d="${body}" stroke="#00e5ff" stroke-width="1.1" stroke-linecap="round" fill="none"/>${g.calm ? `<circle cx="${(g.T.x - x0).toFixed(1)}" cy="${(g.T.y - y0).toFixed(1)}" r="2.5" stroke="#00e5ff" stroke-width="1.1" fill="none"/>` : ''}</svg>`;
  el.appendChild(d);
}
/* v0.52.13 (Henri) : barbule du vent À LA HAUTEUR DE LARGAGE à côté du vert, perpendiculairement au vecteur (pas le long), côté opposé à la ZMT ;
   vent du champ au vert, à l'altitude de largage (sol.altRel). Carte (marqueur propre, non touchable) et PDF. */
function relWind() { if (!sol || !sol.vec || !F || !isFinite(sol.altRel)) return null; try { const w = Calc.spdDir(Calc.windAt(F, sol.vec.green.lat, sol.vec.green.lng, sol.altRel)); return isFinite(w.spd) ? w : null; } catch (e) { return null; } }
function relTemp() { if (!sol || !sol.vec || !F || !isFinite(sol.altRel)) return null; try { const T = Calc.windAt(F, sol.vec.green.lat, sol.vec.green.lng, sol.altRel).T; return isFinite(T) ? T : null; } catch (e) { return null; } }
function greenBarb(toPx, s) { /* géométrie de la barbule du vert, en px de toPx (échelle s) */
  const w = relWind(); if (!w) return null; const G = sol.vec.green, A = toPx(G), B = toPx(sol.vec.red);
  const r = (w.dir + 180) * Math.PI / 180, far = toPx(Calc.fromLocal(G, { x: Math.sin(r) * 1000, y: Math.cos(r) * 1000 })), dl = Math.hypot(far.x - A.x, far.y - A.y) || 1;
  const bw = { d: { x: (far.x - A.x) / dl, y: (far.y - A.y) / dl }, kt: w.spd * KT };
  let l = Math.hypot(B.x - A.x, B.y - A.y), ax = l > 0.5 ? { x: (B.x - A.x) / l, y: (B.y - A.y) / l } : (() => { const h = (sol.acHeading || 0) * Math.PI / 180, q = toPx(Calc.fromLocal(G, { x: Math.sin(h) * 1000, y: Math.cos(h) * 1000 })), m = Math.hypot(q.x - A.x, q.y - A.y) || 1; return { x: (q.x - A.x) / m, y: (q.y - A.y) / m }; })();
  let n = { x: -ax.y, y: ax.x }; const z = zmtOf(); if (z) { const Z = toPx(z); if ((Z.x - A.x) * n.x + (Z.y - A.y) * n.y > 0) n = { x: -n.x, y: -n.y }; }
  const gap = 24 * s, g0 = barbGeom(bw.kt, { x: 0, y: 0 }, bw.d, s), b = barbBox(g0), cx = A.x + n.x * gap, cy = A.y + n.y * gap, dx = cx - (b.x0 + b.x1) / 2, dy = cy - (b.y0 + b.y1) / 2, mv = q => ({ x: q.x + dx, y: q.y + dy });
  return { A, lines: g0.lines.map(l2 => l2.map(mv)), tris: g0.tris.map(t => t.map(mv)), calm: g0.calm, T: mv(g0.T) };
}
let gBarbMk = null;
function drawGreenBarb(on) {
  const g = on ? greenBarb(ll => map.latLngToContainerPoint(LL(ll)), 1) : null;
  if (!g) { if (gBarbMk) { map.removeLayer(gBarbMk); gBarbMk = null; } return; }
  if (!gBarbMk) gBarbMk = L.marker(LL(sol.vec.green), { interactive: false, keyboard: false, zIndexOffset: 640, icon: L.divIcon({ className: 'gbarb', iconSize: [0, 0], html: '' }) }).addTo(map);
  else gBarbMk.setLatLng(LL(sol.vec.green));
  const el = gBarbMk.getElement(); if (!el) return; el.innerHTML = '';
  const B = barbBox(g), x0 = B.x0 - 2, y0 = B.y0 - 2, x1 = B.x1 + 2, y1 = B.y1 + 2, f = q => `${(q.x - x0).toFixed(1)},${(q.y - y0).toFixed(1)}`, body = g.lines.map(([a, b]) => `M${f(a)}L${f(b)}`).join('');
  const d = document.createElement('div'); d.className = 'barbIn';
  Object.assign(d.style, { position: 'absolute', left: `${(x0 - g.A.x).toFixed(1)}px`, top: `${(y0 - g.A.y).toFixed(1)}px`, width: `${(x1 - x0).toFixed(1)}px`, height: `${(y1 - y0).toFixed(1)}px`, pointerEvents: 'none' });
  d.innerHTML = `<svg width="${x1 - x0}" height="${y1 - y0}" style="overflow:visible;display:block"><path d="${body}" stroke="#000" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".55"/>${g.tris.map(t => `<path d="M${t.map(f).join('L')}Z" fill="#00e5ff" stroke="#000" stroke-width=".6"/>`).join('')}<path d="${body}" stroke="#00e5ff" stroke-width="1.1" stroke-linecap="round" fill="none"/>${g.calm ? `<circle cx="${(g.T.x - x0).toFixed(1)}" cy="${(g.T.y - y0).toFixed(1)}" r="2.5" stroke="#00e5ff" stroke-width="1.1" fill="none"/>` : ''}</svg>`;
  el.appendChild(d);
}
const zmtIcon = L.divIcon({ className: 'tgt zmt', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span></span><b>ZMT</b>' });
const triIcon = L.divIcon({ className: 'tri', iconSize: [22, 20], iconAnchor: [11, 13], html: '<span></span>' });
const zrtCenter = P => { let a = 0, b = 0; P.forEach(q => { a += q[0]; b += q[1]; }); return { lat: a / P.length, lng: b / P.length }; };
const lbl = (ll, html, cls) => L.marker(LL(ll), { interactive: false, icon: L.divIcon({ className: cls || 'glabel', iconSize: [0, 0], html: `<span>${html}</span>` }) });
const mk = {}; // marqueurs gardés : zmt, ptu, drop, rot, et un par point (pt_<id>)
let vecHit = null;
/* v0.40.0 (Henri, 22 nov. 2026) : déplacer le vecteur = GARDER ou CHANGER la hauteur d'ouverture.
   Garder : l'ouverture reste celle prévue (temps de chute), le vecteur doit rester dans le cercle de relaxation (I.keepH).
   Changer : l'ouverture devient celle de la trace à l'endroit choisi, le cercle est recalculé pour cette hauteur, le vecteur va
   partout où le PTU reste joignable. Menu (appui long relâché) : la question est posée AVANT de toucher la carte ; glissement
   direct : le vecteur suit le doigt librement et la question est posée au lâcher (impossible pendant le geste).
   Le calcul dit où ramener le vecteur s'il est hors de portée (sol.manualFix) : plus de blocage sur l'ancien cercle. */
function manualFit() { const I = isv(); compute(); if (I.link || passInfo(I)) return; /* v0.50.0 : équipe liée, point de largage imposé par le passage ; v0.51.0 : dans un passage rien ne bouge tout seul, première équipe comprise */ for (let k = 0; k < 6 && I.manual && sol && sol.ok && sol.manualFix; k++) { I.manual = sol.manualFix; compute(); } }
async function askOpenMode() {
  $('dlgDel').classList.remove('danger');
  const r = await ask('Hauteur d\'ouverture : la GARDER (le para s\'ouvre au-dessus de la trace et rattrape aux oreilles ; les points d\'ouverture restent dans la zone de relaxation) ou la CHANGER (elle devient celle de la trace à cet endroit, la zone est recalculée) ?', undefined, 'Changer', 'Garder');
  $('dlgDel').classList.add('danger');
  return r === 'DELETE' ? 'change' : r === true ? 'keep' : null;
}
function vecMoveFn(ll) {
      if (!sol || !sol.ok) return; const I2 = isv();
      if (passMoving(I2)) { if (!vecHit.lp) vecHit.lp = ll; return linkMove(vecHit.lp, ll); } /* v0.50.0 : équipe liée → glisse sur l'axe avion (délai) ; v0.51.0 : première équipe d'un passage → tout le passage */
      if (!vecHit.off) vecHit.off = Calc.toLocal(ll, sol.vec.attach); // écart entre le doigt et le point de largage, gardé pendant tout le glissement
      if (vecHit.mode) I2.keepH = vecHit.mode === 'keep'; /* mode choisi avant (menu) */
      else I2.keepH = true; /* v0.81.0 (Henri, 22/12, choix b) : glissement direct = hauteur GARDÉE, sans question ; le cercle ne bouge pas. « Changer » : menu (appui long) ou « Appliquer » */
      I2.manual = Calc.fromLocal(ll, vecHit.off); I2.capManual = null; I2.along = null; /* v0.41.0 : déplacé hors de la trace = trace recalculée */
      const n = performance.now(); if (n - dragT > 220) { dragT = n; if (vecHit.h._lpDragging) manualFit(); draw(true); }
}
const vecEndFn = async () => {
  if (passMoving(isv())) { vecHit.off = null; vecHit.lp = null; vecHit.gl = null; vecHit.mode = null; return linkEnd(); }
  vecHit.off = null; const I = isv(), g = vecHit.gl; vecHit.gl = null; vecHit.mode = null;
  if (g) { manualFit(); draw(true);
    const r = await askOpenMode();
    if (r === null) { I.manual = g.m; I.keepH = g.k; I.capManual = g.cap; I.along = g.al; } else I.keepH = r === 'keep'; }
  moveDone();
};
function moveDone() { manualFit(); persist(); fillInputs(); redraw(); const I = isv();
  toast(sol && sol.ok ? `${sol.openLowered ? 'Ouverture à ' + fmtInt(altiAt(sol.attachOuv, sol.hOpen)) + ' m' : fmt1(sol.tFall) + ' s de chute' + (I.manual && I.keepH ? ' (hauteur d\'ouverture gardée)' : '')} · cap para ${hdg(sol.cap)}` : (sol && sol.err) || ''); }
/* ===== v0.45.0 (Henri, 23 nov. 2026) : déplacer = toujours le POINT D'OUVERTURE ; trois sortes de poignées =====
   - le vecteur (hors vert et rouge, qui le font pivoter) : le VECTEUR arrive là où on appuie, l'ouverture est recalculée (vecMoveFn) ;
   - le point OUV : le point d'ouverture arrive là où on appuie ;
   - un point OSO (ouverture OSO grise, posé OSO jaune) : l'écart entre ce point et l'endroit touché est reporté sur le point
     d'ouverture ; le point OSO est ensuite recalculé (il ne retombe pas forcément sous le doigt : accepté par Henri).
   « Déplacer » (ou glissement direct) = libre, la trace est recalculée ; « Rentrer le long de la trace » = la trace ne bouge pas
   d'un iota, le point d'ouverture glisse dessus (alongMove). Garder / Changer la hauteur d'ouverture : demandé avant (menu) ou au
   lâcher (glissement direct), comme pour le vecteur. Vert / rouge : pivoter, l'ouverture et la trace ne bougent pas. */
function noVecHandles() { keep('drop', null); keep('rot', null); keep('rotR', null); if (vecHit && handles.hasLayer(vecHit.line)) handles.removeLayer(vecHit.line); }
const osoIcon = col => L.divIcon({ className: 'osop', iconSize: [28, 28], iconAnchor: [14, 14], html: `<span style="background:${col}"></span>` });
/* v0.46.0 (Henri, 23/11) : points d'OUVERTURE, un par para (roses, sur le modèle des points OSO) = point de sortie + projection avion +
   dérive en chute et à l'ouverture (la même pour tous : même temps de chute). Celui du para sur la trace s'appelle OUV : c'est
   sol.attachOuv. Le début de la trace (sol.trace[0]) n'a plus de nom. ouvVec() = vert et rouge décalés de la même dérive : c'est ce
   segment-là que le calcul garde dans le cercle de relaxation. */
const C_OUV_END = 'rgba(255,205,235,.72)'; /* rose clair transparent : « projection du vert / du rouge après dérive sous RSE » (nom officiel, Henri 26/11) = point d'ouverture d'un para qui sortirait pile au vert ou au rouge (marges de sécurité comprises) ; PAS le premier ni le dernier para (ce sont des points roses normaux) */
function ouvShift() { return sol && sol.ok && sol.attachOuv && sol.vec ? Calc.toLocal(sol.vec.attach, sol.attachOuv) : null; }
function ouvPts() { const d = ouvShift(); return d ? sol.vec.exits.map(e => Calc.fromLocal(e, d)) : null; }
function ouvVec() { const d = ouvShift(); return d ? [Calc.fromLocal(sol.vec.green, d), Calc.fromLocal(sol.vec.red, d)] : null; }
/* ===== v0.49.0 (lot 2, Henri) : zone de recherche d'une VOILE LIBÉRÉE =====
   Une voile libérée à l'ouverture descend sans pilote en dérivant avec le vent. Faute de mesure, sa vitesse de chute est prise dans
   une fourchette réglable (Param., 4 à 10 m/s par défaut, données à 1 000 m et corrigées de la densité comme les autres vitesses).
   Elle part du point d'ouverture du para choisi (son point rose), à la hauteur d'ouverture, et descend jusqu'au sol de la ZMT.
   La zone à fouiller est la bande des points de posé entre la chute la plus rapide (le plus près) et la plus lente (le plus loin) ;
   la marge sur le vent (Param.) l'allonge aux deux bouts : vent plus faible que prévu côté rapide, plus fort côté lent. */
const C_LOST = '#4d8dff';
/* Choix du para dont on cherche la voile (zone affichée seulement) : toucher son point rose, ou son point de sortie sur le vecteur
   (v0.49.1, Henri). i = rang dans sol.vec.exits. */
function lostPick(i) { if (!current.show.lost || !sol || !sol.ok) return false; const I2 = isv(), ex = sol.vec.exits[i], pa = I2.team[ex ? ex.i : i]; if (!pa) return false;
  I2.lostId = pa.id; persist(); redraw(); toast(`Zone de recherche : voile du para ${(ex ? ex.i : i) + 1}${pa.name ? ' ' + pa.name : ''}`); return true; }
function lostDrift(P, hTop, v0, kW) { let p = { lat: P.lat, lng: P.lng }; const e0 = sol.elev0;
  for (let h = hTop; h > 1e-6;) { const h2 = Math.max(0, h - 100), W = Calc.windMean(F, p.lat, p.lng, e0 + h2, e0 + h), dt = (h - h2) / (v0 * Calc.kRho(F, p.lat, p.lng, e0 + (h + h2) / 2));
    p = Calc.fromLocal(p, { x: W.u * kW * dt, y: W.v * kW * dt }); h = h2; }
  return p; }
function lostIdx() { const I = isv(), i = I.team.findIndex(p => p.id === I.lostId); return i >= 0 ? i : (sol && sol.ok ? sol.dropIdx : 0); }
let lostMem = { k: null, v: null };
function lostZone() {
  if (!sol || !sol.ok) return null; const OP = ouvPts(); if (!OP) return null; const i = Math.min(lostIdx(), OP.length - 1), P = OP[i];
  const a = Math.max(0.5, Math.min(+prm.lostVmin || 4, +prm.lostVmax || 10)), b = Math.max(a, Math.max(+prm.lostVmin || 4, +prm.lostVmax || 10)), m = sol.margin || 0;
  const k = JSON.stringify([solKey, i, P.lat.toFixed(5), P.lng.toFixed(5), Math.round(sol.hOpen), a, b, m, wxRec && wxRec.fetched, zeroWind]); if (lostMem.k === k) return lostMem.v;
  const N = 8, line = []; for (let j = 0; j <= N; j++) line.push(lostDrift(P, sol.hOpen, b * Math.pow(a / b, j / N), 1)); /* du plus rapide au plus lent */
  const near = lostDrift(P, sol.hOpen, b, Math.max(0, 1 - m)), far = lostDrift(P, sol.hOpen, a, 1 + m), band = [near].concat(line, [far]), d = Calc.toLocal(P, far);
  const v = { i, from: P, band, near, far, vmin: a, vmax: b, dNear: Calc.dist(P, near), dFar: Calc.dist(P, far), brg: Calc.bearingOf(d) };
  lostMem = { k, v }; return v;
}
function ouvCur() { const I = isv(); return sol && sol.ok ? (I.manual && sol.ouvO ? sol.ouvO : sol.attachOuv) : null; } /* point d'ouverture du para sur la trace */
/* Poignées gardées d'un dessin à l'autre (clés préfixe + rang) ; une poignée en cours de glissement n'est pas retirée, même si son
   point n'existe plus le temps du recalcul (point haut en attente). */
function ouvHandles(pts, prefix, icon, z, kind, onTap, skip) { /* skip(i) (v0.66.0) : ce point n'est pas affiché (OUV avec la trace, les autres avec le vecteur) */
  const n = pts ? pts.length : 0;
  for (let i = 0; i < n; i++) { const key = prefix + i, isNew = !mk[key];
    if (skip && skip(i)) { if (mk[key] && !isDragging(mk[key])) { handles.removeLayer(mk[key]); delete mk[key]; } continue; }
    keep(key, pts[i], icon, z);
    mk[key]._kind = typeof kind === 'function' ? kind(i) : kind;
    if (isNew) { ouvGesture(mk[key]); mk[key].on('click', () => { if (Date.now() < suppressClickUntil) return; if (mk[key] && mk[key]._onTap && mk[key]._onTap()) return; selSet(selOuv(prefix, i)); }); } /* v0.90.0 : sinon, sélectionner */
    mk[key]._onTap = onTap ? () => onTap(i) : null; }
  Object.keys(mk).filter(k => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)) && +k.slice(prefix.length) >= n).forEach(k => { if (isDragging(mk[k])) return; handles.removeLayer(mk[k]); delete mk[k]; });
}
function ouvGesture(m) {
  let st = null, mode = null, R0 = null; const isOuv = () => m._kind === 'ouv';
  const start = () => { st = null; mode = null; const q = m.getLatLng(); R0 = { lat: q.lat, lng: q.lng }; };
  const init = () => { compute(); if (!sol || !sol.ok) return false; const I = isv(), o = ouvCur(); if (!R0) start();
    st = { R: R0, m0: I.manual ? { lat: I.manual.lat, lng: I.manual.lng } : { lat: sol.vec.attach.lat, lng: sol.vec.attach.lng }, o0: { lat: o.lat, lng: o.lng }, back: { m: I.manual, k: !!I.keepH, cap: I.capManual, al: I.along || null }, last: null }; return true; };
  const move = ll => { if (passMoving(isv())) { if (!R0) start(); return linkMove(R0, ll); } /* v0.50.0 : équipe liée ; v0.51.0 : toute équipe d'un passage */ if (!st && !init()) return; const I = isv(); st.last = ll;
    /* pendant le geste : tout est translaté de l'écart (aperçu) ; le calcul exact sur le point d'ouverture se fait au lâcher */
    I.manual = Calc.fromLocal(st.m0, Calc.toLocal(st.R, ll)); I.capManual = null; I.along = null; I.keepH = mode ? mode === 'keep' : true; /* v0.81.0 : sans menu, hauteur gardée */
    const n = performance.now(); if (n - dragT > 220) { dragT = n; if (m._lpDragging) manualFit(); draw(true); } };
  const end = async () => { if (passMoving(isv())) { st = null; mode = null; return linkEnd(); } const s = st, md = mode; st = null; mode = null; if (!s || !s.last) return; const I = isv();
    if (!md) I.keepH = true; /* v0.81.0 (Henri) : plus de question au lâcher, hauteur gardée */
    let target = Calc.fromLocal(s.o0, Calc.toLocal(s.R, s.last)); solKey = null; keepO(target);
    moveDone(); };
  m._lpMenu = () => passMoving(isv()) ? [{ label: isv().link ? '↔ Glisser le long de l\'axe avion (délai)' : '✥ Déplacer tout le passage', fn: () => LPMove.pick(isv().link ? 'Touche la carte : l\'équipe glisse d\'autant sur l\'axe avion' : 'Touche la carte : tout le passage se déplace d\'autant', ll => { start(); move(ll); end(); }) }] : [
    { label: '✥ Déplacer', fn: async () => { const md = await askOpenMode(); if (!md) return;
      LPMove.pick(isOuv() ? 'Touche la carte : le point OUV va là' : 'Touche la carte : le point d\'ouverture se décale d\'autant', ll => { start(); mode = md; move(ll); end(); }); } },
    { label: '⇢ Rentrer le long de la trace', fn: async () => { const md = await askOpenMode(); if (!md) return; const q = m.getLatLng(), R = { lat: q.lat, lng: q.lng };
      LPMove.pick(isOuv() ? 'Touche la carte : le point OUV glisse sur la trace jusqu\'en face' : 'Touche la carte : le point d\'ouverture glisse d\'autant sur la trace', ll => alongMove(m._kind, R, ll, md)); } }];
  longPressDrag(m, move, end, start);
}
/* Route complète sur laquelle « Rentrer le long de la trace » fait glisser le point d'ouverture : la trace au cap figé (I.along) ou
   au cap actuel, depuis la hauteur d'ouverture PRÉVUE (temps de chute) jusqu'au PTU. En mode Changer la trace affichée ne commence
   qu'à l'ouverture abaissée : avec la route complète, on peut aussi remonter le point d'ouverture vers le début. */
function fullRoute() {
  const I = isv(), cap = I.manual && I.along && I.along.cap != null ? +I.along.cap : sol.cap;
  try { const tr = Calc.trace(F, I.ptu, sol.elev0, Math.max(0, +I.hPtu || 0), sol.hOpenPlan, sol.weakEff, cap, sol.margin, I.sauts || null); if (tr.pts.length > 1) return { cap, T: tr.pts.slice().reverse(), L: tr.length }; } catch (e) { console.error(e); }
  return { cap: sol.cap, T: sol.trace, L: sol.length };
}
/* « Rentrer le long de la trace » : la trace ne bouge pas, le point d'ouverture glisse dessus.
   kind 'vec' : P = endroit du vecteur où on a appuyé ; le point d'ouverture se place pour que le vecteur arrive au plus près de
     l'endroit touché (la dérive en chute change avec le temps de chute : on recale, sans toucher à la trace) ;
   kind 'ouv' : le point d'ouverture arrive sur la trace, en face de l'endroit touché ;
   kind 'oso' : il glisse de la distance, le long de la trace, entre le point OSO tenu (R) et l'endroit touché. */
function alongMove(kind, R, ll, md, P) {
  compute(); if (!sol || !sol.ok) return; const I = isv(), FR = fullRoute(), T = FR.T, Lm = Math.max(0, FR.L - 1), clamp = s => Math.max(0, Math.min(Lm, s));
  const s0 = Calc.nearestOn(T, sol.attachOuv).s;
  let s = clamp(kind === 'ouv' ? ordOn(T, ll) : s0 + ordOn(T, ll) - ordOn(T, kind === 'vec' ? P : R));
  const want = kind === 'vec' ? ordOn(T, Calc.fromLocal(sol.vec.attach, Calc.toLocal(P, ll))) : null;
  const back = { m: I.manual, k: !!I.keepH, cap: I.capManual, al: I.along || null };
  I.along = alongAt(FR.cap); I.keepH = md === 'keep'; I.capManual = null; if (!I.manual) I.manual = { lat: sol.vec.attach.lat, lng: sol.vec.attach.lng };
  let ok = false;
  for (let k = 0; k < 6; k++) { const tg = Calc.pointAt(T, s), r = keepOuvSolve(calcInput(I), +I.fl, { lat: tg.lat, lng: tg.lng }, elev0());
    if (!(r.s && r.s.ok)) break; I.manual = r.m; ok = true;
    if (want == null) break; const e = want - ordOn(T, r.s.vec.attach); if (Math.abs(e) < 5) break; const s2 = clamp(s + e); if (Math.abs(s2 - s) < 1) break; s = s2; }
  if (!ok) { I.manual = back.m; I.keepH = back.k; I.capManual = back.cap; I.along = back.al; solKey = null; compute(); toast('Impossible de rentrer le point d\'ouverture jusque-là'); return; }
  solKey = null; moveDone();
}
/* Pointillés d'approche (avant le vert) et de dégagement (après le rouge) : segments dans l'axe du vecteur, pointe de flèche dans le sens du vol.
   v0.51.2 (Henri, 24/11) : approche et dégagement appartiennent à l'AVION, pas à une équipe : valeurs portées par la première équipe du
   passage (apprOf). Passage à plusieurs équipes : approche avant le vert de l'équipe 1, pointillé SANS flèche du rouge de chaque équipe
   au vert de la suivante, dégagement après le rouge de la dernière ; le même dessin quelle que soit l'équipe affichée. */
function apprOf(X) { const L = passLead(X || isv()) || X || isv(); return { A: Math.max(0, +L.apprNm || 0) * 1852, E: Math.max(0, +L.exitNm || 0) * 1852 }; }
function passVecs(own, others) { /* vecteurs du passage dans l'ordre de sortie : [{ green, red }] */
  const me = isv(), P = passInfo(me); if (!P) return own && own.vec ? [{ green: own.vec.green, red: own.vec.red, h: own.vec.heading }] : [];
  const by = {}; (others || []).forEach(o => { if (o.sol && o.sol.vec) by[o.I.id] = o.sol; }); if (own && own.vec) by[me.id] = own;
  return P.teams.map(X => by[X.id]).filter(Boolean).map(s => ({ green: s.vec.green, red: s.vec.red, h: s.vec.heading })); }
function apprSegsOf(V, A, E, gap) { if (!V.length) return []; const h = V[0].h, a = Calc.unit(h), mv = (p, d) => Calc.fromLocal(p, { x: a.x * d, y: a.y * d }), out = [], g = V[0].green, r = V[V.length - 1].red;
  if (A > 2 * gap) out.push({ line: [mv(g, -A), mv(g, -gap)], tip: mv(g, -A), dir: h }); /* v0.51.3 (Henri) : flèche au DÉBUT de l'approche, comme un empennage */
  const g2 = gap / 2; /* entre deux équipes : écart réduit, pour que le pointillé reste visible en vue d'ensemble */
  for (let k = 1; k < V.length; k++) { const p = V[k - 1].red, q = V[k].green, d = Calc.dist(p, q); if (d > 2 * g2) { const u = Calc.toLocal(p, q); out.push({ line: [Calc.fromLocal(p, { x: u.x * g2 / d, y: u.y * g2 / d }), Calc.fromLocal(p, { x: u.x * (1 - g2 / d), y: u.y * (1 - g2 / d) })], tip: null, dir: h }); } }
  if (E > 2 * gap) out.push({ line: [mv(r, gap), mv(r, E)], tip: mv(r, E), dir: h });
  return out; }
function apprSegs(gap, others) {
  if (!sol || !sol.vec || !(sol.ok || sol.pend)) return null; const V = passVecs(sol, others || passOthers(true)); if (!V.length) return null; const { A, E } = apprOf(), gp = gap == null ? 12 * mPerPx(V[0].green) : gap;
  return apprSegsOf(V, A, E, gp);
}
function arrowHead(tip, dir, size) { const p = k => { const u = Calc.unit(dir + k); return Calc.fromLocal(tip, { x: u.x * size, y: u.y * size }); }; return [p(152), tip, p(208)]; }
function drawAppr() { if (!current.show.appr) return; const A = apprSegs(); if (A) A.forEach(sg => { const o = { interactive: false, lineCap: 'butt' };
    L.polyline(sg.line.map(LL), Object.assign({ color: '#000', weight: 4.6, opacity: .5, dashArray: '9 8' }, o)).addTo(fig); L.polyline(sg.line.map(LL), Object.assign({ color: '#fff', weight: 2.2, dashArray: '9 8' }, o)).addTo(fig);
    if (!sg.tip) return; const hd = arrowHead(sg.tip, sg.dir, 13 * mPerPx(sg.tip)).map(LL); L.polyline(hd, { color: '#000', weight: 5, opacity: .5, interactive: false }).addTo(fig); L.polyline(hd, { color: '#fff', weight: 2.6, interactive: false }).addTo(fig); }); }
/* Zone de sécurité, pour l'affichage : le rectangle du vecteur (avec ses marges) balayé le long de la dérive d'un para qui chute sans
   ouvrir (secPath). Entre deux positions, le rectangle balaie l'enveloppe convexe des deux : la zone est la réunion de ces
   enveloppes (dessinée d'un seul tenant, remplissage « nonzero »). Même géométrie que la recherche du point haut (secGrid). */
const secPolyMem = { k: null, v: null };
function secPolys() {
  if (!sol || !sol.ok) return []; const I = isv(), key = solKey + '|' + altiKey(); if (secPolyMem.k === key) return secPolyMem.v;
  const a = Calc.unit(sol.vec.heading), r = { x: a.y, y: -a.x }, L = sol.vec.length, sl = Math.max(0, +I.secLong || 0), sw = Math.max(0, +I.secLat || 0);
  const raw = secPath().map(p => ({ s: p.x * a.x + p.y * a.y, w: p.x * r.x + p.y * r.y })), path = [raw[0]];
  for (let i = 1; i < raw.length; i++) { const A = path[path.length - 1], B = raw[i]; if (i === raw.length - 1 || Math.hypot(B.s - A.s, B.w - A.w) >= 150) path.push(B); }
  const rect = p => [[p.s - sl, p.w - sw], [p.s + L + sl, p.w - sw], [p.s + L + sl, p.w + sw], [p.s - sl, p.w + sw]];
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const hull = P => { P = P.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); const lo = [], up = [];
    for (const p of P) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of P.slice().reverse()) { while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const o = sol.vec.green, toLL = q => Calc.fromLocal(o, { x: a.x * q[0] + r.x * q[1], y: a.y * q[0] + r.y * q[1] }), v = [];
  if (path.length === 1) v.push(rect(path[0]).map(toLL)); else for (let i = 1; i < path.length; i++) v.push(hull(rect(path[i - 1]).concat(rect(path[i]))).map(toLL));
  secPolyMem.k = key; secPolyMem.v = v; return v;
}
function vecHitLine(V, I) {
  const pts = [LL(V.green), LL(V.red)];
  if (!vecHit) {
    const line = L.polyline(pts, { color: '#fff', weight: 30, opacity: 0, interactive: true, bubblingMouseEvents: true }).addTo(handles);
    /* v0.49.1 (Henri) : zone de recherche d'une voile libérée affichée → toucher le point de sortie d'un para sur le vecteur le choisit */
    line.on('click', ev => { if (!current.show.lost || !sol || !sol.ok || Date.now() < suppressClickUntil) return; const c = map.latLngToContainerPoint(ev.latlng); let best = -1, bd = 22;
      sol.vec.exits.forEach((x, k) => { const d = map.latLngToContainerPoint(LL(x)).distanceTo(c); if (d < bd) { bd = d; best = k; } });
      if (best >= 0 && lostPick(best)) { ev._lost = 1; L.DomEvent.stop(ev); } });
    line.on('click', ev => { if (Date.now() < suppressClickUntil || placing || ev._lost) return; L.DomEvent.stop(ev); selSet(selVec()); }); /* v0.90.0 : toucher le vecteur = le sélectionner */
    vecHit = { line, h: { _lpDragging: false, getElement: () => line._path, setLatLng: () => {} }, el: null, off: null };
  } else if (!vecHit.h._lpDragging) vecHit.line.setLatLngs(pts);
  if (!handles.hasLayer(vecHit.line)) vecHit.line.addTo(handles);
  /* Leaflet recrée l'élément <path> quand le trait revient sur la carte : rebrancher l'appui long sur le nouvel élément
     (piège connu, voir Setup PSV / vecteur-largage : jamais de simple booléen « déjà branché ») */
  if (vecHit.line._path && vecHit.el !== vecHit.line._path) {
    vecHit.el = vecHit.line._path;
    /* v0.26.0 (Henri) : appui long relâché sur le vecteur → « Déplacer » (toucher la carte : le vecteur va là) ou « Rentrer »
       (le vecteur glisse le long de l'axe de la trace jusqu'au point le plus proche de l'endroit touché : la trace ne change pas de cap) */
    vecHit.h._lpMenu = P => passMoving(isv()) ? [{ label: isv().link ? '↔ Glisser le long de l\'axe avion (délai)' : '✥ Déplacer tout le passage', fn: () => LPMove.pick(isv().link ? 'Touche la carte : le vecteur glisse sur l\'axe avion jusqu\'en face' : 'Touche la carte : tout le passage se déplace d\'autant', ll => LPMove.replay(vecHit.h, P, ll, vecMoveFn, vecEndFn, () => { vecHit.off = null; vecHit.lp = null; })) }] : [
      { label: '✥ Déplacer', fn: async () => { const md = await askOpenMode(); if (!md) return;
        LPMove.pick('Touche la carte : le vecteur va là', ll => LPMove.replay(vecHit.h, P, ll, vecMoveFn, vecEndFn, () => { vecHit.off = null; vecHit.gl = null; vecHit.mode = md; })); } },
      { label: '⇢ Rentrer le long de la trace', fn: async () => { const md = await askOpenMode(); if (!md) return;
        /* v0.45.0 : alongMove — la trace ne bouge pas, le point d'ouverture glisse dessus (route complète : on peut aussi remonter) ; en
           mode Changer, la dérive en chute grandit avec le temps de chute : le point d'ouverture est recalé pour que le vecteur
           arrive au plus près de l'endroit touché (avant : jusqu'à quelques centaines de mètres d'écart) */
        LPMove.pick('Touche la carte : le vecteur glisse le long de la trace jusque-là', ll => { vecHit.off = null; vecHit.gl = null; vecHit.mode = null; alongMove('vec', null, ll, md, P); }); } }];
    longPressDrag(vecHit.h, vecMoveFn, vecEndFn, () => { vecHit.off = null; });
  }
}
function keep(key, ll, icon, z, onMove, onEnd, onClick) {
  let m = mk[key];
  if (!ll) { if (m) { handles.removeLayer(m); delete mk[key]; } return null; }
  if (!m) {
    m = mk[key] = L.marker(LL(ll), { draggable: false, icon, zIndexOffset: z || 0 }).addTo(handles);
    if (onMove) longPressDrag(m, onMove, onEnd || (() => {}));
    if (onClick) m.on('click', () => { if (Date.now() < suppressClickUntil) return; onClick(); });
  } else { if (isDragging(m)) return m; /* v0.94.40 : point tenu au doigt : ni place ni icône (setIcon remplace l'élément touché, le doigt perd le point) ; l'icône est mise à jour au dessin qui suit le lâcher */
    m.setLatLng(LL(ll)); if (icon && m._icoKey !== icon.options.html + icon.options.className) m.setIcon(icon); }
  m._icoKey = icon.options.html + icon.options.className;
  return m;
}
/* Le vecteur déplacé à la main est retenu dans le cercle de relaxation (zone avec marge). */
function clampToCircle(ll) { if (!sol || !sol.ok) return ll; const z = sol.zone || sol.circle, q = Calc.toLocal(z.c, ll), d = Math.hypot(q.x, q.y), R = Math.max(0, z.R - 20); return d <= R ? ll : Calc.fromLocal(z.c, { x: q.x * R / d, y: q.y * R / d }); }
let dragT = 0;
let rotO; /* v0.41.0 : ouverture à garder pendant qu'on fait pivoter le vecteur (undefined = pas de rotation en cours) */
function rotRecalc() { const n = performance.now(); if (n - dragT > 220) { dragT = n; if (rotO) keepO(rotO); draw(true); } }
function dragRecalc() { const n = performance.now(); if (n - dragT > 220) { dragT = n; draw(true); } }
/* Nom affiché d'un point = nom donné + numéro (si homonymes) + écart de hauteur avec la ZMT (P12 / N18, zones alternatives).
   v0.15.0 (Henri) : points de même nom ET même écart de hauteur numérotés 1, 2, 3… collés au nom (sans zéro), dans l'ordre
   de la trace (du vecteur de largage vers la ZMT) — « PONT1 », « ALT2 P12 » ; un point seul garde son nom tel quel. */
function ptSuffix(pt) {
  const I = isv();
  if (pt.kind === 'alt') { if (typeof pt.elev !== 'number' || (zmtElev() == null && typeof I.ptuElev !== 'number' && !wxRec)) return ''; const d = Math.round(altiAt(pt, pt.elev - elev0())); /* v0.69.0 : ce que lira l'Alpha une fois posé là */ return `${d >= 0 ? 'P' : 'N'}${Math.abs(d)}`; }
  /* v0.20.0 (Henri) : sommet S créé depuis la coupe : hauteur de la trace au-dessus du terrain à cet endroit.
     v0.21.0 : plus de point P séparé, c'est le point précédent de la trace qui prend « -MINIxxxx » (traceMini) */
  if (pt.kind === 'zd') return pt.role === 'deb' ? 'DEB' : 'FIN'; /* v0.27.0 : ZD-DEB / ZD-FIN (ZD1-DEB… si plusieurs zones) */
  if (pt.auto === 'S') {
    if (typeof pt.elev !== 'number') { if (!ptElevAsked.has(pt.id)) { ptElevAsked.add(pt.id); pointElev(pt); } return ''; }
    /* v0.74.0 (Henri) : plus la hauteur de la trace au-dessus du sommet, mais ce que lirait l'Alpha au sommet (P/N comme les zones de posé) */
    if (zmtElev() == null && typeof I.ptuElev !== 'number' && !wxRec) return ''; const d = Math.round(altiAt(pt, pt.elev - elev0())); return `${d >= 0 ? 'P' : 'N'}${Math.abs(d)}`;
  }
  return '';
}
/* marge au-dessus d'un sommet (m) : 300 m donnés par Henri le 21 nov. 2026, réglable dans Param. depuis v0.24.0 */
/* v0.21.0 (Henri) : pour chaque sommet S, le point de la trace juste avant (côté OUV) est renommé « <hauteur>-MINI<hauteur alti mini> » :
   hauteur alti (altimètre calé sur le sol de la ZMT) minimale en passant ce point pour passer S avec 300 m de marge
   = altitude du sommet + 300 − sol ZMT + descente prévue de la trace entre ce point et S. Plusieurs sommets → la plus grande valeur.
   Recalculé à chaque fois (la trace bouge avec le vent, le PTU…), rien n'est stocké. */
function sumVertex(T, S) { const n = Calc.nearestOn(T, S); let k = n.seg - 1; if (n.f < 1e-3 && k > 0) k--; k = Math.max(0, k - (S.back || 0)); while (k > 0 && T[k].saut) k--; /* v0.72.0 : jamais sur un point SAUT (le point d'alerte garde un nom de point de passage) */ return { k, h: n.h }; }
/* v0.72.0 : hauteur des marches (SAUT) entre le point k de la trace et l'abscisse du tronçon seg : ce n'est pas de la descente à la finesse, on la retire des -MINI */
function sautDrop(T, k, seg) { let d = 0; for (let j = k; j + 1 <= seg - 1; j++) if (T[j].saut === 2 && T[j + 1].saut === 1) d += T[j].h - T[j + 1].h; return d; } /* v0.25.0 : S.back = nombre de points remontés vers l'OUV */
/* v0.25.0 (Henri) : appui sur un point de passage -MINI de la carte → proposer de basculer le MINI sur le point de la trace d'avant
   (il reprend son nom d'origine ; le précédent prend -MINI recalculé pour sa propre hauteur). Répétable jusqu'à l'OUV. */
async function miniBack(i) { /* v0.35.5 (Henri) : on peut aussi rebasculer vers l'avant (vers le sommet), jusqu'au point de départ */
  if (!sol || !sol.ok) return; const T = sol.trace, M = traceMini(), S = M.lead[i] || M.src[i] || []; /* v0.73.0 : Reculer / Avancer agit sur ce qui fixe la place du point (un point qui en a absorbé un autre les protège tous) */
  if (!S.length) return;
  const canBack = i > 0, canFwd = S.some(q => (q.back || 0) > 0);
  if (!canBack && !canFwd) { toast('C\'est déjà le point d\'ouverture : impossible de remonter plus loin'); return; }
  $('dlgDel').classList.remove('danger'); /* « Avancer » n'est pas une suppression : bouton neutre */
  const pr = ask(`Point d'alerte ${fmtInt(pha(T[i]))}-MINI${M[i]}.${canBack ? ` Reculer : la hauteur mini passe sur le point d'avant (${fmtInt(pha(T[i - 1]))}).` : ' (Déjà au début de la trace.)'}${canFwd ? ` Avancer : elle revient sur le point suivant (${fmtInt(pha(T[i + 1]))}).` : ''}`, undefined, canBack ? '◀ Reculer d\'un point' : null, 'Avancer d\'un point ▶'); /* v0.35.6 (Henri) : Reculer à gauche, Avancer à droite ; v0.51.2 (Henri) : Reculer TOUJOURS à gauche, même quand on ne peut pas encore avancer */
  if (!canFwd) $('dlgOk').classList.add('hidden'); const r = await pr; $('dlgOk').classList.remove('hidden');
  $('dlgDel').classList.add('danger');
  const back = () => S.forEach(q => { q.back = (q.back || 0) + 1; }), fwd = () => S.forEach(q => { if ((q.back || 0) > 0) q.back--; });
  if (r === 'DELETE') back(); else if (r === true && canFwd) fwd();
  else return;
  persist(); redraw();
}
/* v0.27.0 (Henri) : zones délicates = deux points sur la trace (ZD-DEB, ZD-FIN). Le point de la trace avant le début prend
   « -MINI » = hauteur alti mini pour arriver à la fin de la zone avec la marge (même calcul qu'un sommet, avec l'altitude du terrain
   à la fin). Un sommet S situé dans la zone utilise le point d'alerte de la zone : le nom affiche la plus grande des deux valeurs.
   Bascule vers l'arrière comme pour les sommets (deb.back). */
const C_ZD = '#b388ff'; /* violet : distinct de l'orange « à revérifier » et du rose de la trace */
function traceSlice(T, s0, s1) { /* morceau de la trace entre les abscisses s0 et s1 (m) */
  const out = [Calc.pointAt(T, s0)]; let acc = 0;
  for (let i = 1; i < T.length; i++) { const a = Calc.toLocal(T[i - 1], T[i]); acc += Math.hypot(a.x, a.y); if (acc > s0 && acc < s1) out.push(T[i]); }
  out.push(Calc.pointAt(T, s1)); return out;
}
function zdSpans() { if (!sol || !sol.ok) return []; const T = sol.trace; return zdPairs().map(z => { const a = Calc.nearestOn(T, z.d).s, b = Calc.nearestOn(T, z.f).s; return { s0: Math.min(a, b), s1: Math.max(a, b), zid: z.d.zid, stale: sStale(z.d) || sStale(z.f) }; }); }
function zdPairs() { const P = isv().points; return P.filter(q => q.kind === 'zd' && q.role === 'deb').map(d => ({ d, f: P.find(q => q.kind === 'zd' && q.role === 'fin' && q.zid === d.zid) })).filter(z => z.f); }
/* v0.69.0 (Henri, 09/12/2026) : tout ce que le para lit ou compare à son ALPHA est en LECTURE ALTIMÈTRE. L'Alpha (modèle de l'altimètre
   du para) est calé sur le QFE de la ZMT ; il lit une pression convertie en atmosphère standard, pas une hauteur vraie. Sur des dizaines
   de km, pression au sol différente et air plus froid ou plus chaud que l'atmosphère standard → écart (dangereux quand l'air est froid :
   l'altimètre affiche plus que la hauteur vraie). Le calcul (trace, relief, marges) reste en hauteurs VRAIES ; seules les valeurs
   affichées et annoncées au para sont converties. Points de passage : placés là où l'Alpha lit 500, 1 000… (Calc.trace, champ ha).
   PIÈGE : ne jamais afficher p.h d'un point de la trace (hauteur vraie, non ronde) : pha(p). */
function alphaRef() { const I = isv(), r = (I && I.ptu) || zmtOf(I); return r ? Calc.pOfZ(F, r.lat, r.lng, elev0()) : null; }
function altiAt(pt, h) { const pr = alphaRef(); pt = pt || (sol && sol.ok && sol.trace[0]) || null; return pr == null || !pt ? h : Calc.altInd(F, pt, elev0() + h, pr); } /* hauteur vraie au-dessus du sol de la ZMT → lecture de l'Alpha */
const pha = p => (!p ? 0 : p.ha != null ? p.ha : p.h);
function cdoA(s) { return s.hCmdA != null ? s.hCmdA : Math.ceil(altiAt(s.attachOuv || (s.trace && s.trace[0]) || isv().ptu, s.hCmd) / 100 - 1e-6) * 100; }
/* v0.73.0 (Henri, 10/12/2026) : un point d'alerte qui, en reculant, rejoint ou dépasse un autre point d'alerte le fait DISPARAÎTRE : il
   n'en reste qu'un, dont la hauteur mini couvre tout ce qu'il protège (sommets et fins de zones délicates). Raison : on ne recule au-delà
   d'un sommet que faute de zone de posé avant le suivant ; le point intermédiaire n'aurait plus d'usage. Chaque « cible » (fin de zone
   délicate, sommet hors zone, sommet dans une zone = rattaché au point de la zone) a son point k (sumVertex) ; en les prenant de l'amont
   vers l'aval, une cible dont le point est entre le point d'un groupe et la cible la plus lointaine de ce groupe rejoint le groupe.
   Valeur du groupe = la plus grande hauteur exigée, CALCULÉE AU POINT DU GROUPE (descente prévue jusqu'à chaque cible).
   out.src[k] = tout ce que le point protège ; out.lead[k] = ce qui fixe sa place (Reculer / Avancer agit sur eux seuls) ;
   out.kOf = id d'un sommet ou du début d'une zone → point d'alerte. */
/* v0.94.24 (Henri, 26/12) : un point d'alerte peut être DANS une zone délicate (ou avant un sommet) qui précède sa propre cible : on décide
   encore dans ZD1 d'aller se poser sur la zone alternative suivante, hors de ZD1. Il ne rejoint donc le groupe d'avant que s'il est sur le
   même point, ou si sa cible est avant la cible la plus lointaine du groupe (cible « emboîtée », cas de la v0.73.0). Avant : il rejoignait
   le groupe dès que son point tombait avant la fin du groupe, et disparaissait (ex. ZD2 reculé de 4000 à 4500, dans ZD1). Même règle dans
   sumChoose. NE PAS revenir à « point avant la cible la plus lointaine du groupe » seul. */
function traceMini() {
  const out = []; out.stale = []; out.src = []; out.lead = []; out.kOf = new Map(); if (!sol || !sol.ok || sol.trace.length < 2) return out;
  const T = sol.trace, mg = +prm.sumMargin || 0, e0 = elev0(), cum = [0]; for (let i = 1; i < T.length; i++) cum.push(cum[i - 1] + Calc.dist(T[i - 1], T[i]));
  const Z = zdPairs().map(z => { const nd = Calc.nearestOn(T, z.d), nf = Calc.nearestOn(T, z.f), k = sumVertex(T, nd.s <= nf.s ? z.d : z.f).k;
    return { z, s0: Math.min(nd.s, nf.s), s1: Math.max(nd.s, nf.s), k, deb: nd.s <= nf.s ? z.d : z.f, fin: nd.s <= nf.s ? z.f : z.d, hf: nd.s <= nf.s ? nf.h : nd.h, segf: nd.s <= nf.s ? nf.seg : nd.seg }; });
  const items = [];
  Z.forEach(Q => { if (typeof Q.fin.elev === 'number') items.push({ k: Q.k, sT: Q.s1, need: k => Math.ceil(Q.fin.elev + mg - e0 + (T[k].h - Q.hf) - sautDrop(T, k, Q.segf)), stale: sStale(Q.deb) || sStale(Q.fin), src: Q.deb }); });
  isv().points.forEach(S => { if (S.auto !== 'S' || typeof S.elev !== 'number') return;
    const n = Calc.nearestOn(T, S), Q = Z.find(q => n.s >= q.s0 - 1 && n.s <= q.s1 + 1), k = Q ? Q.k : sumVertex(T, S).k;
    items.push({ k, sT: n.s, need: kk => Math.ceil(S.elev + mg - e0 + (T[kk].h - n.h) - sautDrop(T, kk, n.seg)), stale: sStale(S), src: Q ? Q.deb : S, sid: S.id }); });
  items.sort((u, v) => u.k - v.k || u.sT - v.sT);
  const G = []; items.forEach(it => { const g = G[G.length - 1]; if (g && it.k >= g.k && (it.k === g.k || (cum[it.k] < g.reach - 1e-6 && it.sT <= g.reach + 1e-6))) { g.items.push(it); g.reach = Math.max(g.reach, it.sT); } else G.push({ k: it.k, reach: it.sT, items: [it] }); });
  G.forEach(g => { const k = g.k; out[k] = Math.max(...g.items.map(it => it.need(k)));
    if (g.items.some(it => it.stale)) out.stale[k] = true;
    out.src[k] = [...new Set(g.items.map(it => it.src))]; out.lead[k] = [...new Set(g.items.filter(it => it.k === k).map(it => it.src))];
    g.items.forEach(it => { out.kOf.set(it.src.id, k); if (it.sid) out.kOf.set(it.sid, k); }); });
  out.forEach((m, k) => { if (m != null) out[k] = Math.ceil(altiAt(T[k], m)); }); /* v0.69.0 : hauteur vraie exigée → lecture de l'Alpha au point */
  return out;
}
/* ===== v0.72.0 (Henri, 10/12/2026) : CONTRÔLE DU RELIEF SOUS LA TRACE =====
   Automatise ce qu'on faisait à la main « en tâtonnant » : dès que la trace existe et à chaque recalcul, l'appli vérifie qu'elle reste
   au-dessus du TERRAIN avec la marge des sommets (prm.sumMargin, 300 m ; pas de nouveau réglage, décision d'Henri), sans qu'il faille
   poser un sommet. Contrôle du point OUV (ouverture du para sur la trace) au dernier point de passage avant le PTU (point 500 ; plus bas
   la trace est à peine plus haute que la marge, tout déclencherait l'alerte).
   COULOIR de chaque côté de la trace (relCorr) : à OUV, le plus long des deux côtés du vecteur autour du para sur la trace (le vecteur
   projeté par la dérive sous RSE coupe la trace en OUV) + la marge avant / arrière de la zone de recherche du point O (I.secLong) ;
   réduction linéaire jusqu'au départ de la ZPN (I.zx.zpn.h, sinon prm.zpnH) où il vaut 2 × l'écart de la ZPN (aussi sans ZPN prévue) ;
   puis réduction comme s'il allait à zéro au PTU. La recherche du point le plus haut à la pose d'un sommet prend la même largeur.
   Calcul (reliefOf) : une station tous les « pas » le long de la trace, le terrain le plus haut en travers sur la largeur du couloir ;
   pas = ce qu'il faut pour rester sous REL_MAX altitudes lues (50 m au mieux). Asynchrone (lecture des altitudes), relancé 0,45 s après
   le dernier recalcul ; résultat gardé en mémoire seulement (relief), valable tant que relKey() ne change pas. Sans carte des altitudes :
   « relief non contrôlé » (rien ne bloque).
   DÉFAUT : portions (stations en défaut voisines) en orange sur la carte, la coupe et la carte du PDF, triangle orange sur le terrain le
   plus haut du couloir de chaque portion, ce qui manque au pire endroit ; bandeau #relWarn ; 1re ligne du Briefing ; l'étape Vecteur ne se
   valide pas (need). CORRIGER (relFix) : à la main, ou trois boutons — remonter la trace (marche d'escalier, point SAUT-n), monter le PTU,
   changer de cap para par caps ronds de 10°. Rien ne change sans appui.
   PIÈGES : (a) relief est lu par draw() dès le chargement → var, pas let ; (b) ne jamais comparer une trace à un ancien résultat : relNow()
   rend null tant que le contrôle de la trace affichée n'est pas fini ; (c) reliefOff (tests seulement) coupe tout. */
var relief = null, reliefT = 0, reliefSeq = 0, reliefOff = false;
var relKeyMem = { s: null, x: '', k: '' }, relPend = false;
const C_REL = '#ff8c00', REL_MAX = 24000;
const relIcon = L.divIcon({ className: 'tri trio', iconSize: [22, 20], iconAnchor: [11, 13], html: '<span></span>' });
const sautName = p => `MARCHE-${Math.round(p.dA)}`; /* v0.94.37 (Henri) : « MARCHE », pas « SAUT » (le saut, c'est la sortie de l'avion : confusion) */
/* consigne du point SAUT : ce qu'il y a à perdre, sur la distance qui reste jusqu'au PTU le long de la trace (choix de Claude pour « sur n km ») */
function sautRule(p) { const T = sol.trace; let i = T.indexOf(p), d = 0; if (i < 0) i = T.findIndex(q => q.saut === 1 && q.ha === p.ha); for (let k = Math.max(1, i + 1); k < T.length; k++) d += Calc.dist(T[k - 1], T[k]);
  return `${fmtInt(p.dA)} m à perdre sur ${d >= 9950 ? Math.round(d / 1000) : fmt1(d / 1000)} km`; }
function relCorr(S, I) {
  if (!S || !S.ok || !S.trace || S.trace.length < 2 || !S.vec) return null;
  const T = S.trace, n = T.length - 1, cum = [0], dir = [];
  for (let i = 1; i <= n; i++) { const d = Calc.toLocal(T[i - 1], T[i]), L0 = Math.hypot(d.x, d.y); cum.push(cum[i - 1] + L0); dir.push(L0 > 0.01 ? { x: d.x / L0, y: d.y / L0 } : null); }
  const d0 = dir.find(Boolean); if (!d0) return null; for (let i = 0; i < n; i++) if (!dir[i]) dir[i] = (i && dir[i - 1]) || d0;
  const tot = cum[n], sO = S.attachOuv ? Math.max(0, Math.min(tot, Calc.nearestOn(T, S.attachOuv).s)) : 0, sE = cum[n - 1];
  const att = S.vec.attach || S.vec.green, W0 = Math.max(Calc.dist(att, S.vec.green), Calc.dist(att, S.vec.red)) + Math.max(0, +I.secLong || 0);
  const zp = I.zx && I.zx.zpn, zH = zp ? +zp.h : (+prm.zpnH || 1500), WZ = 2 * (zp ? +zp.off : (+prm.zpnOff || 400));
  let sZ = null; for (let i = 1; i <= n && sZ == null; i++) { const a = pha(T[i - 1]), b = pha(T[i]); if (a >= zH && b <= zH && a > b) sZ = cum[i - 1] + (cum[i] - cum[i - 1]) * (a - zH) / (a - b); }
  const two = sZ != null && sZ > sO + 1 && sZ < tot - 1;
  const w = s => Math.max(0, s <= sO ? W0 : two ? (s <= sZ ? W0 + (WZ - W0) * (s - sO) / (sZ - sO) : WZ * (tot - s) / (tot - sZ)) : W0 * (tot - s) / Math.max(1, tot - sO));
  const at = s => { s = Math.max(0, Math.min(tot, s)); let i = 1; while (i < n && (cum[i] < s || cum[i] - cum[i - 1] < 0.01)) i++; const L0 = cum[i] - cum[i - 1], f = L0 > 0 ? Math.max(0, Math.min(1, (s - cum[i - 1]) / L0)) : 0, a = T[i - 1], b = T[i];
    return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, h: a.h + (b.h - a.h) * f, ha: pha(a) + (pha(b) - pha(a)) * f, s, u: dir[i - 1] }; };
  return { T, cum, tot, sO, sE, W0, WZ, sZ, w, at };
}
function relKey() {
  if (!sol || !sol.ok || !sol.trace || sol.trace.length < 2 || !sol.vec) return '';
  const I = isv(), zp = I.zx && I.zx.zpn; let dem = ''; try { dem = (ZF.MEM.demList || []).length + '/' + (ZF.netOk('alt') ? 1 : 0); } catch (e) {}
  const x = [prm.sumMargin, I.secLong, zp ? zp.h + '/' + zp.off : 'd' + prm.zpnH + '/' + prm.zpnOff, dem, sol.elev0].join('|');
  if (relKeyMem.s === sol && relKeyMem.x === x) return relKeyMem.k;
  const r = p => p ? p.lat.toFixed(5) + ',' + p.lng.toFixed(5) : '';
  relKeyMem.s = sol; relKeyMem.x = x; relKeyMem.k = x + '|' + sol.trace.map(p => r(p) + ',' + Math.round(p.h)).join(';') + '|' + [sol.attachOuv, sol.vec.attach, sol.vec.green, sol.vec.red].map(r).join('|');
  return relKeyMem.k;
}
function relNow() { return !reliefOff && relief && relief.key === relKey() ? relief : null; }
/* v0.82.0 (Henri, 22/12) : file dont une ouverture sort de la zone de relaxation → alerte rouge (bandeau sans croix, anneaux rouges,
   étape Vecteur bloquée, ligne dans Prépa ISV, Briefing et PDF). Avant : un simple avertissement jaune qu'on pouvait fermer. */
function outBad() { return !!(sol && sol.ok && sol.outIdx && sol.outIdx.length); }
function outTxt() { const n = isv().team.length, nm = i => (i === 0 ? 'le vert' : i === n - 1 ? 'le rouge' : 'le ' + pName(i)), L = sol.outIdx.map(nm);
  return `Ouvertures hors de la zone de relaxation : ${L.length > 1 ? L.slice(0, -1).join(', ') + ' et ' + L[L.length - 1] : L[0]} (jusqu'à ${fmtInt(Math.ceil(sol.outMax / 10) * 10)} m dehors). Tous les paras doivent s'ouvrir dans la zone : déplace ou tourne le vecteur, change le para sur la trace, ou Ajuster › Trace couverte.`; }
function relBad() { const r = relNow(); return !!(r && r.ok && r.parts.length); }
async function reliefOf(S, I, maxPts) {
  const C = relCorr(S, I); if (!C) return null;
  const mg = +prm.sumMargin || 0, e0 = S.elev0, base = { ok: true, parts: [], stn: [], miss: 0, step: 0, n: 0, unk: 0, tot: C.tot, sO: C.sO, sE: C.sE, mg };
  if (!(C.sE > C.sO + 1)) return base;
  let area = 0; { const N = 200, ds = (C.sE - C.sO) / N; for (let k = 0; k < N; k++) area += 2 * C.w(C.sO + (k + 0.5) * ds) * ds; }
  const st = Math.max(50, Math.min(400, Math.sqrt(area / (maxPts || REL_MAX)))), Q = [], pts = [];
  for (let s = C.sO, g = 0; g < 5000; g++, s += st) { const last = s >= C.sE - 1; if (last) s = C.sE;
    const p = C.at(s), w = C.w(s), nx = p.u.y, ny = -p.u.x, i0 = pts.length, m = Math.floor(w / st + 1e-9);
    for (let k = -m; k <= m; k++) pts.push(k ? Calc.fromLocal(p, { x: nx * k * st, y: ny * k * st }) : { lat: p.lat, lng: p.lng });
    if (w - m * st > st / 4) [-1, 1].forEach(sg => pts.push(Calc.fromLocal(p, { x: nx * sg * w, y: ny * sg * w }))); /* bords du couloir */
    Q.push({ s, h: p.h, i0, n: pts.length - i0, lat: p.lat, lng: p.lng }); if (last) break; }
  let el; try { el = await elevTiles(pts); } catch (e) { return { ok: false, err: 'alt' }; }
  let unk = 0;
  Q.forEach(q => { let b = -1; for (let j = q.i0; j < q.i0 + q.n; j++) { const v = el[j]; if (typeof v === 'number' && !isNaN(v)) { if (b < 0 || v > el[b]) b = j; } else unk++; }
    q.z = b < 0 ? null : el[b]; q.top = b < 0 ? null : pts[b]; q.def = b < 0 ? null : q.z + mg - (e0 + q.h); });
  if (Q.every(q => q.z == null)) return { ok: false, err: 'alt' };
  const gap = Math.max(300, 2.5 * st), G = []; let cur = null;
  Q.forEach(q => { if (!(q.def >= 1)) return; if (cur && q.s - cur[cur.length - 1].s <= gap) cur.push(q); else G.push(cur = [q]); });
  const parts = G.map(L0 => { let wq = L0[0], tq = L0[0]; L0.forEach(q => { if (q.def > wq.def) wq = q; if (q.z > tq.z) tq = q; });
    const s0 = Math.max(C.sO, L0[0].s - (L0.length < 2 ? st / 2 : 0)), s1 = Math.min(C.sE, L0[L0.length - 1].s + (L0.length < 2 ? st / 2 : 0));
    return { s0, s1, miss: Math.ceil(wq.def), worst: { s: wq.s, lat: wq.lat, lng: wq.lng }, top: { s: tq.s, lat: tq.top.lat, lng: tq.top.lng, z: tq.z } }; });
  return Object.assign(base, { parts, stn: Q.map(q => ({ s: q.s, z: q.z, tl: q.top ? q.top.lat : null, tg: q.top ? q.top.lng : null })), /* v0.73.0 : + position du point le plus haut (sommets proposés) */ miss: parts.reduce((a, P) => Math.max(a, P.miss), 0), step: st, n: pts.length, unk: Math.round(100 * unk / pts.length) });
}
function scheduleRelief() { clearTimeout(reliefT); if (reliefOff) return; relPend = true; reliefT = setTimeout(runRelief, 450); try { syncRelWarn(); } catch (e) {} }
async function runRelief() {
  relPend = false; if (reliefOff || !sol || !sol.ok) { syncRelWarn(); return; } const key = relKey(); if (!key || (relief && relief.key === key)) { syncRelWarn(); return; }
  const seq = ++reliefSeq, S = sol, I = isv(); let r = null;
  try { r = await reliefOf(S, I); } catch (e) { console.error(e); r = { ok: false, err: 'calc' }; }
  if (seq !== reliefSeq) return; /* un contrôle plus récent est parti */
  if (relKey() !== key) { scheduleRelief(); return; }
  relief = Object.assign(r || { ok: false, err: 'calc' }, { key }); relAfter();
}
function relAfter() { redraw(); try { syncSteps(); } catch (e) {} syncRelWarn(); if (cutData && cutData.mode === 'trace') { drawCut(); cutText(cutData.cur); } if (lastTab === 'brief' && !$('sheet').classList.contains('hidden')) renderBrief(); }
function syncRelWarn() { const el = $('relWarn'); if (!el) return; const r = relNow(), bad = !!(r && r.ok && r.parts.length);
  if (bad) $('relTxt').textContent = `⚠️ Relief : il manque ${fmtInt(r.miss)} m`;
  if (el.classList.contains('hidden') === bad) { el.classList.toggle('hidden', !bad); try { syncStepBar(); } catch (e) {} } }
/* carte : portions en orange par-dessus la trace, ce qui manque au pire endroit, triangle orange sur le terrain le plus haut du couloir */
function relDraw() { const r = relNow(); if (!r) { if (!reliefOff && !relPend && relKey() && !document.body.classList.contains('relbusy')) scheduleRelief(); /* carte des altitudes arrivée entre-temps, réglage du couloir changé… */ return; } if (!r.ok) return;
  const W = relWorst(), shown = []; /* étiquettes : la pire portion toujours, les autres seulement si elles ne se recouvrent pas à l'écran */
  r.parts.slice().sort((a, b) => b.miss - a.miss).forEach(P => { L.polyline(traceSlice(sol.trace, P.s0, P.s1).map(LL), { color: C_REL, weight: 7, opacity: .95, interactive: false }).addTo(fig);
    const c = map.latLngToContainerPoint(LL(P.worst)), lab = P === W || shown.every(q => Math.abs(q.y - c.y) >= 18 || Math.abs(q.x - c.x) >= 110); if (lab) shown.push(c);
    L.marker(LL(P.worst), { interactive: false, icon: dotIcon(C_REL, 9, lab ? `il manque ${fmtInt(P.miss)} m` : '', 'rel') }).addTo(fig);
    L.marker(LL(P.top), { interactive: true, icon: relIcon }).addTo(fig).on('click', () => { if (Date.now() < suppressClickUntil) return; toast(`Terrain le plus haut du couloir : ${fmtInt(P.top.z)} m · il manque ${fmtInt(P.miss)} m sous la trace`); }); }); }
function relWorst() { const r = relNow(); if (!r || !r.ok || !r.parts.length) return null; return r.parts.reduce((a, P) => (P.miss > a.miss ? P : a), r.parts[0]); }
function seeRelief() { const P = relWorst(); if (!P) return; closeSheet(); if (cutData) closeCut(); map.invalidateSize({ animate: false }); fitBox(traceSlice(sol.trace, P.s0, P.s1).concat([P.top, P.worst])); }
function seeSaut(i) { if (!sol || !sol.ok || !sol.trace[i]) return; const T = sol.trace, pts = [T[i]]; if (T[i - 2]) pts.push(T[i - 2]); if (T[i + 1]) pts.push(T[i + 1]); closeSheet(); map.invalidateSize({ animate: false }); fitBox(pts); }
/* ligne en tête du Briefing (et du PDF) : défaut, ou relief non contrôlé ; rien quand tout va bien ou que le contrôle est en cours */
function relBrief() { if (reliefOff || !sol || !sol.ok) return ''; const r = relNow(); if (!r) return '';
  if (!r.ok) return `<b class="warn">⚠️ Relief sous la trace non contrôlé : altitudes indisponibles (carte des altitudes de la zone, ou Internet).</b>`;
  if (!r.parts.length) return r.unk > 2 ? `<b class="warn">⚠️ Relief sous la trace contrôlé en partie seulement : ${r.unk} % du couloir sans altitude.</b>` : '';
  const L0 = r.parts.reduce((a, P) => a + (P.s1 - P.s0), 0);
  return `<b class="warn">⚠️ Relief : la trace passe à moins de ${fmtInt(r.mg)} m du terrain sur ${fmt1(Math.max(0.1, L0 / 1000))} km${r.parts.length > 1 ? ` (${r.parts.length} portions)` : ''} · il manque ${fmtInt(r.miss)} m au pire endroit.</b> <button class="seept seerel">🗺 Voir sur la carte</button>`; }
/* appui sur un point SAUT de la carte : le supprimer (la trace redescend ; le contrôle du relief repart) */
async function sautTap(p) { const I = isv(), r = await choose(`${sautName(p)} : la trace est remontée de ${fmtInt(p.dA)} m en amont de ce point pour passer le relief. ${sautRule(p)}.`, [['del', 'Supprimer cette MARCHE']]);
  if (r !== 'del') return; I.sauts = (I.sauts || []).filter(j => Math.round(+j.ha) !== Math.round(p.ha)); if (!I.sauts.length) delete I.sauts; solKey = null; changed(); toast('MARCHE supprimée : la trace est redescendue'); }
/* --- Corriger : les trois boutons --- */
const relRd = () => Math.max(1, Math.round(+prm.relRound || 10));
async function relFix() {
  if (document.body.classList.contains('relbusy')) return; const r = relNow(); if (!r || !r.ok || !r.parts.length) { toast('Relief : rien à corriger'); return; }
  const I = isv(), rd = relRd(), up = Math.ceil(r.miss / rd) * rd, L0 = r.parts.reduce((a, P) => a + (P.s1 - P.s0), 0), pass = !!(passInfo(I) || I.link);
  const pr = choose(`Relief : la trace passe à moins de ${fmtInt(r.mg)} m du terrain sur ${fmt1(Math.max(0.1, L0 / 1000))} km ; il manque ${fmtInt(r.miss)} m au pire endroit. Corrige à la main (rentrer, déplacer ou pivoter le vecteur) ou d'un bouton :`,
    [['up', 'Remonter la trace (point MARCHE)'], ['ptu', `Monter le PTU d'au moins ${fmtInt(up)} m`]].concat(pass ? [] : [['cap', 'Changer de cap para']]));
  try { $('chBtns').querySelectorAll('button').forEach(b => b.classList.remove('primary')); } catch (e) {} /* trois solutions à égalité : pas de bouton mis en avant */
  const k = await pr;
  if (k === 'up') return relFixUp(); if (k === 'ptu') return relFixPtu(); if (k === 'cap') return relFixCap();
}
const relBusy = on => { document.body.classList.toggle('relbusy', !!on); };
/* (1) REMONTER LA TRACE : une marche (SAUT) juste en aval de la portion en défaut — là où la trace d'en bas repasse la marge — haute de
   ce qui manque au pire endroit ; toute la partie amont est recalculée à rebours depuis le haut de la marche (Calc.trace), le vecteur
   repasse en placement automatique. On traite la portion la plus proche du PTU d'abord (remonter l'aval remonte aussi l'amont) et on
   recontrôle après chaque marche ; une marche qui ne suffit pas tout à fait (la trace d'en haut n'est pas exactement parallèle) est
   rehaussée. Choix de Claude : la marche est en AVAL de la portion (posée au pire endroit, la trace d'en bas resterait en défaut juste
   après elle) ; hauteurs arrondies à prm.relRound (10 m). */
async function relFixUp() {
  const I = isv(), rd = relRd(), keep = JSON.stringify(I.sauts || null), keepM = I.manual, n0 = (I.sauts || []).length; let r = relNow(), cur = null, fail = '', done = [];
  relBusy(true); toast('Trace remontée, contrôle du relief…');
  try { for (let g = 0; g < 14 && r && r.ok && r.parts.length; g++) {
    const C = relCorr(sol, I), P = r.parts[r.parts.length - 1], u1 = r.tot - P.s1, u0 = r.tot - P.s0, add = Math.ceil(P.miss / rd) * rd;
    if (cur && u1 <= cur.u0 + 3 * r.step && u0 >= cur.u1 - 3 * r.step) cur.j.d += add; /* même portion : la marche ne suffisait pas tout à fait */
    else { const q = C.at(Math.min(C.sE, P.s1 + r.step)), ha = Math.floor(q.ha / rd + 1e-6) * rd;
      if (!(ha > pha(sol.trace[sol.trace.length - 1]) + rd)) { fail = 'la portion en défaut descend jusqu\'au PTU'; break; }
      const j = { ha, d: add }; I.sauts = (I.sauts || []).filter(x => Math.round(+x.ha) !== ha).concat([j]); cur = { j, u0, u1 }; done.push(j); }
    I.manual = null; solKey = null; compute();
    if (!sol || !sol.ok) { fail = 'le calcul échoue'; break; }
    if (sol.sautOff) { fail = 'il faudrait s\'ouvrir plus haut que prévu'; break; }
    r = await reliefOf(sol, I); }
  } catch (e) { console.error(e); fail = 'erreur de calcul'; }
  relBusy(false);
  if (fail || !r || !r.ok) { I.sauts = JSON.parse(keep); if (!I.sauts) delete I.sauts; I.manual = keepM; solKey = null; changed(); toast(`Impossible de remonter la trace : ${fail || 'relief illisible'}. Essaie le PTU ou le cap para.`); return; }
  relief = Object.assign(r, { key: relKey() }); changed(); relAfter();
  const names = done.map(j => `MARCHE-${Math.round(j.d)}`).join(', ');
  if (r.parts.length) choose(`Trace remontée (${names}), mais ça ne suffit pas : il manque encore ${fmtInt(r.miss)} m. Essaie aussi le PTU ou le cap para.`, []); else toast(`Trace remontée : ${names}. Le vecteur s'est replacé.`);
}
/* (2) MONTER LE PTU : hauteur d'arrivée au PTU relevée de ce qui manque (toute la trace monte, calculée à rebours), recontrôlée, relevée
   encore s'il le faut (la trace raccourcit, elle ne survole plus exactement le même terrain). Comme la saisie de la hauteur du PTU :
   le vecteur repasse en placement automatique. */
async function relFixPtu() {
  const I = isv(), rd = relRd(), h0 = Math.round(+I.hPtu || 0), keepM = I.manual; let r = relNow(), fail = '';
  relBusy(true); toast('PTU monté, contrôle du relief…');
  try { for (let g = 0; g < 8 && r && r.ok && r.parts.length; g++) { setHPtu(Math.round(+I.hPtu || 0) + Math.ceil(r.miss / rd) * rd); compute(); if (!sol || !sol.ok) { fail = (sol && sol.err) || 'le calcul échoue'; break; } r = await reliefOf(sol, I); } } catch (e) { console.error(e); fail = 'erreur de calcul'; }
  relBusy(false);
  if (fail || !r || !r.ok) { setHPtu(h0); I.manual = keepM; changed(); toast(`Impossible de corriger par le PTU : ${fail || 'relief illisible'}.`); return; }
  relief = Object.assign(r, { key: relKey() }); changed(); relAfter();
  if (r.parts.length) choose(`PTU monté à ${fmtInt(I.hPtu)} m (au lieu de ${fmtInt(h0)} m), mais ça ne suffit pas : il manque encore ${fmtInt(r.miss)} m. Essaie de remonter la trace ou de changer de cap para.`, []); else toast(`PTU monté à ${fmtInt(I.hPtu)} m (au lieu de ${fmtInt(h0)} m) : le relief passe.`);
}
/* (3) CHANGER DE CAP PARA : caps magnétiques RONDS de 10° en 10° (Henri), de part et d'autre du cap actuel jusqu'à prm.relCapMax ; pour
   chacun un calcul complet (vecteur en placement automatique) et un contrôle du relief (allégé pour chercher, complet pour confirmer).
   On propose le plus proche qui passe à gauche et à droite ; rien n'est changé avant le choix. */
async function relFixCap() {
  const I = isv(); if (!sol || !sol.ok) return; const m0 = magOf(sol.cap), mx = Math.max(10, +prm.relCapMax || 90), e0 = elev0(), base = calcInput(I), found = {};
  const dl = c => ((c - m0 + 540) % 360) - 180;
  const tryCap = async c => { let s2 = null; try { s2 = Calc.solve(Object.assign({}, base, { capManual: trueOf(n360(c)), manual: null, keepH: false, along: null }), prm, F, e0); } catch (e) { return null; }
    if (!s2 || !s2.ok) return null; let r = await reliefOf(s2, I, 5000); if (!r || !r.ok || r.parts.length) return null; r = await reliefOf(s2, I); return r && r.ok && !r.parts.length ? s2 : null; };
  relBusy(true); toast('Recherche des caps ronds qui passent le relief…');
  try { for (const side of ['L', 'R']) { let c = side === 'L' ? Math.ceil(m0 / 10 - 1e-6) * 10 - 10 : Math.floor(m0 / 10 + 1e-6) * 10 + 10;
    for (let g = 0; g < 36 && Math.abs(dl(c)) <= mx + 1e-6; g++, c += side === 'L' ? -10 : 10) { const s2 = await tryCap(c); if (s2) { found[side] = { c: n360(c), s: s2 }; break; } await new Promise(res => setTimeout(res, 0)); } } } catch (e) { console.error(e); }
  relBusy(false);
  const lab = f => `Cap ${hdgN(trueOf(f.c))} (${Math.abs(Math.round(dl(f.c)))}° à ${dl(f.c) < 0 ? 'gauche' : 'droite'}, trace ${fmt1(f.s.length / 1000)} km)`;
  if (!found.L && !found.R) { choose(`Aucun cap rond ne passe le relief à moins de ${fmtInt(mx)}° du cap para actuel (${hdg(sol.cap)}). Essaie de remonter la trace ou de monter le PTU.`, []); return; }
  const k = await choose(`Cap para actuel ${hdg(sol.cap)}, trace ${fmt1(sol.length / 1000)} km. Caps ronds les plus proches qui passent le relief${found.L && found.R ? '' : found.L ? ' (aucun à droite)' : ' (aucun à gauche)'} ; le vecteur se replace tout seul :`, ['L', 'R'].filter(x => found[x]).map(x => [x, lab(found[x])]));
  if (!k || !found[k]) return; I.capManual = trueOf(found[k].c); I.manual = null; I.along = null; solKey = null; changed(true); toast(`CAP PARA ${hdg(I.capManual)} : contrôle du relief…`);
}
/* ===== v0.79.0 (Henri, 21/12/2026, 19h23-19h34) : TRACE COUVERTE =====
   Troisième choix du bouton « Ajuster » (ex-« Vecteur ») : la trace la plus longue ENTIÈREMENT COUVERTE par les zones (zones de l'AIP, ZRT,
   parachutage déclaré), sans rien changer avant « Appliquer ». Ordre voulu par Henri :
   (1) caps para magnétiques RONDS de 10° en 10° (on arrondit ensuite), FL et hauteur d'ouverture gardés ; le vecteur se place tout seul ;
   (2) en dernier recours, selon où reste le rouge (sur le meilleur cap) : rouge sur le LARGAGE → FL baissé de 5 en 5 (hauteur d'ouverture gardée :
       le temps de chute est réduit d'autant) ; rouge sur la TRACE → hauteur d'ouverture baissée de 100 m en 100 m ; les deux si besoin ; à chaque
       palier, de nouveau tous les caps ronds.
   Le contrôle du relief doit passer (sinon la solution est écartée). Annonce : « entièrement couverte » (pas « sans rouge »). Pas dans un passage.
   PIÈGE : la recherche ne touche ni sol ni aipRes ; elle ne recroise pas les autres traces (aipCover, léger). */
async function aipCover(S, I, Z) {
  const C = relCorr(S, I); if (!C) return null; const { Q } = aipSamples(S, I, C);
  try { const el = await elevTiles(Q); Q.forEach((p, i) => { const v = el[i]; p.gnd = typeof v === 'number' && !isNaN(v) ? v : null; }); } catch (e) {}
  const flc = new Map(), fl = (n, p) => { const k = n + '|' + Math.round(p.lat * 5) + '|' + Math.round(p.lng * 5); let v = flc.get(k); if (v == null) { v = Calc.flToAlt(F, p, n); flc.set(k, v); } return v; };
  AIP.cross(Z.zones, Q, { fl, gnd0: S.elev0, actKm: 0, pref: aipPref });
  const H = Q.filter(p => p.hole && p.hole.length), lg = H.filter(p => p.part === 'vec' || p.part === 'chute').length; return { lg, tr: H.length - lg, n: H.length }; }
let coverBusy = false;
async function coverSearch() {
  if (coverBusy) return; const I = isv(); if (passInfo(I)) { choose('Dans un passage à plusieurs équipes, la recherche de la trace couverte n\'est pas disponible : règle le passage depuis la première équipe.', []); return; }
  compute(); if (!sol || !sol.ok) { toast('Pas de trace calculée'); return; }
  if (!aipKey()) { choose(`Pour chercher une trace couverte, il faut le fichier des zones de l'AIP (Prépa ISV › Fichiers du lieu) ou une ZRT.`, []); return; }
  const f = aipFile(), data = f ? await aipLoad(f) : null, Z = aipZonesFor(I, data, aipZrtZones()); if (!Z.zones.length) { choose('Aucune zone aérienne autour de la ZMT.', []); return; }
  /* v0.82.0 (Henri, 22/12) : cap avion fixé à la main (pas par une recherche précédente) → gardé, jamais tourné */
  const hand = I.vecHeading != null && !(I.vecAutoH != null && Math.abs(I.vecHeading - I.vecAutoH) < 0.01);
  const S0 = sol, e0 = elev0(), base = Object.assign(calcInput(I), { manual: null, keepH: false, along: null, vecHeading: hand ? I.vecHeading : null, reversed: hand ? !!I.reversed : false }), hP = Math.max(0, +I.hPtu || 0);
  const fl0 = +S0.fl, H0 = +S0.hOpen, m0 = Math.round(magOf(S0.cap) / 10) * 10 % 360;
  const solveOf = (c, fl, tF) => { try { const s2 = Calc.solve(Object.assign({}, base, { capManual: trueOf(c), fl, tFall: tF }), prm, F, e0); return s2 && s2.ok ? s2 : null; } catch (e) { return null; } };
  /* temps de chute qui donne la hauteur d'ouverture H au FL fl (quelques itérations, environ 55 m/s en chute établie) */
  /* PIÈGE (essai Lapalisse) : sans plancher, baisser le FL en gardant l'ouverture menait à 0 s de chute. Le temps de chute ne descend jamais
     sous celui de l'équipe s'il est court (au plus 4 s de plancher) : au-delà, l'ouverture baisse avec le FL, et l'appli le dit. */
  const tMin = Math.min(+I.tFall || 0, 4), tFor = (fl, H) => { let t = +I.tFall || 0; for (let k = 0; k < 5; k++) { const s2 = solveOf(m0, fl, t); if (!s2) return null; const d = s2.hOpen - H; if (Math.abs(d) < 8) break; t = Math.max(tMin, t + d / 55); if (t === tMin && d < 0) break; } return t; };
  /* v0.82.0 (Henri, 22/12, choix b) : la file entière doit s'ouvrir dans la zone de relaxation. Sinon, on met le vert (ou le rouge) sur la
     trace et on tourne le cap avion, de 10° en 10° en caps magnétiques ronds, en partant du plus face au vent (file la plus courte) :
     le premier qui fait tout rentrer est pris. Avant de baisser le FL ou l'ouverture. Essai d'Oloron du 22/12 (vent de 63 m/s) : le para
     du milieu au bord de la zone laissait toujours une moitié de la file dehors, quel que soit le cap avion ; vert sur la trace + 340° : tout rentre. */
  const fits = s2 => !(s2.outIdx && s2.outIdx.length), nT = I.team.length; let noFit = false;
  const rotFit = (c, fl, tF, s1) => { if (hand) return null; const wd = s1 && s1.windRel ? s1.windRel.dir : 0, H = [];
    for (let h = 0; h < 360; h += 10) H.push(h); H.sort((a, b) => Math.abs(((trueOf(a) - wd + 540) % 360) - 180) - Math.abs(((trueOf(b) - wd + 540) % 360) - 180));
    for (const h of H) for (const di of nT > 1 ? [0, nT - 1] : [0]) { let s2 = null; try { s2 = Calc.solve(Object.assign({}, base, { capManual: trueOf(c), fl, tFall: tF, vecHeading: trueOf(h), reversed: false, dropIdx: di }), prm, F, e0); } catch (e) {} if (s2 && s2.ok && fits(s2)) return { s: s2, h, di }; }
    return null; };
  let lowH = false;
  coverBusy = true; toast('Recherche de la trace entièrement couverte…', 60000); let best = null, fl = fl0, H = H0, tF = +I.tFall || 0, tries = 0, last = null;
  try {
    for (let it = 0; it < 150 && !best; it++) { /* v0.83.1 : 150 paliers (60 ne suffisaient pas : essai d'Oloron du 22/12) */
      toast(`Recherche de la trace entièrement couverte… FL ${fl}, ouverture à ${fmtInt(Math.round(altiAt(S0.attachOuv, H) / 10) * 10)} m`);
      const res = []; for (let k = 0; k < 36; k++) { const c = (m0 + k * 10) % 360, s2 = solveOf(c, fl, tF); if (!s2) continue; const v = await aipCover(s2, I, Z); tries++; if (v) res.push({ c, s: s2, v }); if (k % 6 === 5) await new Promise(r => setTimeout(r, 0)); }
      if (!res.length) break; last = res.reduce((m, r) => (r.v.n < m.v.n || (r.v.n === m.v.n && r.s.length > m.s.length) ? r : m));
      const dC = c => Math.abs(((c - Math.round(magOf(S0.cap)) + 540) % 360) - 180); /* longueurs égales à 100 m près : le cap le plus proche du cap actuel */
      let stNoFit = false;
      for (const r0 of res.filter(r => r.v.n === 0).sort((a, b) => (Math.round(b.s.length / 100) - Math.round(a.s.length / 100)) || (dC(a.c) - dC(b.c)))) {
        let r = r0; if (!fits(r.s)) { toast(`Recherche de la trace entièrement couverte… cap para ${String(r.c).padStart(3, '0')}° M : la file ne rentre pas, essai en tournant le vecteur`); await new Promise(q => setTimeout(q, 0));
          const ro = rotFit(r.c, fl, tF, r.s); if (!ro) { noFit = stNoFit = true; continue; } const v2 = await aipCover(ro.s, I, Z); if (!v2 || v2.n) { noFit = stNoFit = true; continue; } r = { c: r.c, s: ro.s, v: v2, h: ro.h, di: ro.di }; }
        const rr = await reliefOf(r.s, I); if (rr && rr.ok && !rr.parts.length) { best = Object.assign({ fl, tF, H: r.s.hOpen }, r); break; } }
      if (best) break;
      if (window.__cvLog) window.__cvLog.push({ fl, H: Math.round(H), tF, n: res.length, cov: res.filter(r => r.v.n === 0).length, stNoFit, lg: last.v.lg, tr: last.v.tr }); /* diagnostic (tests) */
      let ch = false;
      /* v0.83.1 (Henri, 22/12 : « même si je largue au FL 120 à la verticale de la zone, ça marche, bien sûr ») : des traces sont couvertes mais la file
         ne rentre dans la zone de relaxation sur aucune, même vecteur tourné → on baisse le FL de 5 en 5, l'ouverture suit (temps de chute de
         l'équipe) : plus bas, moins de vent, la zone de relaxation se rapproche du PTU. Avant, la recherche s'arrêtait là (les baisses ne venaient
         que des trous de couverture). */
      if (stNoFit && last.v.n === 0 && fl - 5 >= 30) { const t2 = tFor(fl - 5, H); fl -= 5; if (t2 != null) tF = t2; const s2 = solveOf(m0, fl, tF); if (s2) H = Math.min(H, s2.hOpen); continue; } /* v0.83.1 : FL −5 en GARDANT l'ouverture (avant : temps de chute de l'équipe remis → ouverture remontée, trace de nouveau hors zone, tout à refaire) */
      if (last.v.lg > 0 && fl - 5 >= 30) { const t2 = tFor(fl - 5, H); if (t2 != null) { fl -= 5; tF = t2; ch = true; const s2 = solveOf(m0, fl, tF); if (s2) H = Math.min(H, s2.hOpen); } }
      if (last.v.tr > 0 && H - 100 > hP + 300) { const dH = last.v.tr > 40 ? 300 : last.v.tr > 15 ? 200 : 100; /* v0.83.1 : plus vite tant qu'une grande partie de la trace est hors zone */ const t2 = tFor(fl, Math.max(hP + 400, H - dH)); if (t2 != null) { const s2 = solveOf(m0, fl, t2); if (s2 && s2.hOpen < H - 50) { H = s2.hOpen; tF = t2; ch = true; lowH = true; } } }
      if (!ch) break; }
  } catch (e) { console.error(e); }
  coverBusy = false;
  const ouvT = s2 => fmtInt(Math.round(altiAt(s2.attachOuv || s2.ouv, s2.hOpen) / 10) * 10), capT = c => String(c).padStart(3, '0') + '° M';
  if (!best && noFit) { choose(`Des traces sont entièrement couvertes par les zones, mais sur aucune toute la file ne s'ouvre dans la zone de relaxation${hand ? ' avec le cap avion que tu as fixé à la main (il n\'est pas tourné)' : ', même en tournant le vecteur avec le vert ou le rouge sur la trace'}, même en descendant jusqu'au FL ${fl}. Rien n'a été changé.`, []); return; }
  if (!best) { choose(`Aucune trace entièrement couverte trouvée${last ? ` (la meilleure, cap para ${capT(last.c)}, FL ${last.s.fl}, ouverture à ${ouvT(last.s)} m, laisse encore une partie hors zone${last.v.lg && last.v.tr ? ' sur le largage et sur la trace' : last.v.lg ? ' sur le largage' : ' sur la trace'})` : ''}. Rien n'a été changé.`, []); return; }
  const chg = []; if (best.c !== Math.round(magOf(S0.cap))) chg.push(`cap para ${capT(best.c)} au lieu de ${hdg(S0.cap)}`);
  if (best.h != null) chg.push(`cap avion ${capT(best.h)} au lieu de ${hdg(S0.acHeading)} (le plus face au vent qui fait s'ouvrir toute la file dans la zone de relaxation)`);
  if (best.di != null && best.di !== S0.dropIdx) chg.push(`${best.di === 0 ? 'vert' : 'rouge'} sur la trace (au lieu du ${pName(S0.dropIdx)})`); if (best.s.fl !== fl0) chg.push(`FL ${best.s.fl} au lieu de FL ${fl0}`); if (Math.abs(best.s.hOpen - H0) > 30) chg.push(`ouverture à ${ouvT(best.s)} m au lieu de ${ouvT(S0)} m${lowH ? '' : ` (seulement parce que le FL est plus bas : temps de chute gardé à ${fmt1(best.tF)} s)`}`); else if (Math.abs(best.tF - (+I.tFall || 0)) > 0.4) chg.push(`temps de chute ${fmt1(best.tF)} s au lieu de ${fmt1(+I.tFall || 0)} s, pour garder la même ouverture`);
  const txt = `Cap para ${capT(best.c)}, FL ${best.s.fl}, ouverture à ${ouvT(best.s)} m : trace de ${fmt1(best.s.length / 1000)} km, entièrement couverte (trace actuelle : ${fmt1(S0.length / 1000)} km).\n${chg.length ? 'Changé : ' + chg.join(' ; ') + '.' : 'Rien à changer : la trace actuelle est déjà entièrement couverte.'}${best.s.fl !== fl0 || Math.abs(best.s.hOpen - H0) > 30 ? ' Le FL ou l\'ouverture n\'ont été baissés qu\'en dernier recours : aucun cap rond ne suffisait.' : ''} Toute la file s'ouvre dans la zone de relaxation. Le vecteur se place tout seul. ↶ annule.`;
  if (!chg.length) { choose(txt, []); return; }
  const k = await choose(txt, [['ok', 'Appliquer']]); if (k !== 'ok') return;
  I.capManual = trueOf(best.c); I.fl = best.s.fl; I.tFall = Math.round(best.tF * 10) / 10; I.manual = null; I.keepH = false; I.along = null; I.cdoRef = null;
  if (best.h != null) { I.vecHeading = trueOf(best.h); I.vecAutoH = I.vecHeading; I.reversed = false; } else if (!hand) { I.vecHeading = null; I.vecAutoH = null; I.reversed = false; } /* v0.82.0 */
  if (best.di != null && I.team[best.di]) I.dropId = I.team[best.di].id; solKey = null; changed(true); toast(`Trace entièrement couverte : cap para ${capT(best.c)}, FL ${best.s.fl}`);
}
/* ===== v0.75.0 (Henri, 21/12/2026) : ZONES DE L'AIP À FAIRE ACTIVER =====
   Besoin d'Henri : en France, pour une ISV, on fait le plus souvent activer des zones PERMANENTES de l'AIP (ENR 5.1, 5.2, 5.5) plutôt que
   de créer des ZRT par SUP AIP. L'appli doit dire QUELLES zones il faut faire activer pour l'ISV en cours (pas l'inverse : aucun bouton
   « zone activée »). Les SUP AIP restent importables : une ZRT affichée (et valable à la date du saut) couvre l'ISV comme une zone de l'AIP.
   Source : le fichier « Données aéronautiques XML » du SIA (aip.js), chargé par les fichiers de la zone (type 'aip', données 'f:<id>').
   VOLUME à couvrir (décisions d'Henri) : le vecteur de largage et la chute (là où des paras peuvent sortir), puis la trace sous voile
   jusqu'au PTU, ZPN et ZDR comprises ; PAS l'approche ni le dégagement de l'avion ; PAS les espaces contrôlés (CTR, TMA).
   Choix de Claude, dits à Henri : (1) sous la trace, le volume descend JUSQU'AU SOL (un para en secours peut se retrouver très en dessous
   de la trace et se pose en route) ; (2) marge de chaque côté de la trace (prm.aipSide, 500 m) et au-dessus (prm.aipUp, 300 m, sans
   dépasser l'altitude de largage) ; (3) couvrent : R, D, TRA, TSA, CBA et les ZRT importées ; une zone P traversée est une ALERTE ; les
   activités de l'ENR 5.5 (parachutage, vol à voile, aéromodélisme…) à moins de prm.aipActKm sont listées pour information ;
   (4) zones cherchées à prm.aipKm (100 km) de la ZMT ; (5) plus petit ensemble de tranches qui couvre tout ce qui peut l'être.
   Calcul asynchrone (altitudes du sol pour les limites « ASFC »), même mécanique que le contrôle du relief : résultat en mémoire (aipRes),
   valable tant que aipKey() ne change pas. PIÈGES : état en var (draw() le lit dès le chargement) ; ne jamais afficher un ancien résultat
   (aipNow() rend null tant que le calcul de la trace affichée n'est pas fini) ; rien dans le Briefing sur la validité du fichier
   (décision d'Henri pour les SUP AIP, gardée ici : l'avertissement est dans Prépa ISV et dans les fichiers de la zone).
   v0.77.0 (Henri, 21/12, après essai sur Lapalisse) — les choix (1) et (2) ci-dessus sont REMPLACÉS :
   (a) on ne compte PLUS jusqu'au sol : sous voile, la colonne va de la trace à la trace + prm.aipUp ; au largage, de l'ouverture à
       l'altitude de largage ;
   (b) de chaque côté de la trace : le couloir du contrôle du relief (relCorr().w(s), défini par Henri), plus les 500 m arbitraires
       (prm.aipSide supprimé) ;
   (c) les zones à faire activer sont celles de TOUTES les traces de la zone de relaxation, pas seulement de la trace affichée
       (aipFamily : une trace tous les 4° de cap para, et le largage partout dans la zone) ; le rouge « hors zone » reste celui de
       la trace affichée ; ce calcul-là ne dépend pas de la place du vecteur (gardé en mémoire : aipFam) ;
   (d) zone de posé alternative : si les zones à faire activer ne la couvrent pas à sa verticale, texte orange sans fond à côté
       d'elle sur la carte, « hors zone de … à … m » en lectures de l'Alpha (r.alts), du sol de la zone à la hauteur de la trace
       au plus près.
   v0.78.0 (Henri, 21/12, 17h16-17h18) — (c) est CORRIGÉ : à faire activer = la trace AFFICHÉE seulement ; les zones des autres traces sont
   seulement dessinées sur la carte, en pointillé (r.fam). Parachutage déclaré d'un terrain (ENR 5.5, Pje) = couvert (z.free dans aip.js :
   rien à activer, pas de rouge ; cercle de prm.aipPjeNm (v0.88.0 : 2 NM, ou rayon du fichier) autour du point). ZDR plus comptée (elle est dans le couloir). Texte orange des
   zones de posé aussi dans le Briefing et le PDF (carte et page Espace aérien). Fichier de l'AIP COMMUN à toutes les zones : registre
   store 'isv.aipFiles' (un fichier par cycle), plus dans current.files ; aipShareInit() y range ceux des anciennes zones. */
var aipRes = null, aipT = 0, aipSeq = 0, aipPend = false, aipOff = false, aipKeyMem = { s: null, x: '', k: '' };
var aipData = new Map();
var C_AIP = '#3d8bff', C_HOLE = '#ff1744', C_BAD = '#e53935'; /* v0.82.0 : C_BAD = alerte rouge (file hors zone) */
const AIP_URL = 'https://www.sia.aviation-civile.gouv.fr';
/* la « bulle » (Henri) : où trouver le fichier — l'adresse du site et quoi taper, pas un lien profond qui changerait à chaque cycle */
function aipHelp() { return `Fichier des zones de l'AIP : sur le site du SIA, <a href="${AIP_URL}" target="_blank" rel="noopener">www.sia.aviation-civile.gouv.fr</a>, tape « XML » dans la barre de recherche, télécharge « Données aéronautiques XML » du cycle en vigueur à la date du saut (gratuit, avec un compte), puis charge ici le fichier .zip téléchargé, tel quel.`; }
function aipFiles() { return store.get('isv.aipFiles', []).filter(f => f.type === 'aip' && f.state === 'ok'); }
/* v0.78.0 : registre commun ; les fichiers AIP rangés dans les zones avant la v0.78.0 y passent (le plus récent de chaque cycle), les autres sont effacés */
function aipShareInit() { try { const all = store.get('isv.aipFiles', []).slice(), take = L => (L || []).forEach(f => { if (f && f.type === 'aip' && !all.some(x => x.id === f.id)) all.push(f); });
    zones.forEach(z => take(z.files)); take(current.files); if (!all.length) return;
    const by = new Map(); all.sort((a, b) => (b.added || 0) - (a.added || 0)).forEach(f => { if (!by.has(f.eff)) by.set(f.eff, f); }); const keep = [...by.values()];
    all.filter(f => !keep.includes(f)).forEach(f => { try { ZF.DB.del('data', 'f:' + f.id); } catch (e) {} });
    let ch = false; const strip = z => { if (Array.isArray(z.files) && z.files.some(f => f.type === 'aip')) { z.files = z.files.filter(f => f.type !== 'aip'); ch = true; } };
    zones.forEach(strip); strip(current); store.set('isv.aipFiles', keep); if (ch) { store.set('isv.zones', zones); store.set('isv.current', current); } } catch (e) { console.error(e); } }
async function aipRemove(id) { const L = store.get('isv.aipFiles', []); store.set('isv.aipFiles', L.filter(f => f.id !== id)); try { await ZF.DB.del('data', 'f:' + id); } catch (e) { console.error(e); } aipForget(); redraw(); try { aipFill(); } catch (e) {} }
/* le cycle en vigueur à la date du saut ; sinon le dernier entré en vigueur avant ; sinon le plus proche après */
function aipFile() { const L = aipFiles().slice().sort((a, b) => (a.eff < b.eff ? 1 : -1)), d = current.when.slice(0, 10); return L.find(f => f.eff <= d && d <= f.end) || L.find(f => f.eff <= d) || L[L.length - 1] || null; }
function aipStale(f) { const d = current.when.slice(0, 10); return !!f && (d < f.eff || d > f.end); }
/* v0.76.0 (Henri, 21/12 : « à quel moment le pas à pas me demande de charger les AIP ? ») : le pas à pas réclame le fichier.
   aipAsk = ni fichier AIP, ni ZRT, et Henri n'a pas répondu « Sans zones de l'AIP » pour cette zone (current.aipSkip, gardé avec la zone).
   aipWant = l'étape 2 a déjà reçu quelque chose (fichiers ou Internet) mais pas l'AIP : c'est là qu'on le réclame. */
function filesAny() { return current.files.length > 0 || current.zrt.length > 0 || Object.keys(current.net || {}).some(k => current.net[k]); }
function aipAsk() { return !aipOff && !aipFiles().length && !(current.zrt || []).some(z => z.sup) && !current.aipSkip; } /* v0.89.0 : un calque KML ne remplace pas le fichier AIP ; un SUP AIP oui */
function aipWant() { return filesAny() && aipAsk(); }
/* étape Vecteur : où en sont les zones aériennes, en une phrase (bulle ⓘ) */
function aipVecT() { if (aipOff) return ''; if (aipAsk()) return 'Zones aériennes : aucun fichier AIP chargé, l\'appli ne peut pas te dire si le vecteur est dans une zone (bouton « ✈️ Fichier AIP »). ';
  const r = aipNow(); if (!aipKey()) return ''; if (!r) return 'Zones aériennes : calcul en cours. '; if (!r.ok) return '';
  const nh = r.holes.filter(h => h.nom).length, f = aipFile();
  return 'Zones aériennes : ' + (r.need.length ? 'à faire activer ' + r.need.map(z => z.id).join(', ') : 'aucune zone à faire activer') + (r.holes.length ? ' ; ' + (nh ? 'HORS ZONE (rouge) : ' : 'sous l\'ISV seulement (pointillé rouge) : ') + r.holes.slice(0, 3).map(h => h.txt).join(' ; ') : ' ; toute l\'ISV est dans une zone') + (r.proh.length ? ' ; zone interdite : ' + r.proh.map(z => z.name).join(', ') : '') + (f && aipStale(f) ? ' ; attention, le fichier AIP n\'est pas en vigueur à la date du saut' : '') + '. '; }
function aipForget() { aipData.clear(); aipRes = null; aipKeyMem.s = null; }
async function aipLoad(f) { if (aipData.has(f.id)) return aipData.get(f.id); let d = null; try { d = await ZF.DB.get('data', 'f:' + f.id); } catch (e) { console.error(e); } d = d && Array.isArray(d.zones) ? d : null; aipData.set(f.id, d); return d; }
/* ZRT importées (KML ou SUP AIP) qui comptent : couche de type ZRT, affichée, valable à la date du saut, contour fermé */
function aipZrtZones() { const d = current.when.slice(0, 10), out = [];
  /* v0.89.0 (Henri, 22/12/2026) : seules les zones d'un SUP AIP comptent (avec le fichier AIP) ; un KML / GPX / GeoJSON importé, même typé ZRT
     ou zone de danger, n'est qu'un calque d'affichage (dessiné à la main, sans hauteur : on se croyait couvert sans l'être) */
  (current.zrt || []).forEach(z => { if (z.show === false || !z.sup) return; if (z.sup && ((z.sup.from && d < z.sup.from) || (z.sup.to && d > z.sup.to))) return;
    (z.lines || []).forEach(ln => { if ((ln.kd || z.kind || 'zrt') !== 'zrt' || !ln.c || !ln.p || ln.p.length < 3) return; const g = []; let s = 90, n = -90, w = 180, e = -180;
      ln.p.forEach(a => { g.push(a[0], a[1]); s = Math.min(s, a[0]); n = Math.max(n, a[0]); w = Math.min(w, a[1]); e = Math.max(e, a[1]); });
      const lo = AIP.parseLim(ln.lo), hi = AIP.parseLim(ln.hi);
      const ex = (ln.ex || []).filter(x => x.p && x.p.length >= 3).map(x => ({ g: [].concat(...x.p.map(a => [a[0], a[1]])), lo: AIP.parseLim(x.lo) || ['SFC', 0], hi: AIP.parseLim(x.hi) || ['UNL', 0] })); /* v0.94.29 : volume exclu de la ZRT */
      out.push({ sup: 1, ex, id: ln.n || z.name || 'ZRT', t: 'ZRT', k: 'C', nm: z.sup ? `SUP AIP ${z.sup.num || ''}`.trim() : '', g, b: [s, w, n, e], v: [{ lo: lo || ['SFC', 0], hi: hi || ['UNL', 0], nolim: !lo || !hi, hc: '', ht: z.sup ? `valable ${ZF.supPeriod(z.sup)}` : '' }] }); }); });
  return out; }
let supMem = { j: null, k: '' };
function supSig() { const Z = (current.zrt || []).filter(z => z.sup); if (!Z.length) return '';
  const j = JSON.stringify(Z.map(z => [z.id, z.show === false ? 0 : 1, z.kind, z.sup.from, z.sup.to, z.sup.num, (z.lines || []).map(l => [l.n, l.kd, l.c, l.lo, l.hi, l.p, l.ex])]));
  if (supMem.j !== j) { let h = 5381; for (let i = 0; i < j.length; i++) h = (h * 33 ^ j.charCodeAt(i)) >>> 0; supMem = { j, k: Z.length + ':' + j.length + ':' + h.toString(36) }; } return supMem.k; }
function aipKey() {
  const rk = relKey(); if (!rk) return ''; const I = isv(), f = aipFile(), zs = supSig(); /* 28/12/2026 : limites et contours compris, sinon un SUP AIP corrigé (plafond…) laissait l'ancienne analyse au Briefing */ if (!f && !zs) return '';
  let dem = ''; try { dem = (ZF.MEM.demList || []).length + '/' + (ZF.netOk('alt') ? 1 : 0); } catch (e) {}
  const al = (I.points || []).filter(q => q.kind === 'alt').map(q => [q.id, (+q.lat).toFixed(5), (+q.lng).toFixed(5), typeof q.elev === 'number' ? Math.round(q.elev) : ''].join(':')).join(',');
  const x = [f ? f.id : '', zs, prm.aipKm, prm.aipPjeNm, prm.aipUp, prm.aipActKm, current.when, Math.round(sol.altRel), JSON.stringify(I.zx || 0), prm.zpnSpan, dem, wxRec ? 1 : 0, al].join('|');
  if (aipKeyMem.s === sol && aipKeyMem.x === x && aipKeyMem.r === rk) return aipKeyMem.k;
  aipKeyMem.s = sol; aipKeyMem.x = x; aipKeyMem.r = rk; aipKeyMem.k = x + '§' + rk; return aipKeyMem.k; }
function aipNow() { return !aipOff && aipRes && aipRes.key === aipKey() ? aipRes : null; }
/* échantillons du volume : files (ln) de points avec le bas (zb = zn, m mer : la trace, ou l'ouverture sous le largage) et le haut (zt) de la colonne */
function aipSamples(S, I, C) {
  const e0 = S.elev0, out = [], up = Math.max(0, +prm.aipUp || 0), top = h => Math.min(S.altRel, e0 + h + up);
  const lerp = (a, b, f) => ({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });
  const dens = (L0, stp, fn) => { for (let i = 1; i < L0.length; i++) { const d = Calc.dist(L0[i - 1], L0[i]), n = Math.max(1, Math.ceil(d / stp)); for (let k = i > 1 ? 1 : 0; k <= n; k++) fn(lerp(L0[i - 1], L0[i], k / n)); } };
  /* largage : du vecteur (files v0) aux ouvertures (dernière file), jusqu'à l'altitude de largage */
  { const d = Calc.toLocal(S.vec.attach, S.attachOuv), og = Calc.fromLocal(S.vec.green, d), or = Calc.fromLocal(S.vec.red, d), m = Math.max(1, Math.min(12, Math.ceil(Calc.dist(S.vec.green, og) / 400)));
    for (let j = 0; j <= m; j++) dens([lerp(S.vec.green, og, j / m), lerp(S.vec.red, or, j / m)], 200, q => out.push({ lat: q.lat, lng: q.lng, zt: S.altRel, zb: e0 + S.hOpen, zn: e0 + S.hOpen, ln: 'v' + j, part: j ? 'chute' : 'vec' })); }
  /* trace : l'axe et les deux bords du couloir du contrôle du relief (v0.77.0, Henri : « mon couloir, comme ça c'est le même pour tout ») */
  const st = Math.max(100, Math.min(400, C.tot / 250)), lanes = [0, -1, 1];
  lanes.forEach(k => { for (let s = 0, g = 0; g < 3000; g++, s += st) { const last = s >= C.tot - 1; if (last) s = C.tot; const p = C.at(s), side = k ? C.w(s) : 0; if (k && side < 25) { if (last) break; continue; } /* le couloir se ferme au PTU */ const q = k ? Calc.fromLocal(p, { x: p.u.y * k * side, y: -p.u.x * k * side }) : p;
      out.push({ lat: q.lat, lng: q.lng, zt: top(p.h), zb: e0 + p.h, zn: e0 + p.h, ln: 't' + k, part: 'trace', s, ha: p.ha }); if (last) break; } });
  /* ZPN (toujours) et ZDR (si elle sort de la marge latérale) : à la hauteur de leur point le plus haut */
  const hOf = ha => { const T = C.T; for (let i = 1; i < T.length; i++) { const a = pha(T[i - 1]), b = pha(T[i]); if (a >= ha && b <= ha && a > b) return T[i - 1].h + (T[i].h - T[i - 1].h) * (a - ha) / (a - b); } return T[0].h; };
  try { const Z = zxCalc(I, S);
    if (Z.zpn && Z.zpn.ok) { const zt = top(hOf(Z.zpn.top)), zn = e0 + hOf(Z.zpn.h); dens(Z.zpn.line, 200, q => out.push({ lat: q.lat, lng: q.lng, zt, zb: zn, zn, ln: 'zpn', part: 'zpn' })); }
    /* v0.78.0 (Henri) : la ZDR n'est plus comptée à part : elle est dans le couloir de la trace */ } catch (e) { console.error(e); }
  return { Q: out, st }; }
/* v0.77.0 (Henri) : TOUTES les traces de la zone de relaxation. Une trace tous les 4° de cap para (même voile, même marge et même hauteur
   d'ouverture que la trace affichée), un point tous les 300 m ; et le largage partout où le vecteur peut se poser : la zone de relaxation
   (points d'ouverture), décalée de la dérive sous RSE jusqu'aux points de largage, de l'ouverture à l'altitude de largage. */
function aipFamily(S, I) {
  const e0 = S.elev0, out = [], up = Math.max(0, +prm.aipUp || 0), hO = Math.max(+S.hOpen || 0, +S.hOpenPlan || 0), hP = Math.max(0, +I.hPtu || 0);
  if (!S.weakEff || !(hO > hP)) return out;
  for (let c = 0; c < 360; c += 4) { let tr = null; try { tr = Calc.trace(F, I.ptu, e0, hP, hO, S.weakEff, c, S.margin, I.sauts || null); } catch (e) { tr = null; } if (!tr || !tr.pts || tr.pts.length < 2) continue; const T = tr.pts;
    for (let i = 1; i < T.length; i++) { const a = T[i - 1], b = T[i], d = Calc.dist(a, b), n = Math.max(1, Math.ceil(d / 300)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const f = k / n, h = a.h + (b.h - a.h) * f;
        out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, zt: Math.min(S.altRel, e0 + h + up), zb: e0 + h, zn: e0 + h, ln: 'f' + c, part: 'fam', cap: c, ha: pha(a) + (pha(b) - pha(a)) * f }); } } }
  const Z = S.zoneOuv; if (Z && Z.R > 0) { const c0 = Z.z ? Z.z.c : Z.c, B = Calc.zonePts(Z, 10), dr = S.rse || { x: 0, y: 0 }, m = Math.max(1, Math.min(3, Math.ceil(Math.hypot(dr.x, dr.y) / 1500))), P0 = [c0];
    [0.25, 0.5, 0.75, 1].forEach(ro => B.forEach(b => { const v = Calc.toLocal(c0, b); P0.push(Calc.fromLocal(c0, { x: v.x * ro, y: v.y * ro })); }));
    P0.forEach(q => { for (let j = 0; j <= m; j++) { const g = Calc.fromLocal(q, { x: -dr.x * j / m, y: -dr.y * j / m }); out.push({ lat: g.lat, lng: g.lng, zt: S.altRel, zb: e0 + hO, zn: e0 + hO, ln: 'fz', part: 'famv' }); } }); }
  return out; }
let aipFam = { F: null, key: '', R: null, Q: null }; /* croisement de toutes les traces de la zone de relaxation : ne dépend pas de la place du vecteur */
/* zones de l'AIP retenues autour de la ZMT, ZRT, et parachutages déclarés (v0.78.0) comptés comme couverture : partagées par aipOf et la
   recherche de la trace couverte (v0.79.0) */
const aipPref = z => (z.t === 'ZRT' ? 3 : z.t === 'R' ? (/ISV|parachut/i.test((z.v[0] && z.v[0].act) || '') ? 2 : 1) : z.t === 'D' ? 0 : 1);
function aipZonesFor(I, data, ZR) {
  const c = zmtOf(I) || I.ptu, km = Math.max(5, +prm.aipKm || 100), zones = (data ? AIP.near(data.zones, c, km) : []).concat(ZR);
  /* v0.78.0 (Henri : « le parachutage du terrain compte comme couverture ») : une activité de parachutage de l'ENR 5.5 (Pje) couvre l'ISV dans son
     volume (ses limites), sans rien à faire activer et sans rouge. Le fichier ne donne qu'un point pour presque toutes : on compte un cercle de
     un cercle autour (v0.88.0 : rayon du fichier, sinon prm.aipPjeNm) ; une Pje qui a un contour garde son contour. */
  /* v0.88.0 (Henri, 22/12/2026) : rayon donné par le fichier (contour « cir », z.r) s'il y en a un ; sinon prm.aipPjeNm (2 NM par défaut,
     Paramètres). Avant : 3 km pour toutes (choix de Claude). Un fichier AIP importé avant la 0.88.0 n'a pas z.r : le recharger pour les 2 Pje concernées. */
  { const R1 = Math.max(0.1, +prm.aipPjeNm || 2) * 1852; zones.filter(z => z.t === 'Pje' && z.k === 'A' && z.g && z.g.length >= 2).forEach(z => {
      let g = z.g; const R0 = z.r > 0 ? z.r : R1; if (g.length < 6) { g = []; for (let a = 0; a < 360; a += 15) { const q = Calc.fromLocal({ lat: z.g[0], lng: z.g[1] }, { x: R0 * Math.sin(a * Math.PI / 180), y: R0 * Math.cos(a * Math.PI / 180) }); g.push(q.lat, q.lng); } }
      let b0 = 90, b1 = 180, b2 = -90, b3 = -180; for (let i = 0; i < g.length; i += 2) { b0 = Math.min(b0, g[i]); b2 = Math.max(b2, g[i]); b1 = Math.min(b1, g[i + 1]); b3 = Math.max(b3, g[i + 1]); }
      zones.push(Object.assign({}, z, { k: 'C', free: true, g, b: [b0, b1, b2, b3], pt: g === z.g ? null : { lat: z.g[0], lng: z.g[1] }, rr: g === z.g ? null : R0, rf: !!(z.r > 0) })); }); }
  return { c, km, zones }; }
async function aipOf(S, I) {
  const C = relCorr(S, I); if (!C) return null;
  const f = aipFile(), data = f ? await aipLoad(f) : null, ZR = aipZrtZones(); if (f && !data && !ZR.length) return { ok: false, err: 'data' };
  const { c, km, zones } = aipZonesFor(I, data, ZR);
  const { Q, st } = aipSamples(S, I, C), e0a = S.elev0; let noGnd = false;
  try { const el = await elevTiles(Q); Q.forEach((p, i) => { const v = el[i]; p.gnd = typeof v === 'number' && !isNaN(v) ? v : null; }); noGnd = Q.every(p => p.gnd == null); } catch (e) { noGnd = true; }
  const flc = new Map(), fl = (n, p) => { const k = n + '|' + Math.round(p.lat * 5) + '|' + Math.round(p.lng * 5); let v = flc.get(k); if (v == null) { v = Calc.flToAlt(F, p, n); flc.set(k, v); } return v; };
  const pref = aipPref;
  /* toutes les traces de la zone de relaxation : croisées une fois, tant que rien d'autre que la place du vecteur ne change */
  const hP = Math.max(0, +I.hPtu || 0), zo = S.zoneOuv, zc = zo ? (zo.z ? zo.z.c : zo.c) : null;
  const fkey = [f ? f.id : '', ZR.map(z => z.id + ':' + z.g.length).join(','), km, prm.aipPjeNm, prm.aipUp, current.when, Math.round(S.altRel), Math.round(Math.max(+S.hOpen || 0, +S.hOpenPlan || 0)), (+I.ptu.lat).toFixed(5), (+I.ptu.lng).toFixed(5), hP, S.wk || '', S.margin, JSON.stringify(I.sauts || 0), Math.round(S.elev0), c ? (+c.lat).toFixed(4) + ',' + (+c.lng).toFixed(4) : '', zc ? (+zc.lat).toFixed(4) + ',' + (+zc.lng).toFixed(4) + ',' + Math.round(zo.R) : ''].join('|');
  if (aipFam.F !== F || aipFam.key !== fkey) { let QF = []; try { QF = aipFamily(S, I); } catch (e) { console.error(e); QF = []; } aipFam = { F, key: fkey, Q: QF, R: QF.length ? AIP.cross(zones, QF, { fl, gnd0: S.elev0, actKm: 0, pref }) : null }; }
  const RF = aipFam.R, QF = aipFam.Q || [];
  const R = AIP.cross(zones, Q, { fl, gnd0: S.elev0, actKm: Math.max(0, +prm.aipActKm || 0), pref });
  /* ----- mise en mots ----- */
  const flOf = (p, z) => Calc.altToFl(F, p, z), flT = n => 'FL ' + String(Math.round(n)).padStart(3, '0'), ftT = z => `${fmtInt(Math.round(z / AIP.FT / 100) * 100)} ft AMSL`;
  const altT = (p, z) => (z >= 1500 ? flT(flOf(p, z)) : ftT(z)), duT = (p, z) => (z >= 1500 ? 'du ' : 'de ') + altT(p, z), Hs = s => fmtInt(Math.round(C.at(s).ha / 10) * 10), name = z => `${z.id}${z.nm ? ' ' + z.nm : ''}`;
  const where = (idx, parts) => { const W = []; if (parts.vec || parts.chute) W.push('largage'); const ct = idx.map(i => Q[i]).filter(p => p.ln === 't0');
    if (ct.length) { const a = Math.min(...ct.map(p => p.s)), b = Math.max(...ct.map(p => p.s)); W.push(a <= st * 1.5 && b >= C.tot - st * 1.5 ? 'toute la trace' : Hs(a) === Hs(b) ? `trace vers ${Hs(a)} m` : `trace de ${Hs(a)} à ${Hs(b)} m`); } else if (parts.trace) W.push('bord du couloir de la trace');
    if (parts.zpn) W.push('ZPN'); if (parts.zdr) W.push('ZDR'); return W.join(', '); };
  /* où une zone sert aux AUTRES traces de la zone de relaxation : caps para concernés (arc le plus court qui les contient tous) */
  const capsT = idx => { const cs = [...new Set(idx.map(i => QF[i]).filter(p => p && p.part === 'fam').map(p => p.cap))].sort((a, b) => a - b), lg = idx.some(i => QF[i] && QF[i].part === 'famv'), d3 = n => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0') + '°';
    if (!cs.length) return lg ? 'largage ailleurs dans la zone de relaxation' : 'autres traces de la zone de relaxation'; if (cs.length >= 88) return 'toutes les traces de la zone de relaxation';
    let gi = 0, gm = -1; cs.forEach((cv, i) => { const nx = cs[(i + 1) % cs.length], gap = ((nx - cv + 360) % 360) || 360; if (gap > gm) { gm = gap; gi = i; } }); const a = cs[(gi + 1) % cs.length], b = cs[gi];
    return `autres traces de la zone de relaxation (${a === b ? 'cap para ' + d3(a) : 'caps para ' + d3(a) + ' à ' + d3(b)})`; };
  /* v0.78.0 (Henri, 21/12, 17h18) : à faire activer = la trace AFFICHÉE seulement ; les zones des autres traces de la zone de relaxation sont
     seulement montrées sur la carte (r.fam, pointillé), pour information */
  const merged = R.need.map(kd => ({ kf: null, kd })), keys = new Set(R.need.map(k => k.key));
  const fam = (RF ? RF.need : []).filter(k => !keys.has(k.key)).map(k => ({ id: k.z.id, nm: k.z.nm, name: name(k.z), lim: AIP.volTxt(k.v), where: capsT(k.S), g: k.z.g, b: k.z.b }));
  const need = merged.map(({ kf, kd }, mi) => { const k = { z: (kd || kf).z, v: (kd || kf).v, zmax: Math.max(kd ? kd.zmax : -Infinity, kf ? kf.zmax : -Infinity), full: !!((kd && kd.full) || (kf && kf.full)) }, p = kd ? Q[kd.S[0]] : QF[kf.S[0]], v = k.v; let top;
      if (k.full) top = 'jusqu\'au plafond'; else if (v.hi[0] === 'FL' || v.hi[0] === 'UNL') { let n = Math.ceil((flOf(p, k.zmax) - 0.3) / 5) * 5; if (v.hi[0] === 'FL') n = Math.min(n, v.hi[1]); top = `jusqu'au ${flT(n)}`; } else top = `jusqu'à ${fmtInt(Math.ceil(k.zmax / AIP.FT / 100 - 0.01) * 100)} ft AMSL`;
      return { id: k.z.id, nm: k.z.nm, t: k.z.t, sup: k.z.sup || 0, name: name(k.z), lim: AIP.volTxt(v), ht: v.ht || '', ges: v.ges || '', tel: v.tel || '', act: v.act || '', rem: v.rem || '', nolim: !!v.nolim, top, cur: true, where: where(kd.S, kd.parts), g: k.z.g, b: k.z.b, first: kd ? kd.S[0] : 1e9 + mi, zmax: k.zmax, raw: { z: k.z, v } }; })
    .sort((a, b) => a.first - b.first || b.zmax - a.zmax); /* d'abord celles de la trace affichée, puis celles des autres traces */
  const proh = R.proh.map(k => ({ id: k.z.id, nm: k.z.nm, name: name(k.z), lim: AIP.volTxt(k.v), where: where(k.S, k.parts), nom: k.nom, rem: (k.v.rem || '').slice(0, 240), g: k.z.g, b: k.z.b }));
  const act = R.act.slice(0, 12).map(a => ({ id: a.z.id, nm: a.z.nm, t: a.z.t, name: name(a.z), kind: AIP.TYPE_T[a.z.t] || a.z.t, lim: a.z.v.map(AIP.volTxt).join(' ; '), ht: (a.z.v[0] && a.z.v[0].ht) || '', rem: (a.z.v[0] && a.z.v[0].rem) || '', d: a.d, at: { lat: a.z.g[0], lng: a.z.g[1] } }));
  /* trous : par file pour la carte ; le long de la trace (toutes files confondues) et pour le largage, en mots. Deux sortes (nom) : rien à la
     hauteur même de l'ISV (la trace, ou la chute jusqu'à l'ouverture), ou seulement en dessous (là où l'on ne passe qu'en secours) */
  const lines = []; { let cur = null, ln = null, kd = 0; Q.forEach(p => { const k = p.hole.length ? (p.hn ? 1 : 2) : 0; if (p.ln !== ln || k !== kd) { cur = null; ln = p.ln; kd = k; } if (k === 1 || (k === 2 && (p.ln === 't0' || p.ln === 'v0' || p.ln === 'zpn' || p.ln === 'zdr'))) { if (!cur) lines.push(cur = { nom: k === 1, P: [] }); cur.P.push({ lat: p.lat, lng: p.lng }); } }); } /* « seulement en dessous » : sur l'axe de la trace et le vecteur seulement, pour ne pas charger la carte */
  const g0 = p => (p.gnd != null ? p.gnd : S.elev0), lowOnly = p => p.hole.length > 0 && p.hole[0][0] <= g0(p) + 2 && p.hole[0][1] <= (p.zn != null ? p.zn : g0(p)) + 1; /* un vide qui part du sol et s'arrête sous l'ISV */
  /* v0.77.0 : la colonne ne part plus du sol. Vide sur toute la colonne : on dit POURQUOI quand une zone existe à cet endroit, plus haut ou plus
     bas (« sous le plancher de la R 137 A », question d'Henri sur Lapalisse) ; sinon « hors de toute zone » */
  const CZ = need.map(z => z.raw.z) /* seulement les zones à faire activer : « sous le plancher de la R 137 A » n'a de sens que pour une zone qu'on active */, whyOut = p => { const ctx = { gnd: g0(p), fl: n => fl(n, p) }; let up = null, dn = null;
      need.forEach(nz => { const z = nz.raw.z; if (p.lat < z.b[0] || p.lat > z.b[2] || p.lng < z.b[1] || p.lng > z.b[3] || !AIP.inPoly(z.g, p.lat, p.lng)) return; [nz.raw.v].forEach(v => { const zl = AIP.limZ(v.lo, ctx), zh = AIP.limZ(v.hi, ctx); if (zl >= p.zt - 2 && (!up || zl < up.z)) up = { z: zl, id: z.id, t: AIP.limTxt(v.lo) }; if (zh <= p.zb + 2 && (!dn || zh > dn.z)) dn = { z: zh, id: z.id, t: AIP.limTxt(v.hi) }; }); });
      return up ? `sous le plancher de la ${up.id} (${up.t})` : dn ? `au-dessus du plafond de la ${dn.id} (${dn.t})` : 'hors de toute zone'; };
  const holeT = (L0, nom) => { if (nom) { const N = L0.filter(p => p.hn); if (N.every(p => p.hole.length === 1 && p.hole[0][0] <= p.zb + 2 && p.hole[0][1] >= p.zt - 2)) { const W = N.map(whyOut), w0 = W[Math.floor(W.length / 2)]; return W.every(w => w === w0) ? w0 : W.includes('hors de toute zone') ? 'hors de toute zone' : w0; } const H = N.map(p => ({ p, a: p.hole[p.hole.length - 1][0], b: p.hole[p.hole.length - 1][1] }));
      if (H.every(h => h.b >= h.p.zt - 2)) { const h = H.reduce((m, q) => (q.a < m.a ? q : m)); return `rien au-dessus ${duT(h.p, h.a)}`; }
      if (N.every(p => p.hole[0][0] <= p.zb + 2)) { const p = N.reduce((m, q) => (q.hole[0][1] > m.hole[0][1] ? q : m)); return `rien en dessous ${duT(p, p.hole[0][1])}`; } return 'hors zone à la hauteur de la trace'; }
    const U = L0.filter(lowOnly); if (U.length) { const p = U.reduce((m, q) => (q.hole[0][1] > m.hole[0][1] ? q : m)); return `rien en dessous du ${altT(p, p.hole[0][1])}`; } return 'en partie hors zone sous la trace'; };
  const holes = []; { const bys = new Map(); Q.forEach(p => { if (p.part === 'trace' && p.hole.length) { if (!bys.has(p.s)) bys.set(p.s, []); bys.get(p.s).push(p); } });
    const SS = [...bys.keys()].sort((a, b) => a - b); let run = null; SS.forEach(s => { const nom = bys.get(s).some(p => p.hn); if (run && run.nom === nom && s - run.s1 <= st * 1.5) { run.s1 = s; run.P.push(...bys.get(s)); } else holes.push(run = { s0: s, s1: s, nom, P: bys.get(s).slice() }); });
    holes.forEach(h => { const PP = h.nom ? h.P.filter(p => p.hn) : h.P, edge = !PP.some(p => p.ln === 't0'), km = Math.max(st, h.s1 - h.s0) / 1000; h.km = km; h.txt = `${Hs(h.s0) === Hs(h.s1) ? `trace vers ${Hs(h.s0)} m` : `trace de ${Hs(h.s0)} à ${Hs(h.s1)} m`} (${fmt1(Math.max(0.1, km))} km)${edge ? ', sur le bord du couloir de la trace' : ''} : ${holeT(h.P, h.nom)}`; h.mid = C.at((h.s0 + h.s1) / 2); delete h.P; }); }
  [['ZDR', p => p.part === 'zdr'], ['ZPN', p => p.part === 'zpn'], ['largage', p => p.part === 'vec' || p.part === 'chute']].forEach(([t, fn]) => { const A = Q.filter(fn), B = A.filter(p => p.hole.length); if (!B.length) return; const N = B.filter(p => p.hn), U = B.filter(lowOnly), pct = L0 => (L0.length === A.length ? '' : ` sur ${Math.max(1, Math.round(100 * L0.length / A.length))} % de sa surface`);
    if (U.length) holes.unshift({ part: t, nom: false, txt: `${t} : ${holeT(U, false)}${pct(U)}`, mid: U[Math.floor(U.length / 2)] });
    if (N.length) holes.unshift({ part: t, nom: true, txt: `${t} : ${holeT(N, true)}${pct(N)}`, mid: N[Math.floor(N.length / 2)] }); });
  holes.sort((a, b) => (b.nom ? 1 : 0) - (a.nom ? 1 : 0)); /* d'abord ce qui manque à la hauteur même de l'ISV */
  /* coupe : stations de l'axe de la trace, avec ce qui couvre et ce qui manque (hauteurs au-dessus du sol de la ZMT) */
  /* v0.77.0 : la tranche ENTIÈRE de chaque zone à faire activer sous la trace (du plancher, ou du sol, jusqu'au haut de la colonne), pour voir où la trace passe sous un plancher */
  const inZ = (z, p) => !(p.lat < z.b[0] || p.lat > z.b[2] || p.lng < z.b[1] || p.lng > z.b[3]) && AIP.inPoly(z.g, p.lat, p.lng);
  const cut = Q.filter(p => p.ln === 't0').map(p => { const gd = g0(p), ctx = { gnd: gd, fl: n => fl(n, p) }, cov = []; need.map(z => ({ id: z.id, z: z.raw.z, v: z.raw.v })).concat((R.free || []).map(k => ({ id: k.z.id, z: k.z, v: k.v }))).forEach(z => { if (!inZ(z.z, p)) return; const a = Math.max(gd, AIP.limZ(z.v.lo, ctx)), hz = AIP.limZ(z.v.hi, ctx), b = Math.min(p.zt, hz); if (hz - a >= 1) cov.push({ id: z.id, a: a - S.elev0, b: b - S.elev0, c: hz - S.elev0 }); }); /* v0.87.0 : c = plafond réel (Infinity pour UNL), même au-dessus de la colonne */
    return { s: p.s, zt: p.zt - S.elev0, lo: gd - S.elev0, cov, hole: p.hole.map(h => [h[0] - S.elev0, h[1] - S.elev0]) }; });
  /* zones de posé alternatives : à la verticale de la zone, du sol jusqu'à la hauteur de la trace au plus près, ce que les zones à faire activer ne couvrent pas (lectures de l'Alpha) */
  const alts = []; { const AL = (I.points || []).filter(q => q.kind === 'alt'); let el = []; try { el = AL.length ? await elevTiles(AL) : []; } catch (e) { el = []; }
    AL.forEach((q, i) => { const gd = typeof q.elev === 'number' ? q.elev : (typeof el[i] === 'number' && !isNaN(el[i]) ? el[i] : null); if (gd == null) return; const nr = Calc.nearestOn(S.trace, q); if (!nr) return; const hi = e0a + nr.h; if (hi - gd < 20) return;
      const ctx = { gnd: gd, fl: n => fl(n, q) }; let free = [[gd, hi]]; need.map(z => z.raw).concat(R.free || []).forEach(zr => { if (!inZ(zr.z, q)) return; const a = AIP.limZ(zr.v.lo, ctx), b = AIP.limZ(zr.v.hi, ctx), nx = []; free.forEach(([u, w]) => { if (b <= u || a >= w) { nx.push([u, w]); return; } if (a > u) nx.push([u, a]); if (b < w) nx.push([b, w]); }); free = nx; });
      free = free.filter(([u, w]) => w - u >= 20); if (!free.length) return; const rd = (z, gnd) => { const v = altiAt(q, z - e0a); return gnd ? Math.round(v) : Math.round(v / 10) * 10; };
      alts.push({ id: q.id, lat: q.lat, lng: q.lng, txt: 'hors zone ' + free.map(([u, w]) => `de ${fmtInt(rd(u, u <= gd + 1))} à ${fmtInt(rd(w, false))} m`).join(' et ') }); }); }
  /* autres traces de la zone de relaxation : ce qui reste hors zone, en une phrase (Prépa ISV seulement) */
  let famOut = ''; if (RF) { const FT = QF.filter(p => p.part === 'fam'), HT = FT.filter(p => p.hole && p.hole.length), FV = QF.filter(p => p.part === 'famv'), HV = FV.filter(p => p.hole && p.hole.length), B = [];
    if (HT.length) { const caps = new Set(HT.map(p => p.cap)); B.push(caps.size >= 88 ? 'toutes les traces ont une partie hors zone' : `${caps.size} caps para sur 90 ont une partie hors zone`); }
    if (HV.length) B.push(`largage hors zone sur ${Math.max(1, Math.round(100 * HV.length / Math.max(1, FV.length)))} % de la zone de relaxation`); famOut = B.join(' ; '); }
  need.forEach(z => { delete z.raw; });
  const pje = (R.free || []).map(k => ({ id: k.z.id, name: name(k.z), lim: AIP.volTxt(k.v), ht: k.v.ht || '', g: k.z.g, b: k.z.b, pt: k.z.pt, rr: k.z.rr, rf: k.z.rf }));
  /* v0.81.0 (Henri, 22/12) : parachutages qui ne couvrent que d'AUTRES traces de la zone de relaxation : pointillé sur la carte, comme r.fam */
  const pjeIds = new Set(pje.map(z => z.id)), pjeFam = (RF && RF.free || []).filter(k => !pjeIds.has(k.z.id)).map(k => ({ id: k.z.id, name: name(k.z), lim: AIP.volTxt(k.v), g: k.z.g, b: k.z.b, pt: k.z.pt }));
  return { ok: true, all: zones, alts, fam, pje, pjeFam, famOut, /* v0.83.0 : all = toutes les zones du secteur (pointillé, toucher = nom et limites) */ nFam: QF.length, file: f ? { id: f.id, eff: f.eff, end: f.end } : null, nZrt: ZR.length, nZ: zones.length, km, noGnd, noData: !!(f && !data), tot: C.tot, st, need, proh, act, holes, lines, cut, n: Q.length };
}
/* v0.76.0 (Henri : il règle le vecteur avec les zones sous les yeux) : pendant qu'un point ou le vecteur est déplacé (dragT = dernier
   recalcul de déplacement), le résultat est recalculé à chaque geste au lieu d'attendre 600 ms, et l'ancien résultat reste dessiné en
   attendant (sinon les zones clignotent). PIÈGE : l'ancien résultat n'est dessiné que pour la même zone et le même fichier (aipRes.zid, .fid),
   et jamais utilisé ailleurs que sur la carte (Prépa ISV, Briefing, PDF et coupe passent par aipNow()). */
const aipFast = () => performance.now() - dragT < 700;
function scheduleAip() { clearTimeout(aipT); if (aipOff) return; aipPend = true; aipT = setTimeout(runAip, aipFast() ? 30 : 600); }
async function runAip() {
  aipPend = false; if (aipOff || !sol || !sol.ok) return; const key = aipKey(); if (!key || (aipRes && aipRes.key === key)) return;
  const seq = ++aipSeq, S = sol, I = isv(); let r = null;
  try { r = await aipOf(S, I); } catch (e) { console.error(e); r = { ok: false, err: 'calc' }; }
  if (seq !== aipSeq) return; if (aipKey() !== key) { scheduleAip(); return; }
  aipRes = Object.assign(r || { ok: false, err: 'calc' }, { key, zid: current.id, fid: (aipFile() || {}).id || '' }); aipAfter(); }
let aipDirty = false, aipLateT = 0; /* résultat calculé pendant un déplacement : Prépa ISV, coupe et Briefing rattrapés juste après */
function aipLate() { try { aipFill(); } catch (e) { console.error(e); } if (cutData && cutData.mode === 'trace') drawCut(); if (lastTab === 'brief' && !$('sheet').classList.contains('hidden')) renderBrief(); }
function aipAfter() { if (aipFast()) { aipDirty = true; draw(true); clearTimeout(aipLateT); aipLateT = setTimeout(() => { if (aipDirty) { aipDirty = false; aipLate(); } }, 900); return; } /* en plein déplacement : seulement la carte, le reste se met à jour au lâcher */ aipDirty = false; redraw(); aipLate(); }
/* carte : zones à faire activer (trait plein bleu, une seule fois par contour), zones interdites traversées (rouge), parties hors zone (rouge
   sur la trace ou le largage), activités proches (petit rond jaune, appui = détail) */
function aipGroups(r) { const G = new Map(); r.need.forEach(z => { const k = z.g.length + '|' + z.g[0] + '|' + z.g[1] + '|' + z.g[z.g.length - 2]; if (!G.has(k)) G.set(k, { g: z.g, b: z.b, L: [] }); G.get(k).L.push(z); }); return [...G.values()]; }
/* ===== v0.80.0 (Henri, 21/12/2026) : NOMS DES ZONES LE LONG D'UN CONTOUR =====
   Avant : nom au milieu de la zone (zone de l'AIP) ou à son centre (ZRT d'un SUP AIP). Voulu : le long d'un de ses contours VISIBLE à l'écran,
   et si possible le plus loin du contour d'une autre zone visible. Comme les textes des pointillés du PTU (ptuLabels) : texte incliné comme
   le contour, posé juste à l'intérieur de la zone, replacé à chaque déplacement, zoom ou rotation de la carte (moveend).
   Choix de l'endroit : points tous les 16 px sur les morceaux de contour visibles (hors boutons, marge de la moitié du texte) ; note =
   distance au contour visible des AUTRES zones (plafonnée à 220 px) ; fortement pénalisé à moins de 30 px de la trace ou du vecteur et à moins
   de la largeur du texte d'une étiquette déjà posée. PIÈGE : les zones sont dessinées d'abord, les noms ensuite (edgeLabels à la fin) : sinon une
   zone ne connaît pas encore le contour des suivantes. */
let edgeLab = [];
function edgeLabel(P, html, w, cb) { edgeLab.push({ P: P.map(x => L.latLng(x)), html, w: w || 120, n: (html.match(/<br>/g) || []).length + 1, m: null, cb }); } /* v0.83.0 : cb = toucher le texte */
function edgeLabels() {
  edgeLab.forEach(o => { if (o.m) { try { fig.removeLayer(o.m); } catch (e) {} o.m = null; } }); if (!edgeLab.length) return;
  let R; try { R = Object.assign({}, freeRect()); } catch (e) { const z = map.getSize(); R = { l: 10, t: 10, r: z.x - 10, b: z.y - 10 }; }
  /* bandeaux jaunes (en haut : avertissements ; en bas : étape du pas à pas) : pas de nom dessous */
  { const c = map.getContainer().getBoundingClientRect(), vis = el => el && !el.classList.contains('hidden') && el.offsetHeight ? el.getBoundingClientRect() : null, bn = vis($('banner')), sb = vis($('stepBar'));
    if (bn) R.t = Math.max(R.t, bn.bottom - c.top + 6); if (sb) R.b = Math.min(R.b, sb.top - c.top - 6); }
  const S = edgeLab.map(o => o.P.map(p => map.latLngToContainerPoint(p)));
  const busy = []; try { if (sol && sol.ok) { const T = sol.trace || []; for (let i = 0; i < T.length; i++) busy.push(map.latLngToContainerPoint(LL(T[i]))); if (sol.vec) [sol.vec.green, sol.vec.red].forEach(p => busy.push(map.latLngToContainerPoint(LL(p)))); } } catch (e) {}
  const inR = (p, hw, hh) => p.x > R.l + hw && p.x < R.r - hw && p.y > R.t + hh && p.y < R.b - hh;
  const segD = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const inside = (C, x, y) => { let c = false; for (let i = 0, j = C.length - 1; i < C.length; j = i++) { const a = C[i], b = C[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const placed = [];
  edgeLab.forEach((o, li) => { const C = S[li], N = C.length; if (N < 2) return; const hw = Math.min(o.w / 2, 110), hh = 7 * o.n + 4; let best = null;
    /* segments visibles des AUTRES zones (au moins un bout à l'écran) */
    const oth = []; S.forEach((D, k) => { if (k === li) return; for (let i = 0; i < D.length; i++) { const a = D[i], b = D[(i + 1) % D.length]; if (inR(a, 0, 0) || inR(b, 0, 0)) oth.push([a, b]); } });
    for (let i = 0; i < N; i++) { const a = C[i], b = C[(i + 1) % N], L0 = a.distanceTo(b); if (L0 < 1) continue; const n = Math.max(1, Math.floor(L0 / 16));
      const dx = b.x - a.x, dy = b.y - a.y; let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (ang > 90) ang -= 180; else if (ang < -90) ang += 180;
      const r = ang * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r), ax = -uy, ay = ux, nx = -dy / L0, ny = dx / L0;
      for (let k = 0; k <= n; k++) { const t = (k + 0.5) / (n + 1), p = L.point(a.x + dx * t, a.y + dy * t); if (!inR(p, hw, hh)) continue;
        const inw = inside(C, p.x + nx * 6, p.y + ny * 6) ? 1 : -1, sgn0 = (ax * nx * inw + ay * ny * inw) >= 0 ? 1 : -1;
        /* v0.81.0 : à l'intérieur d'abord ; à l'extérieur du contour seulement si l'intérieur tombe sur la trace (petit cercle de parachutage traversé par la trace) */
        for (const side of [1, -1]) { const sgn = sgn0 * side, off = sgn * (5 + 6.5 * o.n), cx = p.x + ax * off, cy = p.y + ay * off;
        if (!inR(L.point(cx, cy), hw * Math.abs(ux) + hh * Math.abs(uy), hw * Math.abs(uy) + hh * Math.abs(ux))) continue; /* tout le texte à l'écran, hors bandeaux et boutons */
        let d = 220; for (const q of oth) { const v = segD(p, q[0], q[1]); if (v < d) d = v; } let sc = d - (side < 0 ? 40 : 0);
        /* trace, vecteur et leurs étiquettes : aucun point sous le texte (cadre du texte élargi de 12 px) */
        for (const q of busy) { const vx = q.x - cx, vy = q.y - cy; if (Math.abs(vx * ux + vy * uy) < hw + 12 && Math.abs(vx * ax + vy * ay) < hh + 12) { sc -= 500; break; } }
        for (const q of placed) { if (Math.abs(q.x - cx) < (q.hw + hw) * 0.9 && Math.abs(q.y - cy) < q.hh + hh) sc -= 600; }
        sc += Math.min(L0, 300) * 0.02; /* à égalité, un côté long plutôt qu'un petit bout */
        if (!best || sc > best.sc) best = { sc, p, ang, off, cx, cy }; } } }
    if (!best) return; const { ang, off } = best;
    placed.push({ x: best.cx, y: best.cy, hw, hh });
    o.m = L.marker(map.containerPointToLatLng(best.p), { interactive: !!o.cb, bubblingMouseEvents: false, icon: L.divIcon({ className: 'zrtl zedge' + (o.cb ? ' zclk' : ''), iconSize: [0, 0], html: `<span style="transform:translate(-50%,-50%) rotate(${ang.toFixed(1)}deg) translateY(${off.toFixed(1)}px)">${o.html}</span>` }) }).addTo(fig); if (o.cb) o.m.on('click', o.cb); }); }
const aipLL = g => { const o = []; for (let i = 0; i < g.length; i += 2) o.push([g[i], g[i + 1]]); return o; };
/* place de l'étiquette d'une zone (qui fait souvent plusieurs dizaines de km) : dans la partie de l'écran libre de boutons, un point
   à l'intérieur du contour, le plus loin possible de la trace, du vecteur et des étiquettes déjà posées. null si la zone n'est pas à l'écran. */
function aipLabelAt(g, avoid) { let R; try { R = freeRect(); } catch (e) { const z = map.getSize(); R = { l: 10, t: 10, r: z.x - 10, b: z.y - 10 }; }
  const x0 = R.l + 70, x1 = R.r - 70, y0 = R.t + 22, y1 = R.b - 22; if (x1 <= x0 || y1 <= y0) return null; let best = null, bs = -1;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 8; j++) { const x = x0 + (x1 - x0) * i / 6, y = y0 + (y1 - y0) * j / 8, ll = map.containerPointToLatLng([x, y]); if (!AIP.inPoly(g, ll.lat, ll.lng)) continue;
    let d = 1e9; avoid.forEach(q => { d = Math.min(d, Math.hypot((q.x - x) / (q.w || 1), q.y - y)); }); if (d > bs) { bs = d; best = { x, y, ll }; } }
  if (!best) return null; avoid.push({ x: best.x, y: best.y, w: 3 }); /* une étiquette est large : les suivantes s'en écartent surtout en hauteur */ return { lat: best.ll.lat, lng: best.ll.lng }; }
/* v0.89.0 (Henri, 22/12/2026) : les zones du fichier AIP se voient dès que le fichier est chargé, AVANT la ZMT et la trace (pour choisir où poser
   la ZMT) : toutes celles à moins de prm.aipKm du centre de la carte (ou de la ZMT, ou du PTU), en pointillé, touchables (bandeau + contour souligné).
   Les traits pleins et les zones à faire activer viennent quand la trace est calculée (aipDraw). Recalé quand la carte s'éloigne de 30 km. */
let aipLooseAt = null;
/* trait de toucher invisible d'un contour de zone (AIP ou SUP AIP) ; cb(e) reçoit l'événement ; toucher le trait passe par hitPick (contours confondus) */
function aipHitLine(g, t, col, cb, P) { P = P || aipLL(g); const sel = () => selAip(t, g, col);
  L.polyline(P.concat([P[0]]), { aipHit: true, selFn: sel, opacity: 0, weight: 18, interactive: true, bubblingMouseEvents: false }).addTo(fig).on('click', e => { let pl = null; try { pl = placing; } catch (x) {}
    if (pl || Date.now() < suppressClickUntil) return cb(e); selSet(hitPick(e, sel)); }).bringToBack(); }
function aipDrawLoose(SH) { aipLooseAt = null; if (aipOff || !SH.aip) return; const f = aipFile(); if (!f) return; const data = aipData.get(f.id);
  if (data === undefined) { aipLoad(f).then(d => { if (d) redraw(); }); return; } if (!data) return;
  const I = isv(), c = zmtOf(I) || I.ptu || (() => { const m = map.getCenter(); return { lat: m.lat, lng: m.lng }; })(); aipLooseAt = c;
  const Z = aipZonesFor({ ptu: c }, data, aipZrtZones()).zones.filter(z => z.k !== 'A' || z.free), kOf = g => g.length + '|' + g[0] + '|' + g[1], byG = new Map();
  Z.forEach(z => { if (!z.g || z.g.length < 6) return; const k = kOf(z.g); if (!byG.has(k)) byG.set(k, []); if (!byG.get(k).some(q => q.id === z.id)) byG.get(k).push(z); });
  const clk = (t, g, col) => e => { let pl = null; try { pl = placing; } catch (x) {} if (pl && e && e.latlng) { map.fire('click', { latlng: e.latlng, layerPoint: e.layerPoint, containerPoint: e.containerPoint, originalEvent: e.originalEvent }); return; }
    if (Date.now() < suppressClickUntil || !t) return; selSet(selAip(t, g, col)); }; /* v0.90.0 : toucher = sélectionner (reste souligné jusqu'au prochain toucher) */
  byG.forEach(Zs => { const z0 = Zs[0], P0 = Zs.every(z => z.k === 'P'), col = P0 ? C_HOLE : C_AIP, t = Zs.map(aipInfo).join(' — '), P = aipLL(z0.g);
    L.polygon(P, { color: col, weight: 1.5, opacity: .8, dashArray: '6 6', fill: false, interactive: false }).addTo(fig);
    if (!Zs.every(z => z.sup)) aipHitLine(z0.g, t, col, clk(t, z0.g, col));
    Zs.filter(z => z.pt).forEach(z => L.circleMarker(LL(z.pt), { radius: 4, color: C_AIP, weight: 1.5, fillColor: C_AIP, fillOpacity: .6, opacity: .8, bubblingMouseEvents: false }).addTo(fig).on('click', clk(t, z0.g, col))); }); }
map.on('moveend', () => { if (!aipLooseAt || (sol && sol.ok)) return; const m = map.getCenter(); if (!zmtOf() && !isv().ptu && Calc.dist(aipLooseAt, { lat: m.lat, lng: m.lng }) > 30000) redraw(); });
function aipDraw(SH) { if (aipOff) return; const key = aipKey(); if (!key) { aipDrawLoose(SH); return; } let r = aipNow(), old = false;
  if (!r) { if (!aipPend) scheduleAip(); r = aipRes && aipRes.ok && aipRes.zid === current.id && aipRes.fid === ((aipFile() || {}).id || '') ? aipRes : null; if (!r) { aipDrawLoose(SH); return; } old = true; }
  if (!r.ok || !SH.aip) return;
  const avoid = []; try { sol.trace.forEach(p => avoid.push(map.latLngToContainerPoint(LL(p)))); [sol.vec.green, sol.vec.red].forEach(p => avoid.push(map.latLngToContainerPoint(LL(p)))); } catch (e) {}
  /* v0.83.0 (Henri, 22/12) : toucher le contour, le texte ou le point du centre d'une zone = bandeau noir avec son type, son nom et ses limites
     (comme les points d'activité). TOUTES les zones du fichier autour de la ZMT (prm.aipKm) sont dessinées en pointillé ; en trait plein, celles
     dont la trace affichée a besoin (inchangé). Les zones des autres traces de la zone de relaxation gardent leur texte « autres traces ». */
  const kOf = g => g.length + '|' + g[0] + '|' + g[1], byG = new Map(); (r.all || []).forEach(z => { if (!z.g || z.g.length < 6) return; const k = kOf(z.g); if (!byG.has(k)) byG.set(k, []); if (!byG.get(k).some(q => q.id === z.id)) byG.get(k).push(z); });
  /* PIÈGES : (a) les traits de toucher sont dans le calque des tracés, mais tout au fond (bringToBack) : vecteur, trace et poignées passent devant.
     v0.83.1 : PAS dans un calque à part sous les tracés : le dessin des tracés (svg plein écran) recouvrait ce calque et prenait tous les vrais
     clics (seul le texte, dans le calque des marqueurs, répondait) ; le déplacement de la carte à la main reste prioritaire (un glissement n'est pas un clic) ;
     (b) pendant une pose (ZMT, PTU, point…), un toucher sur une zone est rendu à la carte, sinon on ne pourrait rien poser sur un contour */
  const info = g => (byG.get(kOf(g)) || []).map(aipInfo).join(' — '), clk = (t, g, col) => e => { let pl = null; try { pl = placing; } catch (x) {}
    if (pl && e && e.latlng) { map.fire('click', { latlng: e.latlng, layerPoint: e.layerPoint, containerPoint: e.containerPoint, originalEvent: e.originalEvent }); return; }
    if (Date.now() < suppressClickUntil || !t) return; selSet(selAip(t, g, col)); }; /* v0.90.0 : toucher = sélectionner (reste souligné jusqu'au prochain toucher) */
  const supOnly = g => (byG.get(kOf(g)) || []).every(z => z.sup); /* v0.94.32 : zone d'un SUP AIP → texte et toucher tenus par son calque (plus de doublon) */
  const hit = (g, t, col) => { if (!t || supOnly(g)) return; aipHitLine(g, t, col || C_AIP, clk(t, g, col || C_AIP)); };
  const solid = new Set();
  r.proh.forEach(z => { solid.add(kOf(z.g)); const t = info(z.g); L.polygon(aipLL(z.g), { color: C_HOLE, weight: 2.5, fillColor: C_HOLE, fillOpacity: z.nom ? .18 : .07, interactive: false }).addTo(fig); hit(z.g, t, C_HOLE); edgeLabel(aipLL(z.g), `<b style="color:${C_HOLE}">⛔ ${esc(z.name)}</b><br>${esc(z.lim)}`, 8 * (z.name.length + 3), clk(t, z.g, C_HOLE)); });
  /* parachutages qui couvrent la trace affichée : trait plein, point bleu au centre (v0.81.0) */
  { const G = new Map(); (r.pje || []).forEach(z => { if (!G.has(z.id)) G.set(z.id, { z, lims: [] }); const g = G.get(z.id); if (!g.lims.includes(z.lim)) g.lims.push(z.lim); });
    G.forEach(({ z, lims }) => { solid.add(kOf(z.g)); const t = info(z.g); L.polygon(aipLL(z.g), { color: C_AIP, weight: 2.5, fillColor: C_AIP, fillOpacity: .05, interactive: false }).addTo(fig); hit(z.g, t);
      if (z.pt) L.circleMarker(LL(z.pt), { radius: 4, color: C_AIP, weight: 1.5, fillColor: C_AIP, fillOpacity: .95, bubblingMouseEvents: false }).addTo(fig).on('click', clk(t, z.g, C_AIP));
      const nm = z.name; edgeLabel(aipLL(z.g), `<b style="color:${C_AIP}">${esc(nm)}</b><br>${lims.map(esc).join('<br>')}`, 7 * Math.max(nm.length, ...lims.map(x => x.length)), clk(t, z.g, C_AIP)); }); }
  aipGroups(r).forEach(G => { solid.add(kOf(G.g)); const t = info(G.g); L.polygon(aipLL(G.g), { color: C_AIP, weight: 2.5, fillColor: C_AIP, fillOpacity: .05, interactive: false }).addTo(fig); hit(G.g, t); if (!G.L.every(z => z.sup)) edgeLabel(aipLL(G.g), G.L.map(z => `<b style="color:${C_AIP}">${esc(z.id)}</b> ${esc(z.lim)}`).join('<br>'), 7 * Math.max(...G.L.map(z => z.id.length + z.lim.length + 1)), clk(t, G.g, C_AIP)); });
  /* toutes les autres zones du secteur, à l'écran : pointillé (rouge pour une zone P), texte « autres traces » seulement pour celles des autres traces */
  { const B = map.getBounds().pad(0.3), famL = new Map(); (r.fam || []).forEach(z => { const k = kOf(z.g); if (!famL.has(k)) famL.set(k, []); famL.get(k).push(`<b style="color:${C_AIP}">${esc(z.id)}</b> ${esc(z.lim)}`); });
    (r.pjeFam || []).forEach(z => { const k = kOf(z.g); if (!famL.has(k)) famL.set(k, []); famL.get(k).push(`<b style="color:${C_AIP}">${esc(z.name)}</b><br>${esc(z.lim)}`); });
    byG.forEach((Z, k) => { if (solid.has(k)) return; const z0 = Z[0], b = z0.b; if (!b || b[2] < B.getSouth() || b[0] > B.getNorth() || b[3] < B.getWest() || b[1] > B.getEast()) return;
      const P0 = Z.every(z => z.k === 'P'), col = P0 ? C_HOLE : C_AIP, t = Z.map(aipInfo).join(' — ');
      L.polygon(aipLL(z0.g), { color: col, weight: 1.5, opacity: .8, dashArray: '6 6', fill: false, interactive: false }).addTo(fig); hit(z0.g, t, col);
      Z.filter(z => z.pt).forEach(z => L.circleMarker(LL(z.pt), { radius: 4, color: C_AIP, weight: 1.5, fillColor: C_AIP, fillOpacity: .6, opacity: .8, bubblingMouseEvents: false }).addTo(fig).on('click', clk(t, z0.g, col)));
      const fl = !Z.every(z => z.sup) && famL.get(k); if (fl) edgeLabel(aipLL(z0.g), `<span style="opacity:.8">${fl.join('<br>')}<br><small>autres traces</small></span>`, 7 * 28, clk(t, z0.g, col)); }); }
  /* v0.77.0 (Henri) : zone de posé alternative pas couverte à sa verticale → texte orange, sans fond, juste à côté d'elle */
  /* v0.94.21 (Henri, 26/12) : à l'écran, ces textes se chevauchaient quand la carte est dézoomée → masqués sous prm.aipAltZoom (Param.) ; Briefing et PDF inchangés */
  if (SH.alt && !old && map.getZoom() >= (+prm.aipAltZoom || 11)) (r.alts || []).forEach(a => L.marker(LL(a), { interactive: false, icon: L.divIcon({ className: 'aipalt', iconSize: [0, 0], html: `<span>${esc(a.txt)}</span>` }) }).addTo(fig));
  if (old && !aipFast()) return; /* résultat d'avant : hors d'un déplacement, seuls les contours restent en attendant le nouveau calcul */
  /* hors zone à la hauteur même de l'ISV : rouge plein ; seulement en dessous : rouge fin en pointillé */
  r.lines.forEach(Ln => { const P = Ln.P; if (P.length > 1) L.polyline(P.map(LL), Ln.nom ? { color: C_HOLE, weight: 6, opacity: .9, interactive: false } : { color: C_HOLE, weight: 3, opacity: .85, dashArray: '2 7', interactive: false }).addTo(fig); else if (Ln.nom) L.circleMarker(LL(P[0]), { radius: 4, color: C_HOLE, weight: 2, fillColor: C_HOLE, fillOpacity: .9, interactive: false }).addTo(fig); });
  { const h = r.holes.find(x => x.nom && !x.part) || r.holes.find(x => x.nom); if (h && h.mid) L.marker(LL(h.mid), { interactive: false, icon: dotIcon(C_HOLE, 8, 'hors zone', 'rel') }).addTo(fig); }
  r.act.filter(a => a.t !== 'Pje').forEach(a => L.circleMarker(LL(a.at), { radius: 5, color: C_AIP, weight: 1.5, fillColor: C_AIP, fillOpacity: .95 }) /* v0.82.1 / 0.82.2 (Henri, 22/12) : activités (treuil, planeur, voltige…) en point bleu plein comme le centre d'un parachutage ; PAS de liseré blanc (« on dirait ma position actuelle ») */.addTo(fig).on('click', () => { if (Date.now() < suppressClickUntil) return; toast(`${a.kind} · ${a.name} · ${a.lim}${a.ht ? ' · ' + a.ht : ''}`); })); }
/* v0.84.0 (Henri, 22/12) : zone touchée = son contour mis en évidence (trait épais, liseré blanc) le temps du bandeau (7 s), puis retiré ;
   hors de fig (qui est vidée à chaque dessin) pour rester affiché pendant un déplacement de la carte */
let zoneHiL = null, zoneHiT = null;
function zoneHi(g, col) { if (zoneHiL) { try { map.removeLayer(zoneHiL); } catch (e) {} zoneHiL = null; } clearTimeout(zoneHiT); if (!g || g.length < 6) return; const P = aipLL(g), R = P.concat([P[0]]);
  zoneHiL = L.layerGroup([L.polyline(R, { color: '#fff', weight: 8, opacity: .85, interactive: false }), L.polyline(R, { color: col || C_AIP, weight: 4.5, opacity: 1, interactive: false })]).addTo(map);
  zoneHiT = setTimeout(() => { if (zoneHiL) { try { map.removeLayer(zoneHiL); } catch (e) {} zoneHiL = null; } }, 7000); }
/* v0.83.0 : bandeau d'une zone touchée sur la carte : « Zone réglementée · R 201 B1 OLORON · SFC / FL 145 · horaires » */
const aipInfo = z => `${AIP.TYPE_T[z.t] || z.t} · ${z.id}${z.nm ? ' ' + z.nm : ''} · ${(z.v || []).map(AIP.volTxt).join(' ; ')}${z.v && z.v[0] && z.v[0].ht ? ' · ' + z.v[0].ht : ''}`;
/* texte d'une zone à activer : limites, horaires d'activation, jusqu'où l'ISV l'occupe */
const aipZoneT = z => `${z.lim}${z.nolim ? ' (limites non lues dans le fichier)' : ''}${z.ht ? ' · ' + z.ht : ''} · occupée ${z.top}`;
/* Prépa ISV : le bloc « Zones aériennes à activer » */
function aipFill() { const box = $('aipBox'); if (!box) return; const f = aipFile(), hasZ = (current.zrt || []).length > 0, r = aipNow(), H = [];
  const bulle = `<div class="bulle">ⓘ ${aipHelp()} <button class="aipPick">📂 Charger des fichiers</button></div>`;
  if (!f) H.push(`<p class="hint">Aucun fichier des zones de l'AIP n'est chargé pour ce lieu${hasZ ? ' : seules les ZRT importées sont prises en compte' : ''}.</p>`, bulle);
  else if (aipStale(f)) H.push(`<p class="hint"><b class="warn">⚠️ Le fichier chargé est celui du cycle du ${ZF.frDate(f.eff)} au ${ZF.frDate(f.end)} : il n'est pas en vigueur le ${ZF.frDate(current.when.slice(0, 10))}. Les zones ont pu changer : charge le cycle de la date du saut.</b></p>`, bulle);
  if (!sol || !sol.ok) H.push('<p class="hint">Pose la ZMT et le PTU : les zones à faire activer se calculent sur la trace.</p>');
  else if (f || hasZ) { if (!r) H.push('<p class="hint">Calcul en cours…</p>');
    else if (!r.ok) H.push(`<p class="hint"><b class="warn">⚠️ ${r.err === 'data' ? 'Les données du fichier des zones de l\'AIP ne sont pas sur ce téléphone : recharge le fichier.' : 'Calcul des zones impossible.'}</b></p>`);
    else { if (r.noData) H.push('<p class="hint"><b class="warn">⚠️ Les données du fichier des zones de l\'AIP ne sont pas sur ce téléphone : recharge le fichier. Seules les ZRT importées sont prises en compte.</b></p>');
      r.proh.forEach(z => H.push(`<p class="aipz bad"><b>⛔ ${esc(z.name)}</b> · zone interdite · ${esc(z.lim)}<br>${z.nom ? `Traversée par l'ISV : ${esc(z.where)}. Une zone P ne s'active pas : il faut l'accord de son gestionnaire, ou déplacer l'ISV.` : `Sous l'ISV (${esc(z.where)}) : la trace passe au-dessus, mais un para en secours peut y descendre.`}${z.rem ? `<br><span class="aipr">${esc(z.rem)}</span>` : ''}</p>`));
      if (r.need.length) { H.push(`<p class="aiph">À faire activer (${r.need.length}) :</p>`); r.need.forEach(z => H.push(`<p class="aipz"><b>${esc(z.name)}</b> · ${esc(aipZoneT(z))}<br>Couvre : ${esc(z.where)}${z.ges || z.tel ? `<br><span class="aipr">${z.ges ? `Gestionnaire : ${esc(z.ges)}` : ''}${z.ges && z.tel ? ' · ' : ''}${z.tel ? `tél. ${esc(z.tel)}` : ''}</span>` : ''}</p>`)); }
      { const N = r.holes.filter(h => h.nom), U = r.holes.filter(h => !h.nom);
        if (N.length) { H.push(`<p class="aiph bad">⚠️ Trace affichée hors de toute zone activable (trait rouge sur la carte, rouge sur la coupe) : il faut une ZRT par SUP AIP, ou déplacer l'ISV.</p>`); N.forEach(h => H.push(`<p class="aipz bad">${esc(h.txt)}</p>`)); }
        if (U.length) { H.push(`<p class="aiph bad">Sous l'ISV, rien d'activable :</p>`); U.forEach(h => H.push(`<p class="aipz bad">${esc(h.txt)}</p>`)); } }
      if (!r.holes.length && r.need.length) H.push('<p class="hint">Avec ces zones, la trace affichée est couverte : le vecteur de largage et la chute, puis la trace sous voile jusqu\'au PTU.</p>');
      if ((r.pje || []).length) { H.push('<p class="aiph">Couvert par le parachutage déclaré (rien à activer) :</p>'); r.pje.forEach(z => H.push(`<p class="aipz inf"><b>${esc(z.name)}</b> · ${esc(z.lim)}${z.ht ? ' · ' + esc(z.ht) : ''}${z.pt ? ` · compté sur ${z.rf ? `${fmt1(z.rr / 1000)} km (rayon du fichier)` : `${fmt1(+prm.aipPjeNm || 2)} NM (rayon par défaut)`} autour du terrain` : ''}</p>`)); }
      if ((r.fam || []).length || r.famOut) H.push(`<p class="hint">Pour information, les autres traces de la zone de relaxation${(r.fam || []).length ? ` passent aussi dans ${r.fam.map(z => esc(z.id)).join(', ')} (pointillé bleu sur la carte, pas à activer pour la trace affichée)` : ''}${r.famOut ? `${(r.fam || []).length ? ' ; ' : ' : '}${esc(r.famOut)}` : ''}.</p>`);
      if ((r.alts || []).length) { H.push('<p class="aiph">Zones de posé alternatives pas couvertes à leur verticale (texte orange sur la carte, hauteurs lues à l\'alti) :</p>'); const PT = new Map((isv().points || []).map(q => [q.id, q])); r.alts.forEach(a => H.push(`<p class="aipz inf"><b>${esc(PT.has(a.id) ? pointLabel(PT.get(a.id)) : 'Zone de posé')}</b> · ${esc(a.txt)}</p>`)); }
      if (!r.need.length && !r.holes.length && !r.proh.length) H.push('<p class="hint">Rien à couvrir.</p>');
      if (r.act.length) { H.push('<p class="aiph">Activités signalées à proximité (pour information) :</p>'); r.act.forEach(a => H.push(`<p class="aipz inf"><b>${esc(a.kind)} · ${esc(a.name)}</b> · ${esc(a.lim)}${a.ht ? ' · ' + esc(a.ht) : ''} · à ${a.d < 0.05 ? 'la verticale' : fmt1(a.d) + ' km'}</p>`)); }
      if (r.noGnd) H.push('<p class="hint">Altitudes du sol indisponibles : les limites « au-dessus du sol » (ASFC) sont comptées depuis le sol de la ZMT.</p>'); } }
  box.innerHTML = H.join(''); box.querySelectorAll('.aipPick').forEach(b => { b.onclick = () => { try { ZF.ui.pick(); } catch (e) { console.error(e); } }; }); }
/* Briefing (donc PDF) : paragraphe « Espace aérien » */
function aipBrief() { const r = aipNow(), R = []; if (!r || !r.ok) return R; /* v0.91.5 (Henri, 22/12) : toujours dans le Briefing, même si « Zones de l'AIP » est masqué sur la carte : le Briefing découle de la préparation, pas de l'affichage */
  r.proh.forEach(z => R.push(z.nom ? ['⚠️ Zone interdite traversée', `<b class="warn">${esc(z.name)} (${esc(z.lim)}) : ${esc(z.where)}</b>`] : ['Zone interdite sous l\'ISV', `${esc(z.name)} (${esc(z.lim)}) : ${esc(z.where)}`]));
  r.need.forEach(z => R.push([`À faire activer : ${esc(z.name)}`, `${esc(aipZoneT(z))} · ${z.cur ? 'couvre' : 'pas pour la trace affichée'} : ${esc(z.where)}${z.ges ? ` · gestionnaire : ${esc(z.ges)}` : ''}${z.tel ? ` · tél. ${esc(z.tel)}` : ''}`]));
  r.holes.forEach(h => R.push(h.nom ? ['⚠️ Hors zone', `<b class="warn">${esc(h.txt)}</b>`] : ['Sous l\'ISV, hors zone', esc(h.txt)]));
  (r.pje || []).forEach(z => R.push(['Couvert par le parachutage', `${esc(z.name)} (${esc(z.lim)}) : rien à activer`]));
  { const PT = new Map((isv().points || []).map(q => [q.id, q])); (r.alts || []).forEach(a => R.push([`Zone de posé ${esc(PT.has(a.id) ? pointLabel(PT.get(a.id)) : '')}`, esc(a.txt)])); } /* v0.78.0 (Henri) : le texte orange de la carte, aussi dans le Briefing et le PDF */
  return R; }
/* PDF : le paragraphe « Espace aérien » a sa propre page (la page 1 du Briefing est déjà pleine : une ligne de plus coupait les Points de l'ISV) */
/* v0.91.6 (Henri, 22/12) : page 2 au même format que la page 1 : la coupe de la trace en image à gauche (à la place de la carte), l'Espace aérien à droite */
async function cutImage(wmm, hmm, PXMM) { const c = cutPath(); if (!c || c.mode !== 'trace') return null;
  const pts = await cutSample(c, 0, c.tot, 300); if (!pts) return null; c.full = pts; c.pts = pts; c.v0 = 0; c.v1 = c.tot; c.e0 = elev0(); c.cur = null;
  const w = 520, h = Math.round(w * hmm / wmm), cv = document.createElement('canvas'), old = cutData, sh = current.show.aip;
  cutData = c; current.show.aip = true;
  try { drawCut(cv, { w, h, s: wmm * PXMM / w }); } finally { cutData = old; current.show.aip = sh; if (old) try { drawCut(); } catch (e) {} }
  return cv; }
async function aipPdfPage(doc, mapW, PXMM) { const sc = briefSections().find(x => x.aip); if (!sc || !sc.rows.length) return false;
  let cv = null; try { cv = await cutImage(mapW, 210, PXMM); } catch (e) { console.error(e); }
  if (cv) { const f = aipNow() && aipNow().file, sc2 = { ...sc, rows: sc.rows.concat([['Calcul', `Zones à faire activer : celles de la trace affichée. Volume compté : le vecteur de largage et la chute, puis la trace sous voile jusqu'au PTU, sur la largeur du couloir du contrôle du relief et jusqu'à ${fmtInt(+prm.aipUp || 0)} m au-dessus de la trace. Approche et dégagement de l'avion non comptés. Le parachutage déclaré d'un terrain compte comme couvert.${f ? ` Cycle AIRAC du ${ZF.frDate(f.eff)} au ${ZF.frDate(f.end)} (SIA).` : ''} Coupe à gauche : la trace (début → PTU), le relief et le volume entier de chaque zone.`]]) };
    doc.addPage('a4', 'landscape'); pdfBriefPage(doc, cv, mapW, [sc2], null, true); return true; }
  return aipPdfPageText(doc); }
function aipPdfPageText(doc) { const sc = briefSections().find(x => x.aip); if (!sc || !sc.rows.length) return false;
  const clean = t => String(t).replace(/[\u202f\u00a0\u2009]/g, ' ').replace(/−/g, '-').replace(/[⚠️⛔]/g, '').replace(/→/g, '->').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  doc.addPage('a4', 'landscape'); const x0 = 14, W = 297 - 28, kW = 74, fs = 10, lh = fs * 0.36 + 0.9; let y = 16;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(0); doc.text(clean(`${current.name} - ${isv().name}`), x0, y); y += 8;
  doc.setFontSize(11.5); doc.setTextColor(90, 100, 110); doc.text('ESPACE AÉRIEN', x0, y); y += 3; doc.setDrawColor(190); doc.line(x0, y, x0 + W, y); y += 5;
  sc.rows.forEach(([k, v]) => { doc.setFontSize(fs); doc.setFont('helvetica', 'bold'); const kk = doc.splitTextToSize(clean(k), kW - 4); doc.setFont('helvetica', 'normal'); const vv = doc.splitTextToSize(clean(v), W - kW), h = Math.max(kk.length, vv.length) * lh + 2.6;
    if (y + h > 200) { doc.addPage('a4', 'landscape'); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setTextColor(/^(Zone interdite traversée|Hors zone)/.test(clean(k)) ? 190 : 40, /^(Zone interdite traversée|Hors zone)/.test(clean(k)) ? 20 : 40, /^(Zone interdite traversée|Hors zone)/.test(clean(k)) ? 30 : 40); doc.text(kk, x0, y + lh * 0.8);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(0); doc.text(vv, x0 + kW, y + lh * 0.8); y += h; doc.setDrawColor(225); doc.line(x0, y - 1.2, x0 + W, y - 1.2); });
  y += 3; doc.setFontSize(7.5); doc.setTextColor(110); const f = aipNow() && aipNow().file;
  doc.text(doc.splitTextToSize(clean(`Zones à faire activer : celles de la trace affichée. Volume compté : le vecteur de largage et la chute, puis la trace sous voile jusqu'au PTU (ZPN comprise ; la ZDR est dans le couloir), sur la largeur du couloir du contrôle du relief et jusqu'à ${fmtInt(+prm.aipUp || 0)} m au-dessus de la trace ; pas en dessous. Approche et dégagement de l'avion non comptés. Le parachutage déclaré d'un terrain (ENR 5.5) compte comme couvert.${f ? ` Zones de l'AIP : cycle AIRAC du ${ZF.frDate(f.eff)} au ${ZF.frDate(f.end)} (source : SIA).` : ''} Les horaires sont ceux de l'AIP : l'activation reste à demander au gestionnaire.`), W), x0, y);
  doc.setTextColor(0); return true; }
/* coupe de la trace : la tranche de chaque zone à activer (bleu très léger, nom) et ce qui n'est couvert par rien (rouge).
   v0.87.0 (Henri, 22/12/2026) : TOUT le volume de chaque zone, du plancher (ou du sol) au plafond (ou au haut de la coupe pour UNL), partout
   où la coupe est dans son contour, même loin au-dessus ou au-dessous de la trace, avec son contour ; toucher son nom = bandeau, volume
   souligné sur la coupe et contour souligné sur la carte (7 s). Avant : tranche coupée au haut de la colonne de la trace. */
let cutLabs = [], cutHiZ = null, cutHiT = null;
function aipCut(g, G, c) { cutLabs = []; const r = aipNow(); if (!r || !r.ok || !current.show.aip || !r.cut.length) return; const { X, Y } = G, K = c.tot / Math.max(1, r.tot), St = r.cut, n = St.length, half = i => [i ? (St[i - 1].s + St[i].s) / 2 : St[i].s, i < n - 1 ? (St[i].s + St[i + 1].s) / 2 : St[i].s];
  const ids = []; St.forEach(q => q.cov.forEach(v => { if (!ids.includes(v.id)) ids.push(v.id); }));
  const top = G.hi, ceil = v => { const c = v.c != null ? v.c : v.b; return c > top ? top + 60 : c; }, /* plafond au-dessus de la coupe (UNL…) : dessiné hors du cadre, donc pas de faux plafond */ flo = (v, q) => Math.max(G.lo, v.a);
  g.save(); g.beginPath(); g.rect(G.pad.l, G.pad.t, G.W - G.pad.l - G.pad.r, G.H - G.pad.t - G.pad.b); g.clip();
  St.forEach((q, i) => { const [a, b] = half(i), x0 = X(a * K), x1 = X(b * K); if (x1 < G.pad.l - 2 || x0 > G.W) return;
    q.hole.forEach(h => { g.fillStyle = 'rgba(255,23,68,.30)'; g.fillRect(x0, Y(h[1]), Math.max(1, x1 - x0 + 0.6), Y(Math.max(G.lo, h[0])) - Y(h[1])); });
    q.cov.forEach(v => { if (ceil(v) <= flo(v, q)) return; g.fillStyle = 'rgba(61,139,255,.10)'; g.fillRect(x0, Y(ceil(v)), Math.max(1, x1 - x0 + 0.6), Y(flo(v, q)) - Y(ceil(v))); }); });
  /* contour du volume de chaque zone : haut (plafond), bas (plancher, s'il n'est pas au sol), côtés aux entrées et sorties du contour */
  const runsOf = id => { let run = null; const runs = []; St.forEach((q, i) => { const v = q.cov.find(x => x.id === id); if (v) { if (!run) runs.push(run = { i0: i, i1: i }); run.i1 = i; } else run = null; }); return runs; };
  const outline = (id, R0) => { const P = []; for (let i = R0.i0; i <= R0.i1; i++) { const v = St[i].cov.find(x => x.id === id), [a, b] = half(i); P.push([X(a * K), Y(ceil(v))], [X(b * K), Y(ceil(v))]); }
    const B = []; for (let i = R0.i1; i >= R0.i0; i--) { const v = St[i].cov.find(x => x.id === id), [a, b] = half(i); B.push([X(b * K), Y(flo(v, St[i]))], [X(a * K), Y(flo(v, St[i]))]); } return P.concat(B); };
  const strokePoly = P => { g.beginPath(); P.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); };
  ids.forEach(id => runsOf(id).forEach(R0 => { g.strokeStyle = 'rgba(61,139,255,.75)'; g.lineWidth = 1.1; strokePoly(outline(id, R0)); }));
  if (cutHiZ && Date.now() < cutHiZ.until && ids.includes(cutHiZ.id)) runsOf(cutHiZ.id).forEach(R0 => { const P = outline(cutHiZ.id, R0); g.strokeStyle = '#fff'; g.lineWidth = 5; strokePoly(P); g.strokeStyle = C_AIP; g.lineWidth = 2.6; strokePoly(P); });
  g.font = 'bold 10px -apple-system,system-ui,sans-serif'; g.textAlign = 'left';
  const boxes = [];
  ids.forEach(id => runsOf(id).forEach(R0 => { const x0 = X(half(R0.i0)[0] * K), x1 = X(half(R0.i1)[1] * K);
      /* nom : au début de la partie visible ; tranche posée sur une autre → juste au-dessus de son plancher, tranche qui part du sol → juste sous son plafond ;
         décalé vers la droite tant qu'il chevauche un nom déjà écrit, abandonné s'il ne tient pas dans sa tranche */
      const w = g.measureText(id).width, xs = Math.max(x0, G.pad.l) + 4; for (let xa = xs; xa + w + 4 <= x1; xa += 14) {
        const i = St.findIndex((q, j) => j >= R0.i0 && j <= R0.i1 && X(half(j)[1] * K) >= xa); if (i < 0) break; const v = St[i].cov.find(x => x.id === id); if (!v) break;
        const y = v.a > St[i].lo + 2 ? Y(v.a) - 5 : Math.max(G.pad.t + 10, Y(ceil(v)) + 12); if (y < Y(ceil(v)) + 9 || y > Y(Math.max(G.lo, v.a)) - 1) continue; /* pas la place dans la hauteur de la tranche ici */
        if (boxes.some(q => xa < q.x + q.w + 6 && xa + w + 6 > q.x && Math.abs(q.y - y) < 12)) continue;
        boxes.push({ x: xa, y, w }); cutLabs.push({ id, x: xa, y, w }); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(id, xa, y); g.fillStyle = C_AIP; g.fillText(id, xa, y); break; } }));
  g.restore(); g.font = '10px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; }
/* toucher le nom d'une zone sur la coupe (marge de 8 px autour du texte) */
function cutHitLab(clientX, clientY) { const r = $('cutCv').getBoundingClientRect(), x = clientX - r.left, y = clientY - r.top; const L0 = cutLabs.find(b => x >= b.x - 8 && x <= b.x + b.w + 8 && y >= b.y - 16 && y <= b.y + 8); return L0 ? L0.id : null; }
function cutZoneTap(id) { const r = aipNow(), z = r && r.all ? r.all.find(x => x.id === id) : null; toast(z ? aipInfo(z) : id, 7000); if (z && z.g) zoneHi(z.g);
  cutHiZ = { id, until: Date.now() + 7000 }; clearTimeout(cutHiT); cutHiT = setTimeout(() => { cutHiZ = null; if (cutData) drawCut(); }, 7050); if (cutData) drawCut(); }
/* ===== v0.73.0 (Henri, 10/12/2026) : SOMMETS PROPOSÉS =====
   Bouton « Proposer les sommets » de l'étape Coupe et sommets. Profil = terrain le plus haut du couloir de contrôle du relief (relief.stn,
   même couloir et même fin au point 500). Deux règles, toujours ensemble (Henri : pas de choix) :
   1. vrai sommet : il domine son entourage d'au moins prm.sumProm (300 m) ; les reliefs de X / 2 à X sont montrés en gris (choix de Claude : en dessous, trop de bosses) — « relief propre » (prominence) mesuré sur ce profil : on
      descend de chaque côté jusqu'à un point plus haut (ou au bout du profil), base = le plus haut des deux creux. Un seul sommet par
      massif découle de la règle (une pointe secondaire ne domine pas son col de 300 m).
   2. tri : en partant de l'OUV, un sommet B est écarté s'il est couvert par un sommet A déjà retenu : écart trace-sommet de B ≥ écart de A
      + prm.sumGlide (20 %) de la descente de la trace entre A et B (voile moins bonne que prévu). Qui passe A passe alors B.
   Pas de filtre sur l'écart à la trace (Henri : un para peut finir 2 000 m sous la trace après une procédure de secours, et doit aller le
   plus loin possible). Les sommets retenus sont posés comme des S ordinaires (violets, points d'alerte habituels) ; un sommet déjà posé
   à moins de prm.sumDup m n'est pas doublé (choix de Claude : 600 m). Les écartés sont montrés en gris sur la coupe, sans étiquette (v0.73.2),
   tant que la trace n'a pas bougé (sumProp, en mémoire seulement). Coupe : appui bref sur un S = proposer de le supprimer ; sur un écarté
   = proposer de l'ajouter (choix de Claude). */
var sumProp = null;
function sumPeaks(stn) { const V = stn.filter(q => q.z != null), z = V.map(q => q.z), n = z.length, out = [];
  for (let i = 1; i < n - 1; i++) { if (!(z[i] > z[i - 1])) continue; let j = i; while (j + 1 < n && z[j + 1] === z[i]) j++; if (j + 1 >= n || !(z[j + 1] < z[i])) continue;
    let lm = z[i], a = i - 1; while (a >= 0 && z[a] <= z[i]) { lm = Math.min(lm, z[a]); a--; }
    let rm = z[i], b = j + 1; while (b < n && z[b] <= z[i]) { rm = Math.min(rm, z[b]); b++; }
    out.push(Object.assign({}, V[i], { prom: z[i] - Math.max(lm, rm) })); i = j; }
  return out; }
function sumChoose(r, S) {
  const T = S.trace, e0 = S.elev0, X = Math.max(0, +prm.sumProm || 0), P = Math.max(0, +prm.sumGlide || 0) / 100, keep = [], rej = [];
  sumPeaks(r.stn).forEach(pk => { if (pk.tl == null) return; const h = Calc.pointAt(T, pk.s).h, gap = h + e0 - pk.z, q = Object.assign(pk, { h, gap, lat: pk.tl, lng: pk.tg });
    if (pk.prom < X) { if (pk.prom >= X / 2) rej.push(Object.assign(q, { why: `domine de ${fmtInt(pk.prom)} m` })); return; }
    const A = keep.find(a => gap >= a.gap + P * Math.max(0, a.h - h)); if (A) { rej.push(Object.assign(q, { why: `couvert par le sommet ${fmtInt(A.z)} m`, by: A })); return; }
    keep.push(q); });
  /* v0.94.18 (Henri, 26/12) : un sommet sur le point haut du réglage altimétrique (point O, altiVals().max) ne sert à rien : écarté d'office,
     en gris avec la raison. « Sur » = à moins de prm.sumDup (600 m, même distance que « déjà posé ») : choix de Claude. */
  const av = altiVals(), O = av && av.max, dO = Math.max(50, +prm.sumDup || 600);
  if (O) keep.slice().forEach(q => { if (Calc.dist(q, O) >= dO) return; keep.splice(keep.indexOf(q), 1); rej.push(Object.assign(q, { ar: 1, why: 'point haut du réglage altimétrique' })); });
  /* v0.94.19 (Henri, 26/12) : règle générale (remplace celle de la v0.94.17, limitée aux sommets DANS une zone délicate). Un sommet
     proposé qui partage son point d'alerte avec une contrainte plus restrictive (fin de zone délicate, sommet posé à la main, autre
     sommet proposé) ne sert à rien : le point d'alerte garde la valeur de la plus restrictive. Même regroupement que traceMini (point k
     de chaque cible, une cible dont le point tombe avant la cible la plus lointaine du groupe rejoint le groupe), même exigence calculée
     au point du groupe. Dans chaque groupe, seul le plus contraignant est gardé (aucun sommet si c'est une zone ou un sommet posé à la
     main) ; les autres sont écartés (gris, q.zr = 1, avec la raison). On recommence tant qu'un retrait change les groupes.
     NE PAS revenir à une règle limitée aux zones délicates. */
  const mg = +prm.sumMargin || 0, cum = [0]; for (let i = 1; i < T.length; i++) cum.push(cum[i - 1] + Calc.dist(T[i - 1], T[i]));
  const need = (el, n, kk) => el + mg - e0 + (T[kk].h - n.h) - sautDrop(T, kk, n.seg);
  const Z = zdPairs().map(z => { const nd = Calc.nearestOn(T, z.d), nf = Calc.nearestOn(T, z.f), first = nd.s <= nf.s;
    return { s0: Math.min(nd.s, nf.s), s1: Math.max(nd.s, nf.s), k: sumVertex(T, first ? z.d : z.f).k, fin: first ? z.f : z.d, nF: first ? nf : nd, nm: pointLabel(first ? z.d : z.f).replace('-DEB', '') }; });
  const kOf = n => { const Q = Z.find(q => n.s >= q.s0 - 1 && n.s <= q.s1 + 1); return Q ? Q.k : null; };
  const fixed = []; Z.forEach(Q => { if (typeof Q.fin.elev === 'number') fixed.push({ k: Q.k, sT: Q.s1, nd: kk => need(Q.fin.elev, Q.nF, kk), who: `la fin de ${Q.nm}` }); });
  isv().points.forEach(P => { if (P.auto !== 'S' || P.prop || typeof P.elev !== 'number') return; const n = Calc.nearestOn(T, P), kz = kOf(n);
    fixed.push({ k: kz != null ? kz : sumVertex(T, P).k, sT: n.s, nd: kk => need(P.elev, n, kk), who: `le sommet ${pointLabel(P)} (${fmtInt(P.elev)} m)` }); });
  keep.forEach(q => { const n = q._n = Calc.nearestOn(T, q), kz = kOf(n); q._k = kz != null ? kz : sumVertex(T, q).k; });
  for (let pass = 0; pass < 20; pass++) {
    const items = fixed.concat(keep.map(q => ({ k: q._k, sT: q._n.s, nd: kk => need(q.z, q._n, kk), who: `le sommet ${fmtInt(q.z)} m`, q })));
    items.sort((u, v) => u.k - v.k || u.sT - v.sT);
    const G = []; items.forEach(it => { const g = G[G.length - 1]; if (g && it.k >= g.k && (it.k === g.k || (cum[it.k] < g.reach - 1e-6 && it.sT <= g.reach + 1e-6))) { g.items.push(it); g.reach = Math.max(g.reach, it.sT); } else G.push({ k: it.k, reach: it.sT, items: [it] }); });
    let out = 0; G.forEach(g => { if (g.items.length < 2) return; const best = g.items.reduce((a, b) => b.nd(g.k) > a.nd(g.k) ? b : a);
      g.items.forEach(it => { if (it === best || !it.q) return; keep.splice(keep.indexOf(it.q), 1); out++;
        rej.push(Object.assign(it.q, { zr: 1, why: `même point d'alerte que ${best.who}, plus contraignant` })); }); });
    if (!out) break; }
  return { keep, rej }; }
async function proposeSummits() {
  if (!sol || !sol.ok) { toast('Pas encore de trace'); return; } if (document.body.classList.contains('relbusy')) return;
  const I = isv(), S0 = sol; toast('Recherche des sommets sous la trace…');
  let r = relNow(); if (!r || !r.ok) { try { r = await reliefOf(S0, I); } catch (e) { r = null; } }
  if (!r || !r.ok) { toast('Sommets impossibles à proposer : altitudes indisponibles (carte des altitudes de la zone, ou Internet)'); return; }
  if (sol !== S0) { toast('La trace a changé pendant la recherche : relance « Proposer les sommets »'); return; }
  const { keep, rej } = sumChoose(r, S0), dup = Math.max(50, +prm.sumDup || 600); let added = 0, had = 0, gone = 0;
  /* v0.94.17 : un sommet PROPOSÉ avant (prop) et maintenant écarté parce qu'il est dans une zone délicate est retiré ; un sommet posé à la main reste */
  rej.filter(q => q.zr || q.ar).forEach(q => { const i = I.points.findIndex(p => p.auto === 'S' && p.prop && Calc.dist(p, q) < dup); if (i >= 0) { I.points.splice(i, 1); gone++; } });
  keep.forEach(q => { if (I.points.some(p => p.auto === 'S' && Calc.dist(p, q) < dup)) { had++; return; }
    I.points.push({ id: uid('q'), kind: 'free', auto: 'S', name: 'S', lat: q.lat, lng: q.lng, color: '#ffffff', elev: Math.round(q.z), sig: traceSig(), prop: 1 }); added++; });
  sumProp = { sig: traceSig(), rej }; persist(); redraw(); fillInputs(); syncSumWarn(); try { syncSteps(); } catch (e) {}
  await openCut();
  /* v0.94.20 : message refait (Henri, capture 26/12) : « Aucun sommet ne domine son entourage » s'affichait alors que des sommets avaient
     été écartés pour une autre raison, et le total des écartés se lisait comme une catégorie de plus. Maintenant : retenus, puis
     « Écartés (en gris) : » avec le détail par raison (la somme = le nombre de sommets gris). */
  const nz = rej.filter(q => q.zr).length, na = rej.filter(q => q.ar).length, no = rej.length - nz - na, pl = (n, a, b) => (n > 1 ? b : a);
  const t = keep.length ? `${keep.length} sommet${pl(keep.length, '', 's')} retenu${pl(keep.length, '', 's')}${had ? ` (dont ${had} déjà posé${pl(had, '', 's')})` : ''}`
    : rej.length ? 'Aucun sommet retenu' : 'Aucun sommet ne domine son entourage d\'au moins ' + fmtInt(+prm.sumProm || 0) + ' m';
  const why = [nz ? `${nz} ${pl(nz, 'partage son', 'partagent leur')} point d'alerte avec plus contraignant` : '', na ? `${na} sur le point haut du réglage altimétrique` : '',
    no ? `${no} ${pl(no, 'couvert', 'couverts')} par un autre sommet ou trop peu ${pl(no, 'dominant', 'dominants')}` : ''].filter(Boolean);
  const msg = `${t}.${why.length ? ` Écartés (en gris) : ${why.join(' ; ')}.` : ''}${gone ? ` ${gone} déjà proposé${pl(gone, '', 's')} ${pl(gone, 'retiré', 'retirés')} de la carte.` : ''} Appui sur un sommet pour le supprimer${rej.length ? ', sur un sommet gris pour l\'ajouter' : ''}.`;
  /* v0.94.16 (Henri, 26/12) : le message s'affichait deux fois (bulle + texte de la coupe), la bulle cachant les sommets → bulle seulement si la coupe est fermée */
  if (cutData) $('cutInfo').textContent = msg; else toast(msg); }
const sumRejNow = () => (sumProp && sol && sol.ok && sumProp.sig === traceSig() ? sumProp.rej : []);
async function sumTap(S) { const k = await choose(`${pointLabel(S)} : sommet à ${fmtInt(S.elev)} m. Le supprimer ?`, [['del', 'Supprimer ce sommet']]);
  if (k !== 'del') return; delPoint(S); syncSumWarn(); try { syncSteps(); } catch (e) {} if (cutData) { drawCut(); cutText(cutData.cur); } toast('Sommet supprimé'); }
async function sumRejTap(q) { const k = await choose(`Sommet écarté (${fmtInt(q.z)} m${q.why ? ', ' + q.why : ''}). L'ajouter quand même ?`, [['add', 'Ajouter ce sommet']]);
  if (k !== 'add') return; const I = isv(); I.points.push({ id: uid('q'), kind: 'free', auto: 'S', name: 'S', lat: q.lat, lng: q.lng, color: '#ffffff', elev: Math.round(q.z), sig: traceSig(), prop: 1 });
  if (sumProp) sumProp.rej = sumProp.rej.filter(x => x !== q); persist(); redraw(); syncSumWarn(); try { syncSteps(); } catch (e) {} if (cutData) { drawCut(); cutText(cutData.cur); } toast('Sommet ajouté'); }
function cutHitRej(clientX, clientY) { const c = cutData, L = sumRejNow(); if (!c || c.mode !== 'trace' || !L.length) return null;
  const r = $('cutCv').getBoundingClientRect(), G = cutGeom(), x = clientX - r.left, y = clientY - r.top; let best = null, bd = 18;
  L.forEach(q => { const d = cutDOf(q), dd = Math.hypot(G.X(d) - x, G.Y(q.z - c.e0) - y); if (dd < bd) { bd = dd; best = q; } }); return best; }
/* v0.22.0 (Henri) : si la trace a bougé depuis la pose d'un sommet S, bandeau d'alerte sur la carte pour revérifier les sommets
   (ils ne sont peut-être plus sur le point le plus haut sous la trace). S.sig = empreinte de la trace à la pose (ou à l'acquittement). */
function traceSig() { if (!sol || !sol.ok) return ''; let h = 0; const s = sol.trace.map(q => q.lat.toFixed(5) + ',' + q.lng.toFixed(5)).join(';'); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; const sig = String(h); routeKeep(sig, s); return sig; }
/* v0.51.3 (Henri, 24/11) : « la trace a bougé » seulement quand la ROUTE AU SOL a vraiment bougé. Avant, la moindre différence de la
   signature (un point du haut retiré quand l'ouverture est abaissée, une hauteur qui change quand la ZMT bouge : écart mesuré 1 à 9 m)
   remettait toutes les étapes faites en « à revérifier ». Chaque signature garde sa route (I.rts) ; deux signatures sont « la même
   trace » si chaque point de la nouvelle est à moins de prm.routeTol (50 m, Param) de l'ancienne route. Raccourcie par le haut = même
   trace ; rallongée par le haut (nouveau terrain) = trace déplacée. NE PAS revenir à une comparaison stricte des signatures. */
function routeKeep(sig, s) { const I = isv(); if (!I) return; const R = I.rts = I.rts || {}; if (R[sig] === s) return; R[sig] = s;
  const keys = Object.keys(R); if (keys.length <= 12) return; const used = new Set([sig, I.sumSig]); Object.values(I.steps || {}).forEach(r => r && used.add(r.sig)); (I.points || []).forEach(q => used.add(q.sig));
  keys.forEach(k => { if (!used.has(k)) delete R[k]; }); }
const sigMem = new Map();
function sigSame(a, b) { if (a === b) return true; if (!a || !b) return false; const R = isv().rts || {}, ra = R[a], rb = R[b]; if (!ra || !rb) return false;
  const tol = Math.max(1, +prm.routeTol || 50), k = a + '|' + b + '|' + tol; if (sigMem.has(k)) return sigMem.get(k);
  const P = s => s.split(';').map(x => { const [lat, lng] = x.split(',').map(Number); return { lat, lng, h: 0 }; }), A = P(ra), B = P(rb);
  const v = B.every(p => Calc.nearestOn(A, p).d <= tol); if (sigMem.size > 500) sigMem.clear(); sigMem.set(k, v); return v; }
const C_WARN = '#ff8c00'; /* v0.23.0 : sommet S pas revérifié depuis que la trace a bougé (et son point de passage) → orange */
/* v0.52.7 (Henri, 26/11) : un sommet S ou une zone délicate n'est « à revérifier » que si la trace a bougé de plus de prm.routeTol (50 m)
   SUR SA PORTION : du point d'alerte au sommet, ou du point d'alerte de la zone délicate à la fin de la zone. Ailleurs, rien. */
const locMem = new Map();
function sStale(q) { if ((q.auto !== 'S' && q.kind !== 'zd') || !q.sig || !sol || !sol.ok) return false; const s = traceSig(); if (!s || sigSame(q.sig, s)) return false;
  const T = sol.trace, R = (isv().rts || {})[q.sig]; if (!R) return true;
  let s0, s1; const vS = k => Calc.nearestOn(T, T[k]).s;
  if (q.kind === 'zd') { const z = zdPairs().find(z => z.d.zid === q.zid); if (!z || !z.f) return false; const a = sOf(T, z.d), b = sOf(T, z.f), deb = a <= b ? z.d : z.f; s0 = vS(sumVertex(T, deb).k); s1 = Math.max(a, b); }
  else { s0 = vS(sumVertex(T, q).k); s1 = sOf(T, q); }
  if (s1 < s0) [s0, s1] = [s1, s0];
  const tol = Math.max(1, +prm.routeTol || 50), key = q.sig + '|' + s + '|' + q.id + '|' + Math.round(s0) + '|' + Math.round(s1) + '|' + tol; if (locMem.has(key)) return locMem.get(key);
  const old = R.split(';').map(x => { const [lat, lng] = x.split(',').map(Number); return { lat, lng, h: 0 }; });
  let bad = false; for (let x = s0; x <= s1 + 0.1 && !bad; x += Math.max(10, Math.min(50, (s1 - s0) / 200 || 50))) { const p = Calc.pointAt(T, Math.min(x, s1)); if (Calc.nearestOn(old, p).d > tol) bad = true; }
  if (locMem.size > 500) locMem.clear(); locMem.set(key, bad); return bad; }
function syncSumWarn() {
  const sig = traceSig(), I = isv(), S = I.points.filter(q => q.auto === 'S' || q.kind === 'zd');
  if (sig) S.forEach(q => { if (!q.sig) q.sig = sig; });
  /* v0.42.2 : la signature englobe le point du haut ; si la ROUTE est la même que la dernière fois où tout était à jour (Vect. auto,
     changement de FL, vecteur rentré…), les sommets S et zones délicates qui étaient à jour le restent */
  if (sig && I.sumSig && I.sumSig !== sig && I.sumRoute && sameRoute(I.sumRoute)) { S.forEach(q => { if (q.sig === I.sumSig) q.sig = sig; }); I.sumSig = sig; I.sumRoute = traceGrid(); }
  if (sig && S.every(q => sigSame(q.sig, sig))) { I.sumSig = sig; I.sumRoute = traceGrid(); }
  /* v0.52.7 (Henri, 26/11) : le bandeau orange dit seulement « La trace a bougé » (route au sol écartée de plus de prm.routeTol depuis le
     dernier OK) ; ce sont les bandeaux jaunes des étapes qui disent quoi revérifier. OK = bandeau lu (ne valide aucune étape). */
  let SLm = []; try { SLm = stepList(); } catch (e) { SLm = []; } /* appelé avant la déclaration de STEPS au chargement (TDZ) */
  const moved = !!sig && !(I.trkAck && sigSame(I.trkAck, sig)) && SLm.some(st => st.mv && (stepHost(st).steps || {})[st.id] && (stepHost(st).steps || {})[st.id].s === 'done' && stepMoved(st, stepHost(st).steps[st.id])); /* seulement si une étape faite est à revérifier parce qu'il a VRAIMENT bougé quelque chose */
  $('sumWarn').querySelector('span').textContent = '⚠️ La trace a bougé';
  $('sumWarn').classList.toggle('hidden', !moved); try { placeRelWarn(); } catch (e) {}
}
$('sumOk').addEventListener('click', () => { const sig = traceSig(); isv().trkAck = sig; persist(); syncSumWarn(); redraw(); });
$('cutProp').addEventListener('click', () => proposeSummits());
$('relSee').addEventListener('click', () => seeRelief()); $('relFix').addEventListener('click', () => relFix());
const miniTag = (M, i) => M[i] != null ? `-MINI${M[i]}` : '';
const ptElevAsked = new Set();
/* v0.28.0 (Henri) : zone alternative nommée toute seule selon sa position (nom gardé tant qu'il n'est pas forcé, pt.nameAuto) :
   LONG = projection sur l'axe de la trace au-delà du PTU ; COURT = projection avant le PTU et à moins de prm.courtKm de la ZMT. */
function altPos(p) { /* position d'une zone alternative : OSO (à moins de prm.osoKm du point jaune le plus proche), LONG (projection au-delà du PTU), COURT (avant le PTU, à moins de prm.courtKm de la ZMT) */
  const r = { oso: false, court: false, long: false }; if (!sol || !sol.ok || sol.trace.length < 2) return r;
  const Y = greyPoints() || []; /* greyPoints = points JAUNES (arrivée au sol après la dérive sous voile) */
  r.oso = Y.some(y => { const q = Calc.toLocal(y, p); return Math.hypot(q.x, q.y) <= (+prm.osoKm || 0) * 1000; });
  const T = sol.trace, a = Calc.toLocal(T[0], T[T.length - 1]), L0 = Math.hypot(a.x, a.y) || 1, q = Calc.toLocal(T[0], p), t = (q.x * a.x + q.y * a.y) / L0;
  if (t > L0) r.long = true;
  else if (zmtOf()) { const z = Calc.toLocal(zmtOf(), p); r.court = Math.hypot(z.x, z.y) <= (+prm.courtKm || 0) * 1000; }
  return r;
}
function altAutoName(p) { const r = altPos(p); return r.oso ? 'OSO' : r.long ? 'LONG' : r.court ? 'COURT' : 'INT'; } /* v0.42.2 (Henri) : ni OSO, ni long, ni court → INT (INT1, INT2… si homonymes, même règle que les autres) */ /* v0.29.0 : OSO ajouté (règle validée par Henri : 2 km autour du point jaune le plus proche, réglable) */
function ptName(pt) { return String((pt.kind === 'alt' && (pt.nameAuto || !String(pt.name || '').trim()) ? altAutoName(pt) : pt.name) || '').trim(); } /* v0.42.2 : zone alternative sans nom = nom automatique */
/* v0.42.2 : rang d'un point le long de la trace (de l'OUV vers la ZMT), prolongé au-delà des deux bouts : deux points au-delà du PTU
   (LONG) ne sont plus à égalité, le plus proche du PTU passe avant. */
function ordOn(T, q) { /* v0.45.0 : même chose pour n'importe quelle polyligne T (route complète de « Rentrer le long de la trace ») */
  const n = Calc.nearestOn(T, q), k = T.length - 1;
  let L = 0; for (let i = 1; i <= k; i++) L += Calc.dist(T[i - 1], T[i]);
  const along = (A, B) => { const u = Calc.toLocal(A, B), l = Math.hypot(u.x, u.y) || 1, v = Calc.toLocal(B, q); return (v.x * u.x + v.y * u.y) / l; };
  if (n.s >= L - 0.5) return L + Math.max(0, along(T[k - 1], T[k])); if (n.s <= 0.5) return -Math.max(0, along(T[1], T[0])); return n.s; }
function trOrd(q) { return !sol || !sol.ok || sol.trace.length < 2 ? 0 : ordOn(sol.trace, q); }
function ptNum(pt) {
  if (pt.kind === 'zd') { /* v0.28.0 : ZD1-DEB / ZD1-FIN, ZD2-… numérotées par zone dans le sens de la trace */
    if (!sol || !sol.ok) return ''; const Z = zdPairs().map(z => ({ zid: z.d.zid, s: Math.min(Calc.nearestOn(sol.trace, z.d).s, Calc.nearestOn(sol.trace, z.f).s) })).sort((a, b) => a.s - b.s);
    return Z.length < 2 ? '' : String(Z.findIndex(z => z.zid === pt.zid) + 1); }
  const nm = ptName(pt); if (!nm) return '';
  const sf = ptSuffix(pt), pts = isv().points, grp = pts.filter(q => q.kind !== 'zd' && ptName(q) === nm && ptSuffix(q) === sf); if (grp.length < 2) return '';
  const pos = q => (sol && sol.ok && sol.trace.length > 1) ? trOrd(q) : pts.indexOf(q);
  grp.sort((a, b) => pos(a) - pos(b) || pts.indexOf(a) - pts.indexOf(b));
  return String(grp.indexOf(pt) + 1);
}
function pointLabel(pt) { const nm = ptName(pt), sf = ptSuffix(pt); return `${nm}${ptNum(pt)}${sf ? (nm ? '-' : '') + sf : ''}`; } /* v0.20.0 : tiret au lieu de l'espace (« ALT2-P12 », « S-4338 ») */
/* Les autres équipes du même passage, en plus fin ; toucher leur vecteur ouvre leur ISV. Une équipe pas encore posée n'a pas de trace. */
/* v0.51.2 (Henri) : toucher le vecteur, la trace, le PTU ou la ZMT d'une autre équipe du passage la sélectionne (sans changer le zoom).
   Pendant une pose (placing), le toucher est rendu à la carte : toucher la ZMT d'une autre équipe doit pouvoir la reprendre. */
function pickTeam(id) { return ev => { L.DomEvent.stop(ev); if (Date.now() < suppressClickUntil) return; if (placing) { map.fire('click', { latlng: ev.latlng, originalEvent: ev.originalEvent }); return; } openIsv(id); }; }
function drawOthers(I, light) { passOthers(light).forEach(o => { const s2 = o.sol, vl2 = [LL(s2.vec.green), LL(s2.vec.red)];
    if (s2.ok) { L.polyline(s2.trace.map(LL), { color: '#000', weight: 4, opacity: .35, interactive: false }).addTo(fig); L.polyline(s2.trace.map(LL), { color: C_TRACE, weight: 2, opacity: .85, dashArray: '7 6', interactive: false }).addTo(fig);
      L.polyline(s2.trace.map(LL), { color: '#fff', weight: 22, opacity: 0, interactive: true }).on('click', pickTeam(o.I.id)).addTo(fig); }
    L.polyline(vl2, { color: '#fff', weight: 6, opacity: .8, interactive: false }).addTo(fig); L.polyline(vl2, { color: '#000', weight: 3, interactive: false }).addTo(fig);
    L.marker(vl2[0], { interactive: false, icon: dotIcon(C_START, 8, '') }).addTo(fig); L.marker(vl2[1], { interactive: false, icon: dotIcon(C_END, 8, '') }).addTo(fig);
    L.marker(vl2[1], { interactive: false, icon: L.divIcon({ className: 'dot', html: `<b style="color:#fff">É${tl(o.n)}</b>`, iconSize: [10, 10], iconAnchor: [5, 5] }) }).addTo(fig);
    L.polyline(vl2, { color: '#fff', weight: 28, opacity: 0, interactive: true }).on('click', pickTeam(o.I.id)).addTo(fig); });
  { const G = []; passOthers(true).forEach(o => { if (!o.I.ptu || !teamPlaced(o.I) || (I.ptu && Calc.dist(o.I.ptu, I.ptu) <= 30)) return; const g = G.find(x => Calc.dist(x.ll, o.I.ptu) < 30); if (g) g.n.push(o.n); else G.push({ ll: o.I.ptu, n: [o.n], id: o.I.id }); });
    G.forEach(g => L.marker(LL(g.ll), { interactive: true, bubblingMouseEvents: false, icon: dotIcon(C_PTU, 9, 'PTU É' + g.n.map(tl).join(', É')) }).on('click', pickTeam(g.id)).addTo(fig)); } /* v0.51.2 : un seul PTU par endroit (« PTU É1, É2 »), le toucher choisit la première de ces équipes */
  if (current.show.ptu) otherZmts(I, passOthers(true)).forEach(z => L.marker(LL(z.ll), { interactive: true, bubblingMouseEvents: false, icon: L.divIcon({ className: 'tgt zmt', iconSize: [28, 28], iconAnchor: [14, 14], html: `<span></span><b>${z.name}</b>` }) }).on('click', pickTeam(z.id)).addTo(fig)); }
/* v0.51.2 (Henri) : ZMT des autres équipes du passage, nommées « ZMT É2 » (« ZMT É2, É3 » si elles la partagent) ; pas celle de l'équipe affichée */
function otherZmts(I, others) { const mine = zmtOf(I), G = [];
  (others || []).forEach(o => { const z = zmtOf(o.I); if (!z || (mine && Calc.dist(z, mine) < 30)) return; const g = G.find(x => Calc.dist(x.ll, z) < 30); if (g) g.n.push(o.n); else G.push({ ll: z, n: [o.n], id: o.I.id }); });
  return G.map(g => ({ ll: g.ll, id: g.id, name: 'ZMT É' + g.n.sort((x, y) => x - y).map(tl).join(', É') })); }
let ptuDragSnap = null;
function draw(light) {
  compute(); if (!light && cutData) cutSync();
  if (!light && typeof Photo !== 'undefined') Photo.sync(); /* v0.9.0 : manquait (photo calée pas suivie au changement de zone) */
  const I = isv(), SH = current.show; fig.clearLayers(); edgeLab = []; /* SH (v0.45.0) : ce que le bouton Affichage laisse voir */
  // ZRT : affichage seulement
  if (window.drawPower) drawPower(fig, !!SH.power); /* v0.52.0 : lignes électriques (masquées par défaut) */
  /* v0.94.29 (Henri : « l'appli prend le SUP AIP pour une zone interdite ») : une zone de SUP AIP était dessinée en rouge (couleur ZRT des calques),
     comme une zone P. Maintenant : bleu (zone à faire activer, comme celles de l'AIP) si elle est valable à la date du saut ; gris + « hors
     période » sinon (elle ne compte pas). Son volume exclu (z.ex) en gris pointillé, avec ses limites verticales. */
  const supOut = z => { const d = current.when.slice(0, 10); return !!(z.sup && ((z.sup.from && d < z.sup.from) || (z.sup.to && d > z.sup.to))); };
  /* v0.94.32 (Henri, 26/12) : (a) le nom d'une zone de SUP AIP valable était écrit deux fois (ici, texte inerte, et par le calque AIP, texte touchable) :
     c'est maintenant CE calque qui écrit le texte et pose le trait de toucher de toute zone de SUP AIP (valable ou non), le calque AIP ne le fait plus ;
     (b) toucher le contour d'une zone de SUP AIP ou de son volume exclu = la sélectionner, comme une zone de l'AIP. PIÈGE : ne pas remettre le texte
     des zones sup dans aipDraw (doublon). */
  const zclk = (t, g, col) => e => { let pl = null; try { pl = placing; } catch (x) {} if (pl && e && e.latlng) { map.fire('click', { latlng: e.latlng, layerPoint: e.layerPoint, containerPoint: e.containerPoint, originalEvent: e.originalEvent }); return; } if (Date.now() < suppressClickUntil) return; selSet(selAip(t, g, col)); };
  const flat = p => [].concat(...p.map(a => [a[0], a[1]])), limT = (lo, hi) => `${lo || '?'} / ${hi || '?'}`;
  current.zrt.forEach(z => { if (z.show === false) return; z.lines.forEach(ln => { const out = supOut(z), kc = z.sup ? (out ? '#9e9e9e' : C_AIP) : (LAYER_KINDS[ln.kd] || layerKind(z)).c, nm = ln.n || z.name || 'ZRT', num = z.sup ? `SUP AIP ${z.sup.num || ''}`.trim() : '', per = z.sup ? (out ? 'hors période' : 'valable') + ' ' + ZF.supPeriod(z.sup) : '';
    (ln.ex || []).forEach(e => { if (!e.p || e.p.length < 3) return; L.polygon(e.p, { color: '#fff', weight: 2.5, opacity: .9, dashArray: '3 6', fill: true, fillColor: '#000', fillOpacity: .22, interactive: false }) /* v0.94.33 : gris fin 1,5 px quasi invisible sur la photo satellite (capture d'Henri) → blanc 2,5 px, fond plus sombre */.addTo(fig);
      const g = flat(e.p), t = z.sup ? `Volume exclu · de ${nm}${num ? ' ' + num : ''} · ${limT(e.lo, e.hi)}${per ? ' · ' + per : ''}` : '';
      if (t && !placing) aipHitLine(g, t, '#bdbdbd', zclk(t, g, '#bdbdbd'), e.p.map(q => L.latLng(q[0], q[1])));
      edgeLabel(e.p, `<b style="color:#bdbdbd">exclu de ${esc(ln.n || 'la ZRT')}</b><br>${esc(limT(e.lo, e.hi))}`, 7.5 * 24, t ? zclk(t, g, '#bdbdbd') : undefined); });
    L.polyline(ln.p, { color: kc, fillColor: kc, weight: 2, opacity: .9, dashArray: '10 6', fill: !!ln.c, fillOpacity: .06, interactive: false }).addTo(fig);
    const g = ln.p && ln.p.length >= 3 ? flat(ln.p) : null, t = z.sup && g ? `ZRT · ${nm}${num ? ' ' + num : ''} · ${limT(ln.lo, ln.hi)}${per ? ' · ' + per : ''}` : '';
    if (t && !placing) aipHitLine(g, t, kc, zclk(t, g, kc), ln.p.map(q => L.latLng(q[0], q[1])));
    if (ln.n) { /* v0.64.0 : zone d'un SUP AIP → son nom et ses limites verticales, si elle est assez grande à l'écran */ /* v0.80.0 : le long d'un contour visible (edgeLabels) */ edgeLabel(ln.p, `<b style="color:${kc}">${esc(ln.n)}${out ? ' (hors période)' : ''}</b>${ln.lo || ln.hi ? `<br>${esc(limT(ln.lo, ln.hi))}` : ''}${ln.mx ? '<br>ZDT au-delà de 12 NM' : ''}`, 7.5 * Math.max(String(ln.n).length, limT(ln.lo, ln.hi).length), t ? zclk(t, g, kc) : undefined); } }); });
  drawImpLayers(SH); /* v0.90.0 : calques importés de l'ISV */
  // ZMT et PTU
  { const zc = SH.ptuc !== false && SH.ptu ? zmtOf(I) : null; /* v0.75.0 (Henri) : cercle repère très fin autour de la ZMT, pour poser le PTU à peu près dedans ; aucun contrôle, aucune alerte */ if (zc) L.circle(LL(zc), { radius: Math.max(1, +prm.ptuCircle || 300), color: '#ffd400', weight: 1, opacity: .7, dashArray: '3 6', fill: false, interactive: false }).addTo(fig); }
  keep('zmt', SH.ptu ? zmtOf(I) : null, zmtIcon, 300, ll => { const H = zmtHost(I); H.o[H.p] = ll; /* v0.51.0 : la ZMT est portée par l'équipe qui la tient (elle peut être partagée) */ passMem = {}; solKey = null; dragRecalc(); }, () => { solKey = null; persist(); refreshZmtElev(I); fillInputs(); redraw(); const z = zmtOf(I); if (z) lieuCheck(I, z); },
    () => { if (placing === 'TP' && I.ozmt) { placing = 'TM'; placeBanner(); redraw(); } });
  if (mk.zmt && mk.zmt._icon) mk.zmt._icon.style.pointerEvents = placing === 'TM' ? 'none' : ''; /* en déplacement, la ZMT ne capte plus l'appui : on peut toucher juste à côté */ /* pendant la pose du PTU, toucher la ZMT de l'équipe permet de la déplacer sans quitter la pose (Henri, point 5) */
  drawBarb(); /* v0.35.3 : après la ZMT (on lit la position de son étiquette) */
  drawGreenBarb(!!(SH.vec && sol && sol.vec));
  keep('ptu', SH.ptu ? I.ptu : null, dotIcon(C_PTU, 16, `PTU ${fmtInt(I.hPtu)} m`, 'big'), 400, ll => { if (passInfo(I)) { /* v0.51.0 : dans un passage, le PTU appartient à l'équipe qui tient la ZMT ; le vecteur ne bouge pas */ if (!ptuDragSnap) ptuDragSnap = passSnap(I); const R = zRoot(I); R.ptu = ll; R.ptuElev = null; I.ptu = ll; passMem = {}; solKey = null; return dragRecalc(); } I.ptu = ll; I.manual = null; I.ptuElev = null; dragRecalc(); },
    () => { const sn = ptuDragSnap; ptuDragSnap = null; persist(); fillInputs(); redraw(); refreshPtuElev(); ensureWx(false); if (sn) passAfter('le déplacement du PTU', sn); });
  // Points de l'ISV
  const seen = {}, PB = window._stepsReady ? probSet() : { ids: new Set(), ks: new Set() };
  isv().points.forEach(pt => {
    if (!(pt.kind === 'alt' ? SH.alt : (pt.auto === 'S' || pt.kind === 'zd') ? SH.sum : layShown(pt.lay))) return; /* v0.45.0 : masqué par le bouton Affichage ; v0.90.0 : point libre = son calque */
    seen['pt_' + pt.id] = 1;
    const ic = pt.kind === 'alt' ? L.divIcon({ className: 'tgt alt', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span></span><b>${esc(pointLabel(pt))}</b>` })
      : L.divIcon({ className: 'crossp', iconSize: [26, 26], iconAnchor: [13, 13], html: `<i class="dia" style="background:${sStale(pt) || PB.ids.has(pt.id) || PB.ids.has(pt.zid) ? C_WARN : pt.auto === 'S' ? C_ZD : pt.color || '#fff'}"></i><b style="color:${sStale(pt) || PB.ids.has(pt.id) || PB.ids.has(pt.zid) ? C_WARN : pt.auto === 'S' ? C_ZD : pt.color || '#fff'}">${esc(pointLabel(pt))}</b>` }); /* v0.19.1 : losange comme les repères de prepo-PA (avant : croix) */
    keep('pt_' + pt.id, pt, ic, 250, ll => { if ((pt.auto === 'S' || pt.kind === 'zd') && sol && sol.ok && sol.trace.length > 1) { ll = Calc.nearestOn(sol.trace, ll).pt; if (mk['pt_' + pt.id]) mk['pt_' + pt.id].setLatLng(LL(ll)); } /* v0.23.0 (Henri) : un sommet S reste sur la trace (projeté à la perpendiculaire) */ pt.lat = ll.lat; pt.lng = ll.lng; }, () => { if (pt.auto === 'S') { placeSummit(pt, { lat: pt.lat, lng: pt.lng }); return; } if (pt.kind === 'zd') pt.sig = traceSig(); pt.elev = null; persist(); /* 28/12/2026 : l'ancienne altitude ne doit pas être enregistrée */ pointElev(pt); syncSumWarn(); redraw(); }, () => selSet(selPoint(pt))); /* v0.90.0 : toucher = sélectionner ; menu = appui long ou clic droit */
    if (mk['pt_' + pt.id]) mk['pt_' + pt.id]._lpMenu = () => selPoint(pt).menu();
  });
  Object.keys(mk).filter(k => k.startsWith('pt_') && !seen[k]).forEach(k => { handles.removeLayer(mk[k]); delete mk[k]; });
  drawShapes(SH); /* v0.59.0 : formes libres (et leurs poignées en mode Déformer) */

  if (!sol || !sol.ok || wxWaitNow()) { noVecHandles(); ouvHandles(null, 'ouvP'); ouvHandles(null, 'ouvE'); ouvHandles(null, 'osoL'); ouvHandles(null, 'osoP');
    ptuLab = []; if (sol && sol.pend) { drawOthers(I, light); drawAppr(); drawPtuZones(light); drawPending(I); } /* v0.51.0 : équipe du passage pas encore posée */
    try { aipDrawLoose(SH); } catch (e) { console.error(e); } /* v0.89.0 : zones de l'AIP avant la trace */
    if (!light) updateInfo(); capInfo(); if (!light && window._stepsReady) { syncSteps(); requestAnimationFrame(syncStepBar); } return; }
  // Cercle de relaxation (points de largage)
  if (SH.relax && sol.circleOuv.R > 0) { const zp = L.polygon(Calc.zonePts(sol.circleOuv, Math.max(0.25, Math.min(4, 14 * mPerPx(sol.circleOuv.c) / Math.max(1, Calc.zoneSpan(sol.circleOuv).max) * 180 / Math.PI)) /* un sommet tous les 14 px environ : lisse à toutes les échelles */).map(LL), { /* v0.47.0 (Henri) : la VRAIE zone de relaxation (bouts de trace de tous les caps), plus le cercle inscrit */ /* v0.46.0 (Henri) : cercle des points d'OUVERTURE, fixe — avant : celui des points de largage, qui glissait avec le cap avion */ color: C_RELAX, weight: 2.4, fill: false, interactive: false, smoothFactor: 0.15 /* sinon Leaflet simplifie le contour à 1 px près : il paraît anguleux */ });
    /* Leaflet arrondit chaque sommet au pixel : sur un contour presque rond, ça le fait onduler. Sommets projetés sans arrondi. */
    zp._projectLatlngs = function (lls, result, bounds) { const ring = lls[0] instanceof L.LatLng ? lls : lls[0], o = this._map.getPixelOrigin(); result.push(ring.map(q => { const pt = this._map.project(q).subtract(o); bounds.extend(pt); return pt; })); };
    zp.addTo(fig); }
  /* v0.49.0 (lot 2) : zone de recherche d'une voile libérée (masquée par défaut), pour le para choisi. La voile dérive avec le vent,
     donc souvent le long de la trace : bande large, dessinée SOUS la trace, qui dépasse des deux côtés. */
  if (SH.lost) { const Z = lostZone(); if (Z) { const o = { interactive: false, lineCap: 'round', lineJoin: 'round' };
    L.polyline([Z.from, Z.near].map(LL), { color: C_LOST, weight: 2, dashArray: '4 6', interactive: false }).addTo(fig);
    L.polyline(Z.band.map(LL), Object.assign({ color: '#000', weight: 24, opacity: .35 }, o)).addTo(fig); L.polyline(Z.band.map(LL), Object.assign({ color: C_LOST, weight: 19, opacity: .7 }, o)).addTo(fig); } }
  drawOthers(I, light); /* v0.50.0 (lot 3) : carte commune, les autres équipes du même passage */
  drawPtuZones(light); /* v0.51.0 : les deux pointillés du PTU (interrupteur d'Affichage pour une équipe déjà posée) */
  // Trace : tous les segments, de l'ouverture terminée au PTU
  const MI = traceMini(); syncSumWarn();
  if (SH.trace) {
  const T = sol.trace.map(LL);
  L.polyline(T, { color: '#000', weight: 7, opacity: .55, interactive: false }).addTo(fig);
  L.polyline(T, { color: C_TRACE, weight: 3.6, interactive: false }).addTo(fig);
  if (!placing) gest(L.polyline(T, { opacity: 0, weight: 18, interactive: true, bubblingMouseEvents: false }).addTo(fig), ev => { const c = map.latLngToContainerPoint(ev.latlng); let bi = 0, bd = Infinity; for (let k = 0; k + 1 < sol.trace.length; k++) { const a = map.latLngToContainerPoint(LL(sol.trace[k])), b = map.latLngToContainerPoint(LL(sol.trace[k + 1])), d = L.LineUtil.pointToSegmentDistance(c, a, b); if (d < bd) { bd = d; bi = k; } } selSet(selTraceSeg(bi)); }).bringToBack(); /* v0.90.0 : toucher la trace = sélectionner le segment */
  if (SH.sum) zdSpans().forEach(z => L.polyline(traceSlice(sol.trace, z.s0, z.s1).map(LL), { color: z.stale || PB.ids.has(z.zid) ? C_WARN : C_ZD, weight: 7, opacity: .75, dashArray: '10 8', interactive: false }).addTo(fig)); /* v0.27.0 : zones délicates */
  const TP = sol.trace.map(p => map.latLngToContainerPoint(LL(p))), k0 = TP.length - 1;
  const flat = Math.abs(TP[k0].x - TP[0].x) > Math.abs(TP[k0].y - TP[0].y); let lastLab = null;
  /* v0.94.38 : deux MARCHE proches à l'écran se recouvraient (étiquettes toujours affichées) : la plus haute garde son nom, l'autre
     n'a que son point tant qu'on n'a pas zoomé ; une hauteur trop près d'une MARCHE nommée s'efface aussi. Choix de Claude : 24 px. */
  const SL = []; sol.trace.map((p, i) => i).filter(i => sol.trace[i].saut === 1 && i !== k0).sort((a, b) => (+sol.trace[b].dA || 0) - (+sol.trace[a].dA || 0)).forEach(i => { if (SL.every(j => TP[j].distanceTo(TP[i]) >= 24)) SL.push(i); });
  const ouvNear = sol.attachOuv && map.latLngToContainerPoint(LL(sol.attachOuv)).distanceTo(TP[0]) < 46; /* v0.66.0 : OUV s'affiche avec la trace */ /* v0.46.0 : l'étiquette OUV porte déjà cette hauteur */
  sol.trace.forEach((p, i) => {
    if (i === k0) return; // le PTU a son propre point
    if (p.saut === 2) return; /* v0.72.0 : haut d'une marche, même endroit que le point SAUT */
    if (p.saut === 1) { lastLab = TP[i]; gest(L.marker(LL(p), { interactive: true, icon: dotIcon(C_TRACE, 12, SL.includes(i) ? sautName(p) : '', flat ? ' up' : '') }).addTo(fig), () => selSet(selWp(i)), () => selWp(i).menu()); return; }
    const far = !lastLab || TP[i].distanceTo(lastLab) >= (flat ? 26 : 20) || i === 0, farPtu = TP[i].distanceTo(TP[k0]) >= 30, farS = SL.every(j => TP[j].distanceTo(TP[i]) >= (flat ? 26 : 20));
    const show = far && farS && (farPtu || i === 0); if (show) lastLab = TP[i]; /* hauteurs toujours affichées (bouton Infos retiré en v0.5.3) */
    const vm = L.marker(LL(p), { interactive: true, icon: dotIcon(MI[i] != null ? (MI.stale[i] || PB.ks.has(i) ? C_WARN : C_ZD) : C_TRACE, /* v0.29.0 : points d'alerte en violet */ MI[i] != null ? 12 : 8, /* v0.22.0 : point de passage -MINI en blanc (appli seulement, pas dans les exports) */ ((show && !(i === 0 && ouvNear)) || MI[i] != null) ? fmtInt(pha(p)) + miniTag(MI, i) : '', flat ? ' up' : '') }).addTo(fig);
    gest(vm, () => selSet(selWp(i)), MI[i] != null ? () => selWp(i).menu() : null); /* v0.90.0 : toucher = sélectionner ; -MINI : Reculer / Avancer par le menu */
  });
  relDraw(); /* v0.72.0 : portions de trace trop près du relief */
  }
  zxDraw(SH); /* v0.66.0 : ZDR et ZPN */
  try { aipDraw(SH); } catch (e) { console.error(e); } /* v0.75.0 : zones de l'AIP à faire activer, parties hors zone */
  try { edgeLabels(); } catch (e) { console.error(e); } /* v0.80.0 : noms des zones le long d'un contour visible, une fois toutes les zones dessinées */
  /* v0.45.0 (Henri) : pointillés fléchés d'approche (avant le vert) et de dégagement (après le rouge), dans l'axe du vecteur */
  drawAppr();
  /* v0.45.0 (Henri) : zone de sécurité affichable (masquée par défaut) : tout ce que balaie le rectangle du vecteur le long de la dérive */
  if (SH.sec) { const Z = secPolys(); if (Z.length) L.polygon(Z.map(r => [r.map(LL)]), { stroke: false, fillColor: '#ff8c00', fillOpacity: .22, fillRule: 'nonzero', interactive: false }).addTo(fig); }
  // Vecteur de largage
  const V = sol.vec, vl = [LL(V.green), LL(V.red)];
  if (SH.vec) {
  L.polyline(vl, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(fig);
  L.polyline(vl, { color: '#000', weight: 4.5, interactive: false }).addTo(fig);
  if (outBad()) sol.outIdx.forEach(i => { const e = V.exits[i]; if (e) L.circleMarker(LL(Calc.fromLocal(e, sol.rse)), { radius: 11, color: C_BAD, weight: 3.5, fill: false, interactive: false }).addTo(fig); }); /* v0.82.0 : ouvertures hors zone */
  V.exits.forEach(e => L.marker(LL(e), { interactive: false, icon: L.divIcon({ className: 'exitp' + (e.i === sol.dropIdx ? ' ref' : ''), iconSize: [12, 12], iconAnchor: [6, 6], html: '<span></span>' }) }).addTo(fig));
  // Poignées : point de largage (déplacer le vecteur), point vert (le faire tourner)
  // v0.5.6 (Henri) : plus de rond blanc ; poignée invisible tout le long du vecteur (trait épais transparent, comme dans les
  // autres applis) : appui long n'importe où sur le vecteur puis glisser = déplacer. Le point attrapé reste sous le doigt.
  keep('drop', null);
  vecHitLine(V, I);
  if (passMoving(I)) { keep('rot', null); keep('rotR', null); [[V.green, C_START], [V.red, C_END]].forEach(([q, c]) => L.marker(LL(q), { interactive: false, icon: dotIcon(c, 13, '', 'big') }).addTo(fig)); } /* v0.50.0 : équipe liée, le cap avion est celui du passage : pas de pivot */
  else {
  keep('rot', V.green, dotIcon(C_START, 15, '', 'big'), 650,
    ll => { if (!sol || !sol.ok) return; const q = Calc.toLocal(ll, sol.vec.attach); if (Math.hypot(q.x, q.y) < 20) return; if (rotO === undefined) rotO = ouvONow(); I.vecHeading = Calc.bearingOf(q); I.reversed = false; rotRecalc(); },
    () => { if (rotO) rotKeep(rotO); rotO = undefined; persist(); fillInputs(); redraw(); if (sol && sol.ok) toast(`Cap du vecteur ${hdg(sol.acHeading)}`); });
  /* v0.26.0 (Henri) : le point rouge fait aussi pivoter le vecteur (cap du point de largage vers le doigt) */
  keep('rotR', V.red, dotIcon(C_END, 15, '', 'big'), 650,
    ll => { if (!sol || !sol.ok) return; const q = Calc.toLocal(sol.vec.attach, ll); if (Math.hypot(q.x, q.y) < 20) return; if (rotO === undefined) rotO = ouvONow(); I.vecHeading = Calc.bearingOf(q); I.reversed = false; rotRecalc(); },
    () => { if (rotO) rotKeep(rotO); rotO = undefined; persist(); fillInputs(); redraw(); if (sol && sol.ok) toast(`Cap du vecteur ${hdg(sol.acHeading)}`); });
  }
  } else noVecHandles();
  // v0.5.3 (Henri) : plus d'étiquettes le long du vecteur et de la trace ; cap avion et cap para en haut à droite (#capInfo)
  /* v0.45.0 (Henri) : le point OUV est une poignée (invisible, posée sur le point rose) : le point d'ouverture va là où on appuie */
  /* v0.46.0 : points d'ouverture roses (poignées), étiquette OUV sur celui du para sur la trace ; deux points rose clair transparents
     (Henri) = le vert et le rouge reportés à l'ouverture : c'est tout ce vecteur reporté que le calcul garde dans le cercle fixe */
  /* v0.66.0 (Henri, 08/12) : le point OUV (point d'ouverture du para sur la trace) est le départ de la navigation : il s'affiche avec
     l'interrupteur TRACE, sur la carte, dans le PDF et dans le GPX. Les autres points d'ouverture et les deux projections du vert et
     du rouge restent avec le VECTEUR (v0.46.1). PIÈGE : ne pas remettre OUV sous SH.vec, la liste du GPX coche ce qui est affiché. */
  { const OP = SH.vec || SH.trace ? ouvPts() : null, OV = OP && SH.vec ? ouvVec() : null;
    ouvHandles(OV, 'ouvE', osoIcon(C_OUV_END), 615, 'oso'); /* v0.46.1 (Henri) : les deux points rose clair sont des poignées comme les autres */
    ouvHandles(OP, 'ouvP', osoIcon(C_TRACE), 620, i => i === sol.dropIdx ? 'ouv' : 'oso', lostPick, i => (i === sol.dropIdx ? !SH.trace : !SH.vec)); /* zone de recherche affichée : toucher un point rose choisit ce para */
    if (OP && SH.trace) { const k0 = sol.trace.length - 1, a = map.latLngToLayerPoint(LL(sol.trace[0])), b = map.latLngToLayerPoint(LL(sol.trace[k0])), flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
      L.marker(LL(sol.attachOuv), { interactive: false, icon: L.divIcon({ className: 'dot' + (flat ? ' up' : ''), html: `<b style="color:${C_TRACE}">OUV ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))}</b>`, iconSize: [14, 14], iconAnchor: [7, 7] }) }).addTo(fig); } }
  /* Points OSO, un par para (v0.45.0, vocabulaire d'Henri) : point d'ouverture OSO (gris : voile ouverte par l'ouvreur de sécurité, à la
     hauteur réglée pour ce para au-dessus du point haut) et point de posé OSO (jaune : arrivée à la hauteur du point haut après la
     dérive sous voile). Ce sont des poignées : les déplacer décale d'autant le point d'ouverture, puis ils sont recalculés. */
  ouvHandles(SH.oso ? lowPoints() : null, 'osoL', osoIcon(C_GREY), 600, 'oso');
  ouvHandles(SH.oso ? greyPoints() : null, 'osoP', osoIcon(C_LOW), 610, 'oso');
  /* v0.48.1 (Henri, 24/11) : nom des deux groupes écrit sur la carte, comme OUV : sur le point du para sur la trace. « ouverture OSO »
     sur son point gris, « posé OSO (point haut) » sur son point jaune, même étiquette que OUV (à droite du point, ou inclinée au-dessus
     quand la trace est à plat). Masqué quand les deux groupes sont trop serrés à l'écran pour être lus (vue d'ensemble). */
  if (SH.oso) { const LP = lowPoints() || [], GP = greyPoints() || [], cp = q => map.latLngToContainerPoint(LL(q)), di = sol.dropIdx;
    if (LP[di] && GP[di] && cp(LP[di]).distanceTo(cp(GP[di])) >= 26) { const k0 = sol.trace.length - 1, a = cp(sol.trace[0]), b = cp(sol.trace[k0]), flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
      const dx = flat ? Math.cos(58 * Math.PI / 180) : 1, dy = flat ? -Math.sin(58 * Math.PI / 180) : 0, all = LP.concat(GP); /* sens d'écriture de l'étiquette à l'écran */
      [[LP[di], 'ouverture OSO', C_GREY], [GP[di], 'posé OSO (point haut)', C_LOW]].forEach(([q, txt, col]) => { const c0 = cp(q); let off = 0;
        all.forEach(o => { if (o === q) return; const v = cp(o), vx = v.x - c0.x, vy = v.y - c0.y, t = vx * dx + vy * dy; if (t > 0 && t < 90 && Math.abs(vx * dy - vy * dx) < 11) off = Math.max(off, t + 3); }); /* un autre point OSO est dans le passage du texte : le texte commence après lui */
        L.marker(LL(q), { interactive: false, icon: L.divIcon({ className: 'dot' + (flat ? ' up' : ''), html: `<b style="color:${col}${off ? `;padding-left:${Math.round(off)}px` : ''}">${txt}</b>`, iconSize: [14, 14], iconAnchor: [7, 7] }) }).addTo(fig); }); } }
  /* v0.49.0 : zone de recherche d'une voile libérée : bouts de la bande et leurs noms (la bande elle-même est dessinée sous la trace) */
  if (SH.lost) { const Z = lostZone(); if (Z) { const k0 = sol.trace.length - 1, a = map.latLngToContainerPoint(LL(sol.trace[0])), b = map.latLngToContainerPoint(LL(sol.trace[k0])), flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
    [[Z.near, `${fmt1(Z.vmax)} m/s`], [Z.far, `voile libérée P${Z.i + 1} · ${fmt1(Z.vmin)} m/s`]].forEach(([q, t]) => L.marker(LL(q), { interactive: false, icon: dotIcon('#ffffff', 9, t, flat ? 'lostd' : 'lostl') }).addTo(fig)); } }
  // Point le plus haut de la zone de sécurité
  if (SH.oso && I.alti && I.alti.max && I.alti.key === altiKey()) L.marker(LL(I.alti.max), { interactive: false, icon: triIcon }).addTo(fig);
  if (!light) updateInfo();
  capInfo();
  if (!light && window._stepsReady) { syncSteps(); requestAnimationFrame(syncStepBar); } /* v0.28.0 : préparation pas à pas (STEPS est déclaré en fin de fichier : pas avant) */
}
/* Cap avion / longueur du vecteur et cap para / longueur de la trace, sous les boutons ronds du haut (v0.5.3) */
function capInfo() {
  const el = $('capInfo'); if (!el) return;
  if (wxWaitNow()) { el.innerHTML = `<div>⏳ Vents en cours de téléchargement${gridWait ? ` sur ${fmtInt(gridWait)} km` : ''}</div><div>La trace s'affiche dès qu'ils sont arrivés</div>`; el.classList.remove('hidden'); return; }
  if (!sol || !sol.ok) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const P = passInfo(); el.innerHTML = (P ? `<div>Équipe ${tl(P.idx + 1)}/${P.teams.length}${isv().link ? ` · +${Math.round(+isv().link.delay || 0)} s` : ''}</div>` : '') + `<div>Cap avion : ${hdg(sol.vec.heading)} / ${fmtInt(sol.vec.length)} m</div><div>Cap para : ${hdg(sol.cap)} / ${fmtKm(sol.length)}</div><div class="altil">Altimétrie : <span id="altiState" class="ast wait">…</span></div>`;
  el.classList.remove('hidden'); altiState(); /* v0.13.0 : l'état du point haut (… / ✓ / !) remplace le bouton Alti */
}
/* Bouton Alti : « … » tant que le point haut n'est pas calculé pour le vecteur actuel, coche verte quand c'est fait (v0.5.3) */
function altiState() {
  const el = $('altiState'); if (!el) return;
  const I = isv(), ok = !!(sol && sol.ok && I.alti && I.alti.max && I.alti.key === altiKey());
  const err = !ok && I.altiErr && !altiBusy; /* échec : « ! » rouge ; le calcul repart tout seul au retour dans l'appli ou du réseau */
  el.textContent = ok ? '✓' : err ? '!' : '…'; el.className = 'ast ' + (ok ? 'ok' : err ? 'err' : 'wait');
}
function freeRect() {
  // marges serrées (20 nov. 2026) : la figure remplit l'écran, ses bords peuvent frôler les boutons.
  // Tout en coordonnées de la carte (les rectangles des boutons sont ramenés à l'origine de la carte : sur iPhone,
  // la page peut être décalée et la carte ne commence pas forcément au bord de l'écran)
  const W = map.getSize().x, H = map.getSize().y, m = 4, c = map.getContainer().getBoundingClientRect();
  const rel = el => { const q = el.getBoundingClientRect(); return { left: q.left - c.left, right: q.right - c.left, top: q.top - c.top, bottom: q.bottom - c.top, width: q.width }; };
  // bord droit de la colonne de boutons = le plus à droite de ses BOUTONS : sur iPhone (Safari), une colonne qui passe
  // sur 2 ou 3 colonnes en paysage garde la largeur d'une seule (bug flex-wrap) → la figure passait sous les boutons
  const qr = Math.max(rel($('quick')).right, ...[...$('quick').querySelectorAll('button')].map(rel).filter(q => q.width).map(q => q.right));
  const l = Math.max(m, qr + m), r = W - 6;
  // haut : seuls les boutons du haut situés au-dessus de la zone libre comptent (en paysage, Manœuvre/Zones sont
  // au-dessus de la colonne de gauche : la figure peut monter jusqu'au bas des boutons ronds N/AXE/⤢/⌖)
  let t = m;
  const tops = [...document.querySelectorAll('#top button, #capInfo, #insignes img')].map(e => Object.assign(rel(e), { g: !!e.closest('.leftcol') })).filter(q => q.width);
  tops.forEach(q => { if (q.right > l && q.left < r) t = Math.max(t, q.bottom + m); });
  /* v0.66.18 : fenêtre de la coupe ouverte → la figure se cadre au-dessus d'elle */
  let b = H - 22; const cb = $('cutBox'); if (cb && !cb.classList.contains('hidden') && cb.offsetHeight) b = Math.min(b, rel(cb).top - m);
  return { l, t, r, b, tops };
}
// Zones libres candidates : A = sous les boutons du haut, toute la largeur ; B = tout en haut, mais à gauche des
// boutons ronds (en paysage, la figure peut monter jusqu'en haut de l'écran à gauche de N/AXE/⤢/⌖ — photo d'Henri du 20 nov.).
// Le cadrage garde celle qui donne la plus grande figure.
function freeRects() {
  const A = freeRect(), m = 4;
  let rb = Infinity; A.tops.forEach(q => { if (!q.g && q.left > A.l && q.top < A.t) rb = Math.min(rb, q.left - m); });
  let tb = m, lg = A.l; A.tops.forEach(q => { if (q.g && q.right > A.l) { tb = Math.max(tb, q.bottom + m); lg = Math.max(lg, q.right + m); } }); // v0.94.41 : boutons du haut à gauche qui dépassent de la colonne (repris de vecteur-largage v0.32.1)
  const B = { l: A.l, t: tb, r: Math.min(A.r, rb), b: A.b };
  /* v0.94.42 : C = tout en haut, entre les boutons de gauche (leftcol) et ceux de droite. Avant, un bouton de gauche placé après la colonne (↷) passait pour un
     bouton de droite : B était trop étroite et la bande du haut restait vide, téléphone couché */
  const C = { l: lg, t: 14, r: B.r, b: A.b }; // 14 px : un drapeau ou un rond entier tient sous le bord de l'écran
  return [A, B, C].filter(q => q === A || (q.r - q.l >= 120 && q.t < A.t && (q !== C || tb > m)));
}
// Étiquettes (degrés, chiffres, hauteurs…) : leur débord en pixels au-delà de la figure est réservé en plus,
// sinon le cadrage serré les cache sous les boutons (« 180° » devenu « 80° », 20 nov. 2026)
const FIT_LABELS = '.glabel span, .dot b, .tgt span, .tgt b, .crossp b, .barbIn'; /* 26/11 (Henri) : les barbules comptent aussi dans le zoom optimisé */
function labelOverhang(x0, x1, y0, y1) {
  const o = { l: 0, r: 0, t: 0, b: 0 }; if (!FIT_LABELS) return o;
  const c = map.getContainer().getBoundingClientRect();
  document.querySelectorAll(FIT_LABELS).forEach(el => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const lx0 = r.left - c.left, lx1 = r.right - c.left, ly0 = r.top - c.top, ly1 = r.bottom - c.top;
    if (el.classList.contains('barbIn') && (lx1 < x0 - 70 || lx0 > x1 + 70 || ly1 < y0 - 70 || ly0 > y1 + 70)) return; /* barbule d'un point laissé hors du cadrage : ignorée */
    o.l = Math.max(o.l, x0 - lx0); o.r = Math.max(o.r, lx1 - x1); o.t = Math.max(o.t, y0 - ly0); o.b = Math.max(o.b, ly1 - y1);
  });
  return o;
}
function fitFigure() {
  const pts = figurePoints(); if (pts.length < 2) return;
  map.invalidateSize({ animate: false }); // taille réelle de l'écran (portrait / paysage)
  const c0 = map.getCenter(), z0 = map.getZoom(); let best = null;
  freeRects().forEach(R => {
    map.setView(c0, z0, { animate: false }); fitInto(pts, R);
    if (!best || map.getZoom() > best.z + 0.01) best = { c: map.getCenter(), z: map.getZoom(), R };
  });
  map.setView(best.c, best.z, { animate: false });
  fitCheck(pts, best.R);
  redraw();
}
// Contrôle après cadrage : boîte réelle (points + étiquettes mesurées à l'écran) dans la zone choisie ; sinon on décale,
// et si elle est trop grande on dézoome d'un cran (photo d'Henri du 20 nov. : figure passée sous la colonne de boutons)
function fitCheck(pts, R) {
  for (let k = 0; k < 6; k++) {
    draw();
    const P = pts.map(p => map.latLngToContainerPoint(LL(p)));
    let x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x)), y0 = Math.min(...P.map(p => p.y)), y1 = Math.max(...P.map(p => p.y));
    const o = labelOverhang(x0, x1, y0, y1); x0 -= o.l; x1 += o.r; y0 -= o.t; y1 += o.b;
    if (x1 - x0 > R.r - R.l + 1 || y1 - y0 > R.b - R.t + 1) { map.setZoom(map.getZoom() - 0.05, { animate: false }); continue; }
    const dx = x0 < R.l ? R.l - x0 : x1 > R.r ? R.r - x1 : 0, dy = y0 < R.t ? R.t - y0 : y1 > R.b ? R.b - y1 : 0;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    map.panBy([-dx, -dy], { animate: false });
  }
}
function fitInto(pts, R) {
  for (let pass = 0; pass < 3; pass++) { // 3 passes : les étiquettes sont remesurées après chaque zoom
    draw(); // étiquettes à jour pour ce zoom
    const P = pts.map(p => map.latLngToContainerPoint(LL(p)));
    const x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x));
    const y0 = Math.min(...P.map(p => p.y)), y1 = Math.max(...P.map(p => p.y));
    const o = labelOverhang(x0, x1, y0, y1);
    const aw = Math.max(80, R.r - R.l - o.l - o.r), ah = Math.max(80, R.b - R.t - o.t - o.b);
    const k = Math.min(aw / Math.max(x1 - x0, 1), ah / Math.max(y1 - y0, 1));
    const z = Math.min(19, Math.floor((map.getZoom() + Math.log2(k)) * 20) / 20); // zoom au 1/20 près
    const centerLL = map.containerPointToLatLng([(x0 + x1) / 2, (y0 + y1) / 2]);
    map.setView(centerLL, z, { animate: false });
    // centre de la figure au centre de la zone libre, décalé du débord des étiquettes
    const S = map.getSize(), cx = S.x / 2, cy = S.y / 2, ax = (R.l + R.r + o.l - o.r) / 2, ay = (R.t + R.b + o.t - o.b) / 2;
    map.panBy([cx - ax, cy - ay], { animate: false });
  }
}

function figurePoints() {
  const I = isv(), pts = [];
  if (zmtOf(I)) pts.push(zmtOf(I)); if (I.ptu) pts.push(I.ptu);
  if (sol && sol.pend && sol.vec) { pts.push(sol.vec.green, sol.vec.red); passOthers(true).forEach(o => { pts.push(o.sol.vec.green, o.sol.vec.red); if (o.I.ptu) pts.push(o.I.ptu); const z = zmtOf(o.I); if (z) pts.push(z); }); const Z = ptuZonesOf(I, true); if (Z && Z.inner) Z.inner.forEach((q, i) => { if (i % 6 === 0) pts.push(q); }); } /* v0.51.0 : équipe à poser → le passage et le pointillé intérieur */
  if (sol && sol.ok) {
    sol.trace.forEach(p => pts.push(p)); pts.push(sol.vec.green, sol.vec.red);
    (lowPoints() || []).forEach(p => pts.push(p)); (greyPoints() || []).forEach(p => pts.push(p));
    if (current.show.relax) Calc.zonePts(sol.circleOuv, 30).forEach(q => pts.push(q));
    if (current.show.lost) { const Z = lostZone(); if (Z) Z.band.forEach(q => pts.push(q)); }
    passOthers(true).forEach(o => { pts.push(o.sol.vec.green, o.sol.vec.red); if (o.sol.ok) o.sol.trace.forEach(q => pts.push(q)); }); /* v0.50.0 : les autres équipes du passage entrent dans le cadrage */ /* v0.49.0 : la zone de recherche entre dans le cadrage */
  }
  return pts.map(p => ({ lat: p.lat, lng: p.lng }));
}
/* v0.94.39 : point des vents (windpick.js) et calage d'une photo (fonds.js) se servent du bandeau sans passer par placing. updateInfo(), appelé à chaque
   redessin (zoom compris), remplaçait leur consigne par une alerte de calcul ou l'effaçait. Une consigne sans titre vient de ces modes : on n'y touche pas. */
var bannerOther = false;
function bannerHeld() { return (typeof WindPick !== 'undefined' && WindPick.isActive()) || (bannerOther && !$('banner').classList.contains('hidden')); }
function updateInfo() {
  const I = isv(); let t = null;
  if (placing || bannerHeld()) return;
  let ti = null;
  if (I.link && !teamPlaced(I)) {
    return setBanner(null); } /* v0.64.1 (Henri, 08/12) : plus de consigne de guidage dans le bandeau du haut (« Pose la ZMT, puis le PTU », « Pose le PTU », et les mêmes pour une équipe) : le pas à pas le dit déjà. Le bandeau du haut ne sert plus qu'aux poses en cours et aux alertes de calcul. */
  if (!I.ptu) t = null;
  else if (sol && !sol.ok) { t = sol.err; ti = 'Calcul impossible'; }
  else if (outBad()) { setBanner('⛔ ' + outTxt(), '⛔ File hors de la zone de relaxation', true); return; } /* v0.82.0 : rouge, sans croix */
  else if (sol && sol.warn) { t = '⚠️ ' + sol.warn; ti = '⚠️ Attention'; }
  else if (!F) { t = zeroWind ? null : '⚠️ Pas de prévision de vent pour cette heure : trace calculée SANS VENT.'; ti = '⚠️ Trace sans vent'; }
  setBanner(t, ti);
}

// ---------- Interface ----------
function $(id) { return document.getElementById(id) || document.createElement('div'); }
/* v0.35.7 (Henri : bandeaux trop gros) : titre court + bouton ⓘ ; l'explication s'affiche dans une bulle SOUS le bandeau du haut */
let bannerShut = null; /* v0.35.9 : consigne fermée par sa croix ; elle ne revient que si le texte change */
function setBanner(t, title, bad) { const b = $('banner'); hideBannerInfo(); bannerOther = !!t && !title;
  let pl = null; try { pl = placing; } catch (e) {}
  if (t !== bannerShut) bannerShut = null;
  b.classList.toggle('bad', !!bad);
  if (!t || (!bad && !pl && t === bannerShut)) { b.classList.add('hidden'); return; }
  b.dataset.t = t;
  if (title && title !== t) { b.innerHTML = '<span class="bt"></span> <button class="sinfo" title="Explication">i</button>'; b.querySelector('.bt').textContent = title; b.querySelector('.sinfo').onclick = e => { e.stopPropagation(); if (!$('bannerInfo').classList.contains('hidden')) hideBannerInfo(); else showBannerInfo(t); }; }
  else b.textContent = t;
  b.classList.remove('hidden', 'hasx'); if (!bad) addPlaceCancel(); }
function showBannerInfo(t) { const el = $('bannerInfo'), b = $('banner'); el.querySelector('span').textContent = t; el.classList.remove('hidden');
  const r = b.getBoundingClientRect(); Object.assign(el.style, { left: `${Math.round(r.left)}px`, width: `${Math.round(r.width)}px`, top: `${Math.round(r.bottom + 6)}px` }); }
function hideBannerInfo() { const el = document.getElementById('bannerInfo'); if (el) el.classList.add('hidden'); }
// Pendant un placement (toucher la carte), bouton « ✕ Annuler » dans le bandeau (21 nov. 2026, demande d'Henri)
function addPlaceCancel() {
  let p = null; try { p = placing; } catch (e) { return; } // placing pas encore déclaré au tout début
  const b = $('banner'); if (b.querySelector('.bcancel')) return;
  const c = document.createElement('button'); c.className = 'bcancel'; c.textContent = '✕'; c.title = p ? 'Annuler' : 'Fermer'; /* Henri : plus de gros bouton Annuler, une croix en haut à droite du bandeau */
  /* v0.35.9 (Henri) : croix sur TOUS les bandeaux du haut ; en placement = annuler, sinon (« Pose la ZMT, puis le PTU »…) = fermer la consigne */
  c.onclick = e => { e.stopPropagation(); if (p) { const tm = placing === 'TM'; cancelPlacing(); toast(tm ? 'Déplacement de la ZMT annulé : pose le PTU' : 'Placement annulé'); } else { bannerShut = b.dataset.t; b.classList.add('hidden'); hideBannerInfo(); } };
  b.classList.add('hasx'); b.append(c);
}
function cancelPlacing() { placing = placing === 'TM' ? 'TP' : null; /* v0.51.0 : annuler le déplacement de la ZMT ramène à la pose du PTU */ ptOpen = false; ptPal = false; placeBanner(); fillInputs(); redraw(); }
let toastT;
function toast(t, ms) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), ms || 3200); }
const numIn = el => parseFloat(String(el.value).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')); /* v0.94.34 : « 1 900 » (fmtInt) relu 1900, pas 1 */
function setVal(id, v) { const el = $(id); if (document.activeElement !== el) el.value = v == null ? '' : v; }
function changed(fit) { persist(); fillInputs(); draw(); if (fit && sol && sol.ok) fitFigure(); }
const PASS_WATCH = { v_fl: 'le FL', v_ac: 'la vitesse', v_acKt: 'la vitesse', i_linkDelay: 'le délai', i_tGreen: 'la marge de début', i_tRed: 'la marge de fin' }; /* v0.51.0 : saisies après lesquelles on vérifie que chaque équipe du passage reste dans sa zone */
function onNum(id, fn, min, max) { $(id).addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v) || (min != null && v < min) || (max != null && v > max)) { toast('Valeur refusée'); fillInputs(); return; } const sn = PASS_WATCH[id] && passInfo() ? passSnap() : null; fn(v); changed(); if (sn) passAfter(PASS_WATCH[id], sn); }); }
function fillInputs() { if (sol && sol.ok && isv() && isv().hOpenWant) { setTimeout(applyOpenWant, 0); } /* v0.93.6 */
  passNames(); if (window.offlineFill) try { offlineFill(); } catch (e) { console.error(e); } { const e = document.getElementById('i_teamName'); if (e && document.activeElement !== e) e.value = isv().teamName || ''; }
  compute(); // les champs affichent toujours le dernier calcul
  const I = isv();
  { const nm = String(I.name || ''), k = nm.indexOf(' · '), e = $('isvName'); e.textContent = ''; if (k > 0) { const a = document.createElement('span'), sp = document.createElement('span'), b = document.createElement('span'); a.className = 'n1'; a.textContent = nm.slice(0, k); sp.className = 'nsep'; sp.textContent = ' · '; b.className = 'n2'; b.textContent = nm.slice(k + 3); const c = document.createElement('span'); c.className = 'n2s'; c.textContent = nm.slice(k + 3).replace(/^(\d\d\/\d\d)\/\d\d (\d+) h · /, '$1 $2h · '); e.append(a, sp, b, c); } else e.textContent = nm; } /* v0.89.0 : sur téléphone, lieu sur la 1re ligne, date heure FL sur la 2e */ $('zoneName').textContent = current.id && !String(I.name).startsWith(current.name) ? ' · ' + current.name : ''; if ($('lieuName')) $('lieuName').textContent = current.id ? current.name : '';
  $('ver').textContent = VERSION;
  { const PI = passInfo(I); $('linkBox').classList.toggle('hidden', !PI); /* v0.50.0 (lot 3) : passage commun ; v0.51.0 : affiché pour toutes ses équipes, la première aussi */
    $('btnAddTeam').textContent = `＋ Équipe ${tl(PI ? PI.teams.length + 1 : 2)} sur le même passage`; $('btnPassPdf').classList.toggle('hidden', !PI);
    if (PI) { const pl = teamPlaced(I), R = zRoot(I), out = passOuts(passSols(I));
      $('linkInfo').innerHTML = `Équipe <b>${tl(PI.idx + 1)}</b> sur ${PI.teams.length} du passage de « ${esc(PI.lead.name)} ».` + (out.length ? ` <b class="warn">⚠️ ${out.length > 1 ? 'Équipes ' + out.map(tl).join(', ') + ' hors de leur zone' : 'Équipe ' + out[0] + ' hors de sa zone'} de relaxation.</b>` : '');
      $('linkDelayRow').classList.toggle('hidden', !I.link); if (I.link) setVal('i_linkDelay', Math.round(+I.link.delay || 0));
      $('teamZInfo').textContent = !I.link ? 'Première équipe : elle porte le FL, la vitesse, le cap avion et l\'heure du passage. Tirer son vecteur déplace tout le passage.' : I.zst === 'todo' ? 'ZMT à poser : rien n\'est calculé pour cette équipe tant que sa ZMT et son PTU ne sont pas posés.' : I.zst === 'ptu' ? `ZMT posée (${fmtPos(I.ozmt)}) : PTU à poser.` : R !== I ? `Même ZMT et même PTU que l'équipe ${tl(teamNo(R))}.` : I.ozmt ? `ZMT de cette équipe : ${fmtPos(I.ozmt)}` : 'ZMT : celle de la zone.';
      const bp = $('btnTeamPlace'); bp.classList.toggle('hidden', !I.link); bp.textContent = !pl ? (I.zst === 'ptu' ? '📍 Poser le PTU' : '📍 Poser la ZMT') : '📍 Reposer la ZMT et le PTU'; bp.classList.toggle('primary', !pl);
      $('btnPassShift').classList.toggle('hidden', !out.length); $('btnOpen4').classList.toggle('hidden', !(pl && I.manual && I.keepH === false)); }
    ['v_fl', 'v_ac', 'v_acKt', 'v_acH', 'v_acM', 'v_acP', 'v_acAuto', 'v_cap', 'v_capM', 'v_capP', 'v_capAuto'].forEach(id => { const el = $(id); if (el) el.disabled = !!I.link; }); }
  setVal('i_hPtu', I.hPtu); { const hs = $('i_hand'), au = sol && sol.ok ? sol.hand : null; hs.options[0].textContent = au ? `Proposé : main ${au}` : 'Proposé (ZMT et PTU à poser)'; hs.value = (I.handManual === 'droite' || I.handManual === 'gauche') ? I.handManual : ''; } setVal('i_tGreen', I.tGreen); setVal('i_tRed', I.tRed); { const LA = passLead(I) || I; setVal('i_apprNm', LA.apprNm); setVal('i_exitNm', LA.exitNm); } /* v0.51.2 : valeurs de l'avion, portées par la première équipe */
  DEF_FIELDS.forEach(([k]) => setVal('d_' + k, prm.def[k]));
  $('zmtInfo').textContent = zmtOf() ? fmtPos(zmtOf()) : 'Pas encore placée.';
  $('ptuInfo').textContent = I.ptu ? fmtPos(I.ptu) : 'Pas encore placé.';
  $('btnPlaceZ').classList.toggle('on', placing === 'Z'); $('btnPlaceP').classList.toggle('on', placing === 'P');
  setVal('p_lieuKm', prm.lieuKm); setVal('p_holdMs', prm.holdMs); /* v0.89.0 (oubli corrigé en 0.90.0) ; v0.90.0 */
  setVal('p_margin', prm.margin); setVal('p_perfMargin', prm.perfMargin); setVal('p_routeTol', prm.routeTol); setVal('p_plKm', prm.plKm); setVal('p_plTraceKm', prm.plTraceKm); setVal('p_gpxTick', prm.gpxTick); setVal('p_gpxZoneSym', prm.gpxZoneSym); setVal('p_vff', prm.vff); setVal('p_sumMargin', prm.sumMargin); setVal('p_relRound', prm.relRound); setVal('p_sumProm', prm.sumProm); setVal('p_sumGlide', prm.sumGlide); setVal('p_relCapMax', prm.relCapMax); setVal('p_courtKm', prm.courtKm); setVal('p_osoKm', prm.osoKm); setVal('p_zdAfterKm', prm.zdAfterKm); setVal('p_osoFt', prm.osoFt); setVal('p_tRef', prm.tRef); setVal('p_lostVmin', prm.lostVmin); setVal('p_lostVmax', prm.lostVmax); setVal('p_offKm', prm.offKm); setVal('p_zrtBtnMax', prm.zrtBtnMax); setVal('p_wxGapH', prm.wxGapH); setVal('p_tileQ', prm.tileQ); ['zpnH', 'zpnOff', 'zpnSpan', 'zpnStep', 'zdrDrop', 'zdrAng', 'zdrOff', 'zdrEnd', 'zdrSeeM', 'aipKm', 'aipPjeNm', 'aipUp', 'aipActKm', 'ptuCircle', 'lieuKm', 'aipAltZoom'].forEach(k => setVal('p_' + k, prm[k])); zxFill(); try { aipFill(); } catch (e) { console.error(e); } setVal('p_zfMemMo', prm.zfMemMo); setVal('p_zfWaitS', prm.zfWaitS); setVal('p_tileMax', prm.tileMax); setVal('p_bgUnder', isNetSrc(prm.bgUnder) ? prm.bgUnder : 'esri');
  setVal('a_long', I.secLong); setVal('a_lat', I.secLat);
  syncQuick(); syncJump();
  const open = !$('sheet').classList.contains('hidden');
  if (open && lastTab === 'isv') { renderPtList(); renderIsvTab(); renderVol(); renderZrt(); ZF.render(); } /* v0.89.0 : fichiers du lieu et calques dans Prépa ISV */ /* v0.6.2 : onglet Vol fusionné dans ISV ; v0.6.3 : liste des ISV en tête */
  if (open && lastTab === 'brief') renderBrief();
  if (open && lastTab === 'params') renderCans();
  if (isvMenuOpen) renderIsvTree();
  syncBase(); ZF.load(); if (ZF.ui) ZF.ui.syncWarn(); /* v0.64.0 : fond Internet selon les droits de la zone, fichiers de la zone en mémoire, avertissement de validité des SUP AIP affichés */
}
function syncQuick() {
  const I = isv();
  syncShowPop();
  $('qRev').classList.toggle('hidden', !!I.link); if ($('v_acRev')) $('v_acRev').classList.toggle('hidden', !!I.link);
  /* v0.52.12 : « Vect. auto » toujours présent dans le sous-menu du bouton Vecteur, grisé quand il n'y a rien à remettre en automatique */
  $('qVecAuto').disabled = passInfo(I) ? passTeams(I).filter(teamPlaced).length < 2 : !(I.manual || I.vecHeading != null || I.capManual != null || I.reversed || Math.abs(+I.tFall - tLongest()) > 0.05);
  $('qVec').classList.toggle('on', vecPopOpen);
  if ($('qZero')) $('qZero').classList.toggle('on', zeroWind); $('qWinds').classList.toggle('on', !$('windsBox').classList.contains('hidden'));
  $('qPoint').classList.toggle('on', ptOpen || !!(placing && typeof placing === 'object' && placing.kind !== 'move'));
  if (typeof syncPtPop === 'function') try { syncPtPop(); } catch (e) {}
}
function quick(fn) { fn(); persist(); fillInputs(); redraw(); }
/* v0.45.0 (Henri) : le bouton « Relax » devient « Affichage » : il ouvre, à sa droite, un interrupteur par élément de la carte
   (allumé = affiché). On referme en touchant la carte ou en rappuyant sur le bouton. Ce qui est masqué l'est aussi dans le PDF.
   [clé de current.show, libellé, pictogramme, affiché par défaut] */
/* v0.61.0 (Henri, 02/12) : ordre du menu ; ['ZRT'] = place des couches importées (ZRT, zones de danger), un bouton par fichier */
const SHOW_ITEMS = [
  ['trace', 'Trace', '<path d="M3 18L21 6" stroke="#000" stroke-width="6"/><path d="M3 18L21 6" stroke="#ff3fb4" stroke-width="3.4"/><circle cx="12" cy="12" r="3" fill="#ff3fb4" stroke="#111"/>', true],
  ['zdr', 'ZDR (descente rapide)', '<path d="M3 19L21 7" stroke="#ff3fb4" stroke-width="2.4"/><path d="M6 21l3-6 9-6 3 2" fill="none" stroke="#000" stroke-width="4.5"/><path d="M6 21l3-6 9-6 3 2" fill="none" stroke="#ff3fb4" stroke-width="2.2" stroke-dasharray="4 3"/>', true],
  ['zpn', 'ZPN (perte de niveau)', '<path d="M3 20L21 8" stroke="#ff3fb4" stroke-width="2.4"/><path d="M15 12l-4-6-8 6" fill="none" stroke="#000" stroke-width="4.5"/><path d="M15 12l-4-6-8 6" fill="none" stroke="#ff3fb4" stroke-width="2.2" stroke-dasharray="4 3"/><circle cx="11" cy="6" r="2.4" fill="#ff3fb4" stroke="#111"/>', true],
  ['ptu', 'ZMT et PTU', '<circle cx="8" cy="12" r="5" fill="#ffd400" stroke="#111" stroke-width="2"/><circle cx="17" cy="12" r="4" fill="none" stroke="#ff8c00" stroke-width="2.4"/><path d="M17 5v14M10.5 12h13" stroke="#ff8c00" stroke-width="1.6"/>', true],
  ['ptuc', 'Cercle PTU', '<circle cx="12" cy="12" r="8.5" fill="none" stroke="#ffd400" stroke-width="1.4" stroke-dasharray="2.5 3"/><circle cx="12" cy="12" r="2.6" fill="#ffd400" stroke="#111"/>', true],
  ['alt', 'Zones de posé', '<circle cx="12" cy="12" r="6" fill="none" stroke="#000" stroke-width="4.5"/><circle cx="12" cy="12" r="6" fill="none" stroke="#ff2020" stroke-width="2.6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="#ff2020" stroke-width="2.2"/>', true],
  ['sum', 'Sommets, zones délicates', '<rect x="7" y="7" width="10" height="10" transform="rotate(45 12 12)" fill="#b388ff" stroke="#111" stroke-width="2"/>', true],
  ['vec', 'Vecteur de largage', '<path d="M5 19L19 5" stroke="#fff" stroke-width="6"/><path d="M5 19L19 5" stroke="#000" stroke-width="3"/><circle cx="5" cy="19" r="4" fill="#1ec83c" stroke="#111"/><circle cx="19" cy="5" r="4" fill="#ff2020" stroke="#111"/>', true],
  ['appr', 'Approche et dégagement', '<path d="M3 20L15 8" stroke="#fff" stroke-width="2.4" stroke-dasharray="4 3"/><path d="M12 6h7v7" fill="none" stroke="#fff" stroke-width="2.4"/>', true],
  ['oso', 'Points OSO et haut', '<circle cx="6" cy="16" r="4" fill="#9a9a9a" stroke="#000" stroke-width="1.5"/><circle cx="15" cy="17" r="4" fill="#ffe600" stroke="#000" stroke-width="1.5"/><path d="M17 3l5 9H12z" fill="#ffd400" stroke="#000" stroke-width="1.2"/>', true],
  ['relax', 'Zone de relaxation', '<path d="M12 3.5c5 0 8.5 3 8.5 8s-3 9-8 9-9-4-9-9 3.5-8 8.5-8z" fill="none" stroke="#00e5ff" stroke-width="2.6"/>', true],
  ['reach', 'Zones PTU possible', '<circle cx="12" cy="12" r="8" fill="none" stroke="#ffd400" stroke-width="2.2" stroke-dasharray="4 3"/><circle cx="12" cy="12" r="2.6" fill="#ffd400" stroke="#111"/>', false],
  ['aip', 'Zones de l\'AIP à activer', '<path d="M4 6h16v12H4z" fill="#3d8bff" fill-opacity=".14" stroke="#3d8bff" stroke-width="2.2"/><path d="M8 15l8-6" stroke="#ff1744" stroke-width="2.6"/>', true],
  ['ZRT'],
  ['power', 'Lignes électriques', '<path d="M3 18C8 10 16 10 21 18" fill="none" stroke="#000" stroke-width="4.5" opacity=".5"/><path d="M3 18C8 10 16 10 21 18" fill="none" stroke="#ffc400" stroke-width="2.4"/><path d="M12 4l-3 7h4l-2 7" fill="none" stroke="#ffc400" stroke-width="1.8"/>', false],
  ['sec', 'Zone de recherche du point haut', '<path d="M3 9l8-5 10 6v8l-9 3-9-5z" fill="#ff8c00" fill-opacity=".45" stroke="#ff8c00" stroke-width="1.4"/>', false],
  ['lost', 'Voile libérée', '<path d="M4 19L20 6" stroke="#000" stroke-width="7" stroke-linecap="round" opacity=".5"/><path d="M4 19L20 6" stroke="#4d8dff" stroke-width="4.5" stroke-linecap="round"/><circle cx="4" cy="19" r="2.6" fill="#fff" stroke="#000"/><circle cx="20" cy="6" r="2.6" fill="#fff" stroke="#000"/>', false]];; /* v0.52.0 : le bouton « ZRT » global est remplacé par un bouton par couche importée */
let showOpen = false, zrtOpen = false;
const showAvail = k => (k === 'reach' ? !!(isv().link && teamPlaced(isv())) : k === 'zpn' || k === 'zdr' ? !!(isv().zx && isv().zx[k]) : k === 'aip' ? !!aipKey() : k === 'ptuc' ? !!zmtOf() : true);
function syncShowPop() {
  const pop = $('showPop'), b = $('qShow'); if (!pop || !b) return;
  pop.classList.toggle('hidden', !showOpen); b.classList.toggle('on', showOpen);
  showPopClosed();
  b.classList.toggle('part', SHOW_ITEMS.some(([k, , , d]) => d && !current.show[k] && showAvail(k))); /* quelque chose d'habituellement affiché est masqué */
  syncStepBar(); /* v0.45.1 (photo d'Henri) : le bandeau jaune d'étape passait par-dessus le menu → masqué tant que le menu est ouvert */
  if (!showOpen) { pop._was = false; $('bgHold').appendChild($('bgBox')); return; }
  const sc0 = pop._was ? pop.scrollTop : 0; pop._was = true; /* v0.75.0 (Henri) : le menu défile ; un appui sur un interrupteur le reconstruit sans le ramener en haut */
  $('bgHold').appendChild($('bgBox')); pop.textContent = '';
  { const h = document.createElement('div'); h.className = 'sph'; h.innerHTML = '<b>Affichage</b><button class="spx" title="Fermer">✕</button>'; h.querySelector('button').addEventListener('click', e => { e.stopPropagation(); closeShowPop(); }); pop.appendChild(h); } /* v0.45.1 (Henri) : croix pour refermer, en plus du toucher sur la carte */
  /* v0.64.0 (Henri, 08/12) : un bouton par fichier (SUP AIP : « ZRT 250/26 ») ; au-delà de prm.zrtBtnMax couches, un seul bouton « ZRT » qui déplie la liste */
  const zrtLabel = z => (z.sup ? `SUP AIP ${z.sup.num}` : z.name); /* v0.89.0 : « SUP AIP 250/26 », ou le nom du calque */
  function zrtOne(z, sub) { const on = z.show !== false, kc = layerKind(z).c, x = document.createElement('button'); x.className = (on ? 'on' : '') + (sub ? ' sub' : ''); const label = zrtLabel(z); x.title = (on ? 'Masquer : ' : 'Afficher : ') + (z.sup ? `${label} — ${z.sup.title || z.name}` : label);
    x.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 6h16v12H4z" fill="${kc}" fill-opacity=".12" stroke="${kc}" stroke-width="2" stroke-dasharray="5 3"/></svg><span></span>`; x.querySelector('span').textContent = label;
    x.addEventListener('click', e => { e.stopPropagation(); z.show = !on; delete z.tmpShow; Undo.mark(); persist(); syncShowPop(); redraw(); fillInputs(); }); pop.appendChild(x); }
  function zrtBtns() { const Z = current.zrt, max = Math.max(1, Math.round(+prm.zrtBtnMax || 4)); if (Z.length <= max) { Z.forEach(z => zrtOne(z)); return; }
    const nOn = Z.filter(z => z.show !== false).length, x = document.createElement('button'); x.className = nOn ? 'on' : ''; x.title = 'Choisir les SUP AIP et calques affichés';
    x.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 6h16v12H4z" fill="#ff2020" fill-opacity=".12" stroke="#ff2020" stroke-width="2" stroke-dasharray="5 3"/></svg><span></span>'; x.querySelector('span').textContent = `SUP AIP et calques (${nOn}/${Z.length}) ${zrtOpen ? '▾' : '▸'}`; x.querySelector('span').style.textDecoration = 'none';
    x.addEventListener('click', e => { e.stopPropagation(); zrtOpen = !zrtOpen; syncShowPop(); }); pop.appendChild(x);
    if (zrtOpen) { const all = document.createElement('button'); all.className = 'sub on'; all.innerHTML = '<span></span>'; all.querySelector('span').textContent = nOn === Z.length ? 'Tout masquer' : 'Tout afficher'; all.addEventListener('click', e => { e.stopPropagation(); const v = nOn !== Z.length; Z.forEach(z => { z.show = v; delete z.tmpShow; }); Undo.mark(); persist(); syncShowPop(); redraw(); fillInputs(); }); pop.appendChild(all); Z.forEach(z => zrtOne(z, true)); } }
  SHOW_ITEMS.filter(([k]) => showAvail(k) /* v0.66.0 : ZPN et ZDR seulement si elles sont prévues ; v0.50.0 : seulement pour une équipe liée ; v0.51.0 : déjà posée (pendant la pose les pointillés sont toujours là) */).forEach(([k, label, svg]) => { if (k === 'ZRT') { zrtBtns(); return; } const x = document.createElement('button'); x.className = current.show[k] ? 'on' : ''; x.title = (current.show[k] ? 'Masquer : ' : 'Afficher : ') + label;
    x.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24">${svg}</svg><span></span>`; x.querySelector('span').textContent = label;
    x.addEventListener('click', e => { e.stopPropagation(); current.show[k] = !current.show[k]; if (k === 'power') delete current.show.pwTmp; if (k === 'relax') delete current.show.relaxTmp; if (k === 'aip') delete current.show.aipTmp;
      /* v0.80.1 (Henri : « une fois sur deux, ça les laisse ») : un choix à la main pendant une étape qui les affiche d'office est retenu pour
         cette étape (show.man[k] = l'étape) ; sinon powerTmpSync les rallumait aussitôt */
      if (k === 'power' || k === 'relax' || k === 'aip') { const S = current.show, c = tmpCtx()[k]; S.man = Object.assign({}, S.man); if (c) S.man[k] = c; else delete S.man[k]; }
      if (k === 'power' && current.show.power && window.powerAuto) setTimeout(() => window.powerAuto(false), 0); /* allumées à la main : lignes de la zone téléchargées si elles manquent */
      Undo.mark(); persist(); syncShowPop(); redraw(); }); pop.appendChild(x); });
  layShowSection(pop); /* v0.90.0 : calques de l'ISV */
  pop.appendChild($('bgBox')); /* v0.89.0 : fond de carte et photos géoréférencées (venus de l'onglet Zones), en bas du menu */
  const r = b.getBoundingClientRect(); pop.style.maxWidth = `${Math.round(innerWidth - r.right - 12)}px`; pop.style.left = `${Math.round(r.right + 6)}px`; pop.style.top = `${Math.round(Math.max(safeTop() + 8, Math.min(innerHeight - pop.offsetHeight - 8, r.top + r.height / 2 - pop.offsetHeight / 2)))}px`; /* v0.94.4 (Henri) : jamais sous la barre d'état de l'iPhone (✕ flouté) */
  pop.scrollTop = sc0;
}
function closeShowPop() { if (showOpen) { showOpen = false; syncShowPop(); } }
/* v0.94.15 : en fermant le menu Affichage, on revient à la pose mise de côté */
function showPopClosed() { if (!showOpen && suspended) setTimeout(resumePlacing, 0); }
$('qShow').addEventListener('click', () => { showOpen = !showOpen; if (showOpen) closeSheet(); syncShowPop(); });
/* v0.52.12 (Henri) : bouton Vecteur → sous-boutons « Vect. auto » et « ⇅ Sens », à droite du bouton (comme ＋ Point) */
var vecPopOpen = false;
function syncVecPop() { const p = $('vecPop'); p.classList.toggle('hidden', !vecPopOpen); $('qVec').classList.toggle('on', vecPopOpen); if (!vecPopOpen) return;
  const r = $('qVec').getBoundingClientRect(); p.style.left = `${Math.round(r.right + 6)}px`; p.style.top = `${Math.round(Math.max(8, Math.min(r.top + r.height / 2 - 25, innerHeight - p.offsetHeight - 8)))}px`; } /* 28/12/2026 : téléphone couché, le dernier bouton sortait de l'écran */
function closeVecPop() { if (vecPopOpen) { vecPopOpen = false; syncVecPop(); } }
$('qVec').addEventListener('click', () => { vecPopOpen = !vecPopOpen; fillInputs(); syncVecPop(); });
document.addEventListener('pointerdown', e => { if (vecPopOpen && !$('vecPop').contains(e.target) && e.target !== $('qVec')) closeVecPop(); }, true);
$('qCover').addEventListener('click', () => coverSearch()); /* v0.79.0 */
['qVecAuto', 'qRev', 'qCover'].forEach(id => $(id).addEventListener('click', () => setTimeout(closeVecPop, 0)));
if ($('v_acRev')) $('v_acRev').addEventListener('click', () => revClick());
$('qRev').addEventListener('click', () => revClick());
function revClick() { const I0 = isv(); if (passInfo(I0)) { const L = passLead(I0); L.prev = !(L.prev || L.reversed); L.reversed = false; L.pauto = L.vecHeading; passAutoUi('Sens du passage inversé'); return; } /* v0.51.0 */ flipVec(); }
/* v0.52.12 (Henri) : inverser le sens = rotation de 180° : RIEN ne bouge sur la trace (même point d'ouverture, même trace, même hauteur).
   Vecteur automatique : il est d'abord figé tel quel (point de largage actuel, hauteur gardée, route figée), sinon l'ouverture
   glissait de quelques dizaines de mètres le long de la trace en changeant de sens. */
function flipVec() { const I = isv(); compute(); if (!sol || !sol.ok) { quick(() => { I.reversed = !I.reversed; }); return; }
  if (!I.manual) { I.manual = { lat: sol.vec.attach.lat, lng: sol.vec.attach.lng }; I.keepH = true; I.along = alongAt(sol.cap); I.vecHeading = sol.acHeading; I.reversed = false; solKey = null; compute(); }
  const t = { lat: sol.attachOuv.lat, lng: sol.attachOuv.lng }; /* point d'ouverture RÉEL du para sur la trace (pas ouvO, d'avant glissement) */
  quick(() => { I.vecHeading = n360((I.vecHeading != null ? I.vecHeading : sol.acHeading) + 180); I.reversed = false; solKey = null;
    const e0 = elev0(), inp = calcInput(I); let m = I.manual;
    for (let k = 0; k < 8; k++) { const s = Calc.solve(Object.assign({}, inp, { manual: m }), prm, F, e0); if (!s.ok || !s.attachOuv) break; const d = Calc.toLocal(s.attachOuv, t); if (Math.hypot(d.x, d.y) < 1) break; m = Calc.fromLocal(m, d); }
    I.manual = m; solKey = null; }); }
$('qVecAuto').addEventListener('click', () => { if (passInfo()) { /* v0.51.0 (Henri) : dans un passage, « Vecteur automatique » recalcule TOUT le passage (ZMT, PTU, délais, FL et hauteurs d'ouverture gardés) */ passAutoUi('Passage recalculé : toutes les équipes dans leur zone'); return; } quick(() => { const I = isv(); I.manual = null; I.keepH = false; I.along = null; I.vecHeading = null; I.vecAutoH = null; I.capManual = null; I.reversed = false; I.tFall = tLongest(); I.cdoRef = null; }); toast(`Trace la plus longue : vecteur et cap para recalculés, ${fmt1(tLongest())} s de chute libre`); });
/* v0.86.0 (Henri, 22/12/2026) : « Vect. auto » devient « Trace la plus longue » : en plus de tout remettre en automatique, le temps de chute
   passe au temps de référence (prm.tRef, 4 s par défaut) : ouverture la plus haute, donc trace la plus longue. Il gardait sinon le temps de
   chute d'un calcul précédent sur la même zone. Dans un passage, comportement inchangé (v0.51.0 : FL et hauteurs d'ouverture gardés). */
function tLongest() { return +prm.tRef > 0 ? +prm.tRef : 4; }
/* v0.18.0 : bouton Vent 0 supprimé (Henri) */ if ($('qZero')) $('qZero').addEventListener('click', () => { zeroWind = !zeroWind; store.set('isv.zeroWind', zeroWind); fillInputs(); draw(); if (!$('windsBox').classList.contains('hidden')) renderWinds(); toast(zeroWind ? 'ESSAI : vent forcé à 0 partout' : 'Vent réel rétabli'); });
$('qIsv').addEventListener('click', () => toggleTab('isv'));
$('qBrief').addEventListener('click', () => toggleTab('brief')); /* v0.16.0 : bouton Briefing sous Prépa ISV */

// ---------- Saut : date et heure ----------
const hourOpts = Array.from({ length: 24 }, (_, h) => `<option value="${pad2(h)}">${pad2(h)} h</option>`).join('');
$('j_hour').innerHTML = hourOpts; $('t_hour').innerHTML = hourOpts;
function syncJump() {
  $('qWhen').innerHTML = `${fmtWhen(current.when).replace(' ', '<br>')}<br>FL${sol && sol.ok ? sol.fl : isv().fl}`;
  $('j_date').value = current.when.slice(0, 10); $('j_hour').value = current.when.slice(11, 13);
  setVal('j_fl', sol && sol.ok ? sol.fl : isv().fl); $('j_fl').disabled = !!isv().link;
  { const I = isv(), ok = sol && sol.ok; setVal('j_tFall', fmt1(ok ? sol.tFall : +I.tFall)); setVal('j_hOpen', ok ? Math.round(sol.hCmd) : (I.hOpenWant ? Math.round(I.hOpenWant) : '')); $('j_hOpen').placeholder = ok ? '' : 'après la ZMT'; } /* v0.93.6 */ /* v0.60.0 (Henri) : FL modifiable ici aussi ; équipe liée d'un passage : FL de la 1re équipe */
  const fz = wxFrozen(current.when.slice(0, 10)); $('wxInfo').innerHTML = (fz ? '<b>Vents de l\'export, gardés tels quels (rien ne se retélécharge).</b> ' : '') + wxStatus(wxFor(current.when.slice(0, 10)), current.when);
  $('j_wxNow').classList.toggle('hidden', !fz);
  $('j_now').classList.toggle('hidden', !ZF.netOk('wx')); /* v0.64.0 : « mettre à jour la prévision » n'a de sens qu'avec Internet */
  { const box = $('wxHours'), H = !fz && ZF.hasWx() ? ZF.wxHours() : []; box.innerHTML = ''; box.classList.toggle('hidden', !H.length); /* heures pour lesquelles le fichier météo a des vents : un appui cale l'heure du saut dessus */
    if (H.length) { const lab = document.createElement('span'); lab.textContent = 'Heures du fichier météo : '; box.append(lab); const i0 = Math.max(0, Math.min(H.length - 12, H.findIndex(w => w >= current.when) - 5));
      H.slice(i0, i0 + 12).forEach(w => { const b = document.createElement('button'); b.textContent = fmtWhen(w); if (w === current.when) b.className = 'on'; b.onclick = () => setWhen(w); box.append(b); }); } }
}
const fmtFetched = ts => { const d = new Date(ts); return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)} à ${pad2(d.getHours())}h${pad2(d.getMinutes())}`; };
const wxFailed = {}; // jour → dernier téléchargement raté ({ why } si Open-Meteo a refusé la demande, v0.80.2)
/* raison d'un refus d'Open-Meteo, en clair : surtout la date hors de la période servie */
function wxWhy(reason, date) { if (reason === 'avant mars 2021') return 'Date trop ancienne : Open-Meteo n\'a pas de vents archivés avant mars 2021. Calcul sans vent.'; const m = /from (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/.exec(reason || ''), fr = d => d.split('-').reverse().join('/');
  if (m) return date > m[2] ? `Date trop loin dans le futur : la prévision en ligne va au plus jusqu'au ${fr(m[2])}. Calcul sans vent.` : `Date trop ancienne : pas de prévision archivée avant le ${fr(m[1])}. Calcul sans vent.`;
  return `Prévision refusée par Open-Meteo (${reason}). Calcul sans vent.`; }
function wxStatus(rec, when) {
  if (!rec && !ZF.netOk('wx')) return '⚠️ Aucune donnée météo pour ce jour : charge un fichier météo ou autorise Internet (Prépa ISV › Fichiers du lieu). Calcul sans vent.';
  if (rec && rec.src === 'grib') { const hs = rec.exact.map(w => `${+w.slice(11, 13)}h`).join(', '), all = ZF.wxHours(), mx = ZF.wxInterp(rec, when); /* v0.64.0 : fichier météo ; v0.64.1 : interpolation entre deux heures */
    return `${esc(rec.model)} · run du ${fmtRun(rec.run)}${rec.net ? ' · complété par Internet' : ''} · ` + (rec.time.length ? `heures du fichier ce jour : ${hs || 'aucune'}${mx ? ` · <b>vents interpolés entre ${+mx[0].slice(11, 13)}h et ${+mx[1].slice(11, 13)}h</b>` : rec.time.includes(when) ? '' : rec.net && (rec.net.time || []).includes(when) ? ' <b>(pas cette heure : vents d\'Internet)</b>' : ' <b class="warn">(pas de vent à cette heure : calcul sans vent)</b>'}` : `<b class="warn">le fichier ne couvre pas ce jour (il va du ${all.length ? fmtWhen(all[0]) : '?'} au ${all.length ? fmtWhen(all[all.length - 1]) : '?'}) : calcul sans vent</b>`); }
  /* v0.80.2 (Henri) : le message disait « Pas de réseau » alors que le réseau marchait et que c'était la DATE qui était refusée */
  if (!rec) { const f = wxFailed[when.slice(0, 10)]; if (f && f.why) return `⚠️ ${esc(wxWhy(f.why, when.slice(0, 10)))}`; return navigator.onLine === false || f ? '⚠️ Pas de réseau et aucune prévision gardée pour ce jour.' : 'Prévision en cours de téléchargement…'; }
  const ok = (rec.time || []).includes(when);
  return `${rec.model.split(' (')[0]} · prévision du ${fmtFetched(rec.fetched)} · 9 points sur ${Math.round(rec.halfKm * 2)} km${Date.now() - rec.fetched > 3 * 3600e3 && !/archives/.test(rec.model) ? ' <b class="warn">(ancienne : mets à jour si tu as du réseau)</b>' : ''}${/archives/.test(rec.model) ? ' · <b>vents archivés : rejeu d\'un saut passé</b>' : ''}${ok ? '' : ' <b class="warn">(pas de donnée à cette heure)</b>'}`;
}
let wxBusy = null, wxBusyD = '', gridWait = 0;
/* v0.94.7 (Henri, 25/12) : la trace est cachée tant que les vents de l'ISV se téléchargent (première prévision, ou grille agrandie parce que la
   trace en sortait) : avant, une trace provisoire s'affichait puis bougeait toute seule quelques secondes plus tard. */
function wxWaitNow() { return !!(gridWait || (wxBusy && wxBusyD === current.when.slice(0, 10))); }
async function ensureWx(force, date) {
  date = date || current.when.slice(0, 10);
  const fz = wxFrozen(date); if (fz && !force) return fz; /* v0.51.5 : vents de l'export gardés */
  if (!ZF.netOk('wx')) return wxFor(date); /* v0.64.0 : pas d'Internet pour la météo de cette zone → fichiers seulement */
  if (force) { const L = passLead(isv()) || isv(); if (L.wxf) { delete L.wxf; persist(); } }
  const have = wxCached(current.id, date);
  /* v0.52.8 (Henri, 26/11) : une ISV est calculée avec les vents choisis et NE BOUGE PLUS toute seule : plus de retéléchargement
     automatique (avant : au bout d'1 h, au retour sur l'appli, au retour du réseau, à chaque PTU posé…). Nouvelle prévision seulement
     sur demande (« Maintenant », « Recalculer avec la prévision actuelle ») ou pour une date jamais téléchargée. NE PAS remettre de durée de vie. */
  if (have && !force && wxFits(have)) return have;
  if (have && !force && !wxFits(have) && navigator.onLine === false) return have;
  if (!force && !isv().ptu && !zmtOf(isv())) return have; /* v0.81.0 : ZMT propre à l'équipe comptée aussi */ // rien à calculer tant qu'aucun point n'est placé
  /* 28/12/2026 : lieu, ISV ou jour changé pendant un téléchargement → on attend sa fin, puis on demande la bonne prévision (avant : jamais demandée) */
  const w0 = wxWanted(), what = [current.id, date, w0.center.lat.toFixed(2), w0.center.lng.toFixed(2), w0.halfKm].join('|'), z0 = current;
  if (wxBusy) { const b = wxBusy; if (b.what === what) return b.p; await (b.p || new Promise(r => setTimeout(r, 200))); return current === z0 || current.id === z0.id ? ensureWx(false, date) : have; }
  let done; wxBusy = { what, p: new Promise(r => { done = r; }) }; wxBusyD = date; $('wxInfo').innerHTML = 'Téléchargement de la prévision…'; redraw();
  try { const r = await wxFetch(current, date); delete wxFailed[date]; return r; }
  catch (e) { wxFailed[date] = e && e.why ? { why: e.why } : true; toast(e && e.why ? (have ? 'Prévision refusée : prévision gardée, téléchargée le ' + fmtFetched(have.fetched) : wxWhy(e.why, date)) : have ? 'Pas de réseau : prévision gardée, téléchargée le ' + fmtFetched(have.fetched) : 'Prévision impossible à télécharger (réseau ?)'); return have; }
  finally { wxBusy = null; wxBusyD = ''; done(wxCached(z0.id, date)); fillInputs(); redraw(); }
}
function setWhen(w) { current.when = w; setTimeout(() => { try { syncTUse(); } catch (e) { } }, 0); const I = isv(); passTeams(I).forEach(x => { x.when = w; if (x.nameAuto) x.name = isvAutoName(x); }); { const L0 = passLead(I); if (L0) passRename(L0, isvAutoName(L0)); } /* v0.50.0 : date et heure communes au passage */ I.when = w; if (I.nameAuto) I.name = isvAutoName(I); persist(); fillInputs(); redraw(); ensureWx(false); }
$('qWhen').addEventListener('click', () => { $('jumpBox').classList.toggle('hidden'); syncJump(); if ($('jumpBox').classList.contains('hidden')) closeWhenFirst(); });
$('jumpOk').addEventListener('click', () => { $('jumpBox').classList.add('hidden'); closeWhenFirst(); });
$('j_minus').addEventListener('click', () => setWhen(shiftWhen(current.when, -1)));
$('j_plus').addEventListener('click', () => setWhen(shiftWhen(current.when, 1)));
$('j_now').addEventListener('click', () => { setWhen(nowWhen()); ensureWx(true); });
$('j_wxNow').addEventListener('click', async () => { if (!(await ask('Abandonner les vents de l\'export et recalculer avec la prévision actuelle ? Le vecteur et la trace peuvent bouger.', undefined, null, 'Recalculer'))) return;
  await ensureWx(true); passMem = {}; solKey = null; compute(); syncJump(); redraw(); toast('Recalculé avec la prévision actuelle'); });
$('j_date').addEventListener('change', e => { if (e.target.value) setWhen(e.target.value + current.when.slice(10)); });
$('j_hour').addEventListener('change', e => setWhen(current.when.slice(0, 11) + e.target.value + ':00'));
/* v0.60.0 (Henri, 02/12) : le FL saisi dans la fenêtre date / heure passe par la saisie de Prépa ISV (v_fl), donc exactement les mêmes règles
   (trace gardée, passage, contrôles, messages) et la même valeur partout */
/* v0.93.6 (Henri) : temps de chute ou hauteur de CDO saisis dans la fenêtre du bouton vert ; une hauteur saisie avant la trace est gardée
   (I.hOpenWant) et appliquée dès que la trace est calculée (il faut le FL, le vent et l'altitude de la ZMT pour la changer en temps de chute) */
$('j_tFall').addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v) || v < 0 || v > 120) { syncJump(); return; } const I = isv(); I.tFall = v; delete I.hOpenWant; changed(); syncJump(); });
$('j_hOpen').addEventListener('change', e => { const v = numIn(e.target), I = isv(); if (isNaN(v)) { delete I.hOpenWant; persist(); syncJump(); return; }
  if (sol && sol.ok) { const f = $('v_hOpen'); f.value = String(Math.round(v)); f.dispatchEvent(new Event('change')); syncJump(); return; }
  I.hOpenWant = v; persist(); toast(`CDO à ${fmtInt(v)} m : appliquée dès que la trace sera calculée (après la ZMT et le PTU)`); syncJump(); });
function applyOpenWant() { const I = isv(); if (!I || !I.hOpenWant || !(sol && sol.ok)) return; const v = I.hOpenWant; delete I.hOpenWant; const f = $('v_hOpen'); f.value = String(Math.round(v)); f.dispatchEvent(new Event('change')); }
$('j_fl').addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v)) { syncJump(); return; } const f = $('v_fl'); f.value = String(Math.round(v)); f.dispatchEvent(new Event('change')); const cur = String(sol && sol.ok ? sol.fl : isv().fl); f.value = cur; e.target.value = cur; syncJump(); }); /* valeur refusée : les deux champs reviennent au FL en cours */

// ---------- Tableau des vents, à la verticale de la ZMT (date et heure indépendantes de la carte) ----------
let tWhen = null;
/* Point choisi sur la carte pour le tableau (windpick.js, v0.6.0) : prévision d'un seul point, gardée en mémoire (pas sur le téléphone) */
let windPt = null; const pickMem = {}, pickFailed = {};
async function wxFetchPoint(p, date) {
  const src = wxSource(date), ec = wxSource('9999-12-31'), old = Object.assign({}, src, { name: 'GFS (archives Open-Meteo)', models: 'gfs_seamless', hlev: HLEV_MF.slice(0, 2) }), tries = [[src, false, false], [src, true, true]].concat(src.kind === 'mf' ? [[ec, false, false], [ec, true, true]] : src.kind === 'hist' ? [[old, false, false], [old, true, true]] : []); /* v0.80.2 : archives aussi pour le tableau des vents */
  let js = null, used = src;
  for (const [s2, minimal, lite] of tries) { try { const r = await fetch(wxUrl([p.lat], [p.lng], date, s2, minimal, lite)); if (r.ok) { const j = await r.json(); if (wxEmpty(j)) continue; js = j; used = s2; break; } } catch (e) { if (navigator.onLine === false) break; } }
  const a = Array.isArray(js) ? js[0] : js; if (!a || !a.hourly) throw new Error('réseau');
  const slim = H => { const o = {}; Object.keys(H).forEach(k => { if (k !== 'time') o[k] = H[k].map(x => typeof x === 'number' ? Math.round(x * 10) / 10 : null); }); return o; };
  return { date, fetched: Date.now(), model: used.name, rh: true, center: { lat: p.lat, lng: p.lng }, halfKm: 0, lat0: p.lat, lng0: p.lng, dLat: 0.01, dLng: 0.01, n: 1, time: a.hourly.time,
    nodes: [{ elev: typeof a.elevation === 'number' ? a.elevation : 0, h: slim(a.hourly) }] };
}
const pickKey = (p, date) => p.lat.toFixed(4) + ',' + p.lng.toFixed(4) + '|' + date;
const pickLocal = date => { const zr = ZF.wxRec(date, null); return zr && windPt && ZF.wxCovers(zr, windPt) ? zr : null; }; /* v0.64.0 : le fichier météo de la zone couvre le point choisi */
async function ensurePick(date) {
  if (!ZF.netOk('wx')) return null;
  const k = pickKey(windPt, date), have = pickMem[k]; if (have && Date.now() - have.fetched < 3600e3) return have;
  try { const r = await wxFetchPoint(windPt, date); pickMem[k] = r; delete pickFailed[k]; return r; } catch (e) { pickFailed[k] = true; return have; }
}
function windRows(Fx, pt, e0) { // une ligne par tranche de 1 000 ft (FL), du sol au FL400
  const rows = [], add = (lab, alt) => { const w = Calc.windAt(Fx, pt.lat, pt.lng, alt), sd = Calc.spdDir(w); rows.push({ lab, h: alt - e0, dir: sd.dir, spd: sd.spd, T: w.T, RH: Calc.rhAt(Fx, pt.lat, pt.lng, alt) }); };
  add('Sol (10 m)', e0 + 10);
  for (let fl = 10; fl <= 400; fl += 10) { const alt = Calc.flToAlt(Fx, pt, fl); if (alt > e0 + 30) add('FL' + String(fl).padStart(3, '0'), alt); }
  return rows;
}
function renderWinds() {
  const date = tWhen.slice(0, 10);
  $('t_unpick').textContent = zmtOf() ? '↺ Revenir à la ZMT' : isv().ptu ? '↺ Revenir au PTU' : '↺ Revenir au centre';
  if (windPt && (pickLocal(date) || !ZF.netOk('wx'))) { /* v0.64.0 : point choisi → vents lus dans le fichier météo de la zone (Internet seulement si la météo de la zone vient d'Internet) */
    const zr = pickLocal(date), Fx = zr ? ZF.wxField(zr, tWhen, windPt) : null, de = ZF.elevSync(windPt), e0 = Fx ? (de != null ? de : Calc.modelElev(Fx, windPt.lat, windPt.lng)) : 0;
    $('t_date').value = date; $('t_hour').value = tWhen.slice(11, 13);
    $('t_info').innerHTML = (zr ? wxStatus(zr, tWhen) : ZF.hasWx() ? '⚠️ Ce point est hors de la zone couverte par le fichier météo (ou le fichier ne couvre pas ce jour).' : '⚠️ Aucune donnée météo : charge un fichier météo ou autorise Internet (Prépa ISV › Fichiers du lieu).') + ` · <b>au point choisi</b> (${fmtPos(windPt)})` + (Fx ? ` · hauteurs au-dessus du sol (${fmtInt(e0)} m)` : '');
    const tb = $('windsTable').querySelector('tbody'); tb.innerHTML = '';
    if (!Fx) { tb.innerHTML = '<tr><td colspan="6" class="mut">Pas de donnée.</td></tr>'; return; }
    windRows(Fx, windPt, e0).forEach(r => { const tr = document.createElement('tr'); tr.innerHTML = `<td>${r.lab}</td><td>${fmtInt(r.h)} m</td><td>${hdgAt(r.dir, windPt)}</td><td>${Math.round(r.spd * KT)} kt</td><td>${fmt1(r.spd)} m/s</td><td>${r.T == null ? '–' : Math.round(r.T) + ' °C'}</td><td>${r.RH == null ? '–' : Math.round(r.RH) + ' %'}</td>`; tb.append(tr); });
    return;
  }
  if (windPt) { /* point choisi sur la carte */
    const k = pickKey(windPt, date), rec = pickMem[k], Fx = rec ? fieldOf(rec, tWhen) : null, e0 = rec ? rec.nodes[0].elev : 0;
    $('t_date').value = date; $('t_hour').value = tWhen.slice(11, 13);
    $('t_info').innerHTML = (rec ? `${rec.model.split(' (')[0]} · prévision du ${fmtFetched(rec.fetched)}` : pickFailed[k] ? '⚠️ Prévision impossible à télécharger pour ce point (réseau ?).' : 'Prévision en cours de téléchargement…') +
      ` · <b>au point choisi</b> (${fmtPos(windPt)})` + (rec ? ` · hauteurs au-dessus du sol (${fmtInt(e0)} m)` : '');
    const tb = $('windsTable').querySelector('tbody'); tb.innerHTML = '';
    if (!Fx) { tb.innerHTML = `<tr><td colspan="6" class="mut">${rec ? 'Pas de donnée pour cette heure.' : '…'}</td></tr>`; return; }
    windRows(Fx, windPt, e0).forEach(r => { const tr = document.createElement('tr'); tr.innerHTML = `<td>${r.lab}</td><td>${fmtInt(r.h)} m</td><td>${hdgAt(r.dir, windPt)}</td><td>${Math.round(r.spd * KT)} kt</td><td>${fmt1(r.spd)} m/s</td><td>${r.T == null ? '–' : Math.round(r.T) + ' °C'}</td><td>${r.RH == null ? '–' : Math.round(r.RH) + ' %'}</td>`; tb.append(tr); });
    return;
  }
  /* v0.8.0 : par défaut à la verticale de la ZMT (demande d'Henri), visible dès la ZMT posée, avant le PTU */
  const z = zmtOf();
  const rec = wxFor(date), Fx = fieldOf(rec, tWhen), pt = z || wxWanted().center, e0 = elev0();
  $('t_date').value = date; $('t_hour').value = tWhen.slice(11, 13);
  $('t_info').innerHTML = wxStatus(rec, tWhen) + ` · à la verticale ${z ? 'de la ZMT' : isv().ptu ? 'du PTU' : 'du centre'} · hauteurs au-dessus du sol ${z ? 'de la ZMT ' : ''}(${fmtInt(e0)} m)`;
  const tb = $('windsTable').querySelector('tbody'); tb.innerHTML = '';
  if (!Fx) { tb.innerHTML = '<tr><td colspan="6" class="mut">Pas de donnée pour cette heure.</td></tr>'; return; }
  windRows(Fx, pt, e0).forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.lab}</td><td>${fmtInt(r.h)} m</td><td>${hdgN(r.dir)}</td><td>${Math.round(r.spd * KT)} kt</td><td>${fmt1(r.spd)} m/s</td><td>${r.T == null ? '–' : Math.round(r.T) + ' °C'}</td><td>${r.RH == null ? '–' : Math.round(r.RH) + ' %'}</td>`;
    tb.append(tr);
  });
}
async function setTWhen(w) { tWhen = w; syncTUse(); renderWinds(); if (windPt && (pickLocal(w.slice(0, 10)) || !ZF.netOk('wx'))) return; if (windPt) { const p0 = windPt; await ensurePick(w.slice(0, 10)); if (windPt === p0) renderWinds(); return; } const d = w.slice(0, 10), have = wxFor(d); if (wxFrozen(d)) { renderWinds(); return; } if (!have) { await ensureWx(false, d); renderWinds(); } } /* v0.52.8 : pas de retéléchargement automatique (voir ensureWx) */
$('qWinds').addEventListener('click', () => { const b = $('windsBox'); if (!b.classList.contains('hidden')) { b.classList.add('hidden'); syncQuick(); WindPick.sync(); return; } WindPick.reset(); b.classList.remove('hidden'); syncQuick(); setTWhen(current.when); });
WindPick.init({ map, isOpen: () => !$('windsBox').classList.contains('hidden'),
  open: () => { $('windsBox').classList.remove('hidden'); syncQuick(); setTWhen(tWhen || current.when); },
  close: () => { $('windsBox').classList.add('hidden'); syncQuick(); },
  onPick: p => { windPt = p; if (!$('windsBox').classList.contains('hidden')) setTWhen(tWhen || current.when); }, restoreBanner: () => placeBanner() });
$('t_close').addEventListener('click', () => { $('windsBox').classList.add('hidden'); syncQuick(); });
$('t_minus').addEventListener('click', () => setTWhen(shiftWhen(tWhen, -1)));
$('t_plus').addEventListener('click', () => setTWhen(shiftWhen(tWhen, 1)));
$('t_now').addEventListener('click', () => setTWhen(nowWhen()));
/* v0.52.8 (Henri, 26/11) : choisir dans le tableau des vents la date et l'heure du CALCUL (bouton vert du haut, trace) */
function syncTUse() { const b = $('t_use'); if (b) b.classList.toggle('hidden', !tWhen || tWhen === current.when); }
$('t_use').addEventListener('click', async () => { setWhen(tWhen); syncTUse(); await ensureWx(false); passMem = {}; solKey = null; compute(); fillInputs(); redraw(); syncJump(); toast(`Calcul à la date et l'heure du tableau : ${tWhen.slice(8, 10)}/${tWhen.slice(5, 7)} ${tWhen.slice(11, 13)}h`); });
$('t_date').addEventListener('change', e => { if (e.target.value) setTWhen(e.target.value + tWhen.slice(10)); });
$('t_hour').addEventListener('change', e => setTWhen(tWhen.slice(0, 11) + e.target.value + ':00'));

// ---------- Placement de la ZMT, du PTU et des points ----------
function placeBanner() { measPause(); if (typeof Undo !== 'undefined') Undo.later(); /* ouvrir, avancer ou fermer une pose est une action (undoMode) */ if (window._stepsReady) requestAnimationFrame(syncStepBar); powerTmpSync();
  if (placing && typeof placing === 'object' && /^shape/.test(placing.kind)) { shapeBanner(); layChip(); return; } /* v0.59.0 ; v0.90.0 : puce du calque */
  if (ptOpen && !placing) { setBanner('Choisis le type de point à droite du ＋ Point.', 'Type de point ?'); return; }
  if (placing === 'TZ' || placing === 'TP' || placing === 'TM') { const n = teamNo(isv()); /* v0.51.0 : pose d'une équipe du passage */
    setBanner(placing === 'TZ' ? `Touche la carte pour poser la ZMT de l'équipe ${tl(n)}. Pour prendre la même zone qu'une autre équipe, touche SA ZMT : son PTU est repris avec.` : placing === 'TP' ? `Touche la carte pour poser le PTU de l'équipe ${tl(n)}. Pointillé intérieur : possible sans rien bouger ; pointillé extérieur : possible en décalant le passage. Pour déplacer sa ZMT, touche-la.` : `Touche le nouvel emplacement de la ZMT de l'équipe ${tl(n)}.`,
      placing === 'TZ' ? `Pose la ZMT de l'équipe ${tl(n)}` : placing === 'TP' ? `Pose le PTU de l'équipe ${tl(n)}` : `Déplace la ZMT de l'équipe ${tl(n)}`); return; }
  setBanner(placing === 'Z' ? 'Touche la carte pour placer la zone de posé (ZMT).' : placing === 'P' ? 'Touche la carte pour placer le point d\'entrée PTU.'
    : placing ? (placing.kind === 'move' ? `Touche la carte pour le nouvel emplacement de « ${placing.name} ».` : placing.kind === 'alt' ? 'Touche la carte pour placer la zone de posé alternative.' : placing.kind === 'zd' ? (placing.stage === 'deb' ? 'Touche la trace au DÉBUT de la zone délicate.' : 'Touche la trace à la FIN de la zone délicate.') : 'Touche la carte pour placer le point libre.') : null,
    placing === 'Z' ? 'Pose de la ZMT' : placing === 'P' ? 'Pose du PTU' : placing ? (placing.kind === 'move' ? `Déplacer « ${placing.name} »` : placing.kind === 'alt' ? 'Pose d\'une zone alternative' : placing.kind === 'zd' ? (placing.stage === 'deb' ? 'Zone délicate : début' : 'Zone délicate : fin') : 'Pose d\'un point libre') : null);
  layChip();
  if (!placing) updateInfo();
}
function startPlacing(what) { placing = placing === what ? null : what; suspended = null; if (placing) closeSheet(); placeBanner(); fillInputs(); }
$('btnPlaceZ').addEventListener('click', () => startPlacing('Z'));
$('btnPlaceP').addEventListener('click', () => startPlacing('P'));
async function setZmt(p) { const I = isv(); current.show.ptu = true; { const H = zmtHost(I); H.o[H.p] = { lat: p.lat, lng: p.lng }; H.o[H.e] = null; H.o[H.k] = null; } persist(); refreshZmtElev(); fillInputs(); draw();
  if (await lieuCheck(I, p)) return; if (isv() !== I) return;
  if (!I.ptu) { placing = 'P'; placeBanner(); toast('ZMT placée. Maintenant le point d\'entrée PTU.'); } }
function setPtu(p) { const I = isv(); current.show.ptu = true; I.ptu = { lat: p.lat, lng: p.lng }; I.manual = null; I.ptuElev = null; persist(); fillInputs(); draw(); refreshPtuElev(); ensureWx(false).then(() => { compute(); if (sol && sol.ok) fitFigure(); }); }
async function askCoords(what) {
  const t = await ask(`Coordonnées ${what} : degrés et minutes décimales (N 44°18,468' E 001°04,865'), MGRS (31T CK 46949 07851) ou degrés décimaux (44.3078 1.0811).`, '');
  if (!t) return null; const c = parseCoords(t); if (!c) { toast('Coordonnées non comprises'); return null; } return c;
}
$('btnCoordZ').addEventListener('click', async () => { const c = await askCoords('de la zone de posé'); if (!c) return; map.setView(LL(c), Math.max(map.getZoom(), 13)); setZmt(c); });
$('btnCoordP').addEventListener('click', async () => { if (!(await askZoneName())) return; const c = await askCoords('du point d\'entrée PTU'); if (!c) return; map.setView(LL(c), Math.max(map.getZoom(), 13)); setPtu(c); });
// Points : zone de posé alternative (rouge, cible) ou point libre (losange blanc)
const PT_COLORS = ['#ffffff', '#ffd400', '#1ec83c', '#00e5ff', '#2f80ff', '#ff3fb4', '#ff8c00', '#000000'];
let ptColor = '#ffffff'; /* v0.19.1 : plus de choix de couleur (le GPX n'en garde pas) : point libre toujours blanc, comme les repères de prepo-PA */
/* v0.17.0 (Henri) : ＋ Point ouvre deux boutons à droite (zone de posé alternative, point libre + rond de couleur qui ouvre
   la palette), comme les repères de l'appli PA ; pas de fenêtre ; réappui sur ＋ Point ou appui sur un autre bouton = sortie */
function syncPtColors() {}
function syncPtPop() { if (window._stepsReady) requestAnimationFrame(syncStepBar); /* v0.35.12 (photo d'Henri) : le bandeau d'étape cachait les boutons du ＋ Point → masqué pendant le choix du type de point et les placements */
  const pop = $('ptPop'); pop.classList.toggle('hidden', !ptOpen);
  if (!ptOpen) return;
  const k = placing && typeof placing === 'object' ? placing.kind : null;
  $('ptAlt').classList.toggle('on', k === 'alt'); $('ptFree').classList.toggle('on', k === 'free'); $('ptZd').classList.toggle('on', k === 'zd'); $('ptShape').classList.toggle('on', shRow); $('ptShapeRow').classList.toggle('hidden', !shRow); syncPtColors();
  const r = $('qPoint').getBoundingClientRect(); pop.style.left = `${Math.round(r.right + 6)}px`; pop.style.top = `${Math.round(Math.max(8, Math.min(r.top + r.height / 2 - 22, innerHeight - pop.offsetHeight - 8)))}px`; /* 28/12/2026 : jamais sous le bas de l'écran */
}
function openPtPop() { closeSheet(); suspended = null; /* v0.19.0 : la mesure reste affichée pour poser un point sur un de ses bouts */ ptOpen = true; ptPal = false; if (placing && typeof placing === 'object' && placing.kind !== 'move') placing = null; placeBanner(); fillInputs(); syncPtPop(); }
function closePtPop() { ptOpen = false; ptPal = false; if (placing && typeof placing === 'object' && placing.kind !== 'move') placing = null; placeBanner(); fillInputs(); syncPtPop(); }
$('qPoint').addEventListener('click', () => { if (ptOpen) closePtPop(); else openPtPop(); });
$('ptAlt').addEventListener('click', () => { ptPal = false; shRow = false; placing = { kind: 'alt' }; placeBanner(); fillInputs(); syncPtPop(); });
$('ptFree').addEventListener('click', () => { ptPal = false; shRow = false; placing = { kind: 'free', color: ptColor }; placeBanner(); fillInputs(); syncPtPop(); });
/* v0.36.0 : un début sans fin → on pose sa fin. v0.94.14 (Henri, 25/12) : le bouton « Poser » de l'étape Zones délicates posait TOUJOURS un
   début (placing deb en dur) : après être sorti de la pose (coupe, fond de carte) pour chercher la fin, il obtenait deux débuts et aucune
   fin. Les deux chemins passent maintenant par zdStart(). */
function zdStart() { ptPal = false; if (!sol || !sol.ok) { toast('Il faut d\'abord une trace (ZMT et PTU)'); return; } const P = isv().points, orph = P.find(d => d.kind === 'zd' && d.role === 'deb' && !P.some(f => f.kind === 'zd' && f.role === 'fin' && f.zid === d.zid));
  placing = orph ? { kind: 'zd', stage: 'fin', zid: orph.zid } : { kind: 'zd', stage: 'deb' }; if (orph) toast('Zone délicate sans fin : touche la trace à la FIN'); placeBanner(); fillInputs(); syncPtPop(); }
$('ptZd').addEventListener('click', zdStart);
function addZd(p, what) { /* v0.27.0 : début puis fin d'une zone délicate, posés exactement sur la trace */
  if (!sol || !sol.ok) return; const q = Calc.nearestOn(sol.trace, p).pt, zid = what.zid || uid('z');
  const pt = { id: uid('q'), kind: 'zd', auto: 'ZD', role: what.stage, zid, name: 'ZD', lat: q.lat, lng: q.lng, color: C_ZD, elev: null, sig: traceSig() };
  isv().points.push(pt); pointElev(pt);
  if (what.stage === 'deb') { placing = { kind: 'zd', stage: 'fin', zid }; ptOpen = true; } 
  persist(); redraw(); placeBanner(); fillInputs(); syncPtPop();
}
/* un autre bouton de la colonne ferme le choix */
$('quick').addEventListener('click', e => { const b = e.target.closest('button');
  /* v0.36.0 : la pose en cours attend la fin de la mesure / de la coupe. v0.94.15 (Henri, 26/12) : aussi pendant le menu Affichage
     (changer de fond de carte pour trouver la fin d'une zone délicate) — avant, Affichage annulait la pose. */
  if (b && (b.id === 'qMeasure' || b.id === 'qCut' || (b.id === 'qShow' && !showOpen)) && (placing || ptOpen)) suspendPlacing();
  if (ptOpen && b && b.id !== 'qPoint') closePtPop(); }, true);
/* v0.36.0 (Henri, bloqué avec un ZD-DEB sans fin) : pendant une pose de point (n'importe laquelle), on peut faire une mesure 📏 et sa coupe ;
   en quittant la mesure et la coupe, on revient à la pose en cours (ex. la fin d'une zone délicate). */
function suspendPlacing() { if (suspended || !(placing || ptOpen)) return; suspended = { placing, ptOpen }; placing = null; ptOpen = false; ptPal = false; placeBanner(); syncPtPop(); fillInputs(); }
function resumePlacing() {
  if (!suspended || (suspended.meas && meas.active) || showOpen || !$('cutBox').classList.contains('hidden')) return;
  const s = suspended; suspended = null; placing = s.placing; ptOpen = s.ptOpen; placeBanner(); syncPtPop(); fillInputs(); toast('Retour à la pose du point en cours');
}
async function pointElev(pt) { /* v0.19.4 : tuiles d'altitude d'abord (même relief que la coupe), Open-Meteo en secours */
  let e = null; try { [e] = await elevTiles([pt]); } catch (er) {} if (typeof e !== 'number' || isNaN(e)) { try { [e] = await fetchElev([pt]); } catch (er) {} }
  if (typeof e === 'number' && !isNaN(e)) { pt.elev = Math.round(e); persist(); redraw(); fillInputs(); } }
/* v0.39.5 (Henri) : nom saisi d'un point → sans accents, en MAJUSCULES, espaces du début et de la fin retirés, espaces du milieu → tiret */
function cleanPtName(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[Œœ]/g, 'OE').replace(/[Ææ]/g, 'AE').replace(/ß/g, 'SS').replace(/['’‘`´ʼ]/g, '').toUpperCase().trim().replace(/\s+/g, '-'); } /* v0.39.6 : apostrophes supprimées (texte collé) */
async function addPoint(p, spec) {
  const auto = spec.kind === 'alt' ? altAutoName(p) : '';
  const n = await ask(spec.kind === 'alt' ? `Nom de la zone de posé alternative (l'écart de hauteur avec le sol de la ZMT est ajouté tout seul, P = plus haut, N = plus bas)${auto ? ` : « ${auto} » proposé d'après sa position, garde-le ou écris un autre nom` : ''} :` : 'Nom du point :', auto);
  if (n === null) return;
  const pt = { id: uid('q'), kind: spec.kind, name: cleanPtName(n), nameAuto: !!auto && cleanPtName(n) === cleanPtName(auto), lat: p.lat, lng: p.lng, color: spec.kind === 'alt' ? '#ff2020' : spec.color, elev: typeof p.z === 'number' ? Math.round(p.z) : null };
  if (layFree(pt)) pt.lay = layTarget().id; /* v0.90.0 : dans le calque actif */
  isv().points.push(pt); persist(); redraw(); fillInputs(); if (pt.elev == null) pointElev(pt);
}
/* v0.20.0 (Henri) : point libre posé sur le point temporaire de la coupe → sommet « S » sans question de nom ;
   v0.21.0 : le point précédent de la trace prend « -MINI… » (traceMini), plus de point P */
/* v0.24.0 (Henri) : le sommet S n'est pas forcément sur la trace : c'est le point le plus haut du terrain dans un cercle de rayon
   = longueur du vecteur de largage (Henri : « ça multiplie par 2 la marge de sécu » ; fixe, pas dans Param.), centré sur le point de la trace choisi.
   Il s'affiche sur la coupe en projection perpendiculaire sur la trace ; le point de la trace précédent prend le -MINI. */
async function findSummit(c) {
  if (!sol || !sol.ok) return null;
  /* v0.72.0 (Henri) : rayon de recherche = demi-largeur du couloir de contrôle du relief à cet endroit de la trace (avant : la longueur du vecteur partout) */
  const Cq = relCorr(sol, isv()), R = Cq ? Math.max(50, Cq.w(Calc.nearestOn(sol.trace, c).s)) : map.distance(LL(sol.vec.green), LL(sol.vec.red)); if (!(R > 1)) return null;
  const st = Math.max(25, R / 25), pts = [], kLat = 111320, kLng = 111320 * Math.cos(c.lat * Math.PI / 180);
  for (let y = -R; y <= R + 1e-6; y += st) for (let x = -R; x <= R + 1e-6; x += st) if (x * x + y * y <= R * R) pts.push({ lat: c.lat + y / kLat, lng: c.lng + x / kLng });
  let el; try { el = await elevTiles(pts); } catch (e) { return null; }
  let b = -1; el.forEach((v, i) => { if (typeof v === 'number' && !isNaN(v) && (b < 0 || v > el[b])) b = i; });
  return b < 0 ? null : { lat: pts[b].lat, lng: pts[b].lng, z: el[b] };
}
async function placeSummit(S, p) { /* p = point choisi sur la trace (avec son altitude z si connue) → S au point le plus haut autour */
  const c = (sol && sol.ok && sol.trace.length > 1) ? Calc.nearestOn(sol.trace, p).pt : p;
  toast('Recherche du point le plus haut autour…');
  const hi = await findSummit(c);
  if (hi) { S.lat = hi.lat; S.lng = hi.lng; S.elev = Math.round(hi.z); }
  else { S.lat = c.lat; S.lng = c.lng; S.elev = typeof p.z === 'number' ? Math.round(p.z) : null; toast('Relief indisponible : sommet posé sur la trace'); }
  S.val = null; /* v0.25.1 (Henri) : un sommet déplacé GARDE son nombre de points remontés (S.back) — ne pas le remettre à 0 */ S.sig = traceSig(); persist(); redraw(); fillInputs(); syncSumWarn(); if (cutData) { drawCut(); cutText(cutData.cur); }
  if (S.elev == null) pointElev(S);
}
async function addSummit(p) {
  const S = { id: uid('q'), kind: 'free', auto: 'S', name: 'S', lat: p.lat, lng: p.lng, color: '#ffffff', elev: typeof p.z === 'number' ? Math.round(p.z) : null };
  isv().points.push(S); await placeSummit(S, p);
}
// Point déjà posé : nom (et couleur pour un point libre) modifiables, ou suppression
function delPoint(pt) { isv().points = isv().points.filter(x => x.id !== pt.id && x.sum !== pt.id && !(pt.zid && x.zid === pt.zid)); /* v0.27.0 : une zone délicate part avec ses deux points */ persist(); redraw(); fillInputs(); } /* v0.20.0 : supprimer un sommet S supprime son point de passage P */
function renderPtList() {
  const ul = $('ptList'); ul.innerHTML = '';
  if (!isv().points.length) { ul.innerHTML = '<li class="mut">Aucun point posé.</li>'; return; }
  isv().points.forEach(pt => {
    const li = document.createElement('li'), alt = pt.kind === 'alt';
    li.innerHTML = `<span class="pic${alt ? ' alt' : ''}" style="color:${alt ? '#ff2020' : (pt.color || '#fff')}">${alt ? '◎' : '◆'}</span><span class="zn">${esc(pointLabel(pt) || '(sans nom)')}<br><small class="mut">${alt ? 'Zone de posé alternative' : pt.kind === 'zd' ? 'Zone délicate' : pt.auto === 'S' ? 'Sommet' : 'Point libre'}</small></span>`;
    li.querySelector('.zn').onclick = () => { setSheetSize('mini'); map.setView(LL(pt), Math.max(map.getZoom(), 15)); };
    const ed = document.createElement('button'); ed.textContent = '✏️'; ed.title = 'Modifier'; ed.onclick = () => pointMenu(pt);
    const del = document.createElement('button'); del.textContent = '🗑'; del.title = 'Supprimer';
    del.onclick = async () => { if (!(await ask(`Supprimer « ${pointLabel(pt) || 'ce point'} » ?`))) return; delPoint(pt); };
    li.append(ed, del); ul.append(li);
  });
}
$('btnAddPt').addEventListener('click', async () => { if (!(await askZoneName())) return; openPtPop(); });
function pointMenu(pt) {
  $('peMove').textContent = '📍 Repositionner (toucher la carte)'; $('peShape').classList.add('hidden'); /* v0.59.0 : boutons partagés avec le menu des formes */
  $('peText').innerHTML = `<b>${pt.kind === 'alt' ? 'Zone de posé alternative' : pt.kind === 'zd' ? 'Zone délicate' : 'Point libre'}</b><br><small>${fmtPos(pt)}${typeof pt.elev === 'number' ? ' · ' + fmtInt(pt.elev) + ' m' : ''}</small>`;
  $('peName').value = ptName(pt); $('peName').readOnly = !!pt.auto; layPeBtn('pt', pt); /* v0.20.0 : S et P nommés tout seuls, pas de renommage */
  const close = () => { $('ptEdit').classList.add('hidden'); $('peOk').onclick = $('peCancel').onclick = $('peDel').onclick = $('peMove').onclick = null; };
  $('peOk').onclick = () => { if (!pt.auto) { const v = cleanPtName($('peName').value); if (!(pt.nameAuto && v === cleanPtName(ptName(pt)))) { pt.name = v; pt.nameAuto = false; } } close(); persist(); redraw(); fillInputs(); };
  $('peMove').onclick = () => { if (!pt.auto) { const v = cleanPtName($('peName').value); if (!(pt.nameAuto && v === cleanPtName(ptName(pt)))) { pt.name = v; pt.nameAuto = false; } } close(); persist(); redraw();
    startPlacing({ kind: 'move', id: pt.id, name: pointLabel(pt) || (pt.kind === 'alt' ? 'zone de posé alternative' : 'point libre') }); };
  $('peCancel').onclick = close;
  $('peDel').onclick = async () => { close(); if (!(await ask(`Supprimer « ${pointLabel(pt) || 'ce point'} » ?`))) return; delPoint(pt); };
  $('ptEdit').classList.remove('hidden');
}

// ---------- Formes libres (v0.59.0, Henri, 01/12) ----------
/* Trait (ligne brisée), zone (ligne fermée), cercle déformable en ellipse. Rangées dans l'ISV (I.shapes), toujours exportées dans le
   GPX (une trace par forme, comme CASPER NG) et dessinées sur la carte du PDF. Forme d'une ellipse : centre c, demi-axes a et b (m),
   rot = cap de l'axe a (degrés, sens horaire depuis le nord) ; un cercle est une ellipse où a = b. */
const SHP_T = { line: 'Trait', poly: 'Zone fermée', ell: 'Cercle / ellipse' };
function shpOf(id) { return (isv().shapes || []).find(f => f.id === id); }
function ellPts(f, n) { n = n || 72; const r = (+f.rot || 0) * Math.PI / 180, u = { x: Math.sin(r), y: Math.cos(r) }, v = { x: u.y, y: -u.x }, out = [];
  for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n, ca = f.a * Math.cos(t), sb = f.b * Math.sin(t); out.push(Calc.fromLocal(f.c, { x: u.x * ca + v.x * sb, y: u.y * ca + v.y * sb })); }
  return out; }
function shpLine(f) { /* contour à dessiner ou exporter ; fermé (1er point répété) pour une zone ou une ellipse */
  if (f.type === 'ell') { const P = ellPts(f); return P.concat([P[0]]); }
  const P = (f.pts || []).map(p => ({ lat: p.lat, lng: p.lng })); return f.type === 'poly' && P.length > 2 ? P.concat([P[0]]) : P; }
function shpCenter(f) { if (f.type === 'ell') return f.c; const P = f.pts || []; return { lat: P.reduce((a, p) => a + p.lat, 0) / P.length, lng: P.reduce((a, p) => a + p.lng, 0) / P.length }; }
function shpLabelAt(f) { return f.type === 'ell' ? Calc.fromLocal(f.c, { x: 0, y: f.b > 0 ? Math.max(f.a, f.b) : 0 }) : f.type === 'poly' ? shpCenter(f) : f.pts[0]; }
function shpAxes(f) { const r = (+f.rot || 0) * Math.PI / 180, u = { x: Math.sin(r), y: Math.cos(r) }, v = { x: u.y, y: -u.x }; return { u, v }; }
function shpLen(P) { let L = 0; for (let i = 1; i < P.length; i++) L += Calc.dist(P[i - 1], P[i]); return L; }
const shHandle = cls => L.divIcon({ className: 'shh ' + cls, iconSize: [26, 26], iconAnchor: [13, 13], html: '<span></span>' });
function drawShapes(SH) {
  const I = isv(), ed = placing && typeof placing === 'object' && placing.kind === 'shapeEdit' ? placing.id : null, seen = {};
  (I.shapes || []).forEach(f => { if (f.id !== ed && !layShown(f.lay)) return; /* v0.90.0 : visible si son calque l'est */
    const P = shpLine(f).map(LL); if (P.length < 2) return; const on = f.id === ed;
    L.polyline(P, { color: '#000', weight: 6.5, opacity: .45, interactive: false, lineJoin: 'round' }).addTo(fig);
    L.polyline(P, { color: on ? '#ffd400' : '#fff', weight: 3, opacity: .95, interactive: false, lineJoin: 'round', dashArray: on ? '8 6' : null }).addTo(fig);
    if (!placing) gest(L.polyline(P, { color: '#000', weight: 22, opacity: 0, bubblingMouseEvents: false }).addTo(fig), () => selSet(selShape(f)), () => selShape(f).menu()); /* bande invisible pour toucher la forme au doigt ; v0.90.0 : toucher = sélectionner, appui long = menu */
    if (f.name) lbl(shpLabelAt(f), esc(f.name)).addTo(fig);
  });
  const f = ed ? shpOf(ed) : null;
  if (f) {
    const end = () => { persist(); redraw(); }, mv = fn => ll => { fn(ll); dragRecalc(); };
    if (f.type === 'ell') { const { u, v } = shpAxes(f);
      const hc = keep('sh_c', f.c, shHandle('c'), 900, mv(ll => { f.c = ll; }), end); seen.sh_c = 1;
      keep('sh_a', Calc.fromLocal(f.c, { x: u.x * f.a, y: u.y * f.a }), shHandle('a'), 910, mv(ll => { const q = Calc.toLocal(f.c, ll); f.a = Math.max(5, Math.hypot(q.x, q.y)); f.rot = (Math.atan2(q.x, q.y) * 180 / Math.PI + 360) % 360; }), end); seen.sh_a = 1;
      keep('sh_b', Calc.fromLocal(f.c, { x: v.x * f.b, y: v.y * f.b }), shHandle('b'), 910, mv(ll => { const q = Calc.toLocal(f.c, ll); f.b = Math.max(5, Math.abs(q.x * v.x + q.y * v.y)); }), end); seen.sh_b = 1;
      if (hc) hc._lpMenu = () => [{ label: '◯ Remettre en cercle', fn: () => { f.b = f.a; end(); } }];
    } else {
      const n = f.pts.length, min = f.type === 'poly' ? 3 : 2;
      f.pts.forEach((p, k) => { const key = 'sh_v' + k; seen[key] = 1;
        const m = keep(key, p, shHandle('v'), 900, mv(ll => { f.pts[k] = { lat: ll.lat, lng: ll.lng }; }), end);
        if (m) m._lpMenu = () => n > min ? [{ label: '🗑 Supprimer ce point', fn: () => { f.pts.splice(k, 1); end(); } }] : [{ label: `Il faut au moins ${min} points`, fn: () => {} }]; });
      const segs = f.type === 'poly' ? n : n - 1;
      for (let k = 0; k < segs; k++) { const a = f.pts[k], b = f.pts[(k + 1) % n], key = 'sh_m' + k; seen[key] = 1;
        keep(key, { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }, shHandle('m'), 890, null, null, () => { f.pts.splice(k + 1, 0, { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }); end(); }); }
    }
  }
  /* tracé en cours : points déjà touchés */
  if (placing && typeof placing === 'object' && placing.kind === 'shape' && placing.pts.length) { const P = placing.pts.concat(placing.type === 'poly' && placing.pts.length > 2 ? [placing.pts[0]] : []).map(LL);
    L.polyline(P, { color: '#000', weight: 6.5, opacity: .45, interactive: false }).addTo(fig); L.polyline(P, { color: '#ffd400', weight: 3, dashArray: '8 6', interactive: false }).addTo(fig);
    placing.pts.forEach(p => L.circleMarker(LL(p), { radius: 5, color: '#111', weight: 1.5, fillColor: '#ffd400', fillOpacity: 1, interactive: false }).addTo(fig)); }
  Object.keys(mk).filter(k => k.startsWith('sh_') && !seen[k]).forEach(k => { handles.removeLayer(mk[k]); delete mk[k]; });
}
function startShape(type) { ptPal = false; shRow = false; ptOpen = false; placing = { kind: 'shape', type, pts: [] }; suspended = null; closeSheet(); placeBanner(); syncPtPop(); fillInputs(); redraw(); }
async function shapeName(f) { const n = await ask(`Nom de la forme (facultatif) :`, f.name || ''); if (n !== null) f.name = cleanPtName(n); }
async function shapeClick(what, p) {
  const q = { lat: p.lat, lng: p.lng };
  if (what.kind === 'shapeEdit') { shapeDone(); return; } /* toucher la carte = fini */
  if (what.kind === 'shapeMove') { const f = shpOf(what.id); placing = null; if (f) { const d = Calc.toLocal(shpCenter(f), q); if (f.type === 'ell') f.c = q; else f.pts = f.pts.map(x => Calc.fromLocal(x, d)); persist(); toast(`« ${f.name || SHP_T[f.type]} » déplacée`); } placeBanner(); redraw(); return; }
  if (what.type === 'ell') { /* cercle : le centre, puis les poignées */
    const R = Math.max(20, Math.round(mPerPx(q) * Math.min(map.getSize().x, map.getSize().y) * 0.18 / 10) * 10);
    const f = { id: uid('f'), type: 'ell', name: '', c: q, a: R, b: R, rot: 0, lay: layTarget().id }; (isv().shapes = isv().shapes || []).push(f);
    placing = { kind: 'shapeEdit', id: f.id, fresh: true }; persist(); placeBanner(); redraw(); return; }
  what.pts.push(q); placeBanner(); redraw();
}
async function shapeDone() { /* bouton ✓ du bandeau, ou toucher la carte en mode Déformer */
  const P = placing; if (!P || typeof P !== 'object') return;
  if (P.kind === 'shape') { const min = P.type === 'poly' ? 3 : 2; if (P.pts.length < min) { toast(`Touche au moins ${min} points`); return; }
    const f = { id: uid('f'), type: P.type, name: '', pts: P.pts.slice(), lay: layTarget().id }; placing = null; placeBanner(); await shapeName(f);
    (isv().shapes = isv().shapes || []).push(f); persist(); redraw(); toast(`${SHP_T[f.type]} ajouté${f.type === 'poly' ? 'e' : ''} : touche-la pour la déformer`); return; }
  if (P.kind === 'shapeEdit') { const f = shpOf(P.id); placing = null; placeBanner(); if (f && P.fresh) await shapeName(f); persist(); redraw(); }
}
function shapeBanner() {
  const P = placing, f = P.id ? shpOf(P.id) : null, nm = f ? (f.name || SHP_T[f.type].toLowerCase()) : '';
  if (P.kind === 'shape') { const n = P.pts.length, min = P.type === 'poly' ? 3 : 2;
    if (P.type === 'ell') setBanner('Touche la carte au CENTRE du cercle, puis tire les poignées.', 'Cercle : touche le centre');
    else setBanner(`Touche la carte point par point (${n} posé${n > 1 ? 's' : ''})${n >= min ? ', puis ✓ pour terminer' : ''}.`, `${SHP_T[P.type]} : ${n} point${n > 1 ? 's' : ''}`);
    if (P.type !== 'ell' && n >= min) addBannerDone('✓ Terminer'); return; }
  if (P.kind === 'shapeMove') { setBanner(`Touche la carte : « ${nm} » y est déplacée (son centre vient à l'endroit touché).`, `Déplacer « ${nm} »`); return; }
  setBanner(f && f.type === 'ell' ? 'Appui long puis glisser : le carré déplace le cercle, la poignée ronde règle la longueur et l\'orientation, la poignée losange la largeur (cercle → ellipse). Toucher la carte ou ✓ : fini.'
    : 'Appui long puis glisser : déplace un point. Petit « + » : ajoute un point au milieu d\'un segment. Appui long sans bouger sur un point : le supprimer. Toucher la carte ou ✓ : fini.', `Déformer « ${nm} »`);
  addBannerDone('✓ Fini');
}
function addBannerDone(t) { const b = $('banner'); if (b.querySelector('.bdone')) return; const d = document.createElement('button'); d.className = 'bdone'; d.textContent = t; d.onclick = e => { e.stopPropagation(); shapeDone(); }; b.append(d); }
function shapeMenu(f) {
  const P = shpLine(f), dim = f.type === 'ell' ? (Math.abs(f.a - f.b) < 1 ? `cercle de ${fmtInt(2 * f.a)} m de diamètre` : `ellipse de ${fmtInt(2 * f.a)} × ${fmtInt(2 * f.b)} m`) : `${f.pts.length} points · ${f.type === 'poly' ? 'périmètre' : 'longueur'} ${fmtDist(shpLen(P))}`;
  $('peText').innerHTML = `<b>Forme libre : ${SHP_T[f.type].toLowerCase()}</b><br><small>${dim} · toujours exportée dans le GPX</small>`;
  $('peName').value = f.name || ''; $('peName').readOnly = false; layPeBtn('sh', f);
  $('peMove').textContent = '📍 Déplacer en entier (toucher la carte)'; $('peShape').classList.remove('hidden');
  const save = () => { f.name = cleanPtName($('peName').value); };
  const close = () => { $('ptEdit').classList.add('hidden'); $('peOk').onclick = $('peCancel').onclick = $('peDel').onclick = $('peMove').onclick = $('peShape').onclick = null; };
  $('peOk').onclick = () => { save(); close(); persist(); redraw(); };
  $('peShape').onclick = () => { save(); close(); persist(); placing = { kind: 'shapeEdit', id: f.id }; placeBanner(); redraw(); };
  $('peMove').onclick = () => { save(); close(); persist(); placing = { kind: 'shapeMove', id: f.id }; placeBanner(); redraw(); };
  $('peCancel').onclick = close;
  $('peDel').onclick = async () => { close(); if (!(await ask(`Supprimer la forme « ${f.name || SHP_T[f.type].toLowerCase()} » ?`))) return; isv().shapes = (isv().shapes || []).filter(x => x.id !== f.id); persist(); redraw(); };
  $('ptEdit').classList.remove('hidden');
}
let shRow = false; /* sous-boutons Trait / Zone / Cercle ouverts à côté du bouton Forme */
$('ptShape').addEventListener('click', () => { ptPal = false; shRow = !shRow; if (placing && typeof placing === 'object' && placing.kind !== 'move') placing = null; placeBanner(); syncPtPop(); });
$('shLine').addEventListener('click', () => startShape('line')); $('shPoly').addEventListener('click', () => startShape('poly')); $('shEll').addEventListener('click', () => startShape('ell'));

// ---------- Mesure : cap et distance entre deux points touchés (dans l'ordre) ----------
const measLayer = L.layerGroup().addTo(map);
var meas = { active: false, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null };
function capDeg(a, b) { // cap initial (orthodromie) de a vers b, en degrés
  const r = Math.PI / 180, f1 = a.lat * r, f2 = b.lat * r, dl = (b.lng - a.lng) * r;
  const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function fmtDist(m) { return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2).replace('.', ',')} km`; }
function measBox(t) { const b = $('measureBox'); if (!t) b.classList.add('hidden'); else { b.innerHTML = t; b.classList.remove('hidden'); placeMeasBox(); } }
/* v0.66.11 (Henri, capture iPhone) : la fenêtre de mesure recouvrait le bandeau jaune de l'étape → posée juste au-dessus du bandeau
   (et de l'alerte « la trace a bougé » si elle est là) ; sans bandeau, place d'origine (style.css) */
function placeMeasBox() { const b = $('measureBox'); if (!b || b.classList.contains('hidden')) return;
  const vis = e => e && !e.classList.contains('hidden') && !e.classList.contains('off') && e.offsetHeight;
  const tops = [$('stepBar'), $('sumWarn'), $('relWarn')].filter(vis).map(e => e.getBoundingClientRect().top); /* v0.70.0 : le curseur des fonds est vertical à droite, au-dessus du zoom : la fenêtre ne s'empile plus sur lui (c'est lui qui monte au-dessus d'elle) */
  b.style.bottom = tops.length ? `${Math.round(innerHeight - Math.min(...tops) + 8)}px` : '';
  /* v0.66.12 (Henri) : alignée sur le bord droit des boutons de gauche, comme le bandeau jaune (elle mordait sur le 📏) */
  const q = [...document.querySelectorAll('#quick button')].map(r => r.getBoundingClientRect()).filter(r => r.height);
  if (q.length) { const l = Math.round(Math.max(...q.map(r => r.right)) + 8); b.style.left = l + 'px'; b.style.transform = 'none'; b.style.maxWidth = (innerWidth - l - 12) + 'px'; }
  else { b.style.left = b.style.transform = b.style.maxWidth = ''; } }
/* empilée sur le bandeau quelle que soit sa hauteur (Henri : les bandeaux jaunes n'ont pas toujours la même taille) : recalée à chaque changement de taille */
if (window.ResizeObserver) { const ro = new ResizeObserver(() => placeBottomBoxes()); ['stepBar', 'sumWarn', 'relWarn', 'cutBox', 'windBox', 'zxBar', 'zvBar', 'archBar', 'bgMix', 'quick'].forEach(id => { const e = document.getElementById(id); if (e) ro.observe(e); }); } /* v0.67.0 : + curseur de mélange des fonds, empilé sur les bandeaux et fenêtres du bas */
window.addEventListener('resize', () => placeBottomBoxes());
/* v0.94.42 (Henri, 27/12/2026) : poser un point n'efface plus la mesure. Elle se met en pause pendant la pose (ou le calage d'une photo) : ses points restent
   affichés, la carte et les autres points répondent à la pose, sa consigne inachevée est cachée ; elle reprend ensuite. Seuls 📏 et un changement de zone l'effacent. */
var measHold = false;
function measPause(hold) {
  if (hold !== undefined) measHold = hold;
  if (!meas || !meas.active) return;
  const on = !placing && !measHold;
  map.getContainer().classList.toggle('measuring', on);
  if (measHold) measBox(null); else if (meas.b) updateMeasure(); else measBox(on ? `Mesure : touche le <b>${meas.a ? '2e' : '1er'} point</b>` : null);
}
function stopMeasure() {
  Object.assign(meas, { active: false, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null });
  map.getContainer().classList.remove('measuring');
  measLayer.clearLayers(); measBox(null); $('qMeasure').classList.remove('on');
  setTimeout(() => { resumePlacing(); if (typeof Undo !== 'undefined') Undo.later(); }, 0);
}
/* v0.96.0 : ↶ ↷ remettent la mesure telle qu'elle était (undoMode) */
function measRestore(ms) {
  Object.assign(meas, { active: !!ms, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null }); measLayer.clearLayers(); measBox(null);
  $('qMeasure').classList.toggle('on', !!ms); map.getContainer().classList.toggle('measuring', !!ms); if (!ms) return;
  if (ms.a) { meas.a = ms.a; meas.ma = measMarker('a'); } if (ms.b) { meas.b = ms.b; meas.mb = measMarker('b'); updateMeasure(); }
}
$('qMeasure').addEventListener('click', () => {
  if (meas.active) { stopMeasure(); return; }
  if (placing) suspendPlacing();
  if (suspended) suspended.meas = true; /* la pose reprend quand on quitte la mesure ; mise de côté par Affichage ou Coupe seulement, elle n'attend pas une mesure déjà là */
  meas.active = true; $('qMeasure').classList.add('on'); map.getContainer().classList.add('measuring');
  measBox('Mesure : touche le <b>1er point</b>'); Undo.later();
});
// Points de mesure déplaçables (comme les portes) : la mesure se met à jour pendant le glissement
const measIcon = L.divIcon({ className: 'measpt', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span></span>' });
function measMarker(key) {
  const m = L.marker(LL(meas[key]), { draggable: false, icon: measIcon, zIndexOffset: 900 }).addTo(measLayer);
  m.on('click', ev => { if (!placing && !bannerHeld()) return; L.DomEvent.stopPropagation(ev); map.fire('click', { latlng: L.latLng(meas[key].lat, meas[key].lng) }); }); /* pose en cours : toucher un point de la mesure pose dessus */
  longPressDrag(m, ll => { meas[key] = ll; updateMeasure(); }, () => { const q = snapMeasure(meas[key]); if (q !== meas[key]) { meas[key] = q; m.setLatLng([q.lat, q.lng]); updateMeasure(); } Undo.later(); });
  return m;
}
function updateMeasure() {
  if (!meas.a || !meas.b) return;
  const a = meas.a, b = meas.b, d = map.distance(LL(a), LL(b)), mid = [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2];
  const c = capDeg(a, b); // cap vrai, affiché en magnétique par hdg
  const txt = `${hdg(c)} · ${fmtDist(d)}`;
  if (!meas.line) {
    meas.halo = L.polyline([LL(a), LL(b)], { color: '#000', weight: 3.5, opacity: .5, interactive: false }).addTo(measLayer);
    meas.line = L.polyline([LL(a), LL(b)], { color: '#00e5ff', weight: 2, dashArray: '8 6', interactive: false }).addTo(measLayer);
    meas.lbl = L.marker(mid, { interactive: false, icon: L.divIcon({ className: 'measlbl', iconSize: [0, 0], html: `<span>${txt}</span>` }) }).addTo(measLayer);
  } else {
    meas.halo.setLatLngs([LL(a), LL(b)]); meas.line.setLatLngs([LL(a), LL(b)]); meas.lbl.setLatLng(mid);
    const el = meas.lbl.getElement && meas.lbl.getElement(); if (el) el.querySelector('span').textContent = txt;
  }
  measBox(`<b>Cap ${hdg(c)} · ${fmtDist(d)}</b><br><small>appui long sur un point pour l'ajuster</small>`);
}
// Pendant la mesure (21 nov. 2026, demande d'Henri) : les autres points ne réagissent plus au doigt (classe « measuring »
// sur la carte, voir style.css), et un point de mesure posé à moins de 22 px d'un point existant se cale exactement dessus.
function snapMeasure(p) {
  const P = map.latLngToContainerPoint([p.lat, p.lng]); let best = p, bd = 22;
  map.eachLayer(l => {
    if (measLayer.hasLayer(l) || !l.getLatLng || (L.Circle && l instanceof L.Circle)) return;
    if (l instanceof L.Marker) { const sz = l.options.icon && l.options.icon.options && l.options.icon.options.iconSize; if (!sz || !(+sz[0] > 0)) return; } // étiquettes : pas de cible
    else if (!(l instanceof L.CircleMarker)) return;
    const ll = l.getLatLng(), d = P.distanceTo(map.latLngToContainerPoint(ll));
    if (d < bd) { bd = d; best = { lat: ll.lat, lng: ll.lng }; }
  });
  return best;
}
function measureClick(p) {
  p = snapMeasure(p); Undo.later();
  if (!meas.a) { meas.a = p; meas.ma = measMarker('a'); measBox('Mesure : touche le <b>2e point</b>'); return; }
  if (!meas.b) { meas.b = p; meas.mb = measMarker('b'); updateMeasure(); }
  // une fois les deux points posés, on les déplace au doigt ; un appui sur la carte ne fait rien
}

let namingZone = false;
map.on('click', e => {
  if (ZF.verifying) return; /* v0.64.0 : vérification d'un SUP AIP en cours (zfiles-ui.js) */
  if (Date.now() < suppressClickUntil) return; // fin d'un déplacement de point : pas un appui
  if (showOpen) { closeShowPop(); return; } /* v0.45.0 : toucher la carte referme le menu Affichage */
  if (isvMenuOpen) { closeIsvMenu(); return; } /* v0.89.0 */
  if ((typeof Photo !== 'undefined') && Photo.onMapClick(e)) return; // calage d'une image en cours
  if ((typeof WindPick !== 'undefined') && WindPick.onMapClick(e)) return; // point choisi pour le tableau des vents
  if (!placing && meas.active) { measureClick({ lat: e.latlng.lat, lng: e.latlng.lng }); return; }
  if (!placing) { if (tempPt) setTempPt(null); return; } /* v0.19.0 : un appui sur la carte efface le point temporaire de la coupe */
  if (!current.id && placing !== 'Z') { if (!namingZone) { namingZone = true; askZoneName().then(ok => { namingZone = false; if (ok) map.fire('click', e); }); } return; } // nom d'abord, puis le point
  const what = placing;
  /* v0.19.0 : un point posé tout près du point temporaire de la coupe ou d'un point de mesure se cale dessus (comme prepo-PA) */
  const sn = snapPlace({ lat: e.latlng.lat, lng: e.latlng.lng }), p = sn.p;
  if (sn.temp) setTempPt(null);
  if (what && typeof what === 'object' && /^shape/.test(what.kind)) { shapeClick(what, sn.p); fillInputs(); return; } /* v0.59.0 : formes libres */
  placing = null; placeBanner();
  if (what === 'Z') setZmt(p); else if (what === 'P') setPtu(p);
  else if (what === 'TZ') teamZmtAt(p); else if (what === 'TM') teamZmtMove(p);
  else if (what === 'TP') teamPtuAt(p); /* toucher la ZMT de l'équipe (son marqueur) = la déplacer : voir keep('zmt') */
  else if (what.kind === 'move') { const pt = isv().points.find(x => x.id === what.id); if (pt) { pt.lat = p.lat; pt.lng = p.lng; pt.elev = typeof p.z === 'number' ? Math.round(p.z) : null; if (pt.elev == null) pointElev(pt); persist(); redraw(); toast(`« ${what.name} » repositionné`); } }
  else { ptOpen = false; ptPal = false; if (what.kind === 'zd') addZd(p, what); else if (what.kind === 'free' && sn.temp) addSummit(p); else addPoint(p, what); }
  fillInputs();
});
map.on('zoomend', redraw);
map.on('moveend', () => { try { ptuLabels(); } catch (e) {} try { edgeLabels(); } catch (e) {} }); /* v0.80.0 : noms des zones aussi */
{ let rlT = 0; map.on('rotate', () => { clearTimeout(rlT); rlT = setTimeout(() => { try { ptuLabels(); } catch (e) {} try { edgeLabels(); } catch (e) {} }, 150); }); } /* v0.80.0 : une rotation seule ne déclenche pas moveend : textes replacés 150 ms après la fin de la rotation */ /* v0.51.0 : le texte des pointillés du PTU suit la partie visible du contour */
(function delayTouchRotate() {
  const TG = map.touchGestures; if (!TG || !TG._onTouchStart) return;
  const ROT_HOLD_MS = 300, ROT_TOL = 12; // doigts quasi immobiles pendant 0,3 s → la rotation s'active
  const cp = t => map.mouseEventToContainerPoint(t);
  const origStart = TG._onTouchStart, origMove = TG._onTouchMove;
  TG._onTouchStart = function (e) {
    origStart.call(this, e);
    this._rotPending = null;
    if (this._rotating) { // le plug-in voulait tourner tout de suite : on met en attente
      this._rotating = false;
      this._rotPending = { t: Date.now(), p1: cp(e.touches[0]), p2: cp(e.touches[1]) };
    }
  };
  TG._onTouchMove = function (e) {
    const rp = this._rotPending;
    if (rp && e.touches && e.touches.length === 2) {
      const p1 = cp(e.touches[0]), p2 = cp(e.touches[1]);
      const d = Math.max(p1.distanceTo(rp.p1), p2.distanceTo(rp.p2));
      if (d > ROT_TOL) {
        if (Date.now() - rp.t >= ROT_HOLD_MS) { // doigts restés immobiles assez longtemps : on tourne
          const v = rp.p1.subtract(rp.p2);
          this._startTheta = Math.atan(v.x / v.y);
          this._startBearing = map.getBearing() + (v.y < 0 ? 180 : 0);
          this._rotating = true;
        }
        this._rotPending = null; // sinon : déplacement / zoom à deux doigts, sans rotation
      }
    }
    return origMove.call(this, e);
  };
  TG.disable(); TG.enable(); // ré-abonne les écouteurs aux versions modifiées
})();
let lastLand = innerWidth > innerHeight, fitT = 0, fitPending = false;
function onResize() {
  clearTimeout(fitT);
  const land = innerWidth > innerHeight; if (land !== lastLand) { lastLand = land; fitPending = true; }
  fitT = setTimeout(() => {
    map.invalidateSize({ animate: false });
    if (fitPending) { fitPending = false; if (figurePoints().length >= 2) { fitFigure(); setTimeout(() => { map.invalidateSize({ animate: false }); fitFigure(); }, 700); } }
  }, 500);
}
['resize', 'orientationchange'].forEach(ev => window.addEventListener(ev, onResize));
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
let sheetSize = 'full';
function setSheetSize(sz) { sheetSize = sz; $('sheet').classList.toggle('mini', sz === 'mini'); $('sheet').classList.toggle('full', sz === 'full'); }
(function sheetGrab() {
  const g = $('grab'); let y0 = null, moved = false;
  const start = y => { y0 = y; moved = false; };
  const end = y => {
    if (y0 === null) return; const dy = y - y0; y0 = null;
    if (Math.abs(dy) < 12) { setSheetSize(sheetSize === 'full' ? 'mini' : 'full'); return; } // simple toucher : bascule
    if (dy < 0) setSheetSize('full');                                        // vers le haut : grand
    else if (sheetSize === 'full') setSheetSize('mini');                     // vers le bas : réduit…
    else closeSheet();                                                       // …puis fermé
  };
  g.addEventListener('touchstart', e => start(e.touches[0].clientY), { passive: true });
  g.addEventListener('touchend', e => end(e.changedTouches[0].clientY));
  g.addEventListener('mousedown', e => start(e.clientY));
  window.addEventListener('mouseup', e => end(e.clientY));
})();
const TABS = ['params', 'isv', 'brief']; /* v0.89.0 : plus d'onglet Zones */ /* v0.13.0 : onglet Alti fondu dans Prépa ISV */
let lastTab = 'isv';
function openSheet(tab) {
  closeShowPop(); lastTab = tab;
  $('sheet').classList.remove('hidden'); setSheetSize(sheetSize);
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  TABS.forEach(t => $('tab-' + t).classList.toggle('hidden', t !== tab));
  closeIsvMenu(); syncTabBar(); fillInputs();
}
/* v0.93.0 (Henri) : glisser sur le côté dans la fenêtre = onglet voisin (Param. ‹ Prépa ISV ‹ Briefing). Pas depuis un champ, un curseur,
   une liste, une carte ou un tableau qui défile de côté ; geste franc (≥ 70 px, nettement plus horizontal que vertical, < 0,7 s). */
const SWIPE_TABS = ['params', 'isv', 'brief'];
(function sheetSwipe() {
  const S = $('sheet'); let g = null;
  const blocked = el => { for (let e = el; e && e !== S; e = e.parentElement) {
    if (e.matches && e.matches('input,textarea,select,canvas,.grab,.leaflet-container,[data-noswipe]')) return true;
    const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 2) return true; } return false; };
  S.addEventListener('touchstart', e => { g = e.touches.length === 1 && !blocked(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; }, { passive: true });
  S.addEventListener('touchend', e => { if (!g) return; const c = e.changedTouches[0], dx = c.clientX - g.x, dy = c.clientY - g.y, dt = Date.now() - g.t; g = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < 1.8 * Math.abs(dy) || dt > 700) return;
    const i = SWIPE_TABS.indexOf(lastTab), j = i + (dx < 0 ? 1 : -1); if (i < 0 || j < 0 || j >= SWIPE_TABS.length) return;
    openSheet(SWIPE_TABS[j]); const el = $('tab-' + SWIPE_TABS[j]); el.classList.remove('tabsw', 'l', 'r'); void el.offsetWidth; el.classList.add('tabsw', dx < 0 ? 'l' : 'r'); }, { passive: true });
  S.addEventListener('touchcancel', () => { g = null; }, { passive: true });
})();
function closeSheet() { $('sheet').classList.add('hidden'); applyVal = null; syncTabBar(); }
function syncTabBar() { const open = !$('sheet').classList.contains('hidden'); document.querySelectorAll('#tabBar [data-t]').forEach(b => b.classList.toggle('on', open && b.dataset.t === lastTab)); }
function toggleTab(t) { if (!$('sheet').classList.contains('hidden') && lastTab === t) closeSheet(); else openSheet(t); }
$('btnParams').addEventListener('click', () => toggleTab('params'));
$('btnZones').addEventListener('click', () => toggleIsvMenu());
$('btnClose').addEventListener('click', closeSheet);
$('i_teamName').addEventListener('change', e => { const I = isv(), v = String(e.target.value || '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim(); if (v) I.teamName = v; else delete I.teamName; persist(); fillInputs(); redraw(); }); /* v0.51.4 (Henri) : nom d'équipe facultatif */
$('briefTeam').addEventListener('change', e => { const id = e.target.value; if (!id || id === current.cur) return; openIsv(id); openSheet('brief'); });
document.querySelectorAll('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => openSheet(b.dataset.tab)));
// Petite fenêtre : texte, champ facultatif, 3e bouton facultatif (renvoie 'DELETE'), libellés au choix
// cancelLabel === false : pas de bouton Annuler
function ask(text, def, delLabel, okLabel, cancelLabel) {
  return new Promise(res => {
    $('dlgText').textContent = text; $('dlgInput').value = def || ''; $('dialog').classList.remove('hidden');
    $('dlgInput').classList.toggle('hidden', def === undefined);
    $('dlgDel').classList.toggle('hidden', !delLabel); $('dlgDel').textContent = delLabel || '';
    $('dlgOk').textContent = okLabel || 'OK';
    $('dlgCancel').classList.toggle('hidden', cancelLabel === false); $('dlgCancel').textContent = cancelLabel || 'Annuler';
    const done = v => { $('dialog').classList.add('hidden'); $('dlgOk').onclick = $('dlgCancel').onclick = $('dlgDel').onclick = null; res(v); };
    $('dlgOk').onclick = () => done(def === undefined ? true : $('dlgInput').value.trim());
    $('dlgCancel').onclick = () => done(null);
    $('dlgDel').onclick = () => done('DELETE');
    if (def !== undefined && !delLabel) setTimeout(() => $('dlgInput').focus(), 50);
  });
}

// Réordonner une liste : on tient la poignée ≡ et on glisse la ligne vers le haut ou le bas
function dragReorder(li, handle, onEnd) {
  let y0 = 0, dy = 0, active = false;
  handle.addEventListener('pointerdown', e => { e.preventDefault(); active = true; y0 = e.clientY; dy = 0; try { handle.setPointerCapture(e.pointerId); } catch (er) {} li.classList.add('zdrag'); });
  handle.addEventListener('pointermove', e => {
    if (!active) return;
    dy = e.clientY - y0; li.style.transform = `translateY(${dy}px)`;
    const ul = li.parentNode, rows = [...ul.children].filter(x => x !== li && x.dataset.id);
    const yMid = li.getBoundingClientRect().top + li.offsetHeight / 2;
    const before = rows.find(r => { const b = r.getBoundingClientRect(); return yMid < b.top + b.height / 2; }) || null;
    if (li.nextSibling !== before) { const top0 = li.getBoundingClientRect().top - dy; ul.insertBefore(li, before); li.style.transform = ''; const top1 = li.getBoundingClientRect().top; y0 += top1 - top0; dy = e.clientY - y0; li.style.transform = `translateY(${dy}px)`; }
  });
  const end = () => { if (!active) return; active = false; li.classList.remove('zdrag'); li.style.transform = ''; onEnd([...li.parentNode.children].map(x => x.dataset.id).filter(Boolean)); };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
}

// ---------- Onglet ISV : équipe ----------
let applyVal = null; // v0.92.0 : temps de sortie à donner aux paras touchés (« Choisir… »)
/* v0.93.9 (Henri) : dans la liste de l'équipe, « Phantom » s'écrit « Ph » (« Ph 400 », « Ph 490 ») : le chiffre, seul à les distinguer, était coupé sur iPhone */
const canShort = n => String(n || '').replace(/^Phantom\b\s*/i, 'Ph ');
function canOpts(sel) { return prm.canopies.map(c => `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>${esc(canShort(c.name))}</option>`).join(''); }
function renderIsvTab() {
  const I = isv(), ul = $('teamList'); $('teamCount').textContent = `(${I.team.length})`;
  if (ul.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') return; // saisie en cours : on ne reconstruit pas la liste
  ul.innerHTML = '';
  const src = applyVal != null ? { dt: applyVal } : null;
  $('applyHint').innerHTML = src ? `<b class="warn">Touche les paras qui sortent en ${fmt1(+src.dt)} s, puis « Terminé ».</b>` : 'Temps de sortie = temps que met le para à sortir (selon sa configuration), compté AVANT sa sortie : le 1er sort à marge après le vert + son temps de sortie ; chaque suivant, son temps de sortie après celui d\'avant ; le rouge, marge après le dernier. Tiens ≡ et glisse pour changer l\'ordre de sortie.';
  I.team.forEach((p, i) => {
    const li = document.createElement('li'); li.dataset.id = p.id; li.className = 'para' + (src ? ' pick' : '') + (src && p.id === src.id ? ' src' : '');
    if (src) {
      li.innerHTML = `<span class="pn">${i + 1}</span><span class="pnm">${esc(p.name || 'Para ' + (i + 1))}</span><span class="pdt">${fmt1(+p.dt)} s</span>`; li.classList.toggle('src', Math.abs(+p.dt - +src.dt) < 0.05);
      li.onclick = () => { p.dt = +src.dt; persist(); draw(); renderIsvTab(); };
    } else {
      li.innerHTML = `<div class="pr1"><span class="zhandle" title="Glisser pour changer l'ordre">≡</span><span class="pn">${i + 1}</span><input class="pname" placeholder="Nom" value="${esc(p.name || '')}"><select class="pcan">${canOpts(p.canopy)}</select><button class="pdel" title="Retirer ce para">🗑</button></div>` +
        `<div class="pr2"><label>MTE (kg)</label><input class="pmte" inputmode="numeric" value="${esc(String(+p.mte > 0 ? +p.mte : MTE_DEF))}">` +
        `<label>Temps de sortie (s)</label><input class="pdtin" inputmode="decimal" value="${fmt1(+p.dt)}">` + `</div>` +
        `<div class="pr2"><label>Ouvreur de sécurité (ft)</label><input class="poso" inputmode="numeric" value="${esc(String(paraOso(p)))}"></div>`; /* v0.45.0 (Henri) : hauteur de déclenchement par para */
      li.querySelector('.pname').addEventListener('change', e => { p.name = e.target.value.trim(); persist(); draw(); });
      li.querySelector('.pcan').addEventListener('change', e => { p.canopy = e.target.value; p.osoFt = canOso(p.canopy); changed(); renderIsvTab(); }); /* v0.94.0 : changer de voile reprend l'ouvreur par défaut de la voile */
      li.querySelector('.pmte').addEventListener('change', e => { const t = e.target.value.trim().replace(',', '.'); if (t !== '' && !(+t >= 30 && +t <= 400)) { toast('MTE refusée (30 à 400 kg)'); e.target.value = p.mte; return; } p.mte = t === '' ? MTE_DEF : +t; e.target.value = p.mte; changed(); });
      li.querySelector('.poso').addEventListener('change', e => { const t = e.target.value.trim().replace(',', '.'); if (t !== '' && !(+t >= 0 && +t <= 20000)) { toast('Valeur refusée (0 à 20 000 ft)'); e.target.value = paraOso(p); return; } p.osoFt = t === '' ? osoDef() : Math.round(+t); e.target.value = p.osoFt; changed(); });
      li.querySelector('.pdel').addEventListener('click', async () => { if (I.team.length < 2) return toast('Il faut au moins un para'); if (!(await ask(`Retirer le para ${pName(i)} ?`))) return; I.team = I.team.filter(x => x.id !== p.id); changed(); });
      li.querySelector('.pdtin').addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v) || v < 0 || v > 120) { toast('Valeur refusée'); e.target.value = fmt1(+p.dt); return; } p.dt = v; changed(); });
      dragReorder(li, li.querySelector('.zhandle'), order => { I.team.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); changed(); });
    }
    ul.append(li);
  });
  if (src) {
    const li = document.createElement('li'); li.className = 'applybar';
    li.innerHTML = '<button class="adone primary">Terminé</button>'; ul.append(li);
    li.querySelector('.adone').onclick = () => { applyVal = null; changed(); };
  }
}
$('btnAddPara').addEventListener('click', () => { const I = isv(), last = I.team[I.team.length - 1]; const p = newPara(last && last.canopy); if (last) { p.dt = +last.dt || 3; p.osoFt = paraOso(last); } I.team.push(p); changed(); });
$('btnAddN').addEventListener('click', async () => {
  const I = isv(), t = await ask('Nombre total de parachutistes dans l\'équipe :', String(I.team.length)); if (!t) return;
  const n = parseInt(t, 10); if (!(n >= 1 && n <= 60)) return toast('Entre 1 et 60');
  while (I.team.length < n) { const last = I.team[I.team.length - 1], p = newPara(last.canopy); p.dt = +last.dt || 3; p.osoFt = paraOso(last); I.team.push(p); }
  if (I.team.length > n) { if (!(await ask(`Garder seulement les ${n} premiers paras ?`))) return; I.team.length = n; }
  changed();
});
$('btnDtAll').addEventListener('click', () => { const v = numIn($('i_dtAll')); if (isNaN(v) || v < 0 || v > 120) return toast('Saisis un temps de sortie en secondes'); isv().team.forEach(p => { p.dt = v; }); applyVal = null; changed(); toast(`Temps de sortie de ${fmt1(v)} s pour tous`); });
$('btnDtPick').addEventListener('click', () => { const v = numIn($('i_dtAll')); if (isNaN(v) || v < 0 || v > 120) return toast('Saisis un temps de sortie en secondes'); applyVal = v; renderIsvTab(); stepOpenTo('team'); }); /* v0.92.0 : choisir les paras concernés ; v0.94.1 (Henri) : l'étape Équipe remonte en haut, les paras à toucher sont tout de suite visibles */
/* 28/12/2026 : PTU repris d'une autre équipe → sa hauteur appartient à celle qui le tient (avant : la valeur saisie était aussitôt remplacée) */
function setHPtu(v) { const I = isv(); zRoot(I).hPtu = v; I.hPtu = v; I.manual = null; passMem = {}; solKey = null; }
onNum('i_hPtu', v => setHPtu(Math.round(v)), 0, 5000);
$('i_hand').addEventListener('change', e => { const I = isv(), v = e.target.value; if (v === 'droite' || v === 'gauche') I.handManual = v; else delete I.handManual; e.target.blur(); changed(); }); /* v0.58.0 : le calcul ne change pas, seulement la consigne affichée */
onNum('i_tGreen', v => { isv().tGreen = v; }, 0, 120);
onNum('i_tRed', v => { isv().tRed = v; }, 0, 120);
onNum('i_apprNm', v => { (passLead(isv()) || isv()).apprNm = v; }, 0, 50); onNum('i_exitNm', v => { (passLead(isv()) || isv()).exitNm = v; }, 0, 50); /* v0.45.0 : pointillés d'approche et de dégagement */

// ---------- Onglet Vol : données de vol ----------
function vzRefNow() { const I = isv(), ids = I.team.map(p => p.canopy); const used = prm.canopies.filter(c => ids.includes(c.id)); const v = (used.length ? used : prm.canopies).map(c => Calc.canRef(c).vz).filter(x => x > 0); return v.length ? Math.min(...v) : 3; } /* v0.63.0 : voile sans mesure ignorée */ /* v0.31.0 : Vz ramenée à la référence */
function renderVol() {
  const I = isv(), ok = sol && sol.ok;
  setVal('v_fl', ok ? sol.fl : I.fl); setVal('v_ac', fmt1(+I.acMs)); setVal('v_acKt', Math.round(+I.acMs * KT)); setVal('v_tFall', fmt1(ok ? sol.tFall : +I.tFall)); { const ct = ok ? cdoRefT() : null, ec = $('v_cdoRef'); ec.classList.toggle('hidden', ct == null); if (ct != null) ec.innerHTML = `Temps de chute (consigne CDO) : <b>${fmt1(ct)} s</b> (réel ${fmt1(sol.tFall)} s, à cause des arrondis du FL et de la CDO)`; }
  { const e = $('v_flMin4'), f = ok && sol.flMin4 != null; e.classList.toggle('hidden', !f); if (f) { e.innerHTML = (I.manual ? `FL minimal de largage pour au moins ${fmt1(+prm.tRef || 4)} s de chute, para au même point de la trace (calculé) :` : `FL minimal de largage pour la même ouverture terminée (${fmtInt(altiAt(sol.attachOuv, sol.hOpen))} m) avec ${fmt1(+prm.tRef || 4)} s de chute (calculé) :`) + ` <b>FL${String(sol.flMin4).padStart(3, '0')}</b> <button class="applyFl">Appliquer</button>`; e.querySelector('.applyFl').onclick = applyFlMin4; } } /* v0.35.0 */
  { const e = $('v_openLow'), q = ok ? openLowInfo() : null; e.classList.toggle('hidden', !q); if (q) { e.innerHTML = `Hauteur d'ouverture gardée : le para s'ouvre ${fmtInt(q.gain)} m plus haut que nécessaire. Ouverture la plus basse pour être sur la trace, au même endroit (calculé) : <b>CDO ${fmtInt(q.hCmd)} m</b> (ouverture terminée ${fmtInt(altiAt(sol.attachOuv, q.hOpen))} m, ${fmt1(q.tFall)} s de chute) <button class="applyFl">Appliquer</button>`; e.querySelector('.applyFl').onclick = applyOpenLow; } } /* v0.47.0 */ setVal('v_hOpen', ok ? Math.round(sol.hCmd) : ''); /* v0.39.1 (Henri) : hauteur d'action CDO (où il tire), plus l'ouverture terminée */
  setVal('v_cap', ok ? String(magOf(sol.cap)).padStart(3, '0') : ''); setVal('v_acH', ok ? String(magOf(sol.acHeading)).padStart(3, '0') : '');
  $('v_capAuto').classList.toggle('on', I.capManual == null && !I.manual); $('v_acAuto').classList.toggle('on', I.vecHeading == null);
  const dSel = $('v_drop'), rSel = $('v_relax');
  if (document.activeElement !== dSel) dSel.innerHTML = `<option value="">Auto : ${esc(pName(Calc.defaultDropIdx(I.team.length)))}</option>` + I.team.map((p, i) => `<option value="${p.id}"${p.id === I.dropId ? ' selected' : ''}>${esc(pName(i))}</option>`).join('');
  if (document.activeElement !== rSel && passInfo(I)) { const L = passLead(I), R = L.prelax || { id: L.id, r: 'green' }, T = passTeams(I), o = (X, r, t) => `<option value="${X.id}|${r}"${R.id === X.id && (R.r || 'green') === r ? ' selected' : ''}>${esc(t)}</option>`;
    rSel.innerHTML = T.map((X, k) => o(X, 'green', `Équipe ${tl(k + 1)} · début de largage (vert)`) + X.team.map((p, i) => o(X, p.id, `Équipe ${tl(k + 1)} · n° ${i + 1}${p.name ? ' ' + p.name : ''}`)).join('') + o(X, 'red', `Équipe ${tl(k + 1)} · fin de largage (rouge)`)).join(''); }
  else if (document.activeElement !== rSel) rSel.innerHTML = `<option value="green"${I.relaxRef === 'green' ? ' selected' : ''}>Début de largage (vert)</option>` + I.team.map((p, i) => `<option value="${p.id}"${p.id === I.relaxRef ? ' selected' : ''}>${esc(pName(i))}</option>`).join('') + `<option value="red"${I.relaxRef === 'red' ? ' selected' : ''}>Fin de largage (rouge)</option>`;
  $('v_warn').innerHTML = ok ? (outBad() ? `<b class="bad">⛔ ${esc(outTxt())}</b>${sol.warn ? '<br>' : ''}` : '') + (sol.warn ? `<b class="warn">⚠️ ${esc(sol.warn)}</b>` : '') : esc(sol && sol.err || '');
  { const cw = ok ? ZF.wxCoverWarn() : ''; if (cw) $('v_warn').innerHTML += `${sol.warn ? '<br>' : ''}<b class="warn">⚠️ ${esc(cw)}</b>`; } /* v0.64.0 : trace hors du fichier météo */
}
const sgn = (v, plus) => Math.abs(v) < 0.05 ? '0' : `${plus ? '+' : '−'}${fmt1(Math.abs(v))} s`;
const sg2 = v => (v == null ? '?' : Math.abs(v) < 0.05 ? '0' : `${v > 0 ? '+' : '−'}${fmt1(Math.abs(v))} s`); /* signe pris sur la valeur (créneaux d'un passage : +103 s / +145 s) */
const hdg10 = h => String(((Math.round(magOf(h) / 10) * 10) % 360 + 360) % 360).padStart(3, '0') + '° M'; /* consigne de cap arrondie à la dizaine */
const capBrief = s => (passInfo() ? hdg10(s.cap) : hdg(s.cap)); /* v0.51.0 (Henri, point 11) : dans un passage, le cap para de chaque équipe découle de sa position ; la consigne du Briefing et du PDF est arrondie, la valeur exacte reste dans Prépa ISV */
/* v0.51.0 (Henri) : dans un passage, UN SEUL point de relaxation pour toutes les équipes, à choisir sur n'importe quel vert, para ou
   rouge de n'importe quelle équipe (L.prelax = { id: équipe, r: 'green' | 'red' | id du para } ; par défaut le vert de la première).
   Tout est compté en moins / plus par rapport à lui : créneaux de vert donnés en CUMULÉ (slots). null hors passage. */
function passRelax(X) { const I = X || isv(), PI = passInfo(I); if (!PI) return null; const L = PI.lead, PT = passTimes(I), R = L.prelax || {}, rt = PT.find(p => p.I.id === R.id && p.sol && p.sol.vec && p.sol.ex) || PT[0], s = rt.sol; if (!s || !s.vec || !s.ex) return null;
  let t = rt.green, pt = s.vec.green, lab = `vert de l'équipe ${tl(rt.n)}`;
  if (R.id === rt.I.id && R.r === 'red') { t = rt.red; pt = s.vec.red; lab = `rouge de l'équipe ${tl(rt.n)}`; }
  else if (R.id === rt.I.id && R.r && R.r !== 'green') { const i = rt.I.team.findIndex(p => p.id === R.r); if (i >= 0 && s.vec.exits[i]) { t = rt.green + s.ex.te[i]; pt = s.vec.exits[i]; lab = `para n° ${i + 1}${rt.I.team[i].name ? ' ' + rt.I.team[i].name : ''} de l'équipe ${tl(rt.n)}`; } }
  const me = PT.find(p => p.I === I) || PT[0];
  return { t, pt, label: lab, before: me.green - t, after: me.red != null ? me.red - t : null, slots: PT.map(p => ({ n: p.n, I: p.I, sol: p.sol, a: p.green - t, b: p.red != null ? p.red - t : null })) }; }
function relOf() { const P = passRelax(); return P ? { pt: P.pt, before: P.before, after: P.after, label: P.label, pass: P } : { pt: sol.relax.pt, before: sol.relax.before, after: sol.relax.after, label: null, pass: null }; }
/* Dessin des sorties d'une équipe : • (marge) · temps de sortie de chaque para (1er compris, v0.92.0) · (marge) • */
/* v0.94.36 (Henri, 26/12) : chaque « · » est un para qui sort. Le 1er sort après la marge du vert ET son propre temps de sortie : pas de point entre
   (4s) et 3s. Avant : « • (4s) · 3s · 5s … · (10s) • » (un point de trop après la marge). Maintenant : « • (4s) 3s · 5s · … · 5s · (10s) • ». */
function sortiesOf(I, html) { const sx = v => `${fmt1(v)}s`, T = I.team.map(p => sx(+p.dt)), g = `(${sx(+I.tGreen)})`, r = `(${sx(+I.tRed)})`;
  const mid = T.length ? `${g} ${T.join(' · ')} · ${r}` : `${g} ${r}`;
  return html ? `<span style="color:${C_GREEN_DOT}">•</span> ${mid} <span style="color:${C_RED_DOT}">•</span>` : `• ${mid} •`; }
/* … et d'un passage : les équipes à la suite, avec entre CROCHETS le délai entre le rouge d'une équipe et le vert de la suivante */
function sortiesPass(I, html) { return passTeams(I).map((X, k) => (k ? `[${fmt1(+X.link.delay || 0)}s] ` : '') + sortiesOf(X, html)).join(' '); }
function volRows() { // [libellé, valeur, mis en évidence] — sert à l'écran et au PDF
  const I = isv(), s = sol, rows = [];
  { const r = relOf(); rows.push(['Créneau de largage (au point de relaxation)', `${sg2(r.before)} / ${sg2(r.after)}`, true]); } /* v0.51.0 (Henri) : « Créneau de largage » partout (plus de « Temps de largage ») */
  rows.push(['Vecteur de largage', `${hdg(s.acHeading)} · ${fmtInt(s.vec.length)} m · ${fmt1(s.ex.total)} s`]);
  rows.push(['Vitesse sol de l\'avion', `${Math.round(s.vg * KT)} kt (${Math.round(s.vg)} m/s)`]);
  rows.push(['Vent au largage', `${hdg(s.windRel.dir)} · ${Math.round(s.windRel.spd * KT)} kt`]);
  rows.push(['Dérive sous RSE', `${fmtInt(s.rseLen)} m`]);
  rows.push(['Trace (CAP PARA ' + hdg(s.cap) + ')', `${fmtKm(s.length)} · ${fmtKm(s.direct)} en ligne droite`]);
  rows.push(['Ouverture terminée', `${fmtInt(altiAt(s.attachOuv, s.hOpen))} m à l'Alpha (0 au sol de la ZMT)`]);
  rows.push([`Temps sous voile (para ${esc(pName(s.dropIdx))}, ${esc(s.own.canopy.name)})`, fmtMin(s.own.tCanopy)]);
  if (s.own.t180 != null) rows.push(['Passage du FL180, depuis le vert', fmtMin(s.own.t180)]);
  if (s.own.t120 != null) rows.push(['Passage du FL120, depuis le vert', fmtMin(s.own.t120)]);
  rows.push(['Voile la plus restrictive', /* v0.54.0 : celle qui fixe la trace (avant : « la moins performante ») */ `${esc(s.weak.canopy.name)}${s.weak.several ? ' · para ' + esc(pName(s.weak.idx)) + ' (' + fmtInt(s.weak.mte) + ' kg)' : ''}`]);
  if (s.turn) rows.push(['Prise de cap', `à ${s.turn}`, true]);
  if (handOf(s)) rows.push(['PTU', `main ${handOf(s)}`, true]);
  { const sp = Calc.zoneSpan(s.circleOuv), zn = s.circleOuv.parts ? ` · commune à toute l'équipe (${s.circleOuv.parts.length} voiles + MTE différentes)` : ''; /* v0.54.0 : zone de l'équipe */
    rows.push(['Zone de relaxation', (Math.abs(sp.max - sp.min) < 50 ? `rayon ${fmtKm(sp.min)} (marge comprise)` : `rayon de ${fmtKm(sp.min)} à ${fmtKm(sp.max)} selon la direction (marge comprise)`) + zn]); } /* v0.47.0 : zone réelle */
  rows.push(['Marge sur le vent', `${prm.margin} %${F ? '' : ' · SANS PRÉVISION DE VENT'}${zeroWind ? ' · ESSAI VENT 0' : ''}`]); rows.push(['Marge sur les performances de voile', `${prm.perfMargin} % de la vitesse horizontale`]);
  return rows;
}
onNum('v_fl', v => { const I = isv(), fl = Math.round(v); if (passInfo(I)) { I.fl = fl; passMem = {}; solKey = null; return; } /* v0.51.0 : passage → le FL change pour toutes les équipes, rien d'autre ne bouge (contrôle : passAfter) */ if (sol && sol.ok && fl !== +I.fl) { /* v0.42.2 : aussi avec le vecteur automatique */ const r = flKeepTrace(fl); if (r === 'keep') toast('FL changé : trace inchangée, même temps de chute, hauteur d\'ouverture recalculée ; revérifie le vecteur puis les points OSO'); else if (r) toast('FL changé : trace inchangée, revérifie le vecteur puis les points OSO'); } else I.fl = fl; }, 20, 400);
onNum('v_ac', v => { isv().acMs = v; }, 20, 200);
onNum('v_acKt', v => { isv().acMs = Math.round(v / KT * 100) / 100; }, 40, 400); /* v0.14.0 : saisie en KIAS, convertie en m/s badin */
onNum('v_tFall', v => { isv().tFall = v; }, 0, 120);
$('v_hOpen').addEventListener('change', e => {
  const v = numIn(e.target), I = isv(); if (!sol || !sol.ok || isNaN(v)) { fillInputs(); return; }
  const drop = sol.hRel - v; if (drop < 1 || v - openLossNow() <= I.hPtu + 50) { toast('Hauteur d\'action CDO impossible avec ce FL'); fillInputs(); return; }
  /* v0.39.1 : chute libre jusqu'à la CDO (sans l'ouverture) → temps de chute ; l'ouverture terminée se calcule ensuite (Briefing) */
  I.tFall = Calc.tFallFor(drop, sol.tas, Math.max(10, +prm.vff), 0, vzRefNow(), true, Calc.ffK(F, I.ptu, sol.altRel)); changed();
});
function passAutoUi(okMsg) { const L = passLead(isv()), r = passAuto(L); solKey = null; persist(); fillInputs(); draw(); if (r.ok && sol && sol.ok) fitFigure(); toast(r.ok ? okMsg : `Impossible : ${r.why}. Rien n'a bougé.`); return r.ok; }
function setCap(m) { const I = isv();
  if (passInfo(I)) { /* v0.51.0 : dans un passage, le cap para saisi est celui de la trace la plus longue, au milieu du groupe de la première équipe */ const old = I.pcap; I.pcap = trueOf(n360(m)); I.capManual = null; if (!passAutoUi(`Passage recalé sur le cap para ${hdg(I.pcap)}`)) I.pcap = old; return; }
  /* v0.29.0 (Henri) : le vecteur déplacé à la main est prioritaire — on ne le remet plus en automatique : il tourne autour du PTU
     (même distance) jusqu'à donner le cap para voulu (la trace est droite de l'OUV au PTU, donc tourner l'ensemble autour du PTU
     tourne le cap d'autant ; 4 passes pour la dérive en chute qui change un peu) */
  if (I.manual && I.along && I.ptu && sol && sol.ok) { /* v0.41.0 : trace d'origine gardée — c'est elle qui prend le cap demandé, le vecteur tourne autour du PTU avec elle */
    const want = trueOf(n360(m)), r = (want - sol.cap) * Math.PI / 180, q0 = Calc.toLocal(I.ptu, I.manual);
    I.manual = Calc.fromLocal(I.ptu, { x: q0.x * Math.cos(r) + q0.y * Math.sin(r), y: -q0.x * Math.sin(r) + q0.y * Math.cos(r) }); I.along = alongAt(want);
    solKey = null; manualFit(); changed(); return;
  }
  if (I.manual && I.ptu && sol && sol.ok) {
    /* le cap para est celui que vole le para (pas la route au sol) : la relation n'est pas simple avec le vent → recherche
       numérique (sécante) de l'angle de rotation du vecteur autour du PTU qui donne le cap voulu */
    const want = trueOf(n360(m)), base = I.manual, q0 = Calc.toLocal(I.ptu, base);
    const at = th => { const r = th * Math.PI / 180; I.manual = Calc.fromLocal(I.ptu, { x: q0.x * Math.cos(r) + q0.y * Math.sin(r), y: -q0.x * Math.sin(r) + q0.y * Math.cos(r) }); compute(); return sol && sol.ok ? ((sol.cap - want + 540) % 360) - 180 : NaN; };
    let t0 = 0, f0 = ((sol.cap - want + 540) % 360) - 180, t1 = -f0 || 1, f1 = at(t1), best = { t: 0, f: Math.abs(f0) };
    for (let it = 0; it < 8 && isFinite(f1); it++) {
      if (Math.abs(f1) < best.f) best = { t: t1, f: Math.abs(f1) }; if (Math.abs(f1) < 0.02 || f1 === f0) break;
      const t2 = Math.max(-60, Math.min(60, t1 - f1 * (t1 - t0) / (f1 - f0))); t0 = t1; f0 = f1; t1 = t2; f1 = at(t1);
    }
    if (isFinite(f1) && Math.abs(f1) < best.f) best = { t: t1, f: Math.abs(f1) };
    at(best.t); manualFit(); if (best.f > 0.5) toast('Cap para impossible à obtenir exactement en gardant le vecteur à la main : le plus proche est gardé');
    changed(); return;
  }
  I.capManual = trueOf(n360(m)); I.manual = null; I.along = null; changed(); }
function setAcH(m) { const I = isv();
  if (passInfo(I)) { const sn = passSnap(I); if (passTurn(passLead(I), trueOf(n360(m)))) passAfter('le cap avion', sn); else fillInputs(); return; } /* v0.51.0 : le passage tourne autour de son milieu */
  const t = ouvONow(); I.vecHeading = trueOf(n360(m)); I.reversed = false; rotKeep(t); changed(); }
$('v_cap').addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v)) return fillInputs(); setCap(v); });
$('v_capM').addEventListener('click', () => { if (sol && sol.ok) setCap(magOf(sol.cap) - 1); });
$('v_capP').addEventListener('click', () => { if (sol && sol.ok) setCap(magOf(sol.cap) + 1); });
$('v_capAuto').addEventListener('click', () => { const I = isv(); if (passInfo(I)) { I.pcap = null; I.capManual = null; passAutoUi('Passage recalé : cap para le plus loin possible du PTU'); return; } I.capManual = null; I.manual = null; I.along = null; changed(); toast('CAP PARA : le plus loin possible du PTU'); });
$('v_acH').addEventListener('change', e => { const v = numIn(e.target); if (isNaN(v)) return fillInputs(); setAcH(v); });
$('v_acM').addEventListener('click', () => { if (sol && sol.ok) setAcH(magOf(sol.acHeading) - 1); });
$('v_acP').addEventListener('click', () => { if (sol && sol.ok) setAcH(magOf(sol.acHeading) + 1); });
$('v_acAuto').addEventListener('click', () => { const I = isv(); if (passInfo(I)) { I.pauto = I.vecHeading; I.prev = false; passAutoUi('Passage recalé : cap avion perpendiculaire à la trace, face au vent'); return; } const t = ouvONow(); I.vecHeading = null; I.reversed = false; rotKeep(t); changed(); toast('Vecteur perpendiculaire à la trace, face au vent'); });
$('v_drop').addEventListener('change', e => { isv().dropId = e.target.value || null; e.target.blur(); changed(); });
$('v_relax').addEventListener('change', e => { const I = isv(); if (passInfo(I)) { const [id, r] = e.target.value.split('|'); passLead(I).prelax = { id, r }; } /* v0.51.0 : un seul point de relaxation pour tout le passage */ else I.relaxRef = e.target.value; e.target.blur(); changed(); });

// ---------- Onglet Briefing (v0.12.0 ; v0.13.0 : ordre et contenu revus par Henri) : lecture seule ----------
const C_GREEN_DOT = '#1ec83c', C_RED_DOT = '#ff3b30';
/* v0.58.0 (Henri) : sens de la PTU. Par défaut celui du calcul (côté de la ZMT quand on arrive au PTU par la trace) ; Henri peut l'imposer
   dans Prépa ISV (I.handManual = 'droite' | 'gauche'), et c'est ce choix qui part dans le Briefing, la feuille de route et le PDF. */
function handOf(s, I) { I = I || isv(); const m = I && I.handManual; return (m === 'droite' || m === 'gauche') && zmtOf(I) ? m : (s ? s.hand : null); }
/* v0.58.0 (Henri) : consigne CDO, écrite pareil partout (Consignes para, Chute et ouverture) : « 4 s » en HAHO, hauteur arrondie à la centaine au-dessus en HAMO */
function cdoText(s) { const ct = cdoRefT(), tR = +prm.tRef > 0 ? +prm.tRef : 4; /* même critère HAHO / HAMO que jumpType. Avant : un HAMO saisi par sa hauteur d'action s'écrivait en secondes (« 29,7 s ») */
  return ct != null ? `${fmt1(ct)} s` : (!s.openLowered && Math.abs(s.tFall - tR) <= 0.05) ? `${fmt1(s.tFall)} s` : `${fmtInt(cdoA(s))} m`; }
function jumpType(s) { const tR = +prm.tRef > 0 ? +prm.tRef : 4; return !s.openLowered && Math.abs(s.tFall - tR) <= 0.05 ? `HAHO (ouverture à ${fmt1(tR)} s)` : `HAMO (ouverture commandée à ${fmtInt(cdoA(s))} m)`; }
function renderBrief() {
  { const S = $('briefTeam'); /* v0.51.2 (Henri) : choix de l'équipe en haut du Briefing, comme la liste de Prépa ISV */
    S.innerHTML = current.isvs.map(x => `<option value="${esc(x.id)}"${x.id === current.cur ? ' selected' : ''}>${esc(x.name || 'ISV')}</option>`).join(''); }
  if (window._stepsReady) briefSteps();
  const box = $('briefBody'), I = isv(), s = sol, ok = s && s.ok, out = [];
  const sec = t => out.push(`<h3>${t}</h3><table class="vals"><tbody>`), end = () => out.push('</tbody></table>');
  const row = (k, v, hi) => out.push(`<tr${hi ? ' class="hi"' : ''}><td>${k}</td><td>${v}</td></tr>`);
  const pname = i => I.team[i] && I.team[i].name ? esc(I.team[i].name) : `n° ${i + 1}`;
  sec('Saut');
  if (outBad()) row('', `<b class="bad">⛔ ${esc(outTxt())}</b>`); /* v0.82.0 : en tête du Briefing (et du PDF) */
  { const rb = relBrief(); if (rb) row('', rb); } /* v0.72.0 (Henri) : alerte relief en tête du Briefing (et du PDF) */
  /* v0.45.0 (Henri) : type de saut en première ligne, pas en jaune. HAHO = ouverture au temps de chute de référence (4 s) ;
     HAMO = hauteur d'ouverture choisie (autre temps de chute, ou vecteur rentré). Pas de HALO : il ne se prépare pas avec l'appli. */
  if (ok) row('Type de saut', jumpType(s));
  { const PT = passInfo() ? passTimes() : null; if (PT) { const me = PT.find(p => p.I === I); /* v0.50.0 : passage commun */
    row('Passage commun', `équipe ${tl(me.n)} sur ${PT.length}${I.link ? ` · vert ${Math.round(+I.link.delay || 0)} s après le rouge de l'équipe ${tl(me.n - 1)}` : ''}`, true); } } /* v0.51.2 (Henri) : « même avion, même FL, même cap » retiré (toujours vrai, inutile) */
  { const ze = zmtElev(), e0 = elev0(); /* v0.14.0 : coordonnées et sol de la ZMT avec le nom de la zone (plus de paragraphe Arrivée) */
    row('Lieu', `${esc(current.id ? current.name : 'Lieu pas encore enregistré')}${zmtOf() ? ` (${isv().ozmt ? 'ZMT propre à cette équipe : ' : ''}${fmtPos(zmtOf())} · ${fmtInt(e0)} m${ze == null ? ' provisoire' : ''})` : ''}`);
    if (zmtOf() && ze == null && !ZF.netOk('alt') && ZF.elevSync(zmtOf()) == null) row('', `<b class="warn">⚠️ Altitude du sol de la ZMT inconnue : aucune carte des altitudes ne la couvre (Prépa ISV › Fichiers du lieu). Hauteurs comptées à partir de ${fmtInt(e0)} m${wxRec ? ' (relief du modèle météo)' : ''}.</b>`); } /* v0.64.0 */
  /* v0.66.7 (Henri) : ligne « ISV » retirée (le nom est le titre du PDF et reprend le plus souvent la date et l'heure) */
  row('Date et heure', fmtWhenY(current.when));
  row('Météo', wxRec && F ? esc(wxLabel(wxRec)) : wxRec ? `${esc(wxName(wxRec))} : <b class="warn">pas de vent à cette heure, calcul sans vent</b>` : '<b class="warn">aucune prévision : calcul sans vent</b>');
  { const cw = ZF.wxCoverWarn(); if (cw) row('', `<b class="warn">⚠️ ${esc(cw)}</b>`); }
  if (zeroWind) row('', '<b class="warn">ESSAI VENT 0</b>');
  end();
  if (!ok) { out.push(`<p class="hint">${esc(s && s.err ? s.err : 'Pose la ZMT puis le PTU (Prépa ISV, étapes 3 et 4).')}</p>`); box.innerHTML = out.join(''); return; }
  if (s.warn) out.push(`<p class="hint"><b class="warn">⚠️ ${esc(s.warn)}</b></p>`);
  sec(`Équipe (${I.team.length})`);
  const osoSame = I.team.every(p => paraOso(p) === paraOso(I.team[0])); /* v0.45.0 : ouvreur de sécurité par para */
  I.team.forEach((p, i) => { const c = prm.canopies.find(q => q.id === p.canopy) || prm.canopies[0];
    row(`${i + 1}. ${esc(p.name || 'Para ' + (i + 1))}${i === s.dropIdx ? ' · para sur la trace' : ''}${s.weak && s.weak.several && i === s.weak.idx ? ' · voile limitante' : '' /* v0.66.2 (Henri) : voile + MTE qui fixe la trace, seulement si l'équipe en mélange plusieurs */}`, `${esc(c.name)} · ${fmtInt(+p.mte || MTE_DEF)} kg · sortie vert +${fmt1(s.ex.te[i])} s${osoSame ? '' : ` · ouvreur ${fmtInt(paraOso(p))} ft`}`); });
  end();
  const av = altiVals();
  out.push('<div class="paraBox">'); /* v0.37.1 (Henri) : paragraphe Consignes para encadré en rouge */
  sec('Consignes para');
  row('OSO', av && av.max ? `${av.oso} hPa` : 'non calculé');
  row('ALPHA', av ? `${av.alpha} hPa` : '–');
  row('Prise de cap', s.turn ? `à ${s.turn}` : 'dans l\'axe', true);
  row('CDO', cdoText(s), true);
  row('Cap para', capBrief(s), true);
  row('Hauteur d\'arrivée au PTU', `${fmtInt(I.hPtu)} m au-dessus du sol de la ZMT`); /* v0.18.1 : en blanc (Henri) */
  if (zmtOf() && F) { const w = Calc.spdDir(Calc.windAt(F, zmtOf().lat, zmtOf().lng, elev0() + 10)); row('Vent au sol (ZMT)', `${fmt1(w.spd)} m/s du ${hdg(w.dir)}`); /* v0.66.10 (Henri) : en m/s ; le vent au largage reste en kt */ } /* v0.66.9 (Henri) : déplacé de Saut vers Consignes para, entre hauteur au PTU et sens de la PTU */
  row('PTU', (handOf(s) ? `main ${handOf(s)}` : 'dans l\'axe') + ' <button class="seept seeptu">🗺 Voir sur la carte</button>', true); /* v0.66.8 (Henri) : ZMT et PTU ensemble */
  zxBrief(I, s).forEach(([k, v]) => row(k, v)); /* v0.66.0 (Henri) : ZDR puis ZPN, même ordre des mots : côté, points, écart */
  end(); out.push('</div>');
  { const PR = passRelax(); if (PR) { sec('Passage commun'); /* v0.51.0 : créneaux de vert en cumulé depuis le point de relaxation, sorties enchaînées */
    row('Point de relaxation du passage', `${fmtPos(PR.pt)} · ${esc(PR.label)}`, true);
    PR.slots.forEach(p => row(`Équipe ${tl(p.n)}${p.I === I ? ' (cette ISV)' : ''} : créneau de largage`, p.sol && p.sol.ex ? `${sg2(p.a)} / ${sg2(p.b)} · ${p.I.team.length} para${p.I.team.length > 1 ? 's' : ''}${p.sol.ok ? ` · cap para ${hdg10(p.sol.cap)}${teamOut(p.sol) ? ' · HORS DE SA ZONE' : ''}` : ' · ZMT et PTU à poser'}` : 'pas de solution', p.I === I));
    row('Sorties du passage', sortiesPass(I, true));
    end(); } }
  sec('Largage');
  { const T = relTemp(); if (T != null) row('Température au largage', `${fmtInt(Math.round(T))} °C`); } /* v0.66.8 (Henri) : au vert, à la hauteur de largage, depuis la prévision ; en tête du paragraphe (Henri) */
  row('FL de largage', `FL${s.fl}`, true);
  if (s.flMin4 != null) row(`(FL possible pour ${fmt1(+prm.tRef || 4)} s de chute)`, `(FL${String(s.flMin4).padStart(3, '0')} · même ouverture terminée, ${fmtInt(altiAt(s.attachOuv, s.hOpen))} m) <button class="applyFl">Appliquer</button>`); /* v0.47.1 (Henri) : FL possible et CDO possible = même règle, entre parenthèses, à l'écran comme dans le PDF */ /* v0.37.0 / v0.38.0 (Henri) */
  row('Hauteur au-dessus de la ZMT', `${fmtInt(altiAt(s.vec && s.vec.green, s.hRel))} m`); /* v0.69.0 : lecture de l'Alpha */
  row('Hauteur au-dessus du point haut', av && av.max ? `${fmtInt(av.hRel)} m` : 'non calculé');
  row('Cap avion au largage', hdg(s.acHeading), true);
  { const r = relOf(); row('Point de relaxation', fmtPos(r.pt) + (r.label ? ` · ${esc(r.label)}` : ''), true);
    row('Créneau de largage (au point de relaxation)', `${sg2(r.before)} / ${sg2(r.after)}`, true); }
  row('Vecteur de largage', `${fmtInt(s.vec.length)} m · ${fmt1(s.ex.total)} s`);
  row('Vent au largage', `${Math.round(s.windRel.spd * KT)} kt du ${hdg(s.windRel.dir)}`);
  { /* v0.13.1 (Henri) : « (4s) · 3s · 3s · 3s · (10s) », marges de sécurité entre parenthèses */
    row('Sorties', sortiesOf(I, true)); }
  row('Vitesse de largage', `${fmt1(+I.acMs)} m/s badin (${Math.round(I.acMs * KT)} KIAS) = ${Math.round(s.tas * KT)} kt vraie`);
  row('Vitesse sol de l\'avion', `${Math.round(s.vg * KT)} kt (${Math.round(s.vg)} m/s)`);
  end();
  sec('Chute et ouverture');
  row('CDO', cdoText(s)); /* v0.58.0 (Henri) : même texte que dans Consignes para (avant : toujours une hauteur, même en HAHO) */ /* v0.39.2 (Henri) : arrondie (centaine supérieure) dans le Briefing et le PDF ; la valeur réelle est dans Prépa ISV */ /* v0.18.0 : hauteur où le para tire ; arrondie à la centaine seulement si c'est la CDO (ouverture abaissée), exacte à 4 s */ /* v0.14.0 : temps de chute retiré (déjà dans la CDO) */
  { const q = openLowInfo(); if (q) row('(CDO possible sur la trace)', `(${fmtInt(q.hCmd)} m · ouverture terminée ${fmtInt(altiAt(s.attachOuv, q.hOpen))} m, soit ${fmtInt(q.gain)} m plus bas) <button class="applyFl applyOpen">Appliquer</button>`); } /* v0.47.0 (Henri) */
  row('Ouverture terminée, à l\'Alpha (0 au sol de la ZMT)', `${fmtInt(altiAt(s.attachOuv, s.hOpen))} m`);
  row('Ouverture terminée, au-dessus du point haut', av && av.max ? `${fmtInt(s.elev0 + s.hOpen - av.max.elev)} m` : 'non calculé');
  if (av && av.max && I.alti && I.alti.miss > 0) row('', `<b class="warn">⚠️ La carte des altitudes ne couvre pas ${I.alti.miss} % de la zone de recherche du point haut : point haut incertain</b>`); /* v0.64.0 */
  row('Perte de hauteur à l\'ouverture', `${fmtInt(s.openDrop)} m`);
  row('Dérive sous RSE', `${fmtInt(s.rseLen)} m`);
  /* v0.66.6 (Henri) : lignes « Ouvreur de sécurité » et « Zone de recherche du point haut » retirées du Briefing (donc du PDF) : inutiles au briefing ; la page 2 du PDF garde la zone de recherche */
  if (current.show.lost) { const Z = lostZone(); if (Z) { const pa = I.team[(s.vec.exits[Z.i] || { i: Z.i }).i] || {}; /* v0.49.0 : seulement si la zone est affichée */
    row(`Voile libérée (para ${Z.i + 1}${pa.name ? ' ' + esc(pa.name) : ''})`, `à chercher de ${fmtKm(Z.dNear)} à ${fmtKm(Z.dFar)} de son point d'ouverture, vers le ${hdg(Z.brg)} (chute de ${fmt1(Z.vmax)} à ${fmt1(Z.vmin)} m/s)`);
    row(`… au plus près (${fmt1(Z.vmax)} m/s)`, fmtPos(Z.near)); row(`… au plus loin (${fmt1(Z.vmin)} m/s)`, fmtPos(Z.far)); } }
  end();
  sec('Navigation sous voile');
  row('Trace', fmtKm(s.length));
  row('Distance en ligne droite', fmtKm(s.direct), true);
  row('Temps sous voile', fmtMin(s.own.tCanopy));
  if (s.own.t180 != null) row('Passage du FL180, depuis le vert', fmtMin(s.own.t180), true);
  if (s.own.t120 != null) row('Passage du FL120, depuis le vert', fmtMin(s.own.t120), true);
  /* v0.66.5 (Henri) : ligne « Para le plus restrictif » retirée, la marque « · voile limitante » de l'Équipe la remplace */
  if (s.keepH && s.frac != null && s.frac < 0.995) row('Voile plus performante que la trace', 'utiliser la descente rapide'); /* v0.40.1 (Henri) : pas de pourcentage ; v0.42.0 : affichée dès que le para s'ouvre au-dessus de la trace en hauteur gardée (sol.frac = part de la descente qu'il lui reste sur la trace) */
  row('Marge sur le vent', `${prm.margin} %`); row('Marge sur les performances de voile', `${prm.perfMargin} %`);
  end();
  /* v0.66.22 (Henri) : les points d'alerte (-MINI) dans les Points de l'ISV, à leur place le long de la trace, avec leur consigne au lieu des
     coordonnées (« Point 7 500 : à franchir à 6 963 m minimum à l'altimètre ») et le bouton « Voir sur la carte » */
  const MIb = sol && sol.ok && sol.trace.length > 1 ? traceMini() : [], alerts = [];
  if (sol && sol.ok) MIb.forEach((v, i) => { if (v != null) alerts.push({ i, o: ordOn(sol.trace, sol.trace[i]) }); });
  /* v0.72.0 (Henri) : points SAUT à leur place le long de la trace, avec leur consigne (« 240 m à perdre sur 18 km ») à la place des coordonnées */
  if (sol && sol.ok) sol.trace.forEach((v, i) => { if (v.saut === 1) alerts.push({ i, sa: 1, o: ordOn(sol.trace, v) + 1e-6 }); }); alerts.sort((u, v) => u.o - v.o);
  if (I.points.length || alerts.length) {
    sec('Points de l\'ISV');
    const rowsP = (sol && sol.ok && sol.trace.length > 1 ? I.points.slice().sort((p, q) => trOrd(p) - trOrd(q)) : I.points).map(pt => ({ pt, o: trOrd(pt) }));
    alerts.forEach(a => { let k = rowsP.findIndex(r => r.o > a.o); if (k < 0) k = rowsP.length; rowsP.splice(k, 0, { al: a.i, sa: a.sa, o: a.o }); });
    rowsP.forEach(r => { if (r.sa) { const v = sol.trace[r.al]; out.push(`<tr><td>${sautName(v)}</td><td>${sautRule(v)} <button class="seept seesaut" data-i="${r.al}">🗺 Voir sur la carte</button></td></tr>`); return; }
      if (r.al != null) { const v = sol.trace[r.al]; out.push(`<tr><td>${fmtInt(pha(v))}-MINI${MIb[r.al]}</td><td>Point ${fmtInt(pha(v))} : à franchir à ${fmtInt(MIb[r.al])} m minimum à l'altimètre <button class="seept seealert" data-i="${r.al}">🗺 Voir sur la carte</button></td></tr>`); return; } const pt = r.pt; out.push(`<tr><td>${esc(pointLabel(pt) || (pt.kind === 'alt' ? 'Zone de posé alternative' : 'Point'))}</td><td>${fmtPos(pt)} <button class="seept" data-id="${pt.id}">🗺 Voir sur la carte</button></td></tr>`); }); /* v0.39.3 (Henri) : coordonnées remises (Briefing et PDF) */
    end();
  }
  { const AB = ok ? aipBrief() : []; if (AB.length) { out.push('<h3 class="aipH">Espace aérien</h3><table class="vals"><tbody>'); AB.forEach(([k, v]) => row(k, v)); end(); } } /* v0.75.0 (Henri) : zones de l'AIP et ZRT à faire activer, parties hors zone — dernier paragraphe du Briefing, page 2 du PDF */
  box.innerHTML = out.join(''); box.querySelectorAll('.applyFl').forEach(b => b.onclick = b.classList.contains('applyOpen') ? applyOpenLow : applyFlMin4);
  box.querySelectorAll('.seept').forEach(b => b.onclick = () => { if (b.classList.contains('seeptu')) return seePtu(); if (b.classList.contains('seerel')) return seeRelief(); if (b.classList.contains('seesaut')) return seeSaut(+b.dataset.i); if (b.classList.contains('seealert')) return seeAlert(+b.dataset.i); if (b.dataset.k) return seeZx(b.dataset.k); const pt = isv().points.find(x => x.id === b.dataset.id); if (pt) seePoint(pt); });
}
/* « Voir sur la carte » (v0.13.1, Henri) : le point n'est pas forcément centré, il doit juste être à l'écran avec :
   - s'il est près des points gris / jaunes (dans le cercle centré sur les points gris et passant par le point de largage) :
     les points gris, les points jaunes et le vecteur de largage ;
   - sinon : la trace la plus proche. */
function nearDrop(pt) {
  const low = lowPoints(); if (!sol || !sol.ok || !low || !low.length) return false;
  const c = { lat: low.reduce((a, q) => a + q.lat, 0) / low.length, lng: low.reduce((a, q) => a + q.lng, 0) / low.length };
  const dp = sol.vec.exits[sol.dropIdx] || sol.vec.attach;
  return map.distance(LL(c), LL(pt)) <= map.distance(LL(c), LL(dp));
}
/* v0.66.8 (Henri) : « Voir sur la carte » des lignes ZDR / ZPN du Briefing. ZPN : toute la zone. ZDR : son DÉPART seulement (un seul appui,
   choix d'Henri) — toute la ZDR tient sur ~10 km et ses 200 m d'écart n'y feraient que quelques pixels ; on cadre le départ et ~1,5 km de la
   zone, assez pour voir l'écart à 30° et de quel côté de la trace elle part. */
/* v0.66.8 (Henri) : bouton de la ligne PTU du Briefing — carte centrée sur la ZMT, PTU et ZMT visibles tous les deux */
/* v0.66.22 : point d'alerte → le point de la trace et ce qu'il protège (sommets, ou début et fin de la zone délicate) */
function seeAlert(i) { if (!sol || !sol.ok || !sol.trace[i]) return; const M = traceMini(), pts = [sol.trace[i]].concat((M.src[i] || []).filter(q => q && q.lat != null)); zdPairs().forEach(z => { if (pts.includes(z.d)) pts.push(z.f); });
  if (pts.length < 2 && sol.trace[i + 1]) pts.push(sol.trace[i + 1]); closeSheet(); map.invalidateSize({ animate: false }); fitBox(pts); }
function seePtu() { const z = zmtOf(), p = isv().ptu; if (!z) return; const q = p ? { lat: 2 * z.lat - p.lat, lng: 2 * z.lng - p.lng } : z;
  closeSheet(); map.invalidateSize({ animate: false }); fitBox(p ? [z, p, q] : [z]); }
function seeZx(k) {
  const Z = zxCalc(), r = Z[k]; if (!r || !r.ok) return;
  let pts = r.line.slice();
  if (k === 'zdr') { const L0 = r.line, out = [L0[0]]; let d = 0;
    for (let i = 1; i < L0.length; i++) { const a = L0[i - 1], b = L0[i], s = map.distance(LL(a), LL(b));
      if (d + s >= (+prm.zdrSeeM || 800)) { const f = ((+prm.zdrSeeM || 800) - d) / Math.max(1e-6, s); out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }); break; }
      out.push(b); d += s; }
    pts = out; if (sol && sol.ok && sol.trace.length > 1) pts.push(Calc.nearestOn(sol.trace, pts[pts.length - 1]).pt); }
  closeSheet(); map.invalidateSize({ animate: false }); fitBox(pts);
}
function seePoint(pt) {
  const pts = [pt];
  if (sol && sol.ok) {
    if (nearDrop(pt)) { pts.push(sol.vec.green, sol.vec.red); (lowPoints() || []).forEach(q => pts.push(q)); (greyPoints() || []).forEach(q => pts.push(q)); }
    else if (sol.trace.length > 1) pts.push(Calc.nearestOn(sol.trace, pt).pt);
  }
  closeSheet(); map.invalidateSize({ animate: false }); fitBox(pts);
}
function fitBox(pts) {
  /* v0.66.20 (Henri, capture iPhone : coupe ouverte → carte dézoomée sur toute l'Europe) : la zone libre au-dessus de la coupe ne fait
     qu'une centaine de pixels de haut ; les marges fixes de 50 px la rendaient négative et le zoom partait au minimum. Marges
     proportionnelles à la zone (au plus 50 px) et jamais moins de 20 px utiles. */
  const R0 = freeRects()[0], W0 = R0.r - R0.l, H0 = R0.b - R0.t, lab = Math.min(50, W0 * 0.12), R = { l: R0.l, r: R0.r - lab, t: R0.t, b: R0.b }; /* lab : les noms des points sont écrits à droite */
  const px = Math.min(50, (R.r - R.l) * 0.1), py = Math.min(50, H0 * 0.12);
  for (let k = 0; k < 3; k++) {
    const P = pts.map(q => map.latLngToContainerPoint(LL(q)));
    const x0 = Math.min(...P.map(q => q.x)), x1 = Math.max(...P.map(q => q.x)), y0 = Math.min(...P.map(q => q.y)), y1 = Math.max(...P.map(q => q.y));
    const kk = Math.min(Math.max(20, R.r - R.l - 2 * px) / Math.max(1, x1 - x0), Math.max(20, R.b - R.t - 2 * py) / Math.max(1, y1 - y0));
    const z = Math.min(17, Math.floor((map.getZoom() + Math.log2(kk)) * 20) / 20);
    map.setView(map.containerPointToLatLng([(x0 + x1) / 2, (y0 + y1) / 2]), z, { animate: false });
  }
  const P = pts.map(q => map.latLngToContainerPoint(LL(q)));
  const cx = (Math.min(...P.map(q => q.x)) + Math.max(...P.map(q => q.x))) / 2, cy = (Math.min(...P.map(q => q.y)) + Math.max(...P.map(q => q.y))) / 2;
  map.panBy([cx - (R.l + R.r) / 2, cy - (R.t + R.b) / 2], { animate: false });
  redraw();
}

/* v0.13.0 (Henri) : appui sur le cadre Cap avion / Cap para → onglet Prépa ISV, paragraphe Données de vol */
$('capInfo').addEventListener('click', () => {
  openSheet('isv');
  /* v0.17.1 : position calculée depuis l'ancre #a_vol (pas collante) : si l'on avait déjà défilé, le titre « Données de vol »
     était collé en haut et sa position ne disait plus rien → rien ne bougeait */
  requestAnimationFrame(() => { const s = $('sheet'), a = $('a_vol'), h = a.nextElementSibling, t = s.querySelector('.tabs');
    const natural = a.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(h).marginTop) || 0);
    s.scrollTop += natural - t.getBoundingClientRect().bottom; });
});
// ---------- Coupe (v0.19.0, demande d'Henri) ----------
/* Bouton « Coupe » : fenêtre avec la coupe verticale le long de la trace (OUV → PTU : trace + terrain dessous), ou, si une
   mesure 📏 est affichée (deux points), le long de la mesure (terrain seul). Curseur au doigt ; un appui bref = retour à la
   carte centrée sur ce point, avec un point temporaire (effacé par un appui sur la carte ; un point posé tout près s'y cale). */
let tempPt = null, tempMk = null, cutData = null;
const tempIcon = L.divIcon({ className: 'tmppt', iconSize: [22, 22], iconAnchor: [11, 11], html: '<span></span>' });
function setTempPt(q) {
  tempPt = q ? { lat: q.lat, lng: q.lng, z: q.z } : null;
  if (tempMk) { map.removeLayer(tempMk); tempMk = null; }
  if (tempPt) tempMk = L.marker(LL(tempPt), { icon: tempIcon, interactive: false, zIndexOffset: 950 }).addTo(map);
}
function snapPlace(q) {
  const P = map.latLngToContainerPoint(LL(q)); let best = { p: q, temp: false }, bd = 22;
  const cand = [];
  if (tempPt) cand.push([tempPt, true]);
  if (meas.a) cand.push([meas.a, false]); if (meas.b) cand.push([meas.b, false]);
  cand.forEach(([c, t]) => { const d = P.distanceTo(map.latLngToContainerPoint(LL(c))); if (d < bd) { bd = d; best = { p: { lat: c.lat, lng: c.lng, z: t ? c.z : undefined }, temp: t }; } });
  return best;
}
function cutPath() { /* tracé de la coupe : polyligne (trace OUV → PTU avec ses hauteurs, ou les deux bouts de la mesure) */
  const line = [];
  if (meas.a && meas.b) line.push({ lat: meas.a.lat, lng: meas.a.lng, h: null }, { lat: meas.b.lat, lng: meas.b.lng, h: null });
  else if (sol && sol.ok && sol.trace.length > 1) sol.trace.forEach(q => line.push({ lat: q.lat, lng: q.lng, h: q.h, ha: q.ha, saut: q.saut, dA: q.dA }));
  else return null;
  const seg = []; let tot = 0;
  for (let i = 1; i < line.length; i++) { const L0 = map.distance(LL(line[i - 1]), LL(line[i])); seg.push(L0); tot += L0; }
  return { line, seg, tot, mode: meas.a && meas.b ? 'meas' : 'trace' };
}
function cutAt(c, D) { /* point du tracé à la distance D (m) depuis le début */
  let d = Math.max(0, Math.min(c.tot, D)), i = 0; while (i < c.seg.length - 1 && d > c.seg[i]) { d -= c.seg[i]; i++; }
  const f = c.seg[i] ? Math.min(1, d / c.seg[i]) : 0, a = c.line[i], b = c.line[i + 1];
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, d: Math.max(0, Math.min(c.tot, D)), h: a.h == null ? null : a.h + (b.h - a.h) * f, ha: a.ha == null || b.ha == null ? null : a.ha + (b.ha - a.ha) * f };
}
async function cutSample(c, d0, d1, N) { /* N+1 échantillons entre d0 et d1, avec l'altitude du terrain */
  const pts = []; for (let k = 0; k <= N; k++) pts.push(cutAt(c, d0 + (d1 - d0) * k / N));
  let el = null;
  try { el = await elevTiles(pts); } catch (e) { try { const sub = pts.filter((q, i) => i % 3 === 0 || i === pts.length - 1); const e2 = await fetchElev(sub); el = pts.map((q, i) => e2[Math.min(sub.length - 1, Math.round(i / 3))]); } catch (e3) {} }
  if (!el || el.some(v => typeof v !== 'number' || isNaN(v))) return null;
  pts.forEach((q, i) => { q.z = el[i]; }); return pts;
}
async function openCut() {
  setTempPt(null); closeSheet();
  const c = cutPath();
  if (!c) return toast('Pas encore de trace : place la ZMT et le PTU, ou fais une mesure 📏');
  $('cutBox').classList.remove('hidden'); $('qCut').classList.add('on');
  $('cutTitle').textContent = c.mode === 'meas' ? 'Coupe le long de la mesure' : 'Coupe le long de la trace (début → PTU)';
  $('cutTools').classList.toggle('hidden', c.mode !== 'trace'); /* v0.73.1 (Henri) : « Proposer les sommets » aussi dans la coupe (le bandeau de l'étape est caché quand elle est ouverte) */
  $('cutInfo').textContent = 'Relevé du terrain…'; cutData = null; drawCut();
  const pts = await cutSample(c, 0, c.tot, 300);
  if ($('cutBox').classList.contains('hidden')) return;
  if (!pts) { $('cutInfo').textContent = 'Terrain impossible à relever (réseau ?).'; return; }
  c.full = pts; c.pts = pts; c.v0 = 0; c.v1 = c.tot; c.e0 = elev0(); c.cur = null; cutData = c; drawCut(); cutText(null);
}
/* 28/12/2026 : la coupe ouverte suit son tracé. Trace changée (↶, FL, PTU…) → relevé refait, même zoom ; plus de trace ou de mesure → coupe fermée
   (avant : l'ancien terrain sous la nouvelle trace, ou une erreur qui arrêtait le dessin). */
const cutSig = c => c.mode + JSON.stringify(c.line.map(q => [+q.lat.toFixed(6), +q.lng.toFixed(6), q.h == null ? 0 : Math.round(q.h)]));
let cutSyncT = 0;
function cutSync() { const c = cutData; if (!c || c.dragS) return; const n = cutPath(); if (!n || n.mode !== c.mode) { closeCut(); return; }
  if (cutSig(n) === cutSig(c)) return; clearTimeout(cutSyncT);
  cutSyncT = setTimeout(async () => { if (cutData !== c) return; const p = cutPath(); if (!p || p.mode !== c.mode) return cutSync(); if (cutSig(p) === cutSig(c)) return;
    const full = await cutSample(p, 0, p.tot, 300); if (cutData !== c) return; if (!full) return closeCut();
    const a = c.v0 / Math.max(1, c.tot), b = c.v1 / Math.max(1, c.tot), all = c.v1 - c.v0 >= c.tot - 1; p.full = full; p.pts = full; p.v0 = 0; p.v1 = p.tot; p.e0 = elev0(); p.cur = null; cutData = p;
    if (all) { drawCut(); cutText(null); } else cutView(a * p.tot, b * p.tot); cutSync(); }, 250); }
function closeCut() { $('cutBox').classList.add('hidden'); $('qCut').classList.remove('on'); cutData = null; setTimeout(resumePlacing, 0); }
/* v0.19.1 : zoom sur la coupe (pincement à deux doigts, pincement du trackpad, molette avec Ctrl, boutons － / ＋ / ⤢) ;
   la hauteur s'ajuste à la partie visible et le terrain est relevé finement pour cette partie */
let cutResT = 0;
function cutView(v0, v1) {
  const c = cutData; if (!c) return;
  const span = Math.max(Math.min(200, c.tot), Math.min(c.tot, v1 - v0)), mid = (v0 + v1) / 2;
  let a = mid - span / 2, b = mid + span / 2; if (a < 0) { b -= a; a = 0; } if (b > c.tot) { a -= b - c.tot; b = c.tot; } a = Math.max(0, a);
  c.v0 = a; c.v1 = b; c.cur = null; c.lock = false; c.pts = c.pts.filter(q => q.d >= a && q.d <= b);
  if (c.pts.length < 2) c.pts = [cutAt(c, a), cutAt(c, b)].map(q => Object.assign(q, { z: nearestZ(c, q.d) }));
  drawCut(); cutText(null);
  clearTimeout(cutResT); cutResT = setTimeout(async () => { const k = c.v0 + '|' + c.v1; const pts = await cutSample(c, c.v0, c.v1, 300); if (pts && cutData === c && k === c.v0 + '|' + c.v1) { c.pts = pts; drawCut(); } }, 180);
}
function nearestZ(c, d) { let best = c.full[0]; c.full.forEach(q => { if (Math.abs(q.d - d) < Math.abs(best.d - d)) best = q; }); return best.z; }
function cutZoomAt(f, dAt) { const c = cutData; if (!c) return; const s = (c.v1 - c.v0) / f; const r = (dAt - c.v0) / (c.v1 - c.v0); cutView(dAt - s * r, dAt - s * r + s); }
function cutGeom(so) { /* so = { w, h } : rendu hors écran (PDF, v0.91.6) */
  const cv = $('cutCv'), W = so ? so.w : cv.clientWidth, H = so ? so.h : cv.clientHeight, c = cutData, pad = { l: 46, r: 8, t: 10, b: 22 };
  let lo = Infinity, hi = -Infinity;
  c.pts.forEach(q => { const t = q.z - c.e0; lo = Math.min(lo, t); hi = Math.max(hi, t); if (q.h != null) { lo = Math.min(lo, q.h); hi = Math.max(hi, q.h); } });
  { const RL = c.mode === 'trace' ? relNow() : null; if (RL && RL.ok) RL.parts.forEach(P => { const d = P.top.s * c.tot / Math.max(1, RL.tot); if (d >= c.v0 - 1 && d <= c.v1 + 1) hi = Math.max(hi, P.top.z - c.e0 + 30); }); } /* v0.72.0 : le triangle orange du relief reste dans le cadre */
  { const r = c.mode === 'trace' && current.show.aip ? aipNow() : null; if (r && r.ok && r.cut && r.cut.length && isFinite(hi)) { const cap = hi + 3000; let z = hi; r.cut.forEach(q => q.cov.forEach(v => { [v.a, v.c].forEach(t => { if (t != null && isFinite(t) && t > z && t <= cap) z = t; }); })); hi = z; } } /* v0.87.0 : planchers et plafonds des zones visibles (3 000 m au plus au-dessus de la trace) */
  const zoomed = c.v1 - c.v0 < c.tot - 1, m = Math.max(20, (hi - lo) * 0.12);
  if (c.mode === 'meas' || zoomed) { lo -= m; hi += m; } else { lo = Math.min(lo, 0) - 50; hi += 200; }
  const sp = c.v1 - c.v0;
  return { W, H, pad, lo, hi, X: d => pad.l + (W - pad.l - pad.r) * (d - c.v0) / sp, D: x => c.v0 + (x - pad.l) / (W - pad.l - pad.r) * sp, Y: v => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo)) };
}
function niceStep(r, n) { const s = r / n, p10 = Math.pow(10, Math.floor(Math.log10(s))), m = s / p10; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p10; }
function drawCut(cvO, so) { /* v0.91.6 : cvO / so = canevas et taille hors écran (coupe de la page 2 du PDF) */
  const cv = cvO || $('cutCv'), dpr = so ? so.s : (window.devicePixelRatio || 1); cv.width = Math.round((so ? so.w : cv.clientWidth) * dpr); cv.height = Math.round((so ? so.h : cv.clientHeight) * dpr);
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  const c = cutData; $('cutReset').classList.toggle('hidden', !c || c.v1 - c.v0 >= c.tot - 1); if (!c || (c.mode === 'trace' && !(sol && sol.ok))) return;
  if (so) { g.fillStyle = '#141414'; g.fillRect(0, 0, so.w, so.h); }
  const G = cutGeom(so), { X, Y, W, H, pad } = G;
  g.font = '10px -apple-system,system-ui,sans-serif'; g.fillStyle = '#999'; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
  /* v0.94.11 (Henri, 25/12 : coupe de la mesure à Solenzara, « point le plus haut 105 m » alors que le graphe culminait vers 95 m) :
     le graphe est tracé en hauteur au-dessus du sol de la ZMT (c.e0) ; sur la trace c'est voulu (hauteurs de la trace), mais la coupe de
     la mesure parle d'altitudes → ses graduations sont maintenant en altitude, comme le texte et le curseur. */
  const sy = niceStep(G.hi - G.lo, 4), off = c.mode === 'trace' ? 0 : c.e0;
  for (let a = Math.ceil((G.lo + off) / sy) * sy; a <= G.hi + off; a += sy) { const y = Y(a - off); g.beginPath(); g.moveTo(pad.l, y); g.lineTo(W - pad.r, y); g.stroke(); g.textAlign = 'right'; g.fillText(fmtInt(Math.round(a) || 0) + ' m', pad.l - 4, y + 3); }
  /* v0.66.13 (Henri, coupe de 70 m sur iPhone : « 0,07 km » coupé à droite, étiquettes collées) : le pas grandit (1, 2, 5…) jusqu'à ce que les étiquettes tiennent
     côte à côte ; une étiquette qui déborderait d'un bord est calée sur ce bord */
  const spanKm = (c.v1 - c.v0) / 1000, lab = (v, d) => v.toFixed(d).replace('.', ',') + ' km', decOf = x => x < 0.1 ? 2 : x < 1 ? 1 : 0, nextNice = x => { const e = Math.pow(10, Math.floor(Math.log10(x) + 1e-9)), m = Math.round(x / e); return (m < 2 ? 2 : m < 5 ? 5 : 10) * e; };
  let sx = niceStep(spanKm, 5);
  for (let k = 0; k < 8; k++) { const n = Math.floor(spanKm / sx + 1e-9) + 1, w = g.measureText(lab(c.v1 / 1000, decOf(sx))).width + 12; if (n * w <= W - pad.l - pad.r + w / 2) break; sx = nextNice(sx); }
  const dec = decOf(sx);
  for (let v = Math.ceil(c.v0 / 1000 / sx) * sx; v <= c.v1 / 1000 + 1e-9; v += sx) { const t = lab(v, dec), x = X(v * 1000), hw = g.measureText(t).width / 2;
    g.textAlign = x + hw > W - 2 ? 'right' : x - hw < 2 ? 'left' : 'center'; g.fillText(t, g.textAlign === 'right' ? W - 2 : g.textAlign === 'left' ? 2 : x, H - 6); }
  g.textAlign = 'center';
  g.save(); g.beginPath(); g.rect(pad.l, 0, W - pad.l - pad.r, H - pad.b + 2); g.clip();
  /* terrain */
  g.beginPath(); g.moveTo(X(c.pts[0].d), Y(G.lo)); c.pts.forEach(q => g.lineTo(X(q.d), Y(q.z - c.e0))); g.lineTo(X(c.pts[c.pts.length - 1].d), Y(G.lo)); g.closePath();
  g.fillStyle = 'rgba(160,110,60,.55)'; g.fill(); g.strokeStyle = '#d9a066'; g.lineWidth = 1.5;
  g.beginPath(); c.pts.forEach((q, i) => { const x = X(q.d), y = Y(q.z - c.e0); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
  /* trace */
  if (c.mode === 'trace') {
    try { aipCut(g, G, c); } catch (e) { console.error(e); } /* v0.75.0 : tranches des zones à activer et parties hors zone, sous la trace */
    /* v0.72.0 (Henri) : marche d'escalier à chaque SAUT (trait plein, pas de pointillé) ; portions trop près du relief en orange, avec le
       terrain le plus haut du couloir (trait fin orange, choix de Claude : sinon on ne voit pas pourquoi la portion est en défaut, la coupe
       ne montrant que le terrain SOUS la trace), le triangle orange sur son point le plus haut et ce qui manque au pire endroit */
    const stepsD = []; { let dv = 0; c.line.forEach((v, i) => { if (i) dv += c.seg[i - 1]; if (v.saut === 2 && c.line[i + 1] && c.line[i + 1].saut === 1) stepsD.push({ d: dv, a: v.h, b: c.line[i + 1].h, dA: v.dA }); }); }
    const trPath = () => { g.beginPath(); c.pts.forEach((q, i) => { const x = X(q.d), y = Y(q.h); if (!i) { g.moveTo(x, y); return; } const p0 = c.pts[i - 1]; stepsD.forEach(sd => { if (sd.d > p0.d - 1e-6 && sd.d <= q.d + 1e-6) { g.lineTo(X(sd.d), Y(sd.a)); g.lineTo(X(sd.d), Y(sd.b)); } }); g.lineTo(x, y); }); };
    g.strokeStyle = '#ff3fb4'; g.lineWidth = 2.2; trPath(); g.stroke();
    const RL = relNow(), relK = RL && RL.ok && RL.parts.length ? c.tot / Math.max(1, RL.tot) : 0;
    if (relK) RL.parts.forEach(P => { const x0 = X(P.s0 * relK), x1 = X(P.s1 * relK);
      g.save(); g.beginPath(); g.rect(x0 - 2, pad.t, x1 - x0 + 4, H - pad.b - pad.t); g.clip(); g.strokeStyle = C_REL; g.lineWidth = 4; trPath(); g.stroke(); g.restore();
      g.strokeStyle = C_REL; g.lineWidth = 1.2; g.beginPath(); let first = true; RL.stn.forEach(q => { if (q.z == null || q.s < P.s0 - RL.step * 1.5 || q.s > P.s1 + RL.step * 1.5) return; const x = X(q.s * relK), y = Y(q.z - c.e0); if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y); }); g.stroke(); });
    /* v0.23.0 (Henri) : tous les points ronds de la trace (de 500 en 500) sur la coupe : roses, blancs s'ils portent un -MINI (orange si à revérifier) */
    const PB = probSet(); { let L0 = 0; const T = sol.trace; for (let i = 1; i < T.length; i++) L0 += map.distance(LL(T[i - 1]), LL(T[i])); /* v0.27.0 : zones délicates en bande violette */
      zdPairs().forEach(z => { const a = Calc.nearestOn(T, z.d).s * c.tot / Math.max(1, L0), b = Calc.nearestOn(T, z.f).s * c.tot / Math.max(1, L0), x0 = X(Math.min(a, b)), x1 = X(Math.max(a, b));
        const zc = sStale(z.d) || sStale(z.f) || PB.ids.has(z.d.zid) ? C_WARN : C_ZD; g.fillStyle = zc === C_ZD ? 'rgba(179,136,255,.18)' : 'rgba(255,140,0,.16)'; g.fillRect(x0, pad.t, x1 - x0, H - pad.b - pad.t); g.strokeStyle = zc; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x0, pad.t); g.lineTo(x0, H - pad.b); g.moveTo(x1, pad.t); g.lineTo(x1, H - pad.b); g.stroke(); g.setLineDash([]);
        g.font = 'bold 10px -apple-system,system-ui,sans-serif'; g.fillStyle = zc; g.textAlign = 'center'; g.fillText(pointLabel(z.d).replace('-DEB', ''), (x0 + x1) / 2, pad.t + 11); g.font = '10px -apple-system,system-ui,sans-serif'; }); }
    const MI = traceMini(); { let dv = 0; c.line.forEach((v, i) => { if (i) dv += c.seg[i - 1]; if (dv < c.v0 - 1 || dv > c.v1 + 1) return;
      g.fillStyle = MI[i] != null ? (MI.stale[i] || PB.ks.has(i) ? C_WARN : C_ZD) : '#ff3fb4'; g.strokeStyle = '#111'; g.lineWidth = 1.2; g.beginPath(); g.arc(X(dv), Y(v.h), MI[i] != null ? 4.5 : 3.2, 0, 7); g.fill(); g.stroke(); }); }
    /* v0.20.0 : sommets S et points de passage en blanc sur la trace, avec leur nom */
    let ouvBox = null; if (c.v0 < 1) { g.font = '10px -apple-system,system-ui,sans-serif'; const ot = `OUV ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))}`, x0 = X(0) + 3; ouvBox = { x0, x1: x0 + g.measureText(ot).width, y: Y(c.pts[0].h) - 4 }; }
    const cutMarks = [].concat(sol.trace.map((v, i) => MI[i] != null ? { q: v, t: String(Math.round(pha(v))) + miniTag(MI, i), below: false, warn: !!MI.stale[i] || PB.ks.has(i) } : null).filter(Boolean)); /* v0.21.0 : S sous la trace, points « -MINI » de la trace au-dessus */
    cutMarks.forEach(({ q, t, below, warn }) => { const isS = q.auto === 'S'; let d = cutDOf(q), h = Calc.nearestOn(sol.trace, q).h;
      if (d < c.v0 - 1 || d > c.v1 + 1) return; const x = X(d), y = Y(h);
      g.fillStyle = warn ? C_WARN : C_ZD; g.strokeStyle = '#111'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 4.5, 0, 7); /* v0.28.0 : sommets en violet */ g.fill(); g.stroke();
      g.font = 'bold 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)';
      /* v0.94.35 (capture d'Henri, 26/12) : un point d'alerte au tout début de la trace (8500-MINI5893) avait son nom coupé au bord gauche et posé sur « OUV 8 778 » →
         nom gardé dans la coupe, et passé sous le point s'il chevauche le texte OUV */
      const hw = g.measureText(t).width / 2, tx = Math.max(pad.l + hw + 2, Math.min(W - pad.r - hw - 2, x)); let ty = below ? y + 17 : y - 9;
      if (!below && ouvBox && tx - hw < ouvBox.x1 + 4 && tx + hw > ouvBox.x0 - 4 && ty > ouvBox.y - 22 && ty - 11 < ouvBox.y + 2) ty = y + 17;
      g.strokeText(t, tx, ty); g.fillText(t, tx, ty); g.font = '10px -apple-system,system-ui,sans-serif'; });
    /* v0.58.0 (Henri) : tous les autres points posés aussi (zones de posé OSO / INT / COURT / LONG, points libres), à l'endroit de la trace
       en face d'eux et à leur propre hauteur ; le début de la trace porte « OUV hauteur » comme sur la carte */
    { const boxes = []; g.font = 'bold 10px -apple-system,system-ui,sans-serif';
      isv().points.filter(q => q.kind === 'alt' || (q.kind === 'free' && q.auto !== 'S')).map(q => ({ q, d: cutDOf(q) })).sort((u, v) => u.d - v.d).forEach(({ q, d }) => {
        d = Math.max(0, Math.min(c.tot, d)); /* zone LONG : au-delà du PTU, dessinée au bout de la coupe avec une flèche */ if (d < c.v0 - 1 || d > c.v1 + 1) return; const j = cutNear(d), zt = c.pts[j] ? c.pts[j].z : c.e0, x = Math.max(pad.l + 6, Math.min(W - pad.r - 6, X(d))), y = Y((typeof q.elev === 'number' ? q.elev : zt) - c.e0), alt = q.kind === 'alt', col = alt ? '#ff2020' : (q.color || '#fff');
        if (alt) { g.fillStyle = '#fff'; g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fill(); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(x, y, 1.7, 0, 7); g.fill(); }
        else { g.fillStyle = col; g.strokeStyle = '#111'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath(); g.fill(); g.stroke(); }
        const t = (pointLabel(q) || (alt ? 'zone' : 'point')) + (alt && altPos(q).long ? ' →' : ''), w = g.measureText(t).width; let tx = Math.max(pad.l + w / 2 + 2, Math.min(W - pad.r - w / 2 - 2, x)), ty = y - 9;
        for (let k = 0; k < 8 && boxes.some(b => Math.abs(b.x - tx) < (b.w + w) / 2 + 4 && Math.abs(b.y - ty) < 11); k++) ty -= 11; /* noms voisins : empilés */
        boxes.push({ x: tx, y: ty, w }); g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(t, tx, ty); g.fillStyle = alt ? '#ff6b6b' : col; g.fillText(t, tx, ty); });
      g.font = '10px -apple-system,system-ui,sans-serif'; }
    if (relK) RL.parts.forEach(P => { g.font = 'bold 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'center';
      { const x = X(P.top.s * relK), y = Y(P.top.z - c.e0); g.fillStyle = C_REL; g.strokeStyle = '#111'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 8, y + 5); g.lineTo(x - 8, y + 5); g.closePath(); g.fill(); g.stroke(); }
      { const x = Math.max(pad.l + 40, Math.min(W - pad.r - 40, X(P.worst.s * relK))), y = Y(cutAt(c, P.worst.s * relK).h) - 10, t = `il manque ${fmtInt(P.miss)} m`; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(t, x, y); g.fillStyle = C_REL; g.fillText(t, x, y); }
      g.font = '10px -apple-system,system-ui,sans-serif'; });
    /* v0.74.0 (Henri) : sommet S = triangle violet sur le terrain, à son altitude (comme les écartés en gris), nom au-dessus ;
       pointillé vers son point d'alerte (MI.kOf : point éventuellement fusionné). Avant : rond sur la trace. */
    isv().points.filter(q => q.auto === 'S').forEach(q => { let d = cutDOf(q), z = cutSZ(q), t = pointLabel(q), warn = sStale(q) || PB.ids.has(q.id);
      if (c.dragS && c.dragS.S === q) { const j = cutNear(c.dragS.d); d = c.dragS.d; warn = false; if (c.pts[j]) { z = c.pts[j].z - c.e0; const a = Math.round(altiAt(c.pts[j], z)); t = `S-${a >= 0 ? 'P' : 'N'}${Math.abs(a)}`; } }
      if (d < c.v0 - 1 || d > c.v1 + 1) return; const x = X(d), y = Y(z), col = warn ? C_WARN : C_ZD, k = MI.kOf.get(q.id);
      if (k != null && sol.trace[k] && !(c.dragS && c.dragS.S === q)) { const v = sol.trace[k]; g.save(); g.strokeStyle = col; g.globalAlpha = .7; g.lineWidth = 1.2; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(X(cutDOf(v)), Y(Calc.nearestOn(sol.trace, v).h)); g.lineTo(x, y - 9); g.stroke(); g.restore(); }
      g.fillStyle = col; g.strokeStyle = '#111'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x + 8.5, y + 5); g.lineTo(x - 8.5, y + 5); g.closePath(); g.fill(); g.stroke();
      g.font = 'bold 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.8)'; const hw = g.measureText(t).width / 2, tx = Math.max(pad.l + hw + 2, Math.min(W - pad.r - hw - 2, x)), ty = Math.max(pad.t + 11, y - 15); g.strokeText(t, tx, ty); g.fillStyle = col; g.fillText(t, tx, ty); g.font = '10px -apple-system,system-ui,sans-serif'; });
    sumRejNow().forEach(q => { const d = cutDOf(q); if (d < c.v0 - 1 || d > c.v1 + 1) return; const x = X(d), y = Y(q.z - c.e0); /* v0.73.0 : sommets écartés, en gris */
      g.fillStyle = '#9a9a9a'; g.strokeStyle = '#111'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 7, y + 4); g.lineTo(x - 7, y + 4); g.closePath(); g.fill(); g.stroke(); }); /* v0.73.2 (Henri) : plus d'étiquette sous les écartés, la raison n'intéresse pas */
    stepsD.forEach(sd => { if (sd.d < c.v0 - 1 || sd.d > c.v1 + 1) return; const x = Math.max(pad.l + 34, Math.min(W - pad.r - 34, X(sd.d))), y = Y(sd.a) - 9, t = `MARCHE-${Math.round(sd.dA)}`; g.font = 'bold 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(t, x, y); g.fillStyle = '#ff3fb4'; g.fillText(t, x, y); g.font = '10px -apple-system,system-ui,sans-serif'; });
    g.fillStyle = '#ff3fb4'; if (c.v0 < 1) { g.textAlign = 'left'; g.fillText(`OUV ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))}`, X(0) + 3, Y(c.pts[0].h) - 4); } if (c.v1 > c.tot - 1) { g.textAlign = 'right'; g.fillText('PTU', X(c.tot) - 3, Y(c.pts[c.pts.length - 1].h) - 4); } }
  /* curseur */
  cutPin(c.lock && c.cur != null && c.pts[c.cur] ? X(c.pts[c.cur].d) : null);
  if (c.cur != null && c.pts[c.cur]) { const q = c.pts[c.cur], x = X(q.d); g.strokeStyle = '#fff'; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x, pad.t); g.lineTo(x, H - pad.b); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, Y(q.z - c.e0), 3.5, 0, 7); g.fill(); if (q.h != null) { g.fillStyle = '#ff3fb4'; g.beginPath(); g.arc(x, Y(q.h), 4, 0, 7); g.fill(); } }
  g.restore();
}
/* v0.19.2 (Henri) : doigt levé → bouton punaise blanche en haut du pointillé ; un appui dessus montre l'endroit sur la carte */
function cutPin(x) {
  const b = $('cutPin'), s = $('cutAddS'), cv = $('cutCv'); if (x == null) { b.classList.add('hidden'); s.classList.add('hidden'); return; }
  b.classList.remove('hidden'); b.style.left = `${Math.round(cv.offsetLeft + x - b.offsetWidth / 2)}px`; b.style.top = `${Math.round(cv.offsetTop - 2)}px`;
  /* v0.23.0 (Henri) : bouton « +S » sous la punaise : ajoute un sommet S à cet endroit de la trace, sans quitter la coupe */
  s.classList.toggle('hidden', !cutData || cutData.mode !== 'trace');
  s.style.left = `${Math.round(cv.offsetLeft + x - s.offsetWidth / 2)}px`; s.style.top = `${Math.round(cv.offsetTop + 38)}px`;
}
function cutAddS() { const c = cutData; if (!c || c.mode !== 'trace' || c.cur == null || !c.pts[c.cur]) return; const q = c.pts[c.cur];
  addSummit({ lat: q.lat, lng: q.lng, z: q.z }); }
function cutGo() { const c = cutData; if (!c || c.cur == null || !c.pts[c.cur]) return; const q = c.pts[c.cur]; closeCut(); setTempPt(q); map.setView(LL(q), Math.max(map.getZoom(), 14)); }
function cutText(i) {
  const c = cutData; if (!c) return;
  if (i == null || !c.pts[i]) { /* résumé sur toute la coupe : plus faible hauteur au-dessus du terrain (trace) ou point le plus haut (mesure) */
    if (c.mode === 'trace') { let m = null; c.full.forEach(q => { const v = q.h + c.e0 - q.z; if (!m || v < m.v) m = { v, d: q.d }; });
      $('cutInfo').innerHTML = `Hauteur mini au-dessus du terrain : <b>${fmtInt(m.v)} m</b> à ${fmtKm(m.d)} du début de la trace. Doigt sur la coupe pour lire ; doigt levé, la punaise en haut du trait montre l'endroit sur la carte ; pincer pour zoomer.`; }
    else { let m = null; c.full.forEach(q => { if (!m || q.z > m.z) m = q; }); $('cutInfo').innerHTML = `Point le plus haut : <b>${fmtInt(m.z)} m</b> d'altitude à ${fmtDist(m.d)} du 1er point. Doigt sur la coupe, puis la punaise en haut du trait pour voir l'endroit sur la carte ; pincer pour zoomer.`; }
    return;
  }
  const q = c.pts[i];
  $('cutInfo').innerHTML = c.mode === 'trace'
    ? `À ${fmtKm(q.d)} du début de la trace : <b>hauteur terrain ${fmtInt(q.h + c.e0 - q.z)} m</b> · lecture Alpha ${fmtInt(q.ha != null ? q.ha : altiAt(q, q.h))} m · altitude terrain ${fmtInt(q.z)} m` /* v0.19.3 (Henri) : hauteur alti = lue à l'altimètre calé sur le sol de la ZMT */
    : `À ${fmtDist(q.d)} du 1er point : terrain <b>${fmtInt(q.z)} m</b> d'altitude (${fmtInt(q.z - c.e0)} m par rapport à la ZMT)`;
}
/* v0.23.0 (Henri) : déplacer un sommet S le long de la coupe (le prendre, glisser, relâcher = nouvelle place) */
function cutDOf(q) { const c = cutData, T = sol.trace; let L0 = 0; for (let i = 1; i < T.length; i++) L0 += map.distance(LL(T[i - 1]), LL(T[i])); return Calc.nearestOn(T, q).s * c.tot / Math.max(1, L0); }
function cutNear(d) { const c = cutData; let bi = 0; c.pts.forEach((q, i) => { if (Math.abs(q.d - d) < Math.abs(c.pts[bi].d - d)) bi = i; }); return bi; }
/* v0.74.0 : hauteur (au-dessus du sol de la ZMT) où le sommet S est dessiné sur la coupe : son altitude, sinon le terrain sous la trace */
function cutSZ(S) { const c = cutData; if (typeof S.elev === 'number') return S.elev - c.e0; const q = c.pts[cutNear(cutDOf(S))]; return q ? q.z - c.e0 : 0; }
function cutHitS(clientX, clientY) {
  const c = cutData; if (!c || c.mode !== 'trace' || !sol || !sol.ok) return null;
  const r = $('cutCv').getBoundingClientRect(), G = cutGeom(), x = clientX - r.left, y = clientY - r.top; let best = null, bd = 20;
  isv().points.forEach(S => { if (S.auto !== 'S') return; const d = cutDOf(S), dd = Math.hypot(G.X(d) - x, G.Y(cutSZ(S)) - y); /* v0.74.0 : le S est sur le terrain */ if (dd < bd) { bd = dd; best = { S, d }; } });
  return best;
}
/* v0.66.21 (Henri) : toucher un point d'alerte (-MINI) sur la coupe = même fenêtre que sur la carte (Reculer / Avancer d'un point).
   Point ou son nom (au-dessus) ; seulement un appui bref sans glisser, sinon c'est le curseur. */
function cutHitMini(clientX, clientY) {
  const c = cutData; if (!c || c.mode !== 'trace' || !sol || !sol.ok || !c.line) return null;
  const r = $('cutCv').getBoundingClientRect(), G = cutGeom(), x = clientX - r.left, y = clientY - r.top, MI = traceMini(); let best = null, bd = 26, dv = 0;
  c.line.forEach((v, i) => { if (i) dv += c.seg[i - 1]; if (MI[i] == null || dv < c.v0 - 1 || dv > c.v1 + 1) return; const X = G.X(dv), Y = G.Y(v.h);
    const dd = Math.abs(x - X) < 70 && y > Y - 24 && y < Y + 4 ? Math.min(Math.hypot(X - x, Y - y), 12) : Math.hypot(X - x, Y - y); if (dd < bd) { bd = dd; best = i; } });
  return best;
}
function cutIndex(clientX) { const c = cutData; if (!c) return null; const r = $('cutCv').getBoundingClientRect(), G = cutGeom(), d = G.D(clientX - r.left);
  let bi = 0; c.pts.forEach((q, i) => { if (Math.abs(q.d - d) < Math.abs(c.pts[bi].d - d)) bi = i; }); return bi; }
(function () {
  const cv = $('cutCv'), ptr = new Map(); let down = null, pinch = null;
  const dAt = clientX => { const r = cv.getBoundingClientRect(); return cutGeom().D(clientX - r.left); };
  /* v0.66.19 (Henri) : deux doigts = zoomer (écarter / pincer) ET se déplacer (glisser) ; un doigt = curseur avec la punaise.
     Écart mesuré en horizontal mais jamais sous 40 px (doigts l'un au-dessus de l'autre : avant, le zoom s'emballait).
     Doublé par les événements touch (Safari iPhone : si les pointer events d'un 2e doigt n'arrivent pas, ou sont annulés) et
     gesturestart bloqué (sinon Safari zoome la page). Les deux chemins partent du même état de départ : sans effet s'ils jouent tous les deux. */
  const pinchStart = (x1, x2) => { if (!cutData) return; pinch = { dist: Math.max(40, Math.abs(x1 - x2)), mid: (x1 + x2) / 2, v0: cutData.v0, v1: cutData.v1 }; down = null; cutData.dragS = null; };
  const pinchMove = (x1, x2) => { if (!pinch || !cutData) return; const dist = Math.max(40, Math.abs(x1 - x2)), mid = (x1 + x2) / 2, r = cv.getBoundingClientRect(), G = cutGeom(), w = G.W - G.pad.l - G.pad.r;
    const span = (pinch.v1 - pinch.v0) * pinch.dist / dist, fr = (pinch.mid - r.left - G.pad.l) / w, dMid = pinch.v0 + fr * (pinch.v1 - pinch.v0);
    const fr2 = (mid - r.left - G.pad.l) / w, a = dMid - fr2 * span; cutView(a, a + span); };
  cv.addEventListener('touchstart', e => { if (e.touches.length === 2) { e.preventDefault(); if (!pinch) pinchStart(e.touches[0].clientX, e.touches[1].clientX); } }, { passive: false });
  cv.addEventListener('touchmove', e => { if (e.touches.length >= 2) { e.preventDefault(); if (!pinch) pinchStart(e.touches[0].clientX, e.touches[1].clientX); else pinchMove(e.touches[0].clientX, e.touches[1].clientX); } else if (pinch) e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchend', e => { if (e.touches.length < 2 && pinch) { pinch = null; down = null; ptr.clear(); } });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => cv.addEventListener(t, e => e.preventDefault()));
  cv.addEventListener('pointerdown', e => {
    if (!cutData) return; ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    if (ptr.size === 2) { const [p1, p2] = [...ptr.values()]; pinchStart(p1.x, p2.x); return; }
    const hit = cutHitS(e.clientX, e.clientY); if (hit) { cutData.dragS = Object.assign(hit, { x0: e.clientX, t0: Date.now() }); /* v0.73.0 : appui bref = proposer de le supprimer */ down = null; cutData.lock = false; cutData.cur = cutNear(hit.d); drawCut(); cutText(cutData.cur); return; }
    const mi = cutHitMini(e.clientX, e.clientY), rj = mi == null ? cutHitRej(e.clientX, e.clientY) : null, zl = mi == null && rj == null ? cutHitLab(e.clientX, e.clientY) : null; down = { x: e.clientX, y: e.clientY, t: Date.now(), mi, rj, zl }; cutData.lock = false; const i = cutIndex(e.clientX); if (i != null) { cutData.cur = i; drawCut(); cutText(i); }
  });
  cv.addEventListener('pointermove', e => {
    if (!cutData) return; if (ptr.has(e.pointerId)) ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptr.size >= 2) { const [p1, p2] = [...ptr.values()]; pinchMove(p1.x, p2.x); return; }
    if (cutData.dragS) { const d = Math.max(0, Math.min(cutData.tot, dAt(e.clientX))); cutData.dragS.d = d; cutData.cur = cutNear(d); drawCut(); cutText(cutData.cur); return; }
    if (!down && (e.pointerType !== 'mouse' || cutData.lock)) return; const i = cutIndex(e.clientX); if (i != null && i !== cutData.cur) { cutData.cur = i; drawCut(); cutText(i); }
  });
  const end = e => {
    ptr.delete(e.pointerId);
    if (cutData && cutData.dragS && Math.abs(e.clientX - cutData.dragS.x0) < 8 && Date.now() - cutData.dragS.t0 < 700) { const S = cutData.dragS.S; cutData.dragS = null; cutData.lock = true; drawCut(); sumTap(S); return; }
    if (cutData && cutData.dragS) { const { S, d } = cutData.dragS, q = cutData.pts[cutNear(d)]; cutData.dragS = null; /* relâché : nouvelle place du sommet, sur la trace, altitude du terrain de la coupe ; compte comme revérifié */
      if (q) placeSummit(S, { lat: q.lat, lng: q.lng, z: q.z });
      cutData.lock = true; drawCut(); cutText(cutData.cur); return; }
    if (pinch) { if (ptr.size < 2) pinch = null; down = null; return; }
    const d0 = down; down = null; if (!d0 || !cutData) return;
    if (d0.rj && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 10 && Date.now() - d0.t < 700) { cutData.lock = true; drawCut(); sumRejTap(d0.rj); return; }
    if (d0.zl && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 10 && Date.now() - d0.t < 700) { cutData.lock = true; cutZoneTap(d0.zl); return; } /* v0.87.0 */
    if (d0.mi != null && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 10 && Date.now() - d0.t < 700) { cutData.lock = true; drawCut(); miniBack(d0.mi).then(() => { if (cutData) drawCut(); }); return; }
    cutData.lock = true; drawCut(); /* doigt levé (ou clic) : le curseur reste là, avec la punaise pour aller sur la carte */
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  /* trackpad du Mac (pincement = molette avec Ctrl) et molette : zoom ; défilement horizontal : déplacement */
  cv.addEventListener('wheel', e => {
    if (!cutData) return; e.preventDefault();
    if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.5 && e.deltaMode === 1) { cutZoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.2)), dAt(e.clientX)); return; }
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const s = (cutData.v1 - cutData.v0) * e.deltaX / 400; cutView(cutData.v0 + s, cutData.v1 + s); }
    else cutZoomAt(Math.exp(-e.deltaY * 0.004), dAt(e.clientX));
  }, { passive: false });
  window.addEventListener('resize', () => { if (cutData) drawCut(); });
})();
$('qCut').addEventListener('click', () => { if (!$('cutBox').classList.contains('hidden')) closeCut(); else openCut(); });
$('cutClose').addEventListener('click', closeCut);
$('cutPin').addEventListener('click', cutGo);
$('cutAddS').addEventListener('click', cutAddS);
$('cutIn').addEventListener('click', () => { const c = cutData; if (c) cutZoomAt(2, (c.v0 + c.v1) / 2); });
$('cutOut').addEventListener('click', () => { const c = cutData; if (c) cutZoomAt(0.5, (c.v0 + c.v1) / 2); });
$('cutReset').addEventListener('click', () => { const c = cutData; if (c) { c.pts = c.full; cutView(0, c.tot); } });
// ---------- Onglet Altimétrie ----------
/* Zone de sécurité (v0.3.0, demande d'Henri) : le para n'est pas à la verticale du vecteur quand son système de sécurité
   déclenche, il a dérivé sous RSE. La zone est donc le rectangle autour du vecteur (marges avant / après et de côté) ET tout ce
   que ce rectangle balaie quand on le fait glisser le long de la dérive d'un para qui chute sans ouvrir, du largage jusqu'à
   1013,25 hPa (plancher fixe : pas besoin de connaître le point haut pour trouver le point haut). Vent prévu, sans marge. */
const SEC_HPA = 1013.25, secMem = { k: null, v: null };
function secPath() { /* dérive (m, repère local du milieu du vecteur) d'un para qui chute sans ouvrir jusqu'à 1013,25 hPa */
  if (!sol || !sol.ok) return [{ z: 0, x: 0, y: 0 }];
  const g = sol.vec.green, r = sol.vec.red, mid = { lat: (g.lat + r.lat) / 2, lng: (g.lng + r.lng) / 2 };
  const k = [solKey, mid.lat.toFixed(4), mid.lng.toFixed(4), Math.round(sol.altRel), Math.round(sol.tas), prm.vff, Math.round(sol.acHeading * 10)].join('|');
  if (secMem.k === k) return secMem.v;
  const drop = sol.altRel - Calc.zOfP(F, mid.lat, mid.lng, SEC_HPA), vff = Math.max(10, +prm.vff || 50); let v = [{ z: 0, x: 0, y: 0 }];
  if (drop > 1) { const kff = Calc.ffK(F, mid, sol.altRel); v = Calc.rsePath(F, mid, sol.altRel, Calc.fall(Calc.tFallFor(drop, sol.tas, vff, 0, 1, true, kff), sol.tas, vff, 0, 1, kff), sol.acHeading); }
  secMem.k = k; secMem.v = v; return v;
}
function altiKey() {
  if (!sol || !sol.ok) return ''; const I = isv(), r = p => p.lat.toFixed(4) + ',' + p.lng.toFixed(4), P = secPath(), q = p => Math.round(p.x / 20) + ',' + Math.round(p.y / 20);
  return [r(sol.vec.green), r(sol.vec.red), I.secLong, I.secLat, q(P[P.length >> 1]), q(P[P.length - 1])].join('|');
}
/* Points de la zone de sécurité (grille au pas donné), dans le repère du vecteur : s le long (0 = vert), w en travers */
function secGrid(step) {
  const I = isv(), a = Calc.unit(sol.vec.heading), r = { x: a.y, y: -a.x }, L = sol.vec.length, sl = Math.max(0, +I.secLong || 0), sw = Math.max(0, +I.secLat || 0);
  const raw = secPath().map(p => ({ s: p.x * a.x + p.y * a.y, w: p.x * r.x + p.y * r.y })), path = [raw[0]];
  for (let k = 1; k < raw.length; k++) { /* chemin resserré : jamais plus d'un demi-pas entre deux positions du rectangle */
    const A = path[path.length - 1], B = raw[k], d = Math.hypot(B.s - A.s, B.w - A.w), n = Math.ceil(d / (step / 2));
    if (d < step / 2 && k < raw.length - 1) continue;
    for (let m = 1; m <= Math.max(1, n); m++) path.push({ s: A.s + (B.s - A.s) * m / Math.max(1, n), w: A.w + (B.w - A.w) * m / Math.max(1, n) });
  }
  let s0 = 0, s1 = 0, w0 = 0, w1 = 0; path.forEach(p => { s0 = Math.min(s0, p.s); s1 = Math.max(s1, p.s); w0 = Math.min(w0, p.w); w1 = Math.max(w1, p.w); });
  const pts = [], e = 1;
  for (let s = s0 - sl; s <= s1 + L + sl + e; s += step) for (let w = w0 - sw; w <= w1 + sw + e; w += step)
    if (path.some(p => s - p.s >= -sl - e && s - p.s <= L + sl + e && Math.abs(w - p.w) <= sw + e)) pts.push({ s, w });
  return { pts, a, r, drift: Math.hypot(raw[raw.length - 1].s, raw[raw.length - 1].w) };
}
const SEC_MAX_PTS = 1600;
let altiT = 0, altiBusy = false;
function scheduleAlti() { clearTimeout(altiT); altiT = setTimeout(() => computeAlti(false), 2500); }
async function computeAlti(manual) {
  const I = isv(); if (!sol || !sol.ok) return; const key = altiKey();
  if (!manual && I.alti && I.alti.key === key) return;
  if (altiBusy) { if (!manual) scheduleAlti(); return; } altiBusy = true;
  try {
    let step = 100, g = secGrid(step); while (g.pts.length > SEC_MAX_PTS && step < 400) { step += 20; g = secGrid(step); }
    const o = sol.vec.green, pts = g.pts.map(p => Calc.fromLocal(o, { x: g.a.x * p.s + g.r.x * p.w, y: g.a.y * p.s + g.r.y * p.w }));
    let el; I.altiErr = false;
    try { el = await elevTiles(pts); }
    catch (e1) { /* secours : Open-Meteo, avec au plus 400 points (limite d'appels) */
      const k = Math.ceil(pts.length / 400), sub = pts.filter((_, i) => i % k === 0); const e2 = await fetchElev(sub); el = pts.map(() => null); sub.forEach((q, i) => { el[i * k] = e2[i]; });
    }
    let best = -1;
    el.forEach((e, i) => { if (typeof e === 'number' && (best < 0 || e > el[best])) best = i; });
    const miss = el.filter(e => typeof e !== 'number' || isNaN(e)).length; /* v0.64.0 : points de la zone de recherche sans altitude (carte importée qui ne couvre pas tout) */
    if (best < 0 && miss) { I.altiErr = true; if (manual) toast('Aucune altitude pour la zone de recherche du point haut : la carte des altitudes ne la couvre pas'); }
    if (best >= 0 && isv() === I) { I.alti = { key, max: { lat: pts[best].lat, lng: pts[best].lng, elev: Math.round(el[best]) }, n: pts.length, miss: Math.round(100 * miss / pts.length), step, drift: Math.round(g.drift), t: Date.now() }; persist(); redraw(); if (lastTab === 'alti') renderAlti(); if (lastTab === 'brief' && !$('sheet').classList.contains('hidden')) renderBrief(); }
  } catch (e) { I.altiErr = true; if (manual) toast('Altitudes impossibles à télécharger (réseau ?)'); }
  finally { altiBusy = false; altiState(); }
}
function altiVals() { // valeurs d'altimétrie, ou null si le point haut n'est pas à jour
  const I = isv(); if (!sol || !sol.ok) return null;
  const ref = zmtOf(I) || I.ptu, alpha = Calc.pOfZ(F, ref.lat, ref.lng, sol.elev0) /* v0.10.0 : ALPHA au sol de la ZMT */, o = { alpha: Math.round(alpha), elevPtu: sol.elev0 };
  if (I.alti && I.alti.max && I.alti.key === altiKey()) { const m = I.alti.max; o.max = m; const pO = Calc.pOfZ(F, m.lat, m.lng, m.elev); o.oso = Math.round(pO); o.hRel = Calc.altInd(F, m, sol.altRel, pO); /* v0.69.0 : lecture de l'OSO calé sur le QFE du point O */ }
  return o;
}
// Ouverture basse : pour chaque para, point d'ouverture terminée s'il chutait jusqu'à LOW_FT au-dessus du point haut
// au lieu d'ouvrir comme prévu (projection + vent de chaque tranche, depuis son point de largage). Points GRIS depuis la v0.5.9 (jaunes avant), sans nom.
const lowFt = () => { const v = +prm.osoFt; return isFinite(v) && v >= 0 ? v : 1900; }, lowMem = { k: null, v: null }; /* v0.30.0 : plus de 1 900 ft en dur */
/* v0.45.0 (Henri) : la hauteur de déclenchement est celle de CHAQUE para (para.osoFt, 1 900 ft par défaut) : sur un même passage,
   les points d'ouverture OSO peuvent donc être décalés les uns des autres. */
function paraOso(p) { const v = p == null || p.osoFt === '' || p.osoFt == null ? NaN : +p.osoFt; return isFinite(v) && v >= 0 ? v : lowFt(); }
/* v0.69.0 (Henri, 09/12) : l'OSO (ouvreur de sécurité opérationnelle) est calé sur le QFE du point O (point haut de la zone de sécurité) :
   il déclenche quand SA lecture (pression convertie en atmosphère standard) vaut la hauteur réglée, pas à cette hauteur vraie au-dessus
   du point O. Air froid → déclenchement plus bas en vrai. Altitude vraie (m mer) du déclenchement, au-dessus du point O : */
function osoTrigZ(av, ft) { const m = av.max; return Calc.altTrue(F, m, ft * 0.3048, Calc.pOfZ(F, m.lat, m.lng, m.elev)); }
function lowPoints() {
  const av = altiVals(); if (!av || !av.max || !sol || !sol.ok) return null;
  const I = isv(), fts = sol.vec.exits.map(e => paraOso(I.team[e.i]));
  const k = solKey + '|' + altiKey() + '|' + av.max.elev + '|' + fts.join(','); if (lowMem.k === k) return lowMem.v;
  const vff = Math.max(10, +prm.vff || 50), ol = Math.max(0, openLossNow()), kff = Calc.ffK(F, I.ptu, sol.altRel), byFt = {};
  let v = sol.vec.exits.map((e, n) => { const ft = fts[n];
    if (!(ft in byFt)) { const drop = sol.altRel - osoTrigZ(av, ft); byFt[ft] = drop > ol + 1 ? Calc.fall(Calc.tFallFor(drop, sol.tas, vff, ol, vzRefNow(), true, kff), sol.tas, vff, ol, vzRefNow(), kff) : null; }
    return byFt[ft] ? Calc.fromLocal(e, Calc.rseDrift(F, e, sol.altRel, byFt[ft], sol.acHeading)) : null; });
  if (v.some(q => !q)) v = null; /* largage sous la hauteur de déclenchement d'un para : pas de points (comme avant) */
  lowMem.k = k; lowMem.v = v; return v;
}
/* Arrivée au sol (v0.5.8, demande d'Henri ; points JAUNES depuis la v0.5.9) : depuis chaque point d'ouverture automatique
   (points GRIS : voile ouverte à 1 900 ft au-dessus du point haut),
   dérive sous voile jusqu'à la hauteur du point haut (même « sol » pour tout le monde) : vent seul, sans vitesse propre
   horizontale de la voile ; descente à la Vz de la voile du para (corrigée de la densité de l'air et de sa MTE). */
const C_GREY = '#9a9a9a', greyMem = { k: null, v: null };
function greyPoints() {
  const low = lowPoints(), av = altiVals(); if (!low || !av || !av.max) return null;
  const k = lowMem.k; if (greyMem.k === k) return greyMem.v;
  const I = isv(), z1 = av.max.elev, STEP = 50;
  const v = low.map((p0, n) => {
    const ex = sol.vec.exits[n], para = I.team[ex ? ex.i : 0] || I.team[0], z0 = osoTrigZ(av, paraOso(para)), can = prm.canopies.find(c => c.id === para.canopy) || prm.canopies[0];
    const mk = Math.sqrt((+para.mte > 0 ? +para.mte : MTE_DEF) / Calc.MTE_REF); let p = p0;
    for (let z = z0; z > z1 + 1e-6;) {
      const z2 = Math.max(z1, z - STEP), zm = (z + z2) / 2, w = Calc.windAt(F, p.lat, p.lng, zm), dt = (z - z2) / (Calc.canRef(can).vz * mk * Calc.kRho(F, p.lat, p.lng, zm));
      p = Calc.fromLocal(p, { x: w.u * dt, y: w.v * dt }); z = z2;
    }
    return p;
  });
  greyMem.k = k; greyMem.v = v; return v;
}
function renderAlti() {
  if (!$('altiTable')) return; /* v0.13.0 : tableau retiré (valeurs dans le Briefing) */
  const tb = $('altiTable').querySelector('tbody'), v = altiVals(); tb.innerHTML = '';
  if (!v) { tb.innerHTML = '<tr><td class="mut">Pas encore de vecteur.</td></tr>'; return; }
  const rows = [];
  rows.push(['Point le plus haut de la zone de recherche', v.max ? `${fmtInt(v.max.elev)} m` : 'calcul en cours…']);
  rows.push(['OSO', v.max ? `${v.oso} hPa` : '…', true]);
  rows.push(['ALPHA', `${v.alpha} hPa`, true]);
  rows.push(['Hauteur de largage', v.max ? `${fmtInt(v.hRel)} m` : '…', true]);
  { const I = isv(); if (v.max && I.alti && I.alti.drift != null) rows.push(['Zone de recherche du point haut', `vecteur et ses marges, prolongés de ${fmtInt(I.alti.drift)} m le long de la dérive sous RSE`]); }
  rows.push(['Sol de la ZMT (0 de l\'Alpha)', `${fmtInt(v.elevPtu)} m`]);
  if (!F) rows.push(['', '<b class="warn">Sans prévision : pressions en atmosphère standard</b>']);
  rows.forEach(([k, val, hi]) => { const tr = document.createElement('tr'); if (hi) tr.className = 'hi'; tr.innerHTML = `<td>${k}</td><td>${val}</td>`; tb.append(tr); });
}
onNum('a_long', v => { isv().secLong = Math.round(v); scheduleAlti(); }, 0, 20000);
onNum('a_lat', v => { isv().secLat = Math.round(v); scheduleAlti(); }, 0, 10000);
$('btnAlti').addEventListener('click', () => computeAlti(true));
/* v0.5.4 : iOS met l'appli en pause quand on passe sur une autre appli ou l'écran d'accueil (rien ne tourne en
   arrière-plan pour une appli web). Si le calcul du point haut a été coupé, il repart tout seul au retour dans l'appli,
   ou quand le réseau revient. */
function altiResume() { if (document.visibilityState !== 'visible' || !sol || !sol.ok) return; const I = isv(); if (!(I.alti && I.alti.key === altiKey())) { clearTimeout(altiT); altiT = setTimeout(() => computeAlti(false), 400); } }
document.addEventListener('visibilitychange', altiResume);
window.addEventListener('online', altiResume);
window.addEventListener('pageshow', altiResume);

// ---------- Onglet Paramètres : parachutes et calcul ----------
function renderCans() { /* v0.63.0 (Henri, 02/12) : une fiche par voile (modèle, surface, performances moyennes, historique des mesures) */
  const ul = $('canList'); if (ul.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  ul.innerHTML = ''; canDeriveAll();
  prm.canopies.forEach(c => {
    const P = Can.perf(c, prm.canopies), li = document.createElement('li'); li.className = 'can';
    const pf = P.vz && P.fin ? `Vx ${fmt1(P.vx)} m/s · Vz ${fmtQ(P.vz)} m/s · finesse ${fmtQ(P.fin)}` : `<span class="warn">incomplètes : il manque ${P.vz ? '' : 'une Vz'}${!P.vz && !P.fin ? ' et ' : ''}${P.fin ? '' : 'une finesse'}</span>`;
    const pl = P.loss != null ? `perte à l'ouverture ${fmtInt(P.loss)} m` : `perte à l'ouverture : valeur générale (${fmtInt(+prm.openLoss || 100)} m)`;
    const others = P.pool > 1 ? ` — moyenne de ${P.n} mesure${P.n > 1 ? 's' : ''} du modèle « ${esc(P.model)} » (toutes tailles, ramenées à ${fmtInt(+c.surf || 0)} ft²)` : ` — ${P.n} mesure${P.n > 1 ? 's' : ''}`;
    li.innerHTML = `<div class="ch"><input class="cn" value="${esc(c.name)}" placeholder="Nom"><button class="cdel" title="Supprimer la voile">🗑</button></div>
      <div class="grid2"><div><label>Modèle</label><input class="cmod" value="${esc(c.model || '')}"></div><div><label>Surface (ft²)</label><input class="csurf" inputmode="numeric" value="${+c.surf > 0 ? fmtInt(+c.surf) : ''}"></div></div>
      <div class="grid2"><div><label>Ouvreur de sécurité par défaut (ft)</label><input class="coso" inputmode="numeric" value="${fmtInt(canOso(c.id))}"></div><div></div></div>
      <div class="cperf">À 1 000 m et 150 kg : ${pf}, ${pl}${others}.</div>
      <div class="csub">Mesures de cette voile</div><ul class="cmes"></ul>
      <div class="grid2"><button class="cimp">⬇︎ Importer des traces</button><button class="cman">✏️ Mesure à la main</button></div>`;
    const ml = li.querySelector('.cmes');
    if (!c.mes.length) ml.innerHTML = '<li class="mut">Aucune mesure sur cette taille' + (P.n ? ' : performances déduites des autres tailles du modèle' : '') + '.</li>';
    c.mes.forEach(m => { const v = Can.mesVz(m), l = Can.mesLoss(m), x = document.createElement('li');
      x.innerHTML = `<span>${m.date ? m.date.split('-').reverse().join('/') + ' · ' : ''}${esc(m.label || 'Mesure')} · ${fmtInt(+m.mte)} kg${v ? ' · Vz ' + fmtQ(+v.toFixed(2)) : ''}${+m.fin > 0 ? ' · finesse ' + fmtQ(+m.fin) : ''}${l != null ? ' · ouverture ' + fmtInt(l) + ' m' : ''}</span><button title="Modifier">✏️</button>`;
      x.querySelector('button').addEventListener('click', () => mesEdit(c, m)); ml.append(x); });
    li.querySelector('.cn').addEventListener('change', e => { c.name = e.target.value.trim() || c.name; saveProfile(); changed(); renderCans(); });
    li.querySelector('.cmod').addEventListener('change', e => { c.model = e.target.value.trim(); saveProfile(); canDeriveAll(); changed(); renderCans(); });
    li.querySelector('.csurf').addEventListener('change', e => { const v = numIn(e.target); if (e.target.value.trim() !== '' && !(v >= 50 && v <= 2000)) { toast('Surface refusée (50 à 2 000 ft²)'); e.target.value = +c.surf > 0 ? fmtInt(+c.surf) : ''; return; } c.surf = e.target.value.trim() === '' ? null : v; saveProfile(); canDeriveAll(); changed(); renderCans(); });
    li.querySelector('.coso').addEventListener('change', e => { const v = numIn(e.target); if (!(v >= 0 && v <= 20000)) { toast('Valeur refusée (0 à 20 000 ft)'); e.target.value = fmtInt(canOso(c.id)); return; } c.osoFt = Math.round(v); saveProfile(); toast(`${c.name} : ouvreur ${fmtInt(c.osoFt)} ft pour les nouveaux paras (les paras déjà saisis gardent le leur)`); });
    li.querySelector('.cimp').addEventListener('click', () => mesImport(c));
    li.querySelector('.cman').addEventListener('click', () => mesEdit(c, null));
    li.querySelector('.cdel').addEventListener('click', async () => {
      if (prm.canopies.length < 2) return toast('Il faut au moins un parachute');
      const used = zones.concat([current]).some(z => z.isvs.some(i => i.team.some(p => p.canopy === c.id)));
      if (!(await ask(`Supprimer la voile « ${c.name} » et ses ${c.mes.length} mesure(s) ?${used ? ' Les paras qui l\'utilisent passeront sur la première de la liste.' : ''}`))) return;
      prm.canopies = prm.canopies.filter(x => x.id !== c.id); const first = prm.canopies[0].id;
      const oth = []; zones.forEach(z => { if (z.id !== current.id) z.isvs.forEach(i => i.team.forEach(p => { if (p.canopy === c.id) oth.push([z.id, i.id, p.id]); })); }); /* v0.96.0 : paras des autres lieux, pour ↶ */
      const swap = to => { oth.forEach(([a, b, d]) => { const z = zones.find(x => x.id === a), i = z && z.isvs.find(x => x.id === b), p = i && i.team.find(x => x.id === d); if (p) p.canopy = to; }); store.set('isv.zones', zones); };
      zones.concat([current]).forEach(z => z.isvs.forEach(i => i.team.forEach(p => { if (p.canopy === c.id) p.canopy = first; }))); if (oth.length) Undo.step(() => swap(c.id), () => swap(first));
      saveProfile(); store.set('isv.zones', zones); canDeriveAll(); changed(); renderCans();
    });
    ul.append(li);
  });
}
/* Fenêtre d'une mesure (à la main, ou complétée après un import de traces) */
let mesCtx = null;
function mesEdit(c, m, imp) {
  mesCtx = { c, m, imp }; const v = m || {}, A = imp || null, set = (id, x) => { $(id).value = x == null || x === '' ? '' : String(x).replace('.', ','); };
  $('mdTitle').textContent = `${c.name} : ${m ? 'modifier la mesure' : A ? 'mesure importée' : 'nouvelle mesure à la main'}`;
  set('md_date', v.date || (A ? A.date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10))); $('md_label').value = v.label || (A ? A.label : '');
  set('md_mte', v.mte); set('md_qfe', v.qfe); set('md_tc', v.tC);
  set('md_h1', A ? A.h1 : v.h1); set('md_h2', A ? A.h2 : v.h2); set('md_dur', A ? A.dur : v.dur); set('md_fin', A ? (A.fin ? +A.fin.toFixed(2) : '') : v.fin);
  set('md_cdo', v.cdo); set('md_ouv', v.ouv);
  $('mdInfo').innerHTML = A ? A.info : 'Hauteurs lues à l\'altimètre, au-dessus du terrain, en plein vol sans virage. Vz = (hauteur de début − hauteur de fin) ÷ durée.';
  $('mdDel').classList.toggle('hidden', !m); mesRes(); $('mesDlg').classList.remove('hidden');
}
const mdNum = id => { const t = $(id).value.trim().replace(',', '.'); return t === '' ? null : +t; };
function mesRes() { const h1 = mdNum('md_h1'), h2 = mdNum('md_h2'), d = mdNum('md_dur'), cdo = mdNum('md_cdo'), ouv = mdNum('md_ouv'), q = mdNum('md_qfe');
  const vz = h1 != null && h2 != null && d > 0 && h1 > h2 ? (h1 - h2) / d : null, parts = [];
  if (vz) parts.push(`Vz ${fmtQ(+vz.toFixed(2))} m/s autour de ${fmtInt((h1 + h2) / 2)} m`);
  if (cdo != null && ouv != null && cdo > ouv) parts.push(`perte à l'ouverture ${fmtInt(cdo - ouv)} m`);
  if (q > 0) parts.push(`terrain à ${fmtInt(Can.altOfQfe(q))} m au-dessus de 1013,25 hPa`);
  $('mdRes').textContent = parts.length ? parts.join(' · ') : ''; }
['md_h1', 'md_h2', 'md_dur', 'md_cdo', 'md_ouv', 'md_qfe'].forEach(id => $(id).addEventListener('input', mesRes));
$('mdCancel').addEventListener('click', () => { $('mesDlg').classList.add('hidden'); mesCtx = null; });
$('mdDel').addEventListener('click', async () => { const X = mesCtx; if (!X || !X.m) return; if (!(await ask('Supprimer cette mesure ?'))) return;
  X.c.mes = X.c.mes.filter(q => q !== X.m); $('mesDlg').classList.add('hidden'); mesCtx = null; saveProfile(); canDeriveAll(); changed(); renderCans(); });
$('mdOk').addEventListener('click', () => { const X = mesCtx; if (!X) return;
  const r = { date: $('md_date').value || '', label: $('md_label').value.trim(), mte: mdNum('md_mte'), qfe: mdNum('md_qfe'), tC: mdNum('md_tc'), h1: mdNum('md_h1'), h2: mdNum('md_h2'), dur: mdNum('md_dur'), fin: mdNum('md_fin'), cdo: mdNum('md_cdo'), ouv: mdNum('md_ouv') };
  if (!(r.mte >= 40 && r.mte <= 400)) return toast('MTE obligatoire (40 à 400 kg)');
  if (!(r.qfe >= 800 && r.qfe <= 1100)) return toast('QFE obligatoire (800 à 1 100 hPa)');
  if (r.tC != null && !(r.tC >= -50 && r.tC <= 50)) return toast('Température refusée');
  const anyV = r.h1 != null || r.h2 != null || r.dur != null, okV = r.h1 != null && r.h2 != null && r.dur > 0 && r.h1 > r.h2;
  if (anyV && !okV) return toast('Descente : hauteur de début > hauteur de fin, et une durée');
  if (okV && !((r.h1 - r.h2) / r.dur > 0.5 && (r.h1 - r.h2) / r.dur < 15)) return toast('Vz hors limites (0,5 à 15 m/s) : vérifie les hauteurs et la durée');
  if (r.fin != null && !(r.fin >= 1 && r.fin <= 10)) return toast('Finesse refusée (1 à 10)');
  const anyO = r.cdo != null || r.ouv != null; if (anyO && !(r.cdo != null && r.ouv != null && r.cdo > r.ouv && r.ouv >= 0)) return toast('Ouverture : hauteur d\'action > hauteur d\'ouverture terminée');
  if (!okV && r.fin == null && !anyO) return toast('Rien à enregistrer : descente, finesse ou ouverture');
  if (X.m) Object.assign(X.m, r); else X.c.mes.push(Object.assign({ id: uid('m'), src: X.imp ? 'import' : 'main' }, r));
  $('mesDlg').classList.add('hidden'); mesCtx = null; saveProfile(); canDeriveAll(); changed(); renderCans();
  const P = Can.perf(X.c, prm.canopies); toast(P.vz && P.fin ? `${X.c.name} : Vx ${fmt1(P.vx)}, Vz ${fmtQ(P.vz)} m/s, finesse ${fmtQ(P.fin)} (${P.n} mesures)` : `${X.c.name} : mesure enregistrée`); });
/* Import : deux fichiers GPX, l'un avec les heures (Garmin), l'autre avec l'altitude (Impact) — ou un seul qui a les deux */
let mesImpCan = null;
function mesImport(c) { mesImpCan = c; $('mesFile').value = ''; $('mesFile').click(); }
$('mesFile').addEventListener('change', async e => { const c = mesImpCan, files = [...e.target.files]; if (!c || !files.length) return;
  try {
    const T = await Promise.all(files.map(f => f.text())), P = T.map(t => Can.parseGpx(t));
    const timed = P.map((x, i) => ({ x, i, k: x.filter(p => p.t != null).length })).sort((a, b) => b.k - a.k)[0];
    const alt = P.map((x, i) => ({ x, i, k: x.filter(p => p.z != null).length })).filter(o => P.length === 1 || o.i !== timed.i).sort((a, b) => b.k - a.k)[0];
    if (!timed || !timed.k || !alt || !alt.k) return toast('Il faut une trace avec les heures (Garmin) et une trace avec l\'altitude (Impact)');
    const R = Can.analyse(timed.x, alt.x); if (R.err) return toast(R.err);
    const bl = R.bands.map(b => `${b.top}-${b.bot} m : ${b.ok ? `vitesse air ${fmt1(b.va)} m/s, vent ${fmt1(b.wind)} m/s du ${String(Math.round(b.from)).padStart(3, '0')}, finesse ${fmtQ(+b.fin.toFixed(2))}` : `cap trop peu varié (${b.spread}°)`}`);
    R.label = files.map(f => f.name.replace(/\.gpx$/i, '')).join(' + ');
    R.info = `<b>Calculé :</b> Vz ${fmtQ(+R.vz.toFixed(2))} m/s de ${fmtInt(R.h1)} à ${R.h2} m au-dessus du sol (${R.n} points)${R.fin ? `, finesse ${fmtQ(+R.fin.toFixed(2))}` : ', finesse non mesurable (pas assez de changements de cap : saisis-la si tu la connais)'}.<br>${bl.join('<br>')}<br>Complète la MTE, le QFE, la température et, si tu les as, les hauteurs d'action et d'ouverture terminée.`;
    mesEdit(c, null, R);
  } catch (err) { console.error(err); toast('Fichiers illisibles : ' + (err && err.message)); }
});
$('btnAddCan').addEventListener('click', async () => {
  const n = await ask('Nom de la voile (ex. Phantom 360) :', ''); if (!n) return;
  const known = [...new Set(prm.canopies.map(c => c.model).filter(Boolean))], guess = known.find(k => String(n).toLowerCase().startsWith(k.toLowerCase())) || String(n).trim().split(/\s+/)[0];
  const mod = await ask(`Modèle (les tailles d'un même modèle partagent leurs mesures${known.length ? ' ; existants : ' + known.join(', ') : ''}) :`, guess); if (mod === null || mod === false) return;
  const sv = await ask('Surface (ft²) :', (String(n).match(/(\d{3})/) || [])[1] || ''); const surf = +String(sv || '').replace(',', '.');
  const c = { id: uid('c'), name: String(n).trim(), model: String(mod || '').trim(), surf: surf >= 50 && surf <= 2000 ? surf : null, mes: [] };
  prm.canopies.push(c); saveProfile(); canDeriveAll(); changed(); renderCans();
  const how = await choose(`« ${c.name} » créée. Première mesure :`, [['man', '✏️ À la main'], ['imp', '⬇︎ Importer des traces']]);
  if (how === 'imp') mesImport(c); else if (how === 'man') mesEdit(c, null);
});
/* v0.64.0 : la case « mode autonome » a disparu (droits Internet par zone, zfiles.js). Le service worker ne bloque plus rien lui-même : les tuiles d'Internet ne sont demandées que si la zone ouverte l'autorise. */
function syncOffline() { try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ offline: false }); } catch (e) {} }
const onPrm = (id, key, min, max) => onNum(id, v => { prm[key] = v; saveProfile(); }, min, max);
/* v0.45.0 (Henri) : Param › Valeurs par défaut — [clé, mini, maxi] ; champs d_<clé> ; l'ouvreur de sécurité garde sa clé prm.osoFt */
const DEF_FIELDS = [['hPtu', 0, 5000], ['nParas', 1, 60], ['mte', 30, 400], ['dt', 0, 120], ['tGreen', 0, 120], ['tRed', 0, 120], ['fl', 30, 450], ['acMs', 20, 200], ['secLong', 0, 20000], ['secLat', 0, 10000], ['apprNm', 0, 50], ['exitNm', 0, 50], ['linkDelay', 0, 600]];
DEF_FIELDS.forEach(([k, mn, mx]) => onNum('d_' + k, v => { prm.def[k] = k === 'nParas' ? Math.round(v) : v; saveProfile(); }, mn, mx));
onPrm('p_lieuKm', 'lieuKm', 1, 500); onPrm('p_holdMs', 'holdMs', 150, 2000); onPrm('p_routeTol', 'routeTol', 1, 5000); onPrm('p_plKm', 'plKm', 1, 60); onPrm('p_plTraceKm', 'plTraceKm', 0.2, 20); onPrm('p_gpxTick', 'gpxTick', 5, 1000); $('p_gpxZoneSym').addEventListener('change', e => { prm.gpxZoneSym = String(e.target.value || '').trim() || 'Waypoint'; saveProfile(); fillInputs(); }); onPrm('p_zdAfterKm', 'zdAfterKm', 0, 50); onPrm('p_lostVmin', 'lostVmin', 0.5, 60); onPrm('p_lostVmax', 'lostVmax', 0.5, 60); onPrm('p_margin', 'margin', 0, 80); onPrm('p_perfMargin', 'perfMargin', 0, 80); onPrm('p_vff', 'vff', 20, 100); onPrm('p_sumMargin', 'sumMargin', 0, 2000); onPrm('p_relRound', 'relRound', 1, 100); onPrm('p_sumProm', 'sumProm', 0, 3000); onPrm('p_sumGlide', 'sumGlide', 0, 100); onPrm('p_relCapMax', 'relCapMax', 10, 180); onPrm('p_courtKm', 'courtKm', 0, 100); onPrm('p_osoKm', 'osoKm', 0, 100); onPrm('p_osoFt', 'osoFt', 0, 20000); onPrm('p_tRef', 'tRef', 1, 60); onPrm('p_offKm', 'offKm', 1, 500); onPrm('p_zrtBtnMax', 'zrtBtnMax', 1, 30); onPrm('p_wxGapH', 'wxGapH', 0, 24); [['zpnH', 100, 12000], ['zpnOff', 10, 5000], ['zpnSpan', 100, 5000], ['zpnStep', 10, 1000], ['zdrDrop', 0, 10000], ['zdrAng', 5, 85], ['zdrOff', 10, 5000], ['zdrEnd', 100, 12000], ['zdrSeeM', 200, 20000], ['aipKm', 5, 500], ['aipPjeNm', 0.1, 10], ['aipUp', 0, 3000], ['aipActKm', 0, 50], ['ptuCircle', 50, 5000], ['lieuKm', 1, 1000], ['aipAltZoom', 5, 18]].forEach(([k, a, b]) => onPrm('p_' + k, k, a, b)); onPrm('p_zfMemMo', 'zfMemMo', 0, 500); onPrm('p_zfWaitS', 'zfWaitS', 0, 120); onPrm('p_tileQ', 'tileQ', 40, 100); onPrm('p_tileMax', 'tileMax', 500, 400000);

// ---------- Zones et ISV ----------
function resetMarkers() { Object.keys(mk).forEach(k => { handles.removeLayer(mk[k]); delete mk[k]; }); solKey = ''; }
/* v0.89.0 (Henri, 22/12/2026) : « Mes ISV » — une seule liste, regroupée par lieu (titre), sans niveau à ouvrir. Sous chaque lieu : date, heure,
   puis FL du plus haut au plus bas (la H1 et la H2 d'un même créneau côte à côte) ; les équipes d'un passage suivent leur première équipe.
   Lieux : celui qui a l'ISV la plus récente en premier. Toucher une ISV l'ouvre (son lieu est chargé si besoin) ; toucher un lieu : ses actions. */
var isvMenuOpen = false;
function toggleIsvMenu(v) { isvMenuOpen = v === undefined ? !isvMenuOpen : !!v; if (isvMenuOpen) { closeSheet(); closeShowPop(); } $('isvMenu').classList.toggle('hidden', !isvMenuOpen); $('btnZones').classList.toggle('on', isvMenuOpen); if (isvMenuOpen) renderIsvTree(); }
function closeIsvMenu() { if (isvMenuOpen) toggleIsvMenu(false); }
$('isvMenuX').addEventListener('click', () => closeIsvMenu());
const isvKey = I => `${I.when || ''}|${String(Math.round(+I.fl || 0)).padStart(4, '0')}`; /* tri décroissant : date la plus récente, puis FL le plus haut (H1 puis H2) */
function lieuOrder(z) { const I = z.isvs.filter(x => !x.link); return I.sort((a, b) => (isvKey(a) < isvKey(b) ? 1 : isvKey(a) > isvKey(b) ? -1 : 0)); }
function lieuList() { const Z = zones.map(z => (z.id === current.id ? current : z)); if (!current.id) Z.unshift(current); return Z.map(z => ({ z, L: lieuOrder(z) })).sort((a, b) => { const ka = a.L[0] ? a.L[0].when || '' : '', kb = b.L[0] ? b.L[0].when || '' : ''; return a.z === current && !current.id ? -1 : b.z === current && !current.id ? 1 : ka < kb ? 1 : ka > kb ? -1 : 0; }); }
function renderIsvTree() {
  const box = $('isvTree'); box.innerHTML = '';
  lieuList().forEach(({ z, L }) => {
    const h = document.createElement('div'); h.className = 'lieuH' + (z === current ? ' cur' : '');
    h.innerHTML = `<span class="ln"></span><small class="mut"></small>`; h.querySelector('.ln').textContent = z.id ? z.name : 'Lieu pas encore enregistré';
    h.querySelector('small').textContent = `${z.isvs.length} ISV${z.offline ? ' · hors-ligne ' + z.offline : ''}${dlProgress[z.id] ? ' · ⬇︎ ' + dlProgress[z.id] : ''}`;
    /* v0.93.4 (Henri) : actions du lieu en pictos sur sa ligne (plus de fenêtre en touchant le nom) ; toucher le nom ouvre le lieu */
    if (z.id) { h.querySelector('.ln').onclick = () => lieuDo(z.id, 'open'); const bx = document.createElement('span'); bx.className = 'lact';
      lieuBtns(z).forEach(([k, ic, tt]) => { const b = document.createElement('button'); b.textContent = ic; b.title = tt; b.setAttribute('aria-label', tt); b.dataset.k = k; if (k === 'offno' || k === 'offbusy') b.classList.add('dim'); b.onclick = ev => { ev.stopPropagation(); lieuDo(z.id, k); }; bx.append(b); }); h.append(bx); }
    box.append(h);
    const ul = document.createElement('ul'); ul.className = 'isvL'; box.append(ul);
    L.forEach(lead => { const T = z === current ? passTeams(lead) : [lead].concat(z.isvs.filter(x => x.link && x.link.to === lead.id)); T.forEach(I => isvRow(ul, z, I)); });
  });
}
function renderZones() { if (isvMenuOpen) renderIsvTree(); } /* v0.89.0 : anciens appels (hors-ligne…) */
function renderIsvList() { renderZones(); }
function isvRow(ul, z, I) {
  const li = document.createElement('li'), here = z === current, PI = here ? passInfo(I) : null, pend = here && !!(I.link && !teamPlaced(I));
  li.className = (here && I.id === current.cur ? 'cur' : '') + (I.link ? ' lk' : ''); li.dataset.id = I.id;
  li.innerHTML = `${PI ? '<span class="zhandle" title="Glisser pour changer l\'ordre des équipes du passage">≡</span>' : ''}<span class="zn"></span>`;
  const zn = li.querySelector('.zn'); zn.textContent = `${I.link ? '↳ ' : ''}${I.name} `; const sm = document.createElement('small'); sm.className = 'mut';
  sm.textContent = `${PI ? `équipe ${PI.idx + 1}/${PI.teams.length}${I.teamName ? ' ' + I.teamName : ''}${I.link ? ` · +${Math.round(+I.link.delay || 0)} s` : ''} · ` : ''}${(I.team || []).length} para${(I.team || []).length > 1 ? 's' : ''}`; zn.append(sm);
  zn.onclick = () => { if (here) { closeIsvMenu(); openIsv(I.id); } else { closeIsvMenu(); loadZone(z.id); openIsv(I.id); } };
  ul.append(li); if (!here) return;
  if (PI) dragReorder(li, li.querySelector('.zhandle'), ids => { const mine = new Set(passTeams(I).map(x => x.id)); passReorder(ids.filter(id => mine.has(id))); });
  if (pend) { const go = document.createElement('button'); go.className = 'primary tplace'; go.textContent = I.zst === 'ptu' ? 'Poser le PTU' : 'Poser la ZMT'; go.onclick = () => { closeIsvMenu(); if (current.cur !== I.id) { current.cur = I.id; resetMarkers(); persist(); } startTeamPlace(); }; li.append(go); }
    const ren = document.createElement('button'); ren.textContent = '✎'; ren.onclick = async () => {
      /* v0.14.0 : un nom saisi arrête le nommage automatique ; bouton pour revenir au nom par défaut (date et heure) */
      const dd = $('dlgDel'); dd.classList.remove('danger');
      const n = await ask('Nom de l\'ISV :', I.name, I.nameAuto ? '' : '↺ Nom par défaut (date et heure)');
      dd.classList.add('danger');
      if (n === 'DELETE') { I.nameAuto = true; I.name = isvAutoName(I); }
      else if (n) { I.nameAuto = n === isvAutoName(I); I.name = n; } else return;
      persist(); fillInputs(); renderIsvTree(); };
    const del = document.createElement('button'); del.textContent = '🗑'; del.onclick = async () => {
      if (current.isvs.length < 2) return toast('Un lieu garde au moins une ISV : supprime plutôt le lieu (touche son nom)');
      if (!(await ask(`Supprimer l'ISV « ${I.name} » ?`))) return;
      /* v0.51.0 : les équipes qui avaient repris sa ZMT la gardent (la première d'entre elles la tient désormais) ; si c'était la
         première équipe d'un passage, la suivante déjà posée prend sa place (sinon les autres redeviennent des ISV indépendantes) */
      const sh = current.isvs.filter(x => x !== I && x.zsrc === I.id), zI = zmtOf(I); if (sh.length) { const N0 = sh[0]; delete N0.zsrc; if (zI && (I.ozmt || N0.link)) { N0.ozmt = { lat: zI.lat, lng: zI.lng }; N0.ozmtElev = I.ozmtElev; N0.ozmtElevKey = I.ozmtElevKey; } sh.slice(1).forEach(x => { x.zsrc = N0.id; }); }
      if (!I.link) { const T = passTeams(I).filter(x => x !== I), N = T.find(teamPlaced); if (N) { const P0 = passSols(I), mine = P0.find(p => p.I === N), g = mine && mine.sol.vec ? mine.sol.vec.green : null, h = P0[0].sol.acHeading, fo = passForced(I); passSetLead(N, I); N.vecHeading = h; if (!fo) N.pauto = h; current.isvs = current.isvs.filter(x => x.id !== I.id); passRename(N, ((/^(.*?) · É\d+$/.exec(I.name) || [])[1]) || I.name); passMem = {}; solKey = null; if (g) { const D = passD(passSols(N)); if (D) passPut(N, g, h, D); } }
        else { current.isvs = current.isvs.filter(x => x.id !== I.id && !(x.link && x.link.to === I.id && !teamPlaced(x))); current.isvs.forEach(x => { if (x.link && x.link.to === I.id) delete x.link; }); } }
      else { const L0 = passLead(I); current.isvs = current.isvs.filter(x => x.id !== I.id); if (L0) passRename(L0); }
      if (!current.isvs.length) current.isvs.push(newIsv()); passMem = {}; if (current.cur === I.id || !current.isvs.some(x => x.id === current.cur)) current.cur = current.isvs[0].id; resetMarkers(); changed(true);
    };
    li.append(ren, del);
}
/* actions d'un lieu (toucher son nom dans « Mes ISV ») */
/* v0.93.5 (Henri) : ⤓ toujours là (sauf version autonome) ; grisé quand le lieu n'utilise pas Internet pour le fond ni les altitudes, il dit pourquoi */
const lieuOffl = z => window.ISV_STANDALONE ? [] : dlProgress[z.id] ? [['offbusy', '⤓', 'Téléchargement en cours']] : z.offline ? [['offdel', '⤓✕', 'Supprimer le hors-ligne']] : z.net && (z.net.bg || z.net.alt) ? [['off', '⤓', 'Tout télécharger pour le hors-ligne']] : [['offno', '⤓', 'Rien à télécharger']];
const lieuBtns = z => [['ren', '✎', 'Renommer le lieu'], ...(lieuOffl(z) || []), ['exp', '⬆︎', 'Exporter (ISV du lieu cochées)'], ['del', '🗑', 'Supprimer le lieu']];
async function lieuActions(id) {
  const z = zones.find(x => x.id === id); if (!z) return;
  const k = await choose(`Lieu « ${z.name} » (${z.isvs.length} ISV)`, lieuBtns(z).map(([k, ic, tt]) => [k, ic + ' ' + tt]).concat([['open', 'Ouvrir']]));
  if (k) return lieuDo(id, k); }
async function lieuDo(id, k) {
  const z = id === current.id ? current : zones.find(x => x.id === id); if (!z) return;
  if (k === 'open') { closeIsvMenu(); loadZone(z.id); return; }
  if (k === 'ren') { const n = await ask('Nom du lieu :', z.name); if (!n || !String(n).trim()) return;
    if (current.id !== z.id) { const nm = String(n).trim(), old = [z.name, z.nameAuto], put = (v, au) => { const q = zones.find(x => x.id === z.id); if (!q) return; q.name = v; q.nameAuto = au; store.set('isv.zones', zones); renderIsvTree(); };
      put(nm, false); Undo.step(() => put(old[0], old[1]), () => put(nm, false)); return; } /* v0.96.0 : lieu non ouvert, ↶ le renomme aussi */ z.name = String(n).trim(); z.nameAuto = false; if (current.id === z.id) { current.name = z.name; current.nameAuto = false; } store.set('isv.zones', zones); persist(); fillInputs(); renderIsvTree(); return; }
  if (k === 'offno') { toast('Rien à télécharger : ce lieu n\'utilise pas Internet pour le fond de carte ni les altitudes (Prépa ISV › Fichiers du lieu)'); return; }
  if (k === 'offbusy') { toast('Téléchargement pour le hors-ligne en cours : ' + (dlProgress[z.id] || '')); return; }
  if (k === 'off') { downloadOffline(z.id); renderIsvTree(); return; }
  if (k === 'offdel') { removeOffline(z.id); renderIsvTree(); return; }
  if (k === 'exp') { exportPick(z.id); return; } /* v0.93.4 : liste à cocher, lieu pré-coché */
  if (k === 'del') { if (!(await ask(`Supprimer le lieu « ${z.name} », ses ${z.isvs.length} ISV et ses fichiers ?`))) return;
    zones = zones.filter(x => x.id !== z.id); store.set('isv.zones', zones); Fonds.dropZone(z); ZF.dropZone(z);
    if (current.id === z.id) { const nx = zones[0]; if (nx) loadZone(nx.id); else { current = newZone(map.getCenter()); current.zoom = map.getZoom(); resetMarkers(); placing = null; suspended = null; persist(); redraw(); } }
    fillInputs(); renderIsvTree(); }
}
/* ===== v0.89.0 : lieux. La ZMT appartient à l'ISV ; le lieu (une « zone » dans les données) regroupe les fichiers communs. Le lieu d'une ISV se
   choisit par une question quand sa ZMT est posée hors de son lieu : lieux proposés = ceux qui ont une ZMT à moins de prm.lieuKm (50 km). ===== */
function lieuDist(z, p, exceptId) { let d = Infinity; (z.isvs || []).forEach(x => { if (x.id === exceptId || !x.ozmt) return; d = Math.min(d, Calc.dist(x.ozmt, p)); }); return d; }
const kmTxt = d => (d < 10000 ? fmt1(d / 1000) : String(Math.round(d / 1000))) + ' km';
/* nom proposé pour un nouveau lieu : le terrain de parachutage ou l'aérodrome le plus proche (fichier AIP, 30 km au plus) */
async function lieuDefaultName(p) {
  try { const f = aipFile(), d = f ? await aipLoad(f) : null; if (d && p) { let best = null, bd = 30000;
      /* v0.94.4 : d'abord l'aérodrome le plus proche (fichier AIP chargé depuis la v0.94.4), sinon le terrain de parachutage (ENR 5.5) le plus proche.
         Avant, « Aer » (aéromodélisme) était pris pour un aérodrome : à Solenzara le lieu s'appelait « Ghisonaccia ». */
      (d.ads || []).forEach(a => { const dd = Calc.dist(a, p); if (dd < bd) { bd = dd; best = { nm: a.n }; } });
      if (!best) d.zones.forEach(z => { if (z.t !== 'Pje' || !z.g || z.g.length < 2) return; const q = { lat: z.g[0], lng: z.g[1] }, dd = Calc.dist(q, p); if (dd < bd) { bd = dd; best = z; } });
      if (best) { let n = String(best.nm || best.id).replace(/\(.*?\)/g, ' ').replace(/\b(AERODROME|AÉRODROME|AD|ALTISURFACE|ULM|HELISTATION|HÉLISTATION)\b/gi, ' ').replace(/\s+/g, ' ').trim();
        n = n.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); if (n) return n; } } } catch (e) {}
  return `Lieu ${zones.length + 1}`; }
async function lieuNameAsk(p) { const n = await ask('Nom du lieu ? (fichiers, calques et ISV voisines y sont regroupés)', await lieuDefaultName(p)); return n && String(n).trim() ? String(n).trim() : null; }
/* après la pose ou le déplacement de la ZMT de I : true si l'ISV a changé de lieu (le lieu chargé n'est plus le même) */
async function lieuCheck(I, p) {
  if (!I || !p || I.link || passInfo(I)) return false; /* une équipe de passage reste dans son lieu */
  const R = Math.max(1, +prm.lieuKm || 50) * 1000;
  const near = zones.filter(z => z.id !== current.id).map(z => ({ z, d: lieuDist(z, p) })).filter(o => o.d <= R).sort((a, b) => a.d - b.d).slice(0, 3);
  const btn = near.map((o, i) => ['z' + i, `Ranger dans ${o.z.name} (${kmTxt(o.d)})`]);
  if (!current.id) { /* tout premier lieu : pas encore enregistré */
    let k = near.length ? await choose('Cette ZMT est près de lieux déjà enregistrés : où ranger l\'ISV ?', btn.concat([['new', 'Nouveau lieu']])) : 'new';
    if (k && k !== 'new') { moveIsv(I, near[+k.slice(1)].z.id, p); return true; }
    await askZoneName(undefined, p); return false; }
  await lieuNameFromZmt(p); /* v0.93.8 : lieu encore « Nouveau lieu » → nom d'après la ZMT */
  const others = current.isvs.some(x => x.id !== I.id && x.ozmt), dCur = lieuDist(current, p, I.id), fresh = !!I.askLieu; delete I.askLieu;
  if (!fresh && (!others || dCur <= R)) return false; /* ZMT déplacée sans quitter son lieu */
  const cur = [['stay', fresh ? `Ranger dans ${current.name}${isFinite(dCur) ? ` (${kmTxt(dCur)})` : ''}` : `Rester dans ${current.name}`]];
  if (fresh && !(dCur <= R) && others) cur.length = 0; /* nouvelle ISV loin de son lieu d'origine : il n'est pas proposé */
  if (fresh && !cur.length && !near.length) { const n = await lieuNameAsk(p); if (n) { moveIsv(I, { name: n }, p); return true; } return false; }
  const k = await choose(fresh ? 'Où ranger cette ISV ?' : `La ZMT est à plus de ${Math.round(R / 1000)} km des autres ZMT de « ${current.name} ». Changer de lieu ?`, cur.concat(btn, [['new', 'Nouveau lieu']]));
  if (!k || k === 'stay') { persist(); return false; }
  if (k === 'new') { const n = await lieuNameAsk(p); if (!n) return false; moveIsv(I, { name: n }, p); return true; }
  moveIsv(I, near[+k.slice(1)].z.id, p); return true;
}
/* range l'ISV I (pas une équipe de passage) dans un autre lieu : id d'un lieu existant, ou { name } pour un nouveau lieu centré sur p */
function moveIsv(I, target, p) {
  const X = clone(I); persist();
  if (current.id) { current.isvs = current.isvs.filter(x => x.id !== I.id);
    if (!current.isvs.length && !(current.files || []).length && !(current.zrt || []).length) zones = zones.filter(z => z.id !== current.id); /* lieu resté vide, sans fichier : supprimé */
    else { if (!current.isvs.length) current.isvs.push(newIsv()); current.cur = current.isvs[0].id; const i = zones.findIndex(z => z.id === current.id); if (i >= 0) zones[i] = clone(current); } }
  let T; if (typeof target === 'string') { T = zones.find(z => z.id === target); T.isvs.push(X); }
  else { T = newZone(p); T.name = target.name; T.id = 'z' + Date.now(); T.updated = Date.now(); T.zoom = Math.max(map.getZoom(), 11); T.isvs = [X]; zones.push(T); }
  T.cur = X.id; T.when = X.when; T.center = { lat: p.lat, lng: p.lng }; T.zoom = Math.max(T.zoom || 11, map.getZoom());
  store.set('isv.zones', zones); loadZone(T.id); map.setView(LL(p), Math.max(map.getZoom(), 11));
  toast(typeof target === 'string' ? `ISV rangée dans « ${T.name} »` : `Nouveau lieu « ${T.name} »`);
  if (!isv().ptu) { placing = 'P'; placeBanner(); }
}
function openIsv(id) { setTimeout(whenFirstIfNew, 0); /* v0.93.6 */ const same = passTeams(isv()).some(x => x.id === id); /* v0.51.2 (Henri) : changer d'équipe dans un passage ne change pas le zoom */ current.cur = id; current.when = isv().when || current.when; resetMarkers(); placing = null; suspended = null; closeSheet(); persist(); fillInputs(); draw(); if (!same && sol && (sol.ok || sol.pend)) fitFigure(); ensureWx(false); refreshPtuElev(); toast(`ISV « ${isv().name} »`); }
/* v0.89.0 (Henri) : « Même ZMT que … ? » — même ZMT : recopiée, même lieu ; autre ZMT : « où ? » puis pose ; le lieu se choisit après la pose */
$('btnNewIsv').addEventListener('click', async () => {
  closeIsvMenu(); const S = isv(), z = zmtOf(S);
  let same = false; if (z && current.id) { const k = await choose(`Même ZMT que « ${S.name} » ?`, [['other', 'Autre ZMT'], ['same', 'Même ZMT']]); if (!k) return; same = k === 'same'; }
  const I = newIsv(); I.when = current.when; I.nameAuto = true;
  if (same) { const H = zmtHost(S); I.ozmt = { lat: z.lat, lng: z.lng }; I.ozmtElev = H.o[H.e]; I.ozmtElevKey = H.o[H.k]; } else if (current.id) I.askLieu = true;
  I.name = isvAutoName(I); current.isvs.push(I); openIsv(I.id);
  if (same) startPlacing('P'); else { $('searchResults').innerHTML = ''; $('nzDlg').classList.remove('hidden'); }
});
/* v0.50.0 (lot 3) : ajouter une équipe sur le même passage que l'ISV ouverte */
$('btnAddTeam').addEventListener('click', async () => {
  closeIsvMenu(); if (!(await askZoneName())) return; const L = passLead(isv()); if (!L) return;
  if (!L.ptu) return toast('Place d\'abord le PTU de la première équipe');
  /* v0.51.0 (Henri) : l'équipe est créée SANS ZMT ni PTU (« ZMT à poser »). Rien n'est calculé pour elle tant qu'ils ne sont pas posés. */
  const T = passTeams(L), X = newIsv(); X.when = L.when; X.fl = L.fl; X.acMs = L.acMs; X.hPtu = L.hPtu; X.ptu = null; X.zst = 'todo';
  X.link = { to: L.id, delay: dv('linkDelay') }; X.keepH = true; X.nameAuto = false; X.name = `${((/^(.*?) · É\d+$/.exec(L.name) || [])[1]) || L.name} · É${T.length + 1}`;
  current.isvs.splice(current.isvs.indexOf(T[T.length - 1]) + 1, 0, X); current.cur = X.id; resetMarkers(); placing = null; suspended = null; passStepsTouch(); persist(); fillInputs(); draw();
  toast(`Équipe ${tl(T.length + 1)} ajoutée : pose sa ZMT (bouton « Poser la ZMT »)`);
});
$('btnTeamPlace').addEventListener('click', startTeamPlace);
$('btnPassShift').addEventListener('click', async () => { const L = passLead(isv()); if (!L) return; const f = passShiftPlan(L);
  if (!f.ok) return toast('Aucun décalage du passage ne remet toutes les équipes dans leur zone');
  const ok = passShift(L, f); solKey = null; persist(); fillInputs(); draw(); toast(ok ? `Passage décalé de ${fmtInt(Math.round(f.dist))} m${f.dh ? ` · cap avion ${hdg(L.vecHeading)}` : ''}` : 'Décalage impossible finalement : rien n\'a bougé'); });
$('btnOpen4').addEventListener('click', () => { const I = isv(); I.keepH = true; passMem = {}; solKey = null; changed(); toast(`Ouverture remise à ${fmt1(+prm.tRef || 4)} s de chute pour cette équipe`); });
onNum('i_linkDelay', v => { const I = isv(); if (I.link) I.link.delay = v; }, 0, 600);
$('btnDupIsv').addEventListener('click', async () => {
  closeIsvMenu(); if (!(await askZoneName())) return;
  const src = isv(), I = clone(src); I.id = uid('i'); { const L0 = passLead(src); if (L0 && L0 !== src && L0.wxf && !I.wxf) I.wxf = clone(L0.wxf); } /* 28/12/2026 : copie d'une équipe liée → mêmes vents de l'export */
  /* v0.51.0 : la copie d'une équipe d'un passage est une ISV indépendante (elle garde sa ZMT, son PTU et son vecteur, pas son lien) */
  if (I.link || I.zsrc || passInfo(src)) { const z = zmtOf(src); delete I.link; delete I.zst; delete I.zsrc; delete I.pauto; delete I.pcap; delete I.prev; delete I.prelax; if (I.steps) delete I.steps.caps;
    if (z) { const H = zmtHost(src); I.ozmt = { lat: z.lat, lng: z.lng }; I.ozmtElev = H.o[H.e]; I.ozmtElevKey = H.o[H.k]; } }
  /* v0.26.0 (Henri) : nom par défaut → l'originale devient « …-1 », la copie « …-2 » (puis -3, -4…) ; nom forcé → l'originale garde son nom,
     la copie prend le nom par défaut (date et heure) */
  if (src.nameAuto) { if (!src.autoSuf) src.autoSuf = 1; const base = isvAutoBase(src); I.autoSuf = 1 + Math.max(...current.isvs.filter(x => x.nameAuto && isvAutoBase(x) === base).map(x => x.autoSuf || 0)); src.name = isvAutoName(src); }
  else { I.nameAuto = true; I.autoSuf = 0; }
  I.name = isvAutoName(I); I.team.forEach(p => { const old = p.id; p.id = uid('p'); if (I.dropId === old) I.dropId = p.id; if (I.relaxRef === old) I.relaxRef = p.id; }); I.points.forEach(pt => { pt.id = uid('q'); }); (I.shapes || []).forEach(f => { f.id = uid('f'); });
  current.isvs.push(I); openIsv(I.id);
});
function zrtNote() { if (!current.id || current.zrtNote89) return; const n = current.layNote || 0; current.zrtNote89 = 1; delete current.layNote; persist(); /* v0.90.0 : compté au passage en calques (layZoneMigrate) */
  if (n) choose(`${n > 1 ? `${n} calques importés (KML, GPX, GeoJSON) étaient comptés` : 'Un calque importé (KML, GPX, GeoJSON) était compté'} comme ZRT ou zone de danger. Ils ne comptent plus dans le calcul : seuls le fichier AIP (zip du SIA) et les SUP AIP (PDF) disent quelles zones couvrent l'ISV. Ils restent affichés comme calques de chaque ISV (Affichage › Calques).`, []); }
function loadZone(id, keepIsvTab) {
  const z = zones.find(x => x.id === id); if (!z) return; try { WindPick.reset(); } catch (e) {} /* point des vents choisi dans l'ancien lieu */
  current = upgrade(clone(z));
  resetMarkers(); placing = null; suspended = null; setBanner(null); stopMeasure();
  map.setBearing(current.bearing || 0);
  map.setView([current.center.lat, current.center.lng], current.zoom || 11);
  if (keepIsvTab) openSheet('isv'); else closeSheet(); fillInputs(); draw(); persist();
  if (keepIsvTab) toast(`Zone « ${current.name} »`);
  if (sol && sol.ok) fitFigure();
  ensureWx(false); refreshPtuElev(); setTimeout(zrtNote, 600);
}
/* v0.93.8 (Henri, 25/12) : plus de « Nom du lieu ? » avant tout (on ne savait pas encore où, d'où « Lieu 1 »). Le lieu s'enregistre tout
   seul ; tant que sa ZMT n'est pas posée il s'appelle « Nouveau lieu » (current.nameAuto), puis il prend le nom du terrain ou de l'aérodrome
   le plus proche de la ZMT d'après le fichier AIP (lieuNameFromZmt). ✎ dans Mes ISV le renomme (le nom devient alors fixe). */
async function askZoneName(msg, p) {
  if (current.id) return true;
  const n = p ? await lieuDefaultName(p) : 'Nouveau lieu';
  current.name = n; current.nameAuto = !p || /^Lieu \d+$/.test(n); current.id = 'z' + Date.now(); current.updated = Date.now(); Undo.rekey(); /* v0.96.0 : ↶ peut encore retirer la première ZMT ; le lieu, lui, reste */
  // la prévision déjà téléchargée pour la zone sans nom suit la zone
  try { Object.keys(localStorage).filter(k => k.startsWith('isv.wx.tmp.')).forEach(k => { const nk = k.replace('isv.wx.tmp.', `isv.wx.${current.id}.`); localStorage.setItem(nk, localStorage.getItem(k)); localStorage.removeItem(k); delete wxMem[k]; }); } catch (e) {}
  zones.push(clone(current)); store.set('isv.zones', zones); persist(); fillInputs();
  if (p && !current.nameAuto) toast(`Lieu « ${current.name} » (✎ dans ≡ Mes ISV pour le renommer)`); return true;
}
async function lieuNameFromZmt(p) { if (!current.id || !p || !(current.nameAuto || (current.nameAuto === undefined && /^(Lieu \d+|Nouveau lieu)$/.test(current.name || '')))) return; /* « Lieu 1 » des versions d'avant : renommé aussi */ const n = await lieuDefaultName(p); if (!n || /^Lieu \d+$/.test(n)) return;
  current.name = n; current.nameAuto = false; const k = zones.findIndex(z => z.id === current.id); if (k >= 0) zones[k].name = n; try { autoNames(); } catch (e) {} store.set('isv.zones', zones); persist(); fillInputs(); try { renderIsvTree(); } catch (e) {}
  toast(`Lieu nommé « ${n} » d'après la ZMT (✎ dans ≡ Mes ISV pour le renommer)`); }
/* v0.89.0 : plus de « Nouvelle zone » : pour une ISV à une autre ZMT, la fenêtre « Nouvelle ZMT : où ? » amène la carte (ici, ma position,
   centre-école, coordonnées, recherche), puis la ZMT se pose ; le lieu se choisit juste après (lieuCheck) */
function startNewZone(center, zoom) {
  $('nzDlg').classList.add('hidden'); map.setView([center.lat, center.lng], zoom || 12); closeSheet(); startPlacing('Z');
  toast('Touche la carte pour poser la ZMT');
}
/* v0.71.0 (Henri, 10/12) : à la création d'une zone (étape 1 faite), le bouton vert s'ouvre tout seul — date, heure et FL du saut —
   AVANT l'étape 2 : le bandeau jaune reste caché tant que la fenêtre est ouverte, OK l'amène sur « Fichiers de la zone ».
   Ce n'est pas une étape du pas à pas (toujours 15 étapes). But : la trace sort dès le PTU avec les vents de l'heure du saut. */
var whenFirst = false;
function openWhenFirst() { whenFirst = true; $('jumpBox').classList.remove('hidden'); syncJump(); try { syncStepBar(); } catch (e) {} }
/* hauteur de la barre d'état (encoche) de l'iPhone, 0 ailleurs */
function safeTop() { let d = safeTop.el; if (!d) { d = safeTop.el = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top)'; document.body.append(d); } return parseFloat(getComputedStyle(d).paddingTop) || 0; }
function closeWhenFirst() { if (!whenFirst) return; whenFirst = false; try { const I = isv(); if (I && !I.whenAsked) { I.whenAsked = true; persist(); } } catch (e) {} try { syncSteps(); } catch (e) {} }
/* v0.93.6 (Henri, 24/12) : l'ouverture d'office du bouton vert avait sauté avec les lieux (v0.89). Une ISV encore sans ZMT dont la date n'a
   jamais été demandée : la fenêtre date, heure, FL s'ouvre d'abord (au lancement, à la création ou à l'ouverture de l'ISV), puis l'étape 1. */
function whenFirstIfNew() { try { const I = isv(); if (!I || I.whenAsked || zmtOf(I) || I.link || whenFirst) return; openWhenFirst(); } catch (e) { console.error(e); } }
$('nzCancel').addEventListener('click', () => $('nzDlg').classList.add('hidden'));
$('nzMap').addEventListener('click', () => { const c = map.getCenter(); startNewZone({ lat: c.lat, lng: c.lng }, map.getZoom()); });
$('nzHere').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('Géolocalisation indisponible');
  $('nzHere').textContent = '📍 Recherche de ta position…';
  navigator.geolocation.getCurrentPosition(pos => { $('nzHere').textContent = '📍 Ma position'; if ($('nzDlg').classList.contains('hidden')) return; /* fenêtre fermée entre-temps */ startNewZone({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 13); },
    () => { $('nzHere').textContent = '📍 Ma position'; toast('Position refusée ou indisponible'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});
async function doSearch() {
  const q = $('searchInput').value.trim(); if (!q) return;
  const ul = $('searchResults'); ul.innerHTML = '';
  const c = parseCoords(q);
  if (c) { startNewZone(c, 13); return; }
  // 1) Clubs FFP enregistrés dans l'appli (sans réseau), proposés en premier (v0.5.1, comme les autres applis)
  const clubs = typeof searchClubs === 'function' ? searchClubs(q) : [];
  clubs.forEach(k => {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.className = 'res club'; b.innerHTML = `<b>🪂 ${esc(k.n)}</b><br><small>${esc(k.t || 'Club FFP')} · ${esc(k.v)}</small>`;
    b.onclick = () => startNewZone({ lat: k.lat, lng: k.lng }, 13);
    li.append(b); ul.append(li);
  });
  /* v0.64.0 (Henri, 08/12) : plus de recherche sur Internet d'office. Un bouton la lance, à la demande (jamais dans la version autonome). */
  if (!clubs.length) { const li = document.createElement('li'); li.className = 'mut'; li.textContent = 'Rien dans la liste de l\'appli (centres-écoles). Tu peux taper des coordonnées (degrés, DMS, DMM ou MGRS).'; ul.append(li); }
  if (window.ISV_STANDALONE) return;
  const li0 = document.createElement('li'), bn = document.createElement('button'); bn.className = 'res net'; bn.textContent = `🌐 Chercher « ${q} » sur Internet`; li0.append(bn); ul.append(li0);
  bn.onclick = async () => { bn.disabled = true; bn.textContent = 'Recherche sur Internet…';
    try { const js = await ZF.withNet(['search'], async () => (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=8&accept-language=fr&q=' + encodeURIComponent(q))).json()); li0.remove();
      if (!js.length) { const li = document.createElement('li'); li.className = 'mut'; li.textContent = 'Rien trouvé sur Internet.'; ul.append(li); }
      js.forEach(x => { const li = document.createElement('li'), b = document.createElement('button'); b.className = 'res'; b.textContent = x.display_name; b.onclick = () => startNewZone({ lat: +x.lat, lng: +x.lon }, 12); li.append(b); ul.append(li); }); }
    catch (e) { bn.disabled = false; bn.textContent = 'Recherche impossible (pas de réseau ?) — réessayer'; } };
}
$('btnSearch').addEventListener('click', doSearch);
$('searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });

// ---------- Position, boussole ----------
function locate(center) {
  if (!navigator.geolocation) { toast('Géolocalisation indisponible'); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (posMarker) posMarker.setLatLng(ll);
    else posMarker = L.circleMarker(ll, { radius: 6, color: '#fff', weight: 1.5, fillColor: '#2f80ff', fillOpacity: 1 }).addTo(map);
    if (center) map.setView(ll, Math.max(map.getZoom(), 17));
  }, () => { if (center) toast('Position refusée ou indisponible'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}
$('btnLocate').addEventListener('click', () => locate(true));

// Boussole : nord en haut. leaflet-rotate : setBearing(b) tourne la carte de +b, donc le cap h est en haut avec b = -h.
const normB = x => ((x % 360) + 360) % 360, diffB = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
function setMapBearing(b, msg) { map.setBearing(b); current.bearing = b; syncCompass(); persist(); if (msg) toast(msg); }
$('btnNorth').addEventListener('click', () => setMapBearing(0, 'Nord en haut'));
$('btnAxisUp').addEventListener('click', () => { if (!sol || !sol.ok) return toast('Pas encore de trace'); setMapBearing(normB(-sol.cap), `Cap para (${hdg(sol.cap)}) vers le haut`); });
$('btnFit').addEventListener('click', () => { if (figurePoints().length > 1) fitFigure(); else toast('Place d\'abord la ZMT et le PTU'); });

// ---------- ZRT : import de tracés KML, KMZ ou GPX (affichage seulement) ----------
async function unzipFirst(buf, ext) { // lit le premier fichier d'un .kmz (zip) portant l'extension voulue
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let eo = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('zip');
  let p = dv.getUint32(eo + 16, true); const n = dv.getUint16(eo + 10, true);
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (name.toLowerCase().endsWith(ext)) {
      const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(ds, ds + csize);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('compression');
      const st = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(st).text();
    }
    p += 46 + nl + el + cl;
  }
  throw new Error('kml absent');
}
/* v0.52.0 (Henri) : couches importées (ZRT, zones de danger, autre) : aucune, une ou plusieurs ; chacune s'affiche ou se masque dans Affichage */
const LAYER_KINDS = { zrt: { t: 'ZRT', c: '#ff2020' }, danger: { t: 'Zone de danger', c: '#ff8c00' }, autre: { t: 'Autre', c: '#b388ff' } };
const layerKind = z => LAYER_KINDS[z.kind] || LAYER_KINDS.zrt;
function parseGeoJsonLines(txt) { const js = JSON.parse(txt), out = [], r5 = v => Math.round(v * 1e5) / 1e5;
  const ring = (c, closed) => { const p = (c || []).filter(a => Array.isArray(a) && isFinite(a[0]) && isFinite(a[1])).map(a => [r5(a[1]), r5(a[0])]); if (p.length > 1) { if (closed) p.closed = true; out.push(p); } };
  const geom = g => { if (!g) return; const t = g.type, c = g.coordinates; if (t === 'LineString') ring(c); else if (t === 'MultiLineString') c.forEach(l => ring(l)); else if (t === 'Polygon') c.forEach(r => ring(r, true)); else if (t === 'MultiPolygon') c.forEach(pg => pg.forEach(r => ring(r, true))); else if (t === 'GeometryCollection') (g.geometries || []).forEach(geom); };
  if (js.type === 'FeatureCollection') (js.features || []).forEach(f => geom(f && f.geometry)); else if (js.type === 'Feature') geom(js.geometry); else geom(js);
  return out; }
function parseTraces(txt) {
  const doc = new DOMParser().parseFromString(txt, 'text/xml'), lines = [], r5 = v => Math.round(v * 1e5) / 1e5;
  const all = tag => [...doc.getElementsByTagName('*')].filter(e => e.localName === tag);
  all('coordinates').forEach(c => { // KML : « lng,lat,alt lng,lat,alt … »
    const pts = c.textContent.trim().split(/\s+/).map(s => s.split(',').map(Number)).filter(a => a.length >= 2 && isFinite(a[0]) && isFinite(a[1])).map(a => [r5(a[1]), r5(a[0])]);
    if (pts.length > 1) { const closed = c.parentNode && c.parentNode.localName === 'LinearRing'; if (closed) pts.closed = true; lines.push(pts); }
  });
  ['trkseg', 'rte'].forEach(tag => all(tag).forEach(seg => { // GPX : traces et itinéraires
    const pts = [...seg.children].filter(e => e.localName === 'trkpt' || e.localName === 'rtept').map(e => [r5(+e.getAttribute('lat')), r5(+e.getAttribute('lon'))]).filter(a => isFinite(a[0]) && isFinite(a[1]));
    if (pts.length > 1) lines.push(pts);
  }));
  return lines;
}
function renderZrt() {
  const ul = $('zrtList'); ul.innerHTML = ''; if (!current.zrt.length) ul.innerHTML = '' /* v0.91.7 : la ligne « SUP AIP » de l'état dit déjà « aucun » */;
  current.zrt.forEach(z => {
    const li = document.createElement('li'); li.innerHTML = `<span class="zn"><b style="color:${layerKind(z).c}">${esc(layerKind(z).t)}</b> · ${esc(z.name)}${z.sup ? ` <small class="mut">${z.lines.length} zone${z.lines.length > 1 ? 's' : ''}${ZF.supPeriod(z.sup) ? ' · valable ' + esc(ZF.supPeriod(z.sup)) : ''}${z.lines.some(l => l.ed) ? ' · modifiée à la main' : ''}</small>` : ''}</span>`;
    if (z.sup) { const v = document.createElement('button'); v.textContent = '🔍'; v.title = 'Revoir et corriger les zones lues dans le SUP AIP'; v.onclick = () => ZF.ui.reverify(z); li.append(v); } /* v0.64.0 */
    const eye = document.createElement('button'); eye.textContent = z.show === false ? '🚫' : '👁'; eye.onclick = () => { z.show = z.show === false; delete z.tmpShow; Undo.mark(); persist(); fillInputs(); redraw(); };
    const del = document.createElement('button'); del.textContent = '🗑'; del.onclick = async () => { if (!(await ask(`Retirer la couche « ${z.name} » ?`))) return; current.zrt = current.zrt.filter(x => x.id !== z.id); ZF.binLayer(z); /* données gardées pour ↶ */ persist(); fillInputs(); redraw(); };
    li.append(eye, del); ul.append(li);
  });
}

// ---------- Images satellite (cache commun carte / PDF) ----------
const tileUrl = (z, x, y, src) => tileUrlOf(z, x, y, src); /* fonds.js */
/* ---------- Hors-ligne d'une zone (v0.32.0, demande d'Henri) : tout ce qui est fixe autour de la ZMT, dans un rayon de prm.offKm (200 km) :
   altitudes (tuiles Terrarium z12, celles du point haut et de la coupe), photos satellite et IGN (France) jusqu'au niveau 12 sur tout le
   rayon, plus fines (jusqu'au niveau 17) dans 5 km autour de la ZMT. Pas la météo (prévision, pas fixe). Tout passe par le même cache que
   la carte (le service worker sert ces tuiles sans réseau). Au-delà du niveau 12 sur 200 km : des centaines de milliers d'images, impossible. */
function tileXY(lat, lng, z) { const n = 2 ** z, r = lat * Math.PI / 180; return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) }; }
function tilesIn(c, R, z, url) { const out = [], a = tileXY(Calc.fromLocal(c, { x: -R, y: R }).lat, Calc.fromLocal(c, { x: -R, y: R }).lng, z), b = tileXY(Calc.fromLocal(c, { x: R, y: -R }).lat, Calc.fromLocal(c, { x: R, y: -R }).lng, z), n = 2 ** z;
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) { /* seulement les tuiles qui touchent le cercle */
    const lng0 = x / n * 360 - 180, lng1 = (x + 1) / n * 360 - 180, lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) * 180 / Math.PI, lat0 = lat(y + 1), lat1 = lat(y);
    const q = Calc.toLocal(c, { lat: Math.max(lat0, Math.min(lat1, c.lat)), lng: Math.max(lng0, Math.min(lng1, c.lng)) }); if (Math.hypot(q.x, q.y) <= R) out.push(url(z, x, y)); }
  return out; }
/* 28/12/2026 : ZMT des ISV du lieu (depuis la v0.89 le lieu n'en a plus : « Tout télécharger » était toujours refusé). z.offAt = celles du téléchargement,
   gardées pour supprimer ensuite les mêmes images même si une ZMT a bougé. */
function lieuZmts(z) { const out = []; [...(z.isvs || [])].sort((a, b) => (b.id === z.cur) - (a.id === z.cur)).forEach(i => { const p = i.ozmt; if (p && !out.some(q => Calc.dist(q, p) < 1000)) out.push({ lat: p.lat, lng: p.lng }); }); return out; }
function offlinePlan(z) {
  const C = z.offAt && z.offAt.length ? z.offAt : lieuZmts(z); if (!C.length) C.push(z.center); const c = C[0], src = Fonds.offlineSrc({ center: c }), R = Math.max(1, +prm.offKm || 200) * 1000, inFr = src.length > 1;
  const dem = tilesIn(c, R, DEM_Z, DEM_URL), sat = [];
  for (const b of src) /* v0.67.0 : + Plan IGN ; pas OpenTopoMap (téléchargement en masse interdit) */ { for (let k = 5; k <= 12; k++) sat.push(...tilesIn(c, R, k, (q, x, y) => tileUrl(q, x, y, b))); for (const q0 of C) for (let k = 13; k <= 17; k++) sat.push(...tilesIn(q0, 5000, k, (q, x, y) => tileUrl(q, x, y, b))); }
  return { dem, sat: [...new Set(sat)], inFr };
}
async function downloadOffline(id) {
  if (!('caches' in window)) { toast('Hors-ligne non pris en charge ici'); return; }
  if (dlProgress[id]) return;
  const z = id === current.id ? current : zones.find(x => x.id === id); if (!z) return;
  if (window.ISV_STANDALONE || !z.net || !(z.net.bg || z.net.alt)) { toast('Ce lieu n\'a pas le droit d\'aller sur Internet (Prépa ISV › Fichiers du lieu)'); return; } /* v0.64.0 */
  const offAt = lieuZmts(z); if (!offAt.length) { toast('Pose d\'abord la ZMT d\'une ISV de ce lieu'); return; }
  const P = offlinePlan(Object.assign({}, z, { offAt })); if (!z.net.alt) P.dem = []; if (!z.net.bg) P.sat = []; /* v0.64.0 : seulement ce que la zone a le droit de prendre sur Internet */ const mo = Math.round((P.dem.length * 110 + P.sat.length * 25) / 1024);
  if (!(await ask(`Tout télécharger pour « ${z.name} » dans un rayon de ${fmtInt(+prm.offKm || 200)} km autour de la ZMT ?\n• altitudes : ${fmtInt(P.dem.length)} tuiles\n• fonds de carte ${P.inFr ? '(satellite, photos IGN, Plan IGN)' : '(satellite)'} : ${fmtInt(P.sat.length)} images (détail fin à 5 km de la ZMT)\nEnviron ${fmtInt(mo)} Mo, en Wi-Fi de préférence. La météo n'est pas téléchargée (c'est une prévision).`, undefined, null, 'Télécharger'))) return;
  const list = P.dem.concat(P.sat), total = list.length; let done = 0, fail = 0; dlProgress[id] = `0/${fmtInt(total)}`; renderZones();
  const c = await caches.open(TILE_CACHE);
  const worker = async () => { while (list.length) { const u = list.shift();
    try { if (!(await c.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await c.put(u, r); else fail++; } } catch (e) { fail++; }
    done++; if (done % 50 === 0) { dlProgress[id] = `${fmtInt(done)}/${fmtInt(total)}`; renderZones(); } } };
  await ZF.withNet(['bg', 'alt'], () => Promise.all(Array.from({ length: 8 }, worker))); /* v0.64.0 : téléchargement demandé pour CETTE zone, même si la zone ouverte n'a pas Internet */
  delete dlProgress[id];
  const date = new Date().toLocaleDateString('fr-FR'), ok = fail < total * 0.01, i = zones.findIndex(x => x.id === id);
  if (ok) { if (i >= 0) { zones[i].offline = date; zones[i].offAt = offAt; store.set('isv.zones', zones); } if (current.id === id) { current.offline = date; current.offAt = offAt; persist(); } }
  renderZones();
  toast(ok ? `« ${z.name} » disponible hors-ligne${fail ? ` (${fail} images manquantes)` : ''}` : `« ${z.name} » : ${fmtInt(fail)} images manquées, relance pour compléter (ce qui est déjà là est gardé)`);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
async function removeOffline(id) {
  const z = id === current.id ? current : zones.find(x => x.id === id); if (!z) return;
  if (!(await ask(`Supprimer le hors-ligne de « ${z.name} » ? La zone reste enregistrée ; la carte et les altitudes ne viendront plus que d'Internet.`))) return;
  const keep = new Set(); zones.filter(x => x.id !== id && x.offline && (x.offAt || lieuZmts(x).length)).forEach(x => { const P = offlinePlan(x); P.dem.concat(P.sat).forEach(u => keep.add(u)); });
  const P = offlinePlan(z), c = await caches.open(TILE_CACHE); let n = 0;
  for (const u of P.dem.concat(P.sat)) if (!keep.has(u) && await c.delete(u)) n++;
  const i = zones.findIndex(x => x.id === id); [z, zones[i], current.id === id ? current : null].forEach(x => { if (x) { x.offline = null; delete x.offAt; } });
  store.set('isv.zones', zones); persist(); renderZones(); toast(`Hors-ligne supprimé (${fmtInt(n)} images)`);
}
async function getTileBlob(url) {
  // Réponse lisible (CORS) obligatoire pour pouvoir dessiner l'image dans le PDF
  if ('caches' in window) {
    try {
      const c = await caches.open(TILE_CACHE); const hit = await c.match(url);
      if (hit && hit.type !== 'opaque') return await hit.blob();
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) { c.put(url, r.clone()).catch(() => {}); return await r.blob(); }
    } catch (e) { /* on tente sans cache */ }
  }
  const r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw new Error('tuile'); return r.blob();
}

// ---------- Export GPX ----------
/* v0.59.0 (Henri, 01/12, vidéo CASPER NG / trace-isv sur son téléphone + GPX CASPER) : son appli de téléphone n'affiche pas les points
   d'un itinéraire (<rte>), seulement les <wpt> et les lignes. Donc, comme CASPER : chaque point de passage est aussi un <wpt>, symbole
   « Waypoint » (étoile sur son téléphone), nommé par sa hauteur (avec -MINI) ; PTU en étoile ; zones de posé et ZMT avec le symbole
   de Param (prm.gpxZoneSym, « Waypoint » par défaut : la cible n'est pas encore identifiée) ; trace en itinéraire seul (plus de
   trace en double) ; vecteur = UNE ligne sans nom avec un petit trait à DROITE du sens de vol pour chaque sortie (prm.gpxTick m),
   plus de points DEBUT LARG, P1…, FIN LARG ; formes libres = une ligne chacune. Zone de relaxation non exportée (Henri). */
/* ===== v0.66.0 (Henri, 08/12/2026) : ZPN (zone de perte de niveau) et ZDR (zone de descente rapide) =====
   Deux dessins FACULTATIFS à côté de la trace (géométrie dans zpn.js), propres à chaque ISV (donc à chaque équipe d'un passage) :
   I.zx = { zpn: { h, off }, zdr: { h1, h2, off }, side } — une zone absente n'est pas prévue. zdr.h1 / h2 à null = valeur par défaut
   suivie (départ : premier point de passage au moins prm.zdrDrop m sous OUV ; fin : départ de la ZPN si elle est prévue, sinon
   prm.zdrEnd). side = côté de la ZPN ('R' droite / 'L' gauche en regardant vers la ZMT) ; absent = celui de la main de la PTU. La ZDR
   est TOUJOURS du côté opposé à la ZPN, même sans ZPN : un seul réglage pour les deux, modifiable depuis l'une ou l'autre.
   Elles se calculent à partir de la trace : elles la suivent si elle bouge, sans étape « à revérifier ».
   Prévue ET affichée (interrupteur d'Affichage) : carte, carte du PDF, ligne du Briefing. La liste du GPX les contient dès qu'elles
   sont prévues, cochées seulement si elles sont affichées. */
var zxOpen = null; /* zone en cours de réglage ('zpn' | 'zdr') : bandeau #zxBar ouvert */
const ZX_T = { zpn: ['ZPN', 'zone de perte de niveau'], zdr: ['ZDR', 'zone de descente rapide'] };
const zxMarks = s => s.trace.slice(1, -1).filter(p => !p.saut).map(p => pha(p)); /* v0.72.0 : pas les deux bouts d'une marche (SAUT) */ /* points de passage : ni le haut de la trace, ni le PTU (v0.69.0 : leurs noms, lus à l'Alpha) */
/* v0.69.0 : ZPN et ZDR repérées par les NOMS des points (lecture de l'Alpha) : zpn.js reçoit la trace avec h = lecture */
const zxSol = s => Object.assign({}, s, { trace: s.trace.map(p => Object.assign({}, p, { h: pha(p) })), hOpen: pha(s.trace[0]) });
const zpnSide = (I, s) => { const v = (I.zx || {}).side; return v === 'R' ? 1 : v === 'L' ? -1 : handOf(s, I) === 'gauche' ? -1 : 1; };
function zxCalc(I, s) { I = I || isv(); s = s || sol; const out = { zpn: null, zdr: null }, z = I.zx; if (!z || !s || !s.ok || typeof ZX === 'undefined') return out; s = zxSol(s);
  const side = zpnSide(I, s);
  if (z.zpn) out.zpn = ZX.zpn(s.trace, { h: +z.zpn.h, off: +z.zpn.off, span: +prm.zpnSpan || 500, step: +prm.zpnStep || 100, side });
  if (z.zdr) { const h1 = z.zdr.h1 != null ? +z.zdr.h1 : ZX.zdrStart(zxMarks(s), s.hOpen, Math.max(0, +prm.zdrDrop || 0)), h2 = z.zdr.h2 != null ? +z.zdr.h2 : z.zpn ? +z.zpn.h : +prm.zdrEnd || 1500;
    out.zdr = h1 == null ? { ok: false, err: `Ouverture trop basse : aucun point de passage au moins ${fmtInt(+prm.zdrDrop || 0)} m sous le point OUV (${fmtInt(s.hOpen)} m).` } : ZX.zdr(s.trace, { h1, h2, off: +z.zdr.off, ang: +prm.zdrAng || 30, side: -side });
    Object.assign(out.zdr, { h1e: h1, h2e: h2 }); }
  return out; }
function zxMid(line) { let L = 0; for (let i = 1; i < line.length; i++) L += Calc.dist(line[i - 1], line[i]); return Calc.pointAt(line, L / 2); }
const zxSideT = v => (v > 0 ? 'droite' : 'gauche');
/* Briefing › Consignes para : mêmes mots dans le même ordre pour les deux (Henri) — côté, points, écart */
function zxBrief(I, s) { const Z = zxCalc(I, s), R = [];
  const see = k => ` <button class="seept seezx" data-k="${k}">🗺 Voir sur la carte</button>`; /* v0.66.8 (Henri) : comme les points de l'ISV ; le PDF retire les boutons */
  if (Z.zdr && Z.zdr.ok && current.show.zdr) R.push(['ZDR', `À ${zxSideT(Z.zdr.side)} de la trace, du point ${fmtInt(Z.zdr.h1)} au point ${fmtInt(Z.zdr.h2)}, à ${fmtInt(Z.zdr.off)} m${see('zdr')}`]);
  if (Z.zpn && Z.zpn.ok && current.show.zpn) R.push(['ZPN', `À ${zxSideT(Z.zpn.side)} de la trace, à partir du point ${fmtInt(Z.zpn.h)}, à ${fmtInt(Z.zpn.off)} m${see('zpn')}`]);
  return R; }
function zxDraw(SH) {
  /* bandeau ouvert : il suit ce qui change sous lui (zone annulée par ↶, trace raccourcie ou rallongée en glissant le vecteur) */
  if (zxOpen) { const I0 = isv(), sg = sol && sol.ok ? `${sol.trace.length}|${Math.round(sol.trace[0].h)}|${I0.id}` : ''; if (!(I0.zx && I0.zx[zxOpen]) || !sg) { zxOpen = null; $('zxBar').classList.add('hidden'); syncStepBar(); } else if (sg !== zxSig) zxSync(); }
  if (!sol || !sol.ok) return; const Z = zxCalc(), k0 = sol.trace.length - 1, a = map.latLngToContainerPoint(LL(sol.trace[0])), b = map.latLngToContainerPoint(LL(sol.trace[k0])), flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
  ['zdr', 'zpn'].forEach(k => { const r = Z[k], on = zxOpen === k; if (!r || !r.ok || (!SH[k] && !on)) return; const P = r.line.map(LL);
    L.polyline(P, { color: '#000', weight: 6, opacity: .5, interactive: false, lineJoin: 'round' }).addTo(fig);
    L.polyline(P, { color: on ? '#ffd400' : C_TRACE, weight: 2.6, dashArray: '9 6', interactive: false, lineJoin: 'round' }).addTo(fig);
    if (!placing) gest(L.polyline(P, { color: '#000', weight: 22, opacity: 0, bubblingMouseEvents: false }).addTo(fig), () => selSet(selZx(k)), () => selZx(k).menu()); /* v0.90.0 : toucher = sélectionner ; réglage par le menu (avant : toucher = rouvrir le bandeau de réglage) */
    /* noms et hauteurs seulement quand la zone est assez grande à l'écran pour être lue (en vue d'ensemble : les lignes seules) */
    const px = P.map(q => map.latLngToContainerPoint(q)); let len = 0; for (let i = 1; i < px.length; i++) len += px[i].distanceTo(px[i - 1]); if (len < 70 && !on) return;
    if (k === 'zdr') lbl(zxMid(r.line), 'ZDR').addTo(fig);
    else { const n = r.pts.length, e = r.pts[n - 1], f = r.pts[n - 2]; lbl({ lat: e.lat + (e.lat - f.lat) * 0.7, lng: e.lng + (e.lng - f.lng) * 0.7 }, 'ZPN').addTo(fig); /* nom au-delà du dernier point, là où il y a de la place */ let last = null;
      r.pts.forEach((q, i) => { const c = map.latLngToContainerPoint(LL(q)), show = !last || c.distanceTo(last) >= (flat ? 26 : 20) || i === r.pts.length - 1; if (show) last = c;
        L.marker(LL(q), { interactive: false, icon: dotIcon(C_TRACE, 7, show ? fmtInt(q.h) : '', flat ? ' up' : '') }).addTo(fig); }); } }); }
/* Prépa ISV : les deux cases et leur état */
function zxFill() { try { zxFormFill(); } catch (e) { console.error(e); } const I = isv(), Z = zxCalc(); ['zdr', 'zpn'].forEach(k => { const c = $('x_' + k), on = !!(I.zx && I.zx[k]), r = Z[k]; if (!c) return; c.checked = on; $('x_' + k + 'E').classList.add('hidden'); /* v0.91.9 : réglages dans l'étape, plus de bouton Régler */
    const st = $('x_' + k + 'S'); st.textContent = !on ? '' : !sol || !sol.ok ? 'en attente de la trace' : r && !r.ok ? '⚠️ ' + r.err : k === 'zdr' ? `à ${zxSideT(r.side)}, du point ${fmtInt(r.h1)} au point ${fmtInt(r.h2)}, à ${fmtInt(r.off)} m` : `à ${zxSideT(r.side)}, à partir du point ${fmtInt(r.h)}, à ${fmtInt(r.off)} m`;
    st.classList.toggle('warn', !!(on && r && !r.ok)); }); }
/* Prévoir une zone : valeurs par défaut, côté par défaut, carte recentrée sur son départ SANS changer le zoom, bandeau de réglage ouvert */
function zxPlan(k) { compute(); if (!sol || !sol.ok) { fillInputs(); return toast('Pose d\'abord la ZMT et le PTU : la ZDR et la ZPN se calculent à partir de la trace.'); }
  const I = isv(); I.zx = I.zx || {};
  if (!I.zx[k]) I.zx[k] = k === 'zpn' ? { h: +prm.zpnH || 1500, off: +prm.zpnOff || 400 } : { h1: null, h2: null, off: +prm.zdrOff || 200 };
  current.show[k] = true; persist(); zxEdit(k, true); } /* v0.91.9 : ouvre l'étape dépliée avec ses réglages */
/* v0.91.9 (Henri, 22/12) : plus de bandeau de réglage (#zxBar) : départ, fin, côté et écart sont DANS l'étape ZDR / ZPN de Prépa ISV ;
   « Régler » ouvre l'étape dépliée et recentre la carte sur le départ ; la feuille se réduit (poignée) pour voir la carte en même temps. */
function zxEdit(k, center) { const I = isv(); if (!I.zx || !I.zx[k]) return; closeShowPop(); const r = zxCalc()[k];
  if (center && r && r.ok) map.panTo(LL(r.start), { animate: false });
  redraw(); fillInputs(); stepOpenTo(k); }
function zxFormBuild() { ['zdr', 'zpn'].forEach(k => { const st = $('x_' + k + 'S'); if (!st || document.getElementById('zxF_' + k)) return; const f = document.createElement('div'); f.id = 'zxF_' + k; f.className = 'zxF hidden';
    f.innerHTML = `<div class="zg"><label>Départ<select class="h1"></select></label>${k === 'zdr' ? '<label>Fin<select class="h2"></select></label>' : ''}<label class="zside">Côté<span class="seg"><button data-s="1">Droite</button><button data-s="-1">Gauche</button></span></label><label class="zoff">Écart (m)<input class="off" inputmode="numeric"></label></div><p class="zmsg"></p>`; /* v0.92.0 (Henri) : pas de Supprimer, décocher suffit */
    st.after(f);
    const set = fn => { const I = isv(), z = I.zx && I.zx[k]; if (!z) return; fn(z, I); persist(); redraw(); fillInputs(); syncSteps(); };
    f.querySelector('.h1').addEventListener('change', e => { const v = +e.target.value; set(z => { if (k === 'zpn') z.h = v; else { z.h1 = v; if (z.h2 != null && z.h2 >= v) z.h2 = null; } }); });
    if (k === 'zdr') f.querySelector('.h2').addEventListener('change', e => { const v = +e.target.value; set(z => { z.h2 = v; }); });
    f.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { const v = +b.dataset.s, I = isv(); if (!I.zx || !sol || !sol.ok) return; const cur = zpnSide(I, sol) * (k === 'zpn' ? 1 : -1); if (cur === v) return; set((z, I2) => { I2.zx.side = (k === 'zpn' ? v : -v) > 0 ? 'R' : 'L'; }); }));
    f.querySelector('.off').addEventListener('change', e => { const v = Math.round(+String(e.target.value).replace(',', '.')); set(z => { if (v >= 10 && v <= 5000) z.off = v; }); });
  }); }
function zxFormFill() { zxFormBuild(); const I = isv(), Z = zxCalc(), ok = sol && sol.ok;
  ['zdr', 'zpn'].forEach(k => { const f = document.getElementById('zxF_' + k); if (!f) return; const z = I.zx && I.zx[k]; f.classList.toggle('hidden', !z || !ok); if (!z || !ok) return;
    const r = Z[k], M = zxMarks(sol), top = pha(sol.trace[0]), step = +prm.zpnStep || 100, o = k === 'zpn' ? 'zdr' : 'zpn', sd = zpnSide(I, sol) * (k === 'zpn' ? 1 : -1);
    const fill = (el, L, v) => { if (document.activeElement === el) return; el.textContent = ''; const all = L.slice(); if (v != null && !all.some(h => Math.abs(h - v) < 0.5)) all.push(v); all.sort((a, b) => b - a).forEach(h => { const op = document.createElement('option'); op.value = h; op.textContent = fmtInt(h) + (L.some(x => Math.abs(x - h) < 0.5) ? '' : ' (hors trace)'); el.append(op); }); if (v != null) el.value = String(all.find(h => Math.abs(h - v) < 0.5)); };
    if (k === 'zpn') fill(f.querySelector('.h1'), M.filter(h => h + step <= top + 1e-6), +z.h);
    else if (r) { fill(f.querySelector('.h1'), M, r.h1e); fill(f.querySelector('.h2'), M.filter(h => r.h1e == null || h < r.h1e - 0.5), r.h2e); }
    f.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', +b.dataset.s === sd)); const off = f.querySelector('.off'); if (document.activeElement !== off) off.value = Math.round(+z.off);
    const m = f.querySelector('.zmsg'), other = I.zx[o] && Z[o] && Z[o].ok; m.textContent = r && !r.ok ? '⚠️ ' + r.err : other ? `La ${ZX_T[o][0]} est à ${zxSideT(-sd)} (changer le côté de l'une bascule l'autre).` : ''; m.classList.toggle('warn', !!(r && !r.ok)); }); }
function zxClose() { if (!zxOpen) return; zxOpen = null; $('zxBar').classList.add('hidden'); redraw(); fillInputs(); syncSteps(); }
function zxDel(k) { const I = isv(); if (I.zx) { delete I.zx[k]; if (!I.zx.zpn && !I.zx.zdr) delete I.zx; } persist(); if (zxOpen === k) zxClose(); else { redraw(); fillInputs(); syncSteps(); } }
/* Bandeau de réglage en bas de l'écran (pas une fenêtre : la carte reste visible et manipulable). Départ et fin : listes des points de
   passage de la trace ; côté : deux boutons (changer le côté d'une zone bascule l'autre) ; écart en mètres. */
let zxFlip = false, zxSig = ''; /* zxFlip : le côté vient d'être changé dans ce bandeau (« la ZPN passe à gauche ») ; zxSig : trace pour laquelle les listes ont été remplies */
function zxSync() { const bar = $('zxBar'), k = zxOpen, I = isv(), z = k && I.zx && I.zx[k];
  if (!k || !z || !sol || !sol.ok) { if (zxOpen) { zxOpen = null; syncStepBar(); } bar.classList.add('hidden'); return; }
  zxSig = `${sol.trace.length}|${Math.round(sol.trace[0].h)}|${I.id}`;
  const Z = zxCalc(), r = Z[k], M = zxMarks(sol), top = pha(sol.trace[0]), step = +prm.zpnStep || 100, o = k === 'zpn' ? 'zdr' : 'zpn', sd = zpnSide(I, sol) * (k === 'zpn' ? 1 : -1);
  const fill = (el, L, v) => { el.textContent = ''; const all = L.slice(); if (v != null && !all.some(h => Math.abs(h - v) < 0.5)) all.push(v); all.sort((a, b) => b - a).forEach(h => { const op = document.createElement('option'); op.value = h; op.textContent = fmtInt(h) + (L.some(x => Math.abs(x - h) < 0.5) ? '' : ' (hors trace)'); el.append(op); }); if (v != null) el.value = String(all.find(h => Math.abs(h - v) < 0.5)); };
  $('zxT').textContent = `${ZX_T[k][0]} · ${ZX_T[k][1]}`;
  if (k === 'zpn') { fill($('zxH1'), M.filter(h => h + step <= top + 1e-6), +z.h); $('zxH2L').classList.add('hidden'); }
  else { const h1 = r.h1e, h2 = r.h2e; fill($('zxH1'), M, h1); fill($('zxH2'), M.filter(h => h1 == null || h < h1 - 0.5), h2); $('zxH2L').classList.remove('hidden'); }
  $('zxR').classList.toggle('on', sd > 0); $('zxL').classList.toggle('on', sd < 0); $('zxOff').value = Math.round(+z.off);
  const m = $('zxMsg'), other = I.zx[o] && Z[o] && Z[o].ok;
  m.textContent = r && !r.ok ? '⚠️ ' + r.err : other ? `La ${ZX_T[o][0]} ${zxFlip ? 'passe' : 'est'} à ${zxSideT(-sd)}.` : ''; m.classList.toggle('warn', !!(r && !r.ok));
  bar.classList.remove('hidden'); avoidQuick(bar); }
function zxSet(fn) { const k = zxOpen, I = isv(), z = k && I.zx && I.zx[k]; if (!z) return; fn(z, I, k); persist(); redraw(); zxSync(); fillInputs(); }
$('zxH1').addEventListener('change', e => { zxFlip = false; zxSet((z, I, k) => { const v = +e.target.value; if (k === 'zpn') z.h = v; else { z.h1 = v; if (z.h2 != null && z.h2 >= v) z.h2 = null; } }); e.target.blur(); });
$('zxH2').addEventListener('change', e => { zxFlip = false; zxSet(z => { z.h2 = +e.target.value; }); e.target.blur(); });
[['zxR', 1], ['zxL', -1]].forEach(([id, v]) => $(id).addEventListener('click', () => { const k = zxOpen, I = isv(); if (!k || !I.zx) return; const cur = zpnSide(I, sol) * (k === 'zpn' ? 1 : -1); if (cur === v) return;
  zxFlip = true; zxSet((z, I2) => { I2.zx.side = (k === 'zpn' ? v : -v) > 0 ? 'R' : 'L'; }); }));
$('zxOff').addEventListener('change', e => { zxFlip = false; const v = Math.round(+String(e.target.value).replace(',', '.')); zxSet(z => { if (v >= 10 && v <= 5000) z.off = v; }); e.target.blur(); });
$('zxDel').addEventListener('click', () => { if (zxOpen) zxDel(zxOpen); });
$('zxOk').addEventListener('click', () => { const k = zxOpen; if (!k) return; zxFlip = false; const st = STEPS.find(x => x.id === k); zxClose(); if (st && stepState(st) !== 'done') stepSet(k, 'done'); });
['zdr', 'zpn'].forEach(k => { $('x_' + k).addEventListener('change', e => { if (e.target.checked) zxPlan(k); else zxDel(k); }); $('x_' + k + 'E').addEventListener('click', () => zxEdit(k, true)); });
/* boutons du pas à pas : la zone est facultative → « Prévoir » ou « Sans » ; une fois prévue : « Régler » et « Fait » */
function zxStepBtns(k) { const on = !!(isv().zx && isv().zx[k]), T = ZX_T[k][0];
  return on ? [['✓ Fait', () => { stepSet(k, 'done'); seeZx(k); }, 'ok']] : /* v0.94.23 (Henri, 26/12) : « Fait » ferme Prépa ISV et montre la zone sur la carte (début de la ZDR, ZPN entière) */ /* v0.92.1 (Henri) : plus de « Aller » (cocher recentre déjà la carte sur le départ) */ [[`Prévoir la ${T}`, () => zxPlan(k), 'go'], [`Sans ${T}`, () => stepSet(k, 'done')]]; }

/* v0.65.0 (Henri, 08/12/2026) : « Export GPX » ouvre la liste de TOUT ce que contient le fichier, élément par élément, tout coché à
   chaque ouverture ; ce qui est décoché n'est pas écrit. gpxItems() est la SEULE source : la liste affichée et le fichier en sortent
   tous les deux (ne jamais écrire dans le GPX quelque chose qui n'est pas dans cette liste). sec = place imposée par le format GPX :
   0 points, 1 itinéraire, 2 lignes. Décocher un point de passage retire son étoile ; la ligne de la trace, elle, garde tous ses sommets. */
const GPX_G = { wp: 'Points de passage de la trace', alt: 'Zones de posé alternatives', zd: 'Zones délicates', sum: 'Sommets', free: 'Points libres', shp: 'Formes libres' };
const GPX_ORD = ['vec', 'ouv', 'trace', 'wp', 'zdr', 'zpn', 'ptu', 'zmt', 'alt', 'zd', 'sum', 'free', 'shp']; /* ordre de la liste : celui du saut */
/* v0.66.0 (Henri, 08/12) : la liste contient tout ce qui est PRÉVU ; à chaque ouverture, est coché ce qui est AFFICHÉ et décoché ce qui est
   masqué dans Affichage. Interrupteur dont dépend chaque famille (OUV et les points de passage vont avec la trace) : */
const GPX_SK = { vec: 'vec', ouv: 'trace', trace: 'trace', wp: 'trace', zdr: 'zdr', zpn: 'zpn', ptu: 'ptu', zmt: 'ptu', alt: 'alt', zd: 'sum', sum: 'sum', free: 'free', shp: 'shape' };
/* v0.94.34 : « Solenzara - Solenzara · … » dans le GPX et « …_Solenzara_Solenzara_… » dans les noms de fichiers → le nom de l'ISV seul s'il commence par le lieu (comme le titre du PDF, v0.91.6) */
function isvFull(I) { I = I || isv(); const n = String(I.name || ''); return n.startsWith(current.name || '\u0000') ? n : `${current.name} - ${n}`; }
function gpxLayOff(k) { const I = isv(), o = k.startsWith('pt') ? (I.points || []).find(p => 'pt' + p.id === k) : (I.shapes || []).find(f => 'sh' + f.id === k); return !!(o && !layShown(o.lay)); } /* v0.90.0 */
function gpxItems() {
  const I = isv(), s = sol, x = t => esc(t).replace(/'/g, '&apos;'), ll = p => `lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}"`;
  const wpt = (p, name, sym, ele) => `  <wpt ${ll(p)}>${ele != null ? `<ele>${Math.round(ele)}</ele>` : ''}<name>${x(name)}</name><sym>${x(sym)}</sym></wpt>\n`;
  const col = (tag, c) => c ? `<extensions><gpxx:${tag}><gpxx:DisplayColor>${c}</gpxx:DisplayColor></gpxx:${tag}></extensions>` : '';
  const trk = (name, pts, color) => `  <trk><name>${x(name)}</name>${col('TrackExtension', color)}<trkseg>\n` + pts.map(p => `    <trkpt ${ll(p)}></trkpt>\n`).join('') + `  </trkseg></trk>\n`;
  const MI = traceMini(), tn = (p, i) => p.saut ? sautName(p) : (i === s.trace.length - 1 ? 'PTU' : String(Math.round(pha(p)))) + miniTag(MI, i); /* v0.72.0 : point SAUT */
  const STAR = 'Waypoint', ZSYM = String(prm.gpxZoneSym || '').trim() || STAR, ouv = s.attachOuv || s.trace[0];
  const A = [], add = (k, g, t, d, sec, xml, hid) => A.push({ k, g, t, d, sec, xml, hid }); /* hid : morceau d'un élément déjà listé (même clé), pas de ligne à lui */
  // Points : ZMT et zones de posé (cible si le symbole est connu), OUV, points de passage et PTU (étoiles), autres points
  if (zmtOf()) add('zmt', 'zmt', 'ZMT', 'zone de mise à terre', 0, wpt(zmtOf(), 'ZMT', ZSYM, zmtElev()));
  add('ouv', 'ouv', 'OUV', 'point d\'ouverture', 0, wpt(ouv, 'OUV', 'Flag, Blue', s.elev0 + s.hOpen));
  s.trace.forEach((p, i) => { if (i === s.trace.length - 1 || (i === 0 && Calc.dist(p, ouv) < 300) || p.saut === 2) return; /* le haut de la trace = OUV (à quelques dizaines de mètres près quand le vecteur a glissé) */ add('wp' + i, 'wp', tn(p, i), p.saut ? sautRule(p) : 'point de passage', 0, wpt(p, tn(p, i), STAR, s.elev0 + (p.saut ? s.trace[i - 1].h : p.h))); });
  add('ptu', 'ptu', 'PTU', 'point d\'entrée', 0, wpt(I.ptu, 'PTU', STAR, s.elev0 + I.hPtu));
  I.points.forEach(pt => { const alt = pt.kind === 'alt', g = alt ? 'alt' : pt.kind === 'zd' ? 'zd' : pt.auto === 'S' ? 'sum' : 'free', nm = pointLabel(pt) || (alt ? 'ZMT ALT' : 'POINT');
    add('pt' + pt.id, g, nm, alt ? 'zone de posé alternative' : pt.kind === 'zd' ? 'zone délicate' + (pt.role === 'deb' ? ' (début)' : pt.role === 'fin' ? ' (fin)' : '') : pt.auto === 'S' ? 'sommet' : 'point libre', 0, wpt(pt, nm, alt ? ZSYM : 'Pin, Blue', pt.elev)); });
  // Trace : itinéraire de l'ouverture terminée au PTU (lu comme une ligne par son téléphone, comme celui de CASPER)
  add('trace', 'trace', 'Trace', 'ligne de l\'ouverture au PTU', 1, `  <rte><name>${x('TRACE ' + I.name)}</name>${col('RouteExtension', 'Magenta')}\n` + s.trace.map((p, i) => p.saut === 1 ? '' : `    <rtept ${ll(p)}><ele>${Math.round(s.elev0 + p.h)}</ele><name>${x(tn(p, i))}</name><sym>${STAR}</sym></rtept>\n`).join('') + `  </rte>\n`);
  // Vecteur : une ligne, un trait à droite du sens de vol à chaque sortie
  { const g = s.vec.green, d = Calc.toLocal(g, s.vec.red), n = Math.hypot(d.x, d.y) || 1, r = { x: d.y / n, y: -d.x / n }, Lt = Math.max(5, +prm.gpxTick || 80), V = [g];
    s.vec.exits.forEach(e => { V.push(e, Calc.fromLocal(e, { x: r.x * Lt, y: r.y * Lt }), e); }); V.push(s.vec.red);
    add('vec', 'vec', 'Vecteur de largage', `ligne, un trait par sortie (${s.vec.exits.length})`, 2, trk('VECTEUR', V, 'White')); } /* v0.94.34 : la ligne n'avait pas de nom */
  // v0.66.0 : ZDR (une ligne) et ZPN (une ligne + ses points nommés par leur hauteur), une seule case chacune
  { const Z = zxCalc(I, s);
    if (Z.zdr && Z.zdr.ok) add('zdr', 'zdr', 'ZDR', `zone de descente rapide, du point ${fmtInt(Z.zdr.h1)} au point ${fmtInt(Z.zdr.h2)}`, 2, trk('ZDR', Z.zdr.line, 'Magenta'));
    if (Z.zpn && Z.zpn.ok) { add('zpn', 'zpn', 'ZPN', `zone de perte de niveau, ligne et ${Z.zpn.pts.length} points`, 2, trk('ZPN', Z.zpn.line, 'Magenta'));
      add('zpn', 'zpn', '', '', 0, Z.zpn.pts.map(q => wpt(q, 'ZPN-' + Math.round(q.h), STAR, s.elev0 + q.h)) /* v0.94.34 : « 1500 », « 2000 » portaient le même nom que des points de la trace (un GPS écrase ou renomme les doublons) */.join(''), true); } }
  // Formes libres : une ligne chacune
  (I.shapes || []).forEach(f => { const P = shpLine(f); if (P.length > 1) add('sh' + f.id, 'shp', f.name || SHP_T[f.type], 'forme libre' + (f.name ? ' : ' + SHP_T[f.type].toLowerCase() : ''), 2, trk(f.name || '', P, 'White')); });
  return A;
}
/* off : ensemble des clés décochées (rien = tout exporter) */
function gpxText(off) {
  const I = isv(), x = t => esc(t).replace(/'/g, '&apos;'), A = gpxItems().filter(a => !(off && off.has(a.k)));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="trace-isv ${VERSION}" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3">\n` +
    `  <metadata><name>${x(isvFull(I))}</name><time>${new Date().toISOString()}</time></metadata>\n` + [0, 1, 2].map(sec => A.filter(a => a.sec === sec).map(a => a.xml).join('')).join('') + '</gpx>\n';
}
/* Liste à cocher : un groupe (case qui coche ou décoche tous ses éléments) dès qu'une famille a au moins deux éléments */
function gpxPick() { return new Promise(res => {
  const A0 = gpxItems(), A = A0.filter(a => !a.hid), box = $('gxList'), dlg = $('gpxDlg'), off = new Set(A.filter(a => (a.g === 'free' || a.g === 'shp') ? gpxLayOff(a.k) : current.show[GPX_SK[a.g]] === false).map(a => a.k)); box.innerHTML = ''; /* v0.66.0 : décoché d'office = masqué dans Affichage */
  const row = (cls, t, d) => { const l = document.createElement('label'); l.className = 'chk ' + cls; l.innerHTML = `<input type="checkbox" checked><span>${esc(t)}</span>${d ? `<small>${esc(d)}</small>` : ''}`; box.append(l); return l.firstChild; };
  const heads = [], sync = () => { heads.forEach(h => { const n = h.L.filter(a => !off.has(a.k)).length; h.c.checked = n > 0; h.c.indeterminate = n > 0 && n < h.L.length; }); const n = A.length - off.size; $('gxOk').textContent = `Exporter (${n})`; $('gxOk').disabled = !n; };
  const set = (L, on) => { L.forEach(a => { on ? off.delete(a.k) : off.add(a.k); a.c.checked = on; }); sync(); };
  GPX_ORD.forEach(g => { const L = A.filter(a => a.g === g); if (!L.length) return; const grp = !!GPX_G[g] && L.length > 1;
    if (grp) { const c = row('grp', `${GPX_G[g]} (${L.length})`, ''); heads.push({ c, L }); c.addEventListener('change', () => set(L, c.checked)); }
    L.forEach(a => { a.c = row(grp ? 'sub' : '', a.t, grp && g !== 'zd' && g !== 'shp' ? '' : a.d); a.c.checked = !off.has(a.k); /* sous un titre de groupe, le type ne se répète pas */ a.c.addEventListener('change', () => { a.c.checked ? off.delete(a.k) : off.add(a.k); sync(); }); }); });
  const done = v => { dlg.classList.add('hidden'); $('gxOk').onclick = $('gxCancel').onclick = $('gxAll').onclick = $('gxNone').onclick = null; res(v); };
  $('gxAll').onclick = () => set(A, true); $('gxNone').onclick = () => set(A, false); $('gxHint').textContent = off.size ? 'Coché : ce qui est affiché sur la carte. Décoché : ce qui est masqué dans Affichage. Tu peux changer avant d\'exporter.' : 'Tout est coché : tout est affiché sur la carte. Décoche ce que tu ne veux pas dans le fichier.'; $('gxCancel').onclick = () => done(null); $('gxOk').onclick = () => done(off);
  sync(); dlg.classList.remove('hidden'); box.scrollTop = 0; }); }
let pdfFile = null;
function fileReady(file, note) { pdfFile = file; $('pdfName').textContent = file.name + (note || ''); $('pdfReady').classList.remove('hidden');  $('pdfPreview').classList.toggle('hidden', !/\.(pdf|txt)$/i.test(file.name)); }
$('btnGpx').addEventListener('click', async () => {
  compute(); if (!sol || !sol.ok) return toast(sol && sol.err ? sol.err : 'Pas encore de trace');
  const off = await gpxPick(); if (!off) return;
  fileReady(new File([gpxText(off)], `${dateStamp()}_Trace_ISV_${safeName(isvFull())}.gpx`, { type: 'application/gpx+xml' }));
});

/* ---------- Feuille de route .txt (v0.45.0, Henri — exigence « Black Out » : naviguer sans GPS, au cap, à la distance et au temps) ----------
   Une feuille par couple voile + MTE de l'équipe. La route, les points (tous les 500 m de hauteur) et le cap sont ceux de la trace :
   les mêmes pour tous. Ce qui change d'un couple à l'autre, c'est le TEMPS de chaque tronçon (sa propre vitesse, corrigée de la
   densité et de sa MTE, marge sur le vent comprise) et sa réserve de hauteur. Pour le couple le moins performant, on retrouve
   exactement les temps de la trace (même calcul que Calc.trace, tronçon par tronçon). */
function usedCouples() {
  const I = isv(), out = [];
  I.team.forEach((p, i) => { const c = prm.canopies.find(q => q.id === p.canopy) || prm.canopies[0], m = +p.mte > 0 ? +p.mte : MTE_DEF, key = c.id + '|' + m; let u = out.find(x => x.key === key);
    if (!u) { const r = Calc.canRef(c); out.push(u = { key, c, mte: m, vx: r.vx * (1 - (sol.perf || 0)) /* v0.61.0 : marge sur les performances de voile, comme Calc */, vz: r.vz, mk: Math.sqrt(m / Calc.MTE_REF), idx: [] }); } u.idx.push(i); });
  return out;
}
function legTimes(u) { /* par tronçon de la trace (du haut vers le bas) : longueur, temps de ce couple, hauteur qu'il perd à pleine finesse */
  const T = sol.trace, e0 = sol.elev0, mg = sol.margin || 0, out = [];
  for (let i = 1; i < T.length; i++) { const up = T[i - 1], lo = T[i], d = Calc.toLocal(up, lo), L = Math.hypot(d.x, d.y), ux = L ? d.x / L : 0, uy = L ? d.y / L : 0;
    const W = Calc.windMean(F, lo.lat, lo.lng, e0 + lo.h, e0 + up.h), kv = u.mk * Calc.kRho(F, lo.lat, lo.lng, e0 + (lo.h + up.h) / 2), va = u.vx * kv - mg * Math.hypot(W.u, W.v);
    const al = W.u * ux + W.v * uy, cr = W.u * uy - W.v * ux, g = al + Math.sqrt(Math.max(0, va * va - cr * cr)), t = g > 0.5 ? L / g : Infinity;
    out.push({ L, t, loss: u.vz * kv * t }); }
  return out;
}
function roadmapText() {
  const I = isv(), s = sol, T = s.trace, n = T.length - 1, MI = traceMini(), nb = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const mmss = t => isFinite(t) ? `${Math.floor(Math.round(t) / 60)}:${pad2(Math.round(t) % 60)}` : '--', km = m => (m / 1000).toFixed(1).replace('.', ',');
  const col = (t, w, right) => right ? String(t).padStart(w) : String(t).padEnd(w), ct = cdoRefT();
  const cdo = cdoText(s).replace(/[\u202f\u00a0]/g, ' ');
  const out = ['TRACE-ISV - FEUILLE DE ROUTE (navigation au cap, à la distance et au temps)', '',
    `Lieu : ${current.id ? current.name : 'pas encore enregistré'}   ISV : ${I.name}   Saut du ${fmtWhenY(current.when)}`,
    `${jumpType(s).replace(/[\u202f\u00a0]/g, ' ')}   Largage FL${s.fl}, cap avion ${hdg(s.acHeading)}   CDO : ${cdo}`,
    `Prise de cap : ${s.turn ? 'à ' + s.turn : 'dans l\'axe'}   CAP PARA : ${hdg(s.cap)}   PTU : ${handOf(s) ? 'main ' + handOf(s) : 'dans l\'axe'}`,
    `Météo : ${wxRec && F ? wxLabel(wxRec) : 'AUCUNE PRÉVISION : calcul sans vent'}   Marge sur le vent : ${prm.margin} %   Marge sur les performances de voile : ${prm.perfMargin} %`, '',
    'Hauteurs lues à l\'Alpha calé sur le QFE de la ZMT. Caps magnétiques.',
    'Distances et temps comptés depuis le point OUV (ouverture terminée). Le cap para est le même pour tous, de l\'OUV au PTU.',
    'Tronçon suivant : cap à tenir, distance et temps jusqu\'au point suivant.'];
  /* Le para s'ouvre réellement à sol.attachOuv, à la hauteur sol.hOpen : en automatique c'est (presque) le début de la trace ; vecteur
     déplacé, c'est plus loin sur la trace et au-dessus d'elle (hauteur gardée, ou CDO arrondie à la centaine). La feuille part de là. */
  let j0 = 0, f0 = 1; const cutS = +s.slide > 1 && s.attachOuv ? +s.slide : 0;
  if (cutS) { let c = 0; for (let i = 1; i <= n; i++) { const L = Calc.dist(T[i - 1], T[i]); if (c + L > cutS + 1) { j0 = i; f0 = (c + L - cutS) / L; break; } c += L; } }
  const R = j0 ? [{ name: 'OUV', h: s.hOpen, a: altiAt(s.attachOuv, s.hOpen), p: s.attachOuv }] : [];
  T.forEach((p, i) => { if (i >= j0) R.push({ name: i === 0 && !j0 ? 'OUV' : i === n ? 'PTU' : p.saut === 2 ? sautName(p) : p.saut === 1 ? '  après la marche' : String(Math.round(pha(p))) + miniTag(MI, i), h: p.h, a: i === n ? altiAt(p, p.h) : pha(p), p }); }); /* v0.72.0 : marche = deux lignes (arrivée en haut, SAUT-n ; reprise en bas) ; colonne Hauteur en lecture de l'Alpha (elle était restée en hauteur vraie en v0.69.0) */
  const above = j0 ? s.hOpen - (s.attachH != null ? s.attachH : s.hOpen) : 0;
  if (above > 20) out.push(`Ouverture ${nb(above)} m au-dessus de la trace (trace à ${nb(s.attachH)} m à cet endroit) : rejoindre les hauteurs des points à la descente rapide.`);
  out.push('');
  const zmt = zmtOf(I), toZ = zmt ? Calc.toLocal(I.ptu, zmt) : null, dZ = toZ ? Math.hypot(toZ.x, toZ.y) : 0;
  usedCouples().forEach(u => {
    const lg0 = legTimes(u), lg = j0 ? [{ L: lg0[j0 - 1].L * f0, t: lg0[j0 - 1].t * f0, loss: lg0[j0 - 1].loss * f0 }].concat(lg0.slice(j0)) : lg0, m = R.length - 1, weak = s.weak && s.weak.canopy && u.c.id === s.weak.canopy.id && u.mte === s.weak.mte, who = u.idx.map(i => I.team[i].name ? `${i + 1} ${I.team[i].name}` : String(i + 1)).join(', ');
    out.push('='.repeat(100), `${u.c.name} - MTE ${nb(u.mte)} kg - para${u.idx.length > 1 ? 's' : ''} n° ${who}`);
    const loss = lg.reduce((a, q) => a + q.loss, 0), drop = R[0].h - R[m].h, res = drop - loss;
    out.push(weak && res < 20 ? 'Couple le moins performant : c\'est lui qui fixe la trace (aucune réserve de hauteur).'
      : weak ? `Couple le moins performant (il fixe la trace) : environ ${nb(res)} m à perdre à la descente rapide pour tenir les hauteurs des points.`
      : !isFinite(loss) ? 'ATTENTION : avec ce vent, ce couple n\'avance pas sur un tronçon de la trace.'
      : res >= 0 ? `Plus performant que la trace : environ ${nb(res)} m de réserve à l'arrivée au PTU à pleine finesse ; tenir les hauteurs des points avec la descente rapide.`
      : `ATTENTION : à pleine finesse, arrive environ ${nb(-res)} m sous la hauteur prévue au PTU.`);
    out.push('-'.repeat(100), col('Point', 16) + col('Hauteur', 9, 1) + '  | ' + col('Depuis l\'OUV', 18) + '| ' + col('Tronçon suivant', 26) + '| Position',
      col('', 16) + col('(m)', 9, 1) + '  | ' + col('km', 8, 1) + col('min:s', 9, 1) + ' | ' + col('cap M', 7) + col('km', 8, 1) + col('min:s', 9, 1) + '  |', '-'.repeat(100));
    let D = 0, tt = 0;
    R.forEach((r, i) => { const name = r.name, p = r.p, nx = i < m ? lg[i] : null;
      const next = nx ? col(hdgN(s.cap), 7) + col(km(nx.L), 8, 1) + col(mmss(nx.t), 9, 1) : zmt && dZ > 1 ? col(hdgN(Calc.bearingOf(toZ)), 7) + col(km(dZ), 8, 1) + col('--', 9, 1) : col('--', 7) + col('--', 8, 1) + col('--', 9, 1);
      out.push(col(name, 16) + col(nb(r.a != null ? r.a : r.h), 9, 1) + '  | ' + col(km(D), 8, 1) + col(mmss(tt), 9, 1) + ' | ' + next + '  | ' + fmtPos(p));
      if (nx) { D += nx.L; tt += nx.t; } });
    if (zmt) out.push(col('ZMT (posé)', 16) + col('0', 9, 1) + '  | ' + col(km(D + dZ), 8, 1) + col('--', 9, 1) + ' | ' + col('--', 7) + col('--', 8, 1) + col('--', 9, 1) + '  | ' + fmtPos(zmt));
    out.push('');
  });
  out.push(`trace-isv v${VERSION}`);
  return out.join('\r\n') + '\r\n';
}
$('btnTxt').addEventListener('click', () => {
  compute(); if (!sol || !sol.ok) return toast(sol && sol.err ? sol.err : 'Pas encore de trace');
  fileReady(new File(['\uFEFF' + roadmapText()], `${dateStamp()}_Feuille_de_route_ISV_${safeName(isvFull())}.txt`, { type: 'text/plain;charset=utf-8' }));
});

// ---------- Export PDF ----------
let jsPdfLoading = null;
/* v0.52.0 : dans la version standalone, les bibliothèques chargées à la demande sont dans la page (script type="text/plain" id="sa:<chemin>") */
function saSrc(p) { const e = document.getElementById('sa:' + p); return e ? URL.createObjectURL(new Blob([e.textContent], { type: 'text/javascript' })) : p; }
function loadJsPdf() {
  if (window.jspdf) return Promise.resolve();
  if (!jsPdfLoading) jsPdfLoading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = saSrc('vendor/jspdf.umd.min.js'); s.onload = res; s.onerror = rej; document.head.append(s);
  });
  return jsPdfLoading;
}
function dateStamp() { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
function safeName(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'zone'; }
function pdfUpBearing() { return sol && sol.ok ? sol.cap : 0; } // le haut de la page = le cap para
async function renderPdfCanvas(opts) { /* opts (v0.39.0) : { W, H } = carte seule, sans bandeau, au format donné (PDF briefing) ; opts.pass (v0.51.0) = carte de tout le passage, nord en haut */
  const PP = opts && opts.pass ? opts.pass : null, pts = PP ? PP.pts : figurePoints();
  const CRS = L.CRS.EPSG3857;
  const Z0 = 19; // pixels « monde » au zoom 19
  const th = (PP ? 0 : pdfUpBearing()) * Math.PI / 180, cosT = Math.cos(th), sinT = Math.sin(th);
  const P = pts.map(p => CRS.latLngToPoint(L.latLng(p.lat, p.lng), Z0));
  const c0 = { x: P.reduce((a, p) => a + p.x, 0) / P.length, y: P.reduce((a, p) => a + p.y, 0) / P.length };
  // Rotation monde → page : le cap « th » pointe vers le haut de la page
  const rot = q => { const dx = q.x - c0.x, dy = q.y - c0.y; return { x: dx * cosT + dy * sinT, y: -dx * sinT + dy * cosT }; };
  const unrot = r => ({ x: c0.x + r.x * cosT - r.y * sinT, y: c0.y + r.x * sinT + r.y * cosT });
  const R = P.map(rot);
  const minX = Math.min(...R.map(p => p.x)), maxX = Math.max(...R.map(p => p.x));
  const minY = Math.min(...R.map(p => p.y)), maxY = Math.max(...R.map(p => p.y));
  const fw = maxX - minX, fh = maxY - minY;
  // Portrait ou paysage : celui où la figure s'affiche le plus grand
  const fit = (W, H) => {
    const uu = W / 1000, lh = 12 * 1.5 * uu, band = Math.round(7.2 * lh);
    const availW = W * (1 - 2 * 0.1), availH = (H - band) * (1 - 2 * 0.08);
    return { W, H, band, s: Math.min(availW / Math.max(fw, 1), availH / Math.max(fh, 1)) };
  };
  const A = fit(3508, 2480), B = fit(2480, 3508);
  let landscape = A.s >= B.s;
  let { W, H, band, s } = landscape ? A : B;
  if (opts && opts.W) { W = opts.W; H = opts.H; band = 0; landscape = W >= H; s = Math.min(W * 0.84 / Math.max(fw, 1), H * 0.86 / Math.max(fh, 1)); }
  const fs = 12, lh = fs * 1.5 * (W / 1000);
  const cxr = (minX + maxX) / 2, cyr = (minY + maxY) / 2, mapCY = (H - band) / 2;
  const toPage = r => ({ x: W / 2 + (r.x - cxr) * s, y: mapCY + (r.y - cyr) * s });
  const toC = ll => toPage(rot(CRS.latLngToPoint(L.latLng(ll.lat, ll.lng), Z0)));
  const pageAngle = deg => deg * Math.PI / 180 - th; // un cap réel → angle sur la page (0 = haut)

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, W, H);

  // Images satellite : zoom assez fin pour la résolution, au plus 19
  let z = Z0;
  while (z > 1 && s * Math.pow(2, Z0 - z) < 1) z--;
  const f = Math.pow(2, Z0 - z);
  const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([X, Y]) => unrot({ x: (X - W / 2) / s + cxr, y: (Y - mapCY) / s + cyr }));
  const wx0 = Math.min(...corners.map(p => p.x)) / f, wx1 = Math.max(...corners.map(p => p.x)) / f;
  const wy0 = Math.min(...corners.map(p => p.y)) / f, wy1 = Math.max(...corners.map(p => p.y)) / f;
  /* v0.68.0 : le fond tel qu'il est affiché (fonds.js) : fond autour, 1er fond, 2e fond mélangé, photos géoréférencées */
  const tf = ctx => { ctx.translate(W / 2, mapCY); ctx.scale(s, s); ctx.translate(-cxr, -cyr); ctx.rotate(-th); ctx.translate(-c0.x, -c0.y); };
  const fails = await Fonds.paintPdf(g, { W, H, tf, toC, Z0, z, X0: wx0 * f, X1: wx1 * f, Y0: wy0 * f, Y1: wy1 * f, getTileBlob });

  // ---- Tracé ----
  const u = opts && opts.u ? opts.u : W / 1000; /* opts.u : garder la taille des écritures de la carte pleine page */
  const pxPerM = ll => { const a = toC(ll), b = toC(Geo.fromLocal(ll, { x: 100, y: 0 })); return Math.hypot(b.x - a.x, b.y - a.y) / 100; };
  const shadowText = (txt, x, y, color, size, align) => {
    g.save(); g.font = `700 ${size * u}px -apple-system, Helvetica, Arial, sans-serif`; g.textBaseline = 'middle';
    const w = g.measureText(txt).width, m = 12 * u;
    if (!align) align = (x + w > W - m) ? 'right' : 'left';
    if (align === 'right' && x - w < m) x = m + w;
    if (align === 'left' && x + w > W - m) x = W - m - w;
    if (align === 'center') x = Math.min(Math.max(x, m + w / 2), W - m - w / 2);
    y = Math.min(Math.max(y, 20 * u), H - band - 14 * u);
    g.textAlign = align;
    g.lineWidth = size * u * 0.28; g.strokeStyle = isDark(color) ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.85)'; g.lineJoin = 'round'; g.strokeText(txt, x, y); g.fillStyle = color; g.fillText(txt, x, y); g.restore();
  };
  const dot = (ll, color, r) => {
    const c = toC(ll); g.save(); g.beginPath(); g.arc(c.x, c.y, r * u, 0, 2 * Math.PI); g.fillStyle = color; g.fill();
    g.lineWidth = 1.2 * u; g.strokeStyle = '#111'; g.stroke(); g.restore(); return c;
  };
  // ---- ZRT, cercle de relaxation, trace, vecteur, points ----
  const I = isv(), line = (pts, color, w, dash) => { if (!pts || pts.length < 2) return; g.save(); g.beginPath(); pts.forEach((ll, i) => { const q = toC(ll); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.strokeStyle = color; g.lineWidth = w * u; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash ? dash.map(d => d * u) : []); g.stroke(); g.restore(); };
  const SH = current.show; /* v0.45.0 : ce qui est masqué par le bouton Affichage l'est aussi dans le PDF */
  if (SH.power && window.powerLines) powerLines().forEach(l => { const q = l.p.map(a => ({ lat: a[0], lng: a[1] })); line(q, 'rgba(0,0,0,.45)', l.k === 'minor' ? 3 : 4.4); line(q, '#ffc400', l.k === 'minor' ? 1.4 : 2.2); }); /* v0.52.0 */
  current.zrt.forEach(z => { if (z.show !== false) z.lines.forEach(ln => line(ln.p.map(a => ({ lat: a[0], lng: a[1] })), layerKind(z).c, 2.2, [10, 6])); });
  layersOf(isv()).forEach(l => { if (l.t === 'imp' && l.show !== false) (l.lines || []).forEach(ln => line(ln.p.map(a => ({ lat: a[0], lng: a[1] })).concat(ln.c && ln.p.length > 2 ? [{ lat: ln.p[0][0], lng: ln.p[0][1] }] : []), (LAYER_KINDS[l.kd] || LAYER_KINDS.autre).c, 2.2, [10, 6])); }); /* v0.90.0 : calques importés */
  if (!PP && SH.aip) { const AR = aipNow(); if (AR && AR.ok) { const ring = g2 => { const o = []; for (let i = 0; i < g2.length; i += 2) o.push({ lat: g2[i], lng: g2[i + 1] }); o.push(o[0]); return o; }; /* v0.75.0 : contours des zones à faire activer (bleu), zones interdites traversées et parties hors zone (rouge) */
      AR.proh.forEach(z => line(ring(z.g), C_HOLE, 2.6)); aipGroups(AR).forEach(G => line(ring(G.g), C_AIP, 2.2)); (AR.pje || []).forEach(z => line(ring(z.g), C_AIP, 2.2)); /* v0.81.0 : parachutage qui couvre la trace, comme une zone à activer */ AR.lines.forEach(Ln => { if (Ln.P.length < 2) return; if (Ln.nom) { line(Ln.P, 'rgba(0,0,0,.55)', 7); line(Ln.P, C_HOLE, 4.4); } else line(Ln.P, C_HOLE, 2.2, [2, 7]); }); } }
  let av = null; /* point haut et altimétrie : servent aussi au bandeau du bas (piège v0.51.0 : déclaré dans le bloc, il n'existait plus après) */
  if (PP) { /* v0.51.0 (Henri) : PDF général du passage pour l'équipage — toutes les équipes à égalité : trace, vecteur, ZMT et PTU, segments d'approche et de dégagement, point de relaxation */
    const cib = (ll, color, name) => { const c = toC(ll), r = 8 * u; g.save(); g.strokeStyle = '#000'; g.lineWidth = 5 * u; g.beginPath(); g.arc(c.x, c.y, r, 0, 2 * Math.PI); g.moveTo(c.x - 1.7 * r, c.y); g.lineTo(c.x + 1.7 * r, c.y); g.moveTo(c.x, c.y - 1.7 * r); g.lineTo(c.x, c.y + 1.7 * r); g.stroke(); g.strokeStyle = color; g.lineWidth = 2.4 * u; g.stroke(); g.restore(); shadowText(name, c.x + 16 * u, c.y + 18 * u, color, 11); };
    PP.teams.forEach(o => { if (o.sol.ok) { line(o.sol.trace, 'rgba(0,0,0,.6)', 6.5); line(o.sol.trace, C_TRACE, 3.2); } });
    const ppm = pxPerM(PP.pts[0]) || 1;
    PP.segs.forEach(sg => { line(sg.line, 'rgba(0,0,0,.5)', 4.6, [9, 8]); line(sg.line, '#fff', 2.2, [9, 8]); if (!sg.tip) return; const hd = arrowHead(sg.tip, sg.dir, 13 * u / ppm); line(hd, 'rgba(0,0,0,.5)', 5); line(hd, '#fff', 2.6); });
    PP.teams.forEach(o => { const v = [o.sol.vec.green, o.sol.vec.red]; line(v, 'rgba(255,255,255,.9)', 9); line(v, '#000', 4.5); o.sol.vec.exits.forEach(e => dot(e, '#000', 3)); dot(v[0], C_START, 8); const c = dot(v[1], C_END, 8), m = toC({ lat: (v[0].lat + v[1].lat) / 2, lng: (v[0].lng + v[1].lng) / 2 }); shadowText(`É${tl(o.n)}`, m.x + 14 * u, m.y - 14 * u, '#fff', 14); });
    PP.zmts.forEach(z => cib(z.ll, C_ZMT, z.name)); PP.ptus.forEach(p => { const c = dot(p.ll, C_PTU, 7); shadowText(p.name, c.x - 12 * u, c.y + 2 * u, C_PTU, 11, 'right'); });
    { const c = toC(PP.relax.pt); g.save(); g.beginPath(); g.arc(c.x, c.y, 11 * u, 0, 2 * Math.PI); g.lineWidth = 5 * u; g.strokeStyle = '#000'; g.stroke(); g.lineWidth = 2.6 * u; g.strokeStyle = '#00e5ff'; g.stroke(); g.restore(); shadowText('Point de relaxation', c.x - 18 * u, c.y - 18 * u, '#00e5ff', 11, 'right'); }
  } else {
  if (SH.sec) { const Z = secPolys(); if (Z.length) { g.save(); g.beginPath(); Z.forEach(r => { r.forEach((ll, i) => { const q = toC(ll); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.closePath(); }); g.fillStyle = 'rgba(255,140,0,.24)'; g.fill('nonzero'); g.restore(); } }
  if (SH.relax && sol.circleOuv.R > 0) { g.save(); g.strokeStyle = C_RELAX; g.lineWidth = 2.6 * u; g.lineJoin = 'round'; g.beginPath(); Calc.zonePts(sol.circleOuv, 1).forEach((q, i) => { const c = toC(q); if (i) g.lineTo(c.x, c.y); else g.moveTo(c.x, c.y); }); g.closePath(); g.stroke(); g.restore(); } /* v0.47.0 : contour réel de la zone de relaxation */
  /* v0.39.2 (Henri) : la carte du PDF = celle de l'appli (mêmes couleurs, mêmes étiquettes, pas d'écriture le long du vecteur ni de la trace) */
  const PB = window._stepsReady ? probSet() : { ids: new Set(), ks: new Set() };
  if (SH.lost) { const Z = lostZone(); if (Z) { line([Z.from, Z.near], C_LOST, 1.6, [4, 6]); line(Z.band, 'rgba(0,0,0,.35)', 19); line(Z.band, 'rgba(77,141,255,.75)', 15); } } /* v0.49.0 : bande de recherche d'une voile libérée, sous la trace */
  passOthers(false).forEach(o => { const s2 = o.sol; if (s2.ok) { line(s2.trace, 'rgba(0,0,0,.35)', 4); line(s2.trace, C_TRACE, 2, [7, 6]); } line([s2.vec.green, s2.vec.red], 'rgba(255,255,255,.8)', 6); line([s2.vec.green, s2.vec.red], '#000', 3);
    dot(s2.vec.green, C_START, 3.2); const c = dot(s2.vec.red, C_END, 3.2); shadowText(`É${tl(o.n)}`, c.x + 8 * u, c.y, '#fff', 10); }); /* v0.50.0 : carte commune du passage */
  if (SH.trace) { line(sol.trace, 'rgba(0,0,0,.6)', 7); line(sol.trace, C_TRACE, 3.6); }
  if (SH.trace && SH.sum) zdSpans().forEach(z => line(traceSlice(sol.trace, z.s0, z.s1), z.stale || PB.ids.has(z.zid) ? 'rgba(255,140,0,.75)' : 'rgba(179,136,255,.75)', 7, [10, 8]));
  if (SH.trace) { const MI = traceMini(), k0 = sol.trace.length - 1, TPc = sol.trace.map(toC), flat = Math.abs(TPc[k0].x - TPc[0].x) > Math.abs(TPc[k0].y - TPc[0].y); let last = null;
    sol.trace.forEach((p, i) => { if (i === k0 || p.saut === 2) return; if (p.saut === 1) { const c = dot(p, C_TRACE, 6); last = c; shadowText(sautName(p), c.x + 10 * u, c.y, C_TRACE, 10); return; } const mi = MI[i] != null, col = mi ? (MI.stale[i] || PB.ks.has(i) ? C_WARN : C_ZD) : C_TRACE, c = dot(p, col, mi ? 6 : 4);
      const far = !last || Math.hypot(c.x - last.x, c.y - last.y) >= (flat ? 26 : 20) * u || i === 0, farPtu = Math.hypot(c.x - TPc[k0].x, c.y - TPc[k0].y) >= 30 * u, show = far && (farPtu || i === 0); if (show) last = c;
      if (i === 0) { if (mi || !(sol.attachOuv && Math.hypot(toC(sol.attachOuv).x - c.x, toC(sol.attachOuv).y - c.y) < 46 * u)) shadowText(fmtInt(pha(p)) + miniTag(MI, i), c.x - 12 * u, c.y - 16 * u, col, 10, 'right'); } /* début de trace : plus de nom (v0.46.0) */
      else if (show || mi) shadowText(fmtInt(pha(p)) + miniTag(MI, i), c.x + 10 * u, c.y, col, 10); }); }
  if (SH.trace) { const RL = relNow(); if (RL && RL.ok) RL.parts.forEach(P => { /* v0.72.0 : portion trop près du relief, triangle orange et ce qui manque, comme sur la carte */
    line(traceSlice(sol.trace, P.s0, P.s1), C_REL, 6); const c = toC(P.top); g.save(); g.beginPath(); g.moveTo(c.x, c.y - 9 * u); g.lineTo(c.x + 8 * u, c.y + 5 * u); g.lineTo(c.x - 8 * u, c.y + 5 * u); g.closePath(); g.fillStyle = C_REL; g.fill(); g.lineWidth = 1.2 * u; g.strokeStyle = '#111'; g.stroke(); g.restore();
    const w = toC(P.worst); shadowText(`il manque ${fmtInt(P.miss)} m`, w.x + 10 * u, w.y - 12 * u, C_REL, 10); }); }
  { const ZC = zxCalc(); /* v0.66.0 : ZDR et ZPN, comme sur la carte */
    ['zdr', 'zpn'].forEach(k => { const r = ZC[k]; if (!r || !r.ok || !SH[k]) return; line(r.line, 'rgba(0,0,0,.55)', 5); line(r.line, C_TRACE, 2.2, [8, 6]);
      const cv = r.line.map(toC); let len = 0; for (let i = 1; i < cv.length; i++) len += Math.hypot(cv[i].x - cv[i - 1].x, cv[i].y - cv[i - 1].y);
      if (k === 'zpn') r.pts.forEach(q => dot(q, C_TRACE, 3.4));
      if (len < 70 * u) return; /* zone trop petite sur la carte du PDF pour être lue : la ligne seule, pas de nom ni de hauteur par-dessus ceux de la trace */
      /* textes du côté opposé à la trace : out = sens dans lequel la zone s'écarte de la trace sur la feuille */
      const a = cv[0], b = cv[1], e = toC(k === 'zdr' ? r.end : sol.trace[0]), tl = Math.hypot(e.x - a.x, e.y - a.y) || 1, tx = (e.x - a.x) / tl, ty = (e.y - a.y) / tl, al = (b.x - a.x) * tx + (b.y - a.y) * ty, ox = b.x - a.x - al * tx, right = ox >= 0;
      const txt = (t, c, far) => shadowText(t, c.x + (right ? (far ? 52 : 9) : -9) * u, c.y, C_TRACE, 10, right ? undefined : 'right');
      if (k === 'zdr') txt('ZDR', toC(zxMid(r.line)), true);
      else { const n = r.pts.length; txt(`ZPN ${fmtInt(r.pts[0].h)}`, toC(r.pts[0])); txt(fmtInt(r.pts[n - 1].h), toC(r.pts[n - 1])); } }); }
  if (SH.appr) { const gA = toC(sol.vec.green), gB = toC(Calc.fromLocal(sol.vec.green, { x: 0, y: 100 })), ppm = Math.hypot(gB.x - gA.x, gB.y - gA.y) / 100 || 1;
    (apprSegs(12 * u / ppm, passOthMem) || []).forEach(sg => { line(sg.line, 'rgba(0,0,0,.5)', 4.6, [9, 8]); line(sg.line, '#fff', 2.2, [9, 8]); if (!sg.tip) return; const hd = arrowHead(sg.tip, sg.dir, 13 * u / ppm); line(hd, 'rgba(0,0,0,.5)', 5); line(hd, '#fff', 2.6); }); }
  if (SH.vec) { line([sol.vec.green, sol.vec.red], 'rgba(255,255,255,.9)', 9); line([sol.vec.green, sol.vec.red], '#000', 4.5);
  sol.vec.exits.forEach(e => dot(e, e.i === sol.dropIdx ? '#fff' : '#000', e.i === sol.dropIdx ? 4.2 : 3));
  if (outBad()) sol.outIdx.forEach(i => { const e = sol.vec.exits[i]; if (!e) return; const c = toC(Calc.fromLocal(e, sol.rse)); g.save(); g.strokeStyle = C_BAD; g.lineWidth = 3 * u; g.beginPath(); g.arc(c.x, c.y, 10 * u, 0, 2 * Math.PI); g.stroke(); g.restore(); }); /* v0.82.0 */
  dot(sol.vec.green, C_START, 8); dot(sol.vec.red, C_END, 8);
    { const bg = greenBarb(toC, u); if (bg) { g.save(); g.lineCap = 'round'; /* v0.52.13 : vent de largage à côté du vert */
      const st = (col, w) => { g.strokeStyle = col; g.lineWidth = w; bg.lines.forEach(([p, q]) => { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }); if (bg.calm) { g.beginPath(); g.arc(bg.T.x, bg.T.y, 2.5 * u, 0, 2 * Math.PI); g.stroke(); } };
      st('rgba(0,0,0,.55)', 2.6 * u); bg.tris.forEach(t => { g.beginPath(); g.moveTo(t[0].x, t[0].y); t.slice(1).forEach(q => g.lineTo(q.x, q.y)); g.closePath(); g.fillStyle = '#00e5ff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = .6 * u; g.stroke(); }); st('#00e5ff', 1.1 * u); g.restore(); } } }
  if (!(opts && opts.W)) { /* v0.45.0 : les étiquettes suivent ce qu'elles nomment (vecteur ou trace masqués = pas d'étiquette) */
    if (SH.vec) { const m = toC({ lat: (sol.vec.green.lat + sol.vec.red.lat) / 2, lng: (sol.vec.green.lng + sol.vec.red.lng) / 2 }); shadowText(`${hdg(sol.acHeading)} · ${fmtInt(sol.vec.length)} m`, m.x + 12 * u, m.y - 14 * u, '#fff', 11); }
    if (SH.trace) { const t = toC(Calc.pointAt(sol.trace, sol.length / 2)); shadowText(`CAP ${hdg(sol.cap)} · ${fmtKm(sol.length)}`, t.x + 12 * u, t.y, '#fff', 11); } }
  const cible = (ll, color, name) => { const c = toC(ll), r = 8 * u; g.save(); g.strokeStyle = '#000'; g.lineWidth = 5 * u; g.beginPath(); g.arc(c.x, c.y, r, 0, 2 * Math.PI); g.moveTo(c.x - 1.7 * r, c.y); g.lineTo(c.x + 1.7 * r, c.y); g.moveTo(c.x, c.y - 1.7 * r); g.lineTo(c.x, c.y + 1.7 * r); g.stroke(); g.strokeStyle = color; g.lineWidth = 2.4 * u; g.stroke(); g.restore(); if (name) shadowText(name, c.x + 16 * u, c.y - 12 * u, color, 11); };
  if (SH.ptu && zmtOf()) { const bw = barbWind(toC); if (bw) { const bg = barbUnder(bw, u, bw.z.x + 16 * u + 12 * u, bw.z.y - 5 * u); g.save(); g.lineCap = 'round'; /* sous l'étiquette « ZMT » du PDF (écrite à x+16u, y−12u) */
      const st = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); bg.lines.forEach(([a, b]) => { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }); if (bg.calm) { g.moveTo(bg.T.x + 2.5 * u, bg.T.y); g.arc(bg.T.x, bg.T.y, 2.5 * u, 0, 7); } g.stroke(); };
      st('rgba(0,0,0,.55)', 2.6 * u); bg.tris.forEach(t => { g.beginPath(); g.moveTo(t[0].x, t[0].y); t.slice(1).forEach(q => g.lineTo(q.x, q.y)); g.closePath(); g.fillStyle = '#00e5ff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = .6 * u; g.stroke(); }); st('#00e5ff', 1.1 * u); g.restore(); } } /* v0.26.0 : barbule du vent au sol */
  if (SH.ptu && zmtOf()) cible(zmtOf(), C_ZMT, 'ZMT');
  if (SH.ptu && !PP) otherZmts(I, passOthMem).forEach(z => cible(z.ll, C_ZMT, z.name));
  if (!PP) { const G = []; passOthMem.forEach(o => { if (!o.I.ptu || (I.ptu && Calc.dist(o.I.ptu, I.ptu) <= 30)) return; const g = G.find(x => Calc.dist(x.ll, o.I.ptu) < 30); if (g) g.n.push(o.n); else G.push({ ll: o.I.ptu, n: [o.n] }); });
    G.forEach(g => { const c2 = dot(g.ll, C_PTU, 4.5); shadowText('PTU É' + g.n.map(tl).join(', É'), c2.x + 9 * u, c2.y, C_PTU, 10); }); } /* v0.51.2 : PTU partagés regroupés, comme sur la carte */ /* v0.51.2 : ZMT des autres équipes du passage */
  if (SH.ptu) { const c = dot(I.ptu, C_PTU, 8); shadowText(`PTU ${fmtInt(I.hPtu)} m`, c.x - 12 * u, c.y, C_PTU, 11, 'right'); }
  isv().points.forEach(pt => { if (!(pt.kind === 'alt' ? SH.alt : (pt.auto === 'S' || pt.kind === 'zd') ? SH.sum : layShown(pt.lay))) return; if (pt.kind === "alt") { cible(pt, '#ff2020', pointLabel(pt)); if (SH.aip) { const AR = aipNow(), al = AR && AR.ok && (AR.alts || []).find(x => x.id === pt.id); if (al) { const c = toC(pt); shadowText(al.txt, c.x + 16 * u, c.y + 2 * u, '#ff8c00', 9); } } } else { const col = sStale(pt) || PB.ids.has(pt.id) || PB.ids.has(pt.zid) ? C_WARN : pt.auto === 'S' ? C_ZD : pt.color || '#fff', c = toC(pt), s = 5.5 * u; g.save(); g.translate(c.x, c.y); g.rotate(Math.PI / 4); g.fillStyle = col; g.strokeStyle = '#111'; g.lineWidth = 1.6 * u; g.fillRect(-s, -s, 2 * s, 2 * s); g.strokeRect(-s, -s, 2 * s, 2 * s); g.restore(); const lb = pointLabel(pt); if (lb) shadowText(lb, c.x + 12 * u, c.y, col, 11); } });
  (isv().shapes || []).forEach(f => { if (!layShown(f.lay)) return; const P = shpLine(f).map(toC); if (P.length < 2) return; /* v0.59.0 : formes libres */
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); P.forEach((c, i) => (i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y))); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 4.6 * u; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2.2 * u; g.stroke(); g.restore();
    if (f.name) { const c = toC(shpLabelAt(f)); shadowText(f.name, c.x + 6 * u, c.y - 7 * u, '#fff', 10); } });
  /* v0.66.4 (Henri) : EXCEPTION du PDF — ni points d'ouverture roses, ni projections du vert et du rouge, ni points OSO gris et jaunes,
     ni point haut, même affichés à l'écran : ils ne servent qu'au calcul et encombrent. Le PDF garde le vecteur et le point OUV (avec la trace). */
  if (SH.trace) { const OP = ouvPts();
    if (OP) { OP.forEach((p, i) => { if (i === sol.dropIdx) dot(p, C_TRACE, 4.5); }); if (SH.trace) { const c = toC(sol.attachOuv); shadowText(`OUV ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))}`, c.x - 12 * u, c.y - 16 * u, C_TRACE, 11, 'right'); } } } /* v0.46.0 : points d'ouverture roses, OUV = para sur la trace */
  if (SH.lost) { const Z = lostZone(); if (Z) [[Z.near, `${fmt1(Z.vmax)} m/s`], [Z.far, `voile libérée P${Z.i + 1} · ${fmt1(Z.vmin)} m/s`]].forEach(([q, t]) => { const c = dot(q, '#fff', 4); shadowText(t, c.x - 9 * u, c.y, '#fff', 10, 'right'); }); } /* v0.49.0 : noms à gauche, les hauteurs de la trace sont à droite */
  av = altiVals();
  if (false && SH.oso && av && av.max) { const c = toC(av.max), r = 9 * u; g.save(); g.beginPath(); g.moveTo(c.x, c.y - r); g.lineTo(c.x + r, c.y + r * .8); g.lineTo(c.x - r, c.y + r * .8); g.closePath(); g.fillStyle = '#ffd400'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.6 * u; g.stroke(); g.restore(); }
  }
  // ---- Flèche du nord (coin haut gauche) ----
  const nx = 85 * u, ny = 95 * u, na = pageAngle(0);
  g.save(); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(nx, ny, 40 * u, 0, 2 * Math.PI); g.fill();
  g.translate(nx, ny); g.rotate(na);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -30 * u); g.lineTo(-12 * u, 12 * u); g.lineTo(0, 4 * u); g.lineTo(12 * u, 12 * u); g.closePath(); g.fill();
  g.restore();
  shadowText('N', nx + Math.sin(na) * 52 * u, ny - Math.cos(na) * 52 * u, '#fff', 13, 'center');
  /* v0.39.2 (Henri) : petit cartouche des caps en haut à droite, comme dans l'appli (sans l'altimétrie) */
  if (PP) { const l1 = `Cap avion : ${hdg(PP.h)}`; g.save(); g.font = `700 ${13 * u}px -apple-system, Helvetica, Arial, sans-serif`; const bw2 = g.measureText(l1).width + 28 * u, bh = 32 * u, bx = W - bw2 - 18 * u, by2 = 18 * u;
    g.fillStyle = 'rgba(20,20,20,.88)'; g.beginPath(); if (g.roundRect) g.roundRect(bx, by2, bw2, bh, 10 * u); else g.rect(bx, by2, bw2, bh); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(l1, bx + bw2 - 14 * u, by2 + 16 * u); g.restore(); }
  else if (opts && opts.W) { const l1 = `Cap avion : ${hdg(sol.vec.heading)} / ${fmtInt(sol.vec.length)} m`, l2 = `Cap para : ${capBrief(sol)} / ${fmtKm(sol.length)}`;
    g.save(); g.font = `700 ${13 * u}px -apple-system, Helvetica, Arial, sans-serif`; const bw2 = Math.max(g.measureText(l1).width, g.measureText(l2).width) + 28 * u, bh = 52 * u, bx = W - bw2 - 18 * u, by2 = 18 * u;
    g.fillStyle = 'rgba(20,20,20,.88)'; g.beginPath(); if (g.roundRect) g.roundRect(bx, by2, bw2, bh, 10 * u); else g.rect(bx, by2, bw2, bh); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(l1, bx + bw2 - 14 * u, by2 + 16 * u); g.fillText(l2, bx + bw2 - 14 * u, by2 + 36 * u); g.restore(); }

  // ---- Échelle graphique ----
  const by = H - band;
  const tx = (s2, x, y, c, size, bold, align) => { g.save(); g.font = `${bold ? 700 : 500} ${(size || fs) * u}px -apple-system, Helvetica, Arial, sans-serif`; g.fillStyle = c || '#eee'; g.textBaseline = 'middle'; g.textAlign = align || 'left'; g.fillText(s2, x, y); g.restore(); };
  const mppC = 1 / pxPerM(PP ? PP.pts[0] : sol.ouv);
  const target = W * 0.18 * mppC, nice = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000].reduce((a, b) => (b <= target ? b : a), 50);
  const barW = nice / mppC, sx = 30 * u, sy = by - 28 * u;
  g.save(); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(sx - 10 * u, sy - 16 * u, barW + 100 * u, 32 * u);
  g.fillStyle = '#fff'; g.fillRect(sx, sy - 4 * u, barW, 8 * u); g.fillStyle = '#111'; g.fillRect(sx + barW / 2, sy - 3 * u, barW / 2 - 1 * u, 6 * u); g.restore();
  tx(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, sx + barW + 10 * u, sy, '#fff', 12, true);

  if (band) {
  // ---- Bandeau d'informations ----
  g.save(); g.fillStyle = 'rgba(12,12,12,.85)'; g.fillRect(0, by, W, band); g.restore();
  const col1 = 30 * u, col2 = W * 0.36, col3 = W * 0.69, l0 = by + lh * 1.1;
  tx(`${current.name} — ${I.name}`, col1, l0, '#fff', fs * 1.3, true);
  tx(`Saut du ${fmtWhen(current.when).replace(' ', ' à ')} · ${wxRec && F ? wxName(wxRec) : 'SANS PRÉVISION DE VENT'}${zeroWind ? ' · ESSAI VENT 0' : ''}`, col1, l0 + lh * 1.2, '#bbb');
  tx(`Largage FL${sol.fl} · ${hdg(sol.acHeading)} · ${fmtInt(sol.vec.length)} m · ${I.team.length} para${I.team.length > 1 ? 's' : ''}`, col1, l0 + lh * 2.4, '#fff', fs, true);
  tx(`Créneau de largage au point de relaxation ${sg2(relOf().before)} / ${sg2(relOf().after)}`, col1, /* v0.50.1 (Henri) : le point de référence du créneau est nommé partout « point de relaxation » */ l0 + lh * 3.4, '#fff', fs);
  tx(`CAP PARA ${hdg(sol.cap)} · trace ${fmtKm(sol.length)}`, col1, l0 + lh * 4.4, C_TRACE, fs, true);
  tx(`Sous voile ${fmtMin(sol.own.tCanopy)} · dérive sous RSE ${fmtInt(sol.rseLen)} m`, col1, l0 + lh * 5.4, '#eee', fs);
  // Mis en évidence. v0.6.1 (Henri) : à droite, en bleu, dans l'ordre : prise de cap, CDO (4 s ou hauteur d'ouverture), cap para, PTU main ;
  // au milieu, en jaune : OSO, ALPHA, hauteur de largage.
  const big = fs * 1.55, hi = [
    `OSO : ${av && av.max ? av.oso : '....'}`, `ALPHA : ${av ? av.alpha : '....'}`, `H. largage : ${av && av.max ? fmtInt(av.hRel) + ' m' : '....'}`
  ], hi2 = [
    sol.turn ? `Prise de cap à ${sol.turn}` : 'Prise de cap : dans l\'axe',
    `CDO : ${cdoText(sol)}`,
    `Cap para : ${hdg(sol.cap)}`,
    handOf(sol) ? `PTU main ${handOf(sol)}` : (zmtOf() ? 'PTU dans l\'axe' : 'ZMT non placée')];
  hi.forEach((t, i) => tx(t, col2, l0 + lh * (0.3 + i * 1.9), '#ffd400', big, true));
  hi2.forEach((t, i) => tx(t, col3, l0 + lh * (0.1 + i * 1.4), '#00e5ff', big, true));
  }
  if (band) tx(`${bgAttr()} · vents ${wxRec ? wxName(wxRec) : '—'}${wxVia(wxRec)} · trace-isv v${VERSION}`, W - 20 * u, H - 10 * u, '#888', 8, false, 'right'); /* PDF briefing : écrit dans le cartouche */
  return { canvas: cv, landscape, fails };
}
// Page 2 : toutes les données de vol, l'altimétrie et l'équipe. Page 3 : vents à la verticale du PTU.
function pdfDataPages(doc) {
  const I = isv(), clean = t => String(t).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/⚠️ ?/g, '');
  doc.addPage('a4', 'portrait'); let y = 18;
  const title = t => { doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(clean(t), 15, y); y += 7; doc.setFont('helvetica', 'normal'); doc.setFontSize(10); };
  const row = (k, v, bold) => { if (y > 285) { doc.addPage('a4', 'portrait'); y = 18; } doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.text(clean(k), 15, y); doc.text(clean(v), 110, y); y += 5.6; };
  title(`${current.name} - ${I.name} - saut du ${fmtWhen(current.when).replace(' ', ' à ')}`);
  row('Largage', `FL${sol.fl} = ${fmtInt(altiAt(sol.vec && sol.vec.green, sol.hRel))} m à l'Alpha (0 au sol de la ZMT)`, true);
  if (sol.flMin4 != null) row(`(FL possible pour ${fmt1(+prm.tRef || 4)} s de chute)`, `(FL${String(sol.flMin4).padStart(3, '0')} · même ouverture terminée, ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))} m)`);
  { const q = openLowInfo(); if (q) row('(CDO possible sur la trace)', `(${fmtInt(q.hCmd)} m · ouverture terminée ${fmtInt(altiAt(sol.attachOuv, q.hOpen))} m, soit ${fmtInt(q.gain)} m plus bas)`); }
  row('Vitesse de largage', `${fmt1(+I.acMs)} m/s badin (${Math.round(I.acMs * KT)} kt) = ${Math.round(sol.tas * KT)} kt vraie`);
  row(sol.openLowered ? 'Consigne : ouverture à' : 'Temps de chute', sol.openLowered ? `${fmtInt(altiAt(sol.attachOuv, sol.hOpen))} m à l'Alpha (${fmt1(sol.tFall)} s de chute, ${fmtInt(sol.openDrop)} m d'ouverture compris)` : `${fmt1(sol.tFall)} s, puis ${fmtInt(sol.openDrop)} m de perte de hauteur à l'ouverture (${fmt1(sol.tOpen)} s)`, sol.openLowered);
  volRows().forEach(([k, v, hi]) => row(k, v, hi));
  row('Point d\'entrée PTU', fmtPos(I.ptu)); row('Hauteur d\'arrivée au PTU', `${fmtInt(I.hPtu)} m au-dessus du sol de la ZMT (${fmtInt(sol.elev0)} m)`);
  row('Ouverture terminée (OUV)', fmtPos(sol.attachOuv || sol.ouv));
  row('Début de largage (vert)', fmtPos(sol.vec.green)); row('Fin de largage (rouge)', fmtPos(sol.vec.red));
  if (zmtOf()) row('Zone de posé (ZMT)', fmtPos(zmtOf()));
  y += 3; title('Altimétrie');
  const av = altiVals();
  row('OSO', av && av.max ? `${av.oso} hPa (point haut ${fmtInt(av.max.elev)} m)` : 'non calculé', true);
  row('ALPHA', av ? `${av.alpha} hPa (sol de la ZMT ${fmtInt(av.elevPtu)} m)` : '-', true);
  row('Hauteur de largage', av && av.max ? `${fmtInt(av.hRel)} m au-dessus du point haut` : 'non calculé', true);
  row('Zone de recherche du point haut', `${fmtInt(I.secLong)} m avant et après le vecteur, ${fmtInt(I.secLat)} m de chaque côté,`);
  row('', `prolongée le long de la dérive sous RSE jusqu'à 1013 hPa${I.alti && I.alti.drift != null && I.alti.key === altiKey() ? ` (${fmtInt(I.alti.drift)} m)` : ''}`);
  y += 3; title(`Équipe (${I.team.length}) - vert + ${fmt1(+I.tGreen)} s, rouge ${fmt1(+I.tRed)} s après le dernier`);
  I.team.forEach((p, i) => { const c = prm.canopies.find(q => q.id === p.canopy) || prm.canopies[0]; row(`${i + 1}. ${p.name || 'Para ' + (i + 1)}${i === sol.dropIdx ? '  (para sur la trace)' : ''}`, `${c.name} (à 1 000 m et 150 kg : Vx ${fmt1(+c.vx)}, Vz ${fmtQ(+(+c.vz).toFixed(2))}, finesse ${fmtQ(+(c.vx / c.vz).toFixed(2))}) - MTE ${fmtInt(+p.mte > 0 ? +p.mte : MTE_DEF)} kg - sortie à ${fmt1(sol.ex.te[i])} s`); });
  y += 3; title('Points de la trace (hauteur au-dessus du sol de la ZMT)');
  { const MI = traceMini(); sol.trace.forEach((p, i) => row((p.saut ? `${sautName(p)} ${p.saut === 2 ? '(haut)' : '(bas)'}  ${fmtInt(pha(p))} m` : i === 0 ? `Début de trace  ${fmtInt(pha(p))} m` : i === sol.trace.length - 1 ? `PTU  ${fmtInt(p.h)} m` : `${fmtInt(pha(p))} m`) + (MI[i] != null ? `  (mini ${fmtInt(MI[i])} m alti)` : ''), fmtPos(p))); }
  if (!F) return;
  doc.addPage('a4', 'portrait');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(clean(`Vents à la verticale du PTU - ${fmtWhen(current.when).replace(' ', ' à ')}`), 15, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
  doc.text(clean(`${wxRec.src === 'grib' ? wxLabel(wxRec) : `${wxRec.model} via Open-Meteo, téléchargée le ${new Date(wxRec.fetched).toLocaleString('fr-FR')}`} - hauteurs au-dessus du sol de la ZMT (${Math.round(sol.elev0)} m)`), 15, 25);
  const cols = [['Niveau', 15], ['Hauteur sol', 42], ['Axe (M)', 78], ['Force', 102], ['', 124], ['Temp.', 152], ['Hum.', 177]];
  y = 35; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); cols.forEach(([t, x]) => doc.text(t, x, y)); doc.setFont('helvetica', 'normal');
  windRows(F, I.ptu, sol.elev0).forEach((r, i) => {
    y += 6.2; if (y > 285) { doc.addPage('a4', 'portrait'); y = 20; }
    if (i % 2 === 0) { doc.setFillColor(238, 238, 238); doc.rect(13, y - 4.4, 184, 6.2, 'F'); }
    [r.lab, clean(fmtInt(r.h)) + ' m', hdgN(r.dir), Math.round(r.spd * KT) + ' kt', fmt1(r.spd) + ' m/s', r.T == null ? '-' : Math.round(r.T) + ' °C', r.RH == null ? '-' : Math.round(r.RH) + ' %'].forEach((t, k) => doc.text(t, cols[k][1], y));
  });
}
/* v0.39.0 (Henri, 22 nov. 2026) : PDF = le Briefing + la carte, sur UNE page A4 paysage : carte à gauche (cap para en haut),
   cartouche du Briefing à droite (mêmes paragraphes, même ordre ; jaune = surligné ; Consignes para encadrées en rouge). */
function briefSections() {
  renderBrief(); const out = [];
  $('briefBody').querySelectorAll('h3').forEach(h => {
    const tb = h.nextElementSibling; if (!tb || tb.tagName !== 'TABLE') return;
    const rows = [...tb.querySelectorAll('tr')].map(tr => { const td = tr.querySelectorAll('td'); const v = td[1] ? td[1].cloneNode(true) : null; if (v) v.querySelectorAll('button').forEach(b => b.remove());
      return [td[0] ? td[0].innerText.trim() : '', v ? v.innerText.trim() : '', tr.classList.contains('hi')]; });
    out.push({ title: h.innerText.trim(), rows, para: !!h.closest('.paraBox'), aip: h.classList.contains('aipH') });
  });
  return out;
}
function pdfBriefPage(doc, mapCanvas, mapW, secs0, title0, noCredit) { /* v0.91.6 : noCredit = pas de mention du fond (page de la coupe) */ /* v0.51.0 : secs0 / title0 = sections et titre fournis (PDF du passage, pour l'équipage) */
  const I = isv(), clean = t => String(t).replace(/[   ]/g, ' ').replace(/−/g, '-').replace(/[⚠️]/g, '').replace(/→/g, '->').replace(/≈/g, '~').replace(/\s+/g, ' ').trim();
  doc.addImage(mapCanvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, mapW, 210);
  /* v0.67.0 (Henri) : mention des sources du fond, toute petite, en bas à droite de la carte (licences) ; rien dans les consignes */
  if (!noCredit) try { const t = clean(bgCredit()).replace(/[–—]/g, '-'); doc.setFont('helvetica', 'normal'); doc.setFontSize(3.6); const tw = doc.getTextWidth(t) + 1.6, tw2 = Math.min(tw, mapW - 2);
    try { doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.55 })); doc.setFillColor(0, 0, 0); doc.rect(mapW - tw2 - 0.5, 210 - 2.1, tw2, 1.9, 'F'); doc.restoreGraphicsState(); } catch (e) {}
    doc.setTextColor(235); doc.text(doc.splitTextToSize(t, mapW - 3)[0], mapW - 1.3, 210 - 0.75, { align: 'right' }); doc.setTextColor(0); } catch (e) { console.error(e); }
  const secs = secs0 || briefSections().filter(x => !x.aip) /* v0.75.0 : « Espace aérien » a sa page (aipPdfPage) */, x0 = mapW + 3, W = 297 - x0 - 3, kW = W * 0.40, vW = W - kW - 2;
  const draw = (fs, dry) => { /* fs = taille du texte (pt) ; dry = mesurer seulement */
    const lh = fs * 0.36 + 0.35; let y = 6;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(fs + 2.5); doc.setTextColor(0);
    const t1 = doc.splitTextToSize(clean(title0 || (String(I.name || '').startsWith(current.name || '\u0000') ? I.name : `${current.name} - ${I.name}`)), W); /* v0.91.6 : pas « Oloron - Oloron · … » (le nom de l'ISV commence par le lieu) */ if (!dry) doc.text(t1, x0, y + 3); y += t1.length * (fs + 2.5) * 0.36 + 2.5;
    secs.forEach(sc => {
      const yTop = y; y += 1.2;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(fs + 0.5); if (!dry) { doc.setTextColor(sc.para ? 200 : 90, sc.para ? 30 : 100, sc.para ? 30 : 110); doc.text(clean(sc.title).toUpperCase(), x0 + (sc.para ? 1.5 : 0), y + lh * 0.8); }
      y += lh + 0.6;
      sc.rows.forEach(([k, v, hi]) => {
        doc.setFontSize(fs); doc.setFont('helvetica', hi ? 'bold' : 'normal');
        const kk = doc.splitTextToSize(clean(k), kW - (sc.para ? 1.5 : 0)), vv = doc.splitTextToSize(clean(v), vW - (sc.para ? 1.5 : 0)), n = Math.max(kk.length, vv.length, 1), h = n * lh + 0.5;
        if (!dry) {
          if (hi) { doc.setFillColor(255, 236, 140); doc.rect(x0 + (sc.para ? 1 : 0), y - 0.2, W - (sc.para ? 2 : 0), h, 'F'); }
          doc.setTextColor(hi ? 0 : 70); doc.text(kk, x0 + (sc.para ? 1.5 : 0), y + lh * 0.78);
          doc.setTextColor(0); doc.setFont('helvetica', hi ? 'bold' : 'normal');
          if (!vv.join('').includes('•')) doc.text(vv, x0 + kW + 1, y + lh * 0.78);
          else { let nb = 0; vv.forEach((ln, li) => { let x = x0 + kW + 1; const yy = y + lh * 0.78 + li * lh; ln.split('•').forEach((p, j, A) => { /* v0.51.4 (Henri) : sorties — vert en vert, rouge en rouge, paras en noir, comme dans le Briefing */
            doc.setTextColor(0); if (p) { doc.text(p, x, yy); x += doc.getTextWidth(p); } if (j < A.length - 1) { if (nb++ % 2) doc.setTextColor(255, 59, 48); else doc.setTextColor(30, 200, 60); doc.text('•', x, yy); x += doc.getTextWidth('•'); } }); }); doc.setTextColor(0); }
          doc.setDrawColor(215); doc.setLineWidth(0.15); doc.line(x0 + (sc.para ? 1 : 0), y + h, x0 + W - (sc.para ? 1 : 0), y + h);
        }
        y += h + 0.15;
      });
      if (sc.para && !dry) { doc.setDrawColor(230, 30, 30); doc.setLineWidth(0.7); doc.roundedRect(x0 - 0.3, yTop, W + 0.6, y - yTop + 0.8, 1.5, 1.5, 'S'); }
      y += sc.para ? 2.6 : 1.6;
    });
    return y;
  };
  let fs = secs0 ? 9.5 : 7.5; while (fs > 4.5 && draw(fs, true) > 201) fs -= 0.125; /* v0.66.23 : 206 coupait la dernière ligne en bas de page (page de 210 mm) ; v0.66.24 : plancher 5,5 pt atteint avec beaucoup de points (exemple Solenzara) → le texte débordait quand même : plancher 4,5 pt, pas de 0,125 */
  draw(fs, false);
  /* v0.66.17 (Henri) : plus de pied de page (il s'écrivait sur la dernière ligne des points de l'ISV) */
  return fs;
}
/* 28/12/2026 : ISV ou trace changée pendant la préparation → PDF abandonné (avant : carte d'une ISV, texte d'une autre) */
const pdfSig = () => [current.id, current.cur, current.when, sol && sol.ok ? cutSig({ mode: '', line: sol.trace }) : ''].join('|');
const pdfSame = s => { compute(); if (s === pdfSig()) return true; toast('ISV ou réglage changé pendant la préparation : PDF abandonné, relance-le'); return false; };
$('btnPdf').addEventListener('click', async () => {
  compute(); if (!sol || !sol.ok) return toast(sol && sol.err ? sol.err : 'Pas encore de trace');
  const b = $('btnPdf'); b.disabled = true; const old = b.textContent; b.textContent = 'Préparation du PDF…';
  try {
    const sig0 = pdfSig(); await computeAlti(false).catch(() => {});
    await loadJsPdf();
    const mapW = 172, PXMM = 3508 / 297; /* carte 172 mm × 210 mm à la même résolution que l'ancienne pleine page */
    const { canvas, fails } = await renderPdfCanvas({ W: Math.round(mapW * PXMM), H: 2480, u: 3.508 }); if (!pdfSame(sig0)) return;
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    window._pdfFs = pdfBriefPage(doc, canvas, mapW); try { await aipPdfPage(doc, mapW, PXMM); } catch (e) { console.error(e); } /* v0.75.0 : page 2 « Espace aérien », seulement s'il y a des zones à activer ou des parties hors zone */ /* v0.39.0 : une seule page (l'ancien PDF de 3 pages : pdfDataPages, gardé dans le code) */
    fileReady(new File([doc.output('blob')], `${dateStamp()}_Trace_ISV_${safeName(isvFull())}.pdf`, { type: 'application/pdf' }), fails ? ` (${fails} morceaux de photo manquants)` : '');
  } catch (e) { console.error(e); toast('Échec du PDF : ' + (e && e.message ? e.message : 'erreur')); }
  finally { b.disabled = false; b.textContent = old; }
});
/* v0.51.0 (Henri) : PDF GÉNÉRAL DU PASSAGE, pour l'équipage de l'avion — seulement ce qui est commun (pas les briefings des équipes) :
   carte du passage (vecteurs, trace, ZMT et PTU de chaque équipe, approche et dégagement), axe et cap avion, FL, vitesse, vent au
   largage, point de relaxation avec ses coordonnées, créneaux de vert en CUMULÉ, délais, dessin des sorties, effectifs.
   Pas les coordonnées de chaque vert et de chaque rouge (décochées par Henri dans le questionnaire). */
function passPdfData() { const I = isv(), PI = passInfo(I); if (!PI) return null; const L = PI.lead, P = passSols(L), T = P.filter(p => p.sol && p.sol.vec).map((p, k) => ({ I: p.I, sol: p.sol, n: P.indexOf(p) + 1 })), R = passRelax(L); if (!T.length || !R) return null;
  const s0 = P[0].sol, h = s0.acHeading, a = Calc.unit(h), mv = (p, d) => Calc.fromLocal(p, { x: a.x * d, y: a.y * d }), g = T[0].sol.vec.green, r = T[T.length - 1].sol.vec.red;
  const { A, E } = apprOf(L), segs = apprSegsOf(T.map(o => ({ green: o.sol.vec.green, red: o.sol.vec.red, h: o.sol.vec.heading })), A, E, 30); /* v0.51.2 : avec les pointillés entre équipes */
  const grp = {}; T.forEach(o => { if (!teamPlaced(o.I)) return; const id = zRoot(o.I).id; (grp[id] = grp[id] || { n: [], I: o.I }).n.push(o.n); });
  const G = Object.values(grp), nm = x => 'É' + x.n.map(tl).join(', É'), zmts = G.map(x => ({ ll: zmtOf(x.I), name: 'ZMT ' + nm(x), g: x })).filter(z => z.ll), ptus = G.filter(x => x.I.ptu).map(x => ({ ll: x.I.ptu, name: 'PTU ' + nm(x), g: x }));
  const pts = [g, r]; T.forEach(o => { pts.push(o.sol.vec.green, o.sol.vec.red); if (o.sol.ok) o.sol.trace.forEach(q => pts.push(q)); }); segs.forEach(sg => sg.line.forEach(q => pts.push(q))); zmts.forEach(z => pts.push(z.ll)); ptus.forEach(p => pts.push(p.ll));
  return { L, P, teams: T, relax: R, h, segs, zmts, ptus, G, pts: pts.map(q => ({ lat: q.lat, lng: q.lng })), len: Calc.dist(g, r), s0, A, E }; }
function passPdfSecs(D) { const L = D.L, s0 = D.s0, R = D.relax, secs = [], nb = D.P.reduce((n, p) => n + p.I.team.length, 0), last = R.slots[R.slots.length - 1], first = R.slots[0];
  secs.push({ title: 'Passage', rows: [['Lieu', current.id ? current.name : 'pas encore enregistré', false], ['Date et heure', fmtWhenY(current.when), false], ['Météo', wxRec ? wxLabel(wxRec) : 'aucune prévision : calcul sans vent', false],
    ['Équipes', `${D.P.length} équipes · ${nb} paras`, true], ['FL de largage', `FL${s0.fl}`, true], ['Cap avion (axe du passage)', hdg(D.h), true],
    ['Vitesse de largage', `${fmt1(+L.acMs)} m/s badin (${Math.round(L.acMs * KT)} KIAS) = ${Math.round(s0.tas * KT)} kt vraie`, false], ['Vitesse sol de l\'avion', `${Math.round(s0.vg * KT)} kt (${Math.round(s0.vg)} m/s)`, false],
    ['Vent au largage', `${Math.round(s0.windRel.spd * KT)} kt du ${hdg(s0.windRel.dir)}`, false], ['Passage', `${fmtInt(Math.round(D.len))} m du premier vert au dernier rouge${last.b != null ? ` · ${fmt1(last.b - first.a)} s` : ''}`, false],
    ['Approche et dégagement', `${fmt1(+L.apprNm || 0)} NM avant le premier vert · ${fmt1(+L.exitNm || 0)} NM après le dernier rouge`, false]] });
  secs.push({ title: 'Point de relaxation', rows: [['Point de relaxation', `${R.label}`, true], ['Coordonnées', fmtPos(R.pt), true]] });
  secs.push({ title: 'Créneaux de vert (cumulés)', para: true, rows: R.slots.map(p => [`Équipe ${tl(p.n)} · ${p.I.team.length} para${p.I.team.length > 1 ? 's' : ''}`, p.sol && p.sol.ex ? `vert ${sg2(p.a)}  →  rouge ${sg2(p.b)}` : 'pas de solution', true]) });
  if (D.P.length > 1) secs.push({ title: 'Délais entre équipes', rows: D.P.slice(1).map((p, k) => [`Rouge de l'équipe ${tl(k + 1)} → vert de l'équipe ${tl(k + 2)}`, `${fmt1(+p.I.link.delay || 0)} s`, false]) });
  secs.push({ title: 'Sorties (temps de sortie)', rows: [['(marge) · temps de sortie de chaque para · (marge) [délai entre équipes]', sortiesPass(L, false), false]] });
  secs.push({ title: 'ZMT et PTU', rows: D.G.map(x => { const z = zmtOf(x.I); return [`Équipe${x.n.length > 1 ? 's' : ''} ${x.n.map(tl).join(', ')}`, `ZMT ${z ? fmtPos(z) : '-'} · PTU ${x.I.ptu ? fmtPos(x.I.ptu) : '-'} (${fmtInt(x.I.hPtu)} m)`, false]; }).concat(D.P.filter(p => !teamPlaced(p.I)).map(p => [`Équipe ${tl(D.P.indexOf(p) + 1)}`, 'ZMT et PTU à poser', false])) });
  return secs; }
$('btnPassPdf').addEventListener('click', async () => {
  compute(); const D = passPdfData(); if (!D) return toast('Pas encore de passage à plusieurs équipes');
  const b = $('btnPassPdf'); b.disabled = true; const old = b.textContent; b.textContent = 'Préparation du PDF…';
  try { const sig0 = pdfSig(); await loadJsPdf(); const mapW = 172, PXMM = 3508 / 297;
    const { canvas, fails } = await renderPdfCanvas({ W: Math.round(mapW * PXMM), H: 2480, u: 3.508, pass: D }); if (!pdfSame(sig0)) return;
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    pdfBriefPage(doc, canvas, mapW, passPdfSecs(D), `${current.name} - Passage : ${D.P.length} équipes (briefing équipage)`);
    fileReady(new File([doc.output('blob')], `${dateStamp()}_Passage_equipage_${safeName(current.name)}_${safeName(((/^(.*?) · É\d+$/.exec(D.L.name) || [])[1]) || D.L.name)}.pdf`, { type: 'application/pdf' }), fails ? ` (${fails} morceaux de photo manquants)` : '');
  } catch (e) { console.error(e); toast('Échec du PDF : ' + (e && e.message ? e.message : 'erreur')); }
  finally { b.disabled = false; b.textContent = old; }
});
$('pdfClose').addEventListener('click', () => $('pdfReady').classList.add('hidden'));
/* Aperçu du PDF dans l'appli (pdfview.js, 21 nov. 2026) ; bouton masqué pour un autre fichier (GPX, sauvegarde…) */
$('pdfPreview').addEventListener('click', () => { if (!pdfFile) return; if (/\.txt$/i.test(pdfFile.name)) txtView(pdfFile); else PdfView.show(pdfFile); });
/* v0.45.1 (Henri) : aperçu de la feuille de route (.txt) dans l'appli, comme pour le PDF. Texte à chasse fixe (les colonnes restent
   alignées), défilement dans les deux sens, － / ＋ pour la taille. */
async function txtView(file) {
  const old = $('txtView'); if (old) old.remove();
  const box = document.createElement('div'); box.id = 'txtView'; let fs = 11;
  box.innerHTML = '<div class="pvbar"><button data-a="close">✕ Fermer</button><b></b><button data-a="out">－</button><button data-a="in">＋</button></div><pre></pre>';
  box.querySelector('b').textContent = file.name; const pre = box.querySelector('pre'); pre.textContent = (await file.text()).replace(/^\uFEFF/, '');
  const size = () => { pre.style.fontSize = fs + 'px'; }; size();
  box.addEventListener('click', e => { const b = e.target.closest('button'), a = b && b.dataset.a; if (a === 'close') box.remove(); if (a === 'in') { fs = Math.min(22, fs + 2); size(); } if (a === 'out') { fs = Math.max(5, fs - 2); size(); } });
  document.body.append(box);
}
$('pdfShare').addEventListener('click', async () => {
  if (!pdfFile) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) { await navigator.share({ files: [pdfFile] }); /* sans title : iOS en ferait un .txt en plus */ }
    else { const url = URL.createObjectURL(pdfFile); const a = document.createElement('a'); a.href = url; a.download = pdfFile.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    $('pdfReady').classList.add('hidden');
  } catch (e) { if (e && e.name !== 'AbortError') toast('Partage impossible'); }
});

// ---------- Sauvegarde : zones et paramètres dans deux fichiers séparés ----------
async function shareJson(obj, name) {
  const file = new File([JSON.stringify(obj, null, 1)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] }); /* sans title : iOS en ferait un .txt en plus */
    else { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  } catch (e) { if (e && e.name !== 'AbortError') toast('Export impossible'); }
}
async function exportKind(kind, zid) { /* v (Henri, 25/11/2026) : kind 'zone' = seulement un lieu (le lieu ouvert, ou zid) (même format que « zones », réimportable pareil) */
  persist(); const one = kind === 'zone'; zid = zid || current.id; if (one && !(zid && zones.some(z => z.id === zid))) { toast('Le lieu ouvert n\'est pas encore enregistré : pose d\'abord la ZMT'); return; }
  const n = await ask('Ton prénom (il sera dans le nom du fichier, pour savoir de qui il vient) :', store.get('isv.author', ''));
  if (n === null) return;
  const who = String(n).trim(); store.set('isv.author', who);
  const obj = { app: 'trace-isv', kind, v: 1, exported: new Date().toISOString(), author: who };
  if (one) kind = obj.kind = 'zones';
  if (kind === 'zones') { obj.zones = one ? zones.filter(z => z.id === zid) : zones; /* v0.51.5 : vents joints (ceux de chaque ISV : figés, sinon ceux de sa zone pour sa date) */
    obj.pw = {}; if (window.pwOf) for (const z of obj.zones) { const v = await window.pwOf(z.id); if (v && v.lines && v.lines.length) obj.pw[z.id] = v; } /* v0.92.1 : lignes électriques du lieu jointes (version autonome) */
    obj.zones = obj.zones.map(z => { const c = clone(z); c.isvs.forEach(i => { if (i.wxf && i.wxf.src === 'grib') delete i.wxf; }); return c; }); /* v0.93.4 */
    obj.gribs = {}; for (const z of obj.zones) { const L = await gribsOfZone(z); if (L.length) obj.gribs[z.id] = L; }
    obj.wx = {}; obj.zones.forEach(z => (z.isvs || []).forEach(i => { if (i.link) return; const d = String(i.when || z.when || '').slice(0, 10); if (!d || i.wxf) return; const r = wxCached(z.id, d); if (r && r.time) obj.wx[z.id + '|' + d] = r; })); }
  else obj.profile = prm;
  await shareJson(obj, `${dateStamp()}_Trace_ISV_${one ? 'Lieu_' + safeName((zones.find(z => z.id === zid) || current).name || 'lieu') : kind === 'zones' ? 'Zones' : 'Parametres'}${who ? '_' + safeName(who) : ''}.json`);
}
async function readJsonFile(input) {
  const f = input.files && input.files[0]; if (!f) return null;
  try { return JSON.parse(await f.text()); } catch (er) { toast('Fichier illisible'); return null; }
}
const fromWho = d => d && d.author ? ` de ${d.author}` : '';
$('btnExportZones').addEventListener('click', () => exportKind('zones'));
$('btnExportZone').addEventListener('click', () => exportKind('zone'));
$('btnExportProf').addEventListener('click', () => exportKind('profile'));
$('btnImportZones').addEventListener('click', () => { $('importZonesFile').value = ''; $('importZonesFile').click(); });
$('btnImportProf').addEventListener('click', () => { $('importProfFile').value = ''; $('importProfFile').click(); });
// Importer des zones : toujours une fusion, jamais d'écrasement
/* v0.51.4 (Henri) : export / import d'UNE ISV depuis Prépa ISV ; une équipe d'un passage emporte TOUT le passage (équipes liées). À l'import :
   nouveaux identifiants (liens entre équipes refaits), ajout dans la zone ouverte ; une équipe qui utilisait la ZMT de sa zone d'origine
   la garde comme ZMT propre si la zone ouverte n'a pas la même (à 30 m près) : rien ne bouge. */
/* v0.52.0 : objet et nom de fichier de l'export d'une ISV (passage entier), communs à l'export et à l'archive automatique */
const fileSafe = s => String(s || '').replace(/:/g, 'h').replace(/[\/\\*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
function isvBase(T) { return ((/^(.*?) · É\d+$/.exec(T[0].name) || [])[1]) || T[0].name; }
function isvExportName(T) { return `${fileSafe(current.name || 'zone')}_${fileSafe(isvBase(T))}${T.length > 1 ? ' (équipe multiple)' : ''}.json`; }
function isvExportObj(T, who) { const dte = (T[0].when || current.when).slice(0, 10), W = wxFor(dte), gb = W && W.src === 'grib'; /* v0.93.4 : un vent de fichier GRIB part à part, découpé (gribOut) */
  return { app: 'trace-isv', kind: 'isvs', v: 1, exported: new Date().toISOString(), author: who || '', wx: gb ? (W.net || null) : (W || null), gribs: gb ? gribOut(W.G, zmtOf(T[0]) || T[0].ptu || current.center, [dte]) : undefined, zone: { name: current.name, zmt: zmtOf(T[0]) || null, zmtElev: zmtHost(T[0]).o[zmtHost(T[0]).e], zmtElevKey: zmtHost(T[0]).o[zmtHost(T[0]).k] }, isvs: clone(T) }; }
$('btnExportIsv').addEventListener('click', () => exportPick()); /* v0.93.4 (Henri) : liste des ISV à cocher */
$('btnImportIsv').addEventListener('click', () => { $('importIsvFile').value = ''; $('importIsvFile').click(); });
$('importIsvFile').addEventListener('change', async e => { const d = await readJsonFile(e.target); if (d) impAny(d); }); /* v0.93.4 : un seul Importer pour tous les fichiers de l'appli */
/* 28/12/2026 : voile du fichier absente d'ici → remplacée par la première de la liste, et c'est dit (la trace change) */
function canMissing(teams) { const N = []; teams.forEach(T => (T || []).forEach((p, i) => { if (!prm.canopies.some(c => c.id === p.canopy)) { N.push(p.name || `para ${i + 1}`); p.canopy = prm.canopies[0].id; } })); return N; }
function canWarn(N) { if (N.length) choose(`⚠️ Voile inconnue sur ce téléphone pour ${N.length > 6 ? N.slice(0, 6).join(', ') + '…' : N.join(', ')} (${N.length} para${N.length > 1 ? 's' : ''}) : remplacée par « ${prm.canopies[0].name || 'la première de la liste'} ». La trace peut être fausse : crée la voile dans Paramètres › Voiles, puis choisis-la dans Prépa ISV › Équipe.`, []); }
function impIsvData(d) {
  if (d.app && d.app !== 'trace-isv') return toast('Ce fichier vient d\'une autre appli');
  if (!Array.isArray(d.isvs) || !d.isvs.length) { toast('Fichier illisible'); return; }
  const noCan = canMissing(d.isvs.map(i => i.team)), map = {}, X = d.isvs.map(i => { const o = upIsv(clone(i)); map[o.id] = uid('i'); return o; }), Z = d.zone && d.zone.zmt ? d.zone : null;
  X.forEach(o => { o.id = map[o.id]; if (o.link) { if (map[o.link.to]) o.link.to = map[o.link.to]; else delete o.link; } if (o.zsrc) { if (map[o.zsrc]) o.zsrc = map[o.zsrc]; else delete o.zsrc; }
    if (o.prelax && o.prelax.id) { if (map[o.prelax.id]) o.prelax.id = map[o.prelax.id]; else delete o.prelax; }
    if (!o.ozmt && !o.zsrc && Z) { o.ozmt = { lat: Z.zmt.lat, lng: Z.zmt.lng }; o.ozmtElev = Z.zmtElev; o.ozmtElevKey = Z.zmtElevKey; } }); /* v0.89.0 : chaque ISV garde sa ZMT */
  const GB = gribLegacy(d); X.forEach(o => { if (o.wxf && o.wxf.src === 'grib') delete o.wxf; });
  { const L0 = X.find(o => !o.link) || X[0]; if (d.wx && d.wx.time && !GB.length) L0.wxf = d.wx; } /* v0.51.5 : vents de l'export gardés ; v0.93.4 : ceux d'un GRIB vont dans les fichiers du lieu */
  if (GB.length) gribIn(GB, current.files || (current.files = []), true);
  current.isvs.push(...X); current.cur = X[0].id; passMem = {}; solKey = null; resetMarkers(); placing = null; persist(); fillInputs(); draw(); if (sol && (sol.ok || sol.pend)) fitFigure(); refreshPtuElev();
  toast(`${X.length > 1 ? `${X.length} ISV importées (passage complet)` : 'ISV importée'}${fromWho(d)} dans « ${current.name || 'le lieu ouvert'} »`); canWarn(noCan); }
/* ===== v0.93.4 (Henri, 24/12/2026) : export et import rangés dans ≡ (Mes ISV) ; GRIB des exports =====
   Exporter : liste de toutes les ISV, par lieu, à cocher (un passage = une case) → un seul fichier au format des lieux, ne gardant que
   les ISV cochées. Importer : n'importe quel fichier de l'appli (lieux et ISV, ancienne ISV seule, paramètres) ; chaque ISV retourne dans
   son lieu d'origine s'il est là (même identifiant), sinon le lieu est ajouté.
   GRIB : avant, l'export embarquait le fichier entier décodé (≈ 6 Mo de texte, « Enregistrement impossible » au retour). Maintenant il est
   découpé (le carré de 2,75° × 3,75° que lit le calcul, les heures des dates des ISV ± 6 h), en binaire base64, et rangé à l'import dans
   les fichiers du lieu (IndexedDB), comme un GRIB chargé à la main. Les anciens exports (grille dans wx) sont relus et rangés pareil. */
/* chaque grille sur 16 bits (min + pas, -32768 = sans valeur) : précision ≈ (max - min) / 65 534, soit 2 mm/s pour un vent, 0,2 m pour un géopotentiel */
const b64Of = u => { let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); };
const f32Enc = a => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { const v = a[i]; if (v === v) { if (v < lo) lo = v; if (v > hi) hi = v; } }
  if (lo === Infinity) { lo = 0; hi = 0; } const k = hi > lo ? (hi - lo) / 65534 : 1, q = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { const v = a[i]; q[i] = v === v ? Math.round((v - lo) / k) - 32767 : -32768; }
  return { $f: b64Of(new Uint8Array(q.buffer)), a: lo, k }; };
const f32Dec = o => { const b = atob(o.$f), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); if (o.k === undefined) return new Float32Array(u.buffer);
  const q = new Int16Array(u.buffer), r = new Float32Array(q.length); for (let i = 0; i < q.length; i++) r[i] = q[i] === -32768 ? NaN : o.a + (q[i] + 32767) * o.k; return r; };
function gWalk(o, f) { if (o instanceof Float32Array) return f(o); if (Array.isArray(o)) return o.map(x => gWalk(x, f)); if (o && typeof o === 'object') { if (typeof o.$f === 'string') return f(o); const r = {}; for (const k in o) r[k] = gWalk(o[k], f); return r; } return o; }
const isOldF32 = o => o && typeof o === 'object' && !Array.isArray(o) && '0' in o && (typeof o['0'] === 'number' || o['0'] === null) && Object.keys(o).every(k => /^\d+$/.test(k));
function gUnpack(o) { if (isOldF32(o)) { const n = Object.keys(o).length, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = o[i] == null ? NaN : o[i]; return a; } if (Array.isArray(o)) return o.map(gUnpack); if (o && typeof o === 'object') { if (typeof o.$f === 'string') return f32Dec(o); const r = {}; for (const k in o) r[k] = gUnpack(o[k]); return r; } return o; }
function gribCrop(g, c, dates) { const G = g.grid; if (!G || !c) return g;
  const s = Math.floor((c.lat - 1.25) * 4) / 4, w = Math.floor((c.lng - 1.75) * 4) / 4, n = s + 2.75, e = w + 3.75; /* même carré que zfiles.js boxOf */
  const i0 = Math.max(0, Math.floor((s - G.lat0) / G.dLat) - 1), i1 = Math.min(G.ni - 1, Math.ceil((n - G.lat0) / G.dLat) + 1), j0 = Math.max(0, Math.floor((w - G.lng0) / G.dLng) - 1), j1 = Math.min(G.nj - 1, Math.ceil((e - G.lng0) / G.dLng) + 1);
  if (i0 > i1 || j0 > j1) return null; const ni = i1 - i0 + 1, nj = j1 - j0 + 1, tot = G.ni * G.nj;
  const cut = a => { if (!(a instanceof Float32Array) || a.length !== tot) return a; const o = new Float32Array(ni * nj); let k = 0; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) o[k++] = a[i * G.nj + j]; return o; };
  const W = (dates || []).filter(Boolean).map(d => [new Date(d + 'T00:00').getTime() - 6 * 36e5, new Date(d + 'T00:00').getTime() + 30 * 36e5]);
  const T = g.times.filter(t => !W.length || W.some(([a, b]) => t >= a && t <= b)); if (!T.length) return null;
  const steps = {}; T.forEach(t => { steps[t] = gWalk(g.steps[t], cut); });
  const grid = Object.assign({}, G, { lat0: G.lat0 + i0 * G.dLat, lng0: G.lng0 + j0 * G.dLng, ni, nj });
  return Object.assign({}, g, { grid, steps, times: T, oro: g.oro ? cut(g.oro) : g.oro, bounds: { s: grid.lat0, n: grid.lat0 + (ni - 1) * grid.dLat, w: grid.lng0, e: grid.lng0 + (nj - 1) * grid.dLng } }); }
function gribOut(G, c, dates) { return (G || []).map(x => { const g = gribCrop(x.g, c, dates); if (!g) return null; const m = Object.assign({}, x.f, { bounds: g.bounds, t0: g.times[0], t1: g.times[g.times.length - 1], nT: g.times.length, state: 'ok' }); return { m, g: gWalk(g, f32Enc) }; }).filter(Boolean); }
async function gribsOfZone(z, dates) { const out = []; for (const f of (z.files || []).filter(f => f.type === 'wx' && f.fmt === 'grib' && f.state === 'ok')) { let g = ZF.MEM.grib.get(f.id); if (!g) try { g = await ZF.DB.get('data', 'f:' + f.id); } catch (e) { g = null; } if (g) out.push({ f, g }); }
  return gribOut(out, zmtOf(z.isvs.find(i => !i.link) || {}) || z.center, dates || [...new Set(z.isvs.map(i => String(i.when || z.when || '').slice(0, 10)))]); }
/* ancien export : la grille entière dans wx (rec GRIB) → liste à ranger ; d.wx devient la part Internet */
function gribLegacy(d) { const L = Array.isArray(d.gribs) ? d.gribs.slice() : []; if (d.wx && d.wx.src === 'grib' && Array.isArray(d.wx.G)) { d.wx.G.forEach(x => { if (x && x.f && x.g) L.push({ m: x.f, g: x.g }); }); d.wx = d.wx.net || null; } return L; }
function gribIn(L, files, newIds) { const todo = [];
  L.forEach(x => { if (!x || !x.m || !x.g) return; const m = Object.assign({}, x.m, { state: 'ok' }); if (files.some(f => f.type === 'wx' && f.name === m.name && f.run === m.run && f.t0 === m.t0 && f.t1 === m.t1)) return;
    if (newIds || !m.id) m.id = uid('f'); let g; try { g = gUnpack(x.g); } catch (e) { console.error(e); return; } files.push(m); todo.push(ZF.DB.set('data', 'f:' + m.id, g).then(() => { if (files === current.files) ZF.MEM.grib.set(m.id, g); })); });
  if (todo.length) Promise.all(todo).then(() => { persist(); ZF.MEM.key = null; ZF.dataChanged(true); return ZF.load(); }).then(() => { solKey = null; fillInputs(); draw(); }).catch(e => { console.error(e); toast('Vents du fichier GRIB : rangement impossible sur cet appareil'); }); }
function impAny(d) { if (d.app && d.app !== 'trace-isv') return toast('Ce fichier vient d\'une autre appli');
  if (Array.isArray(d.zones)) return impZonesData(d); if (Array.isArray(d.isvs) && d.isvs.length) return impIsvData(d); if (d.profile) return impProfData(d); toast('Fichier illisible'); }
/* équipes d'un passage, dans n'importe quel lieu (liens en chaîne) */
function chainOf(z, lead) { const out = [lead]; let more = true; while (more) { more = false; z.isvs.forEach(x => { if (x.link && !out.includes(x) && out.some(o => o.id === x.link.to)) { out.push(x); more = true; } }); } return out; }
async function exportPick(zid) { persist(); closeIsvMenu();
  const box = $('exList'), dlg = $('expDlg'), LL = lieuList().filter(o => o.z.id), on = new Set(); box.innerHTML = ''; const rows = [], heads = [];
  if (!LL.length) return toast('Rien à exporter : pose d\'abord une ZMT');
  const row = (cls, t, d) => { const l = document.createElement('label'); l.className = 'chk ' + cls; l.innerHTML = `<input type="checkbox"><span>${esc(t)}</span>${d ? `<small>${esc(d)}</small>` : ''}`; box.append(l); return l.firstChild; };
  const sync = () => { heads.forEach(h => { const n = h.R.filter(r => on.has(r)).length; h.c.checked = n > 0; h.c.indeterminate = n > 0 && n < h.R.length; }); rows.forEach(r => { r.c.checked = on.has(r); }); const n = on.size; $('exOk').textContent = `Exporter (${n})`; $('exOk').disabled = !n; };
  LL.forEach(({ z, L }) => { const R = L.map(lead => ({ z, T: chainOf(z, lead) })); const h = { c: row('grp', z.name || 'Lieu', `${z.isvs.length} ISV`), R }; heads.push(h);
    h.c.addEventListener('change', () => { const all = R.every(r => on.has(r)); R.forEach(r => all ? on.delete(r) : on.add(r)); sync(); });
    R.forEach(r => { r.c = row('sub', isvBase(r.T), r.T.length > 1 ? `${r.T.length} équipes` : ''); rows.push(r); r.c.addEventListener('change', () => { r.c.checked ? on.add(r) : on.delete(r); sync(); });
      if (zid ? z.id === zid : r.T.some(I => I.id === current.cur && z.id === current.id)) on.add(r); }); });
  sync(); dlg.classList.remove('hidden');
  const R = await new Promise(res => { $('exAll').onclick = () => { rows.forEach(r => on.add(r)); sync(); }; $('exNone').onclick = () => { on.clear(); sync(); };
    $('exCancel').onclick = () => res(null); $('exOk').onclick = () => res(rows.filter(r => on.has(r))); });
  dlg.classList.add('hidden'); $('exOk').onclick = $('exCancel').onclick = $('exAll').onclick = $('exNone').onclick = null; if (!R || !R.length) return;
  const n = await ask('Ton prénom (il sera dans le nom du fichier, pour savoir de qui il vient) :', store.get('isv.author', '')); if (n === null) return;
  const who = String(n).trim(); store.set('isv.author', who);
  const byZ = new Map(); R.forEach(r => { if (!byZ.has(r.z)) byZ.set(r.z, []); byZ.get(r.z).push(...r.T); });
  const obj = { app: 'trace-isv', kind: 'zones', v: 1, exported: new Date().toISOString(), author: who, zones: [], pw: {}, wx: {}, gribs: {} };
  for (const [z, I] of byZ) { const c = clone(z); const ids = new Set(I.map(x => x.id)); c.isvs = c.isvs.filter(x => ids.has(x.id)); c.isvs.forEach(i => { if (i.wxf && i.wxf.src === 'grib') delete i.wxf; }); obj.zones.push(c);
    if (window.pwOf) { const v = await window.pwOf(z.id); if (v && v.lines && v.lines.length) obj.pw[z.id] = v; }
    const dates = [...new Set(c.isvs.map(i => String(i.when || z.when || '').slice(0, 10)))]; const GB = await gribsOfZone(c, dates); if (GB.length) obj.gribs[z.id] = GB;
    c.isvs.forEach(i => { if (i.link || i.wxf) return; const d = String(i.when || z.when || '').slice(0, 10); const r = d && wxCached(z.id, d); if (r && r.time) obj.wx[z.id + '|' + d] = r; }); }
  const allOf = obj.zones.length === 1 && obj.zones[0].isvs.length === byZ.keys().next().value.isvs.length;
  const nm = obj.zones.length === 1 ? (allOf ? 'Lieu_' + safeName(obj.zones[0].name || 'lieu') : R.length === 1 ? safeName(obj.zones[0].name || 'lieu') + '_' + safeName(isvBase(R[0].T)) : safeName(obj.zones[0].name || 'lieu') + `_${R.length}_ISV`) : `${R.length}_ISV_${obj.zones.length}_lieux`;
  await shareJson(obj, `${dateStamp()}_Trace_ISV_${nm}${who ? '_' + safeName(who) : ''}.json`); }
$('importZonesFile').addEventListener('change', async e => { const d = await readJsonFile(e.target); if (d) impAny(d); });
function impZonesData(d) {
  if (d.app && d.app !== 'trace-isv') return toast('Ce fichier vient d\'une autre appli');
  if (!Array.isArray(d.zones)) { toast(d.profile ? 'Ce fichier contient des paramètres : importe-le depuis l\'onglet Paramètres' : 'Fichier illisible'); return; }
  let added = 0, kept = 0, merged = 0, isvAdded = 0; const noCan = [], canBy = new Map(); d.zones.forEach(z => ((z && z.isvs) || []).forEach(i => canBy.set(z.id + '|' + i.id, canMissing([i.team]))));
  d.zones.filter(z => z && typeof z === 'object').map(upgrade).forEach(z => {
    if (!z.id) z.id = 'z' + Date.now() + Math.random().toString(36).slice(2, 6);
    z.offline = null; delete z.offAt; /* 28/12/2026 : les images hors-ligne ne sont pas dans le fichier */ const canNew = L => L.forEach(i => noCan.push(...(canBy.get(z.id + '|' + i.id) || [])));
    const GB = (d.gribs && d.gribs[z.id]) || []; z.isvs.forEach(i => { if (i.wxf && i.wxf.src === 'grib') delete i.wxf; });
    z.isvs.forEach(i => { if (i.link || i.wxf || GB.length) return; const r = d.wx && d.wx[z.id + '|' + String(i.when || z.when || '').slice(0, 10)]; if (r && r.time) i.wxf = r; }); /* v0.51.5 : vents de l'export gardés */
    /* v0.93.4 (Henri) : un lieu déjà là reçoit les ISV qu'il n'a pas (chaque ISV retourne dans son lieu d'origine) */
    const ex = z.id === current.id ? current : zones.find(x => x.id === z.id);
    if (ex) { const nw = z.isvs.filter(i => !ex.isvs.some(x => x.id === i.id)); if (!nw.length) { kept++; return; } canNew(nw); ex.isvs.push(...nw); isvAdded += nw.length;
      if (!Array.isArray(ex.files)) ex.files = []; if (GB.length) gribIn(GB, ex.files, false); if (ex === current) { persist(); ZF.MEM.key = null; ZF.load(); } else { const k = zones.indexOf(ex); zones[k] = ex; } merged++; return; }
    if (GB.length) { z.files = (z.files || []).filter(f => !GB.some(g => g.m && g.m.id === f.id)); gribIn(GB, z.files, false); }
    canNew(z.isvs); zones.push(z); added++; isvAdded += z.isvs.length; if (d.pw && d.pw[z.id] && window.pwPut) window.pwPut(z.id, d.pw[z.id]).catch(() => {}); /* v0.92.1 : lignes électriques jointes */
  });
  store.set('isv.zones', zones); fillInputs(); redraw();
  toast(`${isvAdded} ISV importée(s)${fromWho(d)}${added ? ` · ${added} lieu(x) ajouté(s)` : ''}${merged ? ` · ${merged} lieu(x) déjà là complété(s)` : ''}${kept ? ` · ${kept} lieu(x) déjà à jour` : ''}`); renderZones(); if (current.id) { solKey = null; draw(); } canWarn(noCan);
}
$('importProfFile').addEventListener('change', async e => { const d = await readJsonFile(e.target); if (d) impProfData(d); });
function impProfData(d) {
  if (!d.profile || typeof d.profile !== 'object' || !Array.isArray(d.profile.canopies)) { toast(Array.isArray(d.zones) ? 'Ce fichier contient des lieux et des ISV : importe-le par ≡ › Importer' : 'Fichier illisible'); return; }
  Object.keys(DEFAULT_PARAMS).forEach(k => { if (d.profile[k] !== undefined) prm[k] = d.profile[k]; }); canMigrate(prm.canopies); canDeriveAll(); /* v0.63.0 : profil importé d'avant les mesures */ saveProfile(); changed();
  toast(`Paramètres${fromWho(d)} importés`);
}
/* v0.85.0 (Henri, 22/12/2026) : un fichier glissé dans la fenêtre du navigateur (ordinateur) est importé comme s'il avait été choisi,
   quel que soit l'écran ouvert. Les exports de l'appli (ISV, zones, paramètres) sont reconnus à leur contenu et vont à leur import ;
   tout le reste (zip du SIA, GRIB, GeoTIFF, MBTiles, KML, GPX, SUP AIP…) va à « Fichiers de la zone », comme Zones › Charger des fichiers.
   Une question ouverte (fenêtre de dialogue) est d'abord annulée ; pendant un import en cours, rien n'est lancé. */
async function dropFiles(L) {
  if (window.ZFbusy && window.ZFbusy()) return toast('Un import est déjà en cours');
  if (!$('dialog').classList.contains('hidden')) { const c = $('dlgCancel'); if (c.onclick && !c.classList.contains('hidden')) c.onclick(); else return toast('Réponds d\'abord à la question affichée'); }
  if (!$('chDlg').classList.contains('hidden') && $('chX').onclick) $('chX').onclick(); /* choix en attente (hors import) : annulé */
  const rest = [], kinds = [];
  for (const f of L) { let d = null;
    if (f.size < 50e6 && /\.json$/i.test(f.name || '')) { try { d = JSON.parse(await f.text()); } catch (er) { d = null; } }
    if (d && (d.app === 'trace-isv' || Array.isArray(d.isvs) || Array.isArray(d.zones) || (d.profile && Array.isArray(d.profile.canopies)))) {
      if (d.app && d.app !== 'trace-isv') { toast('Ce fichier vient d\'une autre appli'); continue; }
      if (Array.isArray(d.isvs) && d.isvs.length) { impIsvData(d); kinds.push('isv'); } else if (Array.isArray(d.zones)) { impZonesData(d); kinds.push('zones'); } else if (d.profile) { impProfData(d); kinds.push('prof'); } else toast(`« ${f.name} » : fichier illisible`); }
    else rest.push(f); }
  if (rest.length && window.ZFdrop) window.ZFdrop(rest);
  return kinds;
}
{ let depth = 0; const hint = document.createElement('div'); hint.id = 'dropHint'; hint.className = 'hidden'; hint.innerHTML = '<div>Lâche le fichier pour l\'importer</div>'; document.body.append(hint);
  const isF = e => { const t = e.dataTransfer && e.dataTransfer.types; return !!t && [...t].includes('Files'); };
  window.addEventListener('dragenter', e => { if (!isF(e)) return; e.preventDefault(); depth++; hint.classList.remove('hidden'); }, true);
  window.addEventListener('dragover', e => { if (!isF(e)) return; e.preventDefault(); e.stopPropagation(); try { e.dataTransfer.dropEffect = 'copy'; } catch (er) {} }, true);
  window.addEventListener('dragleave', e => { if (!isF(e)) return; depth = Math.max(0, depth - 1); if (!depth || !e.relatedTarget) { depth = 0; hint.classList.add('hidden'); } }, true);
  window.addEventListener('drop', e => { if (!isF(e)) return; e.preventDefault(); e.stopPropagation(); depth = 0; hint.classList.add('hidden'); const L = [...(e.dataTransfer.files || [])]; if (L.length) dropFiles(L); }, true); }
$('btnWipe').addEventListener('click', async () => {
  if (!(await ask('Effacer TOUS les lieux et toutes leurs ISV, ainsi que le fichier des zones de l\'AIP ? C\'est définitif. Tes paramètres sont gardés. Pense à les exporter avant (Exporter…) si besoin.' /* v0.93.7 : texte « zones » d'avant les lieux */))) return;
  Object.keys(localStorage).filter(k => k.startsWith('isv.') && !/^isv\.(profile|author|basemap)/.test(k)).forEach(k => { try { localStorage.removeItem(k); } catch (er) {} });
  if ((typeof Photo !== 'undefined')) await Photo.clearAll();
  location.reload();
});
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- Démarrage ----------
setTimeout(() => { try { zrtNote(); } catch (e) {} }, 1500); /* v0.89.0 */
syncCompass();
fillInputs();
draw();
if (!current.id && current.zoom < 8) locate(true); else locate(false);
if (sol && sol.ok) setTimeout(fitFigure, 60);
ensureWx(false); refreshPtuElev();
window.addEventListener('online', () => { ensureWx(false); refreshPtuElev(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) ensureWx(false); });
/* v0.94.39 : ce qu'un rechargement ferait perdre (repris de vecteur-largage). Avant, seule la fenêtre #dialog était surveillée : l'appli pouvait se recharger
   pendant « Nouvelle zone », le calage d'une photo, l'import d'un fond de carte… Toute nouvelle fenêtre ou tâche à ne pas couper s'ajoute ici. */
const BUSY_WINS = ['dialog', 'chDlg', 'expDlg', 'gpxDlg', 'nzDlg', 'mesDlg', 'ptEdit', 'calBox', 'calChk', 'zfBlack', 'zfDlg', 'pdfReady', 'pdfView', 'txtView'];
function busyNow() {
  const shown = id => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden') && e.style.display !== 'none'; }, a = document.activeElement;
  return BUSY_WINS.some(shown) || !!placing || ptOpen || !!suspended || meas.active || bannerHeld() || (typeof LPMove !== 'undefined' && LPMove.active) // point attendu sur la carte
    || !!document.querySelector('.lifting') || Object.keys(dlProgress).length > 0 || !!$('btnPdf').disabled || !!$('btnPassPdf').disabled || !!(window.ZFbusy && window.ZFbusy()) || !!(window.ZF && window.ZF.verifying) // glissement, hors-ligne, PDF en préparation
    || !!(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox'); // saisie en cours
}
// Mise à jour automatique : vérifie une nouvelle version à chaque retour sur l'appli et recharge dès qu'elle est installée
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  // Nouvelle version installée : recharger, mais jamais pendant une question ou un travail en cours (busyNow), sinon il serait perdu
  const reloadWhenFree = () => { if (busyNow()) { setTimeout(reloadWhenFree, 400); return; } location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; reloadWhenFree(); } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

/* Titres de paragraphe (h3) collés sous les onglets quand on fait défiler le menu (21 nov. 2026, commun à toutes les applis) */
(function () {
  const s = document.getElementById('sheet'), t = s && s.querySelector('.tabs'); if (!t) return;
  const f = () => { if (!s.classList.contains('hidden')) s.style.setProperty('--h3top', ((parseFloat(getComputedStyle(t).top) || 0) + t.offsetHeight) + 'px'); }; /* v0.93.0 : .tabs à hauteur nulle */
  if (window.ResizeObserver) new ResizeObserver(f).observe(t); window.addEventListener('resize', f); f();
})();

/* Zoom au pincement du trackpad (Mac) : le navigateur l'envoie en « wheel » avec ctrlKey, et Leaflet le divise
   tellement (deltaY / 6 sur Mac) que le zoom est très lent. On le traite ici, plus réactif (21 nov. 2026, commun aux applis carte).
   Sans effet sur iPhone (pincement tactile) ni sur la molette de la souris. */
(function () {
  const el = map.getContainer(); let acc = 0, pt = null, raf = 0;
  el.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    acc += -e.deltaY * (e.deltaMode === 1 ? 0.25 : 0.012); pt = map.mouseEventToContainerPoint(e);
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0; const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + acc)); acc = 0;
      if (Math.abs(z - map.getZoom()) > 1e-3) map.setZoomAround(pt, z, { animate: false });
    });
  }, { capture: true, passive: false });
})();

// ---------- Préparation pas à pas (v0.28.0, demandé et validé par Henri le 21 nov. 2026) ----------
/* Liste d'étapes par ISV (I.steps[id] = { s: 'done' | 'skip', sig }). Bandeau en bas de la carte sur la 1re étape à faire :
   « Aller » (ouvre le bon endroit), « ✓ Fait », « Passer ». Passer est toujours possible et l'étape passée ne revient PAS
   (c'est à l'utilisateur d'y penser ; la liste en tête de Prépa ISV et du Briefing la montre). Une étape faite qui dépend de la
   trace repasse « à revérifier » (orange) si la trace bouge. Certaines étapes se cochent toutes seules (constat de l'appli). */
function goSec(tab, text) {
  openSheet(tab);
  if (tab === 'isv') { const h0 = [...document.querySelectorAll('#tab-isv h3')].find(x => x.textContent.trim().startsWith(text)), li0 = h0 && h0.closest('#stepList > li'); if (li0) { stepOpenTo(li0.dataset.id, h0); return; } } /* v0.91.0 : paragraphe rangé dans une étape */
  requestAnimationFrame(() => { const s = $('sheet'), h = [...document.querySelectorAll(`#tab-${tab} h3`)].find(x => x.textContent.trim().startsWith(text)); if (!h) return;
    let a = h.previousElementSibling; if (!a || !a.classList.contains('anc')) { a = document.createElement('div'); a.className = 'anc'; h.parentNode.insertBefore(a, h); } /* ancre non collante (piège du titre collant) */
    const t = s.querySelector('.tabs'); s.scrollTop += a.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(h).marginTop) || 0) - t.getBoundingClientRect().bottom; });
}
function placeAlt() { openPtPop(); placing = { kind: 'alt' }; placeBanner(); fillInputs(); syncPtPop(); }
function sOf(T, q) { return Calc.nearestOn(T, q).s; }
/* v0.52.5 (Henri, 26/11) : la ZMT compte aussi comme zone de posé pour les sommets et zones délicates (les points court, long, OSO, INT
   sont des zones de posé alternatives « alt » et comptaient déjà) — même règle : sa projection sur la trace tombe dans la fenêtre */
function altBetween(T, s0, s1) { const Z = zmtOf(), inW = s => s > s0 && s < s1; return isv().points.some(q => q.kind === 'alt' && inW(sOf(T, q))) || !!(Z && inW(sOf(T, Z))); }
/* Contrôle : une zone de posé alternative dont la projection sur la trace tombe entre le point d'alerte et le sommet (ou le début de la zone délicate) */
function stepProblems(kind) {
  if (!sol || !sol.ok) return []; const T = sol.trace, out = [], M = traceMini();
  const vS = k => sOf(T, T[k]);
  if (kind === 'Szd') return stepProblems('S').concat(stepProblems('zd')); /* v0.57.0 : étape fusionnée */
  if (kind === 'zd') zdPairs().forEach(z => { const a = sOf(T, z.d), b = sOf(T, z.f), deb = a <= b ? z.d : z.f, k = M.kOf.has(deb.id) ? M.kOf.get(deb.id) : sumVertex(T, deb).k; /* v0.73.0 : point d'alerte éventuellement fusionné */
    if (!altBetween(T, vS(k), Math.min(a, b))) out.push({ k, id: z.d.zid, txt: `${pointLabel(deb).replace('-DEB', '')} : pas de zone de posé entre le point d'alerte ${fmtInt(pha(T[k]))}${M[k] != null ? '-MINI' + M[k] : ''} et le début de la zone` });
    /* v0.51.4 (Henri) : une 2e zone de posé APRÈS la zone délicate, à moins de prm.zdAfterKm (1 km) de sa fin, le long de la trace. Pas pour les sommets. */
    const e = Math.max(a, b), dA = Math.max(0, +prm.zdAfterKm || 0) * 1000; if (!altBetween(T, e - 1, e + dA + 1)) out.push({ k, id: z.d.zid, txt: `${pointLabel(deb).replace('-DEB', '')} : pas de zone de posé après la fin de la zone, à moins de ${fmt1(dA / 1000)} km` }); });
  else { const Z = zdSpans(); isv().points.forEach(S => { if (S.auto !== 'S') return; const s = sOf(T, S); if (Z.some(z => s >= z.s0 - 1 && s <= z.s1 + 1)) return; /* sommet dans une zone délicate : contrôlé avec la zone */
    const k = M.kOf.has(S.id) ? M.kOf.get(S.id) : sumVertex(T, S).k; if (!altBetween(T, vS(k), s)) out.push({ k, id: S.id, txt: `${pointLabel(S)} : pas de zone de posé entre le point d'alerte ${fmtInt(pha(T[k]))}${M[k] != null ? '-MINI' + M[k] : ''} et le sommet` }); }); }
  return out;
}
/* v0.29.0 (Henri) : sommet / zone délicate sans zone de posé avant elle → elle et son point d'alerte en ORANGE (comme « à revérifier ») */
function probSet() { const L = (sol && sol.ok) ? stepProblems('S').concat(stepProblems('zd')) : []; return { ids: new Set(L.map(x => x.id)), ks: new Set(L.map(x => x.k)) }; }
/* v0.35.8 (Henri) : étape « caps » validée toute seule quand les DEUX caps sont à la dizaine (plus de boucle « arrondir » → trace bougée → revérifier → arrondir) */
function capsRound() { if (!sol || !sol.ok) return false; const r = h => Math.round(magOf(h)) % 10 === 0; return passInfo() ? r(sol.acHeading) : r(sol.cap) && r(sol.acHeading); } /* v0.51.0 : dans un passage, seul le cap avion s'arrondit */
function stepRefreshBefore(id) { /* les étapes « trace » faites avant id acceptent la trace actuelle (elle n'a bougé que par l'action de l'étape id) */
  const st = STEPS.find(x => x.id === id), sig = traceSig(), I = isv(); if (!st) return;
  STEPS.slice(0, STEPS.indexOf(st)).forEach(x => { const r = (I.steps || {})[x.id]; if (x.tr && r && r.s === 'done') r.sig = sig; }); }
/* v0.38.0 (Henri) : « Appliquer » le FL pour 4 s de chute : change le FL (et remet le temps de chute de référence) ; la trace ne bouge pas,
   le vecteur oui (vitesse sol plus faible plus bas) → étapes Vecteur et Points OSO à revérifier, retour à la carte */
function cdoRefT() { /* consigne de temps de chute donnée au para quand le FL a été appliqué avec le vecteur à la main ; null sinon (FL ou vecteur changés depuis) */
  const I = isv(), c = I.cdoRef; if (!c || !sol || !sol.ok || !I.manual || +I.fl !== c.fl || JSON.stringify(I.manual) !== c.m || sol.tFall < c.t - 0.05) return null; return c.t; }
/* v0.39.4 (Henri) : vecteur à la main + changement de FL (Appliquer OU saisie, plus haut ou plus bas) = RIEN ne change sauf le vecteur :
   même point d'ouverture sur la trace (point de largage recalé de la dérive en chute), même cap para ; seules les étapes Vecteur et
   Points OSO sont à revérifier. Aller-retour de FL = retour à l'identique. « Vect. auto » reste le seul moyen de tout recalculer. */
/* v0.42.1 (Henri, photo Oloron 22/11) : « Appliquer » le FL pour 4 s affichait « La trace a bougé : revérifie les sommets S ». Cause : la
   signature de la trace (traceSig) englobe le point du haut (OUV) ; changer de FL change la hauteur d'ouverture, donc ce seul point
   (ouverture terminée 7 859 → 7 812 m), alors que la route ne bouge pas. Les étapes étaient recalées, pas les sommets S ni les zones
   délicates. Règle : si tous les points de la trace sous l'ouverture sont restés au même endroit (2 m près, mêmes hauteurs), on recale
   aussi les sommets S et zones délicates qui étaient à jour. Sinon (route vraiment changée), l'alerte reste. */
function traceGrid() { return sol && sol.ok ? sol.trace.slice(1).map(q => ({ h: Math.round(pha(q)), lat: q.lat, lng: q.lng })) : []; }
function sameRoute(g0) { const g1 = traceGrid(), m = new Map(g0.map(q => [q.h, q])); let n = 0;
  const P0 = isv().ptu; for (const q of g1) { const p = m.get(q.h); if (!p) continue; n++; if (Calc.dist(p, q) > 2 + 0.001 * (P0 ? Calc.dist(P0, q) : 0)) return false; } /* tolérance : 2 m + 1 m par km depuis le PTU (précision du cap recalculé, 0,01°) */ return n >= Math.min(2, g1.length); }
/* v0.51.2 (Henri, 24/11) : « Appliquer » (ouverture à la hauteur de la trace) faisait passer TOUTES les étapes faites en « à revérifier,
   la trace a bougé » alors que la route ne bouge pas. Cause : la signature de la trace (traceSig) englobe ses points du haut ; en abaissant
   l'ouverture, la trace commence plus bas (points du haut retirés), donc la signature change. Seules les étapes Vecteur et Points OSO
   étaient recalées. Même défaut en hauteur gardée quand le FL change. Règle (comme flKeepTrace) : si tous les points de la trace restés
   sous l'ouverture n'ont pas bougé (sameRoute), les étapes qui étaient à jour suivent la nouvelle signature. */
function stepsRebase(I, sig0, g0) { if (!sameRoute(g0)) return; const sig = traceSig(); I.steps = I.steps || {};
  STEPS.forEach(st => { const r = I.steps[st.id]; if (st.tr && r && r.s === 'done' && (!r.sig || sigSame(r.sig, sig0)) && !r.force) r.sig = sig; }); }
function rebaseSum(sig0, g0) { if (!sameRoute(g0)) return; const sig = traceSig(); isv().points.forEach(q => { if ((q.auto === 'S' || q.kind === 'zd') && (!q.sig || sigSame(q.sig, sig0))) q.sig = sig; }); syncSumWarn(); }
function flKeepTrace(fl, manualPre) {
  const I = isv(); compute(); const g0 = traceGrid(), s0 = traceSig(); if (!sol || !sol.ok) { I.fl = fl; changed(); return false; }
  if (!I.manual) { /* v0.42.2 (Henri) : changer le FL avec le vecteur automatique ne remet PAS tout en automatique — le vecteur tel qu'il
                      est est considéré comme forcé (point de largage figé, hauteur d'ouverture = celle de la trace là où est le para),
                      puis on garde la trace comme pour un vecteur à la main. Seul « Vect. auto » recalcule tout. */
    I.manual = { lat: sol.vec.attach.lat, lng: sol.vec.attach.lng }; I.keepH = false; I.along = alongAt(sol.cap); I.capManual = null; solKey = null; compute();
    if (!sol || !sol.ok) { I.fl = fl; changed(); return false; } }
  if (I.keepH) { /* v0.40.0 — hauteur d'ouverture gardée : c'est le temps de chute qui est gardé, donc l'ouverture et le cercle suivent le FL ; le vecteur est ramené dans le nouveau cercle au besoin */
    /* v0.42.2 (Henri) : changer le FL ne bouge jamais la trace — la route actuelle est figée (I.along) et le point d'ouverture du para
       reste où il est ; seuls le vecteur, le temps de chute et la hauteur d'ouverture changent */
    const tgt = sol.ouvO ? { lat: sol.ouvO.lat, lng: sol.ouvO.lng } : null; if (!I.along) I.along = alongAt(sol.cap); I.fl = fl; solKey = null;
    if (tgt) keepO(tgt); manualFit(); I.steps = I.steps || {}; stepsRebase(I, s0, g0); ['vec', 'oso'].forEach(id => { I.steps[id] = { s: 'done', sig: traceSig(), force: 1 }; }); rebaseSum(s0, g0); changed(); return 'keep'; }
  if (!I.along) I.along = alongAt(sol.cap); /* v0.43.0 : changer le FL fige la route (sinon la trace la plus haute possible change avec le FL) */
  const capM = Math.round(magOf(sol.cap)) % 360, sig0 = traceSig();
  /* v0.42.2 : FL trop bas pour que le para s'ouvre encore au même point (l'avion est plus bas que cette ouverture + le temps de chute
     réglé) → le point d'ouverture DESCEND le long de la même trace jusqu'à la hauteur d'ouverture possible à ce FL. La route ne bouge pas. */
  let target = { lat: sol.attachOuv.lat, lng: sol.attachOuv.lng };
  { const p = Calc.solve(Object.assign({}, calcInput(I), { fl, manual: null, keepH: false, along: null, capManual: sol.cap }), prm, F, elev0());
    if (p.ok && p.hOpen < sol.attachH - 1) { const T = sol.trace; for (let i = 1; i < T.length; i++) if (T[i].h <= p.hOpen) { const f = (T[i - 1].h - p.hOpen) / Math.max(1e-6, T[i - 1].h - T[i].h); target = { lat: T[i - 1].lat + (T[i].lat - T[i - 1].lat) * f, lng: T[i - 1].lng + (T[i].lng - T[i - 1].lng) * f }; break; } manualPre = null; } }
  let m = manualPre; if (!m) { /* recalage sur le point d'ouverture lui-même (ouvO = largage + dérive en chute) : converge même quand l'ancien
                                 point de largage est hors de portée au nouveau FL (keepOuvSolve, qui suit attachOuv, divergeait : 12 km) */
    const inp = calcInput(I); let mm = I.manual, s = null;
    for (let k = 0; k < 8; k++) { s = Calc.solve(Object.assign({}, inp, { fl, manual: mm }), prm, F, elev0()); if (!s.ok || !s.ouvO) break;
      const d = Calc.toLocal(s.ouvO, target); if (Math.hypot(d.x, d.y) < 2) break; mm = Calc.fromLocal(mm, d); }
    if (s && s.ok && !(s.manualGap > 100)) m = mm; }
  if (m) I.manual = m; I.fl = fl; changed();
  if (sol && sol.ok && Math.round(magOf(sol.cap)) % 360 !== capM) setCap(capM);
  I.steps = I.steps || {}; const sig = traceSig();
  STEPS.forEach(st => { const r = I.steps[st.id]; if (st.tr && r && r.s === 'done' && (!r.sig || sigSame(r.sig, sig0) || r.force)) { r.sig = sig; delete r.force; } }); /* seules les étapes à jour avant le changement suivent */
  ['vec', 'oso'].forEach(id => { I.steps[id] = { s: 'done', sig, force: 1 }; }); rebaseSum(s0, g0);
  persist(); syncSteps(); return true;
}
/* v0.47.0 (Henri, 23/11) : vecteur rentré (ou déplacé) en GARDANT la hauteur d'ouverture → le para s'ouvre au-dessus de la trace. On dit
   quelle serait l'ouverture la plus basse, celle de la trace à cet endroit (ce que donnerait « Changer »), avec un bouton Appliquer,
   sur le modèle du FL pour 4 s. Même point d'ouverture sur la trace, même route ; calculé à la demande (plusieurs résolutions). */
let openLowC = { k: null, v: null };
function openLowInfo() {
  const I = isv(); if (!sol || !sol.ok || !I.manual || !I.keepH || !sol.attachOuv) return null;
  const key = JSON.stringify([solKey, I.manual, I.fl, sol.cap, sol.hOpen]); if (openLowC.k === key) return openLowC.v;
  let v = null;
  try { const inp = Object.assign(calcInput(I), { keepH: false, along: alongAt(sol.cap) }), r = keepOuvSolve(inp, +I.fl, sol.attachOuv, elev0()), s2 = r.s;
    if (s2 && s2.ok && !s2.err && s2.hOpen < sol.hOpen - 50) v = { m: r.m, cap: sol.cap, can: sol.wk, hOpen: s2.hOpen, hCmd: cdoA(s2), tFall: s2.tFall, gain: sol.hOpen - s2.hOpen };
  } catch (err) { console.error(err); }
  openLowC = { k: key, v }; return v;
}
function applyOpenLow() {
  const q = openLowInfo(); if (!q) return; const I = isv(), g0 = traceGrid(), s0 = traceSig();
  if (passMoving(I)) { I.keepH = false; passMem = {}; solKey = null; compute(); } /* équipe d'un passage : seul le mode change, le vecteur reste imposé */
  else { I.keepH = false; I.along = { cap: q.cap, can: q.can }; I.manual = q.m; I.capManual = null; I.cdoRef = null; solKey = null; manualFit(); }
  I.steps = I.steps || {}; stepsRebase(I, s0, g0); ['vec', 'oso'].forEach(id => { I.steps[id] = { s: 'done', sig: traceSig(), force: 1 }; }); rebaseSum(s0, g0);
  stepFocus = 'vec'; persist(); closeSheet(); changed(); syncSteps(); redraw();
  toast(sol && sol.ok ? `Ouverture abaissée sur la trace : CDO ${fmtInt(cdoA(sol))} m. Revérifie le vecteur de largage puis les points OSO` : 'Ouverture abaissée');
}
function applyFlMin4() {
  if (!sol || !sol.ok || sol.flMin4 == null) return; const I = isv(), fl = sol.flMin4, g0 = traceGrid(), s0 = traceSig();
  if (I.manual && I.keepH) { /* hauteur gardée et temps de chute ≠ référence : même ouverture au même endroit, avec le temps de référence */
    const tR = +prm.tRef > 0 ? +prm.tRef : 4, r = keepOuvSolve(Object.assign(calcInput(I), { tFall: tR }), fl, sol.attachOuv, elev0());
    if (r.s && r.s.ok) I.manual = r.m; I.fl = fl; I.tFall = tR; I.cdoRef = null; manualFit();
    I.steps = I.steps || {}; stepsRebase(I, s0, g0); ['vec', 'oso'].forEach(id => { I.steps[id] = { s: 'done', sig: traceSig(), force: 1 }; }); rebaseSum(s0, g0); }
  else if (flKeepTrace(fl, sol.flMin4Manual)) I.cdoRef = { t: +prm.tRef > 0 ? +prm.tRef : 4, fl, m: JSON.stringify(I.manual) }; /* v0.39.0 (Henri) : consigne « 4 s » même si le réel est un peu plus long (arrondis) */
  else { I.tFall = +prm.tRef > 0 ? +prm.tRef : 4; I.cdoRef = null; I.steps = I.steps || {}; ['vec', 'oso'].forEach(id => { I.steps[id] = { s: 'done', sig: traceSig(), force: 1 }; }); }
  stepFocus = 'vec'; persist(); closeSheet(); changed(); syncSteps(); redraw();
  toast(`FL${String(fl).padStart(3, '0')} appliqué : revérifie le vecteur de largage puis les points OSO`);
}
function roundCaps() {
  if (passInfo()) { /* v0.51.0 (Henri) : jamais d'arrondi d'office — c'est cette étape, faite à la main, qui arrondit le cap avion du passage */
    const L = passLead(isv()), s0 = passSols(L)[0].sol; if (!s0 || !s0.vec) return; const h = s0.acHeading, ca = ((Math.round(magOf(h) / 10) * 10) % 360 + 360) % 360;
    ask(`Arrondir le cap avion du passage à la dizaine ? ${hdg(h)} → ${String(ca).padStart(3, '0')}° M. Le passage tourne autour de son milieu et rentre juste ce qu'il faut pour que toutes les équipes restent dans leur zone.`, undefined, null, 'Arrondir').then(ok => { if (!ok) return;
      const r = passRound(L); solKey = null; if (r.ok) stepRefreshBefore('caps'); persist(); fillInputs(); redraw();
      toast(r.ok ? `Cap avion du passage ${hdg(r.h)}${r.dist > 1 ? ` · passage rentré de ${fmtInt(Math.round(r.dist))} m` : ''}` : 'Impossible d\'arrondir : à la dizaine près, aucune position ne garde toutes les équipes dans leur zone'); });
    return; }
  if (!sol || !sol.ok) return; const cp = Math.round(magOf(sol.cap) / 10) * 10 % 360;
  ask(`Arrondir à la dizaine ? Cap para ${hdg(sol.cap)} → ${String(cp).padStart(3, '0')}° M, puis cap avion arrondi aussi. Tu pourras ensuite forcer une autre valeur dans Prépa ISV › Données de vol.`, undefined, null, 'Arrondir').then(ok => {
    if (!ok) return; setCap(cp); compute(); if (sol && sol.ok) { const ca = Math.round(magOf(sol.acHeading) / 10) * 10 % 360; setAcH(ca); }
    stepRefreshBefore('caps'); persist(); redraw();
    /* v0.94.13 (Henri, 25/12) : l'arrondi déplace le vecteur, donc les points jaunes : le retour à « Vecteur de largage · à revérifier »
       (vert / rouge déplacés, stepMoved) est VOULU — il faut rechercher une zone de posé OSO. Ne pas recaler r.vg / r.vr ici (essayé en 0.94.12, annulé). */
    toast(sol && sol.ok ? `Cap para ${hdg(sol.cap)} · cap avion ${hdg(sol.acHeading)}` : '');
  });
}
/* v0.52.4 (Henri) : « Poser » de l'étape Points OSO : zoom seulement sur les points OSO jaunes (greyPoints, dessinés en C_LOW), sans le vecteur */
function fitOso() { const pts = greyPoints() || lowPoints() || []; if (!pts.length) return fitVec(); closeSheet();
  /* v0.66.14 (Henri) : carte déjà centrée à moins de prm.osoKm (distance qui fait d'une zone de posé une zone OSO) d'un point jaune → on la laisse telle quelle, zoom compris ;
     sinon cadrage sur les points jaunes comme avant */
  const c = map.getCenter(), Y = greyPoints() || [];
  if (Y.some(y => { const q = Calc.toLocal(y, { lat: c.lat, lng: c.lng }); return Math.hypot(q.x, q.y) <= (+prm.osoKm || 0) * 1000; })) return;
  fitBox(pts); }
function fitVec() { if (!sol || !sol.ok) return; const pts = [sol.vec.green, sol.vec.red]; (lowPoints() || []).forEach(p => pts.push(p)); (greyPoints() || []).forEach(p => pts.push(p)); closeSheet(); fitBox(pts); }
const STEPS = [ /* ordre v0.36.1 (Henri) : altitudes avant ZRT, OSO juste après les caps, zones intermédiaires juste avant court/long */
  /* v0.89.0 : étape « Créer la zone » supprimée — le lieu se crée tout seul à la pose de la ZMT (ou au chargement des premiers fichiers) */
  /* v0.64.0 (Henri, 08/12) : fond de carte, altitudes, ZRT et météo = une seule étape. Deux boutons : charger d'un coup tous les fichiers
     de la zone, ou autoriser Internet pour tout. Faite dès qu'un fichier est là ou qu'un accès Internet est donné. */
  { id: 'files', z: 1, t: 'Fichiers du lieu', note: () => (aipWant() ? 'il manque le fichier AIP' : ''), pop: () => (aipWant() ? `Il manque le fichier des zones de l'AIP. Site du SIA, <a href="${AIP_URL}" target="_blank" rel="noopener">www.sia.aviation-civile.gouv.fr</a> : tape « XML » dans la barre de recherche, télécharge « Données aéronautiques XML », puis charge ici le .zip tel quel.` : ''), get own() { return aipWant(); }, d() { return aipWant() ? 'Il manque le fichier des zones de l\'AIP : sans lui, l\'appli ne peut pas te dire quelles zones faire activer, ni si le vecteur en sort. Comment l\'obtenir : cadre bleu sous « Zones de l\'AIP ». Si tu n\'en veux pas, « Sans zones de l\'AIP » dans le bandeau jaune : l\'appli ne te le redemande plus pour ce lieu.' /* v0.93.2 (Henri) : mode d'emploi du SIA seulement dans le cadre bleu */ : this._d; }, _d: 'Charge d\'un coup tous les fichiers de la zone (fond de carte GeoTIFF ou MBTiles, altitudes, météo GRIB, ZRT en KML ou PDF de SUP AIP, zones de l\'AIP = le .zip « Données aéronautiques XML » du site du SIA) : l\'appli les trie toute seule. Sinon, « Internet pour tout ». Sans l\'un ni l\'autre, l\'appli ne va rien chercher sur Internet. Tout se retrouve et se complète ci-dessous.',
    auto: () => filesAny() && !aipAsk(), /* v0.76.0 (Henri, 21/12) : l'étape ne se valide plus sans fichier AIP, sauf ZRT chargée ou « Sans zones de l'AIP » */
    btns: () => (aipWant() ? [['✈️ Charger le fichier AIP', () => ZF.ui.pick(), 'go'], ['Sans zones de l\'AIP', () => { current.aipSkip = true; persist(); hideStepInfo(); syncSteps(); }]]
      : [['📂 Charger les fichiers', () => ZF.ui.pick(), 'go']].concat(window.ISV_STANDALONE ? [] : [['🌐 Internet pour tout', () => ZF.ui.netAll(), 'go']])), go: () => goSec('isv', 'Fichiers du lieu') },
  /* v0.72.0 (Henri, 10/12) : Équipe AVANT la ZMT et le PTU — la trace et le couloir de contrôle du relief sont justes dès la pose du PTU */
  { id: 'team', t: 'Équipe', d: 'Vérifie la composition et la configuration de l\'équipe (voiles, masses, temps de sortie) : la trace en dépend dès la pose du PTU.', go: () => goSec('isv', 'Équipe') },
  { id: 'zmt', z: 1, t: 'Point ZMT', d: 'Pose la zone de posé (ZMT).', auto: () => !!(current.id && zmtOf(isv())), go: () => startPlacing('Z'), goL: '📍 Toucher la carte', more: () => [['⌨ Coordonnées', () => $('btnCoordZ').click()]] }, /* v0.94.3 (Henri) : nom parlant au lieu de « Aller », et les coordonnées directement dans le bandeau */
  { id: 'ptu', t: 'Point d\'entrée PTU', d: 'Pose le PTU : la trace apparaît.', auto: () => !!isv().ptu, go: () => startPlacing('P'), goL: '📍 Toucher la carte', more: () => [['⌨ Coordonnées', () => $('btnCoordP').click()]] },
  /* v0.51.0 (Henri) : passage à plusieurs équipes — pour chaque équipe : Équipe, ZMT, PTU ; une fois toutes les équipes posées :
     Vecteur puis « Arrondir » le cap avion du passage ; ensuite seulement les étapes de trace de chaque équipe.
     lk = équipe suivante seulement ; pa = toute équipe d'un passage ; p = étape gardée par la première équipe (commune au passage) */
  { id: 'tzmt', lk: 1, t: 'ZMT de l\'équipe', d: 'Pose la ZMT de cette équipe. Pour prendre la même zone qu\'une autre équipe, touche SA ZMT : son PTU est repris avec, et le passage est recalé.', auto: () => isv().zst !== 'todo', go: () => startTeamPlace(), goL: 'Poser' },
  { id: 'tptu', lk: 1, t: 'PTU de l\'équipe', d: 'Pose le PTU de cette équipe. Pointillé intérieur : possible sans rien bouger. Pointillé extérieur : possible en décalant le passage. Sa trace apparaît.', auto: () => teamPlaced(isv()), go: () => startTeamPlace(), goL: 'Poser' },
  { id: 'pall', pa: 1, t: 'Toutes les équipes du passage posées', d: 'Chaque équipe du passage doit avoir sa ZMT et son PTU avant de vérifier le vecteur et d\'arrondir le cap avion.', auto: () => passTeams().every(teamPlaced), go: () => { const X = passTeams().find(x => !teamPlaced(x)); if (X) { if (current.cur !== X.id) openIsv(X.id); setTimeout(startTeamPlace, 60); } }, goL: 'Poser' },
  { id: 'vec', t: 'Vecteur de largage', tr: 1, mv: 'vec', note: () => (aipAsk() ? 'pas de fichier AIP' : ''), more: () => (aipAsk() ? [['✈️ Fichier AIP', () => ZF.ui.pick()]] : []), /* v0.76.0 (Henri) : rappel du fichier AIP, il sert à régler le vecteur */ need: () => !relBad(), /* v0.72.0 (Henri) : ne se valide pas tant que la trace passe trop près du relief */ /* v0.52.7 (Henri) : à revérifier seulement si le vecteur a bougé */ d: 'Vérifie sa position avec les points d\'ouverture (OUV = para sur la trace), les points d\'ouverture OSO et les points de posé OSO (point haut). Les points d\'ouverture et les projections du vert et du rouge après dérive sous RSE doivent rester dans la zone de relaxation. Appui long sur le vecteur ou sur un de ces points : déplacer ou rentrer le long de la trace, en gardant ou en changeant la hauteur d\'ouverture ; points vert et rouge : pivoter (la trace ne bouge pas). Relief : l\'étape ne se valide pas tant qu\'une portion de la trace est en orange (moins que la marge au-dessus du terrain) ; corrige à la main ou avec « Corriger ». Zones aériennes : en bleu, les zones à faire activer pour toutes les traces de la zone de relaxation ; en rouge, les parties de la trace affichée et du largage hors de toute zone, recalculées pendant que tu déplaces le vecteur.', go: fitVec },
  { id: 'caps', p: 1, t: () => (passInfo() ? 'Cap avion du passage' : 'Cap para et cap avion'), tr: 1, auto: capsRound, d: () => (passInfo() ? 'Arrondis le cap avion à la dizaine pour simplifier les consignes : le passage tourne autour de son milieu et rentre juste ce qu\'il faut pour que toutes les équipes restent dans leur zone. Ce n\'est jamais fait d\'office : « Passer » le laisse tel quel. Les caps para découlent de la position de chaque équipe ; ils sont donnés arrondis dans le Briefing.' : 'Arrondis-les à la dizaine pour simplifier les consignes ; tu peux ensuite forcer une autre valeur.'), go: roundCaps, goL: 'Arrondir' },
  { id: 'oso', t: 'Points OSO', tr: 1, noRt: 1, need: () => isv().points.some(q => q.kind === 'alt' && altPos(q).oso), /* v0.52.6 (Henri) : plus validée toute seule (on pose souvent 2 points OSO) : « Fait » à la main ; need = contrôle permanent */ d: 'Pose au moins une zone de posé alternative près des points de posé OSO (point haut) : elle se nomme OSO toute seule.', go: () => { fitOso(); placeAlt(); }, goL: 'Poser' },
  { id: 'cl', t: 'Point court et point long', tr: 1, pts: 1, auto: () => isv().points.some(q => q.kind === 'alt' && altPos(q).court) && isv().points.some(q => q.kind === 'alt' && altPos(q).long),
    d: 'Pose une zone alternative en amont de la ZMT (COURT) et une en aval, au-delà du PTU (LONG) : elles se nomment toutes seules.', go: () => { const z = zmtOf(), c = map.getCenter(), a = altPos({ lat: c.lat, lng: c.lng }); if (z && !a.court && !a.long) map.panTo(LL(z), { animate: false }); placeAlt(); }, goL: 'Poser' }, /* v0.63.1 (Henri, 03/12) : « Poser » garde le zoom et centre la carte sur la ZMT ; v0.66.15 (Henri) : sauf si le centre de la carte est déjà dans la zone COURT ou LONG (même règle que altPos) → carte laissée telle quelle, zoom compris */
  { id: 'zd', t: 'Zones délicates', tr: 1, mv: 'zd', /* v0.66.16 (Henri, 09/12) : AVANT « Coupe et sommets » — on décide la zone délicate sur le relief et l'absence de zones de posé ; ensuite seulement on pose les sommets utiles (ceux d'une zone partagent son point d'alerte) */ /* v0.52.7 : seulement si la trace a bougé entre le point d'alerte et la fin d'une zone délicate */ d: 'Définis les zones délicates : ＋ Point, 3e bouton, début puis fin sur la trace.', go: () => { openPtPop(); zdStart(); }, goL: 'Poser' },
  { id: 'cut', t: 'Coupe et sommets', tr: 1, mv: 'S', /* v0.52.7 : seulement si la trace a bougé entre un point d'alerte et son sommet */ d: () => `Vérifie la coupe et place les sommets S. « Proposer les sommets » les pose tout seul : un relief qui domine son entourage d'au moins ${fmtInt(+prm.sumProm || 0)} m, sauf s'il est couvert par un sommet d'avant ; les écartés restent en gris sur la coupe. Appui sur un sommet de la coupe : le supprimer ; bouton +S sous la punaise : en ajouter un.`, btns: () => [['Coupe', () => { closeSheet(); openCut(); }, 'go'], ['Proposer les sommets', proposeSummits, 'go']], go: () => { closeSheet(); openCut(); }, goL: 'Coupe' },
  { id: 'sumz', t: 'Zones de posé des sommets et des zones délicates', tr: 1, chk: 'Szd', /* v0.57.0 (Henri, 01/12) : fusion de « zone de posé avant chaque sommet » et « avant et après chaque zone délicate », après la pose de tous les sommets et des zones délicates */ d: () => `Il faut une zone de posé entre chaque point d'alerte et son sommet, et pour chaque zone délicate une entre le point d'alerte et le début de la zone, plus une après sa fin, à moins de ${fmt1(+prm.zdAfterKm || 0)} km. Recule le point d'alerte (appui sur le point -MINI) ou pose une zone alternative.` },
  { id: 'inter', t: 'Zones de posé intermédiaires', tr: 1, noRt: 1, /* v0.52.7 (Henri) : pas de bandeau quand la trace bouge */ d: 'Parcours la trace et pose autant de zones de posé alternatives que nécessaire : elles se nomment INT toutes seules.', go: placeAlt, goL: 'Poser' },
  /* v0.66.0 (Henri, 08/12) : deux étapes à la toute fin, ZDR d'abord (en la parcourant on arrive au point où commence la ZPN), ZPN ensuite.
     Zones facultatives : own = l'étape a ses propres boutons (« Prévoir » / « Sans », puis « Régler » / « Fait ») à la place de « Fait » et
     « Passer ». noRt : les zones suivent la trace toutes seules, jamais « à revérifier ». */
  { id: 'zdr', t: 'ZDR (zone de descente rapide)', tr: 1, noRt: 1, own: 1, d: () => `Facultative. Ligne où prendre les oreilles à l'écart de la trace : elle la quitte à ${fmtInt(+prm.zdrAng || 30)}° au premier point de passage au moins ${fmtInt(+prm.zdrDrop || 0)} m sous le point OUV, la longe à ${fmtInt(+prm.zdrOff || 200)} m et y revient là où commence la ZPN. « Prévoir » la dessine avec ces valeurs, du côté opposé à la ZPN, et recentre la carte sur son départ ; départ, fin, côté et écart se règlent juste en dessous (réduis la feuille avec la poignée pour voir la carte en même temps). « Sans ZDR » valide l'étape sans rien dessiner.`, btns: () => zxStepBtns('zdr'), go: () => (isv().zx && isv().zx.zdr ? zxEdit('zdr', true) : zxPlan('zdr')) },
  { id: 'zpn', t: 'ZPN (zone de perte de niveau)', tr: 1, noRt: 1, own: 1, d: () => `Facultative. Circuit d'attente du para arrivé trop haut au point ${fmtInt(+prm.zpnH || 1500)} de la trace : un segment perpendiculaire de ${fmtInt(+prm.zpnOff || 400)} m, puis une ligne parallèle à la trace, en sens inverse, avec un point tous les ${fmtInt(+prm.zpnStep || 100)} m de hauteur, chacun en face du point de même hauteur de la trace. Côté par défaut : celui de la main de la PTU ; le changer bascule la ZDR de l'autre côté. « Sans ZPN » valide l'étape sans rien dessiner.`, btns: () => zxStepBtns('zpn'), go: () => (isv().zx && isv().zx.zpn ? zxEdit('zpn', true) : zxPlan('zpn')) },
];
const stepT = st => (typeof st.t === 'function' ? st.t() : st.t), stepD = st => (typeof st.d === 'function' ? st.d() : st.d);
const stepHost = st => (st.z ? current : (st.p && passInfo() ? passLead(isv()) : isv())); /* v0.51.0 : étape commune au passage → gardée par la première équipe */
/* Étapes qui valent pour l'ISV ouverte : une équipe suivante n'a pas « Point ZMT » ni « PTU » de la zone mais les siens */
function stepList() { const I = isv(), P = passInfo(I); return STEPS.filter(st => (st.lk ? !!I.link : st.pa ? !!P : !(I.link && (st.id === 'zmt' || st.id === 'ptu')))); }
function stepState(st) { /* 'done' (vert), 'skip' (passée), 'recheck' (orange : faite mais la trace a bougé), 'todo' */
  if (st.id === 'vec' && outBad()) { const r0 = (isv().steps || {}).vec; return r0 && r0.s === 'done' ? 'recheck' : 'todo'; } /* v0.82.0 : file hors zone */
  const H = stepHost(st), r = (H.steps || {})[st.id]; /* étapes de la zone (documents, ZMT) gardées par la zone, les autres par l'ISV */
  if (r && r.s === 'skip' && !r.force) return 'skip';
  if (st.pts && st.auto && !st.auto()) return 'todo'; /* v0.42.2, voir ci-dessous */
  if (st.need && !st.need()) return 'todo'; /* v0.52.6 (Henri) : faite à la main, mais redevient « à faire » dès qu'aucun point ne remplit la condition (supprimé, vecteur bougé) */
  if (r && r.force) return 'recheck'; /* v0.38.0 : revérification demandée (ex. FL changé pour 4 s de chute) */
  if (r && r.s === 'skip') return 'skip';
  /* v0.42.2 (Henri) : étapes qui dépendent de points posés (OSO, court/long) : si le point n'existe plus (supprimé, ou plus à la bonne
     place), l'étape redevient « à faire », même si elle avait été validée (« Fait » après un changement de FL…) */
  if (st.pts && st.auto && !st.auto()) return 'todo';
  if (st.auto && st.auto()) return r && r.force ? 'recheck' : 'done';
  if (st.chk) { if (st.tr && (!sol || !sol.ok)) return 'todo'; return stepProblems(st.chk).length ? 'todo' : 'done'; }
  if (r && r.s === 'done' && st.mv) return stepMoved(st, r) ? 'recheck' : 'done';
  if (r && r.s === 'done') return st.tr && !st.noRt && r.sig && !sigSame(r.sig, traceSig()) ? 'recheck' : 'done'; /* noRt : pas de « à revérifier » quand la trace bouge (le contrôle need suffit) */
  return 'todo';
}
/* v0.52.7 (Henri, 26/11) : « à revérifier » selon ce qui a VRAIMENT bougé. vec : vert ou rouge déplacé de plus de prm.routeTol depuis
   « Fait » (r.vg / r.vr) ; S / zd : un sommet ou une zone délicate dont la portion de trace a bougé (sStale). */
function stepMoved(st, r) {
  if (st.mv === 'vec') { if (!sol || !sol.ok) return false; if (!r.vg) { r.vg = { lat: sol.vec.green.lat, lng: sol.vec.green.lng }; r.vr = { lat: sol.vec.red.lat, lng: sol.vec.red.lng }; return false; }
    const tol = Math.max(1, +prm.routeTol || 50); return Calc.dist(r.vg, sol.vec.green) > tol || Calc.dist(r.vr, sol.vec.red) > tol; }
  return isv().points.some(q => (st.mv === 'S' ? q.auto === 'S' : q.kind === 'zd') && sStale(q)); }
async function finalReview() { if (!sol || !sol.ok || !sol.trace) return; const p = openCut(); await new Promise(r => setTimeout(r, 60));
  const pts = sol.trace.map(q => ({ lat: q.lat, lng: q.lng })), z = zmtOf(), I = isv(); if (z) pts.push(z); if (I.ptu) pts.push(I.ptu); fitBox(pts); await p; }
function stepSet(id, s) { if (s === 'done' && id === 'vec' && outBad()) { toast('Des ouvertures sont hors de la zone de relaxation (anneaux rouges). Corrige avant de valider le vecteur.'); return; } /* v0.82.0 */
  if (s === 'done' && id === 'vec' && relBad()) { toast('Relief : la trace passe trop près du terrain (portion orange). Corrige avant de valider le vecteur.'); return; } /* v0.72.0 */
  const st = STEPS.find(x => x.id === id), H = st ? stepHost(st) : isv(); H.steps = H.steps || {}; if (s) H.steps[id] = { s, sig: traceSig() }; else delete H.steps[id];
  if (s === 'done' && id === 'vec' && sol && sol.ok) Object.assign(H.steps[id], { vg: { lat: sol.vec.green.lat, lng: sol.vec.green.lng }, vr: { lat: sol.vec.red.lat, lng: sol.vec.red.lng } });
  /* v0.66.18 (Henri, 09/12) : fin de l'étape 15 (ZPN, prévue ou non) → la coupe s'ouvre toute seule et la carte se cadre sur toute la trace,
     au-dessus de la fenêtre de la coupe, pour relire l'ensemble (remplace l'étape « Vérification sur la coupe » de la 0.66.17, refusée) */
  if (s === 'done' && id === 'zpn' && $('sheet').classList.contains('hidden')) setTimeout(finalReview, 250); /* pas depuis la liste des étapes du Briefing (feuille ouverte) */
  if (s === 'done' && (id === 'cut' || id === 'zd')) { const sg = traceSig(); isv().points.forEach(q => { if (id === 'cut' ? q.auto === 'S' : q.kind === 'zd') q.sig = sg; }); syncSumWarn(); } /* Fait = sommets / zones délicates revérifiés */
  /* valider une étape = accepter la trace telle qu'elle est : les étapes faites avant ne se rouvrent pas pour ce qu'on vient de faire (ex. caps arrondis) */
  if (s === 'done') stepRefreshBefore(id);
  persist(); syncSteps(); }
const STEP_ICON = { done: '✓', skip: '⏭', recheck: '⚠', todo: '○' };
/* v0.56.0 (Henri, 30/11) : lignes électriques affichées d'office pendant la pose d'une zone de posé alternative (＋ Point › zone alternative,
   ou étape du pas à pas qui en fait poser : OSO, sommets, zones délicates, intermédiaires, court/long), puis remasquées quand on en sort,
   SEULEMENT si elles étaient masquées avant (current.show.pwTmp = c'est l'appli qui les a allumées ; gardé avec la zone pour pouvoir
   les éteindre même après une relance). Les allumer / éteindre à la main dans Affichage reprend la main (pwTmp effacé). */
var curStepId = null;
const PW_STEPS = new Set(['zmt', 'tzmt', 'oso', 'sumz', 'inter', 'cl', 'vec']); /* v0.56.1 (Henri) : toute zone de posé, ZMT comprise ; v0.57.0 : étape Vecteur aussi */
function pwZmtPlacing() { return placing === 'Z' || placing === 'TZ' || placing === 'TM'; }
window.pwZmtPlacing = pwZmtPlacing;
map.on('moveend', () => { if (pwZmtPlacing() && current.show.power && window.powerAuto) window.powerAuto(false); }); /* pose de la ZMT : lignes de l'endroit regardé */
/* v0.57.0 (Henri, 01/12) : à l'étape Vecteur, la zone de relaxation et chaque fichier ZRT / zone de danger s'affichent d'office (avec les
   lignes électriques), puis se remasquent en quittant l'étape, seulement s'ils étaient masqués avant. Marques : show.relaxTmp, z.tmpShow. */
/* v0.80.1 : « contexte » qui affiche d'office (pose d'une zone de posé, pose de la ZMT, étape du pas à pas) ; null = aucun */
function tmpCtx() { const pw = (placing && typeof placing === 'object' && placing.kind === 'alt') ? 'alt' : pwZmtPlacing() ? 'zmt' : (curStepId && PW_STEPS.has(curStepId)) ? 'step:' + curStepId : null, v = curStepId === 'vec' ? 'step:vec' : null;
  return { power: pw, relax: v, aip: v }; }
function powerTmpSync() { try {
  const S = current.show, C = tmpCtx(), M = S.man || {};
  /* PIÈGE (bug du 21/12, v0.80.1) : ne jamais rallumer ce qu'Henri vient d'éteindre à la main dans le même contexte ; le choix à la main
     s'oublie dès qu'on change de contexte (étape suivante, fin de la pose) */
  let ch = false; Object.keys(M).forEach(k => { if (M[k] !== C[k]) { delete M[k]; ch = true; } }); if (ch) S.man = Object.assign({}, M);
  const vec = !!C.relax && M.relax !== C.relax, vecA = !!C.aip && M.aip !== C.aip, want = !!C.power && M.power !== C.power;
  if (want && !S.power) { S.power = true; S.pwTmp = true; ch = true; if (window.powerAuto) setTimeout(() => window.powerAuto(false), 300); }
  else if (!want && S.pwTmp) { S.power = false; delete S.pwTmp; ch = true; }
  if (vec && !S.relax) { S.relax = true; S.relaxTmp = true; ch = true; } else if (!vec && S.relaxTmp) { S.relax = false; delete S.relaxTmp; ch = true; }
  if (vecA && S.aip === false) { S.aip = true; S.aipTmp = true; ch = true; } else if (!vecA && S.aipTmp) { S.aip = false; delete S.aipTmp; ch = true; } /* v0.76.0 : zones de l'AIP aussi */
  const vz = curStepId === 'vec'; (current.zrt || []).forEach(z => { if (vz && z.show === false) { z.show = true; z.tmpShow = true; ch = true; } else if (!vz && z.tmpShow) { z.show = false; delete z.tmpShow; ch = true; } });
  if (ch) { persist(); redraw(); }
} catch (e) {} }
var stepFocus = null; /* étape remise à faire par ↺ : le bandeau la montre en priorité tant qu'elle n'est ni faite ni passée */
function stepEndBar(bar) { const end = () => { const I = isv(); (window._stepEndOff = window._stepEndOff || {})[I && I.id] = 1; window._stepEndShow = null; syncSteps(); };
  bar.innerHTML = `<div class="sh">Préparation terminée <button class="sclose" title="Fermer">✕</button></div><div class="sb"></div>`; bar.classList.remove('hidden'); bar.classList.add('endbar'); bar.querySelector('.sclose').onclick = () => end(); /* v0.94.26 (Henri) : ✕ en haut à droite, pas un bouton de la rangée */
  const sb = bar.querySelector('.sb'), btn = (t, f, c) => { const b = document.createElement('button'); b.textContent = t; if (c) b.className = c; b.onclick = f; sb.append(b); };
  btn('Vue d\'ensemble', () => { end(); openCut(); }, 'go'); btn('Briefing', () => { end(); openSheet('brief'); });
  syncStepBar(); }
function syncSteps() {
  const I = isv(), SL = stepList(), states = SL.map(stepState), n = SL.length, fi = SL.findIndex(x => x.id === stepFocus), open = s => s === 'todo' || s === 'recheck';
  if (fi < 0 || !open(states[fi])) stepFocus = null;
  const i = stepFocus ? fi : states.findIndex(open);
  curStepId = i >= 0 && guideOn() ? SL[i].id : null; powerTmpSync();
  /* v0.94.25 (Henri, 26/12) : préparation terminée (plus aucune étape ouverte, guide actif) → bandeau « Préparation terminée »
     (Vue d'ensemble = coupe, Briefing, ✕) à la place du bandeau des étapes. Remplace l'ouverture automatique de la coupe de la v0.94.23,
     qui cachait la ZPN montrée par le dernier « Fait ». Henri : il revient à chaque rechargement (et en rouvrant l'ISV) ; un appui sur
     un de ses boutons le ferme jusqu'au prochain rechargement (_stepEndOff, en mémoire seulement) ; une étape rouverte le réarme. */
  { const iid = I && I.id, off = window._stepEndOff = window._stepEndOff || {};
    if (i >= 0) delete off[iid];
    window._stepEndShow = i < 0 && guideOn() && !off[iid] ? iid : null; }
  /* v0.91.0 : liste en tête de Prépa ISV = le pas-à-pas dépliable */
  try { renderStepAcc(SL, states, i); } catch (e) { console.error(e); }
  /* bandeau */
  const bar = $('stepBar'); if (!bar) return;
  if (i < 0 && window._stepEndShow) { stepEndBar(bar); return; } bar.classList.remove('endbar');
  if (i < 0) { bar.classList.add('hidden'); syncStepBar(); return; }
  const st = SL[i], s = states[i], pr = st.chk ? stepProblems(st.chk) : [], nt = st.note ? st.note() : '', sub = st.id + (nt ? '+' + nt : '');
  /* v0.35.7 (Henri : bandeaux trop gros) : explication derrière un bouton ⓘ (bulle au-dessus du bandeau, ✕ pour fermer) ; seul un contrôle en défaut reste écrit */
  bar.innerHTML = `<div class="sh">Étape ${i + 1}/${n} · ${esc(stepT(st))}${s === 'recheck' ? ' <span class="rc">à revérifier</span>' : ''}${nt ? ` <span class="rc">${esc(nt)}</span>` : ''} <button class="sinfo" title="Explication">i</button></div><div class="sb"></div>`; /* v0.35.11 (Henri) : plus la liste des défauts dans le bandeau (les points en défaut sont orange sur la carte) ; elle reste dans la bulle ⓘ */
  bar.querySelector('.sinfo').onclick = () => { hideStepInfo(); stepOpenTo(st.id); }; /* v0.91.0 (Henri) : ⓘ ouvre l'étape dépliée dans Prépa ISV */
  if (0) bar.querySelector('.sinfo').onclick = () => !$('stepInfo').classList.contains('hidden') ? hideStepInfo() : showStepInfo( /* v0.35.13 (Henri) : réappui sur ⓘ = fermer */(s === 'recheck' ? 'À revérifier : la trace a bougé depuis que cette étape a été faite. ' : '') + (st.id === 'vec' ? aipVecT() : '') + (st.id === 'vec' && relBad() ? `Relief : il manque ${fmtInt(relNow().miss)} m sous la trace (portion orange, triangle orange sur le terrain le plus haut). ` : '') + stepD(st) + (pr.length ? ' En défaut (orange sur la carte) : ' + pr.map(x => x.txt).join(' ; ') : ''));
  const subNew = stepInfoFor !== sub; if (subNew) hideStepInfo(); stepInfoFor = sub;
  const sb = bar.querySelector('.sb'), btn = (t, f, c) => { const b = document.createElement('button'); b.textContent = t; if (c) b.className = c; b.onclick = f; sb.append(b); };
  if (pr.length) { btn('Reculer le point d\'alerte', () => miniBack(pr[0].k)); btn('Poser une zone', placeAlt); }
  else if (st.btns) st.btns().forEach(b => btn(b[0], b[1], b[2])); /* v0.64.0 : étape à plusieurs boutons */
  else if (st.go) btn(st.goL || 'Aller', () => st.go(), 'go');
  if (st.more && !pr.length) st.more().forEach(b => btn(b[0], b[1], b[2])); /* v0.76.0 : bouton en plus (fichier AIP à l'étape Vecteur) */
  if (!st.own) { /* v0.66.0 : une étape « own » (ZDR, ZPN) apporte ses propres boutons */
  if ((!st.auto && !st.chk) || s === 'recheck') btn('✓ Fait', () => stepSet(st.id, 'done'), 'ok');
  btn('Passer', () => stepSet(st.id, 'skip')); }
  bar.classList.remove('hidden'); syncStepBar();
  /* v0.76.0 (Henri : « une petite bulle comme ça, c'est très bien ») : la bulle s'ouvre toute seule, une fois, quand l'étape réclame le fichier AIP */
  if (subNew && st.pop) { const h = st.pop(); if (h && !bar.classList.contains('off')) requestAnimationFrame(() => { if (stepInfoFor === sub && !bar.classList.contains('hidden') && !bar.classList.contains('off')) showStepInfo(h, true); }); }
}
let stepInfoFor = null;
function showStepInfo(t, html) { const el = $('stepInfo'), bar = $('stepBar'), sp = el.querySelector('span'); if (html) sp.innerHTML = t; /* html : seulement du texte écrit par l'appli (aide du fichier AIP, avec son lien) */ else sp.textContent = t; el.classList.remove('hidden');
  /* 28/12/2026 : petit écran, la bulle montait sous les boutons du haut, son ✕ avec : elle s'arrête sous eux et défile ; trop peu de place : elle passe dessus */
  const r = bar.getBoundingClientRect(), tb = Math.max(0, ...[...document.querySelectorAll('#top button, #top #capInfo')].filter(e => !e.closest('#quick')).map(e => e.getBoundingClientRect()).filter(b => b.height && b.right > r.left && b.left < r.right).map(b => b.bottom)), room = r.top - 12 - tb, low = room < 130;
  Object.assign(el.style, { left: `${Math.round(r.left)}px`, width: `${Math.round(r.width)}px`, bottom: `${Math.round(innerHeight - r.top + 6)}px`, maxHeight: `${Math.round(low ? Math.max(60, r.top - 14) : room)}px`, zIndex: low ? 1010 : '' }); }
function hideStepInfo() { const el = $('stepInfo'); if (el) el.classList.add('hidden'); }
/* v0.35.7 (Henri) : coche « bandeaux jaunes » à côté du titre Préparation pas à pas — cochée par défaut ; décochée = aucun bandeau de guidage, la liste continue de suivre ce qui est fait */
function guideOn() { return store.get('isv.guideBar', true) !== false; }
function syncStepBar() { /* masqué quand la feuille du bas ou la coupe est ouverte ; l'alerte « trace a bougé » se pose au-dessus */
  const bar = $('stepBar'), w = $('sumWarn'), busy = (() => { try { return !!(ptOpen || placing || suspended || zxOpen || whenFirst); } catch (e) { return false; } })() /* v0.66.0 : le bandeau de réglage ZDR / ZPN prend la place */, hide = busy || (() => { try { return !!showOpen; } catch (e) { return false; } })() || (!guideOn() && !stepFocus) || !$('sheet').classList.contains('hidden') || !$('cutBox').classList.contains('hidden');
  bar.classList.toggle('off', hide); avoidQuick(bar); if (hide || bar.classList.contains('hidden')) hideStepInfo();
  w.style.bottom = !bar.classList.contains('hidden') && !hide ? `calc(${bar.offsetHeight + 52}px + env(safe-area-inset-bottom))` : '';
  avoidQuick(w); placeRelWarn(); placeMeasBox(); if (window.placeSupBar) window.placeSupBar(); /* v0.94.29 */
}
/* v0.72.0 : alerte relief, posée au-dessus du bandeau d'étape et de « la trace a bougé » */
function placeRelWarn() { const rw = $('relWarn'), bar = $('stepBar'), w = $('sumWarn'); if (!rw || rw.classList.contains('hidden')) return; const on = !bar.classList.contains('hidden') && !bar.classList.contains('off');
  rw.style.bottom = `calc(${(on ? bar.offsetHeight + 52 : 44) + (w.classList.contains('hidden') ? 0 : w.offsetHeight + 6)}px + env(safe-area-inset-bottom))`; avoidQuick(rw); }
/* v0.34.0 (photo d'Henri sur iPhone) : le bandeau d'étape couvrait le bouton 📏 de la colonne de gauche → s'il chevauche un bouton
   de la colonne, il démarre à droite de la colonne. Piège : lire la position des BOUTONS, jamais la largeur de #quick (bug Safari). */
function avoidQuick(el) {
  if (!el || el.classList.contains('hidden') || el.classList.contains('off')) return;
  /* v0.35.2 (2e photo d'Henri : toujours sur le 📏) : dès que le bandeau descend à hauteur de la colonne de gauche, il part à sa droite */
  const q = [...document.querySelectorAll('#quick button')].map(b => b.getBoundingClientRect()).filter(b => b.height); if (!q.length) { el.style.left = ''; return; }
  /* v0.35.4 (Henri : « tantôt à gauche, tantôt sur les boutons, ça me rend fou ») : TOUJOURS aligné sur le bord droit des boutons de gauche */
  el.style.left = `${Math.round(Math.max(...q.map(b => b.right)) + 8)}px`;
}
new MutationObserver(() => { if (zxOpen && !$('sheet').classList.contains('hidden')) zxClose(); syncStepBar(); }).observe($('sheet'), { attributes: true, attributeFilter: ['class'] }); /* v0.66.0 : ouvrir la feuille du bas referme le bandeau de réglage */
window.addEventListener('resize', () => setTimeout(syncStepBar, 300));
new MutationObserver(syncStepBar).observe($('cutBox'), { attributes: true, attributeFilter: ['class'] });
/* Briefing : étapes non faites en tête */
function briefSteps() { const el = $('briefSteps'); if (!el) return; const L = stepList().map((st, k) => ({ st, k, s: stepState(st) })).filter(x => x.s !== 'done');
  el.innerHTML = L.length ? `<h3>Étapes non faites</h3><ul class="steps">${L.map(x => `<li class="st ${x.s}"><span class="si">${STEP_ICON[x.s]}</span>${x.k + 1}. ${esc(stepT(x.st))}${x.s === 'recheck' ? ' <small>à revérifier</small>' : x.s === 'skip' ? ' <small>passée</small>' : ''}</li>`).join('')}</ul>` : ''; }
syncOffline();
$('stepInfoX').addEventListener('click', hideStepInfo); $('bannerInfoX').addEventListener('click', hideBannerInfo);
$('guideBar').checked = guideOn(); $('guideBar').addEventListener('change', e => { store.set('isv.guideBar', e.target.checked); redraw(); syncStepBar(); });
aipShareInit(); /* v0.78.0 : fichier AIP commun à toutes les zones */
window._stepsReady = true; syncSteps();

/* 26 nov. 2026 (Henri, toutes les applis carte) : boutons ↶ ↷ à côté de « Paramètres » qui annule la dernière action (undo.js) */
$('btnUndo').innerHTML = Undo.ICON; $('btnRedo').innerHTML = Undo.ICON_REDO; /* et ↷ juste à côté pour rétablir l'action annulée */
/* v0.96.0 (règle d'Henri, 27/12/2026) : ↶ annule la toute dernière petite action, y compris dans un travail en cours : pose ouverte, point d'un tracé, début
   d'une zone délicate, mode Déformer, points de la mesure. undoMode en donne l'état ; une pose mise de côté par Affichage ou Coupe compte comme ouverte. */
const UNDO_HOLD = ['dialog', 'chDlg', 'nzDlg', 'ptEdit']; /* question en cours : son résultat et l'appui qui l'a ouverte = une seule action */
function undoMode() {
  const pl = placing || (suspended && suspended.placing) || null, ms = meas.active ? { a: meas.a, b: meas.b } : null;
  return pl || ms ? { pl, ms, su: !!(!placing && pl && suspended.meas && ms) } : null;
}
function undoModeSet(m) {
  measRestore(m && m.ms); let p = (m && m.pl) || null; const I = isv();
  if (p && typeof p === 'object') { /* l'objet visé doit exister */
    if ((p.kind === 'shapeEdit' || p.kind === 'shapeMove') && !shpOf(p.id)) p = null;
    else if (p.kind === 'move' && !I.points.some(x => x.id === p.id)) p = null;
    else if (p.kind === 'zd' && p.stage === 'fin' && !I.points.some(x => x.zid === p.zid && x.role === 'deb')) p = { kind: 'zd', stage: 'deb' };
  }
  placing = m && m.su ? null : p; suspended = m && m.su && p ? { placing: p, ptOpen: false, meas: true } : null; ptOpen = false; ptPal = false; shRow = false;
}
/* affichages allumés d'office par une étape ou une pose (powerTmpSync) : comparés comme éteints, ce ne sont pas des actions */
function undoNorm(k, v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  if (k === 'show') { const o = {}; Object.keys(v).sort().forEach(x => { if (!/^(pwTmp|relaxTmp|aipTmp|man)$/.test(x)) o[x] = v[x]; });
    if (v.pwTmp || !o.power) delete o.power; if (v.relaxTmp || !o.relax) delete o.relax; if (v.aipTmp) o.aip = false; else if (o.aip !== false) delete o.aip; return o; }
  if (v.tmpShow) { const o = Object.assign({}, v, { show: false }); delete o.tmpShow; return o; }
  return v;
}
Undo.init({ toast, mode: undoMode, norm: undoNorm, hold: () => UNDO_HOLD.some(id => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); }),
  ignore: ['elev', 'whenAsked', 'autoSuf', 'zrtNote89', 'askLieu', 'layNote', 'offline', 'offAt', 'rts', 'locMem', 'ptuElev', 'ptuElevKey', 'ozmtElev', 'ozmtElevKey', 'alti', 'altiErr', 'sumSig', 'sumRoute', 'files', 'net'], state: () => ({ key: current.id || '', obj: { z: current, p: prm } }),
  restore: (o, m) => {
    const offAt0 = current.offAt, keep = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), files: current.files, net: current.net, offline: current.offline }; if (current.id && !o.z.id) Object.assign(keep, { id: current.id, name: current.name, nameAuto: true }); /* photo d'avant le premier enregistrement du lieu */ /* v0.64.0 : les fichiers de la zone et ses droits Internet ne s'annulent pas (les données sont sur le téléphone, pas dans la photo) */
    Object.keys(prm).forEach(k => { delete prm[k]; }); Object.assign(prm, o.p); store.set('isv.profile', prm);
    current = upgrade(Object.assign(o.z, keep));
    if (keep.offline === undefined) delete current.offline; if (offAt0) current.offAt = offAt0; else delete current.offAt;
    resetMarkers(); undoModeSet(m); setBanner(null); placeBanner(); syncPtPop(); fillInputs(); /* Henri : ni onglet, ni fenêtre, ni zoom ne changent */ draw(); persist(); renderZones(); ensureWx(false);
  } });

// ---------- v0.90.0 (Henri, 22/12/2026) : calques ----------
/* Un calque appartient à l'ISV (I.layers) et n'a aucun effet sur le calcul. Deux sortes :
   - calque de dessin (t 'draw') : points libres (I.points, kind 'free' sans auto) et formes libres (I.shapes) portent lay = id du calque ;
     on dessine dans le dernier calque rendu actif (I.layAct) ; sans calque de dessin, le premier dessin crée « Mes dessins » ;
   - calque importé (t 'imp') : KML, KMZ, GPX, GeoJSON (lines comme les anciennes couches ZRT) ; jamais de dessin dedans.
   Les anciens points et formes libres → un calque « Mes dessins » par ISV ; les anciennes couches importées du lieu (hors SUP AIP) → calques
   importés de chaque ISV du lieu (elles ne comptent plus dans la couverture : message unique, zrtNote). */
function layId() { return 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function layFree(p) { return p && p.kind === 'free' && !p.auto; }
function layMigrate(I, z) {
  if (!Array.isArray(I.layers)) I.layers = [];
  const has = id => I.layers.some(l => l.id === id && l.t === 'draw');
  const loose = (I.points || []).filter(p => layFree(p) && !has(p.lay)).concat((I.shapes || []).filter(f => !has(f.lay)));
  if (loose.length) { let D = I.layers.find(l => l.t === 'draw' && l.name === 'Mes dessins');
    if (!D) { D = { id: layId(), name: 'Mes dessins', t: 'draw', show: !(z && z.show && z.show.free === false && z.show.shape === false) }; I.layers.unshift(D); }
    loose.forEach(x => { x.lay = D.id; }); if (!has(I.layAct)) I.layAct = D.id; }
}
function layZoneMigrate(z) { /* anciennes couches KML/GPX/GeoJSON du lieu → calques importés de chaque ISV */
  const old = (z.zrt || []).filter(x => !x.sup); if (!old.length) return;
  z.isvs.forEach(I => { if (I.link) return; if (!Array.isArray(I.layers)) I.layers = [];
    old.forEach(x => { if (!I.layers.some(l => l.id === x.id)) I.layers.push({ id: x.id, name: x.name || 'Calque', t: 'imp', show: x.show !== false, kd: x.kind || 'autre', lines: clone(x.lines || []) }); }); });
  const n = old.filter(x => (x.lines || []).some(l => (l.kd || x.kind || 'zrt') !== 'autre')).length; if (n) z.layNote = n;
  z.zrt = z.zrt.filter(x => x.sup);
}
function layersOf(I) { I = I || isv(); if (!Array.isArray(I.layers)) I.layers = []; return I.layers; }
function layGet(id, I) { return layersOf(I).find(l => l.id === id) || null; }
function layShown(id, I) { const l = layGet(id, I); return !l || l.show !== false; }
function layItems(l, I) { I = I || isv(); return l.t === 'imp' ? (l.lines || []).length : (I.points || []).filter(p => layFree(p) && p.lay === l.id).length + (I.shapes || []).filter(f => f.lay === l.id).length; }
function layDrawList(I) { return layersOf(I).filter(l => l.t === 'draw'); }
function layNewName(base, I) { const N = new Set(layersOf(I).map(l => l.name)); if (!N.has(base)) return base; let k = 2; while (N.has(`${base} ${k}`)) k++; return `${base} ${k}`; }
function layTarget(I) { I = I || isv(); /* calque où va le prochain dessin */
  let l = layGet(I.layAct, I); if (l && l.t === 'draw') return l;
  l = layDrawList(I).slice(-1)[0];
  if (!l) { l = { id: layId(), name: layNewName('Mes dessins', I), t: 'draw', show: true }; layersOf(I).push(l); toast(`Calque « ${l.name} » créé : tes dessins y sont rangés`); }
  I.layAct = l.id; return l; }
async function layCreate(I) { I = I || isv(); const n = await ask('Nom du nouveau calque :', layNewName('Calque', I)); if (n === null) return null;
  const l = { id: layId(), name: String(n).trim() || layNewName('Calque', I), t: 'draw', show: true }; layersOf(I).push(l); I.layAct = l.id; persist(); return l; }
/* toutes les ISV, tous lieux confondus (pour copier ou déplacer un calque) */
function layIsvTargets() { const out = []; const Z = zones.map(z => (z.id === current.id ? current : z)); if (!current.id) Z.unshift(current);
  Z.forEach(z => (z.isvs || []).forEach(I => { if (I !== isv() && !I.link) out.push({ z, I }); })); return out; }
function layClone(l, src, dst) { /* copie du calque l (de l'ISV src) dans dst ; nouveaux identifiants */
  const n = clone(l); n.id = layId(); n.name = layNewName(l.name, dst); layersOf(dst).push(n);
  if (l.t === 'draw') { dst.points = dst.points || []; dst.shapes = dst.shapes || [];
    (src.points || []).filter(p => layFree(p) && p.lay === l.id).forEach(p => { const q = clone(p); q.id = uid('q'); q.lay = n.id; dst.points.push(q); });
    (src.shapes || []).filter(f => f.lay === l.id).forEach(f => { const g = clone(f); g.id = uid('f'); g.lay = n.id; dst.shapes.push(g); }); }
  return n; }
function layRemove(l, I) { I = I || isv(); I.layers = layersOf(I).filter(x => x.id !== l.id);
  if (l.t === 'draw') { I.points = (I.points || []).filter(p => !(layFree(p) && p.lay === l.id)); I.shapes = (I.shapes || []).filter(f => f.lay !== l.id); }
  if (I.layAct === l.id) I.layAct = (layDrawList(I).slice(-1)[0] || {}).id || null; }
/* ---- export : KML (avec les couleurs, pour une carte) ou GPX (sans les couleurs, pour un GPS) ---- */
function layGeo(l, I) { I = I || isv(); /* { pts: [{lat,lng,name,color}], lines: [{name, p:[{lat,lng}], closed, color}] } */
  if (l.t === 'imp') { const c = (LAYER_KINDS[l.kd] || LAYER_KINDS.autre).c; return { pts: [], lines: (l.lines || []).map((ln, k) => ({ name: ln.n || `${l.name} ${k + 1}`, p: ln.p.map(a => ({ lat: a[0], lng: a[1] })).concat(ln.c && ln.p.length > 2 ? [{ lat: ln.p[0][0], lng: ln.p[0][1] }] : []), closed: !!ln.c, color: c })) }; }
  return { pts: (I.points || []).filter(p => layFree(p) && p.lay === l.id).map(p => ({ lat: p.lat, lng: p.lng, name: pointLabel(p) || 'POINT', color: p.color || '#ffffff', ele: p.elev })),
    lines: (I.shapes || []).filter(f => f.lay === l.id).map(f => ({ name: f.name || SHP_T[f.type], p: shpLine(f), closed: f.type !== 'line', color: '#ffffff' })).filter(x => x.p.length > 1) }; }
function kmlColor(hex) { let h = String(hex || '#ffffff').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); h = h.padEnd(6, 'f'); return 'ff' + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); }
function layKml(l, I) { const G = layGeo(l, I), x = t => esc(String(t)), c = p => `${p.lng.toFixed(7)},${p.lat.toFixed(7)},0`;
  const sty = new Map(); const sid = (col, k) => { const id = `${k}${col.replace('#', '')}`; sty.set(id, k === 'p' ? `<Style id="${id}"><IconStyle><color>${kmlColor(col)}</color></IconStyle><LabelStyle><color>${kmlColor(col)}</color></LabelStyle></Style>` : `<Style id="${id}"><LineStyle><color>${kmlColor(col)}</color><width>3</width></LineStyle><PolyStyle><fill>0</fill></PolyStyle></Style>`); return id; };
  const pm = G.pts.map(p => `<Placemark><name>${x(p.name)}</name><styleUrl>#${sid(p.color, 'p')}</styleUrl><Point><coordinates>${c(p)}</coordinates></Point></Placemark>`)
    .concat(G.lines.map(ln => `<Placemark><name>${x(ln.name)}</name><styleUrl>#${sid(ln.color, 'l')}</styleUrl>${ln.closed ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ln.p.map(c).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>` : `<LineString><coordinates>${ln.p.map(c).join(' ')}</coordinates></LineString>`}</Placemark>`));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(l.name)}</name>\n${[...sty.values()].join('\n')}\n${pm.join('\n')}\n</Document></kml>\n`; }
function layGpx(l, I) { const G = layGeo(l, I), x = t => esc(String(t)).replace(/'/g, '&apos;'), ll = p => `lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}"`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="trace-isv" xmlns="http://www.topografix.com/GPX/1/1">\n`
    + G.pts.map(p => `  <wpt ${ll(p)}>${typeof p.ele === 'number' ? `<ele>${Math.round(p.ele)}</ele>` : ''}<name>${x(p.name)}</name><sym>Waypoint</sym></wpt>\n`).join('')
    + G.lines.map(ln => `  <trk><name>${x(ln.name)}</name><trkseg>\n${ln.p.map(p => `    <trkpt ${ll(p)}></trkpt>\n`).join('')}  </trkseg></trk>\n`).join('') + '</gpx>\n'; }
async function shareText(text, name, type) { const file = new File([text], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); } }
  catch (e) { if (e && e.name !== 'AbortError') toast('Export impossible'); } }
function layFileName(l, ext) { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${String(l.name).replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_') || 'Calque'}.${ext}`; }
async function layExport(l) { if (!layItems(l)) { toast('Calque vide : rien à exporter'); return; }
  const k = await choose(`Exporter le calque « ${l.name} »`, [['gpx', 'Pour un GPS — sans les couleurs (GPX)'], ['kml', 'Pour une carte — avec les couleurs (KML)']]); if (!k) return;
  if (k === 'kml') await shareText(layKml(l), layFileName(l, 'kml'), 'application/vnd.google-earth.kml+xml'); else await shareText(layGpx(l), layFileName(l, 'gpx'), 'application/gpx+xml'); }
/* ---- actions d'un calque (son nom dans Affichage) ---- */
async function layActions(l) { const I = isv(), B = [];
  if (l.t === 'draw' && I.layAct !== l.id) B.push(['act', 'Rendre actif (on dessine dedans)']);
  B.push(['ren', 'Renommer'], ['exp', 'Exporter…'], ['cp', 'Copier vers une autre ISV…'], ['mv', 'Déplacer vers une autre ISV…'], ['del', 'Supprimer']);
  const n = layItems(l, I), k = await choose(`Calque « ${l.name} » · ${l.t === 'imp' ? 'importé' : 'de dessin'} · ${n} élément${n > 1 ? 's' : ''}${I.layAct === l.id ? ' · actif' : ''}`, B); if (!k) return;
  if (k === 'act') { I.layAct = l.id; persist(); syncShowPop(); toast(`Les prochains dessins iront dans « ${l.name} »`); return; }
  if (k === 'ren') { const v = await ask('Nouveau nom du calque :', l.name); if (v === null || !String(v).trim()) return; l.name = String(v).trim(); persist(); syncShowPop(); return; }
  if (k === 'exp') { await layExport(l); return; }
  if (k === 'del') { if (!(await ask(`Supprimer le calque « ${l.name} » et ses ${n} élément${n > 1 ? 's' : ''} ?`))) return; layRemove(l, I); persist(); syncShowPop(); redraw(); fillInputs(); return; }
  const T = layIsvTargets(); if (!T.length) { toast('Aucune autre ISV'); return; }
  const t = await choose(`${k === 'cp' ? 'Copier' : 'Déplacer'} « ${l.name} » vers :`, T.map((o, i) => [String(i), o.I.name || 'ISV'])); if (t === null) return;
  const o = T[+t], n2 = layClone(l, I, o.I);
  if (k === 'mv') layRemove(l, I);
  if (o.z !== current) { o.z.updated = Date.now(); store.set('isv.zones', zones); }
  persist(); syncShowPop(); redraw(); fillInputs(); toast(`Calque ${k === 'cp' ? 'copié' : 'déplacé'} dans « ${o.I.name} »${n2.name !== l.name ? ` (nommé « ${n2.name} »)` : ''}`); }
/* ---- un élément d'un calque de dessin vers un autre calque ---- */
async function layElemTo(kind, obj) { const I = isv(), cur = layGet(obj.lay, I), D = layDrawList(I).filter(l => l.id !== obj.lay);
  const t = await choose(`« ${kind === 'pt' ? (pointLabel(obj) || 'point') : (obj.name || SHP_T[obj.type].toLowerCase())} » est dans le calque « ${cur ? cur.name : '?'} ». Vers quel calque ?`, D.map(l => [l.id, l.name]).concat([['new', '＋ Nouveau calque']])); if (!t) return;
  const dst = t === 'new' ? await layCreate(I) : layGet(t, I); if (!dst) return;
  const op = await choose(`Vers « ${dst.name} »`, [['cp', 'Copier'], ['mv', 'Déplacer']]); if (!op) return;
  if (op === 'mv') obj.lay = dst.id; else { const c = clone(obj); c.id = uid(kind === 'pt' ? 'q' : 'f'); c.lay = dst.id; (kind === 'pt' ? I.points : (I.shapes = I.shapes || [])).push(c); }
  if (dst.show === false) dst.show = true; persist(); redraw(); syncShowPop(); toast(`${op === 'mv' ? 'Déplacé' : 'Copié'} dans « ${dst.name} »`); }
/* contour d'un calque importé → forme libre d'un calque de dessin */
async function layLineCopy(l, k) { const I = isv(), ln = (l.lines || [])[k]; if (!ln) return;
  const D = layDrawList(I), t = await choose(`Copier « ${ln.n || l.name} » vers quel calque de dessin ?`, D.map(x => [x.id, x.name]).concat([['new', '＋ Nouveau calque']])); if (!t) return;
  const dst = t === 'new' ? await layCreate(I) : layGet(t, I); if (!dst) return;
  const P = ln.p.map(a => ({ lat: a[0], lng: a[1] })); if (ln.c && P.length > 2 && Calc.dist(P[0], P[P.length - 1]) < 1) P.pop();
  (I.shapes = I.shapes || []).push({ id: uid('f'), type: ln.c && P.length > 2 ? 'poly' : 'line', name: cleanPtName(ln.n || ''), pts: P, lay: dst.id });
  dst.show = true; persist(); redraw(); syncShowPop(); toast(`Copié dans « ${dst.name} »`); }
/* ---- dessin des calques importés ---- */
function drawImpLayers(SH) { const I = isv(); layersOf(I).forEach(l => { if (l.t !== 'imp' || l.show === false) return; const kc = (LAYER_KINDS[l.kd] || LAYER_KINDS.autre).c;
  (l.lines || []).forEach((ln, k) => { L.polyline(ln.p, { color: kc, fillColor: kc, weight: 2, opacity: .9, dashArray: '10 6', fill: !!ln.c, fillOpacity: .06, interactive: false }).addTo(fig);
    if (!placing) { const h = L.polyline(ln.c ? ln.p.concat([ln.p[0]]) : ln.p, { opacity: 0, weight: 18, interactive: true, bubblingMouseEvents: false, layHit: true }).addTo(fig); gest(h, () => selSet(selImpLine(l, k)), () => selImpLine(l, k).menu()); h.bringToBack(); } }); }); }
function layLineTap(l, k) { layLineCopy(l, k); }
function layPeBtn(kind, obj) { const b = $('peLay'); if (!b) return; const ok = kind === 'sh' || layFree(obj); b.classList.toggle('hidden', !ok); if (!ok) return;
  const l = layGet(obj.lay); b.textContent = `🗂 Calque « ${l ? l.name : '?'} » : déplacer ou copier…`; b.onclick = () => { $('ptEdit').classList.add('hidden'); layElemTo(kind, obj); }; }
/* ---- puce « Calque : … ▾ » pendant un dessin ---- */
function layDrawing() { const P = placing; return !!(P && typeof P === 'object' && (P.kind === 'free' || (P.kind === 'shape'))); }
function layChip() { const b = $('banner'); if (!b || !layDrawing() || b.querySelector('.laychip')) return; const I = isv(), l = layGet(I.layAct, I), D = layDrawList(I);
  const c = document.createElement('button'); c.className = 'laychip'; c.textContent = `Calque : ${l && l.t === 'draw' ? l.name : (D.length ? D[D.length - 1].name : 'Mes dessins (nouveau)')} ▾`;
  c.onclick = async e => { e.stopPropagation(); const t = await choose('Dessiner dans quel calque ?', layDrawList(I).map(x => [x.id, x.name + (x.id === I.layAct ? ' (actif)' : '')]).concat([['new', '＋ Nouveau calque']])); if (!t) return;
    if (t === 'new') { if (!(await layCreate(I))) return; } else I.layAct = t; persist(); placeBanner(); };
  b.append(c); }
/* ---- Affichage › Calques ---- */
function layShowSection(pop) { const I = isv(), Ls = layersOf(I);
  const h = document.createElement('div'); h.className = 'bgph layh'; h.textContent = 'Calques'; pop.appendChild(h);
  Ls.forEach(l => { const row = document.createElement('div'), on = l.show !== false, kc = l.t === 'imp' ? (LAYER_KINDS[l.kd] || LAYER_KINDS.autre).c : '#fff'; row.className = 'layRow';
    const sw = document.createElement('button'); sw.className = 'laySw' + (on ? ' on' : ''); sw.title = on ? 'Masquer' : 'Afficher';
    sw.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24">${l.t === 'imp' ? `<path d="M4 6h16v12H4z" fill="${kc}" fill-opacity=".12" stroke="${kc}" stroke-width="2" stroke-dasharray="5 3"/>` : '<path d="M3 17l6-9 5 6 7-9" fill="none" stroke="#000" stroke-width="5"/><path d="M3 17l6-9 5 6 7-9" fill="none" stroke="#fff" stroke-width="2.6"/><rect x="15" y="15" width="6" height="6" transform="rotate(45 18 18)" fill="#fff" stroke="#111"/>'}</svg>`;
    sw.addEventListener('click', e => { e.stopPropagation(); l.show = !on; persist(); syncShowPop(); redraw(); });
    const nm = document.createElement('button'); nm.className = 'layNm' + (on ? ' on' : ''); const n = layItems(l, I);
    nm.innerHTML = '<span></span><small></small>'; nm.querySelector('span').textContent = l.name; nm.querySelector('small').textContent = `${l.t === 'imp' ? 'importé' : 'dessin'} · ${n}${I.layAct === l.id && l.t === 'draw' ? ' · actif' : ''}`;
    nm.addEventListener('click', e => { e.stopPropagation(); layActions(l); });
    row.append(sw, nm); pop.appendChild(row); });
  const add = document.createElement('div'); add.className = 'layRow'; const a = document.createElement('button'), im = document.createElement('button');
  a.className = 'layAdd'; a.textContent = '＋ Nouveau calque'; a.addEventListener('click', async e => { e.stopPropagation(); if (await layCreate(I)) { syncShowPop(); toast('Calque créé : il est actif, tes prochains dessins y vont'); } });
  im.className = 'layAdd'; im.textContent = '⬇ Importer un calque'; im.addEventListener('click', e => { e.stopPropagation(); $('layFile').click(); });
  add.append(a, im); pop.appendChild(add);
  if (!Ls.length) { const p = document.createElement('p'); p.className = 'layHint'; p.textContent = 'Aucun calque. Le premier point ou la première forme libre dessinés créent « Mes dessins ». Importer : KML, KMZ, GPX ou GeoJSON (affichage seulement).'; pop.appendChild(p); } }
$('layFile').addEventListener('change', e => { const F = [...e.target.files]; e.target.value = ''; if (F.length && window.ZFdrop) window.ZFdrop(F); });

// ---------- v0.90.0 (Henri, 22/12/2026) : gestes — toucher bref = sélectionner ----------
/* Toucher bref (clic) : l'élément est sélectionné (souligné) et le bandeau du bas donne son nom et ses caractéristiques ; il le reste jusqu'à
   un nouveau toucher sur lui (désélection), le toucher d'un autre élément, ou un toucher sur la carte vide. Appui de prm.holdMs (0,4 s) :
   l'élément est saisi (halo, vibration) ; glisser = le déplacer, relâcher sans bouger = son menu (dont Supprimer). Clic droit (ordinateur)
   = le menu tout de suite. Glisser sans appui = la carte. Les marqueurs déplaçables passent par longPressDrag ; les traits par gest(). */
const selLayer = L.layerGroup().addTo(map);
let selCur = null;
function holdMs() { return Math.max(150, +prm.holdMs || 400); }
function selSet(o) { if (!o) return; if (selCur && selCur.key === o.key) { selClear(); return; } selCur = o; selRender(); }
function selClear() { if (!selCur) return; selCur = null; selRender(); }
function selRender() { selLayer.clearLayers(); const b = $('selBar'); if (!b) return;
  if (selCur && selCur.alive && !selCur.alive()) selCur = null;
  if (!selCur) { b.classList.add('hidden'); document.body.classList.remove('selOn'); return; }
  let g = null; try { g = selCur.geo ? selCur.geo() : null; } catch (e) { g = null; }
  const col = selCur.col || '#ffd400';
  if (g && g.pt) { L.circleMarker(LL(g.pt), { radius: 19, color: '#000', weight: 6, opacity: .5, fill: false, interactive: false }).addTo(selLayer); L.circleMarker(LL(g.pt), { radius: 19, color: col, weight: 3, fill: false, interactive: false }).addTo(selLayer); }
  if (g && g.line && g.line.length > 1) { const P = g.line.map(LL).concat(g.closed ? [LL(g.line[0])] : []); L.polyline(P, { color: '#fff', weight: 10, opacity: .9, interactive: false, lineJoin: 'round' }).addTo(selLayer); L.polyline(P, { color: col, weight: 5, opacity: 1, interactive: false, lineJoin: 'round' }).addTo(selLayer); }
  let info = ''; try { info = typeof selCur.info === 'function' ? selCur.info() : (selCur.info || ''); } catch (e) { info = ''; }
  $('selName').textContent = typeof selCur.label === 'function' ? selCur.label() : selCur.label; $('selInfo').textContent = info;
  $('selMenu').classList.toggle('hidden', !selCur.menu); b.classList.remove('hidden'); document.body.classList.add('selOn'); }
$('selX').addEventListener('click', e => { e.stopPropagation(); selClear(); });
$('selMenu').addEventListener('click', e => { e.stopPropagation(); if (!selCur || !selCur.menu) return; const r = $('selMenu').getBoundingClientRect(); LPMove.open(r.left + r.width / 2, r.top, selCur.menu(null)); });
/* menu d'un élément à l'écran (x, y : point d'appui) */
function gestMenu(x, y, items) { suppressClickUntil = Date.now() + 400; LPMove.open(x, y, typeof items === 'function' ? items() : items); }
/* gestes d'un trait ou d'un marqueur non déplaçable : toucher bref = tap(ev), appui long relâché ou clic droit = menu() */
function gest(layer, tap, menu) {
  layer.on('click', ev => { L.DomEvent.stop(ev); if (Date.now() < suppressClickUntil) return; if (placing) { map.fire('click', { latlng: ev.latlng, layerPoint: ev.layerPoint, containerPoint: ev.containerPoint, originalEvent: ev.originalEvent }); return; } tap(ev); });
  layer.on('contextmenu', ev => { L.DomEvent.stop(ev); if (ev.originalEvent) ev.originalEvent.preventDefault(); if (placing || ctxFromTouch(ev.originalEvent)) return; const items = menu ? menu(ev) : null; if (items && items.length) gestMenu(ev.originalEvent.clientX, ev.originalEvent.clientY, items); else tap(ev); });
  if (!menu) return layer;
  const bind = () => { const el = layer.getElement ? layer.getElement() : layer._path; if (!el || el._gest) return; el._gest = 1; let tm = null, st = null, held = false;
    const pt = e => (e.touches ? (e.touches[0] || e.changedTouches[0]) : e);
    const off = () => { document.removeEventListener('touchmove', mv); document.removeEventListener('mousemove', mv); document.removeEventListener('touchend', up); document.removeEventListener('mouseup', up); document.removeEventListener('touchcancel', up); };
    const mv = e => { const p = pt(e); if (!p || !st) return; if (!held && tm && Math.hypot(p.clientX - st.x, p.clientY - st.y) > MOVE_TOL) { clearTimeout(tm); tm = null; } if (held) e.preventDefault(); };
    const up = () => { clearTimeout(tm); tm = null; off(); if (!held) return; held = false; el.classList.remove('lifting'); map.dragging.enable(); if (placing) return;
      const r = map.getContainer().getBoundingClientRect(), ll = map.containerPointToLatLng([st.x - r.left, st.y - r.top]), items = menu({ latlng: ll });
      if (items && items.length) gestMenu(st.x, st.y, items); else suppressClickUntil = Date.now() + 400; };
    const down = e => { if (e.button === 2 || (e.touches && e.touches.length > 1) || placing) return; const p = pt(e); st = { x: p.clientX, y: p.clientY }; held = false; clearTimeout(tm);
      tm = setTimeout(() => { tm = null; held = true; const d = map.dragging && map.dragging._draggable; if (d) d.finishDrag(true); map.dragging.disable(); el.classList.add('lifting'); if (navigator.vibrate) try { navigator.vibrate(25); } catch (er) {} }, holdMs());
      document.addEventListener('touchmove', mv, { passive: false }); document.addEventListener('mousemove', mv); document.addEventListener('touchend', up); document.addEventListener('mouseup', up); document.addEventListener('touchcancel', up); };
    el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('mousedown', down); };
  layer.on('add', () => setTimeout(bind, 0)); if (layer._map) setTimeout(bind, 0);
  return layer; }
/* toucher la carte vide : désélectionner (pendant une pose, la carte pose : voir map.on('click')) */
map.on('click', () => { if (!placing && selCur) selClear(); });
/* ---- descriptions des éléments ---- */
const selTypeOf = pt => (pt.kind === 'alt' ? 'Zone de posé alternative' : pt.kind === 'zd' ? 'Zone délicate' : pt.auto === 'S' ? 'Sommet' : 'Point libre');
function selPoint(pt) { const id = pt.id, cur = () => isv().points.find(q => q.id === id);
  return { key: 'pt:' + id, alive: () => !!cur(), label: () => pointLabel(cur()) || selTypeOf(cur()), col: pt.kind === 'alt' ? '#ff2020' : '#ffd400', geo: () => ({ pt: cur() }),
    info: () => { const p = cur(), l = layFree(p) ? layGet(p.lay) : null; return `${selTypeOf(p)}${l ? ` · calque « ${l.name} »` : ''} · ${fmtPos(p)}${typeof p.elev === 'number' ? ` · sol ${fmtInt(p.elev)} m` : ''}`; },
    menu: () => { const p = cur(); if (!p) return []; const M = [];
      if (!p.auto) M.push({ label: '✏️ Renommer, couleur…', fn: () => pointMenu(p) });
      M.push({ label: '📍 Repositionner (toucher la carte)', fn: () => startPlacing({ kind: 'move', id: p.id, name: pointLabel(p) || selTypeOf(p).toLowerCase() }) });
      if (layFree(p)) M.push({ label: '🗂 Vers un autre calque…', fn: () => layElemTo('pt', p) });
      M.push({ label: '🗑 Supprimer', fn: async () => { if (await ask(`Supprimer « ${pointLabel(p) || selTypeOf(p).toLowerCase()} » ?`)) { delPoint(p); selClear(); } } }); return M; } }; }
function selShape(f) { const id = f.id, cur = () => (isv().shapes || []).find(x => x.id === id);
  return { key: 'sh:' + id, alive: () => !!cur(), label: () => cur().name || SHP_T[cur().type], geo: () => { const g = cur(); return { line: shpLine(g) }; },
    info: () => { const g = cur(), l = layGet(g.lay), P = shpLine(g); return `${SHP_T[g.type]} · calque « ${l ? l.name : '?'} » · ${g.type === 'ell' ? (Math.abs(g.a - g.b) < 1 ? `${fmtInt(2 * g.a)} m de diamètre` : `${fmtInt(2 * g.a)} × ${fmtInt(2 * g.b)} m`) : `${g.pts.length} points · ${fmtDist(shpLen(P))}`}`; },
    menu: () => { const g = cur(); if (!g) return []; return [{ label: '✏️ Renommer…', fn: () => shapeMenu(g) }, { label: '✏️ Déformer (poignées)', fn: () => { placing = { kind: 'shapeEdit', id: g.id }; placeBanner(); redraw(); } },
      { label: '📍 Déplacer en entier (toucher la carte)', fn: () => { placing = { kind: 'shapeMove', id: g.id }; placeBanner(); redraw(); } }, { label: '🗂 Vers un autre calque…', fn: () => layElemTo('sh', g) },
      { label: '🗑 Supprimer', fn: async () => { if (await ask(`Supprimer « ${g.name || SHP_T[g.type].toLowerCase()} » ?`)) { isv().shapes = (isv().shapes || []).filter(x => x.id !== g.id); persist(); redraw(); selClear(); } } }]; } }; }
function selImpLine(l, k) { const lid = l.id, cur = () => { const L0 = layGet(lid); return L0 && (L0.lines || [])[k] ? { L0, ln: L0.lines[k] } : null; };
  return { key: `imp:${lid}:${k}`, alive: () => !!cur(), label: () => cur().ln.n || cur().L0.name, col: (LAYER_KINDS[l.kd] || LAYER_KINDS.autre).c,
    geo: () => ({ line: cur().ln.p.map(a => ({ lat: a[0], lng: a[1] })), closed: !!cur().ln.c }),
    info: () => { const P = cur().ln.p.map(a => ({ lat: a[0], lng: a[1] })); return `Calque importé « ${cur().L0.name} » · ${cur().ln.c ? 'contour fermé' : 'ligne'} · ${P.length} points · ${fmtDist(shpLen(cur().ln.c ? P.concat([P[0]]) : P))}`; },
    menu: () => [{ label: '🗂 Copier vers un calque de dessin…', fn: () => layLineCopy(layGet(lid), k) }] }; }
function selZmt() { return { key: 'zmt', alive: () => !!zmtOf(), label: 'ZMT', col: '#ffd400', geo: () => ({ pt: zmtOf() }), info: () => { const z = zmtOf(), e = zmtElev(); return `Zone de mise à terre · ${fmtPos(z)}${typeof e === 'number' ? ` · sol ${fmtInt(e)} m` : ''}`; } }; }
function selPtu() { return { key: 'ptu', alive: () => !!isv().ptu, label: 'PTU', col: C_PTU, geo: () => ({ pt: isv().ptu }), info: () => `Point d'entrée · arrivée à ${fmtInt(isv().hPtu)} m sol ZMT · ${fmtPos(isv().ptu)}` }; }
function selVec() { return { key: 'vec', alive: () => !!(sol && sol.ok), label: 'Vecteur de largage', col: '#ffffff', geo: () => ({ line: [sol.vec.green, sol.vec.red] }),
    info: () => `Cap avion ${hdg(sol.acHeading)} · ${fmtDist(Calc.dist(sol.vec.green, sol.vec.red))} · ${sol.vec.exits.length} sortie${sol.vec.exits.length > 1 ? 's' : ''} · FL ${Math.round(+isv().fl || 0)}`,
    menu: P => (vecHit && vecHit.h._lpMenu ? vecHit.h._lpMenu(P && P.latlng ? { lat: P.latlng.lat, lng: P.latlng.lng } : (sol.vec.attach || sol.vec.green)) : []) }; }
function selOuv(prefix, i) { const nm = () => { const ex = sol.vec.exits[i], pa = isv().team[ex ? ex.i : i]; return pa ? (pa.name || `para ${i + 1}`) : `para ${i + 1}`; };
  const T = { ouvP: 'Ouverture', ouvE: 'Vert / rouge reporté à l\'ouverture', osoL: 'Ouverture OSO', osoP: 'Posé OSO (point haut)' };
  return { key: `${prefix}:${i}`, alive: () => !!(sol && sol.ok && mk[prefix + i]), label: () => `${T[prefix] || 'Point'}${prefix === 'ouvE' ? '' : ' · ' + nm()}`, col: C_TRACE, geo: () => ({ pt: mk[prefix + i].getLatLng() }),
    info: () => { const p = mk[prefix + i].getLatLng(); return `${prefix === 'ouvP' && i === sol.dropIdx ? 'Para sur la trace (OUV) · ' : ''}${prefix === 'ouvP' ? `ouverture à ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))} m · ` : ''}${fmtPos({ lat: p.lat, lng: p.lng })}`; } }; }
function selTraceSeg(i) { return { key: 'tr:' + i, alive: () => !!(sol && sol.ok && sol.trace[i + 1]), label: 'Trace', col: C_TRACE, geo: () => ({ line: [sol.trace[i], sol.trace[i + 1]] }),
    info: () => { const a = sol.trace[i], b = sol.trace[i + 1], T = sol.trace; let tot = 0; for (let k = 1; k < T.length; k++) tot += Calc.dist(T[k - 1], T[k]);
      return `Segment de ${fmtInt(pha(a))} m à ${fmtInt(pha(b))} m · ${fmtDist(Calc.dist(a, b))} · cap ${hdg(Calc.bearingOf(Calc.toLocal(a, b)))} · trace entière ${fmtDist(tot)}`; } }; }
function selWp(i) { const MI = traceMini(); return { key: 'wp:' + i, alive: () => !!(sol && sol.ok && sol.trace[i]), label: () => (sol.trace[i].saut ? sautName(sol.trace[i]) : `Point de passage ${fmtInt(pha(sol.trace[i]))}`), col: C_TRACE, geo: () => ({ pt: sol.trace[i] }),
    info: () => { const p = sol.trace[i]; let d = 0; for (let k = 1; k <= i; k++) d += Calc.dist(sol.trace[k - 1], sol.trace[k]); return `Hauteur ${fmtInt(pha(p))} m sol ZMT · à ${fmtDist(d)} de l'ouverture · ${fmtPos(p)}`; },
    menu: sol.trace[i].saut === 1 ? () => [{ label: '🗑 Supprimer cette MARCHE…', fn: () => sautTap(sol.trace[i]) }] : MI[i] != null ? () => [{ label: '⇄ Reculer / avancer le -MINI…', fn: () => miniBack(i) }] : null }; }
function selZx(k) { return { key: 'zx:' + k, alive: () => { const r = zxCalc()[k]; return !!(r && r.ok); }, label: k === 'zdr' ? 'ZDR' : 'ZPN', col: C_TRACE, geo: () => ({ line: zxCalc()[k].line }),
    info: () => { const r = zxCalc()[k]; return k === 'zdr' ? `Zone de descente rapide · du point ${fmtInt(r.h1)} au point ${fmtInt(r.h2)} · ${fmtDist(shpLen(r.line))}` : `Zone de perte de niveau · ${r.pts.length} points · ${fmtDist(shpLen(r.line))}`; },
    menu: () => [{ label: '⚙ Régler (Prépa ISV)', fn: () => zxEdit(k) }] }; }
/* v0.94.32 (Henri, 26/12) : contours confondus (la ZRT DSV d'un SUP AIP suit des bords de TRA…) : le toucher prend la zone du dessus ; toucher
   de nouveau au même endroit = zone suivante sous le doigt (tour à tour). Ne vaut que pour les traits de toucher marqués selFn (zones AIP et SUP AIP). */
function hitPick(e, own) { try { const c = e && (e.containerPoint || (e.latlng && map.latLngToContainerPoint(e.latlng))); if (!c || !selCur) return own(); const C = [], ks = [];
    fig.eachLayer(l => { const f = l.options && l.options.selFn; if (!f || !l.getLatLngs) return; const P = l.getLatLngs().map(q => map.latLngToContainerPoint(q)); let d = Infinity;
      for (let i = 0; i + 1 < P.length; i++) d = Math.min(d, L.LineUtil.pointToSegmentDistance(c, P[i], P[i + 1])); if (d > 12) return; const o = f(); if (ks.includes(o.key)) return; ks.push(o.key); C.push(o); });
    const i = ks.indexOf(selCur.key); if (C.length > 1 && i >= 0) return C[(i + 1) % C.length]; } catch (x) { console.error(x); } return own(); }
function selAip(t, g, col) { return { key: 'aip:' + (g ? g.length + '|' + g[0] + '|' + g[1] : t), label: () => String(t).split(' · ').slice(0, 2).join(' · '), info: () => String(t).split(' · ').slice(2).join(' · '), col, geo: () => (g ? { line: aipLL(g).map(q => ({ lat: q[0] !== undefined ? q[0] : q.lat, lng: q[1] !== undefined ? q[1] : q.lng })), closed: true } : null) }; }
function selPowerObj(l) { return { key: 'pw:' + (l.id || l.p[0].join(',')), label: 'Ligne électrique', col: '#ffc400', geo: () => ({ line: l.p.map(a => ({ lat: a[0], lng: a[1] })) }), info: () => `${l.k === 'minor' ? 'Ligne de distribution' : 'Ligne de transport'}${l.v ? ` · ${String(l.v).split(';').map(v => (+v >= 1000 ? `${Math.round(+v / 1000)} kV` : v)).join(', ')}` : ''} · ${fmtDist(shpLen(l.p.map(a => ({ lat: a[0], lng: a[1] }))))}` }; }
window.selPower = l => selSet(selPowerObj(l)); /* v0.94.31 : la fonction s'appelait aussi selPower : une fonction déclarée au niveau du script EST window.selPower, l'affectation la remplaçait par cette flèche qui s'appelait elle-même → « Maximum call stack size exceeded » en touchant une ligne électrique. PIÈGE : jamais window.X = … avec X déjà nom d'une fonction du script. */

/* v0.90.0 : après chaque dessin, la sélection suit l'élément (ou disparaît avec lui) ; ZMT et PTU touchables */
{ const d0 = draw; draw = function () { const r = d0.apply(this, arguments);
    [['zmt', selZmt], ['ptu', selPtu]].forEach(([k, f]) => { const m = mk[k]; if (m && !m._selB) { m._selB = 1; m.on('click', () => { if (Date.now() < suppressClickUntil || placing) return; selSet(f()); }); } });
    try { selRender(); } catch (e) { console.error(e); } return r; }; }

// ---------- v0.91.0 (Henri, 22/12/2026) : Prépa ISV = le pas-à-pas ----------
/* L'onglet est la liste des étapes, dans l'ordre. Titre coloré selon l'état, une ligne de résumé quand l'étape est repliée. Déplier :
   explication, boutons Aller / Fait / Passer, et les réglages de l'étape (les anciens paragraphes de Prépa ISV y sont rangés une fois pour
   toutes : on déplace les nœuds, les id restent). Seule l'étape en cours est dépliée d'office ; « Tout déplier » / « Tout replier ». */
const STEP_SEC = { files: ['Fichiers du lieu', 'SUP AIP', 'Lignes électriques'], team: ['Équipe', '#linkBox'], zmt: ['Point ZMT'], ptu: ['Point d\'entrée PTU'],
  vec: ['Données de vol', 'Avion : approche', 'Marges de largage', 'Altimétrie'] };
/* v0.91.4 (Henri, 22/12) : « Zones aériennes à activer » retiré de Prépa ISV : rien à y définir, c'est une info déduite, donnée dans le Briefing (Espace aérien). Le bloc est gardé caché (aipFill y écrit toujours). */
/* v0.92.0 (Henri) : étapes dont les boutons du pas-à-pas doublent ceux de leurs réglages (Charger des fichiers / Internet pour tout, Toucher la carte) */
const ACC_NOBTN = new Set(['files', 'team', 'zmt', 'ptu', 'tzmt', 'tptu']); /* v0.92.1 : « Aller » de l'étape Équipe menait à son propre paragraphe */
const STEP_DUP = new Set(['Fichiers du lieu', 'SUP AIP', 'Lignes électriques', 'Équipe', 'Point ZMT', 'Point d\'entrée PTU']); /* v0.91.7 : « SUP AIP » apparaissait deux fois (ligne de l'état + titre) */ /* sous-titre identique au titre de l'étape : masqué */
var stepOpenIds = new Set(), stepOpenCur = undefined, stepAccLi = {};
function stepDomBuild() { const tab = $('tab-isv'); if (!tab || tab._acc) return; tab._acc = 1;
  const groups = []; let g = null, head = true;
  [...tab.children].forEach(el => { if (head) { if (el.tagName === 'H3' && !el.classList.contains('hgchk')) head = false; else return; }
    if (el.id === 'linkBox') { groups.push({ name: '#linkBox', els: [el] }); g = null; return; }
    if (el.tagName === 'H3') { g = { name: el.textContent.trim(), els: [el] }; groups.push(g); return; }
    if (g) g.els.push(el); });
  const ul = $('stepList'); ul.innerHTML = ''; ul.classList.add('acc');
  STEPS.forEach(st => { const li = document.createElement('li'); li.className = 'st todo'; li.dataset.id = st.id;
    li.innerHTML = '<div class="sth"><span class="si"></span><span class="sn"></span><span class="chev">▸</span></div><div class="ssum"></div><div class="stb"><p class="sd"></p><div class="sbtn"></div><div class="ssec"></div></div>';
    li.querySelector('.sth').onclick = () => { if (stepOpenIds.has(st.id)) stepOpenIds.delete(st.id); else stepOpenIds.add(st.id); stepAccOpen(); };
    ul.append(li); stepAccLi[st.id] = li; });
  Object.keys(STEP_SEC).forEach(id => { const box = stepAccLi[id].querySelector('.ssec');
    STEP_SEC[id].forEach(nm => groups.filter(x => x.name === nm || (nm[0] !== '#' && x.name.startsWith(nm))).forEach(x => x.els.forEach(e => { if (e.tagName === 'H3' && STEP_DUP.has(nm)) e.classList.add('dup'); box.append(e); }))); });
  { const pg = groups.find(x => x.name.startsWith('Points de cette ISV')); if (pg) { const hold = document.createElement('div'); hold.id = 'ptHold'; hold.hidden = true; pg.els.forEach(e => hold.append(e)); document.body.append(hold); } } /* v0.92.0 (Henri) : les points sont dans les étapes 7 à 12, les points libres dans les calques */
  { const zg = groups.find(x => x.name.startsWith('Zones aériennes à activer')); if (zg) { const hold = document.createElement('div'); hold.id = 'aipHold'; hold.hidden = true; zg.els.forEach(e => hold.append(e)); document.body.append(hold); } }
  /* ZDR / ZPN : une case chacune */
  { const zx = groups.find(x => x.name.startsWith('ZDR et ZPN')); if (zx) { const zr = stepAccLi.zdr.querySelector('.ssec'), zp = stepAccLi.zpn.querySelector('.ssec');
      zx.els.forEach(e => { if (e.tagName === 'H3') { e.remove(); return; } const isZpn = !!(e.querySelector && e.querySelector('#x_zpn')) || e.id === 'x_zpnS' || e.id === 'zxF_zpn'; /* v0.91.9 : réglages de la ZPN (construits avant le pas-à-pas) */ (isZpn ? zp : zr).append(e); }); } }
  /* v0.91.2 (Henri, 22/12 : « les mêmes champs, modifiables, rangés dans le pas-à-pas ») : CAP PARA et cap avion à l'étape 6 ; liste des points concernés aux étapes 7 à 12 */
  { const box = stepAccLi.caps.querySelector('.ssec'); ['v_cap', 'v_acH'].forEach(id => { const st = $(id) && $(id).parentNode, lb = st && st.previousElementSibling; if (lb && lb.tagName === 'LABEL') box.append(lb); if (st) box.append(st); }); }
  /* v0.91.7 : réglages des lignes électriques regroupés (#pwBox), rangés sous la ligne « Lignes électriques » de l'état des fichiers (zfiles-ui) */
  { const h = [...stepAccLi.files.querySelectorAll('h3')].find(x => x.textContent.startsWith('Lignes électriques')); if (h) { const bx = document.createElement('div'); bx.id = 'pwBox'; let e = h.nextElementSibling; const L0 = []; while (e && e.tagName !== 'H3') { L0.push(e); e = e.nextElementSibling; } h.after(bx); L0.forEach(x => bx.append(x)); } }
  ['oso', 'cl', 'zd', 'cut', 'sumz', 'inter'].forEach(id => { const ul2 = document.createElement('ul'); ul2.className = 'spts'; stepAccLi[id].querySelector('.ssec').append(ul2); });
  /* en-tête : Tout déplier / Tout replier ; ancienne aide de la liste remplacée */
  { const hint = ul.nextElementSibling; if (hint && hint.classList.contains('hint')) hint.textContent = 'Touche le titre d\'une étape pour la déplier ou la replier. Couleur du titre : jaune = à faire, vert = faite, orange = à revérifier (la trace a bougé), gris = passée.';
    const row = document.createElement('div'); row.className = 'accAll'; row.innerHTML = '<button id="stepAllOpen">Tout déplier</button><button id="stepAllClose">Tout replier</button>'; ul.parentNode.insertBefore(row, ul);
    $('stepAllOpen').onclick = () => { stepOpenIds = new Set(stepList().map(s => s.id)); stepAccOpen(); }; $('stepAllClose').onclick = () => { stepOpenIds = new Set(); stepAccOpen(); }; }
}
function stepAccOpen() { Object.keys(stepAccLi).forEach(id => { const li = stepAccLi[id], on = stepOpenIds.has(id); li.classList.toggle('open', on); li.querySelector('.chev').textContent = on ? '▾' : '▸'; }); }
function stepSum(st) { const I = isv(), ok = sol && sol.ok; try {
  switch (st.id) {
    case 'files': { const n = (current.files || []).length, a = aipFiles().length, s = (current.zrt || []).filter(z => z.sup).length; return [n ? `${n} fichier${n > 1 ? 's' : ''}` : 'aucun fichier', a ? 'fichier AIP' : '', s ? `${s} SUP AIP` : ''].filter(Boolean).join(' · '); }
    case 'team': return `${I.team.length} para${I.team.length > 1 ? 's' : ''}${passInfo(I) ? ` · équipe ${tl(teamNo(I))} du passage` : ''}`;
    case 'zmt': case 'tzmt': return zmtOf(I) ? fmtDmm(zmtOf(I)) : 'à poser';
    case 'ptu': case 'tptu': return I.ptu ? `arrivée à ${fmtInt(I.hPtu)} m · ${fmtDmm(I.ptu)}` : 'à poser';
    case 'vec': return ok ? `cap avion ${hdg(sol.acHeading)} · FL ${Math.round(+I.fl || 0)} · ouverture ${fmtInt(altiAt(sol.attachOuv, sol.hOpen))} m · trace ${fmtDist(sol.trace.reduce((a, p, k) => a + (k ? Calc.dist(sol.trace[k - 1], p) : 0), 0))}` : 'pas encore de trace';
    case 'oso': { const n = I.points.filter(q => q.kind === 'alt' && altPos(q).oso).length; return n ? `${n} zone${n > 1 ? 's' : ''} OSO` : 'aucune zone OSO'; }
    case 'cl': { const c = I.points.some(q => q.kind === 'alt' && altPos(q).court), l = I.points.some(q => q.kind === 'alt' && altPos(q).long); return `court ${c ? '✓' : '—'} · long ${l ? '✓' : '—'}`; }
    case 'zd': { const n = new Set(I.points.filter(q => q.kind === 'zd').map(q => q.zid)).size; return n ? `${n} zone${n > 1 ? 's' : ''} délicate${n > 1 ? 's' : ''}` : 'aucune'; }
    case 'cut': { const n = I.points.filter(q => q.auto === 'S').length; return n ? `${n} sommet${n > 1 ? 's' : ''}` : 'aucun sommet'; }
    case 'inter': { const n = I.points.filter(q => q.kind === 'alt').length; return `${n} zone${n > 1 ? 's' : ''} de posé alternative${n > 1 ? 's' : ''} en tout`; }
    case 'zdr': case 'zpn': return I.zx && I.zx[st.id] ? 'prévue' : 'non prévue';
    default: return ''; } } catch (e) { return ''; } }
function renderStepAcc(SL, states, cur) { if (!window._accReady) return; /* syncSteps peut tourner avant la fin du chargement (constantes pas encore définies) */ stepDomBuild(); const ul = $('stepList'); if (!ul || !ul.classList.contains('acc')) return;
  const curId = cur >= 0 ? SL[cur].id : null; if (curId !== stepOpenCur) { stepOpenCur = curId; stepOpenIds = new Set(curId ? [curId] : []); }
  const vis = new Set(SL.map(s => s.id));
  Object.keys(stepAccLi).forEach(id => { stepAccLi[id].style.display = vis.has(id) ? '' : 'none'; });
  SL.forEach((st, k) => { const s = states[k], li = stepAccLi[st.id]; li.className = 'st ' + s + (st.id === curId ? ' cur' : '');
    li.querySelector('.si').textContent = STEP_ICON[s]; li.querySelector('.sn').textContent = `${k + 1}. ${stepT(st)}`;
    const nt = s !== 'skip' && s !== 'done' && st.note ? st.note() : '', sm = stepSum(st);
    li.querySelector('.ssum').textContent = [s === 'recheck' ? 'à revérifier' : s === 'skip' ? 'passée' : '', nt, sm].filter(Boolean).join(' · ');
    let d = stepD(st) || ''; if (st.id === 'vec') { const r = aipOff ? null : aipNow(); if (r && r.ok && r.holes.some(h => h.nom)) d = (d ? d + ' ' : '') + '⚠️ Une partie de l\'ISV est hors zone (rouge sur la carte) : Ajuster › Trace couverte. Les zones à faire activer sont dans le Briefing (Espace aérien).'; } if (st.id === 'oso') d = (d ? d + ' ' : '') + 'Rappel : la pression au point haut se règle à l\'étape 5 (Vecteur › Altimétrie).';
    const sd = li.querySelector('.sd'); const pop = st.pop ? st.pop() : ''; if (d) sd.innerHTML = esc(d).replace(/www\.sia\.aviation-civile\.gouv\.fr/, `<a href="${AIP_URL}" target="_blank" rel="noopener">$&</a>`); else sd.innerHTML = pop; /* l'explication (avec le lien du SIA), sinon l'aide propre */ sd.style.display = d || pop ? '' : 'none';
    const sb = li.querySelector('.sbtn'); sb.innerHTML = ''; const btn = (t, f, c) => { const b = document.createElement('button'); b.textContent = t; if (c) b.className = c; b.onclick = e => { e.stopPropagation(); f(); }; sb.append(b); };
    const pr = st.chk ? stepProblems(st.chk) : [], can = !st.auto && !st.chk;
    if (pr.length) { btn('Reculer le point d\'alerte', () => { closeSheet(); miniBack(pr[0].k); }); btn('Poser une zone', () => { closeSheet(); placeAlt(); }); }
    else if (st.btns && !ACC_NOBTN.has(st.id)) st.btns().forEach(b => btn(b[0], () => { if (b[2] === 'go') closeSheet(); b[1](); }, b[2]));
    else if (st.go && !ACC_NOBTN.has(st.id)) btn(st.goL || 'Aller', () => { closeSheet(); st.go(); }, 'go');
    if (st.more && !pr.length) st.more().forEach(b => btn(b[0], b[1], b[2]));
    if (!st.own && s !== 'done' && s !== 'skip') { if (can || s === 'recheck') btn('✓ Fait', () => stepSet(st.id, 'done'), 'ok'); btn('Passer', () => stepSet(st.id, 'skip')); } /* v0.92.0 (Henri) : plus de « ↺ Remettre à faire » : les réglages sont juste dessous */
    sb.style.display = sb.children.length ? '' : 'none'; });
  try { stepPtsFill(); } catch (e) { console.error(e); }
  stepAccOpen(); }
function stepPtsFill() { const I = isv(), A = I.points.filter(q => q.kind === 'alt'), P = q => altPos(q), isInt = q => /^INT/.test(pointLabel(q) || '');
  const F = { oso: A.filter(q => P(q).oso), cl: A.filter(q => P(q).court || P(q).long), zd: I.points.filter(q => q.kind === 'zd'), cut: I.points.filter(q => q.auto === 'S'),
    sumz: A.filter(q => { const r = P(q); return !r.oso && !r.court && !r.long && !isInt(q); }), inter: A.filter(isInt) };
  Object.keys(F).forEach(id => { const ul = stepAccLi[id] && stepAccLi[id].querySelector('.spts'); if (!ul) return; ul.innerHTML = '';
    if (!F[id].length) { ul.innerHTML = '<li class="mut">Aucun point pour cette étape.</li>'; return; }
    F[id].forEach(pt => { const li = document.createElement('li'), alt = pt.kind === 'alt';
      li.innerHTML = `<span class="pic" style="color:${alt ? '#ff2020' : pt.auto === 'S' ? C_ZD : (pt.color || '#fff')}">${alt ? '◎' : '◆'}</span><span class="zn"></span>`;
      li.querySelector('.zn').innerHTML = `${esc(pointLabel(pt) || '(sans nom)')}<br><small class="mut">${esc(selTypeOf(pt))}${typeof pt.elev === 'number' ? ' · sol ' + fmtInt(pt.elev) + ' m' : ''}</small>`;
      li.querySelector('.zn').onclick = () => { setSheetSize('mini'); map.setView(LL(pt), Math.max(map.getZoom(), 15)); };
      const ed = document.createElement('button'); ed.textContent = '✏️'; ed.title = 'Modifier'; ed.onclick = () => pointMenu(pt);
      const del = document.createElement('button'); del.textContent = '🗑'; del.title = 'Supprimer'; del.onclick = async () => { if (!(await ask(`Supprimer « ${pointLabel(pt) || 'ce point'} » ?`))) return; delPoint(pt); };
      li.append(ed, del); ul.append(li); }); }); }
window._accReady = true; try { syncSteps(); } catch (e) { console.error(e); }
setTimeout(whenFirstIfNew, 300); /* v0.93.6 */
/* ouvrir Prépa ISV sur une étape dépliée (ⓘ du bandeau jaune, goSec) */
function stepOpenTo(id, h) { openSheet('isv'); stepOpenIds.add(id); stepAccOpen(); requestAnimationFrame(() => { const s = $('sheet'), li = stepAccLi[id], t = s.querySelector('.tabs'); if (!li) return; const el = h && h.offsetParent ? h : li;
    s.scrollTop += el.getBoundingClientRect().top - t.getBoundingClientRect().bottom - 6; }); }
