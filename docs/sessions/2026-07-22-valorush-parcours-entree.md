# Session 22/07/2026 — VALORUSH : identité, wording, parcours d'entrée

Branche : `v3` (créée en début de session depuis `v2`). ~20 commits, tout est
vérifié en jouant (Playwright) et par les 40 tests moteur.

## Le nom : VALORUSH

Le jeu a son nom définitif. Intégré partout : logo au lobby, titre d'onglet,
docs. **Logo** = emblème « flèche-fusée or qui décolle » généré via le pipeline
fal.ai (édition référencée sur l'ancre enveloppe, `art/jobs-logo.json`,
sprite 33 du MANIFEST) + wordmark typographique VALO (encre) / RUSH (or,
penché) — conforme à la règle « aucun texte dans les sprites » : le lettrage
reste modifiable sans régénération.

## Wording : centralisation YAML + trois passes de copywriting

- **`src/ui/copy.yaml` est la source de vérité de tout le wording** ;
  `copy.ts` n'est plus qu'un pont typé (mêmes clés, interpolation `{var}`).
  Relecture/traduction sans toucher au code. Dépendance : @rollup/plugin-yaml
  (+ `vite.config.ts` créé). ⚠️ Une clé supprimée du YAML ne casse plus la
  compilation — le placeholder reste visible à l'écran.
- **Passes de copywriting** (avec William) : ton final « clair et direct,
  sans familiarité » (une version « pote complice » a été essayée et rejetée) ;
  vrais mots de l'entreprise mais chacun expliqué simplement ; **purge totale
  des emojis** (seul ✓ survit) et des tirets cadratins ; la **valorisation
  comme fil rouge** de tous les textes explicatifs.
- **Renommage bancaire global** (décision William) : TA PART → **COMPTE
  COURANT**, LE COFFRE COMMUN → **COMPTE ÉPARGNE**, METTRE AU COFFRE →
  **ÉPARGNER**, « au coffre » → « épargné ».

## Simplifications UX (sur retours d'écrans)

- **Panneau de fin de trimestre** : boutique réduite aux **2 cartes de gains**
  (Rolex « +15 % pour TOI » / Séminaire « +15 % pour {associé} »), grandes et
  centrées. Assurance/Garantie retirées de l'UI — l'engine garde le support
  §10 si on les réactive (les textes restent dans copy.yaml, commentés).
- **Issue des événements §9** : affichée sur l'écran de l'événement lui-même,
  plus dans le panneau. Subtilité corrigée : le dernier répondeur ne la voyait
  jamais (transition instantanée) → l'écran est **maintenu ~2,6 s** ; il a
  fallu mémoriser la clé d'événement côté UI car `beginRoundEnd()` efface
  `eventKey` (bug réel trouvé en testant).

## Parcours d'entrée (spec → plan → sous-agents)

Gros chantier mené avec brainstorming → spec
(`docs/superpowers/specs/2026-07-22-entry-flow-onboarding-design.md`) → plan
8 tâches (`docs/superpowers/plans/2026-07-22-entry-flow-onboarding.md`) →
exécution **subagent-driven** (un implémenteur frais + un relecteur par tâche,
revue finale de branche). Ledger : `.superpowers/sdd/progress.md`.

```
ATTRACT (commun) → SETUP (commun) → split → ONBOARDING ×2 → PRÊT À JOUER ×2 → T1
```

- **ATTRACT** : plein écran commun, fond papier opaque (`.overlay.entry` —
  le voile sombre reste au countdown/game over). Accroche recentrée sur le
  profil : « **Tu veux savoir si tu es fait pour l'entrepreneuriat ?** » en
  manuscrit, promesse du profil en tagline, chiffres en note sous le CTA.
- **SETUP** : écran collaboratif non splitté — pseudos des deux fondateurs
  (bordures bleu/orange) + **nom de la startup**, clavier AZERTY custom
  (majuscules, 12 car. max, OK fait circuler le focus), défauts jamais
  bloquants (FONDATEUR 1/2, VOTRE BOÎTE).
- **ONBOARDING 5 étapes par joueur**, refondu en **scènes visuelles** après
  retour de William (« moins de texte ») avec les skills frontend-design +
  ui-ux-pro-max : ① le vrai compteur fond en direct (−250 €/s, pastille qui
  pulse) ② chaîne ×1,5➜×2➜×3➜×5 qui grossit + **enveloppe démo réellement
  ouverte** (valide l'étape, gain animé, valeurs depuis la config) ③ risques
  en gros symboles ÷ 2 / 0 € / ? avec sous-titres manuscrits + réplique du
  bouton STOP ④ ÉPARGNER (coffre, vert) vs INVESTIR (Rolex, or) face à face
  ⑤ l'équation TON COMPTE + SON COMPTE + ÉPARGNE = VALO. Une légende
  manuscrite d'une ligne par étape. « Passer le tutoriel » sur chaque étape.
- **Engine** : seul changement = `startupName` optionnel (constructeur,
  propriété, loggé dans `game_start`) + 2 tests. Le nom s'affiche sur le
  post-it central en jeu et au game over (« PIXELCORP A COULÉ »).
- **REJOUER** conserve pseudos/startup et va droit au countdown ;
  **NOUVELLE SESSION** repart de l'ATTRACT, champs vides.

## Méthode & leçons

- Sous-agents : 2 findings Important attrapés par les revues (littéral ×1,5
  dans la démo → `mult(CFG.MULT_CURVE[0])` ; 2 ratés de scoping CSS overlay
  dont les ombres des CTA via `--p` absente). Minors restants assumés,
  listés en fin de `.superpowers/sdd/progress.md` (purge CSS mort — attention
  `.tagline`/`.logo`/`.lobby` sont VIVANTS —, variable `onboardingSeen`
  jamais lue, factorisation `spawnEngine`, nom du log encore
  `fondateurs-log-*`, OK du clavier sans action sur le dernier champ).
- **Leçon (mémorisée)** : l'écran ATTRACT a été livré illisible (encre sur
  voile sombre) alors que la validation E2E passait — les captures étaient
  prises mais pas relues. Désormais : toute modif d'UI = relire la capture
  (contraste, hiérarchie) avant d'annoncer « validé ».
- Le serveur dev lancé par les tâches de fond se faisait tuer → il tourne en
  `nohup` détaché (relancer : `cd fondateurs && nohup npm run dev &`).

## Prochains gestes

- **Playtest complet à deux sur la borne** — le parcours d'entrée et le
  tutoriel n'ont été validés qu'à la souris/Playwright.
- Boucle d'attraction animée + classements sur l'ATTRACT (roadmap §2).
- Idle timeout de session (45 s), photo caméra optionnelle.
- Profil OCEAN / reveal (roadmap §3) — les logs contiennent tout, y compris
  désormais `startupName`.
- Les minors du ledger si le temps le permet (aucun bloquant).
