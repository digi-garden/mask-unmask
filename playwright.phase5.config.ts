import { defineConfig, devices } from '@playwright/test';

const DEFAULT_URL = 'https://staging.circle-note.com';
const provided = process.env.CIRCLE_NOTE_STAGING_URL ?? DEFAULT_URL;
const target = new URL(provided);
if (provided !== DEFAULT_URL && provided !== DEFAULT_URL + '/') {
  throw new Error('Phase 5 requires the approved CircleNote staging URL');
}

export default defineConfig({
  testDir: './tests/phase5',
  fullyParallel: false,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: target.origin,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
