# FONDATEURS — Documentation

Jeu d'animation de stand pour **Vocaneo** (Delta Festival, Marseille) : deux
cofondateurs, un écran tactile splitté, ~90 secondes pour révéler un profil de
personnalité + un style d'entrepreneur. Référence produit :
[`../CAHIER_DES_CHARGES.md`](../CAHIER_DES_CHARGES.md) (unique source de vérité
sur les règles et les principes non négociables).

## Les documents

| Document | Contenu |
|---|---|
| [architecture.md](architecture.md) | Les modules, le contrat JSON, la machine à états, les décisions structurantes |
| [technique.md](technique.md) | Stack, arborescence, commandes, API du moteur, format du log, harnais de simulation |
| [gameplay.md](gameplay.md) | Règles implémentées, configuration, résultats de calibration, écarts restants vs cahier des charges |
| [assets.md](assets.md) | **Pipeline de génération des assets** (fal.ai) : méthode, prompts, scripts, coûts, dépannage — à lire avant de créer tout nouvel asset |
| [deploiement-borne.md](deploiement-borne.md) | La borne KTC MegaPad, mode kiosque, build offline |
| [roadmap.md](roadmap.md) | Ce qui reste à construire pour le festival, dans l'ordre |

## Démarrage rapide

```bash
cd fondateurs
npm install
npm run dev        # → http://localhost:5173 (accessible sur le réseau via --host)
npm run sim        # harnais de simulation §12 (20 000 parties/profil)
npm run build      # type-check + build de production dans dist/
```

## État du projet (21/07/2026, fin de journée — branche `v2`)

- ✅ **V2 jouable : l'avenant v3 est intégralement implémenté**
  ([`../AVENANT_v3.md`](../AVENANT_v3.md)) : 4 trimestres, grille 4×4,
  multiplicateur croissant sur l'entrée de trimestre (courbe K1 recalibrée
  après playtest), événements d'assertivité (E), boutique à paires miroir
  (A+C), rendement bancaire +10 % (C), Mystère nommés, page de règles,
  incréments en % du solde. 36 tests moteur (vitest), double harnais de
  calibration (oracle Python + moteur réel).
- ✅ **DA « Bureau du fondateur »** : 32 sprites générés sur mesure (voir
  [assets.md](assets.md)), passe UX « échelle borne » (textes et largeurs).
- ✅ Git : `main` = V1 figée, `v2` = branche courante. Dernier récap :
  [sessions/2026-07-21-v3-avenant-complet.md](sessions/2026-07-21-v3-avenant-complet.md).
- 🔜 Module « app web » (onboarding, profil OCEAN, reveal, classements,
  persistance, RGPD) — voir [roadmap.md](roadmap.md).
