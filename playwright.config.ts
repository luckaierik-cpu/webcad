import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'off',
  },
  // Tests run against the production build so the service worker / offline mode is real.
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }, testMatch: /desktop\.spec\.ts|common\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts|common\.spec\.ts/ },
    // "Ukážkový dielec" (part of npm test): the user's phone, portrait 412 × 915.
    // Ribbon layout at 360 / 384 / 412 px, portrait and landscape (part of npm test).
    { name: 'layout', use: { ...devices['Pixel 7'] }, testMatch: /ribbon\.spec\.ts/ },
    { name: 'sample', use: { ...devices['Pixel 7'], viewport: { width: 412, height: 915 } }, testMatch: /sample-part\.spec\.ts/ },
  ],
});
