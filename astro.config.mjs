import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

/**
 * The site is published from one repository and pulls each plugin's page out
 * of that plugin's own repository. `vendor/` is filled at build time by
 * scripts/fetch-plugins.mjs from plugins.lock.json — never committed.
 */
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://plugins.dataforte.net',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory'
  },
  image: {
    service: { entrypoint: 'astro/assets/services/sharp' }
  },
  integrations: [sitemap()],
  vite: {
    server: {
      // `--fragment` development copies a plugin's site/ into vendor/; allow
      // the symlinked stylesheet references markdown may produce.
      fs: { strict: false }
    }
  }
});
