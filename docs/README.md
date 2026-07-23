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
| [serveur.md](serveur.md) | L'API backend : contrat, déploiement VPS, secrets, checklist de première mise en service |
| [roadmap.md](roadmap.md) | Ce qui reste à construire pour le festival, dans l'ordre |

## Démarrage rapide

```bash
cd game
npm install
npm run dev        # → http://localhost:5173 (accessible sur le réseau via --host)
npm run sim        # harnais de simulation §12 (20 000 parties/profil)
npm run build      # type-check + build de production dans dist/
```

## État du projet (23/07/2026 — branche `v4`)

- ✅ **Backend + synchro livrés** : monorepo npm workspaces (`game/` + `server/`),
  API Fastify/better-sqlite3/zod (ingestion idempotente, classements, page de
  partie publique, CORS pour la WebView), synchro `localStorage → syncQueue →
  API` côté borne (offline-first, backoff, no-op sans config serveur),
  64 tests game + 24 tests server. Détail : [serveur.md](serveur.md), récap :
  [sessions/2026-07-23-backend-sync.md](sessions/2026-07-23-backend-sync.md).
- ⏳ **Mise en service VPS en attente** : le premier déploiement n'a pas encore
  été déroulé (DNS, certbot, clé d'API, cron) — checklist « Première mise en
  service » dans [serveur.md](serveur.md), à faire par William. Backend
  construit et testé en local / E2E navigateur uniquement à ce stade.
- ✅ **Avenant v3 intégralement implémenté** ([`../AVENANT_v3.md`](../AVENANT_v3.md)) :
  4 trimestres, grille 4×4, multiplicateur croissant, événements
  d'assertivité (E), rendement bancaire +10 % (C), Mystère nommés.
  Double harnais de calibration.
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
- ✅ **Profil OCEAN + reveal (`ocean-1`)** : GameLog → 13 métriques → 5 scores
  OCEAN (échelles ancrées, tout dans `game/src/profile/tuning.ts`) → 10
  profils d'entrepreneur + 5 verdicts duo, écran de reveal en fin de session
  (10 illustrations dédiées), calibration rejouable `npm run sim:profiles`.
  Le serveur profilera en ocean-1 au prochain déploiement, sans changement
  d'API. Détail : [architecture.md](architecture.md), récap :
  [sessions/2026-07-23-profil-ocean.md](sessions/2026-07-23-profil-ocean.md).
- ✅ Git : `main` = V1 figée, `v2` = avenant v3, `v3` = identité + parcours,
  `v4` = branche courante (jeu + backend/synchro + profil ocean-1).
  Dernier récap : [sessions/2026-07-23-profil-ocean.md](sessions/2026-07-23-profil-ocean.md).
- 🔜 **Deux specs restantes** : vitrine (page publique servie par nginx,
  actuellement un placeholder) et capture email (opt-in + RGPD, §14) — voir
  [roadmap.md](roadmap.md). Point ouvert pour le playtest : l'UI boutique
  étant réduite aux 2 cartes de gains, la métrique « filet vs bonus » du
  profil ne verra jamais d'achat de filet chez les humains (plafond 0.5) —
  réintroduire les cartes filet ou neutraliser l'ancre, à trancher.
