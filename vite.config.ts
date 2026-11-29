import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Vercel serwuje aplikację z głównego adresu (/), GitHub Pages z podkatalogu /Italiano-/
export default defineConfig({
  base: process.env.VERCEL ? '/' : '/Italiano-/',
  define: {
    __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
  build: {
    // biblioteki w osobnych plikach: zmiana kodu aplikacji nie wymusza ponownego pobierania Reacta i Supabase
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon-32.png', 'apple-touch-icon.png', 'logo-white.png', 'push-sw.js'],
      manifest: {
        name: 'Parliamo — nauka włoskiego',
        short_name: 'Parliamo',
        description: 'Nauka włoskiego z adaptacyjnymi powtórkami i AI',
        lang: 'pl',
        theme_color: '#1d4fa0',
        background_color: '#1d4fa0',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // polityka prywatności to osobna strona, nie widok aplikacji
        navigateFallbackDenylist: [/^\/polityka-prywatnosci/],
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            // nagrania wymowy z Supabase Storage — działają też offline po pierwszym odsłuchaniu
            urlPattern: /\/storage\/v1\/object\/public\/tts\/.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'tts', expiration: { maxEntries: 3000, maxAgeSeconds: 31536000 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 31536000 } },
          },
        ],
      },
    }),
  ],
});
