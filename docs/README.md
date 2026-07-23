# VALORUSH — Documentation

Jeu d'animation de stand pour **Vocaneo** (Delta Festival, Marseille) : deux
cofondateurs, un écran tactile splitté, ~90 secondes pour révéler un profil de
personnalité + un style d'entrepreneur. **Nom officiel : VALORUSH** (décision
du 22/07 — « FONDATEURS » était le nom de travail, encore présent dans les
anciens documents). Référence produit :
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

## État du projet (22/07/2026 — branche `v3`)

- ✅ **Avenant v3 intégralement implémenté** ([`../AVENANT_v3.md`](../AVENANT_v3.md)) :
  4 trimestres, grille 4×4, multiplicateur croissant, événements
  d'assertivité (E), rendement bancaire +10 % (C), Mystère nommés.
  40 tests moteur (vitest), double harnais de calibration.
- ✅ **Identité VALORUSH** : logo (emblème flèche-fusée généré + wordmark
  typographique), wording centralisé dans `src/ui/copy.yaml` (relecture et
  traduction sans toucher au code), vocabulaire bancaire parlant partout
  (**Compte courant / Compte épargne / Épargner**).
- ✅ **Parcours d'entrée complet** : ATTRACT plein écran (accroche profil
  entrepreneurial) → SETUP collaboratif (pseudos + nom de startup, clavier
  AZERTY custom) → **onboarding visuel 5 étapes par joueur** (scènes animées,
  démo d'enveloppe réelle, « Passer le tutoriel ») → partie. Le nom de la
  startup vit dans la colonne centrale, au game over et dans le log.
- ✅ **Simplifications UX** : boutique réduite aux 2 cartes de gains
  (Assurance/Garantie retirées de l'UI, engine intact), issue des événements
  §9 affichée sur l'écran de l'événement lui-même.
- ✅ **DA « Bureau du fondateur »** : 34 sprites générés sur mesure (voir
  [assets.md](assets.md)).
- ✅ **Sauvetage par la banque** (v4) : double faillite + épargne non vide →
  partage 50/50, la partie continue ; écran dédié coffre ouvert + montant
  héros (voir [gameplay.md](gameplay.md) points 8-9).
- ✅ Git : `main` = V1 figée, `v2` = avenant v3, `v3` = identité + parcours,
  `v4` = branche courante.
  Dernier récap : [sessions/2026-07-23-v4-sauvetage-banque.md](sessions/2026-07-23-v4-sauvetage-banque.md).
- 🔜 Profil OCEAN, reveal, classements, persistance, RGPD — voir
  [roadmap.md](roadmap.md).
