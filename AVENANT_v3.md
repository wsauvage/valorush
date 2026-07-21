# AVENANT v3 — Évolutions du jeu entrepreneurial Vocaneo

> **Ceci n'est PAS un nouveau cahier des charges.** Le POC existe et tourne. Ce document décrit
> uniquement **ce qui change, ce qui s'ajoute, et les points de vigilance** par rapport à la version
> en place. Tout ce qui n'est pas mentionné ici reste inchangé.
>
> Équilibrage validé par simulation Monte-Carlo (N=50 000). Tous les nouveaux paramètres sont à
> exposer en config, modifiables sans toucher la logique.

---

## 0. Vue d'ensemble des changements

| # | Évolution | Nature | Impact mesure |
|---|---|---|---|
| 1 | **4 manches = 4 trimestres** (au lieu de 3) | modif | + de données |
| 2 | **16 enveloppes (grille 4×4)** au lieu de 12 | modif | survie |
| 3 | **Multiplicateur de gain croissant** au lieu de ×1,5 fixe | **modif majeure** | prise de risque |
| 4 | **Correctif risque croissant** (densité de pièges) — vérifier bug | correctif | équilibrage |
| 5 | **Affichage** : "Nouveau contrat + montant €" et multiplicateur en gros | modif UI | — |
| 6 | **Page de règles** avant de commencer | ajout | — |
| 7 | **Incréments d'input en % du solde** (banque/don) | modif UI | — |
| 8 | **Enveloppe Mystère : événements nommés** prédéfinis | modif | O (inchangé) |
| 9 | **Événements aléatoires de fin de manche** (Accepter/Négocier/Refuser) | **ajout** | **E (assertivité)** |
| 10 | **Boutique d'investissement** (phase d'allocation) | **ajout** | **A + C** |
| 11 | **Rendement bancaire 10 %/trimestre** | ajout | C |
| 12 | **Phase d'allocation unifiée** (événement → banque/don/boutique) | modif UX | — |

---

## 1. Structure : 4 trimestres

- Le jeu passe de 3 à **4 manches**, appelées **trimestres** (T1→T4 = une année d'exercice). Cohérence narrative entrepreneuriale.
- Conséquence : les **événements** (§9) et la **boutique** (§10) ont lieu en **fin de T1, T2, T3** (pas après T4, qui clôt l'exercice) → **3 occurrences** de chaque.

## 2. Grille : 16 enveloppes (4×4)

- La grille passe de 12 (3×4) à **16 enveloppes (4×4)**. Raison : baisser la densité de la Faillite pour retrouver une survie saine sur 4 manches (validé en simulation : prudent ~62 %).
- Vigilance UI : sur une demi-dalle de 25", **16 cibles tactiles** → veiller à ce qu'elles restent confortablement tapables (c'est un arbitrage assumé : survie > confort tactile).
- Répartition par manche : **Faillite 1 / URSSAF selon §6 / Mystère 1 / Contrats = le reste**.

## 3. Multiplicateur de gain CROISSANT (modif majeure)

**Le problème corrigé** : avec un ×1,5 fixe, plus tu ouvres d'enveloppes, plus ton risque monte (moins d'enveloppes, autant de pièges) **mais ta récompense reste identique** → le risk/reward est cassé, pousser n'est jamais plus payant.

**La règle nouvelle** : le multiplicateur d'un Contrat **croît à chaque ouverture dans la manche**, selon une **courbe fixe de valeurs rondes** (indexée sur le rang d'ouverture) :

```
Ouverture n°  :  1     2    3    4    5     6     7    8 ...
Multiplicateur:  ×1,5  ×2   ×3   ×5   ×8    ×12   ×20  ×30 ...
```

- Le multiplicateur s'applique à la **trésorerie courante** sur un Contrat safe (ex. 10 000 → ×1,5 → 15 000 ; ouverture suivante ×2 → 30 000…).
- URSSAF (×0,5) et Faillite (→0) **inchangés**.
- **Affichage** : le multiplicateur **courant** et le **prochain** en **gros** à l'écran :

```
     CONTRAT : ×3
  Prochaine enveloppe : ×5
```

- Le multiplicateur affiché est **rond** (lisibilité prioritaire). Le **montant en euros** qui en résulte n'est pas rond → l'afficher **arrondi au millier** (« +68 000 € »). Le joueur raisonne sur le ×, pas sur les centimes.
- Courbe exacte en config (`MULT_CURVE`), calée par simulation. Ne pas la rendre plus généreuse sans resimuler (sinon pousser devient toujours gagnant → plus de dilemme de risque).

## 4. Correctif : la densité de pièges DOIT croître (vérifier bug)

**À vérifier dans le code existant** : les enveloppes d'une manche doivent se **vider sans remise**. À chaque ouverture, il reste moins d'enveloppes et autant de pièges → la **probabilité de tomber sur un piège monte**. 

⚠️ Si le POC **re-tire une grille neuve à chaque enveloppe** (au lieu de vider la même), alors le risque ne monte pas → bug qui casse tout l'équilibrage. **Corriger si c'est le cas.**

## 5. Affichage d'ouverture

- Sur un Contrat safe : afficher clairement **« Nouveau contrat »** + le **montant en euros gagné** (arrondi au millier) + le nouveau total.
- Multiplicateur courant et prochain en gros (§3).

## 6. Page de règles

- Ajouter un **écran de règles rapide** avant la première partie : les 4 types d'enveloppes (Contrat/URSSAF/Faillite/Mystère), la fonte (charges), le multiplicateur croissant, le but (meilleure valorisation).
- **Skippable** pour ceux qui rejouent (bouton « J'ai compris / Passer »).

## 7. Incréments d'input en % du solde

- Lors du choix d'un montant (mettre en banque, donner à l'associé), l'incrément **ne doit plus être fixe** (500 € actuellement) mais un **% du solde courant** (défaut : **10 %**, `INPUT_INCREMENT_PCT`).
- Raison : avec 150 000 € de solde, des incréments de 500 € = des centaines de taps. En %, toujours ~10 taps pour parcourir la fourchette, quel que soit le niveau.

## 8. Enveloppe Mystère : événements nommés

- Le gain variable du « ? » (moyenne ×1,5, inchangé) est désormais habillé d'un **nom d'événement** affiché au tirage, au lieu d'un multiplicateur nu.
- Liste prédéfinie (valeurs à figer pour que la **moyenne reste ~×1,5** et le risque catastrophique proche d'une carte normale — sinon on pollue la mesure d'Ouverture) :

| Événement mystère | Effet |
|---|---|
| Concours d'innovation remporté | ×2,0 |
| Article de presse viral | ×1,8 |
| Subvention surprise | ×1,7 |
| Bug de facturation | ×1,2 |
| Client mauvais payeur | ×0,5 |
| Prud'hommes perdu | −% (≈ URSSAF) |
| Contrôle URSSAF surprise (rare) | Faillite |

- Distribution exacte en config (`MYSTERY_OUTCOMES`), calée pour moyenne ~1,5.

## 9. Événements aléatoires de fin de trimestre → mesure de l'ASSERTIVITÉ (E)

**Nouveau mécanisme.** À la fin de T1, T2, T3 (3 occurrences), **avant** la phase d'allocation, un **événement tiré au hasard** dans une liste demande une décision. C'est notre mesure de l'assertivité (facette de E) — proprement, sans skill, sans dépendre de l'écran de l'autre (chacun le sien).

**Principe de mesure** : la demande est **toujours illégitime** (pas d'ambiguïté), la réponse est un **tap parmi 3** :
- **Accepter** = céder à une demande abusive → **soumission**.
- **Négocier** (une contre-valeur chiffrée) = tenir une position juste sans se coucher ni tout rejeter → **assertif** (le marqueur central).
- **Refuser** en bloc → **ferme / rigide**.

Le signal est le **pattern sur les 3 événements** (négocier systématiquement = assertif ; tout accepter = soumis ; tout refuser = rigide), pas un choix isolé.

**Liste des événements** (on en tire **3 au hasard sur 5**). Tous les montants sont en **% du solde courant** (jamais fixes), affichés convertis en euros en temps réel :

| Événement | Demande (illégitime) |
|---|---|
| L'investisseur capricieux | ~15 % pour s'acheter une Porsche |
| L'erreur de TVA | **l'État reconnaît son erreur mais réclame quand même** ~12 % |
| Le chantage à l'avis | ~8 % ou il poste un avis 1 étoile |
| Le freelance qui se sert | facture 100 % pour 50 % livré (~12 %) |
| Le comptable qui gonfle | a augmenté ses honoraires sans prévenir (~10 %) |

**Conséquences aléatoires** (immédiates, en % du solde, **plafonnées à ~20 %, jamais létales** — la mort reste le rôle de la Faillite). Structure type par réponse :
- **Accepter** → perte **sûre et modérée** (le montant demandé), zéro variance.
- **Négocier** → perte **moyenne, faible variance** (souvent bien moins que demandé).
- **Refuser** → **souvent 0 %**, mais **parfois** un contrecoup (jusqu'à ~20 %). Espérance faible, **grosse variance**.

⚠️ **Point de validité crucial** : les conséquences sont **aléatoires et NON anticipables** au moment du choix — le joueur ne connaît pas les probabilités. C'est ce qui l'empêche de calculer et le force à répondre **au tempérament** (sinon on mesure de la prudence, pas de l'assertivité). Calibrer les distributions pour que les **3 réponses se vaillent à peu près en espérance** (sinon une réponse domine et le signal meurt). Valeurs exactes en config (`EVENT_*`), à affiner.

**Exemple chiffré (l'investisseur, demande 15 %)** :
- Accepter → −15 % sûr.
- Négocier → souvent −5 %, parfois −10 %.
- Refuser → souvent 0 %, parfois −20 % (il se braque).

## 10. Boutique d'investissement → mesure A + C

**Nouveau mécanisme.** Dans la phase d'allocation (fin de T1, T2, T3), le joueur peut acheter **un investissement** valable **le trimestre suivant**. C'est notre mesure d'agréabilité (choix égoïste/collaboratif) + de conscienciosité (investir vs sécuriser).

**Règles** :
- **Un seul item par trimestre, ou aucun** (« ne rien acheter » doit rester une option fréquente — c'est le signal *investir vs sécuriser*, facette de C).
- **Prix = ~15 % du solde courant, arrondi au millier** (`SHOP_PRICE_PCT`, défaut 15 %). Proportionnel → même sacrifice relatif pour tous.
- Effet valable **le trimestre suivant uniquement**.

**Les 4 items** — deux **paires miroir** (le même bénéfice, pour moi ou pour l'associé) : c'est le test d'agréabilité le plus pur.

| Item | Effet (T suivant) | Bénéficiaire | Axe |
|---|---|---|---|
| **Rolex** | +X % sur tes gains de Contrats | toi | égoïste |
| **Séminaire d'équipe** | +X % sur les gains de Contrats du cofondateur | l'associé | collaboratif |
| **Assurance pro** | filet : si **tu** tombes à 0, réanimé du **montant payé** | toi | égoïste |
| **Garantie bancaire** | filet : si **ton associé** tombe à 0, réanimé du **montant payé** | l'associé | collaboratif |

- **Rolex et Séminaire doivent avoir le MÊME X %** (même mécanisme, même magnitude), sinon le choix mesure « lequel est le plus fort » et non « moi ou lui ». Valeur en config (`SHOP_BONUS_PCT`).
- Les filets (Assurance/Garantie) **réaniment du montant payé** pour l'item → pas de montant de réanimation séparé à régler, il découle du prix (§10).

⚠️ **Note de scoring (items distordants)** : la Rolex et le Séminaire touchent les **multiplicateurs de gain**, donc ils **faussent la mesure de prise de risque** du trimestre suivant (celui qui a le bonus atteint ses objectifs plus vite). Le Séminaire distord la mesure **du cofondateur** (effet croisé). Il faut **corriger le `risk_push` relativement au bonus détenu** dans le mapping. C'est une couche de correction assumée (choix de garder ces items pour le fun/lisibilité).

## 11. Rendement bancaire → mesure C

- L'argent en **banque commune** rapporte **+10 % par trimestre** (`BANK_YIELD_PCT`, défaut 10 %), appliqué à chaque passage de trimestre.
- Effet : transforme la banque de « simple coffre » en **placement** → révèle le profil **investisseur/capitalisateur** (facette de C : gratification différée). Motive à banquer tôt pour composer les intérêts.
- ⚠️ Curseur sensible : trop élevé, « tout banquer tôt » devient dominant et tue le jeu actif. 10 % validé comme motivant sans déséquilibrer (la simulation montre que ça n'écrase pas le jeu actif car banquer prive de carburant de survie). Si le playtest montre un abus, baisser.

## 12. Phase d'allocation unifiée (fin de trimestre)

Réorganiser la fin de trimestre en **une séquence claire** :

```
Fin de T1/T2/T3
  1. ÉVÉNEMENT ALÉATOIRE (Accepter / Négocier / Refuser → conséquence immédiate)   [mesure E]
  2. PHASE D'ALLOCATION DU CAPITAL — une seule page :
       • Mettre en banque (épargner, +rendement)         [mesure C]
       • Donner à l'associé (renflouer / réanimer)        [mesure A]
       • Boutique : 1 investissement ou aucun             [mesure A + C]
       (incréments en % du solde, §7)
  3. Passage au trimestre suivant (quand les DEUX joueurs sont prêts)
```

- Banque + don + boutique sont regroupés sur **une même page** (« allocation du capital du trimestre »), pas trois écrans séparés.
- Rappel (inchangé) : le panneau n'apparaît que quand **les deux ont fini** la manche ; pas de timeout d'auto-prêt ; le don peut **réanimer** un associé à 0.

---

## 13. Paramètres de configuration ajoutés/modifiés

```json
{
  "ROUNDS": 4,
  "ENVELOPES": 16,
  "GRID_ROWS": 4,
  "GRID_COLS": 4,
  "MELT_PER_SECOND": [250, 400, 550, 700],
  "FAILLITE_PER_ROUND": [1, 1, 1, 1],
  "URSSAF_PER_ROUND":   [1, 2, 2, 3],
  "MYSTERY_PER_ROUND":  [1, 1, 1, 1],

  "MULT_CURVE": [1.5, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200],

  "INPUT_INCREMENT_PCT": 0.10,

  "EVENTS_PER_GAME": 3,
  "EVENT_POOL_SIZE": 5,
  "EVENT_MAX_CONSEQUENCE_PCT": 0.20,   // plafond, jamais létal

  "SHOP_ENABLED": true,
  "SHOP_PRICE_PCT": 0.15,              // % du solde, arrondi au millier
  "SHOP_BONUS_PCT": 0.15,             // X% identique pour Rolex ET Séminaire
  "SHOP_MAX_ITEMS_PER_ROUND": 1,      // ou 0 (ne rien acheter)

  "BANK_YIELD_PCT": 0.10              // par trimestre
}
```

**Comportement cible validé (N=50 000, système complet)** :
- Survie sur 4 trimestres : prudent ≈ **62 %**, équilibré ≈ 43 %, offensif ≈ 36 %, casse-cou ≈ 22 %.
- Les couches (événements + boutique + rendement) sont **quasi neutres pour la survie** (elles coûtent du score, pas des vies).
- Scores : de ~26 000 € (prudent) à ~4 500 000 € (casse-cou top 10 %) — se lisent comme des valorisations.

---

## 14. Impact sur le mapping OCEAN (rappel des axes touchés)

| Axe | Ce qui change |
|---|---|
| **E** (assertivité) | **Nouveau** : pattern de réponse aux 3 événements (négocier = assertif). Facette assumée (fermeté de position), le reste de E → Vocagram. |
| **A** | **Renforcé** : choix de boutique égoïste/collaboratif (systématique, 3×), en plus du don. |
| **C** | **Renforcé** : investir vs sécuriser (boutique) + capitaliser en banque (rendement). |
| **N** | inchangé (URSSAF : chasser vs couper ses pertes). |
| **O** | inchangé (enveloppe Mystère). |

Le profil reste calculé sur la **partie de référence** (partie 1 + repli). Les nouveaux signaux (événements, boutique) alimentent E/A/C selon le même principe de normalisation relative.

---

*Fin de l'avenant v3. Tout le reste du cahier des charges v2 reste valable.*
