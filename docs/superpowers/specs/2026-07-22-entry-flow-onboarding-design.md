# Spec — Parcours d'entrée VALORUSH : attract, setup, onboarding + renommage bancaire

Date : 2026-07-22 · Branche : `v3` · Statut : validé en brainstorming avec William

## 1. Objectif

Remplacer l'entrée en jeu actuelle (lobby splitté + écran de règles unique que
personne ne lit) par un parcours en trois temps : une accroche plein écran, un
paramétrage collaboratif de la partie (pseudos + nom de la startup), puis un
tutoriel en 5 étapes que **chaque joueur** parcourt à son rythme sur son
demi-écran. En parallèle, renommer la métaphore bancaire dans toute
l'application pour la rendre immédiatement compréhensible.

## 2. Renommage global (s'applique partout : HUD, panneaux, onboarding, game over)

| Avant | Après |
|---|---|
| TA PART (compteur individuel) | **COMPTE COURANT** |
| LE COFFRE COMMUN | **COMPTE ÉPARGNE** |
| METTRE AU COFFRE (action) | **ÉPARGNER** |
| « au coffre » (HUD, contribution) | « épargné » |
| « le coffre a rapporté +X » (countdown) | « votre épargne a rapporté +X » |
| « l'argent mis au coffre commun rapporte… » | « l'argent épargné rapporte… » |

Les mécaniques ne changent pas, uniquement le vocabulaire. La sémantique :
compte courant = exposé (charges, URSSAF, faillite), compte épargne = à l'abri
et productif, commun aux deux associés.

## 3. Flux d'écrans

```
ATTRACT (commun) → SETUP (commun) → split → ONBOARDING ×2 (5 étapes/joueur)
   → les deux « PRÊT À JOUER » → COUNTDOWN T1 → jeu inchangé
```

- **REJOUER** (fin de partie) : conserve pseudos + nom de startup, saute
  ATTRACT/SETUP/ONBOARDING, va directement au countdown (comportement
  `rulesSeen` actuel, renommé `onboardingSeen`).
- **NOUVELLE SESSION** : retour à ATTRACT, tout est ressaisi.

### 3.1 ATTRACT — écran commun plein écran (non splitté)

Vitrine du stand : emblème + wordmark VALORUSH en grand, accroche courte
orientée proposition de valeur (copywriting dédié dans `copy.yaml`, itérable),
un seul gros CTA « ON MONTE LA BOÎTE ». N'importe quel tap sur le CTA passe au
SETUP. Remplace le lobby splitté actuel (les deux CTA joueurs disparaissent).

### 3.2 SETUP — écran commun collaboratif (non splitté)

Trois champs + un clavier partagé :

- **Fondateur 1** (bordure bleue `--p1`), **Fondateur 2** (bordure orange
  `--p2`), **Nom de la startup** (or `--gold`). Taper un champ le sélectionne.
- **Mini-clavier AZERTY custom** dessiné dans la DA : majuscules uniquement,
  touches A-Z, tiret, espace, ⌫, OK. Pas de clavier système Android
  (imprévisible en kiosque, hors DA). La touche OK passe au champ suivant.
  Champ sélectionné par défaut à l'arrivée : Fondateur 1.
- Contraintes : 12 caractères max par champ, caractères autorisés A-Z,
  espace, tiret. Pas d'accents.
- Champs vides = défauts (« FONDATEUR 1 », « FONDATEUR 2 », « VOTRE BOÎTE ») :
  l'écran n'est jamais bloquant pour la file d'attente.
- Bouton « C'EST PARTI » (toujours actif) → split + onboarding.

### 3.3 ONBOARDING — splitté, 5 étapes par joueur

Chaque demi-écran affiche une carte par étape avec points de progression
(●○○○○), textes courts dans la DA, sprites existants. Chaque joueur avance
seul ; l'associé peut être à une étape différente.

| # | Titre | Contenu (wording final dans copy.yaml) | Validation |
|---|---|---|---|
| 1 | TON COMPTE COURANT | Chaque associé a un compte courant (vous démarrez avec 10 000 €, la moitié chacun). Les charges (loyer, salaires…) le font fondre en continu. | SUIVANT |
| 2 | GAGNE DE L'ARGENT | Ouvre ton courrier et décroche des contrats. Chaque contrat rapporte un pourcentage de ton compte courant : ×1,5 puis ×2, ×3… Plus ton compte est rempli, plus chaque contrat rapporte gros. | **Démo interactive** : une enveloppe kraft pulse, le joueur l'ouvre réellement (animation du jeu, carte CONTRAT SIGNÉ ! ×1,5, gain fictif animé). C'est ce geste qui valide l'étape. |
| 3 | MÉFIE-TOI | URSSAF : ton compte courant est divisé par 2. FAILLITE : compte courant à zéro (ton associé pourra te réanimer). MYSTÈRE : une surprise. À tout moment, tape STOP : ton compte est figé jusqu'à la fin du trimestre. | SUIVANT |
| 4 | À LA FIN DE CHAQUE TRIMESTRE, CHOISIS | ÉPARGNER → à l'abri sur le compte épargne commun, +10 % par trimestre. INVESTIR → +15 % sur tes contrats, valable uniquement au prochain trimestre. | SUIVANT |
| 5 | LA VALORISATION | La valorisation de votre startup = ton compte courant + celui de ton associé + votre compte épargne. Tout compte. Le but : finir l'année avec la meilleure valorisation, à deux. | **PRÊT À JOUER** |

- La formule de l'étape 5 est exactement `teamScore()` de l'engine
  (`bank + treasury0 + treasury1`).
- **« Passer le tutoriel »** : lien discret en bas de chaque étape. Le joueur
  qui le tape est immédiatement marqué prêt.
- Joueur prêt (par étape 5 ou par skip) : « ✓ Prêt ! On attend {associé}… ».
  Quand les deux sont prêts → countdown T1.
- L'enveloppe démo de l'étape 2 est purement visuelle : aucun appel engine,
  aucun impact sur les signaux mesurés.

### 3.4 Nom de la startup dans le jeu

- Colonne centrale : remplace le post-it « à deux, montez votre boîte »
  pendant les manches.
- Game over : « {STARTUP} A TENU L'ANNÉE » / « {STARTUP} A COULÉ ».
- Log JSON : ajouté au `game_start` (champ `startupName`) — **seul changement
  engine du chantier**, paramètre optionnel du constructeur ou setter avant
  `startGame`.

## 4. Architecture technique

- L'engine ne change pas de machine à états : tout le pré-jeu vit dans sa
  phase `LOBBY`. `main.ts` remplace `rulesOpen` par un état UI :
  `screen: 'attract' | 'setup' | 'onboarding'`, plus par joueur
  `onboardingStep: 1..5 | 'ready'`, champ de saisie actif et valeurs saisies.
  Tout entre dans `signature()` pour le rendu réactif existant.
- Écrans = fonctions de rendu comme aujourd'hui (`renderAttract`,
  `renderSetup`, `renderOnboarding(p)`), interactions via `data-action`
  (`setup-focus`, `key`, `setup-go`, `onb-next`, `onb-demo-open`, `onb-skip`,
  `onb-ready`).
- ATTRACT et SETUP se rendent dans l'`overlay` plein écran existant (comme le
  countdown), l'onboarding dans les demi-écrans.
- `copy.yaml` : nouvelles sections `attract`, `setup`, `onboarding`
  (5 étapes) ; la section `rules` disparaît ; renommage §2 appliqué aux
  textes existants. `copy.ts` suit (pont typé).
- Aucun nouvel asset à générer : enveloppe kraft, tampon, explosion, enveloppe
  mystère, safe existants suffisent.

## 5. Validation

- Tests unitaires engine : inchangés (38) + un test sur `startupName` dans le
  log si ajouté côté engine.
- Parcours Playwright complet : ATTRACT → SETUP (saisie « LÉA » / « SAM » /
  « PIXELCORP » au clavier custom) → onboarding des deux joueurs (dont démo
  enveloppe et skip côté J2) → countdown → vérifier HUD « COMPTE COURANT »,
  colonne « COMPTE ÉPARGNE » + nom de startup, panneau « ÉPARGNER ».
- Captures d'écran de chaque nouvel écran pour relecture par William.

## 6. Hors périmètre (assumé)

- Pas de filtre de gros mots sur les saisies (contexte stand animé, saisie
  courte).
- Pas d'accents dans les pseudos.
- Pas de mémorisation des noms entre sessions.
- Le mode « attract loop » animé (vidéo/démo qui tourne) n'est pas dans ce
  chantier — l'ATTRACT est un écran statique soigné.
