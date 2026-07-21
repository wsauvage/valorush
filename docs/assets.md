# Assets — pipeline de génération (fal.ai)

**À lire avant de créer ou modifier le moindre asset visuel.** Tous les sprites
du jeu sont générés sur mesure via l'API fal.ai selon la méthode du skill
`game-assets-enhancement` (installé dans `.claude/skills/`). Ce document rend
le pipeline **rejouable par n'importe qui** (humain ou agent).

## Les 3 fichiers de référence

| Fichier | Rôle |
|---|---|
| `fondateurs/art/STYLE.md` | Le guide de style : phrase de style à citer dans CHAQUE prompt, palette hex, règles de lumière, interdits. **Ne jamais générer sans le citer.** |
| `fondateurs/art/MANIFEST.md` | La liste canonique des sprites (nom de fichier, description, notes). Tout nouvel asset commence par une ligne ici. |
| `fondateurs/public/art/LICENSES.md` | La provenance/licence de tout ce qui est publié — à tenir à jour. |

## La méthode (résumé opérationnel)

1. **Un sprite = un objet.** Jamais de scène, jamais de composite. Le décor
   (bureau, buvards) reste en CSS.
2. **Aucun texte dans les sprites** (lettres, chiffres, symboles) : tout texte
   est rendu par le code (fontes Alfa Slab One / Caveat / Courier Prime). C'est
   ce qui permet de changer le wording sans régénérer — et le modèle adore
   écrire des mots si on ne le lui interdit pas *fortement* (cf. Dépannage).
3. **Ancre de style.** L'ancre du projet est `envelope-kraft-closed`. Chaque
   nouveau sprite est généré par **édition référencée** sur elle (endpoint
   `/edit`, l'ancre dans `image_urls`) : c'est ce qui garantit la cohérence de
   style entre des générations séparées.
4. **Fond blanc uni, objet centré ne touchant pas les bords** → le détourage
   sort propre.
5. **Détourage systématique** puis post-traitement local (trim alpha, ≤512 px).

## Prérequis d'accès

- **Compte fal.ai + clé API** (dashboard → API Keys). Budget : ~0,15 $ par
  génération Nano Banana Pro + ~0,01 $ par détourage.
- **MCP fal branché à Claude Code** (scope user) :
  ```bash
  claude mcp add --transport http fal-ai https://mcp.fal.ai/mcp \
    --header "Authorization: Bearer VOTRE_CLE" --scope user
  ```
- Le script `scripts/fetch-art.mjs` lit la clé depuis `FAL_KEY` (env) ou la
  config MCP (`~/.claude.json`). ⚠️ REST fal = `Authorization: Key <clé>` ;
  MCP fal = `Bearer <clé>` — ne pas confondre.

## Modèles utilisés (les seuls)

| Endpoint | Usage | Paramètres clés |
|---|---|---|
| `fal-ai/nano-banana-pro` | Génération initiale (l'ancre uniquement) | `prompt`, `aspect_ratio` (4:3 enveloppes/cartes, 1:1 objets), `resolution: "1K"`, `output_format: "png"` |
| `fal-ai/nano-banana-pro/edit` | **Tout le reste** : édition référencée sur l'ancre | idem + `image_urls: [url_ancre]` |
| `pixelcut/background-removal` | Détourage → PNG transparent | `image_url`, `output_format: "rgba"`, `sync_mode: false` |

## Gabarit de prompt (édition référencée)

```
Using the exact same hand-painted cartoon style as this reference envelope
(thick warm dark-brown outlines, painterly cel shading, single warm light
from the upper left), paint a DIFFERENT object: [DESCRIPTION DE L'OBJET,
couleurs en hex depuis STYLE.md]. Centered on a plain solid white background,
not touching the canvas edges. No text, letters or numbers anywhere.
```

Pour une **variante du même objet** (ex. enveloppe ouverte), formuler en
« Keep this exact X, same style, same colors, same lighting, but… » — l'édition
préserve la composition.

## Ajouter un nouveau sprite, pas à pas

1. Ajouter la ligne dans `art/MANIFEST.md` (nom kebab-case, description, notes).
2. Obtenir une URL d'ancre valide. Les URLs CDN fal **expirent** : si l'URL
   d'origine ne répond plus, ré-uploader l'ancre archivée
   (`art/raw/envelope-kraft-closed-raw.png`) via l'outil MCP `upload_file` ou
   le REST `POST https://rest.alpha.fal.ai/storage/upload/initiate`.
3. Générer via MCP (`submit_job` sur `fal-ai/nano-banana-pro/edit`) avec le
   gabarit de prompt ci-dessus. Plusieurs sprites : soumettre en parallèle
   (les jobs sont mis en file), **max ~8 simultanés** (limite fal : 10).
4. Ajouter l'entrée `{ "name": "...", "response_url": "..." }` dans un
   `art/jobs-xxx.json` puis :
   ```bash
   node scripts/fetch-art.mjs art/jobs-xxx.json
   ```
   Le script : attend la fin des jobs → détoure → archive dans `art/cutouts/`
   → trim alpha + resize ≤512 px → `public/art/<name>.png`.
5. **Contrôle visuel obligatoire** (planche contact ou fichier individuel) :
   vérifier style cohérent, pas de texte, détourage propre, lumière haut-gauche.
6. Intégrer : précharger (`ALL_SPRITES` dans `main.ts`), référencer via
   `ART('<name>')`, styler dans `style.css` (toujours `object-fit: contain` +
   `filter: drop-shadow(...)` pour l'ancrage visuel).
7. Mettre à jour `public/art/LICENSES.md`.

## Régénérer un sprite existant

Même procédé, même nom de fichier (écrase la sortie). Deux cas :

- **Nouveau tirage** (le sprite ne plaît pas) : relancer la même édition, le
  hasard fait le reste (~0,15 $).
- **Retouche** (changer un détail) : éditer **le sprite existant** (son cutout
  ré-uploadé) avec un prompt « keep everything identical, only change… ».

## Post-traitements locaux connus

- `stamp-imprint` : le détoureur conserve le blanc *intérieur* du cadre →
  passe « blanc → alpha » faite en local (voir l'historique : seuil r,g,b>228
  → alpha 0). À refaire si le sprite est régénéré.
- Objets à bords doux (vapeur, halos) : préférer des formes à contour franc
  (« solid cartoon shape with clear outline, not hazy ») — les halos
  survivent mal au détourage.

## Dépannage

| Symptôme | Cause | Remède |
|---|---|---|
| 429 « concurrent requests limit of 10 » | Trop de détourages simultanés | Le pool du script est à 4 ; relancer un `jobs-retry.json` avec les échecs |
| Du texte apparaît dans le sprite | Le modèle « aide » | Renforcer : « ABSOLUTELY NO words, NO letters, NO characters of any alphabet » + régénérer (c'est arrivé sur `card-contract`) |
| Zone blanche opaque dans le sprite | Le blanc interne est vu comme l'objet | Passe blanc→alpha locale (cf. ci-dessus) |
| `images` vide / job FAILED | Prompt refusé ou erreur transitoire | Rejouer ; ajuster `safety_tolerance` si pertinent |
| L'ancre ne charge plus (URL morte) | Expiration CDN | Ré-upload de `art/raw/envelope-kraft-closed-raw.png` |
| Style qui dérive sur une série | Chaînage frame-à-frame | Toujours éditer depuis l'ANCRE (ou le 1ᵉʳ bon sprite du set), jamais en chaîne |

## Sprites existants (état au 21/07/2026)

18 sprites dans `public/art/` — gameplay : `envelope-kraft-closed` (ancre),
`envelope-kraft-open` (pas encore utilisé : prévu pour l'animation d'ouverture),
`envelope-mystery` (le « ? » est rendu par le code), `card-contract` (pas encore
utilisé), `stamp-imprint`, `explosion-cartoon`, `paper-crumpled`,
`banknotes-bundle`, `coins-stack`, `rubber-stamp-tool` (pas encore utilisé :
prévu pour l'anim de frappe URSSAF) ; interface : `safe`, `postit-yellow`,
`folder-kraft` (pas encore utilisé), `trophy` ; ambiance : `desk-plant`,
`coffee-mug`, `calculator`, `lightbulb` (pas encore utilisé).

## Assets à générer pour la suite (anticipation)

- **Reveal** : cartes de style de fondateur (20 archétypes Vocaneo) — prévoir
  un **gabarit** : portrait/emblème par archétype, même empreinte, textes 100 %
  code. Générer par sets de 5 en chaînant sur le meilleur du set.
- **ATTRACT** : 2-3 props supplémentaires (enseigne, fanion) + version géante
  de l'enveloppe héros.
- **Sons réels** (remplacement du synthétique) : Kenney « Casino Audio » et
  « Interface Sounds » (CC0, kenney.nl) + Pixabay (« cash register », « stamp »,
  « paper crumple ») — télécharger, convertir en .ogg/.webm court, créditer
  dans LICENSES.md (aucune attribution requise mais on trace tout).
- Toute nouvelle demande passe par MANIFEST.md d'abord — c'est le bon de
  commande, l'implémentation suit.
