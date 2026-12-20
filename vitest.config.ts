import { defineConfig } from 'vitest/config';

// Unit tests run in plain Node: geometry, model and tools have no DOM dependencies.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
