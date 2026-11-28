import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

// base './' : la carpeta dist/ funciona en cualquier ruta del servidor, sin configurar nada.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  optimizeDeps: { exclude: ['manifold-3d'] },
});
