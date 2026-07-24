module.exports = {
  apps: [
    {
      name: 'valorush-api',
      script: '/var/www/valorush/server/server.js',
      env: {
        PORT: 8090,
        DB_PATH: '/var/www/valorush/data/valorush.sqlite',
        API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR',
        PUBLIC_BASE_URL: 'https://valorush.vocaneo.com',
        DEFAULT_EVENT_KEY: 'delta-2026',
        PHOTOS_DIR: '/var/www/valorush/data/photos',
        // Placeholder traité par index.ts comme une absence de clé (brevoKey = null) :
        // tant qu'il reste 'CHANGE_ME_SUR_LE_SERVEUR', le job d'envoi (jobs.ts) est un
        // no-op loggé (la purge RGPD continue de tourner) — aucun appel Brevo voué à
        // l'échec. Mettre la vraie clé sur le VPS uniquement (jamais dans git —
        // `--ignore-existing` au déploiement protège ce fichier une fois modifié),
        // puis `pm2 startOrReload --update-env` pour que les emails partent réellement.
        BREVO_API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR',
        BREVO_SENDER_EMAIL: 'no-reply@vocaneo.com',
        BREVO_SENDER_NAME: 'VALORUSH',
      },
    },
  ],
};
