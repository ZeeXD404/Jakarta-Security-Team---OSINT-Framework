import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { jstObfuscatorPlugin } from './scripts/viteObfuscator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      jstObfuscatorPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        workbox: {
          navigateFallbackDenylist: [/^\/api\//],
          globIgnores: ['**/*.mmdb', '**/assets/db/**', '**/assets/ocr/**', '**/assets/pdf/**', '**/assets/dc-decorations/**', '**/assets/discord-nameplates/**', '**/assets/vip-chibi/**'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024
        },
        manifest: {
          name: 'JST-OSINT V.1',
          short_name: 'JST-OSINT',
          description: 'Platform Intelijen Sumber Terbuka (OSINT) & Forensik Digital JakartaSecTeam.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png'
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png'
            }
          ]
        }
      })
    ],
    build: {
      minify: false,
      sourcemap: false,
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'vendor-firebase';
            if (id.includes('/pdfjs-dist/')) return 'vendor-pdfjs';
            if (id.includes('/tesseract.js/')) return 'vendor-tesseract';
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'vendor-react';
            if (id.includes('/lucide-react/')) return 'vendor-lucide';
            if (id.includes('/framer-motion/') || id.includes('/motion/')) return 'vendor-motion';
            if (id.includes('/hls.js/')) return 'vendor-media';
            if (id.includes('/libphonenumber-js/')) return 'vendor-phone';
            return 'vendor-libs';
          }
        }
      }
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
