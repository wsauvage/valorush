# STYLE.md — FONDATEURS (DA « Bureau du fondateur »)

Guide de style pour la génération des sprites. Chaque prompt de génération cite
ce document. L'ancre de style est `envelope-kraft-closed` — tout le reste est
généré en référence à elle (édition avec `image_urls`).

## Phrase de style (à citer dans chaque prompt)

> Hand-painted cartoon prop in a warm office-stationery world: thick warm
> dark-brown outlines, saturated but warm colors, soft painterly cel shading
> with crisp shadow shapes. Single object, centered, on a plain solid white
> background, not touching the canvas edges. No flat vector look, no
> gradients-as-style, no photo textures, no text or letters anywhere.

## Palette (ancrée sur la DA CSS existante)

| Rôle | Nom | Hex |
|---|---|---|
| Papier kraft (enveloppes) | kraft | `#E9D6AC` |
| Papier crème (documents, buvards) | crème | `#F8F2E2` |
| Encre / contours | encre | `#2C261D` |
| Rouge tampon = coup dur, danger | rouge tampon | `#C0392B` |
| Vert billet = encaissement, sécurisé | vert billet | `#1D7A3E` |
| Or = valorisation, récompense, mystère | or | `#C9971C` |
| Bleu nuit = enveloppe Mystère | bleu nuit | `#2B3F8C` |
| Bleu Vocaneo = joueur 1 | bleu | `#2F6FED` |
| Orange = joueur 2 | orange | `#F28A3C` |

**Les couleurs sémantiques sont sacrées** : rouge = danger/coup dur,
vert = gain/sécurisé, or = célébration/valorisation, bleu nuit + or = inconnu.
Ne jamais les intervertir.

## Lumière (identique sur TOUS les sprites)

1. Sous-ton chaud commun — « lumière de lampe de bureau chaude ».
2. **Une seule direction : lumière venant du haut-gauche.** Plans éclairés en
   haut-gauche, ombres franches et légèrement froides en bas-droite, fin liseré
   lumineux chaud sur le contour éclairé.
3. Vraie amplitude de valeurs : formes d'ombre et de highlight distinctes
   (cel shading), pas de flou aérographe.

## Règles de génération

- **Un sprite = un objet.** Jamais de composition, jamais de scène.
- **Aucun texte dans les sprites** (pas de lettres, pas de chiffres, pas de
  panneaux vides « à remplir ») — tout texte est rendu par le code (fontes
  Alfa Slab One / Caveat / Courier Prime).
- Fond blanc uni, objet isolé ne touchant pas les bords → détourage propre.
- Détourage systématique (`pixelcut/background-removal`), trim sur la bounding
  box alpha, ~512 px sur le grand côté.
- **Empreinte partagée** : les enveloppes et cartes-résultat occupent le même
  gabarit (ratio ≈ 4:3, même largeur de base) pour se substituer dans les
  cellules de la grille sans retouche de layout.
- Réutiliser plutôt que régénérer : miroir + décalage de teinte quand une
  variante suffit.
