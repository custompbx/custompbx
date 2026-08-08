import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  workers: 1,
  reporter: process.env['CI'] ? [['line'], ['html', {open: 'never'}]] : 'line',
  use: {
    baseURL: 'http://127.0.0.1:4200/cweb/',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: {width: 1440, height: 1000},
  },
  webServer: {
    command: 'npm run start -- --host 0.0.0.0 --port 4200',
    url: 'http://127.0.0.1:4200/cweb/login',
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
  },
});
