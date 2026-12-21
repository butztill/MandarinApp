import { defineConfig } from 'vitest/config';

// Eigene, schlanke Konfiguration für die Tests (ohne PWA- und React-Plugins)
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
  },
});
