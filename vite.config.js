import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        cleanupOutdatedCaches: true,
        // The admin panel is big and only the owner uses it: do not make every
        // customer download it in the background on their first visit.
        globIgnores: ['**/AdminDashboard-*.js'],
        navigateFallbackDenylist: [/^\/(robots\.txt|sitemap\.xml|google[\w-]*\.html|CNAME)$/],
        runtimeCaching: [
          {
            // Catalog pictures never change (every upload gets a new random name),
            // so keep them on the phone: repeat visits show them instantly, even offline.
            urlPattern: ({ url }) => url.pathname.includes('/storage/v1/object/public/gallery-images/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'catalog-images',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        name: 'Janu Print | Fab',
        short_name: 'Janu Print',
        description: 'Custom Printed T-Shirts & Apparel Store',
        theme_color: '#0b484c',
        background_color: '#fffef9',
        display: 'standalone',
        icons: [
          {
            src: '/janu-print-fab.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
})