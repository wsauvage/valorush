# Gameplay — règles implémentées & calibration

Référence : cahier des charges §4-§6. Ce document décrit ce que le **prototype
actuel** fait réellement, et les écarts restants.

## La boucle (implémentée)

1. **Lobby** : les deux joueurs tapent « ON MONTE LA BOÎTE » → compte à rebours
   3-2-1 → manche 1. Trésorerie de départ : 10 000 € chacun.
2. **Manche** : la trésorerie de chaque joueur **actif** fond de 300/600/900 €/s
   (manches 1/2/3). Pas de limite de temps dure (décision validée : la fonte
   cale le rythme, `ROUND_SECONDS` reste indicatif).
3. **Ouvrir une enveloppe** (12 par joueur et par manche, composition §6) :
   - **Contrat** ×1,5 — la carte de base (9/8/8 par manche) ;
   - **URSSAF** ×0,5 — survivable (1/2/2) ;
   - **Faillite** → 0, éliminé pour la manche (1/1/1) ;
   - **Mystère** (1/1/1) — tirage : 8 % Faillite, 12 % URSSAF, sinon gain parmi
     [1,4 / 1,6 / 1,8 / 2,0 / 2,2] (espérance globale ×1,5).
4. **STOP** : disponible seulement après ≥1 ouverture non fatale dans la manche
   (garantit ≥1 signal O/manche, §9.2). STOP gèle la fonte. STOP **forcé** si
   il ne reste que des Faillites certaines.
5. **Fin de manche** : le panneau n'apparaît que quand **les deux** ont fini.
   Vivant : Prêt / Renflouer (peut **réanimer** un associé à 0) / Mettre au
   coffre — montants ajustables par pas de 500 € (+ MAX), annulables jusqu'au
   Prêt, commités quand les deux sont Prêts. Éliminé : Prêt seulement.
6. **Report** : trésorerie N+1 = fin de N − banqué − donné + reçu. Jamais de
   reset à 10 000 entre manches. Banque commune cumulative.
7. **Fin de partie** : après la manche 3 ou sur double élimination (fin
   anticipée). Rejeu jusqu'à 3 parties/session, meilleure valorisation retenue.

## Les deux scores (affichés en permanence)

- **Ta part** (score individuel) = ta contribution personnelle au coffre + ta
  trésorerie vivante.
- **Valorisation** (score d'équipe) = coffre commun + les deux trésoreries.
- La contribution personnelle au coffre est affichée discrètement (« au
  coffre »). Le dilemme individuel/collectif est le cœur de la mesure A — ne
  pas l'aplatir.

## Signaux comportementaux déjà loggés (§9)

Chaque événement du `GameLog` porte un timestamp ms. En particulier :

- `open` : latence de décision (depuis l'offre du choix), « une Mystère était
  disponible et non choisie » (signal O), « ouverture après un revers »
  (= chasser, signal N), n° d'ouverture dans la manche (risk_push).
- `stop` : latence, forcé ou non, après revers ou non (= couper ses pertes).
- `transfer` : bank/give, montant, **réanimation**, ordre d'action
  (coop_initiative), nombre d'annulations.
- `eliminated` : cause (FAILLITE/FONTE) ; `ready` : ordre des deux joueurs.

Les métriques dérivées §9.2 (risk_push, loss_reaction, bank_ratio, give_ratio,
novelty_ratio…) seront calculées par le futur module profiler **à partir du
log uniquement**.

## Configuration (`src/engine/config.ts`)

Tous les paramètres §6 y sont, plus deux ajouts UI :
`COUNTDOWN_SECONDS` (3) et `TRANSFER_STEP` (500 €). Toute retouche d'équilibrage
se fait là, puis se **valide par `npm run sim`** (cibles : survie 68/42/21/8 %,
morts ~96 % Faillite, EV 1ᵉʳ open ≈ 1,29/1,21/1,21).

## Écarts restants vs cahier des charges (assumés à ce stade)

| Sujet | Cahier | Prototype |
|---|---|---|
| Pseudos (ONBOARDING §7) | clavier tactile | noms fixes « FONDATEUR 1/2 » |
| Photo caméra | optionnelle | absente |
| ATTRACT (boucle d'attraction) | animation + CTA + leaderboards consultables | lobby statique simple |
| REVEAL (OCEAN, style, compat) | fin de session | placeholder (« arrive à la fin de la session ») |
| Partie de référence + repli (§8) | profil sur partie 1, repli éligibilité | log complet mais sélection non implémentée |
| Classements du jour | équipe + individuel | record de session seulement (post-it) |
| Persistance locale (§13) | IndexedDB + export CSV/JSON | logs en mémoire + export JSON manuel |
| Idle timeout session | 45 s → ATTRACT | non câblé |
| RGPD / email / QR (§14) | opt-in + consentement | absent |
| Sons | — | synthétiques (remplaçables par des bruitages CC0) |

Ces écarts constituent la matière de la [roadmap](roadmap.md).
