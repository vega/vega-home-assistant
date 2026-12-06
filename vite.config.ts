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
      // Home Assistant loads a card as a single resource.
      output: {inlineDynamicImports: true},
    },
  },
});
