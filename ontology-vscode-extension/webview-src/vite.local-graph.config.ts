import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: { dedupe: ['react', 'react-dom', 'lucide-react', 'd3'] },
  build: {
    outDir: 'dist/local-graph',
    emptyOutDir: true,
    lib: {
      entry: path.resolve(__dirname, 'localGraph.tsx'),
      formats: ['iife'],
      name: 'ontocodeLocalGraph',
      fileName: () => 'graph.js',
    },
  },
});
