# Déploiement borne

## Le matériel

**KTC MegaPad A25Q5** (reçu le 22/07/2026) :

- Android 14 **certifié Google EDLA** → Google Play complet, Chrome et
  apps installables librement.
- Écran 25" IPS 1080p **tactile 10 points** → multitouch simultané des deux
  joueurs OK (le jeu n'a besoin que de 2-4 points).
- SoC Qualcomm SM6115 (GPU Adreno 610), 8 Go RAM, 128 Go — suffisant pour la
  DA actuelle (DOM/CSS, pas de WebGL lourd). Éviter les filtres/blurs massifs.
- Caméra 8 MP (photo du reveal via `getUserMedia`), Wi-Fi 5, BT 5.1.
- Batterie 5 000 mAh : **4 h max à pleine luminosité** → alimentation secteur
  permanente sur le stand, luminosité 100 % (plein soleil).

## Solution retenue : APK Capacitor (en place depuis le 22/07/2026)

Le jeu est installé comme **app native** (`com.vocaneo.valorush`) via un
wrapper Capacitor 8 — projet `game/android/`, généré et committé.
Testé sur la borne : rendu identique au web (polices, reliefs, couleurs).

- Plein écran immersif (barres Android masquées, `MainActivity.java`) +
  `FLAG_KEEP_SCREEN_ON` (jamais de mise en veille pendant le jeu).
- Orientation **paysage verrouillée** (manifest).
- 100 % offline : le `dist/` est embarqué dans l'APK, aucun serveur.

**Pas de mode kiosque** (choix assumé) : les joueurs sont toujours
accompagnés sur le stand, et la borne doit rester utilisable pour autre
chose. Sortie du jeu par glissement depuis le bord de l'écran, relance par
tap sur l'icône.

### Déployer une nouvelle version

```bash
npm run borne
```

(`scripts/deploy-borne.sh` : build web → cap sync → gradle → adb install →
relance.) Prérequis : borne branchée en USB au Mac, débogage USB activé
(fait, permanent). Le script exporte lui-même `ANDROID_HOME` et `JAVA_HOME`
(SDK installé en CLI via Homebrew, pas d'Android Studio).

### Ancienne piste (abandonnée)

Fully Kiosk Browser + serveur local : remplacée par l'APK Capacitor —
moins de dépendances (pas d'app tierce, pas de serveur), install offline
native, et le verrouillage kiosque n'est pas souhaité.

## Contraintes offline déjà respectées par le build

- Polices **embarquées** via @fontsource (aucun appel Google Fonts).
- Sprites en local (`public/art/`), sons synthétisés en Web Audio.
- Aucune requête réseau au runtime. La future persistance sera IndexedDB
  (locale), l'export par téléchargement de fichier.

## Points à valider sur la borne

- [ ] **Caméra dans la WebView** : câblé le 24/07/2026 — permission `CAMERA`
      au manifest (+ `uses-feature` non obligatoire) et demande au lancement
      dans `MainActivity` (accordée une fois par le staff, jamais de popup en
      session ; Capacitor accorde ensuite la permission web à la WebView).
      Reste à **valider sur la borne** : premier lancement → accorder la
      permission → parcours photomaton complet (3 photos, aperçus, avatars).
- [ ] Multitouch réel : taper des deux côtés **simultanément**.
- [ ] Test d'endurance : une journée complète en boucle (fuites mémoire §13 —
      le jeu recrée son moteur à chaque partie, l'UI ne garde pas de
      listeners orphelins, mais le test réel sur la borne est obligatoire).
- [ ] Perfs des animations en conditions réelles (Adreno 610).

## Checklist jour J

- [ ] Luminosité 100 %, alimentation secteur branchée, câble sécurisé
- [ ] **APK release signé** installé (le debug sert au dev uniquement)
- [ ] Icône VALORUSH sur l'écran d'accueil, relance vérifiée après reboot
- [ ] Session de test complète (2 joueurs, photos, 3 parties, reveal, QR, email)
- [ ] Permission caméra accordée (une fois, au premier lancement de l'APK)
- [ ] Audio audible dans le bruit du stand (volume max, sons percussifs)
- [ ] Export des données de la veille effectué et vidé
- [ ] Mises à jour auto Android désactivées
