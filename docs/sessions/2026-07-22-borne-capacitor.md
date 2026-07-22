# Session 22/07/2026 (soir) — Borne : VALORUSH tourne sur le vrai matériel

Branche : `v3`, commit `213a662`. La borne KTC MegaPad A25Q5 est arrivée ;
en une session le jeu y est installé comme app native et validé visuellement
(capture d'écran adb : attract fidèle au rendu web — polices, reliefs, or).

## Solution : APK Capacitor (et pas Fully Kiosk)

- **Capacitor 8** wrappe le `dist/` Vite dans une WebView native :
  `capacitor.config.ts` (`com.vocaneo.valorush`) + projet `android/` committé.
- Réglages borne dans le natif : **immersif sticky + FLAG_KEEP_SCREEN_ON**
  (`MainActivity.java`), **paysage verrouillé** (manifest).
- La piste Fully Kiosk Browser (doc initiale) est abandonnée : l'APK est
  plus simple (pas d'app tierce, pas de serveur local) et 100 % offline.
- **Pas de mode kiosque — décision William** : joueurs toujours accompagnés
  sur le stand, borne réutilisable pour autre chose. Sortie du jeu par
  glissement depuis le bord, relance par tap sur l'icône (tiroir d'apps ;
  une app installée par adb ne crée pas de raccourci d'accueil).

## Toolchain (Mac, sans Android Studio)

SDK Android 36 + JDK 21 installés en CLI : casks/formules Homebrew
`android-commandlinetools` + `openjdk@21` (temurin refusé — demande sudo),
`sdkmanager` pour platform-tools/build-tools. Chemins exportés par le script
de déploiement, rien à configurer dans le shell.

## Déploiement en une commande

**`npm run borne`** (`scripts/deploy-borne.sh`) : build web → cap sync →
gradle assembleDebug → adb install -r → relance du jeu. Refuse de builder si
la borne n'est pas branchée. ~1 min en incrémental. Testé de bout en bout
(deux déploiements réels dans la session).

⚠️ Piège : sans `npx cap sync android` après un build web, l'APK embarque
l'ancien `dist/` — le script protège de ça, ne pas builder à la main.

## Reste à faire côté borne

Voir [deploiement-borne.md](../deploiement-borne.md) (réécrit ce soir) :
APK release signé, permission caméra WebView (module photo du reveal),
multitouch réel, endurance une journée.
