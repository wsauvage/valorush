# Session 21/07/2026 — Prototype jouable, DA, assets, documentation

Récap de session pour reprise à contexte vierge. **Lire d'abord
`docs/README.md`** (index de la documentation) ; ce fichier ne contient que ce
qui n'est pas déjà documenté ailleurs : le fil des décisions, l'état exact, et
les prochains gestes.

## Où on en est (résultat de la session)

1. **Prototype du module jeu : VALIDÉ par William.** Boucle complète 2 joueurs
   jouable dans le navigateur (`fondateurs/`, `npm run dev`,
   http://localhost:5173) : 3 manches, fonte, 4 types d'enveloppes, STOP,
   panneau fin de manche (banque/renflouement/**réanimation**), double
   élimination → fin anticipée, rejeu ×3, export du `GameLog` JSON.
   Moteur pur seedable calibré contre l'oracle `sim_entrepreneur_F.py`
   (survie 66/41/21/8 % vs cible 68/42/21/8 — `npm run sim`).
2. **DA « Bureau du fondateur » : VALIDÉE.** Choisie parmi 4 directions
   proposées. Fond clair (plein soleil), buvards crème, cuir, accents
   J1 = bleu Vocaneo `#2F6FED` / J2 = orange `#F28A3C`. Fontes : Alfa Slab
   One / Archivo / Caveat / Courier Prime (@fontsource, offline).
3. **18 sprites générés sur mesure via fal.ai** (~3 $) suivant le skill
   `game-assets-enhancement` (installé dans `.claude/skills/`) : méthode ancre
   de style (= `envelope-kraft-closed`) + éditions référencées + détourage.
   Intégrés dans le jeu (grille, résultats, coffre, post-it, lobby, voiles,
   bilan). Pipeline **entièrement documenté et rejouable** → `docs/assets.md`.
4. **Copywriting : extrait dans `src/ui/copy.ts`**, réécrit au ton Vocaneo
   (tutoiement, complice, phrases courtes). Le duo se vouvoie collectivement.
5. **Documentation complète créée dans `docs/`** (README, architecture,
   technique, gameplay, assets, deploiement-borne, roadmap).

## Décisions prises pendant la session (avec le pourquoi court)

- `ROUND_SECONDS` = indicatif, **pas de limite de temps dure** (la fonte cale
  le rythme) — choix explicite de William.
- **Un seul déploiement** pour les deux modules (app web + jeu), séparation
  par le contrat `GameLog` — William voulait deux modules isolés ; accepté
  sous forme logique, pas physique (fragilité kiosque).
- Stack web (Vite + TS strict), UI jeu en vanilla TS, moteur pur temps-injecté.
- Scène fixe 1920×1080 mise à l'échelle (letterbox) — réglé un problème de
  responsive signalé par William.
- Assets : **génération sur mesure via fal.ai** (option validée par William
  après discussion critique sur fal = intermédiaire de Nano Banana/Google ;
  il a accepté la marge pour l'efficacité du skill). MCP fal branché en scope
  user. Recherche approfondie sur les banques d'assets faite avant
  (CraftPix/Kenney/unDraw/etc. — synthèse des licences dans l'historique ;
  l'essentiel utile est repris dans `docs/assets.md`).
- Matériel : **KTC MegaPad A25Q5** (Android 14 EDLA, 10 points tactiles,
  8 Go) — en cours de livraison. Échéance : **festival dans ~1 semaine**.

## État technique précis (choses à savoir en reprenant)

- **Un serveur dev tourne peut-être encore en arrière-plan** (lancé via
  `nohup npm run dev` dans `fondateurs/`, port 5173). Le tuer/relancer au
  besoin : `lsof -ti:5173 | xargs kill`.
- **Pas de git** : le dépôt n'est PAS initialisé. William n'a pas encore
  répondu à la proposition (faite deux fois) de `git init` + commit jalon.
  → **Premier geste suggéré de la prochaine session.**
- Clé fal : dans `~/.claude.json` (MCP `fal-ai`, scope user). Elle est passée
  en clair dans la conversation → conseiller une rotation après le festival.
- 4 sprites générés mais **pas encore utilisés** : `envelope-kraft-open`
  (anim d'ouverture prévue), `rubber-stamp-tool` (anim frappe URSSAF),
  `card-contract`, `folder-kraft`, `lightbulb` (écrans à venir).
- Sons = synthétiques (Web Audio) ; remplacement par bruitages CC0 planifié
  (Kenney Casino/Interface + Pixabay) — voir `docs/assets.md`.
- Écarts restants vs cahier des charges : tableau dans `docs/gameplay.md`
  (onboarding, ATTRACT, profiler OCEAN, reveal, persistance, RGPD, kiosque…).
  L'ordre de construction est dans `docs/roadmap.md` (6 chantiers).

## Préférences de travail de William (observées)

- Français ; le jeu tutoie les joueurs (cohérent avec vocaneo.com).
- Valide sur du **jouable/visible**, pas sur des specs (« il va falloir que tu
  commences par me faire un POC pour m'apprécier le résultat »).
- Veut des modules découplés aux interfaces nettes (moteur → JSON → exploitation).
- Challenge les dépendances/plateformes avant d'accepter (fal.ai) — donner le
  « pourquoi » et les alternatives chiffrées.
- Demande une question à la fois ; répond parfois dans le champ « Autre ».

## Prochaine session — par quoi commencer

1. Proposer/faire `git init` + commit « prototype validé + docs » (jalon).
2. Attaquer la roadmap chantier 1 (idle timeout, découpe `src/app/`) puis
   chantier 2 (ATTRACT + onboarding pseudos/photo).
3. Rappel : toute retouche règles/config → `npm run sim` ; tout nouveau
   comportement mesurable → événement dans le `GameLog` ; reveal toujours
   non-couperet (§2 du cahier des charges, non négociable).
