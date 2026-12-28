# trace-isv — consignes pour Claude

Appli web (PWA, sans serveur ni compilation) de préparation d'une ISV (infiltration sous voile) : trace à suivre sous voile, calculée à rebours depuis le PTU, vecteur de largage, zone de relaxation, zones de posé, relief, espace aérien, Briefing, PDF, GPX.
En ligne : https://henrinls.github.io/trace-isv/ (GitHub Pages, branche main). Auteur et utilisateur : Henri. Textes de l'appli et commentaires en français.

Ce fichier porte ce qui est propre à trace-isv. Les règles communes aux applis d'Henri (début de session, fichiers, pièges et règles communs aux applis carte, étapes pour publier, outils du Mac, manière de travailler avec lui) sont dans le `CLAUDE.md` du dossier « 07-Applis para (conception) » de son Mac, chargé tout seul quand le dépôt est à sa place : `trace-isv/trace-isv`. Dépôt cloné ailleurs, sans ce fichier : le dire à Henri avant toute modification.
Ajouter ici chaque règle propre à l'appli donnée par Henri et chaque piège rencontré (court, vérifié dans le code). Le dépôt est public : jamais de jeton, de mot de passe ni d'information personnelle.

## Rôle des fichiers
| Fichier | Rôle |
|---|---|
| index.html | page unique ; charge les scripts dans un ordre imposé (voir plus bas) |
| app.js | toute l'appli à l'écran (~5 900 lignes) : lieux, ISV, carte, pas à pas, Briefing, PDF, GPX, relief, AIP |
| calc.js | calcul pur (node possible) : vent, chute, trace à rebours, zone de relaxation, vecteur, `solve()` |
| pass.js | calcul pur du passage à plusieurs équipes (même avion) |
| canopy.js | performances des voiles à partir de mesures |
| zpn.js | géométrie pure de la ZPN et de la ZDR |
| aip.js | lecture de l'export « XML SIA » (zones ENR 5) et croisement avec le volume de l'ISV |
| supaip.js | lecture d'un SUP AIP (PDF du SIA) |
| grib.js, terrain.js, tiles.js | lecture GRIB2, altitudes (DEM, DTED, GeoTIFF), GeoTIFF / MBTiles en tuiles |
| zfiles.js / zfiles-ui.js | « Fichiers du lieu » : tri et rangement des fichiers importés (avant / après app.js) |
| offline.js | lignes électriques (OSM), appli autonome en un seul HTML, archive automatique (Edge), insignes |
| fonds.js | fonds de carte et cartes géoréférencées |
| sw.js | service worker : cache de l'appli (`APP_CACHE`) et des tuiles |
| tests/ | banc d'essai Playwright, données, mode d'emploi (tests/README.md) |
| vendor/ | Leaflet, leaflet-rotate, jsPDF, mgrs, pdf.js |

Ordre de chargement (index.html) : les modules purs, puis zfiles.js, windpick.js, pdfview.js, lpmove.js, fonds.js **avant** app.js ; mypos.js, offline.js, zfiles-ui.js **après**. Le code d'un fichier chargé avant app.js ne touche à rien d'app.js au chargement, seulement à l'appel.

Dans le code, un « lieu » s'appelle encore `zone` (`current`, `zones`, `loadZone`) ; une ISV est `isv()` / `I` ; le résultat du calcul est `sol`.

## Publier une version (ce qui est propre à trace-isv)
Les étapes sont dans le `CLAUDE.md` du dossier parent. Ici :
- Numéro, avec A = ancien et N = nouveau : `A=0.96.1 N=X.Y.Z; perl -pi -e "s/(\?v=|VERSION = '|isv-app-v)\Q$A\E/\${1}$N/g" index.html sw.js app.js; grep -c "?v=$N" index.html` (27 lignes).
- Nouveau fichier JS : l'appli autonome reprend d'elle-même les scripts d'index.html.
- `node --check` : un `//` collé dans une ligne longue avale la suite, préférer `/* */`.
- Tests : `python3 tests/lancer.py` (tout) ou `python3 tests/lancer.py t310 t311` ; ajouter un test `tests/tNNN.py` pour le changement, au format téléphone (`mobile=True`) dès que l'écran est touché ; pour un bug, il échoue sur l'ancienne version.
- Sur le Mac : `ISV_CHANNEL=chrome $T/pw/bin/python3 tests/lancer.py …` (Playwright du dossier jetable, Chrome du Mac). Tous les tests en 4 groupes parallèles, un `ISV_PORT` différent par groupe : 73 tests en 4 à 7 min. Le serveur local (`serve()` de base.py) reste ouvert après les tests : l'arrêter (règle commune).

## Fichiers communs : ce qui est propre à trace-isv
La liste des fichiers communs aux 4 applis carte et la marche à suivre sont dans le `CLAUDE.md` du dossier parent. Ici :
- fonds.js : une ligne propre à trace-isv (message « Pose d'abord la ZMT : le lieu se crée avec »), à garder quand le fichier est recopié.
- pdfview.js : version propre à trace-isv (`saSrc`, appli autonome).
- showmenu.js, bgfiles.js, calib.js, wind.js, barb.js : n'existent pas ici.

## Vocabulaire (celui d'Henri, à respecter dans l'appli)
- ZMT = zone de mise à terre (appartient au lieu) ; **le** PTU = point d'entrée ; **la** PTU = prise de terrain en U (« Sens de la PTU »).
- OUV = point d'ouverture terminée du « para sur la trace » (celui du milieu, le second des deux si nombre pair).
- CDO = commande d'ouverture (hauteur où il tire) ; « dérive sous RSE » (terme d'Henri, ne pas reformuler) ; MTE = masse totale équipée (du para, jamais de la voile) ; OSO = ouvreur de sécurité (défaut selon la voile : Ph 490 2 500 ft, Ph 400 1 900 ft).
- Points (jamais par leur couleur dans l'appli) : « points d'ouverture » (roses) ; « projection du vert / du rouge après dérive sous RSE » (rose clair) ; « points d'ouverture OSO » (gris) ; « points de posé OSO (point haut) » (jaunes).
- Point haut : le plus haut de la zone de sécurité (vecteur + marges balayé le long de la dérive sous RSE jusqu'à 1013,25 hPa).
- « Zone de relaxation » (jamais « cercle ») ; « point de relaxation » ; « créneau de largage » ; « temps de sortie » (avant la sortie du para) ; « marge après le vert / avant le rouge ».
- Zones de posé alternatives : OSO, COURT, LONG, INT, avec -P / -N + écart de hauteur avec la ZMT (lecture de l'altimètre une fois posé) ; sommets S-… ; zones délicates ZD1-DEB / ZD1-FIN ; points d'alerte « 4500-MINI3808 » ; marches du contrôle du relief : **MARCHE-n** (plus « SAUT », qui veut dire sortir de l'avion).
- « Hauteur alti » = lue à l'altimètre (Alpha) calé sur le sol de la ZMT ; « hauteur terrain » = au-dessus du sol survolé.
- HAHO / HAMO ; ZDR = zone de descente rapide ; ZPN = zone de perte de niveau ; « oreilles » = descente rapide ; passage = plusieurs équipes du même avion (É1, É2…).
- Passage : les traces de deux équipes ne se croisent jamais (abordage sous voile). L'ordre de sortie le long de l'axe suit l'ordre des ZMT : avion vers le sud, les premières équipes sorties vont à la ZMT du nord, la dernière à celle du sud. L'appli ne le vérifie pas ; tout exemple, capture ou test de passage doit le respecter (`tests/t315.py` le contrôle).
- Dictée d'Henri : « aux os » = OSO, « AO » = HAHO, « grid » = GRIB, « cas pavillon » = cap avion, « Tracy SV » = trace-isv, « le pot » = le ppt.

## Règles de calcul à ne pas changer
- Toutes les hauteurs sont au-dessus du sol de la ZMT (`elev0()`), jamais au-dessus du sol du PTU. Afficher la hauteur d'un point de trace avec `pha(p)` (lecture Alpha), pas `p.h`.
- Trace à rebours depuis le PTU, cap para constant ; points aux lectures rondes de l'Alpha tous les 500 m, plus 750 et 1 250.
- Deux marges, toutes deux dans Param. : marge sur le vent (`prm.margin`, 20 % par défaut ; Henri la règle à 0 %) = cette part de la force du vent, contre le para à tout cap (vitesse air = Vx − marge × |vent|), jamais vent × 0,8 / 1,2 ; marge sur les performances de voile (`prm.perfMargin`, 20 % de la vitesse horizontale). Les Param. ne voyagent pas avec un fichier de lieu : une préparation d'Henri réimportée avec les réglages par défaut donne une autre trace.
- Voiles : finesse constante, vitesses ∝ √(MTE / densité) ; mesures ramenées à 1 000 m et 150 kg (`canRef`). Perte à l'ouverture : la plus forte de l'équipe.
- Zone de relaxation = ligne de tous les bouts de trace pour tous les caps para ; ce sont les points d'ouverture (rose clair compris) qui doivent être dedans, pas le vert et le rouge. Ne jamais dessiner `sol.circle` ni revenir à un cercle (`L.circle`).
- Trace d'une équipe mélangée : voile + MTE la plus restrictive (`weak`), posée sur le para du milieu (`defaultDropIdx = floor(n/2)`).
- `capThrough` garde la trace la plus **basse** quand deux passent par le point (v0.44.1, après deux allers-retours).
- Jamais d'abaissement automatique de l'ouverture (règle des 30 % supprimée) : seul le bouton « Appliquer » la change. En mode « changer », CDO arrondie à la centaine supérieure de la lecture de l'Alpha.
- `I.manual` = point de **largage** : toujours le recaler (`keepO`, `keepOuvSolve`) quand le FL, le cap avion ou le sens changent ; changer le FL ne bouge jamais la trace.
- Temps de sortie : 1er para à marge du vert + son temps de sortie, chacun ensuite son temps après le précédent, rouge = dernier + marge (`exitTimes`).
- Point d'alerte -MINI = altitude de la cible + marge (300 m) − sol ZMT + descente prévue de la trace jusqu'à la cible. Sommet = point le plus haut dans la demi-largeur du couloir du relief à cet endroit.
- Vents : jamais retéléchargés tout seuls (`ensureWx(false)`), vents d'un export gardés (`wxFor`, jamais `wxCached` directement).
- Comparer deux traces : toujours `sigSame` (tolérance `prm.routeTol`, 50 m), jamais les signatures en strict.
- Caps (règle commune) : `hdg`, `hdgN`, `magOf`, WMM au point.

## Pièges à ne pas réintroduire
Les pièges et règles communs aux applis carte sont dans le `CLAUDE.md` du dossier parent ; « règle commune » y renvoie, avec ici le seul détail propre à l'appli.
- **Bandeau jaune** (règle commune) : ici `setBanner(texte, titre, rouge)`. Un bandeau **sans titre** est celui d'un autre mode (point des vents, calage de photo) : `bannerHeld()` le protège dans `updateInfo()` (v0.94.39). Toute consigne de l'appli a donc un titre.
- **Mesure** (règle commune) : `suspended.meas` = pose mise de côté par la mesure ; mise de côté par Affichage ou Coupe seulement, elle reprend même si une mesure est affichée (v0.94.42).
- **Rechargement après mise à jour** (règle commune) : `busyNow()`, `BUSY_WINS`, import (`ZFbusy`) et vérification d'un SUP AIP compris (v0.94.39).
- Toute fenêtre flottante passe au-dessus de `#top` (z-index > 1000) ; tout menu en bas de la colonne de gauche masque le bandeau d'étape (`syncStepBar`).
- `status()` de zfiles-ui vide `#zfStatus` : remettre chez lui tout bloc déplacé dedans avant.
- Variables lues par `draw()` dès le chargement : `var`, pas `let` (zone morte) ; `STEPS` est déclaré en fin de fichier.
- **Vents de l'export** (`wxf`) : portés par la première équipe du passage ; ils la suivent si elle change (`passSetLead`), sinon calcul sans vent (v0.96.1).
- **PTU ou ZMT partagés** (`zsrc`) : écrire chez l'équipe qui les tient (`zRoot`, `setHPtu`), sinon la valeur est aussitôt remplacée (v0.96.1).
- **Coupe ouverte** : elle suit son tracé (`cutSync`, appelée par `draw()`) ; plus de trace = elle se ferme (v0.96.1).
- **Hors-ligne d'un lieu** : le lieu n'a plus de ZMT, prendre `lieuZmts(z)` ; `z.offAt` = centres du téléchargement (v0.96.1).
- Un rec GRIB (`src 'grib'`) ne va jamais dans `wxf` ni dans un export.
- Ne pas remettre le texte des zones de SUP AIP dans `aipDraw` (doublon, v0.94.32).
- Python : jamais `open(f,'w').write(open(f).read()…)` (fichier vidé avant lecture).
