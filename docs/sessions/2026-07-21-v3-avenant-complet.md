# Session 21/07/2026 (soir/nuit) — Avenant v3 : implémentation COMPLÈTE

Récap de session pour reprise à contexte vierge. **Lire d'abord
`docs/README.md`** puis `AVENANT_v3.md` (racine) : la V3 y est spécifiée en
delta par rapport au POC validé. Branche de travail : **`v2`** (git initialisé
cette session ; `main` = V1 figée du prototype).

## TL;DR de fin de session (état livré, validé par William « très bien pour une v2 »)

- **Les 12 points de l'avenant v3 sont implémentés et jouables** (lots 1-4 +
  §8), avec 2 corrections majeures issues du playtest de William : sémantique
  du multiplicateur (× sur l'**entrée de trimestre**, courbe K1 plafond ×50)
  et incréments en % du solde. Détail par lot ci-dessous.
- **Qualité** : 36 tests moteur vitest (`npm test`), tout paramètre en config,
  équilibrage validé par double harnais (`sim_v3b_entry_mult.py` = oracle
  4 modes, `npm run sim` = moteur réel) — concordance full-system.
- **DA** : 14 nouveaux sprites (32 au total) via le pipeline documenté
  (`art/jobs-v3.json` rejouable), intégrés partout (événements, boutique,
  Mystère nommés, règles) + passe UX « échelle borne » (textes, largeurs).
- **Docs à jour** : `docs/README.md` (état), `docs/gameplay.md` (règles v3),
  `docs/technique.md` (arbo, harnais, commandes), `art/MANIFEST.md`.
- **Prochain geste : playtest à deux sur borne**, puis module profil/OCEAN
  (§14 — les logs contiennent déjà tous les signaux E/A/C/N/O).

---

Le déroulé chronologique complet de la session suit (lots, décisions,
équilibrages, playtest) :

## Où on en est

1. **Dépôt git créé** à la racine (`main` = V1 jouable, branche `v2` active).
2. **Lot 1 (socle v3) : FAIT et validé sur du jouable.**
   - Config : 4 trimestres, 16 enveloppes (4×4), fonte 250/400/550/700,
     URSSAF 1/2/2/3, `MULT_CURVE` 16 valeurs (§13).
   - Moteur : multiplicateur croissant par Contrat (`contractsThisRound`,
     helper `engine.contractMult(id)`), reset à chaque manche, clamp en fin
     de courbe.
   - UI : grille pilotée par `GRID_ROWS/COLS`, bandeau « CONTRAT : ×N /
     Prochaine : ×M », carte contrat « NOUVEAU CONTRAT +X € » (arrondi au
     millier), page de règles skippable avant la 1ʳᵉ partie (re-proposée en
     nouvelle session), wording « manche » → « trimestre » partout.
   - Tests : **vitest installé** (`npm test`), 10 tests moteur
     (`src/engine/engine-v3.test.ts`), tous verts. `npm run build` OK.
3. **Vérif §4 (densité de pièges)** : pas de bug — la grille se vide sans
   remise (`buildGrid` une fois par manche, cellules marquées `opened`).
4. **Harnais `npm run sim` recalé sur l'oracle v3** (`sim_v3_full.py`,
   profils 1.4/2.9/8.0/40). Moteur réel : 58,8/41,7/29,6/17,6 % de survie.

## Décisions prises (à ne pas re-débattre sans raison)

- **Sémantique du rang de multiplicateur** : n'avance que sur les **Contrats**
  (ni URSSAF, ni Mystère). C'est la sémantique de l'oracle qui a validé
  l'équilibrage ; le §3 (« rang d'ouverture ») serait plus généreux → ne pas
  changer sans resimuler.
- Les variantes « RE-ADOUCI » en bas de `sim_v3_full.py` sont des explorations
  **non retenues** ; la config de référence est celle du §13.

## Playtest du 21/07 au soir — 2 corrections majeures (post-lot 1)

William a testé et trouvé deux problèmes, corrigés dans la foulée :

1. **La courbe §13 composée explosait** (3 M€ atteints en T1 avec 5 contrats :
   ×1,5×2×3×5×8 = ×360 sur la trésorerie courante ; 13 contrats = ×2,6 M).
   L'oracle ne le voyait pas car ses bots plafonnent à un seuil de confort.
   **Décision William : sémantique « valorisation du trimestre »** — le
   contrat n°k amène la trésorerie à ×M_k de l'**entrée de trimestre**
   (gain additif (M_k − M_{k−1}) × entrée ; au-delà de la courbe, dernier
   palier répété). Nouvelle courbe **K1 plafond ×50** calée par
   `sim_v3b_entry_mult.py` (nouvel oracle, racine) :
   `[1.5, 2, 3, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 50]`.
   T1 typique 19–190 k€, max théorique 500 k€ ; l'espérance de pousser
   devient négative vers le rang 9-10 → vrai dilemme. **La table de
   comportement cible du §13 de l'avenant est obsolète** ; nouvelles
   références (sans couches) : survie ≈ 60/36/18/5 % pour 2/4/6/9
   ouvertures par manche, sc_med ≈ 15 k/38 k/78 k/0.
   Constat structurel : la survie ne dépend QUE du nombre d'ouvertures
   (Faillite fixe 1/16) — les bots (oracle + harnais) sont désormais
   paramétrés en « enveloppes visées par manche », plus en confort.
2. **Transferts inutilisables à gros solde** (pas fixe de 500 € → 6 000 taps
   pour banquer 3 M€). Le §7 a été avancé du lot 2 : incréments =
   `INPUT_INCREMENT_PCT` (10 %) du solde, arrondi à la centaine, plancher
   100 € (`transferStep` dans `config.ts`, testé). `TRANSFER_STEP` supprimé.

## Point ouvert pour la suite — ✅ RÉSOLU par le §8 (voir plus bas)

- **Écart survie moteur vs oracle** (ex. offensif 29,6 % vs 36 %) : cause
  identifiée = l'enveloppe **Mystère**, absente de l'oracle (8 % de faillite
  instantanée + gain ~×1,8 qui devient faible face aux Contrats de rang
  élevé). Traité avec le **§8** : `MYSTERY_EVENTS` recalibrée (faillite 4 %
  ≈ une carte normale, moyenne ×1,43) → l'écart a disparu.

## Lot 2 : FAIT (soirée du 21/07)

- **Rendement bancaire §11** : `BANK_YIELD_PCT` (10 %) appliqué à la banque
  commune à chaque passage de trimestre (3×), réparti au **pro-rata sur les
  `bankContribution`** pour conserver Σ scores individuels = score équipe.
  Événement `bank_yield` loggué (round, rate, bankBefore/After). Affichage :
  hint sur l'option Coffre du panneau, ligne dans la page de règles, et
  « intérêts du coffre : +X € » au countdown inter-trimestre.
- La page d'allocation §12 était déjà unifiée (banque + don) ; la boutique
  (lot 4) s'y insérera. §7 fait lors du playtest (voir plus haut).
- Oracle `sim_v3b_entry_mult.py` : 3 modes (`none`/`bank`/`full`). Mode
  « bank » = état moteur post-lot 2 : survie inchangée, scores +20-25 %
  (24 k / 47 k / 108 k méd.) — le rendement est neutre pour la survie ✓.
  Moteur réel : 56,7/32,6/16,5/4,1 % — écart Mystère habituel.

## Lot 3 : FAIT (nuit du 21/07)

- **Événements d'assertivité §9** : nouvelle phase moteur `EVENT` entre la fin
  de manche et l'allocation (fin de T1-T3, `s.round < EVENTS_PER_GAME`).
  Chaque joueur tire au démarrage sa séquence de 3 événements sur 5
  (`EVENT_POOL` : investisseur 15 %, tva 12 %, avis 8 %, freelance 12 %,
  comptable 10 % — % du solde). Réponse par `answerEvent(id, choice)` :
  accept = perte sûre (la demande) ; negotiate/refuse = tirage dans
  `EVENT_OUTCOMES` (EV ≈ demande × 1 / 0,76 / 0,76, variances 0 < négo <
  refus), perte plafonnée `EVENT_MAX_CONSEQUENCE_PCT` (20 %) → jamais létal.
  Éliminé = auto-passé. Log `event_choice` (eventKey, demandPct, choice,
  lossPct, latence) = signal E brut.
- **UI** : carte « COUP DUR AU COURRIER » (titre + pitch + demande en €),
  3 boutons au même poids visuel (ne pas biaiser la mesure), feedback
  d'issue sur la carte + **rappel dans le panneau d'allocation** (le dernier
  à répondre ne voit pas la phase d'attente). Wording dans `copy.ts`.
- **Équilibrage** : oracle passe à 4 modes (`none/bank/events/full`). Mode
  « events » vs moteur réel : 59,7/35,6/18,2/5,0 vs 56,2/32,3/16,3/3,9 —
  écart Mystère habituel. Les événements sont neutres pour la survie et
  coûtent ~15-25 % de score (prudent méd. 24 k → 18 k). Bots harnais :
  choix uniforme (tempérament neutre).
- ⚠️ Contrainte structurelle assumée : accept = la demande (spec) et
  négo « souvent moins que demandé » ⇒ l'EV de négo/refus est forcément
  < accept. Calibré à ~0,76× pour rester dans la même bande ; à affiner
  en playtest si une réponse domine.

## Lot 4 : FAIT (nuit du 21/07)

- **Boutique §10** dans le panneau d'allocation : 4 items en paires miroir
  (Rolex / Séminaire = +`SHOP_BONUS_PCT` (15 %) sur les gains de Contrats ;
  Assurance / Garantie = filet : réanimé du montant payé au lieu d'être
  éliminé, Faillite comme fonte, une seule fois). Prix = `SHOP_PRICE_PCT`
  (15 %) du solde arrondi au millier, plancher 1 000 €. Un item max ou rien
  (`setShopItem`, re-tap = annule). Payé au passage de trimestre (prix figé
  à l'affichage du panneau), effet **le trimestre suivant uniquement**.
  Les bonus se cumulent (ma Rolex + Séminaire de l'associé = +30 %).
  Logs `shop_buy` (item, prix, bénéficiaire — signal A) et `shop_save`.
- **UI** : grille 2×2 dans le panneau, sélection verte, désactivé si le solde
  est déjà engagé ; badge « +15 % » sur le bandeau multiplicateur pendant la
  manche ; sfx réanimation sur filet déclenché.
- **Sauvé par le filet** = revers (`afterSetback`) → alimente la mesure N.
- **Équilibrage full-system** : moteur réel 57,8/36,3/21,0/6,4 % vs oracle
  « full » 60/36/18/5 — les profils risqués font MIEUX que l'oracle car il
  ignore les bénéfices des items (les filets sauvent des vies). Piège de bot
  corrigé au passage : banquer sur `availableForTransfer` (net de l'achat),
  sinon l'achat mange le tampon de survie → morts de fonte.

## §8 : FAIT (nuit du 21/07) — l'avenant v3 est intégralement couvert

- **Mystère nommés** : `MYSTERY_OUTCOMES` remplacé par `MYSTERY_EVENTS`
  (7 issues nommées : concours ×2 (22 %), presse ×1,8 (22 %), subvention
  ×1,7 (20 %), bug ×1,2 (14 %), mauvais payeur ×0,5 setback (9 %),
  prud'hommes ×0,5 setback (9 %), contrôle URSSAF = Faillite (4 %)).
  Moyenne ×1,43, faillite ≈ une carte normale (1/16). Le nom tiré est
  affiché sur la carte et loggué (`open.mysteryKey`).
- **Effet mesuré** : l'écart moteur/oracle a disparu — full-system :
  58,7/37,7/22,4/7,4 % (cible 60/36/18/5, profils risqués au-dessus grâce
  aux bénéfices réels des items ignorés par l'oracle).

## Passe UX/design + assets v3 : FAIT (nuit du 21/07)

- **14 nouveaux sprites** générés via le pipeline documenté (ancre
  `envelope-kraft-closed`, nano-banana-pro/edit → pixelcut → trim 512 px),
  jobs rejouables dans `art/jobs-v3.json`, planche `art/contact-sheet-v3.png`,
  manifest complété (groupes 4-6) : illustrations des 5 événements §9
  (porsche-toy, letter-official, star-cracked, wall-half + calculator
  réutilisé), 4 items de boutique (rolex-watch, flipchart, shield, lifebuoy),
  6 événements Mystère (newspaper, giftbox, bug-cartoon, wallet-empty,
  justice-scale, siren-alarm + trophy réutilisé).
- **Intégration UI** : illustration sur la carte événement §9, vignettes sur
  les cartes boutique (emoji supprimés), sprite de l'événement nommé sur la
  carte-résultat Mystère, icônes sprites sur la page de règles.

## Suspicion de bug playtest (21/07 tard) — statut : probablement le filet §10

William a vu une partie continuer après une faillite alors que l'autre
joueur était déjà mort (T3). **Le moteur est hors de cause** : 2 tests de
repro (`double-elim.test.ts`) prouvent que la double élimination termine
bien la partie, y compris avec un mort plus ancien. Seul chemin possible :
un **filet Assurance/Garantie** acheté le trimestre d'avant (réanimation =
comportement spécifié) dont le feedback était invisible → corrigé par un
message de sauvetage en gros (coach vert, 5 s). William ne se souvient pas
s'il avait acheté un filet ; **si ça se reproduit : finir la partie et
exporter le LOG JSON** (les `shop_buy`/`shop_save` trancheront).

## Prochains gestes

- Playtest complet à deux sur borne (tous les mécanismes v3 sont en place).
- Mapping OCEAN (§14) côté module profil (hors périmètre jeu) — les logs
  contiennent tout : event_choice (E), shop_buy/bénéficiaire (A+C),
  bank_yield + transferts (C), open/stop avec latences et setbacks (N, O).
- Si besoin d'affiner : tout est en config (`MULT_CURVE`, `EVENT_*`,
  `SHOP_*`, `BANK_YIELD_PCT`, `MYSTERY_EVENTS`) — resimuler via
  `sim_v3b_entry_mult.py` + `npm run sim` avant de figer.
