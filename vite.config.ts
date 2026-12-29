import { defineConfig } from 'vite';
import { env } from 'node:process';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  define: {
    __NOOKLY_RELEASE__: JSON.stringify(env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Nookly — Accommodation',
        short_name: 'Nookly',
        description: 'Find, save and manage accommodation with Nookly.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0061FF',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        skipWaiting: false,
        clientsClaim: true,
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf}'],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.destination === 'image' && url.origin !== self.location.origin && !/^(tile\.openstreetmap\.org|server\.arcgisonline\.com)$/.test(url.hostname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'nookly-property-images-v1',
              expiration: { maxEntries: 120, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
});
