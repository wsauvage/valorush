# FONDATEURS — Documentation

Jeu d'animation de stand pour **Vocaneo** (Delta Festival, Marseille) : deux
cofondateurs, un écran tactile splitté, ~90 secondes pour révéler un profil de
personnalité + un style d'entrepreneur. Référence produit :
[`../CAHIER_DES_CHARGES.md`](../CAHIER_DES_CHARGES.md) (unique source de vérité
sur les règles et les principes non négociables).

## Les documents

| Document | Contenu |
|---|---|
| [architecture.md](architecture.md) | Les modules, le contrat JSON, la machine à états, les décisions structurantes |
| [technique.md](technique.md) | Stack, arborescence, commandes, API du moteur, format du log, harnais de simulation |
| [gameplay.md](gameplay.md) | Règles implémentées, configuration, résultats de calibration, écarts restants vs cahier des charges |
| [assets.md](assets.md) | **Pipeline de génération des assets** (fal.ai) : méthode, prompts, scripts, coûts, dépannage — à lire avant de créer tout nouvel asset |
| [deploiement-borne.md](deploiement-borne.md) | La borne KTC MegaPad, mode kiosque, build offline |
| [roadmap.md](roadmap.md) | Ce qui reste à construire pour le festival, dans l'ordre |

## Démarrage rapide

```bash
cd fondateurs
npm install
npm run dev        # → http://localhost:5173 (accessible sur le réseau via --host)
npm run sim        # harnais de simulation §12 (20 000 parties/profil)
npm run build      # type-check + build de production dans dist/
```

## État du projet (21/07/2026)

- ✅ **Prototype jouable validé** : boucle complète 2 joueurs (3 manches, 4 types
  d'enveloppes, fonte, STOP, banque/renflouement/réanimation, rejeu ×3),
  moteur calibré contre l'oracle Python, log comportemental §9 exporté en JSON.
- ✅ **DA « Bureau du fondateur »** : 18 sprites générés sur mesure (voir
  [assets.md](assets.md)), wording centralisé et réécrit (ton Vocaneo).
- 🔜 Module « app web » (onboarding, profil OCEAN, reveal, classements,
  persistance, RGPD) — voir [roadmap.md](roadmap.md).
