# Session 23/07/2026 — v4 : sauvetage par la banque commune

Branche : `v4` (créée en début de session depuis `v3`, conservée telle quelle
— pas de merge). 7 commits, 45/45 tests moteur, validation visuelle Playwright
+ playtest de William sur la vraie borne.

## La règle (décidée en brainstorming avec William)

La double faillite n'arrête plus la partie si le **compte épargne** n'est pas
vide : la manche se termine, l'épargne est **partagée 50/50 strict** sur les
deux comptes courants, les fondateurs sont réanimés et la partie continue.
La vraie fin sur double faillite = les deux éliminés **et** épargne vide.

Décisions de cadrage (toutes de William) :

- **50/50 strict**, pas de pro-rata des contributions — lisibilité borne ;
- après sauvetage : **panneau de fin de trimestre normal** (épargner, renflouer,
  boutique) mais **coup dur §9 sauté** ;
- **pas de sauvetage en T4** (rien à continuer — épargne au coffre, scores au
  pro-rata comme avant) ;
- **le tutoriel n'en parle pas** : l'écran de sauvetage porte seul la pédagogie
  (épargne = filet ; épargne vide = plus de filet).

## Implémentation (spec + plan + subagents)

- Spec : `docs/superpowers/specs/2026-07-23-sauvetage-banque-design.md` ;
  plan : `docs/superpowers/plans/2026-07-23-sauvetage-banque.md`. Exécution
  subagent-driven (implémenteur + revue par task, revue finale de branche :
  « prêt à merger », 0 Critical/Important).
- **Moteur** (`engine.ts`) : tout dans `checkRoundOver` — nouvelle méthode
  privée `bankRescue` (partage, `bankContribution = 0` pour préserver
  l'identité Σ scores individuels = score équipe, réanimation en `stopped`
  comme le renflouement par don, log `bank_rescue`, `beginRoundEnd()` direct).
  **Pas de nouvelle phase moteur** : choix « pattern hold UI » assumé.
- **UI** (`main.ts`) : même mécanique que le hold du verdict des coups durs
  (`rescueHold` par joueur, CONTINUER indépendant par moitié d'écran).
- **Tests** : `bank-rescue.test.ts`, 5 cas — partage + coup dur sauté,
  épargne vide → GAME_OVER, T4 → GAME_OVER épargne intacte, tout-banquer →
  double FONTE à l'entrée de manche → sauvetage immédiat (chemin réel),
  deuxième faillite générale post-sauvetage → fin (le filet ne marche qu'une
  fois).
- **Hook dev** : `window.__engine()` (dev uniquement, absent du build borne,
  `vite-env.d.ts` ajouté) — pour forcer les scénarios de playtest depuis la
  console (`p.grid.forEach((c) => c.type = 'FAILLITE')`…).

## L'écran de sauvetage, version « visuelle » (retour playtest de William)

Première version jugée trop textuelle en playtest → refonte dans la même
session (skills frontend-design + ui-ux-pro-max) :

- **Sprite `safe-open.png`** (MANIFEST groupe 7, sprite 34) : le coffre #11
  porte grande ouverte, pièces d'or qui se déversent — généré en **édition de
  `safe.png`** (cohérence garantie avec la colonne centrale), pipeline habituel
  nano-banana-pro + détourage, job rejouable `art/jobs-v4.json`.
- **Montant héros** : réutilisation telle quelle du pattern verdict §9
  (`.ev-verdict.none`) — label manuscrit « ta moitié de l'épargne » + montant
  vert géant `+6 600 €`.
- **Texte divisé par trois** : plus de paragraphe ; avertissement en une
  ligne « Épargne à 0 € — prochaine faillite générale : la boîte coule. »
- Hiérarchie finale : tampon FAILLITE GÉNÉRALE → coffre → LA BANQUE VOUS
  SAUVE → montant → avertissement → CONTINUER.

## Pièges rencontrés (à retenir)

- La borne est **paysage 1920×1080 verrouillé** (pas portrait — une consigne
  portrait s'était glissée dans un brief).
- `import.meta.env` n'était pas typé dans le projet : tout usage casse
  `npm run build` sans `src/vite-env.d.ts` (désormais présent).
- Pour piloter l'UI en Playwright : la délégation écoute **`pointerdown`**,
  pas `click` — `el.dispatchEvent(new PointerEvent('pointerdown', …))`.
- Pré-existant, hors scope, non corrigé : le ruban « a gagné la manche » peut
  se déclencher sur un écart de centimes entre flottants.

## Reste à faire (relevé, pas bloquant)

- Rejouer `scripts/sim.ts` au prochain équilibrage (le sauvetage change la
  durée des parties et les distributions de scores).
- Au prochain passage dans `main.ts` : `declare global` pour `__engine` au
  lieu du cast `window as unknown`.
