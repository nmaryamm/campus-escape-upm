import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    fs: {
      // Vite's defaults, plus our database and puzzle answers.
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/{data,db,services}/**'],
    },
  },
  // three.js makes up most of the bundle, so the default 500 kB warning is noise.
  build: {
    chunkSizeWarningLimit: 900,
    // Two pages: the game, and the admin panel (admin.html).
    rolldownOptions: { input: { main: 'index.html', admin: 'admin.html' } },
  },
});
