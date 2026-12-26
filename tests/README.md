# Tests de trace-isv

Chaque `tNNN.py` ouvre l'appli dans Chromium sans écran (Playwright), fait les gestes d'un cas précis et vérifie le résultat. Le numéro suit à peu près la version qui a ajouté le test. La dernière ligne de sortie dit `n/n ERREURS: aucune` quand tout va bien.

## Installer (une fois)
    pip install playwright numpy pillow
    python3 -m playwright install chromium

Ou sans télécharger de navigateur, avec le Chrome déjà installé : `ISV_CHANNEL=chrome` devant les commandes ci-dessous.

## Lancer
Depuis la racine du dépôt :

    python3 tests/lancer.py              # tous les tests (67 tests, ≈ 11 min), résumé à la fin
    python3 tests/lancer.py t310 t311    # seulement ceux-là
    python3 tests/t310.py                # un test, sortie détaillée

Sans navigateur, les cas chiffrés de la spécification (calcul pur, cas A à E) :

    node tests/outils/cas_spec.js

Le banc lance tout seul un serveur HTTP local sur la racine du dépôt (port 8811, `ISV_PORT` pour en changer). Les captures et les PDF produits vont dans `tests/sorties/` (ignoré par git). Rien à changer dans les tests à chaque version : ils comparent `VERSION` à celle lue dans app.js.

## Le banc (base.py)
`run(fn, zone=D('…json'), vp=(l, h), mobile=…, scale=…, relief=False)` ouvre l'appli, importe le lieu (export JSON de l'appli), l'ouvre, puis appelle `fn(page)`. Hors du serveur local, tout est bloqué :
- par défaut, toute tuile d'altitude est `donnees/dem250.png` : terrain **plat à 250 m** ;
- `relief=True` : vrai relief de la Corse (SRTM 30 m) pour les altitudes, l'API d'altitude et le fond de carte (relief ombré, pas une photo), vents simulés par `wxgen.py` (`wxgen.CFG = {'dir': 305, 'vmax': 30}`). Exemple : `t314.py`.

`D('nom')` = fichier de `donnees/`, `S('nom')` = fichier de `sorties/`, `T()` = compteur des vérifications.

## Données (donnees/)
| Fichier | Contenu |
|---|---|
| 20261210_Oloron.json, 20261210_Lapalisse.json, 20261210_Solenzara.json | lieux de test (export de l'appli du 10/12) |
| 20261224_Solenzara_Henri.json, 20261226_Solenzara_Henri_1.json, _2.json | vraies préparations d'Henri (Solenzara, FL 295, 6 paras) du 24 et du 26/12 |
| 20261226_Solenzara_passage_3_equipes.json | la même préparation passée à trois équipes sur le banc (deux sur la même ZMT, la dernière sortie sur une ZMT plus au sud, à Porto-Vecchio : aucune trace n'en croise une autre) : `t315.py` |
| 20261226_Calacuccia_essai_relief.json | cas d'essai du contrôle du relief (ZMT à Calacuccia, même équipe) |
| export_xml_bd_sia_2026-11-26-v03.zip, …2026-12-24-v01.zip | **extraits** des fichiers XML SIA (zones de la Corse, des Pyrénées-Atlantiques / Landes et de Lapalisse) ; refaits par `outils/extrait_sia.py` depuis le zip complet du SIA |
| 20240104_SUP_AIP_003-24_ZRT_DSV_Solenzara.pdf | SUP AIP réel (ZRT DSV Solenzara) |
| 20261223_Oloron_vent_285_40ms.grib2 | GRIB2 synthétique (vent du 285° à 40 m/s), fait par `outils/grib_oloron.py` |
| srtm_corse_extrait.npz | **extrait** du SRTM : Calacuccia à 1″, reste de la Corse à 30″ ; `outils/srtm_corse.py` retélécharge les 4 dalles et refait la mosaïque complète (`srtm_corse.npy`, ignorée par git), que le banc prend s'il la trouve |
| dem250.png | tuile d'altitude plate (250 m) |
| Lignes_RTE_63kV.kml, chemins.gpx | petits fichiers d'import (lignes électriques, calque) |
| boom.js | script qui déborde la pile (message d'erreur global, `terr.py`) |

**Attention, marge sur le vent.** Les Param. ne sont pas dans un fichier de lieu. Les préparations d'Henri sont faites avec une marge sur le vent de 0 % (20 % par défaut dans l'appli) : avant d'importer une de ses préparations, `prm.margin = 0; saveProfile()`, sinon la trace n'est pas la sienne (54,9 km au lieu de 62,9 km à Solenzara, file hors zone).

## Ajouter un test
Copier un test proche, garder `from base import *`, finir par `t.end(errs)`. Pour un piège corrigé, vérifier que le test échoue sur l'ancienne version (`git stash`, lancer, `git stash pop`).
