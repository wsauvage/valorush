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
        // BREVO_API_KEY factice = job d'envoi qui échouera à chaque tick (5 min) :
        // mettre la vraie clé sur le VPS uniquement (jamais dans git — `--ignore-existing`
        // au déploiement protège ce fichier une fois modifié). La laisser à
        // 'CHANGE_ME_SUR_LE_SERVEUR' est PIRE que l'absence : `index.ts` traite
        // cette valeur comme absente (no-op loggé), donc soit la vraie clé, soit
        // supprimer la ligne — jamais une clé qui n'en est pas une.
        BREVO_API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR',
        BREVO_SENDER_EMAIL: 'no-reply@vocaneo.com',
        BREVO_SENDER_NAME: 'VALORUSH',
      },
    },
  ],
};
