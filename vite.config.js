import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        lobby: resolve(__dirname, 'index.html'),
        billboard: resolve(__dirname, 'BillBoardTakeover/index.html'),
      },
    },
  },
});
