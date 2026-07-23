#!/usr/bin/env bash
# Déploie l'API sur le VPS : build local → rsync → npm install → pm2 reload.
# Usage : bash server/deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=pixella@46.105.222.83
DEST=/var/www/valorush/server

echo "▶ Build…"
npm run build -w server

echo "▶ Envoi…"
ssh "$HOST" "mkdir -p $DEST /var/www/valorush/data /var/www/valorush/public"
rsync -avz server/dist/server.js "$HOST:$DEST/server.js"
rsync -avz server/deploy/package.prod.json "$HOST:$DEST/package.json"
rsync -avz --ignore-existing server/deploy/ecosystem.config.cjs "$HOST:$DEST/ecosystem.config.cjs"

echo "▶ Dépendances natives + (re)démarrage pm2…"
ssh "$HOST" "cd $DEST && npm install --omit=dev --no-audit --no-fund \
  && pm2 startOrReload ecosystem.config.cjs && pm2 save"

echo "▶ Santé…"
sleep 1
ssh "$HOST" "curl -sf http://127.0.0.1:8090/api/health"
echo
echo "✅ API déployée."
