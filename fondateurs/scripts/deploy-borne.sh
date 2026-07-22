#!/usr/bin/env bash
# Déploie la version courante du jeu sur la borne (branchée en USB).
# Usage : npm run borne
set -euo pipefail
cd "$(dirname "$0")/.."

export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
ADB="$ANDROID_HOME/platform-tools/adb"

if ! "$ADB" get-state >/dev/null 2>&1; then
  echo "❌ Aucune borne détectée — branche-la en USB et vérifie le débogage USB." >&2
  exit 1
fi

echo "▶ Build web…"
npm run build

echo "▶ Sync Capacitor…"
npx cap sync android

echo "▶ Compilation APK…"
(cd android && ./gradlew --quiet assembleDebug)

echo "▶ Installation sur la borne…"
"$ADB" install -r android/app/build/outputs/apk/debug/app-debug.apk

echo "▶ Lancement du jeu…"
"$ADB" shell am start -n com.vocaneo.valorush/.MainActivity

echo "✅ Nouvelle version déployée et lancée sur la borne."
