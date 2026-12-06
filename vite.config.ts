import {defineConfig} from 'vite';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    target: 'es2022',
    lib: {
      entry: 'src/vega-card.ts',
      formats: ['es'],
      fileName: () => 'vega-card.js',
    },
    rollupOptions: {
      // Vega is a separate chunk that the card loads on demand. HACS downloads every .js file of a release.
      output: {chunkFileNames: 'vega-card-[name]-[hash].js'},
    },
  },
});
