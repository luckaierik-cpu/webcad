import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

// BASE_PATH is set by the GitHub Pages workflow (e.g. "/webcad/").
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        penTest: fileURLToPath(new URL('./pen-test/index.html', import.meta.url)),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      // Icons are already precached by globPatterns.
      includeManifestIcons: false,
      manifest: {
        name: 'WebCAD',
        short_name: 'WebCAD',
        description: 'Webová 2D CAD aplikácia',
        lang: 'sk',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#1e1e1e',
        theme_color: '#1e1e1e',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Take control on the first visit so the app works offline immediately (no reload needed).
        // New versions still wait for the user's confirmation (registerType: 'prompt').
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        // The diagnostic page is a separate document, never replaced by the app shell.
        navigateFallbackDenylist: [/\/pen-test\//],
      },
    }),
  ],
});
