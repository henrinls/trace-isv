# trace-isv — consignes pour Claude

Appli web (PWA, sans serveur ni compilation) de préparation d'une ISV (infiltration sous voile) : trace à suivre sous voile, calculée à rebours depuis le PTU, vecteur de largage, zone de relaxation, zones de posé, relief, espace aérien, Briefing, PDF, GPX.
En ligne : https://henrinls.github.io/trace-isv/ (GitHub Pages, branche main). Auteur et utilisateur : Henri. Textes de l'appli et commentaires en français.

Ce fichier est la mémoire du projet : y ajouter chaque règle donnée par Henri et chaque piège rencontré (court, vérifié dans le code). Le dépôt est public : jamais de jeton, de mot de passe ni d'information personnelle.

## Début de session
1. Sur le Mac d'Henri, un seul emplacement : `trace-isv/trace-isv` dans son dossier « 07-Applis para (conception) » (les autres applis de même). Jamais de travail dans un dossier temporaire ; ne pas toucher à ses autres fichiers. Copie temporaire trouvée : vérifier qu'elle n'a rien de non commité ni de non poussé, ne pas la supprimer sans son accord.
2. `git status` (modifications non commitées : le dire à Henri avant de continuer), `git pull`, puis lire ce fichier.
3. Une autre session peut publier entre-temps : push refusé = `git fetch`, lire ses commits, `git pull --rebase`, relancer les tests concernés, push.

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
| vendor/ | Leaflet, leaflet-rotate, jsPDF, mgrs, pdf.js : ne pas modifier |

Ordre de chargement (index.html) : les modules purs, puis zfiles.js, windpick.js, pdfview.js, lpmove.js, fonds.js **avant** app.js ; mypos.js, offline.js, zfiles-ui.js **après**. Le code d'un fichier chargé avant app.js ne touche à rien d'app.js au chargement, seulement à l'appel.

Dans le code, un « lieu » s'appelle encore `zone` (`current`, `zones`, `loadZone`) ; une ISV est `isv()` / `I` ; le résultat du calcul est `sol`.

## Publier une version
1. Numéro : 3e chiffre = correction ou petit changement ; 2e = nouvelle fonction ou ergonomie visible ; 1er = refonte.
2. Changer partout l'ancien numéro (ici 0.94.38) : `const VERSION` dans app.js, `APP_CACHE` dans sw.js, tous les `?v=` d'index.html.
   `perl -pi -e "s/\?v=0\.94\.38/?v=X/g; s/'0\.94\.38'/'X'/g; s/isv-app-v0\.94\.38/isv-app-vX/" index.html sw.js app.js` (marche sur Mac et Linux ; `sed -i` sans suffixe échoue sur Mac) puis `grep -c "?v=X" index.html` (27 lignes aujourd'hui).
3. Nouveau fichier JS : l'ajouter à index.html (avec `?v=`) **et** à `APP_FILES` de sw.js. L'appli autonome reprend d'elle-même les scripts d'index.html.
4. `node --check` sur chaque JS modifié (un `//` collé dans une ligne longue avale la suite : préférer `/* */`).
5. Tests : `python3 tests/lancer.py` (tout) ou `python3 tests/lancer.py t310 t311` ; ajouter un test `tests/tNNN.py` pour le changement, au format téléphone (`mobile=True`) dès que l'écran est touché ; pour un bug, il échoue sur l'ancienne version.
6. `git commit -am "vX : …"` puis `git push`, puis vérifier la publication : `curl -s "https://api.github.com/repos/henrinls/trace-isv/actions/runs?per_page=1" | grep -E '"(head_sha|status|conclusion)"'`, puis `VERSION` dans app.js en ligne (une publication Pages a déjà échoué sans prévenir : sinon commit vide et push).
7. Dire à Henri : la version, ce qui a changé, la cause du bug, ce que Claude a choisi lui-même, ce qui n'a pas pu être testé.

### Outils sur le Mac d'Henri (Claude Code)
- Playwright dans un dossier jetable, hors du dépôt et de ses dossiers, avec son Chrome (`ISV_CHANNEL=chrome`, aucun navigateur à télécharger) : `python3 -m venv $T/pw && $T/pw/bin/pip install playwright numpy pillow`, puis `ISV_CHANNEL=chrome $T/pw/bin/python3 tests/lancer.py …`.
- Tous les tests en 3 groupes parallèles, un `ISV_PORT` différent par groupe : 65 tests en 4 min environ. Le serveur local reste ouvert après les tests : l'arrêter.
- Ni `node` ni `gh`. `node --check` : celui de Playwright, `$T/pw/lib/python3*/site-packages/playwright/driver/node`.
- Accès GitHub dans le trousseau, `git push` marche directement. Refusé pour les identifiants = jeton sans doute expiré : le dire à Henri, ne jamais lui demander de le coller dans la conversation.

## Fichiers communs aux 4 applis carte
Applis : trace-isv, setup-psv, prepo-pa, vecteur-largage (dépôts henrinls/…). Fichier commun à modifier : le changer seulement ici, puis donner à Henri le texte exact à coller dans les sessions des autres applis ; ne jamais modifier leur dépôt. Une modification d'ergonomie commune se reporte dans les 4 ; une fonction propre à une appli ne se reporte pas ; dans le doute, demander.
- Identiques dans les 4 : clubs.js, lpmove.js, mypos.js, terrain.js, tiles.js, undo.js, windpick.js, wmm.js.
- geo.js : identique à prepo-pa et vecteur-largage ; setup-psv a en plus `turnGeom`.
- pdfview.js : version de trace-isv avec `saSrc` (appli autonome) ; les 3 autres sont identiques entre elles.
- fonds.js : identique sauf une ligne propre à trace-isv (message « Pose d'abord la ZMT : le lieu se crée avec ») ; la correction v0.91.1 (`renderBgUi()`) est reportée partout depuis le 26/12 (PSV 3.41.2, PA 1.24.1, largage 0.31.2).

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
- Dictée d'Henri : « aux os » = OSO, « AO » = HAHO, « grid » = GRIB, « cas pavillon » = cap avion, « Tracy SV » = trace-isv, « le pot » = le ppt. Un sigle inconnu est d'abord un sigle de l'appli mal transcrit.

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
- Caps : géométrie en vrai, affichage et saisie en magnétique (`hdg`, `magOf`, WMM au point).

## Pièges à ne pas réintroduire
- `window.X = …` quand X est déjà le nom d'une fonction du script → récursion infinie (bug `selPower`, v0.94.31).
- Nombres affichés : `fmtInt` groupe avec U+00A0 ; pas `toLocaleString` (espace fine de 3 px sur iPhone).
- Leaflet : jamais `position:relative` sur la classe d'une icône `divIcon` ; un calque retiré puis remis recrée son `<path>` (pas de booléen « déjà branché ») ; `offsetParent` est null pour un élément `position:fixed`.
- Toute fenêtre flottante passe au-dessus de `#top` (z-index > 1000) ; tout menu en bas de la colonne de gauche masque le bandeau d'étape (`syncStepBar`).
- `status()` de zfiles-ui vide `#zfStatus` : remettre chez lui tout bloc déplacé dedans avant.
- Variables lues par `draw()` dès le chargement : `var`, pas `let` (zone morte) ; `STEPS` est déclaré en fin de fichier.
- Toute valeur recalculée enregistrée dans le lieu va dans la liste ignorée d'undo (sinon ↶ « ne fait rien »).
- Un rec GRIB (`src 'grib'`) ne va jamais dans `wxf` ni dans un export.
- Ne pas remettre le texte des zones de SUP AIP dans `aipDraw` (doublon, v0.94.32).
- À chaque suppression d'un élément d'interface, chercher (grep) les textes d'aide qui le citent.
- Python : jamais `open(f,'w').write(open(f).read()…)` (fichier vidé avant lecture).

## Manière de travailler avec Henri
En français. Il dicte : corriger la dictée sans le dire. Être franc et bref, commentaires avant le livrable. S'il veut seulement discuter : pas de code. Dire quand un choix est de Claude ; une valeur arbitraire va dans Param. Bug vu en passant : le corriger et le dire. Ne jamais envoyer de mail ni supprimer sur son Mac sans son accord explicite.
