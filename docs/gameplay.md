# Gameplay — règles implémentées & calibration

Référence : cahier des charges §4-§6 **+ `../AVENANT_v3.md`** (intégralement
implémenté). Ce document décrit ce que le jeu fait réellement (branche `v4`).

Vocabulaire à l'écran (décision 22/07) : le compteur individuel s'appelle
**Compte courant**, la banque commune **Compte épargne**, l'action **Épargner**.

## La boucle (implémentée — v3)

1. **Parcours d'entrée** : écran ATTRACT commun (accroche « Tu veux savoir si
   tu es fait pour l'entrepreneuriat ? » + CTA) → écran SETUP commun
   (pseudos des deux fondateurs + nom de la startup, clavier AZERTY custom,
   défauts jamais bloquants) → l'écran se splitte et chaque joueur déroule un
   **onboarding visuel de 5 étapes** à son rythme (compteur qui fond en
   direct, démo d'enveloppe réelle, risques en symboles, Épargner vs
   Investir, équation de la valorisation ; « Passer le tutoriel » partout)
   → quand les deux sont PRÊT À JOUER : compte à rebours → trimestre 1.
   Trésorerie de départ : 10 000 € (la moitié par compte courant). REJOUER
   conserve pseudos/startup et saute le parcours ; NOUVELLE SESSION y revient.
2. **Trimestre** (4 par partie, T1→T4 = une année) : la trésorerie de chaque
   joueur **actif** fond de 250/400/550/700 €/s. Pas de limite de temps dure
   (la fonte cale le rythme, `ROUND_SECONDS` reste indicatif).
3. **Ouvrir une enveloppe** (16 par joueur et par trimestre, grille 4×4) :
   - **Contrat** — le n°k de la manche amène la valorisation du trimestre à
     ×M_k de l'**entrée de trimestre** (`MULT_CURVE` : ×1,5 ×2 ×3 ×5 ×8 …
     plafond ×50) ; gain additif (M_k − M_{k−1}) × entrée. Le rang n'avance
     que sur les Contrats. Bandeau « CONTRAT : ×N / Prochaine : ×M » à l'écran.
   - **URSSAF** ×0,5 — survivable (1/2/2/3 par trimestre) ;
   - **Faillite** → 0, éliminé pour la manche (1/1/1/1) ;
   - **Mystère** (1/1/1/1) — tirage d'un **événement nommé** (`MYSTERY_EVENTS`,
     moyenne ×1,43) : concours ×2 (22 %), presse ×1,8 (22 %), subvention ×1,7
     (20 %), bug ×1,2 (14 %), mauvais payeur ×0,5 (9 %), prud'hommes ×0,5
     (9 %), contrôle URSSAF = Faillite (4 % ≈ une carte normale).
4. **STOP** : disponible seulement après ≥1 ouverture non fatale dans la manche
   (garantit ≥1 signal O/manche, §9.2). STOP gèle la fonte. STOP **forcé** si
   il ne reste que des Faillites certaines.
5. **Fin de T1-T3, phase ÉVÉNEMENT (§9 avenant — mesure E)** : chaque joueur
   reçoit sur son écran une demande **illégitime** (3 tirées sur 5 par partie,
   en % du solde) et répond **Accepter / Négocier / Refuser** ; conséquence
   aléatoire non anticipable, plafonnée à 20 % du solde, jamais létale
   (`EVENT_OUTCOMES`). **L'issue s'affiche sur l'écran de l'événement
   lui-même** (maintenue ~2,6 s pour le dernier répondeur), plus dans le
   panneau.
6. **Panneau d'allocation** (quand les deux ont fini) : Épargner
   (+10 %/trimestre, §11) / Renflouer (peut **réanimer** un associé à 0) /
   **Investir** (§10) : un item max ou rien, prix 15 % du solde arrondi au
   millier, effet le trimestre suivant — **2 cartes proposées** : Rolex /
   Séminaire (+15 % sur les gains de Contrats, soi / l'associé, cumulables).
   Assurance / Garantie (filet) sont **retirées de l'UI** depuis le 22/07
   (simplification) mais l'engine les supporte toujours si on les réactive.
   Incréments des sélecteurs = 10 % du solde (§7). Éliminé : Prêt seulement.
7. **Report** : trésorerie N+1 = fin de N − banqué − donné − boutique + reçu ;
   banque commune ×1,10 à chaque passage (intérêts répartis au pro-rata des
   contributions). Jamais de reset à 10 000 entre trimestres.
8. **Sauvetage par la banque** (v4) : si les deux fondateurs sont éliminés
   mais que le **compte épargne n'est pas vide** (et qu'on n'est pas en T4),
   l'épargne est **partagée 50/50** sur les comptes courants (contributions
   remises à zéro — pas de double comptage au score), les deux sont réanimés
   et la partie continue. Écran dédié « LA BANQUE VOUS SAUVE » (coffre ouvert
   `safe-open`, montant héros, avertissement d'une ligne) qui porte seul la
   pédagogie de la règle ; le coup dur §9 est sauté, le panneau reste normal.
9. **Fin de partie** : après T4, ou sur double élimination **épargne vide**
   (en T4, pas de sauvetage : l'épargne reste au coffre, scores au pro-rata).
   Rejeu jusqu'à 3 parties/session, meilleure valorisation retenue.

## Les deux scores (affichés en permanence)

- **Compte courant** (score individuel, HUD) = contribution personnelle à
  l'épargne + trésorerie vivante.
- **Valorisation** (score d'équipe) = compte épargne + les deux comptes
  courants.
- La contribution personnelle est affichée discrètement (« épargné »). Le
  dilemme individuel/collectif est le cœur de la mesure A — ne pas l'aplatir.

## Signaux comportementaux déjà loggés (§9)

Chaque événement du `GameLog` porte un timestamp ms. En particulier :

- `open` : latence de décision (depuis l'offre du choix), « une Mystère était
  disponible et non choisie » (signal O), « ouverture après un revers »
  (= chasser, signal N), n° d'ouverture dans la manche (risk_push),
  `mysteryKey` (événement nommé tiré).
- `stop` : latence, forcé ou non, après revers ou non (= couper ses pertes).
- `transfer` : bank/give, montant, **réanimation**, ordre d'action
  (coop_initiative), nombre d'annulations.
- `event_choice` (§9 avenant) : événement, demande %, choix
  accepter/négocier/refuser, perte subie, latence — **le signal E brut**.
- `shop_buy` : item, prix, **bénéficiaire** (soi/l'associé — signal A pur) ;
  `shop_save` : filet déclenché. ⚠️ Rolex/Séminaire faussent le risk_push du
  trimestre suivant → corriger dans le mapping (§10 avenant).
- `bank_yield` : intérêts du coffre (taux, avant/après).
- `bank_rescue` (v4) : sauvetage par la banque — épargne avant partage,
  montant reçu par chacun.
- `eliminated` : cause (FAILLITE/FONTE) ; `ready` : ordre des deux joueurs.

Les métriques dérivées §9.2 (risk_push, loss_reaction, bank_ratio, give_ratio,
novelty_ratio…) seront calculées par le futur module profiler **à partir du
log uniquement**.

## Configuration (`src/engine/config.ts`)

Tous les paramètres §6 + avenant v3 y sont : `MULT_CURVE`, `MYSTERY_EVENTS`,
`EVENT_*` (pool, distributions, plafond), `SHOP_*` (prix, bonus),
`BANK_YIELD_PCT`, `INPUT_INCREMENT_PCT`, `COUNTDOWN_SECONDS`. Toute retouche
d'équilibrage se fait là, puis se **valide** par les deux harnais :
`python3 sim_v3b_entry_mult.py` (oracle, racine du repo) et `npm run sim`
(moteur réel). Cibles full-system : survie ≈ 60/36/18/5 % pour 2/4/6/9
ouvertures par manche, sc_med ≈ 15 k/39 k/78 k, p90 casse-cou ≈ 350-400 k.
La survie ne dépend **que** du nombre d'ouvertures (Faillite fixe 1/16) ;
la courbe ne règle que la magnitude des gains. Tests moteur : `npm test`
(40 tests vitest).

## Écarts restants vs cahier des charges (assumés à ce stade)

| Sujet | Cahier | Prototype |
|---|---|---|
| Pseudos (ONBOARDING §7) | clavier tactile | ✅ fait (SETUP commun, clavier AZERTY custom + nom de startup) |
| Photo caméra | optionnelle | absente |
| ATTRACT (boucle d'attraction) | animation + CTA + leaderboards consultables | écran statique soigné (accroche profil) ; boucle animée et leaderboards à venir |
| REVEAL (OCEAN, style, compat) | fin de session | placeholder (« arrive à la fin de la session ») |
| Partie de référence + repli (§8) | profil sur partie 1, repli éligibilité | log complet mais sélection non implémentée |
| Classements du jour | équipe + individuel | record de session seulement (post-it) |
| Persistance locale (§13) | IndexedDB + export CSV/JSON | logs en mémoire + export JSON manuel |
| Idle timeout session | 45 s → ATTRACT | non câblé |
| RGPD / email / QR (§14) | opt-in + consentement | absent |
| Sons | — | synthétiques (remplaçables par des bruitages CC0) |

Ces écarts constituent la matière de la [roadmap](roadmap.md).
