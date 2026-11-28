import { defineConfig, devices } from '@playwright/test';

// Testy interfejsu na zbudowanej aplikacji (vite preview), w widoku telefonu.
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://localhost:4173/Italiano-/',
    ...devices['Pixel 7'],
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/Italiano-/',
    reuseExistingServer: !process.env.CI,
  },
});
