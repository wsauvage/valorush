# Spec — Profil entrepreneurial OCEAN et reveal de fin de session

Date : 2026-07-23. Branche : `v4`. Statut : validé en brainstorming avec William.

Objectif : à la fin de la session, la borne annonce à chaque joueur « tu es
plutôt un profil X » (10 profils d'entrepreneur ancrés OCEAN) plus un verdict
de duo. Référence cahier des charges : §8 (partie de référence), §9 (signaux),
§10 (mapping OCEAN), avenant v3 §9-§12 et §14.

## 1. Périmètre et décisions de cadrage

- **Reveal en fin de session uniquement** (§8) : jamais entre deux parties de
  la même session ; le profil ne « bouge » pas sous les yeux du joueur.
- **10 profils, un par pôle OCEAN** (5 axes × 2). L'affectation se fait par
  l'axe le plus extrême du joueur ; l'axe secondaire nuance le texte.
- **Échelles ancrées par design** (pas de référence statistique) : chaque
  métrique est projetée en 0-1 entre deux ancres comportementales plausibles
  fixées en config. Déterministe, fonctionne dès le premier joueur. La
  simulation ne fournit pas la référence, elle la **valide**.
- **Verdict duo inclus** : 5 verdicts pré-écrits choisis par cascade
  déterministe sur la distance entre les deux vecteurs OCEAN.
- **Architecture : post-traitement pur du GameLog** dans le module partagé
  `game/src/profile/` (aucun import DOM). Le moteur n'est pas modifié — le
  GameLog trace déjà tous les signaux nécessaires (latences, `afterSetback`,
  `mysteryAvailableNotChosen`, `event_choice`, `shop_buy`+bénéficiaire,
  `transfer`+`actionOrder`/`revives`, `bank_yield`, ordre des `ready`).
- `algoVersion` passe de `stub-0` à **`ocean-1`** ; le serveur recalcule les
  profils à l'ingestion via le même module, sans changement de format du log.
- **Hors périmètre** : capture email (§14, chantier dédié), mapping vers les
  20 archétypes Vocaneo (les 10 profils sont des types d'entrepreneur maison ;
  re-mapping possible plus tard grâce à `algoVersion`), adaptation des ancres
  à la population du jour (on y passera si le playtest montre un décalage),
  affichage d'un score de confiance (interne seulement, §8).

## 2. Métriques par axe — calcul, ancres, poids

Chaque axe OCEAN est un score 0-1 (0,5 = comportement moyen), moyenne
pondérée de métriques elles-mêmes projetées en 0-1 entre deux ancres puis
clampées. Toutes les décisions se lisent sur la **partie de référence** (§4).

| Axe | Métrique (poids) | Calcul depuis le GameLog | Ancres 0 → 1 |
|---|---|---|---|
| **O** | `novelty_ratio` (100 %) | Mystères ouvertes / occasions où une Mystère était disponible au choix (`type === 'mystery'` ou `mysteryAvailableNotChosen`) | 0 % → 60 % |
| **C** | `bank_ratio` (35 %) | total banqué / somme des trésoreries disponibles aux panneaux d'allocation | 0 % → 60 % |
| | `latence médiane` (25 %) | médiane des `latencyMs` des `open`/`stop` (délibération) | 800 ms → 5 000 ms |
| | `bet_consistency` (20 %) | écart type du nb d'ouvertures par manche, inversé | σ 3 → 0 |
| | `filet vs bonus` (20 %) | achats boutique : Assurance/Garantie = 1, Rolex/Séminaire = 0, aucun achat = 0,5 ; moyenne sur les 3 panneaux | directe |
| **E** | `assertivité` (50 %) | moyenne des 3 `event_choice` : Négocier = 1, Refuser = 0,5, Accepter = 0 | directe |
| | `risk_push` (35 %) | ouvertures moyennes par manche avant STOP volontaire, **corrigées du bonus Rolex/Séminaire actif** (avenant §10 : le bonus fait atteindre l'objectif plus vite, on redresse) | 2 → 8 |
| | `coop_initiative` (15 %) | part des panneaux d'allocation où le joueur agit en premier (`actionOrder === 1`) | 0 % → 100 % |
| **A** | `give_ratio` (50 %) | voir définition détaillée ci-dessous ; réanimations comptées double | directe (déjà 0-1) |
| | `boutique miroir` (35 %) | parmi ses achats uniquement : Séminaire/Garantie (pour l'associé) = 1, Rolex/Assurance (pour soi) = 0 ; aucun achat → métrique absente | directe |
| | `coop_initiative` (15 %) | même métrique que E, lue comme « prend soin en premier » | 0 % → 100 % |
| **N** | `loss_reaction` (60 %) | parmi les décisions `afterSetback` uniquement : part de CONTINUER (chasser = N+) vs STOP (couper ses pertes) | 0 % → 100 % |
| | `pressure_delta` (25 %) | \|ouvertures moyennes T3-T4 − ouvertures T1\| (l'altération compte dans les deux sens : paniquer ou se figer) | 0 → 4 ouvertures |
| | `latency_variance` (15 %) | coefficient de variation des `latencyMs` (écart type / médiane — tempo erratique = N+) | 0,2 → 1,2 |

### Définition du give_ratio (validée avec William)

La référence n'est pas « tout donner » mais **le don qui rééquilibre le duo** :

- **Occasion de donner** = panneau d'allocation où le joueur est plus riche
  que son associé, avec un écart significatif (> 5 % de son solde, seuil en
  config, pour ne pas compter du bruit). Associé à 0 = occasion extrême
  (réanimation).
- **Référence du panneau** = le don égalisateur, soit écart/2 (moi 2 000, lui
  1 000 → donner 500 nous met à 1 500 chacun).
- give_ratio du panneau = montant donné / référence, **plafonné à 1**.
- Score final = moyenne sur les occasions, les dons qui réaniment comptant
  double. Jamais été le plus riche → métrique absente, poids reporté.

### Règles transverses

1. **Métrique sans occasion** (jamais de Mystère disponible, aucun achat,
   aucun revers...) : elle est absente et son poids se reporte sur les autres
   métriques de l'axe (renormalisation).
2. Tout est **clampé 0-1** après projection sur les ancres.
3. **Ancres, poids et seuils sont de la config** (§6 : tout modifiable). Les
   valeurs ci-dessus sont le point de départ, à ajuster via la simulation.
4. **N sans revers** : aucun `afterSetback` dans la partie → le N repose sur
   les seuls signaux secondaires, il est marqué « faible confiance » et ne
   peut pas devenir axe dominant.

## 3. Affectation du profil et les 10 profils

1. **Extrémité** de chaque axe = |score − 0,5|.
2. **Axe dominant** = extrémité maximale ; pôle = score > 0,5 → « + », sinon
   « − ».
3. Un axe **faible confiance** (N sans revers, ou trop de métriques absentes
   — seuil en config) est exclu de la dominance ; il peut nuancer, jamais
   titrer.
4. **Départage** (égalité ou joueur plat) : ordre de fiabilité C > A > E > O
   > N. Déterministe : même log → même profil.
5. **Axe secondaire** = deuxième extrémité → phrase de nuance du reveal.

| Pôle | Profil | Angle narratif |
|---|---|---|
| O+ | l'Explorateur | va vers l'inconnu, flaire l'opportunité que les autres ne tentent pas |
| O− | l'Artisan | creuse son sillon, préfère maîtriser à fond ce qu'il connaît |
| C+ | l'Architecte | planifie, sécurise, construit pour durer |
| C− | le Sprinteur | improvise vite, saisit l'instant, décide en mouvement |
| E+ | le Négociateur | tient sa position sans se coucher ni casser, prend l'initiative |
| E− | le Stratège discret | avance sans bruit, choisit ses batailles |
| A+ | le Fédérateur | joue collectif, mise sur son associé autant que sur lui-même |
| A− | l'Indépendant | trace sa route, compte d'abord sur ses propres forces |
| N+ | le Combatif | encaisse les coups et repart aussitôt, joue à l'instinct |
| N− | le Roc | imperturbable, garde son cap dans la tempête |

**Contenu par profil dans `copy.yaml`** (jamais de texte en dur, pas
d'emoji, pas de tiret cadratin ; toujours positif, jamais de verdict, §2.5) :
titre, accroche d'une ligne, description de 2-3 phrases ancrée sur le
comportement réel, plus **10 fragments de nuance** (un par pôle) pour l'axe
secondaire.

## 4. Partie de référence (§8)

- La borne conserve les GameLogs de **toutes les parties de la session**
  (tableau côté UI ; moteur et synchro inchangés).
- Sélection : **partie 1 par défaut** ; si non éligible (`PROFILE_MIN_ROUNDS`
  = 2 manches atteintes et `PROFILE_MIN_DECISIONS` = 4 décisions du joueur),
  première partie éligible suivante ; sinon la plus complète.
- La **même partie de référence sert aux deux joueurs** (le duo doit se lire
  dans un contexte commun), même si l'un y a peu joué.

## 5. Verdict duo

Distance = moyenne des écarts absolus entre les deux vecteurs OCEAN (0-1).
Cascade déterministe (seuils en config) :

1. Distance < seuil bas → **Les Jumeaux** (même instinct, même tempo).
2. Distance > seuil haut → **Les Opposés complémentaires** (à deux vous
   couvrez tout le terrain).
3. Sinon, écart d'initiative marqué → **Le Meneur et le Pilier**.
4. Sinon, écart de risk_push marqué → **L'Accélérateur et le Frein**.
5. Sinon → **L'Équipage équilibré**.

Textes (titre + 2 phrases) dans `copy.yaml`. Jamais de gagnant dans le duo.
Pas d'asset dédié en v1 : les deux illustrations de profil habillent l'écran.

## 6. Écran de reveal et flux de session

- Sur l'écran de fin de partie, **« Nouvelle session » devient « Découvrir
  vos profils »** (CTA principal). « Rejouer » reste inchangé (session
  continue, aucun reveal). Quota atteint → le reveal est le seul chemin.
  Personne ne quitte le stand sans le climax.
- Reveal → bouton « Terminer » → retour attract (reset session complet).
- Mise en page **miroir** (comme l'onboarding) : chaque joueur lit son côté —
  illustration du profil, « Prénom, tu es plutôt un profil Explorateur »,
  accroche, description, nuance. Au centre : la carte duo. En petit : mention
  que les profils sont calculés sur la première partie.

## 7. Côté serveur

Aucun changement d'API ni de schéma. Le module `profile/` partagé passe en
`ocean-1` : le serveur calcule les nouveaux profils à l'ingestion dès le
prochain déploiement. Le reveal et la partie de référence restent des
concepts borne/session ; le serveur profile chaque partie individuellement.
Le recalcul des parties déjà en base (`stub-0`) n'est pas requis pour ce
chantier.

## 8. Assets

10 illustrations de profil via le pipeline existant : fal.ai en MCP, méthode
`docs/assets.md`, ancre de style kraft, job rejouable `art/jobs-profils.json`.
Validation visuelle des captures à l'écran (contraste, lisibilité) avant
d'acter.

## 9. Config ajoutée

Nouveau bloc dans la config du jeu (valeurs de départ, calibrées en
simulation) : ancres min/max par métrique, poids par axe, seuil d'écart
significatif du give_ratio (5 %), seuils de la cascade duo, seuil de
faible confiance, ordre de départage. `PROFILE_MIN_ROUNDS` et
`PROFILE_MIN_DECISIONS` existent déjà.

## 10. Validation

1. **Tests unitaires vitest** (module profil, fixtures `botGame.ts`) :
   extraction des métriques, report de poids sur métrique absente, N sans
   revers exclu de la dominance, départage déterministe, plafonds du
   give_ratio, les 5 branches du verdict duo, sélection de la partie de
   référence.
2. **Simulation de calibration** (`npm run sim:profiles`, personas bots sur
   le vrai moteur) : chaque persona ressort sur l'axe attendu (prudent →
   Architecte, casse-cou → côté risque...), les 10 profils sortent répartis
   sur une population mixte (aucun profil mort ni hégémonique), les 5
   verdicts duo sortent. C'est l'outil d'ajustement des ancres/poids/seuils.
3. **E2E navigateur** : partie jouée → « Découvrir vos profils » → écran
   affiché avec deux profils cohérents + verdict duo → retour attract propre.
   Rappel harnais : l'UI s'automatise au `pointerdown`, pas au `click`.
