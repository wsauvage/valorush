#!/usr/bin/env bash
# Audit lecture seule du VPS pour préparer le déploiement de valorush.vocaneo.com
# Usage : bash vps-audit.sh          → affiche le rapport et l'écrit dans vps-audit-report.txt
# Ne modifie RIEN sur le serveur. N'affiche aucun secret (pas de contenu de .env).

REPORT="vps-audit-report.txt"
exec > >(tee "$REPORT") 2>&1

section() { echo; echo "=================================================="; echo "== $1"; echo "=================================================="; }

section "SYSTÈME"
hostnamectl 2>/dev/null || uname -a
echo "--- Uptime / charge ---"
uptime

section "RESSOURCES"
echo "--- CPU ---"
nproc; grep -m1 'model name' /proc/cpuinfo
echo "--- RAM ---"
free -h
echo "--- Disque ---"
df -h / /var 2>/dev/null | sort -u

section "PORTS EN ÉCOUTE (qui occupe quoi)"
if command -v ss >/dev/null; then
  sudo ss -tlnp 2>/dev/null || ss -tln
else
  sudo netstat -tlnp 2>/dev/null || netstat -tln
fi

section "SERVICES ACTIFS (systemd)"
systemctl list-units --type=service --state=running --no-pager --no-legend | awk '{print $1}'

section "SERVEUR WEB"
for ws in nginx apache2 caddy traefik; do
  if command -v $ws >/dev/null || systemctl is-active --quiet $ws 2>/dev/null; then
    echo "--- $ws ---"
    $ws -v 2>&1 | head -2 || true
    systemctl is-active $ws 2>/dev/null
  fi
done
echo "--- Vhosts nginx ---"
ls -la /etc/nginx/sites-enabled/ 2>/dev/null
for f in /etc/nginx/sites-enabled/*; do
  [ -f "$f" ] && echo "### $f" && grep -E 'server_name|listen|root|proxy_pass|location' "$f" | sed 's/^[[:space:]]*/  /'
done 2>/dev/null
echo "--- Vhosts apache ---"
ls -la /etc/apache2/sites-enabled/ 2>/dev/null
for f in /etc/apache2/sites-enabled/*; do
  [ -f "$f" ] && echo "### $f" && grep -E 'ServerName|ServerAlias|DocumentRoot|ProxyPass|Listen' "$f" | sed 's/^[[:space:]]*/  /'
done 2>/dev/null
echo "--- Caddyfile ---"
[ -f /etc/caddy/Caddyfile ] && cat /etc/caddy/Caddyfile

section "CERTIFICATS SSL"
command -v certbot >/dev/null && certbot certificates 2>/dev/null | grep -E 'Certificate Name|Domains|Expiry' || echo "certbot absent"

section "RUNTIMES INSTALLÉS"
for cmd in node npm pnpm yarn bun deno python3 pip3 php composer ruby go java docker "docker compose" docker-compose git; do
  if command -v ${cmd%% *} >/dev/null; then
    printf "%-16s → " "$cmd"; $cmd --version 2>&1 | head -1
  else
    printf "%-16s → absent\n" "$cmd"
  fi
done
echo "--- Gestionnaires de process node ---"
for cmd in pm2 forever; do
  command -v $cmd >/dev/null && { printf "%-16s → " "$cmd"; $cmd --version 2>&1 | head -1; $cmd list 2>/dev/null; } || printf "%-16s → absent\n" "$cmd"
done

section "BASES DE DONNÉES"
for db in mysql mariadb psql redis-server redis-cli mongod sqlite3; do
  command -v $db >/dev/null && { printf "%-16s → " "$db"; $db --version 2>&1 | head -1; } || printf "%-16s → absent\n" "$db"
done
for svc in mysql mariadb postgresql redis-server redis mongod; do
  systemctl is-active --quiet $svc 2>/dev/null && echo "service actif : $svc"
done

section "DOCKER (conteneurs existants)"
if command -v docker >/dev/null; then
  sudo docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null || echo "docker présent mais accès refusé (pas dans le groupe docker ?)"
else
  echo "docker absent"
fi

section "PARE-FEU"
sudo ufw status verbose 2>/dev/null || echo "ufw absent ou accès refusé"

section "SITES / APPS EXISTANTS (arborescences web courantes)"
for d in /var/www /srv /home/*/www /opt; do
  [ -d "$d" ] && echo "--- $d ---" && ls -la "$d" 2>/dev/null | head -20
done

section "DNS (vu depuis le serveur)"
echo "--- IP publique ---"
curl -s --max-time 5 https://api.ipify.org || echo "indisponible"
echo
echo "--- Résolution valorush.vocaneo.com ---"
getent hosts valorush.vocaneo.com || echo "ne résout pas encore (normal si le sous-domaine n'est pas créé)"
echo "--- Résolution vocaneo.com ---"
getent hosts vocaneo.com

echo
echo "=================================================="
echo "Rapport écrit dans : $(pwd)/$REPORT"
echo "=================================================="
