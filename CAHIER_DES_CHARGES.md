# Cahier des charges — Jeu entrepreneurial Vocaneo (POC v2)

> **Nom de travail (NON VALIDÉ, à décider) : « FONDATEURS ».**
> Jeu d'animation de stand pour **Vocaneo** au Delta Festival (Marseille).
> Deux joueurs = **deux cofondateurs**. Écran tactile splitté. En ~90 secondes, la façon de gérer
> une jeune entreprise sous pression **révèle un profil de personnalité + un style d'entrepreneur**,
> sans poser une seule question.

Ce document est la référence unique pour développer le prototype. Il est volontairement explicite sur
les **principes de conception** (§2) : ce sont des contraintes de fond, pas des préférences esthétiques.
Les enfreindre casse la validité du jeu.

---

## 1. Contexte & objectifs

- **Événement** : Delta Festival, plages du Prado, Marseille. ~150 000 festivaliers, 18–30 ans, ambiance festive, extérieur, plein soleil, bruyant. Les gens viennent rarement seuls.
- **Support matériel** : un écran **25" tactile sous Android**, caméra/webcam intégrée. Plein écran, mode kiosque, **écran splitté vertical** (gauche = Joueur 1, droite = Joueur 2).
- **Hiérarchie des objectifs** (à ne pas inverser) :
  1. **Animation** : attirer, faire jouer, créer de l'attroupement. But premier.
  2. **Profilage ludique** : révéler un profil crédible et flatteur → vitrine de ce que fait Vocaneo (l'orientation par les sciences comportementales).
  3. **Bonus** : collecte d'email (proposée, jamais imposée) + partage social du profil.
- **Ce que le jeu N'EST PAS** : ce n'est pas le test d'orientation de Vocaneo (le « Vocagram »). C'est un **teaser**. Le vrai test est renvoyé par email/QR à la fin. Le jeu ne prétend jamais le remplacer.

---

## 2. Principes de conception NON-NÉGOCIABLES

Issus de la littérature sur le *game-based assessment* (Pymetrics, Arctic Shores ; tâches validées BART, public-goods game, trust game ; avertissement de Wu et al. 2022). **À ne pas « optimiser » ni contourner.**

1. **On mesure des CHOIX, jamais de la performance / du skill.** Le profil se calcule sur des **décisions** (combien je pousse, j'encaisse ou je continue, je garde ou je partage, je vais vers l'inconnu ou le connu), **jamais** sur de l'adresse, de la vitesse de tap, de la précision moteur ou de l'aptitude cognitive. Un « bon gamer » ne doit pas obtenir un meilleur profil.
   - Corollaire : **aucun mécanisme dont l'issue dépend de la rapidité de tap.** (D'où l'absence de « première enveloppe gratuite à attraper vite », idée explicitement rejetée.)
   - La **vitesse de décision** (latence entre l'affichage d'un choix et le tap) EST un signal autorisé et utile (impulsivité vs délibération = personnalité). La vitesse d'**exécution** d'un geste, non.
2. **Animation d'abord.** En cas d'arbitrage « mieux mesurer » vs « plus fun / fluide / accueillant », on choisit le fun. On ne rançonne jamais le joueur (pas d'email obligatoire pour voir son profil).
3. **Le profil se fige sur une partie de référence** (voir §8).
4. **Le mode 2 joueurs est structurel.** Coopération (A) et initiative (E) ne sont mesurables qu'à deux → le jeu est conçu pour deux cofondateurs.
5. **Honnêteté épistémique + non-couperet.** Le mapping décisions → personnalité (§10) est une **hypothèse à calibrer**, pas une vérité. Le reveal est **ludique, flatteur, et ne ferme jamais de porte** : on affiche toujours un **style** d'entrepreneur positif, **jamais** un verdict « tu n'es pas fait pour ça ». Le vrai profil est renvoyé au Vocagram.

---

## 3. Univers & Direction Artistique

### 3.1 Le pitch narratif
Deux amis viennent de **monter une boîte ensemble** (cofondateurs). Ils démarrent avec un **capital de 10 000 €** qui **fond tout seul** sous le poids des **charges fixes** : si on ne génère rien, l'entreprise meurt. Pour survivre et grandir, il faut **ouvrir les enveloppes** qui arrivent (contrats, courriers) — mais toutes ne sont pas bonnes. À la fin : quel entrepreneur es-tu, et quelle équipe formez-vous ?

Cet univers n'est **pas un habillage plaqué** : il rend Vocaneo légitime (l'entrepreneuriat parle de projet de vie, de tempérament, d'orientation) et il crée un **tunnel narratif parfait vers le produit** (« voilà ton tempérament d'entrepreneur en 90 s ; ton vrai profil d'orientation complet → par mail »).

### 3.2 Mapping narratif (chaque mécanique a un sens métier)
| Mécanique de jeu | Habillage entrepreneurial |
|---|---|
| Compteur qui fond | **Trésorerie** grignotée par les **charges fixes** (loyer, salaires, abonnements) |
| Ouvrir une enveloppe | Relever le courrier / répondre à une sollicitation / prospecter |
| **Contrat** (×1,5) | **Encaissement** d'un client — la bonne nouvelle de base |
| **URSSAF** (×0,5) | **Rappel de charges** : ça pique, tu perds la moitié, mais tu survis |
| **Faillite** (→ 0, éliminé) | **Coup dur fatal** (gros litige, contrôle qui tourne mal, client qui coule) |
| **Mystère** (« ? », gain variable) | **Opportunité inconnue** : un pari sur un marché/deal jamais vu |
| STOP | Temporiser, arrêter les frais, sécuriser sa position |
| Banque (cagnotte commune) | **Trésorerie mise à l'abri** / réserve de l'entreprise |
| Donner au cofondateur | **Renflouer son associé** (apport en compte courant) |
| Réanimation | **Sauver la boîte de l'associé** de la faillite |
| 3 manches de plus en plus dures | La boîte **grandit** : charges plus lourdes, trésorerie qui brûle plus vite |
| Score individuel vs score d'équipe | **Ta part perso** vs la **valorisation de la boîte commune** |
| Reveal | Ton **style de fondateur** + la compatibilité du duo |

Le point dur (la fonte) est ici **littéral** : c'est le cash qui brûle. Rien à expliquer.

### 3.3 Ambiance visuelle & sonore
- Registre **start-up moderne**, énergique et complice — pas corporate ennuyeux, pas cynique. Ton motivant, un brin adrénaline.
- Le **capital en €** est l'élément central, gros, qui descend visiblement (sensation d'urgence sans dépendre de la lecture).
- Les **enveloppes** = la grille de jeu. La **Mystère** est visuellement distincte (« ? ») et attirante, **sans aucune explication**.
- Feedback : Contrat = encaissement (billet, « ka-ching ») ; URSSAF = coup dur sonore + tampon ; Faillite = explosion/« GAME OVER » nette ; fonte = compteur qui fond.
- Un **coffre / dashboard commun** au centre pour la banque et la **valorisation de l'équipe** (les scores en € se lisent comme des valorisations de boîte — bonus thématique fort pour le leaderboard : « la boîte la plus valorisée du jour »).
- Direction artistique détaillée : à cadrer au build (voir la skill *frontend-design*). Lisibilité **à 2 mètres**, gros éléments tactiles, fort contraste (plein soleil).

### 3.4 Le reveal : « Quel entrepreneur es-tu ? » (style, jamais verdict)
- Le résultat affiché est **toujours un style de fondateur positif** (ex. le Bâtisseur prudent, le Fonceur, l'Associé-pilier, l'Explorateur, le Stratège…), dérivé du profil OCEAN et **mappé sur un des 20 archétypes Vocaneo** (réutiliser les archétypes existants, re-narrés en rôles d'entreprise — contenus fournis par Vocaneo).
- **Règle non-couperet** : jamais de score binaire « fait / pas fait pour entreprendre », jamais de porte fermée. Tout le monde a *un* style. L'accroche marketing « quel entrepreneur es-tu ? » est permise ; le **résultat** est un style, pas un jugement.

---

## 4. Résumé du concept (boucle de jeu)

Chaque cofondateur a une **trésorerie** (compteur en €) qui est à la fois son **score** et son **carburant de survie**.
Dès qu'une manche démarre, elle **fond** sous les charges (de plus en plus vite chaque manche).
Pour ne pas mourir, il faut **ouvrir des enveloppes** : un **Contrat** multiplie la trésorerie, une **URSSAF** en coûte la moitié (mais on survit), une **Faillite** met à **zéro → élimination**, une **Mystère** cache une surprise (gain variable, parfois mauvaise).
Rester passif = mourir (les charges t'achèvent). Trop pousser = risquer la Faillite. Le bon dosage, c'est le profil.
En fin de manche : **sécuriser** en banque et/ou **renflouer/réanimer** son associé.
À la fin (1 à 3 parties, au choix du duo) : **reveal** du profil OCEAN + style de fondateur + compatibilité + valorisation → leaderboard/lot.

---

## 5. Règles complètes

### 5.1 Mise en place
- **2 joueurs (cofondateurs)**, écran splitté vertical, symétrie totale (mêmes règles, mêmes contrôles).
- Chaque joueur possède :
  - une **trésorerie individuelle** (€ vivants, à risque, qui fond) — démarre à `STARTING_CAPITAL` (10 000 €) en manche 1 ;
  - son **score individuel** (→ classement individuel / « MVP », l'ego) ;
  - un affichage **discret** des € **qu'il a personnellement contribués à la banque** (secondaire, mais consultable).
- Le duo partage une **banque commune** : € permanents, à l'abri de la fonte et des coups durs.
- **Grille par joueur** : `3×4 = 12 enveloppes`, dont un type et des pièges répartis aléatoirement (§5.4).

### 5.2 Les deux scores (affichés en permanence)
- **Score individuel** d'un joueur = ce qu'il a personnellement sécurisé (sa part de banque) + sa trésorerie vivante → **classement individuel** (gloire, pas de lot).
- **Score d'équipe** = banque commune + les deux trésoreries vivantes → **classement d'équipe** = **le lot** (et se lit comme la **valorisation de la boîte**).
- Les deux **tirent en sens opposés** (garder pour soi fait briller ; mettre en commun fait gagner l'équipe). **Ce dilemme est le cœur de la mesure de coopération — ne pas l'aplatir.**

### 5.3 La fonte (charges fixes / urgence)
- Dès qu'une manche démarre, la trésorerie de chaque joueur **actif** décroît de `MELT_PER_SECOND[manche]` € par seconde : **300 / 600 / 900 €/s** (manches 1/2/3).
- La fonte est **visible** (le compteur qui descend). Si la trésorerie atteint **0 → élimination** (§5.6).
- Quand un joueur **stoppe** (5.4), sa fonte **gèle** jusqu'à la fin de la manche.

### 5.4 Ouvrir une enveloppe (le pari) — 4 types de cartes
- Ouvrir une enveloppe = **taper une enveloppe** (un seul geste, pas d'adresse). Cela engage une **mise = la moitié de la trésorerie courante**.
- **4 types**, répartis aléatoirement dans les 12 (voir comptes en §6) :
  - **Contrat** (carte de base) → la mise est doublée → **trésorerie ×1,5** (`CONTRAT_MULT`).
  - **URSSAF** → **trésorerie ×0,5** (`URSSAF_MULT`) : tu perds ta mise (la moitié), **mais tu survis**.
  - **Faillite** → **trésorerie = 0 → élimination** pour la manche (réanimable, §5.6).
  - **Mystère** (« ? », visuellement distinct, **aucune explication**) → gain **variable tiré au hasard**, de **moyenne ×1,5** (même espérance qu'un Contrat), avec une **petite** probabilité de mauvaise surprise (URSSAF/Faillite), calibrée pour rester **proche du risque d'une carte normale** (sinon on transforme la curiosité en prise de risque et on pollue la mesure d'Ouverture). Distribution en config (`MYSTERY_OUTCOMES`).
- Les enveloppes se **vident sans remise** : à chaque ouverture, il reste moins d'enveloppes et autant de pièges → la **probabilité de coup dur monte**. (Pas de première enveloppe protégée : la 1ʳᵉ est déjà un vrai pari, simplement **favorable** — 1 seule Faillite sur 12 → ~92 % safe au 1ᵉʳ coup.)
- **Après chaque enveloppe non-fatale** (Contrat, URSSAF, ou Mystère survivable), le joueur choisit :
  - **STOP** → fin de sa manche, fonte gelée, trésorerie conservée ; ou
  - **CONTINUER** → ouvrir une autre enveloppe (mise et risque plus élevés).
- **Point de mesure clé (résilience)** : après une **URSSAF** (ou une Mystère qui tourne mal mais non fatale), le joueur est en-dessous de sa position et doit choisir **couper ses pertes (STOP)** ou **chasser (CONTINUER pour se refaire)**. Ce choix est un **signal fort de Névrosisme/résilience** (§9/§10). Il n'ajoute **aucun bouton** : c'est le même choix STOP/CONTINUER que d'habitude.
- Si toutes les enveloppes safe sont épuisées → **STOP forcé**.

### 5.5 Fin de manche — 3 actions
- **Le panneau n'apparaît QUE quand les DEUX joueurs ont terminé la manche** (chacun ayant stoppé **ou** été éliminé). Un joueur qui a stoppé pendant que l'autre joue **attend** — aucune action à faire.
- Une fois les deux terminés, chaque joueur **vivant** voit **3 boutons** :
  1. **Prêt** (passer à la manche suivante).
  2. **Renflouer [pseudo]** : montant ajustable, **annulable/recommençable**. Transfert **1:1** de ma trésorerie vers celle de mon associé — **y compris pour réanimer** un associé à 0 (§5.6).
  3. **Mettre en banque** : montant ajustable, **annulable/recommençable**. Transfert de ma trésorerie vers la **banque commune** (sécurisé).
- Un joueur **éliminé** (à 0) ne voit que **Prêt** (il peut être réanimé par le don de l'autre).
- Ce que je banque et ce que je donne est **déduit de ma trésorerie** ; **le reste seul se reporte** (§5.7).
- La manche suivante démarre quand **les deux** ont tapé **Prêt**. **Pas de timeout d'auto-prêt.** (Le retour à l'écran d'attente n'est déclenché que par l'inactivité totale de session — `SESSION_IDLE_TIMEOUT_SECONDS`.)

### 5.6 Élimination & réanimation
- Trésorerie à **0** (Faillite **ou** fonte) → **éliminé pour le reste de la MANCHE**. Devient **spectateur** de son associé jusqu'à ce que celui-ci termine la manche.
- **Renflouement / réanimation** : en fin de manche, un joueur vivant peut **donner des €** à son associé, **y compris s'il est à 0 → il le réanime** (il repart la manche suivante avec ce qu'il a reçu, moins la fonte). Le don couvre donc deux cas : renflouer un associé bas **et** ressusciter un associé en faillite.
  - Conception : réanimer un associé mort est l'acte de coopération **le plus coûteux** du jeu (on sacrifie ses € et son score individuel) → **signal fort d'agréabilité** (§10), et ça réduit le temps « spectateur ».
- Un associé non réanimé reste à 0 : il ne joue pas la manche suivante mais **peut encore être réanimé à une fin de manche ultérieure** tant que la partie n'est pas finie.
- Si **les deux** sont à 0 **en même temps** (personne ne peut réanimer) → **fin anticipée de la partie**.

### 5.7 Report entre manches
- Trésorerie d'entrée de la manche N+1 = (trésorerie de fin de manche N) − (banqué) − (donné) + (reçu). **Pas de réinitialisation à 10 000 €** entre les manches (sauf nouvelle partie).
- La banque commune est **cumulative** sur toute la partie.

### 5.8 Fin de partie & rejeu
- Une partie = **3 manches**.
- À la fin de chaque partie (ou double élimination simultanée) : **« Rejouer pour une meilleure valorisation »** ou **« Voir notre profil »**.
- **Maximum 3 parties** par session. À la 3ᵉ, le choix disparaît → reveal direct.
- **Le profil se calcule sur une partie de référence** (partie 1 par défaut, avec repli — §8). Les autres parties ne comptent que pour la **meilleure valorisation** (→ classements/lot).

---

## 6. Paramètres de configuration (TOUT modifiable)

Objet de config unique, éditable sans toucher la logique. Valeurs par défaut = **composition F**, validée par simulation Monte-Carlo.

```json
{
  "STARTING_CAPITAL": 10000,
  "ROUND_SECONDS": 30,
  "ROUNDS": 3,
  "MELT_PER_SECOND": [300, 600, 900],
  "GRID_ROWS": 3,
  "GRID_COLS": 4,
  "ENVELOPES": 12,

  "CONTRAT_MULT": 1.5,
  "URSSAF_MULT": 0.5,

  "FAILLITE_PER_ROUND": [1, 1, 1],
  "URSSAF_PER_ROUND":   [1, 2, 2],
  "MYSTERY_PER_ROUND":  [1, 1, 1],
  "CONTRAT_PER_ROUND":  [9, 8, 8],   // dérivé = ENVELOPES - faillite - urssaf - mystery

  "MYSTERY_OUTCOMES": {              // moyenne globale ~1.5 ; risque catastrophique proche d'une carte normale
    "faillite_p": 0.08,              // proba que le "?" soit une Faillite
    "urssaf_p":   0.12,              // proba que le "?" soit une URSSAF
    "gains":      [1.4, 1.6, 1.8, 2.0, 2.2]  // sinon, gain tiré ici (moyenne 1.8)
  },

  "URSSAF_ALLOWS_CONTINUE": true,    // après URSSAF: choix STOP (couper pertes)/CONTINUER (chasser) = signal N
  "FIRST_ENVELOPE_SAFE": false,      // règle rejetée, garder false (sinon on réintroduit du skill)

  "MAX_GAMES_PER_SESSION": 3,
  "PROFILE_FROM_GAME": 1,            // partie de référence par défaut (repli en §8)
  "PROFILE_MIN_ROUNDS": 2,           // partie "éligible profil" si elle atteint >= cette manche
  "PROFILE_MIN_DECISIONS": 4,        // ...et si le joueur y a pris >= ce nb de décisions

  "SESSION_IDLE_TIMEOUT_SECONDS": 45,
  "GIVE_MULTIPLIER": 1.0
}
```

**Comportement cible attendu (validé en simulation, N=60 000) :**
- Survie sur 3 manches par style de joueur : prudent ≈ **68 %**, équilibré ≈ 42 %, offensif ≈ 21 %, casse-cou ≈ 8 %. Séparation nette et monotone.
- EV du 1ᵉʳ open par manche ≈ **1,29 / 1,21 / 1,21** (favorable → le jeu est gagnant).
- **96–98 % des morts sont des Faillites** (événement dramatique lisible), ~2–6 % la fonte → pas de « mort lente » frustrante.
- Scores en € (l'équipe monte jusqu'à ~140 000 € = « valorisation »). Chiffres stables (±0,2 %).

---

## 7. Machine à états

```
ATTRACT (boucle d'attraction, visible de loin)
   └─(2 joueurs tapent "Monter la boîte")→ ONBOARDING
ONBOARDING
   - pseudo J1 / J2 (clavier tactile), court
   - (optionnel, config) photo caméra pour la carte de reveal
   - mini-tuto 1 phrase : "Ta trésorerie fond. Ouvre des enveloppes pour la faire grossir. Attention aux coups durs."
   └─→ ROUND (manche 1)
ROUND (x3)
   - COUNTDOWN 3-2-1
   - ACTIVE : fonte en cours ; chaque joueur ouvre des enveloppes / STOP, indépendamment
       • élimination (Faillite/fonte) → SPECTATEUR jusqu'à ce que l'autre finisse la manche
   - END_OF_ROUND : le panneau n'apparaît QUE quand les DEUX ont fini
       • joueur vivant : Prêt / Renflouer (peut réanimer un 0) / Banquer
       • joueur éliminé : seulement Prêt (réanimable)
   - attendre "Prêt" des deux (pas de timeout d'auto-prêt) → manche suivante
   └─(après manche 3 OU double élimination simultanée)→ POST_GAME
POST_GAME
   - valorisation de la partie + meilleure valorisation de la session
   - si games < MAX : [Rejouer] / [Voir notre profil] ; sinon → REVEAL
REVEAL
   - profil OCEAN de chaque cofondateur (partie de référence) — ludique, flatteur, non-couperet
   - style de fondateur (mappé sur un archétype Vocaneo) + compatibilité du duo
   - valorisation d'équipe + rang du jour
   └─→ SHARE_AND_CAPTURE
SHARE_AND_CAPTURE
   - QR : profil partageable + lien vers le vrai Vocagram
   - email opt-in NON bloquant + écran de consentement RGPD
   └─→ ATTRACT (ou timeout → ATTRACT)
```
Gérer : abandon (idle → reset ATTRACT), un seul joueur "Prêt" (attendre l'autre), crash → reset ATTRACT.

---

## 8. Profil : partie de référence (partie 1 par défaut, avec repli)

- Toutes les décisions sont **loggées à chaque partie** ; le profil affiché se calcule sur **une seule partie de référence**.
- **Sélection** :
  1. Par défaut : **partie 1** (réaction à l'instinct = signal le plus authentique ; parties 2-3 = stratégie apprise, cf. Wu 2022).
  2. **Repli** si la partie 1 n'a pas assez de matière (ex. les deux morts en manche 1, ou partie trop courte). Une partie est **« éligible profil »** si elle atteint `PROFILE_MIN_ROUNDS` (2) **et** que le joueur y a pris ≥ `PROFILE_MIN_DECISIONS` (4) décisions. On prend alors la **première partie éligible suivante** ; sinon la **plus complète** disponible.
- **La même partie de référence sert aux DEUX joueurs** (le profil et surtout la compatibilité doivent se lire dans un contexte commun). Si un joueur a peu joué cette partie-là, on calcule quand même dessus, avec une confiance interne plus basse (non affichée en v1).
- Le **reveal n'apparaît qu'en fin de session** → le joueur ne voit jamais son profil « bouger ».
- Signal O **complémentaire** (loggé, pas affiché) : l'écart de comportement entre parties = proxy d'agilité d'apprentissage (s'ajoute au signal principal d'Ouverture, §9/§10).

---

## 9. Données comportementales à capturer

Timestamps **haute résolution (ms)** sur chaque événement, par joueur / manche / partie.

### 9.1 Événements bruts
- Ouverture de manche, trésorerie d'entrée, timestamps.
- Chaque **ouverture d'enveloppe** : index, **type (Contrat / URSSAF / Faillite / Mystère)**, si une **Mystère « ? » était disponible et non choisie** à cet instant, trésorerie avant, résultat, multiplicateur obtenu, trésorerie après, **latence de décision** (depuis que le choix STOP/CONTINUER était offert).
- **Choix après un revers (URSSAF ou Mystère non-fatale)** : STOP (couper ses pertes) ou CONTINUER (chasser) — **signal de résilience**.
- **STOP** : timestamp, nb d'enveloppes ouvertes, trésorerie au stop.
- **Élimination** : cause (Faillite / fonte), manche, timestamp.
- **Fin de manche** : montant banqué, montant donné/réanimation, **ordre** des deux joueurs (qui agit en premier), annulations.
- **Prêt** : timestamps des deux. Résultats de partie : scores individuels, score équipe, survie.

### 9.2 Métriques dérivées (par joueur, sur la partie de référence)
- `risk_push` : nb moyen d'enveloppes ouvertes / multiplicateur atteint avant STOP.
- `decision_latency` / `latency_variance` : rapidité et régularité des décisions.
- `bet_consistency` : régularité du comportement entre manches.
- `pressure_delta` : altération du comportement en manche 3 (fonte forte) vs manche 1.
- `loss_reaction` : après une URSSAF, tendance à **chasser** (rouvrir) vs **couper ses pertes** (STOP) → **résilience** (cœur du signal N).
- `bank_ratio` : part de trésorerie banquée (planification/sécurisation).
- `give_ratio` : part donnée à l'associé (coopération) — **surtout** en sauvetage/réanimation.
- `coop_initiative` : donne/banque en premier vs suit le partenaire.
- `mvp_vs_team` : arbitrage révélé score individuel vs score d'équipe.
- `novelty_ratio` : propension à choisir la **Mystère « ? »** quand une enveloppe normale était disponible → **Ouverture**. Lu surtout au 1ᵉʳ open de chaque manche (les 12 enveloppes, dont le « ? », toutes disponibles ; tout le monde ouvre au moins une enveloppe → ≥1 point O/manche, même pour les prudents).

---

## 10. Mapping → OCEAN + style de fondateur (modèle initial, à calibrer)

> **Avertissement** : pondérations = **hypothèses de départ**, **configurables**, à calibrer plus tard contre de vraies données (BFI-2 / Vocagram). Reveal ludique + non-couperet.

### 10.1 Ancrage
| Trait | Métriques principales | Sens |
|---|---|---|
| **E** (extraversion / stimulation, initiative) | `risk_push` (+), `coop_initiative` (+) | pousse loin, prend l'initiative |
| **C** (conscienciosité / contrôle, planification) | `decision_latency` (+ délibération), `latency_variance` (−), `bet_consistency` (+), `bank_ratio` (+) | régulier, réfléchi, sécurise |
| **A** (agréabilité / coopération) | `give_ratio` (+), sauvetage/réanimation (+), `mvp_vs_team` (côté équipe +) | sacrifie son ego pour l'équipe |
| **N** (névrosisme / réactivité au stress) | `loss_reaction` (chasing +), `pressure_delta` (instabilité +) | chasse / craque après un revers |
| **O** (ouverture / curiosité) | `novelty_ratio` (+) — choix du « ? » à espérance et risque égaux | va vers l'inconnu plutôt que le connu |

### 10.2 Normalisation
- Scoring **relatif à la population du jour** (pas absolu) : moyenne/écart-type glissants par métrique → **z-score** → percentile.
- **Démarrage à froid** : amorcer avec des priors de simulation (`COLD_START_PRIORS`) ou faire des N premiers joueurs la base.
- Garantit la **répartition** des profils et rend la **compatibilité** du duo significative.

### 10.3 Vers le reveal
- Combiner les métriques normalisées en 5 scores OCEAN (**modèle linéaire pondéré**, poids en config).
- Mapper le vecteur OCEAN → **un des 20 archétypes Vocaneo**, re-narré en **style de fondateur** (contenus fournis par Vocaneo ; placeholders + structure à prévoir). **Toujours positif, jamais de verdict** (§2.5).
- **Compatibilité du duo (cofondateurs)** : similarité des vecteurs (« profils jumeaux ») vs complémentarité (« opposés qui se complètent »), + meneur/soutien (`coop_initiative`), + prudent/joueur (`risk_push`). Prévoir 4–6 verdicts pré-écrits, choisis selon la distance entre vecteurs.

---

## 11. Interface & UX

Lisible **à 2 mètres**, gros éléments tactiles, fort contraste (plein soleil), **branding Vocaneo**, ton start-up complice.

- **ATTRACT** : animation qui accroche de loin (trésorerie qui grimpe, enveloppes, coup dur), CTA « À DEUX, MONTEZ VOTRE BOÎTE ».
- **HUD de manche (permanent)** des deux côtés : pseudo, **trésorerie** (bien visible, qui fond), **score individuel** + **score d'équipe (valorisation)** en continu, **contribution banque** (discrète), **timer/fonte**, la **grille 3×4 d'enveloppes** (dont une **« ? »** distincte, sans explication), bouton **STOP** proéminent après une enveloppe safe.
- **Feedback** : Contrat = encaissement ; URSSAF = coup dur + tampon ; Faillite = explosion « GAME OVER » ; fonte = trésorerie qui descend.
- **Panneau fin de manche** : n'apparaît que quand **les deux ont fini**. Vivant = Prêt / Renflouer (+ sélecteur + annuler) / Banquer (+ sélecteur + annuler) ; éliminé = seulement Prêt. Le renflouement **peut réanimer** un 0. Effet sur les scores en temps réel.
- **État spectateur** (éliminé) : sa moitié montre « EN FAILLITE », il voit jouer son associé (garde la tension), puis peut être réanimé.
- **REVEAL** : carte par cofondateur (style + traits en version fun, photo optionnelle), **compatibilité** du duo, **valorisation** + rang du jour. Pensé **partageable** (format vertical type story).
- **SHARE & CAPTURE** : **QR** (carte + lien Vocagram), email **opt-in non bloquant**, écran **consentement RGPD**.
- **Leaderboards** : équipe (valorisation → lot) et individuel (gloire, nom affiché), consultables depuis ATTRACT.

---

## 12. Mode simulation / tuning (obligatoire)

- Harnais **headless** rejouant N parties avec des **profils archétypaux** (prudent / équilibré / offensif / casse-cou, définis par un seuil de confort **+ une probabilité de couper ses pertes après une URSSAF**), utilisant **exactement la même logique** que le jeu (pas de réimplémentation divergente).
- Sorties : par style → **survie** (par manche + globale), **causes de mort** (Faillite/fonte), distribution des **valorisations** (médiane, moyenne, p90), EV du 1ᵉʳ open, stabilité.
- Objectif : **re-régler les paramètres §6 après le POC**, sur les vraies mécaniques, avant l'événement.
- Un simulateur Python de référence existe (`sim_entrepreneur_F.py`) et encode la composition F validée ; s'en servir comme **oracle** pour vérifier que l'implémentation reproduit les comportements de §6.

---

## 13. Persistance & contraintes techniques

- **OFFLINE-FIRST impératif** : wifi de festival non fiable → le jeu fonctionne **100 % hors-ligne**. Logique et stockage **locaux** ; synchro/export **différés**.
- **Stockage local** : sessions & logs comportementaux (analyse/calibration), leaderboards du jour, captures email (avec **flag de consentement**, rattachées à la session). **Export** (CSV/JSON) récupérable en fin de journée.
- **Mode kiosque** plein écran, empêcher la sortie accidentelle, réveil écran, **multitouch indépendant et fiable** des deux moitiés (les deux joueurs tapent simultanément).
- **Caméra** : photo optionnelle du reveal ; dégrader proprement si refus/erreur.
- **Robustesse** : reset propre entre sessions, pas de fuite mémoire sur une journée continue.
- **Stack** : libre (à adapter à l'équipe). Une **web-app en mode kiosque** est pragmatique (itération rapide, débogable, multitouch et caméra natifs) avec stockage local (ex. IndexedDB) et synchro différée — **suggestion**, pas une obligation ; l'important est de respecter les contraintes ci-dessus.

---

## 14. RGPD / conformité

- **Consentement** avant toute collecte d'email : finalité (recevoir le profil complet + infos Vocaneo), responsable de traitement, durée de conservation, droit de retrait.
- **Opt-in newsletter distinct** du simple envoi du profil.
- Public 18–30 mais **mineurs possibles** → mention/gestion d'âge minimale.
- Logs comportementaux **dissociables** de l'email (pseudonymisation) tant que le consentement n'est pas donné.
- Jamais d'email/donnée perso dans des paramètres d'URL.

---

## 15. Critères d'acceptation (Definition of Done — POC)

1. Une partie complète (3 manches) se joue de bout en bout, à deux, en écran splitté, multitouch indépendant.
2. Fonte, ouverture d'enveloppes avec **les 4 types** (Contrat ×1,5 / URSSAF ×0,5 / Faillite→0→élimination / Mystère variable), STOP, report de trésorerie : conformes à §5.
3. Fin de manche : panneau **seulement quand les deux ont fini** ; Prêt / Renflouer / Banquer fonctionnels, ajustables, annulables, déduits de la trésorerie ; **pas de timeout d'auto-prêt**.
4. Deux scores (individuel + équipe/valorisation) affichés en permanence + **contribution banque discrète** ; deux classements alimentés.
5. Élimination **à la manche** (spectateur) ; le don **renfloue un bas ET réanime un 0** ; double élimination simultanée → fin anticipée.
6. Rejeu limité à 3 ; **profil sur partie de référence (partie 1 + repli)** ; reveal seulement en fin de session ; **style de fondateur non-couperet**.
7. Tous les paramètres §6 dans une config unique modifiable sans toucher la logique.
8. Données comportementales loggées (§9) avec timestamps ms — **dont le choix chasser/couper ses pertes** et **le choix Mystère** ; export local disponible.
9. Reveal : profils OCEAN + style de fondateur + compatibilité + valorisation ; QR de partage + email opt-in non bloquant + écran RGPD.
10. Fonctionne **hors-ligne** ; stockage local persistant ; robuste sur une journée.
11. Harnais de simulation reproduisant les comportements de §6.
12. **Aucun mécanisme ne dépend de la vitesse de tap** (§2.1 vérifié).

---

## 16. Hors périmètre v1

- Le **vrai** Vocagram (juste un lien/QR de renvoi).
- Calibration statistique des poids OCEAN / entraînement ML (v1 = poids config + normalisation relative).
- Synchro multi-bornes / cloud temps réel.
- Contenus définitifs des 20 archétypes / styles de fondateur (fournis par Vocaneo ; structure + placeholders).
- Direction artistique finale poussée (v1 = fonctionnel + branding + habillage entrepreneurial lisible).

---

## 17. Fondations scientifiques (le « pourquoi »)

- **BART** : le pari « je pousse / j'encaisse » = paradigme validé de prise de risque → cœur enveloppes.
- **Public-goods / trust game** : partager vs garder mesure l'agréabilité → banque/renflouement + double classement.
- **Réaction au revers** : survivre à une perte (URSSAF) et observer chasing vs cut-losses = marqueur de stabilité émotionnelle (N).
- **Wu et al. 2022** : les jeux psychométriques risquent de mesurer l'**aptitude** au lieu de la personnalité → obsession « mesurer des choix, pas du skill » (§2.1).
- **Explore vs exploit / novelty-seeking** : préférer l'inconnu à espérance égale = marqueur d'**Ouverture** → l'enveloppe Mystère.
- **Modèle Pymetrics / Arctic Shores** : une suite de **décisions** validées, pas un jeu d'adresse.

---

*Fin du cahier des charges v2.*
