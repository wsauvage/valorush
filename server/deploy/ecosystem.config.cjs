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
      },
    },
  ],
};
