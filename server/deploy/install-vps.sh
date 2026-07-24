#!/usr/bin/env bash
# Installation / mise à jour COMPLÈTE du serveur VALORUSH sur le VPS, en une commande :
#   bash server/deploy/install-vps.sh
# Idempotent : chaque étape détecte si elle est déjà faite et se saute. Interactions
# demandées : mot de passe sudo (nginx/certbot), clé Brevo (optionnelle), email de test.
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=pixella@46.105.222.83
DOMAIN=valorush.vocaneo.com
ECO=/var/www/valorush/server/ecosystem.config.cjs

step() { printf '\n\033[1m▶ %s\033[0m\n' "$1"; }

step "1/8 — DNS"
ip=$(dig +short "$DOMAIN" | tail -1)
if [ "$ip" != "46.105.222.83" ]; then
  echo "❌ $DOMAIN ne pointe pas vers 46.105.222.83 (obtenu : '${ip:-rien}')."
  echo "   → chez le registrar de vocaneo.com : enregistrement A « valorush » → 46.105.222.83, puis relance ce script."
  exit 1
fi
echo "   OK ($ip)"

step "2/8 — nginx (vhost) + arborescence /var/www/valorush — mot de passe sudo demandé"
rsync -az server/deploy/nginx-valorush.conf "$HOST":/tmp/valorush.conf
# Le vhost n'est installé que s'il n'est pas déjà géré par certbot : l'écraser
# retirerait les lignes SSL ajoutées par certbot (et relancerait son prompt à
# chaque exécution). Pour pousser une MODIF du vhost après la mise en service :
# éditer directement /etc/nginx/sites-available/valorush.conf sur le VPS (ou
# supprimer le fichier puis relancer ce script ET certbot).
ssh -t "$HOST" "sudo mkdir -p /var/www/valorush/server /var/www/valorush/public /var/www/valorush/data/photos \
  && sudo chown -R pixella:pixella /var/www/valorush \
  && if ! sudo grep -q 'managed by Certbot' /etc/nginx/sites-available/valorush.conf 2>/dev/null; then \
       sudo mv /tmp/valorush.conf /etc/nginx/sites-available/valorush.conf \
       && sudo ln -sf /etc/nginx/sites-available/valorush.conf /etc/nginx/sites-enabled/valorush.conf; \
     else echo 'vhost déjà géré par certbot — conservé tel quel'; sudo rm -f /tmp/valorush.conf; fi \
  && sudo nginx -t && sudo systemctl reload nginx"

step "3/8 — Certificat HTTPS"
# Un handshake SSL réussi suffit (le code HTTP peut être 4xx/5xx tant que la
# vitrine/l'API ne sont pas déployées) : 000 = pas de HTTPS, tout le reste = OK.
if [ "$(curl -s -m 8 -o /dev/null -w '%{http_code}' "https://$DOMAIN" || true)" != "000" ]; then
  echo "   déjà en place — sauté"
else
  ssh -t "$HOST" "sudo certbot --nginx -d $DOMAIN || sudo /snap/bin/certbot --nginx -d $DOMAIN"
fi

step "4/8 — API : build local + déploiement"
bash server/deploy/deploy.sh

step "5/8 — Clé d'API borne"
# Le sed est ANCRÉ sur la ligne API_KEY : il ne touche jamais BREVO_API_KEY (deux placeholders identiques).
API_KEY=$(ssh "$HOST" "cd \$(dirname $ECO) \
  && if grep -qE \"^\\s*API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR'\" ecosystem.config.cjs; then \
       sed -i \"/^\\s*API_KEY:/s/CHANGE_ME_SUR_LE_SERVEUR/\$(openssl rand -hex 24)/\" ecosystem.config.cjs; fi \
  && grep -E \"^\\s*API_KEY:\" ecosystem.config.cjs | head -1 | cut -d\\' -f2")
echo "   Clé API borne : $API_KEY"

step "6/8 — Dossier photos"
ssh "$HOST" "mkdir -p /var/www/valorush/data/photos"
echo "   OK"

step "7/8 — Clé Brevo (envoi des emails) + rechargement"
if ssh "$HOST" "grep -qE \"BREVO_API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR'\" $ECO"; then
  read -rp "   Colle ta clé API Brevo (Entrée pour sauter — l'envoi d'emails restera désactivé) : " BREVO
  if [ -n "${BREVO}" ]; then
    ssh "$HOST" "sed -i \"/BREVO_API_KEY:/s|'[^']*'|'$BREVO'|\" $ECO"
    echo "   clé Brevo installée"
  else
    echo "   sauté (emails désactivés proprement, relance ce script pour l'ajouter plus tard)"
  fi
else
  echo "   clé Brevo déjà en place — sauté"
fi
ssh "$HOST" "pm2 startOrReload $ECO --update-env && pm2 save"

step "8/8 — Vitrine (page /p/ + images + polices) et vérifications"
rsync -az server/deploy/public/ "$HOST":/var/www/valorush/public/
curl -sf "https://$DOMAIN/api/health" >/dev/null && echo "   API : OK"
curl -sfI "https://$DOMAIN/p/test2345abc" | head -1 | grep -q 200 && echo "   Page publique : OK"
curl -sfI "https://$DOMAIN/art/valorush-emblem.png" | head -1 | grep -q 200 && echo "   Assets vitrine : OK"

printf '\n\033[1m▶ Test de bout en bout (fausse partie + photo + email)\033[0m\n'
read -rp "   Lancer le test ? [O/n] " GO
if [[ ! "${GO:-o}" =~ ^[nN] ]]; then
  export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
  SID=$(uuidgen | tr 'A-Z' 'a-z')
  npx tsx server/scripts/make-fixture.ts > /tmp/vr-fixture.json
  python3 - "$SID" <<'PY'
import json, sys
d = json.load(open('/tmp/vr-fixture.json')); d['sessionId'] = sys.argv[1]
json.dump(d, open('/tmp/vr-fixture.json', 'w'))
PY
  TOKEN=$(python3 -c "import json;print(json.load(open('/tmp/vr-fixture.json'))['token'])")
  curl -sf -X POST "https://$DOMAIN/api/games" -H 'content-type: application/json' \
    -H "x-api-key: $API_KEY" --data @/tmp/vr-fixture.json >/dev/null && echo "   Partie ingérée : OK"
  printf '\xff\xd8\xff\xe0VALORUSH-SMOKE' > /tmp/vr-smoke.jpg
  curl -sf -X POST "https://$DOMAIN/api/sessions/$SID/photos?kind=team" \
    -H 'content-type: image/jpeg' -H "x-api-key: $API_KEY" --data-binary @/tmp/vr-smoke.jpg >/dev/null && echo "   Photo envoyée : OK"
  curl -s "https://$DOMAIN/api/leaderboard?scope=team&limit=100" | grep -q "photos/$SID/team.jpg" \
    && echo "   Photo visible au classement : OK"
  echo "   Page de la partie de test : https://$DOMAIN/p/$TOKEN"
  read -rp "   Ton adresse email pour tester l'envoi Brevo (Entrée pour sauter) : " MAIL
  if [ -n "${MAIL}" ]; then
    curl -sf -X POST "https://$DOMAIN/api/sessions/$SID/contact" -H 'content-type: application/json' \
      -H "x-api-key: $API_KEY" \
      --data "{\"referenceToken\":\"$TOKEN\",\"photosExpected\":1,\"emails\":[{\"playerIndex\":0,\"email\":\"$MAIL\"}]}" >/dev/null \
      && echo "   Contact enregistré — l'email doit arriver d'ici ~5 min (tick du job). Vérifie ta boîte (et les spams)."
  fi
fi

printf '\n\033[1m▶ Dernière étape (borne)\033[0m\n'
read -rp "   Écrire game/.env de PRODUCTION avec cette clé et l'URL https ? [o/N] " R
if [[ "${R:-n}" =~ ^[oO] ]]; then
  printf 'VITE_API_URL=https://%s\nVITE_API_KEY=%s\nVITE_BORNE_ID=borne-1\nVITE_EVENT_KEY=delta-2026\n' "$DOMAIN" "$API_KEY" > game/.env
  echo "   game/.env écrit. Branche la borne en USB puis :  npm run borne"
else
  echo "   game/.env inchangé. Pour la borne : VITE_API_URL=https://$DOMAIN et VITE_API_KEY=$API_KEY, puis npm run borne."
fi
echo
echo "✅ Terminé."
