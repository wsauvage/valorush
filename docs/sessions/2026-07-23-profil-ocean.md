# Session 23/07/2026 — profil entrepreneurial OCEAN + reveal (ocean-1)

Branche : `v4` (suite du chantier backend, même journée). Objectif fixé par
William : « finir vraiment la session » — à la fin du jeu, pouvoir dire
« Joueur 1, tu es plutôt un entrepreneur X ». Spec cadrée en brainstorming :
[superpowers/specs/2026-07-23-profil-ocean-design.md](../superpowers/specs/2026-07-23-profil-ocean-design.md),
plan en 13 tâches exécuté en subagent-driven (revue par tâche + revue finale).

## Décisions de cadrage (avec William)

- **Reveal en fin de session uniquement** (§8) : calculé sur la partie de
  référence (partie 1 + repli), jamais entre deux parties.
- **10 profils, un par pôle OCEAN** (axe dominant = extrémité max, axe
  secondaire = phrase de nuance) : Explorateur/Artisan (O), Architecte/
  Sprinteur (C), Négociateur/Stratège discret (E), Fédérateur/Indépendant
  (A), Combatif/Roc (N). Liste maison, pas les 20 archétypes Vocaneo
  (re-mapping possible plus tard via `algoVersion`).
- **Échelles ancrées par design** plutôt que z-scores de population : chaque
  métrique projetée 0-1 entre deux ancres comportementales plausibles
  (config), déterministe, marche dès le premier joueur. La simulation
  **valide** les ancres, elle ne fournit pas la référence.
- **give_ratio « don égalisateur »** (idée de William) : la référence d'un
  don n'est pas « tout donner » mais la moitié de l'écart entre les deux
  trésoreries ; occasion comptée seulement quand on est le plus riche,
  réanimation pèse double.
- **Verdict duo inclus** : cascade déterministe sur la distance des vecteurs
  (Jumeaux / Opposés complémentaires / Meneur et Pilier / Accélérateur et
  Frein / Équipage équilibré).

## Livré

- **`game/src/profile/` réécrit** (le stub `stub-0` disparaît) : `tuning.ts`
  (toutes ancres/poids/seuils, philosophie de calibration documentée en
  tête), `metrics.ts` (13 métriques §9.2 depuis le GameLog, reconstruction
  des panneaux d'allocation, statut vivant, `null` = pas d'occasion),
  `ocean.ts` (normalisation + 5 scores + affectation, report de poids des
  métriques absentes, faible confiance — N sans revers ne titre jamais),
  `duo.ts`, `reference.ts` (§8), `index.ts` (`computeProfile`,
  `computeSessionReveal`, `algoVersion: 'ocean-1'`).
- **Serveur : zéro changement de code** — le module partagé fait que
  l'ingestion calcule les nouveaux profils au prochain déploiement
  (`profileKey`, `ocean`, `metrics` dans le JSON stocké).
- **Écran de reveal** (`ui/reveal.ts` + main.ts) : « DÉCOUVRIR VOS PROFILS »
  (CTA principal) sur le game over → 2 cartes profil illustrées + carte duo →
  « TERMINER » → attract (reset complet via `endSession()`, aussi utilisé en
  repli si le calcul échoue — jamais de cul-de-sac sur la borne). Rejouer =
  session continue, pas de reveal. `sessionLogs` garde les logs de la session
  pour la partie de référence.
- **Wording** : 10 profils + 10 nuances + 5 verdicts + écran reveal dans
  `copy.yaml` (toujours positif, jamais de verdict).
- **10 illustrations** (pipeline fal.ai, ancre kraft, `art/jobs-profils.json`,
  validées visuellement une par une) : longue-vue, rabot, compas, chronomètre,
  stylo plume, cavalier d'échecs, corde nouée, boussole, gants de boxe, phare.
  Préchargées au boot.
- **Harnais de calibration** `npm run sim:profiles [-- N]` : personas bots
  « humanisés » (nouveaux champs `BotPersona` par joueur : `eventChoice`,
  `shopPolicy`, `givePolicy`, `preferMystery`, `decisionMs`,
  `latencyJitterMs`, `bankPolicy` — le chemin sans persona reste
  bit-à-bit identique, fixtures serveur intactes).
- **Tests** : 112 game + 24 server, verts.

## La leçon de calibration (importante pour la suite)

Premier passage de calibration raté de manière instructive : l'agent avait
plié les ancres du produit aux **artefacts des bots** (cadence fixe → latence
« rapide » pour tous, zéro don spontané → tout le monde A-, tout-banquer →
bankRatio retiré de l'axe C, ancres négatives pour recentrer). Reprise avec
la bonne philosophie, désormais documentée en tête de `tuning.ts` : **quand
un persona sort mal, on humanise le bot, on ne plie pas les ancres**. Deux
vraies découvertes au passage, elles, conservées côté ancres :

- le « neutre » de la métrique O est le **taux de chance** (~10 % de Mystère
  choisie quand on est indifférent), pas le milieu de l'échelle ;
- `loss_reaction` est le coeur du signal N (§9.2) et mérite son poids (0.65).

Critères finaux (N=500, stables) : 8/8 personas ≥ 50 % sur leur axe attendu
(51-96 %), les 10 profils entre 3.7 et 17.2 % en population mixte, les 5
verdicts duo présents.

## Revue finale de branche — 2 Importants corrigés

- **Panneau du sauvetage banque perdu** (`metrics.ts`) : le moteur émet
  `round_end` PUIS `bank_rescue` ; le panneau snapshotait deux morts à 0 et
  l'argent du sauvetage rebanqué gonflait `bankRatio` (numérateur sans
  dénominateur). Interaction inter-chantiers (sauvetage banque + profil) que
  les revues par tâche ne pouvaient pas voir. Corrigé + test, recalibré.
- **CTA principal** : le bouton reveal était en `secondary` (spec §6 le veut
  principal).

La validation **visuelle** de l'E2E a aussi attrapé un écran illisible que le
test DOM validait (titre encre sombre sur voile sombre, carte duo
transparente) — la règle « relire les captures » reste vitale.

## Refonte design du reveal (retour playtest William, commit 79b60b8)

Après test sur le build dev, William a demandé une vraie page (pas une
modale) et un effet de fin de session. Refonte livrée et validée :

- **Pleine page papier** via `.overlay.entry` (même traitement que
  l'attract) — règle retenue : jamais de modale sur voile sombre pour les
  écrans climax.
- Deux **fiches-dossiers** avec onglet à la couleur du joueur (le prénom vit
  dans l'onglet — la clé copy `playerIs` a été remplacée par `kicker` +
  `youAre`), tagline manuscrite (Caveat), **nuance du second trait en
  annotation verte crayon**, bandeau duo kraft scellé de l'emblème.
- **Entrée orchestrée** CSS-only : accroche → titre tamponné → cartes
  distribuées (rotations papier) → bandeau glissé → CTA (keyframes `rv-*`
  dans style.css).

## Reste à faire (inchangé + nouveau)

- **Mise en service VPS** (checklist serveur.md) puis rebuild APK — au
  redéploiement, le serveur profilera en ocean-1.
- **Playtest borne à deux** : revalider sur humains les seuils duo (les
  paires bots sur-produisent « opposés complémentaires ») et les ancres.
  Point ouvert : l'UI boutique est réduite aux 2 cartes de gains depuis le
  22/07 (Assurance/Garantie retirées de l'UI, engine intact) — la métrique
  « filet vs bonus » (C, poids 0.2) ne verra donc jamais d'achat de filet
  chez les humains (plafond 0.5). Réintroduire les cartes filet ou
  neutraliser l'ancre, à trancher avec William.
- **Consigne staff jour J** : chaque équipe doit finir par « TerminER » —
  sans reset idle (roadmap §2), une session abandonnée au game over lègue
  sa partie de référence à l'équipe suivante.
- Vitrine web, capture email RGPD (§14) : specs dédiées à venir.
- Minors assumés post-merge : consignés dans `.superpowers/sdd/progress.md`
  (epsilon d'égalité, `pole()` à 0.5 exact, refNote fige « première
  partie », ART() dupliqué...).
