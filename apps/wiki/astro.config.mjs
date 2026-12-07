// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  i18n: {
    locales: ['fr', 'en'],
    defaultLocale: 'fr',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: true },
  },
  redirects: { '/': '/fr/' },
  trailingSlash: 'always',
  // Bind to an explicit IPv4 address: by default Astro listens on [::1] only, and on
  // Windows a browser trying 127.0.0.1 first waits ~2 s for the refused connection.
  server: { host: '127.0.0.1' },
});
