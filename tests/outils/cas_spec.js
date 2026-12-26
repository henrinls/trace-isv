/* Cas de test chiffrés de la spécification (chapitre « Cas de test »), recalculés avec calc.js et canopy.js du dépôt.
   Sans navigateur : node tests/outils/cas_spec.js
   Données communes : PTU 44,3000° N 1,7500° E ; ZMT 44,2800° N 1,8000° E ; sol de la ZMT à 200 m ; arrivée au PTU à 300 m ; 4 paras en
   Phantom 400 à 150 kg, temps de sortie 3 s ; marges 4 s et 10 s ; FL295 ; 65 m/s indiqués ; 4 s de chute ; marges 20 % (vent) et 20 %
   (performances) ; atmosphère standard, même vent partout. Positions en km (est ; nord) par rapport au PTU, caps en degrés vrais. */
const path = require('path'), fs = require('fs'), REPO = path.join(__dirname, '..', '..');
const Calc = require(path.join(REPO, 'calc.js'));
global.window = {}; eval(fs.readFileSync(path.join(REPO, 'canopy.js'), 'utf8')); const Can = window.Can;
const app = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8');
const PH_MES = eval('(' + app.match(/const PH_MES = (\{[\s\S]*?\} \});/)[1] + ')');   // mesures d'origine des voiles, lues dans app.js
const PHANTOMS = eval('(' + app.match(/const PHANTOMS = (\[[\s\S]*?\]);/)[1] + ')');
PHANTOMS.forEach(c => Can.derive(c, PHANTOMS));
const prm = { canopies: PHANTOMS, margin: 20, perfMargin: 20, openLoss: 100, vff: 50, tRef: 4, sumMargin: 300 };
const PTU = { lat: 44.3, lng: 1.75 }, ZMT = { lat: 44.28, lng: 1.8 }, E0 = 200, rad = d => d * Math.PI / 180;
let np = 0; const para = (c, m) => ({ id: 'p' + (++np), canopy: c || 'ph', mte: m || 150, dt: 3, osoFt: 1900 });
const isv0 = (team, o) => Object.assign({ ptu: PTU, zmt: ZMT, hPtu: 300, team, tGreen: 4, tRed: 10, fl: 295, acMs: 65, tFall: 4, capManual: null, vecHeading: null, reversed: false, dropIdx: null, manual: null, relaxRef: 'green', secLong: 1000, secLat: 500 }, o || {});
function field(law) { // champ à un seul nœud : même vent partout ; atmosphère standard ; un niveau tous les 100 m
  const lv = [], pz = [];
  for (let z = 0; z <= 12000; z += 100) { const w = law(z / 1000), d = rad(w.dir); lv.push({ z, u: -w.spd * Math.sin(d), v: -w.spd * Math.cos(d), T: 15 - 0.0065 * z }); }
  for (let z = 0; z <= 12000; z += 250) pz.push({ p: 1013.25 * Math.pow(1 - 0.0065 * z / 288.15, 5.25588), z });
  return { lat0: 44, lng0: 1, dLat: 1, dLng: 1, n: 1, nodes: [{ elev: 200, lv, pz }] };
}
const km = p => { const q = Calc.toLocal(PTU, p); return `(${(q.x / 1000).toFixed(2)} ; ${(q.y / 1000).toFixed(2)})`.replace(/\./g, ',').replace(/-/g, '−'); };
const f = (v, n) => v.toFixed(n == null ? 1 : n).replace('.', ',');
function show(titre, s) {
  if (!s || !s.ok) { console.log(titre, ': ERREUR', s && s.err); return; }
  const V = s.vec, T = s.trace, z = s.zoneOuv && s.zoneOuv.z, pt = h => { const p = T.find(q => Math.abs(q.h - h) < 1); return p ? `${h} ${km(p)}` : null; };
  console.log(`\n== ${titre} ==`);
  console.log(`voile de la trace : ${s.weak.canopy.name} à ${s.weak.mte} kg · hauteur de largage ${Math.round(s.hRel)} m · vitesse vraie ${f(s.tas)} m/s`);
  console.log(`perte ${Math.round(s.drop)} m (chute ${Math.round(s.drop - s.openDrop)} + ouverture ${Math.round(s.openDrop)}) · ouverture de ${f(s.tOpen, 2)} s · ouverture terminée ${Math.round(s.hOpen)} m · CDO ${Math.round(s.hCmd)} m · chute ${f(s.tFall)} s`);
  console.log(`cap para ${f(s.cap)}° · trace ${f(s.length / 1000, 2)} km · ligne droite ${f(s.direct / 1000, 2)} km · temps ${f(T[0].t / 60)} min · début de trace ${km(T[0])}`);
  console.log(`zone : ${z ? `centre ${km(z.c)}, rayon ${f(Math.min(...z.r) / 1000, 2)} à ${f(Math.max(...z.r) / 1000, 2)} km` : `plus grand cercle, centre ${km(s.zoneOuv.c)}, rayon ${f(s.zoneOuv.R / 1000, 2)} km`}${s.zoneN > 1 ? ` (intersection de ${s.zoneN} zones)` : ''}`);
  console.log(`cap avion ${f(s.acHeading)}° · vitesse sol ${f(s.vg)} m/s · vecteur ${Math.round(Calc.dist(V.green, V.red))} m (${s.ex.total} s, sorties à ${s.ex.te.join(', ')} s) · vert ${km(V.green)} · rouge ${km(V.red)}`);
  console.log(`OUV ${km(s.attachOuv)}, ${Math.round(s.slide || 0)} m après le début de la trace (trace à ${Math.round(s.attachH)} m) · dérive sous RSE ${Math.round(s.rseLen)} m · prise de cap à ${s.turn} · PTU main ${s.hand}`);
  console.log(`para sur la trace : ${s.own.canopy.name} à ${s.own.mte} kg, ${f(s.own.tCanopy / 60)} min sous voile · FL180 à ${f(s.own.t180 / 60)} min · FL120 à ${f(s.own.t120 / 60)} min${s.hCmdA ? ` · CDO possible sur la trace ${Math.round(s.hCmdA)} m` : ''}`);
  console.log('points : ' + [8000, 6000, 4000, 2000, 500].map(pt).filter(Boolean).join(' · '));
}
console.log('voiles (1 000 m, 150 kg) : ' + PHANTOMS.map(c => `${c.name} Vx ${f(c.vx, 2)} Vz ${f(c.vz, 2)} finesse ${f(c.vx / c.vz, 2)} perte ${c.lossM} m`).join(' | '));
const quatre = () => [para(), para(), para(), para()];
show('Cas A : vent nul', Calc.solve(isv0(quatre()), prm, null, E0));
const F = field(z => ({ spd: 4 + 2.2 * z, dir: 200 + 9 * z }));
const B = Calc.solve(isv0(quatre()), prm, F, E0); show('Cas B : vent qui forcit et tourne avec l\'altitude', B);
// Cas C et D : vecteur rentré le long de la trace du cas B, para ouvert à mi-longueur
const T = B.trace, seg = []; let L = 0; for (let i = 1; i < T.length; i++) { const d = Calc.dist(T[i - 1], T[i]); seg.push(d); L += d; }
let acc = 0, vise = null, hV = null;
for (let i = 1; i < T.length; i++) { if (acc + seg[i - 1] >= L / 2) { const k = (L / 2 - acc) / seg[i - 1]; vise = { lat: T[i - 1].lat + (T[i].lat - T[i - 1].lat) * k, lng: T[i - 1].lng + (T[i].lng - T[i - 1].lng) * k }; hV = T[i - 1].h + (T[i].h - T[i - 1].h) * k; break; } acc += seg[i - 1]; }
console.log(`\npoint visé (mi-longueur de la trace du cas B) : ${km(vise)}, où la trace passe à ${Math.round(hV)} m`);
function rentre(keepH) { // point de largage tel que l'ouverture du para sur la trace tombe sur le point visé
  let man = vise, s = null;
  for (let k = 0; k < 12; k++) { s = Calc.solve(isv0(quatre(), { manual: man, keepH, along: { cap: B.cap, can: null } }), prm, F, E0); if (!s.ok) break; const q = Calc.toLocal(s.attachOuv, vise); if (Math.hypot(q.x, q.y) < 0.5) break; man = Calc.fromLocal(man, q); }
  return s;
}
show('Cas C : changer la hauteur d\'ouverture', rentre(false));
show('Cas D : garder la hauteur d\'ouverture', rentre(true));
show('Cas E : équipe mélangée (para 2 en Phantom 490 à 230 kg, para 4 à 110 kg)', Calc.solve(isv0([para(), para('p490', 230), para(), para('ph', 110)]), prm, F, E0));
