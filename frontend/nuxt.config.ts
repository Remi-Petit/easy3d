// https://nuxt.com/docs/api/configuration/nuxt-config

// Liste des langues : `frontend/i18n/locales.json` est la **seule** source
// (config Nuxt, test de couverture, ligne du README). Ajouter une langue =
// un fichier dans `i18n/locales/` + une entrée ici.
import i18nConfig from './i18n/locales.json'

// Version affichée dans la sidebar. `frontend/package.json` fait foi : il est
// tenu à jour avec `backend/Cargo.toml` par `scripts/bump-version.mjs`, et le
// workflow de release refuse un tag qui divergerait de l'un des deux.
import pkg from './package.json'

export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxtjs/i18n'],
  // Serveur de dev en IPv4 : `nuxt dev` écoute sur `localhost`, que Windows
  // résout en `::1` d'abord → socket injoignable depuis Chromium (la boucle
  // IPv6 y est refusée sur cette machine). 127.0.0.1 est joignable partout.
  devServer: { host: '127.0.0.1' },
  devtools: { enabled: true },
  css: ['~/assets/css/main.css'],
  // L'app est en thème sombre permanent : pas de bascule clair/sombre (sinon
  // les composants Nuxt UI arriveraient en clair au premier rendu).
  ui: { colorMode: false },
  app: {
    head: {
      htmlAttrs: { class: 'dark' },
      // Icône de l'onglet (voir `public/favicon.svg`) : le logo de la sidebar,
      // en SVG — net à 16 px comme à 512, et un seul fichier à livrer. Sans
      // elle, le navigateur affichait sa page blanche générique.
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  // Internationalisation. La langue vit dans un cookie, pas dans l'URL
  // (`no_prefix`) : les liens internes, le partage et les routes
  // `/fichier/<rel>` restent inchangés en changeant de langue.
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: i18nConfig.defaultLocale,
    // Messages dans `frontend/i18n/locales/` (résolus depuis `restructureDir`,
    // qui vaut `<rootDir>/i18n`). `language` sert au SEO et aux formats
    // (`n()`, `d()`, temps relatif), `name` au sélecteur de langue.
    locales: i18nConfig.locales,
    // Le cookie est lu par le serveur : la langue est donc déjà bonne dans le
    // HTML rendu par SSR, sans bascule visible à l'hydratation.
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'easy3d_lang',
      fallbackLocale: i18nConfig.defaultLocale,
      redirectOn: 'root',
      alwaysRedirect: false,
    },
  },
  runtimeConfig: {
    // URL du backend Rust (axum).
    // Priorité : NUXT_HPCCAT_API_BASE, sinon NUXT_HPCCAT_API_PORT,
    // sinon défaut 8090.
    hpccatApiBase:
      process.env.NUXT_HPCCAT_API_BASE ||
      `http://127.0.0.1:${process.env.NUXT_HPCCAT_API_PORT || '8090'}`,
    public: {
      // Version du projet, telle quelle dans l'interface (pied de sidebar).
      version: pkg.version,
      // Dépôt du projet : cible de l'icône GitHub posée à côté de la version
      // (voir `layouts/default.vue`). Surchargeable pour un fork ou un miroir
      // hébergé ailleurs, l'interface ne doit pas renvoyer vers l'amont.
      repoUrl: process.env.NUXT_PUBLIC_REPO_URL || 'https://github.com/Remi-Petit/easy3d',
      // Base WebSocket vue par le navigateur. Vide par défaut : les connexions
      // visent l'origine qui sert l'interface, Nitro relayant `/ws` et
      // `/collab/*` vers le backend (voir `server/routes/`). À poser seulement
      // si le temps réel doit être joint sur un autre hôte que l'interface.
      hpccatWsBase: process.env.NUXT_PUBLIC_HPCCAT_WS_BASE || '',
      // Adresse **publique** du serveur MCP (le backend, chemin `/mcp`). Nitro
      // ne relaie pas `/mcp` : l'interface ne peut donc pas la déduire de sa
      // propre origine, contrairement au temps réel. Vide = « déduite du port
      // publié par le compose livré » (voir `utils/mcp.ts`) ; un déploiement qui
      // publie l'API ailleurs doit la poser, sans quoi l'adresse montrée serait
      // fausse.
      hpccatMcpBase: process.env.NUXT_PUBLIC_HPCCAT_MCP_BASE || '',
      // Page de **développement** (`/dev/login`) : propose les comptes du
      // royaume Keycloak et démarre un vrai flux SSO pour celui qu'on choisit
      // (`login_hint`). Absent = la page et sa route répondent 404 ; le compose
      // de développement la pose quand on bascule sur Keycloak (voir
      // `docker/keycloak/README.md`).
      devLogin: process.env.NUXT_PUBLIC_DEV_LOGIN === '1',
    },
  },
  // Le temps réel (catalogue `/ws`, notes `/collab/*`) est relayé par Nitro
  // vers le backend (voir `server/routes/`) : sans ce drapeau, Nitro refuse
  // l'upgrade et les deux routes répondent 426.
  nitro: {
    experimental: {
      websocket: true,
    },
  },
  compatibilityDate: '2026-08-28',
})
