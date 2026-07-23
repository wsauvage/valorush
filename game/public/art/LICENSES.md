# Provenance des assets — game/public/art/

Tous les sprites de ce dossier ont été **générés sur mesure** pour ce projet
(21/07/2026) via l'API fal.ai :

- Génération : `fal-ai/nano-banana-pro` (Google Nano Banana Pro), méthode
  « ancre de style » : chaque sprite est une édition référencée sur
  `envelope-kraft-closed` pour garantir la cohérence.
- Détourage : `pixelcut/background-removal`.
- Post-traitement local : trim alpha + redimensionnement 512 px (sharp).

Conditions : contenus générés via l'API fal.ai, droits d'usage commercial des
outputs accordés au titulaire du compte (cf. Terms of Service fal.ai).
Aucune attribution requise. Prompts et pipeline rejouables :
`art/STYLE.md`, `art/MANIFEST.md`, `scripts/fetch-art.mjs`.

Les polices embarquées (Alfa Slab One, Archivo, Caveat, Courier Prime) sont
sous licence SIL OFL via les paquets @fontsource.

Les sons sont synthétisés par le code (`src/ui/audio.ts`) — aucun asset externe.

## Mise à jour du 23/07/2026

Ajout des 10 illustrations de profil OCEAN (`profil-*.png`, écran de reveal) —
même pipeline (édition référencée sur `envelope-kraft-closed` via
`fal-ai/nano-banana-pro/edit`, détourage `pixelcut/background-removal`, trim
alpha + resize 512 px). Jobs rejouables : `art/jobs-profils.json`.
