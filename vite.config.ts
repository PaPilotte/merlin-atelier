import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter({ out: 'build' }),
      // CSP stricte pour l'application elle-même. Les simulations HTML libres ont leur propre
      // politique, servie par /bac-a-sable/<slug> dans un iframe isolé.
      csp: {
        mode: 'auto',
        directives: {
          'default-src': ['self'],
          'script-src': ['self'],
          'style-src': ['self', 'unsafe-inline'],
          'img-src': ['self', 'data:', 'blob:'],
          'media-src': ['self', 'blob:'],
          'font-src': ['self', 'data:'],
          'connect-src': ['self'],
          'frame-src': ['self'],
          'worker-src': ['self', 'blob:'],
          'object-src': ['self'],
          'base-uri': ['self'],
          'frame-ancestors': ['self']
        }
      }
    })
  ],
  ssr: { external: ['better-sqlite3', 'sharp'] },
  test: { include: ['src/**/*.test.ts'] }
});
