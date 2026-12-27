import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/test/**',
        'node_modules/**',
      ],
      // A floor about two points under the real numbers (December 2026), so coverage can't quietly drop.
      // It is for the whole suite: a run of a few files with coverage on always falls short of it.
      thresholds: {
        statements: 83,
        branches: 82,
        functions: 78,
        lines: 83,
      },
    },
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // With coverage on, CI takes 7.5 s for the slowest test (it opens the list of 819 themes twice).
    testTimeout: 30000,
    hookTimeout: 10000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
