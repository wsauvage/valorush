# MANIFEST.md — Sprites à générer (FONDATEURS)

Un sprite par ligne, chacun devient un fichier PNG transparent dans
`game/public/art/`. Ordre de génération = ordre du tableau (l'ancre
d'abord, puis chaque groupe chaîné sur son meilleur sprite).

## Groupe 1 — Gameplay (grille & feedbacks)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 1 | `envelope-kraft-closed.png` | Enveloppe kraft fermée vue de face, rabat scellé d'un cachet de cire rouge | ⭐ **ANCRE DE STYLE** — à valider avant tout le reste |
| 2 | `envelope-kraft-open.png` | La même enveloppe, rabat ouvert, vide | Édition de l'ancre |
| 3 | `envelope-mystery.png` | Enveloppe bleu nuit fermée, ficelle croisée, reflets dorés | SANS « ? » — le ? est rendu par le code (pulse animé) |
| 4 | `card-contract.png` | Document papier crème avec paraphe/sceau doré et lignes suggérées (pas de texte lisible) | Carte « Contrat signé » |
| 5 | `stamp-imprint.png` | Empreinte de tampon rectangulaire encrée, cadre double, centre vide | Rouge ; recolorée en vert par code (filtre) — texte ajouté par code |
| 6 | `explosion-cartoon.png` | Explosion cartoon (faillite) | Étoile BD, rouge/or |
| 7 | `paper-crumpled.png` | Boule de papier froissé | Mort par fonte |
| 8 | `banknotes-bundle.png` | Liasse de billets verts avec bande de papier | Feedback encaissement |
| 9 | `coins-stack.png` | Petite pile de pièces d'or | Feedback gains / valorisation |
| 10 | `rubber-stamp-tool.png` | Tampon encreur en bois (l'objet, manche + semelle) | Anim URSSAF : l'outil frappe, l'empreinte (#5) reste |

## Groupe 2 — Interface & colonne centrale

| # | Fichier | Description | Notes |
|---|---|---|---|
| 11 | `safe.png` | Coffre-fort vert-de-gris à porte ronde et molette dorée | Remplace 🏦 dans la colonne centrale |
| 12 | `postit-yellow.png` | Post-it jaune, coin inférieur légèrement décollé | Record de session |
| 13 | `folder-kraft.png` | Chemise cartonnée kraft avec onglet | Panneau fin de manche |
| 14 | `trophy.png` | Trophée doré | Valorisation / bilan |

## Groupe 3 — Ambiance (lobby / attract / reveal)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 15 | `desk-plant.png` | Petite plante grasse en pot terracotta | Déco lobby |
| 16 | `coffee-mug.png` | Mug fumant | Déco lobby |
| 17 | `calculator.png` | Calculatrice de bureau rétro | Déco lobby |
| 18 | `lightbulb.png` | Ampoule idée rayonnante | Reveal / accroche |

## Groupe 4 — Événements d'assertivité §9 (illustrations de carte, v3)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 19 | `porsche-toy.png` | Petite voiture de sport rouge jouet | L'investisseur capricieux |
| 20 | `letter-official.png` | Lettre administrative crème, tampons rectangulaires vides | L'erreur de TVA |
| 21 | `star-cracked.png` | Grande étoile dorée fissurée | Le chantage à l'avis |
| 22 | `wall-half.png` | Mur de briques à moitié monté, truelle posée | Le freelance qui se sert |
| — | (`calculator.png`) | réutilisé | Le comptable qui gonfle |

## Groupe 5 — Boutique §10 (v3)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 23 | `rolex-watch.png` | Montre de luxe dorée, cadran vierge | Rolex |
| 24 | `flipchart.png` | Paperboard en bois, courbe verte ascendante | Séminaire d'équipe |
| 25 | `shield.png` | Bouclier vert profond à liseré doré | Assurance pro |
| 26 | `lifebuoy.png` | Bouée rouge et crème avec cordage | Garantie bancaire |

## Groupe 6 — Événements Mystère nommés §8 (v3)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 27 | `newspaper.png` | Journal plié, lignes suggérées illisibles | Article viral |
| 28 | `giftbox.png` | Boîte cadeau dorée, ruban rouge | Subvention surprise |
| 29 | `bug-cartoon.png` | Scarabée cartoon brun-rouge malicieux | Bug de facturation |
| 30 | `wallet-empty.png` | Portefeuille cuir ouvert et vide, mite | Client mauvais payeur |
| 31 | `justice-scale.png` | Balance de justice en laiton | Prud'hommes perdus |
| 32 | `siren-alarm.png` | Gyrophare rouge rayonnant | Contrôle URSSAF surprise |
| — | (`trophy.png`) | réutilisé | Concours d'innovation |
| 33 | `valorush-emblem.png` | Flèche-fusée or qui décolle, étincelles | Emblème du logo VALORUSH (lobby) — jobs : `art/jobs-logo.json` |

Jobs de génération v3 rejouables : `art/jobs-v3.json` (planche de contrôle :
`art/contact-sheet-v3.png`).

## Groupe 7 — Sauvetage par la banque (v4)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 34 | `safe-open.png` | Le coffre #11, porte ronde grande ouverte, pièces d'or qui se déversent | Écran de sauvetage (double faillite) — édition de `safe.png`, jobs : `art/jobs-v4.json` |

## Groupe 8 — Profils OCEAN (écran de reveal, v4)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 35 | `profil-explorateur.png` | Longue-vue en laiton, pleinement dépliée | Profil OCEAN « Explorateur » |
| 36 | `profil-artisan.png` | Rabot de menuisier en bois | Profil OCEAN « Artisan » |
| 37 | `profil-architecte.png` | Compas de dessin en laiton posé sur un plan roulé | Profil OCEAN « Architecte » |
| 38 | `profil-sprinteur.png` | Chronomètre mécanique doré | Profil OCEAN « Sprinteur » |
| 39 | `profil-negociateur.png` | Stylo plume doré posé sur un contrat | Profil OCEAN « Négociateur » |
| 40 | `profil-stratege.png` | Cavalier d'échecs en bois sculpté | Profil OCEAN « Stratège » |
| 41 | `profil-federateur.png` | Corde solidement nouée | Profil OCEAN « Fédérateur » |
| 42 | `profil-independant.png` | Boussole de poche en laiton, ouverte | Profil OCEAN « Indépendant » |
| 43 | `profil-combatif.png` | Gants de boxe en cuir, lacés ensemble | Profil OCEAN « Combatif » |
| 44 | `profil-roc.png` | Phare en pierre | Profil OCEAN « Roc » |

Jobs de génération rejouables : `art/jobs-profils.json` (édition référencée sur
`envelope-kraft-closed`, 10/10 OK au premier tirage).

## Groupe 9 — Écran photos (parcours d'entrée, v4)

| # | Fichier | Description | Notes |
|---|---|---|---|
| 45 | `camera-cartoon.png` | Appareil photo-boîte rétro kraft/crème, flash-ampoule au sommet | Déco de l'écran photos — jobs : `art/jobs-photos.json` |

## Hors périmètre (volontairement)

- Aucun personnage animé → pas de cycles de frames (gros poste de coût évité).
- Pas de fonds composites : le bureau reste en CSS (bois, buvards, grain).
- Le « ? » de la Mystère, tous les textes de tampons et étiquettes : rendus par
  le code, conformément à STYLE.md.

**Estimation** : 18 sprites + détourage + 3-6 itérations de l'ancre et retouches
≈ 25-30 générations. À ~0,15 $ la génération Nano Banana Pro + ~0,01 $ le
détourage → **4 à 5 $** au total.
