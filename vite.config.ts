import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/family-kitchen/'
const useHttp = process.env.VITE_HTTP === '1'
/** Bumped every production build so clients can detect a stale GH Pages / SW cache. */
const buildId = `${Date.now()}`

function absolutePublicIconPaths(): Plugin {
  return {
    name: 'absolute-public-icon-paths',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        .replaceAll('href="favicon.png"', `href="${base}favicon.png"`)
        .replaceAll('href="app-icon.svg"', `href="${base}app-icon.svg"`)
        .replaceAll('href="apple-touch-icon.png"', `href="${base}apple-touch-icon.png"`)
    },
  }
}

export default defineConfig({
  define: {
    __FK_BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    ...(useHttp ? [] : [basicSsl()]),
    absolutePublicIconPaths(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.png',
        'app-icon.svg',
        'apple-touch-icon.png',
        'icons/apple-touch-icon.png',
      ],
      manifest: {
        id: base,
        name: 'Family Kitchen',
        short_name: 'Kitchen',
        description: 'Co-op kitchen party game — pass ingredients, plate orders, survive the rush.',
        theme_color: '#1a0f0a',
        background_color: '#1a0f0a',
        display: 'standalone',
        orientation: 'landscape',
        scope: base,
        start_url: base,
        icons: [
          {
            src: `${base}apple-touch-icon.png`,
            sizes: '180x180',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${base}icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${base}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${base}icons/icon-512-maskable.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: `${base}index.html`,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,woff2,ogg}'],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  base,
  server: {
    host: true,
    proxy: {
      // Same-origin analytics during vite HTTPS/HTTP so phones can POST without CORS/mixed-content pain
      '^/family-kitchen/api/analytics': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/family-kitchen\/api\/analytics/, '') || '/',
      },
    },
  },
})
