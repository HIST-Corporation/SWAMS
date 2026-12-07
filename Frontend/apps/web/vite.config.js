import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * App build (Section 6) + PWA shell (Section 11 rule 8).
 *
 * API target: the real backend in `Backend/` serves `/api/v1` on `localhost:4000`.
 * The dev server proxies `/api` there, so the app talks to the backend with no
 * configuration and the httpOnly refresh cookie stays same-origin.
 *
 * Mock layer: MSW is an explicit opt-in (`VITE_MOCK=1`), not the default. When
 * the build does not opt in, the mock entry is swapped for a `null` stub before
 * Rollup ever sees it, so MSW and every fixture behind it are absent from the
 * bundle (no chunk, no download), and `public/mockServiceWorker.js` is not
 * copied into `dist`. `scripts/check-no-mock-layer-in-build.mjs` proves both.
 *
 * The service worker is production-only (`devOptions.enabled: false`) and uses
 * `registerType: 'prompt'` — a new version waits behind the update toast
 * (`shell/PwaUpdater.jsx`) and never swaps under a user mid-punch.
 *
 * Caching policy: the app shell (js/css/html/fonts/icons) is precached so the
 * app opens offline; `/api/**` and MSW's own worker are never cached — REST is
 * truth (§5) and the offline path is the punch queue (§7.2), not stale reads.
 */
function withoutMockLayer() {
  let outDir = null;
  return {
    name: 'swams-without-mock-layer',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      const from = importer?.replace(/\\/g, '/') ?? '';
      if (source === './browser.js' && from.endsWith('/src/mocks/index.js')) {
        return '\0swams-mock-layer-disabled';
      }
      return null;
    },
    load(id) {
      if (id === '\0swams-mock-layer-disabled') return 'export const worker = null;\n';
      return null;
    },
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    // Vite copies `public/` verbatim; MSW's worker must not reach a deployable
    // artifact unless the build opted into mocks.
    closeBundle() {
      const worker = resolve(outDir, 'mockServiceWorker.js');
      if (existsSync(worker)) rmSync(worker, { force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const mocksEnabled = env.VITE_MOCK === '1';

  return {
    plugins: [
      react(),
      mocksEnabled ? null : withoutMockLayer(),
      VitePWA({
        registerType: 'prompt',
        // Registration happens in `PwaUpdater` via `virtual:pwa-register/react`
        // so the update/install toasts live in one component.
        injectRegister: false,
        includeAssets: ['icons/*.svg'],
        manifest: {
          name: 'SWAMS — Smart workflow and attendance',
          short_name: 'SWAMS',
          description: "Attendance, leave and work for Nepal's SMEs — online or offline.",
          id: '/',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#F4F5F9',
          // Static default; the in-page <meta theme-color> follows the active
          // theme via the pre-paint script in index.html.
          theme_color: '#F4F5F9',
          lang: 'en',
          icons: [
            { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            {
              src: '/icons/icon-maskable.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,woff2}'],
          // MSW's worker ships in public/ and must stay network-fetched, or a
          // stale mock worker would outlive the mocks it was built with.
          globIgnores: ['**/mockServiceWorker.js'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/mockServiceWorker\.js$/],
          cleanupOutdatedCaches: true,
          // Prompt-driven updates: never skipWaiting behind the user's back.
          clientsClaim: false,
          skipWaiting: false,
          runtimeCaching: [
            { urlPattern: ({ url }) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly' },
          ],
        },
        devOptions: { enabled: false },
      }),
    ].filter(Boolean),
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        // The real Express API (Backend/src/server.js :4000). Same-origin proxy
        // keeps the httpOnly refresh cookie working without CORS workarounds.
        // Mock-first dev is opt-in: `?mock=1` in the browser or VITE_MOCK=1.
        '/api': {
          target: 'http://localhost:4000',
          changeOrigin: true,
        },
        '/health': {
          target: 'http://localhost:4000',
          changeOrigin: true,
        },
      },
    },
    test: {
      // jest-dom matchers, RTL cleanup and the jsdom shims; each suite still
      // picks its own environment with `@vitest-environment`.
      setupFiles: ['./src/test/setup.js'],
      // Playwright's specs live here too and belong to `npm run e2e`.
      exclude: [...configDefaults.exclude, 'e2e/**'],
    },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 400,
    },
  };
});
