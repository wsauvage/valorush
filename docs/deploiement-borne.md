# Déploiement borne

## Le matériel

**KTC MegaPad A25Q5** (commandé, en cours de livraison) :

- Android 14 **certifié Google EDLA** → Google Play complet, Chrome et
  apps kiosque installables librement.
- Écran 25" IPS 1080p **tactile 10 points** → multitouch simultané des deux
  joueurs OK (le jeu n'a besoin que de 2-4 points).
- SoC Qualcomm SM6115 (GPU Adreno 610), 8 Go RAM, 128 Go — suffisant pour la
  DA actuelle (DOM/CSS, pas de WebGL lourd). Éviter les filtres/blurs massifs.
- Caméra 8 MP (photo du reveal via `getUserMedia`), Wi-Fi 5, BT 5.1.
- Batterie 5 000 mAh : **4 h max à pleine luminosité** → alimentation secteur
  permanente sur le stand, luminosité 100 % (plein soleil).

## Stratégie kiosque (à valider à réception du matériel)

1. Installer **Fully Kiosk Browser** (Play Store) : verrouillage plein écran,
   autostart au boot, wake lock, barre système masquée, PIN de sortie.
2. Servir l'app **en local sur la borne** (zéro dépendance réseau) :
   - Option A (préférée) : `vite build` → copier `dist/` sur la borne → l'app
     est servie par le serveur de fichiers local de Fully Kiosk
     (Settings → Web Content → local file / localhost).
   - Option B : PWA + service worker précachant tout (fonctionne aussi, mais
     ajoute une couche ; à décider avec le module persistance).
3. Dans Fully Kiosk : désactiver pull-to-refresh, gestes système, dialogues ;
   autoriser caméra et audio sans prompt (`Autoplay`, `Camera` permissions).
4. Test d'endurance : une journée complète en boucle (fuites mémoire §13 — le
   jeu recrée son moteur à chaque partie, l'UI ne garde pas de listeners
   orphelins, mais le test réel sur la borne est obligatoire).

## Contraintes offline déjà respectées par le build

- Polices **embarquées** via @fontsource (aucun appel Google Fonts).
- Sprites en local (`public/art/`), sons synthétisés en Web Audio.
- Aucune requête réseau au runtime. La future persistance sera IndexedDB
  (locale), l'export par téléchargement de fichier.

## Checklist jour J (à compléter au fil du développement)

- [ ] Luminosité 100 %, alimentation secteur branchée, câble sécurisé
- [ ] Fully Kiosk : autostart + PIN + wake lock vérifiés après reboot
- [ ] Session de test complète (2 joueurs, 3 parties, reveal, QR, email)
- [ ] Multitouch : taper des deux côtés **simultanément**
- [ ] Audio audible dans le bruit du stand (volume max, sons percussifs)
- [ ] Export des données de la veille effectué et vidé
- [ ] Écran de veille Android désactivé, mises à jour auto désactivées
