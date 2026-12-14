// Story tests for the Storybook test panel (@storybook/addon-vitest). Unit tests
// (*.test.tsx) run from the root config. Browser mode because under jsdom
// @storybook/nextjs-vite aliases `react` in a way Node's ESM resolver rejects.

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [storybookTest({ configDir: '.storybook' })],
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
})
