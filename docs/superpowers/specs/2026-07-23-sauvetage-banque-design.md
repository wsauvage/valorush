# Sauvetage par la banque commune — design (v4)

**Date** : 2026-07-23 · **Branche** : `v4` · **Statut** : validé par William

## Problème

Aujourd'hui, quand les deux joueurs font faillite pendant un même trimestre, la partie
s'arrête immédiatement (`GAME_OVER`, raison `double_elimination`), même si la banque
commune contient de l'argent. Or la banque est l'épargne des deux associés : elle doit
pouvoir les sauver.

## Règle du jeu

La double faillite ne termine la partie que si la banque commune est **vide** (ou si
c'est le **dernier trimestre**). Sinon :

- la manche se termine ;
- la banque est partagée **50/50 strict** sur les comptes courants des deux associés
  (quel que soit qui a contribué combien — esprit « associés solidaires ») ;
- la partie continue au trimestre suivant.

La vraie fin de partie sur double faillite : les deux associés éliminés **et** banque vide.

Précision : « les deux éliminés » s'entend quel que soit le trimestre où chacun est
tombé — si un associé était déjà éliminé lors d'une manche précédente et que le second
tombe à son tour avec une banque non vide, le sauvetage réanime bien les deux.

## Décisions de cadrage

| Question | Décision |
|---|---|
| Partage 50/50 ou pro-rata des contributions ? | **50/50 strict** — plus simple à comprendre sur la borne. |
| Flux après sauvetage ? | **Panneau de fin de trimestre normal** (banque, don, boutique, Prêt). |
| Coup dur (§9) pour les sauvés ? | **Sauté** — sauvetage → panneau directement. |
| Double faillite au dernier trimestre ? | **Pas de sauvetage**, fin de partie normale : la banque reste en banque et compte au pro-rata dans les scores, comme aujourd'hui. |
| Mise en scène ? | **Écran de sauvetage dédié** avant le panneau (annonce « faillite générale » → retournement « la banque vous sauve »), puis CONTINUER. |
| Tutoriel ? | **Non modifié** — la règle doit être comprise via l'écran de sauvetage lui-même : il explique que la banque commune sauve les associés et qu'une fois vide, il n'y a plus de filet. |

## Implémentation

Approche retenue : **pattern « hold » UI**, comme le verdict des coups durs
(`eventHold`) — pas de nouvelle phase moteur.

### Moteur — `fondateurs/src/engine/engine.ts`, `checkRoundOver`

- Deux éliminés **et** (`bank ≤ 0` **ou** dernier trimestre) → `endGame('double_elimination')`, inchangé.
- Deux éliminés **et** `bank > 0` (hors dernier trimestre) → sauvetage :
  1. chaque joueur reçoit `bank / 2` sur son compte courant ;
  2. `bank = 0` ; les deux `bankContribution` repassent à 0 (l'argent est sur les
     comptes courants — sans remise à zéro il compterait double dans
     `individualScore = bankContribution + treasury`) ;
  3. les deux joueurs sont réanimés en statut `stopped` (même mécanisme que la
     réanimation par don du panneau) : `eliminatedCause`/`eliminatedRound` remis à
     `null`, redeviennent actifs au trimestre suivant ;
  4. log d'un événement `bank_rescue` ;
  5. passage **direct** en `beginRoundEnd()` — la phase `EVENT` (§9) est sautée.

### Types — `fondateurs/src/engine/types.ts`

Nouveau membre de `GameEvent` :

```ts
{ t: 'bank_rescue'; ts: number; round: number; bankBefore: number; amountEach: number }
```

### UI — `fondateurs/src/main.ts` + `fondateurs/src/ui/copy.yaml`

- Sur le modèle du hold des coups durs : si la manche courante contient un
  `bank_rescue`, chaque moitié d'écran affiche en `ROUND_END` un écran de sauvetage
  dédié, jusqu'au tap CONTINUER de chaque joueur, puis le panneau normal.
- Contenu de l'écran (rôle pédagogique — c'est LUI qui enseigne la règle) :
  - annonce « faillite générale » (les deux associés ruinés) ;
  - retournement : la **banque commune** vous sauve — montant crédité à chacun affiché ;
  - avertissement : la banque est maintenant **vide** — prochaine faillite générale
    sans épargne = fin de partie ;
  - bouton CONTINUER.
- Textes dans `copy.yaml`.
- L'écran `GAME_OVER` en `double_elimination` ne change pas (il ne survient plus que
  banque vide).

### Tests — moteur

- Double faillite + banque pleine → la partie continue, partage 50/50, banque à 0,
  contributions à 0, phase `EVENT` sautée, joueurs en `stopped` puis actifs au
  trimestre suivant.
- Double faillite + banque vide → `GAME_OVER` (`double_elimination`).
- Double faillite au dernier trimestre + banque pleine → `GAME_OVER`, banque intacte,
  scores au pro-rata inchangés.
- Le log contient `bank_rescue` avec `bankBefore` et `amountEach` corrects.

## Hors scope

- Tutoriel : inchangé (décision ci-dessus).
- Simulateurs Python / `scripts/sim.ts` : non mis à jour dans cette itération (la
  règle change les statistiques de durée de partie ; à rejouer si besoin d'équilibrage).
