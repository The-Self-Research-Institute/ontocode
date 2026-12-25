import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['**/*.{ts,tsx}'],
      exclude: ['test/**', 'node_modules/**', 'dist/**', 'coverage/**', '**/*.d.ts', '*.config.ts'],
      reporter: ['lcov', 'text-summary'],
      reportsDirectory: 'coverage',
    },
  },
  resolve: {
    dedupe: [
      'react', 'react-dom', 'd3', 'graphology', 'graphology-communities-louvain',
      'graphology-layout-forceatlas2', 'graphology-layout-noverlap', 'graphology-types', 'n3', 'sigma',
    ],
    alias: {
      '@': path.resolve(__dirname, './'),
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      'lucide-react': path.resolve(__dirname, 'node_modules/lucide-react'),
      vscode: path.resolve(__dirname, 'test/vscodeStub.ts'),
    },
  },
});
