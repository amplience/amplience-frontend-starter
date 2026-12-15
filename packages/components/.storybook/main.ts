import type { StorybookConfig } from '@storybook/nextjs-vite'

/**
 * Storybook configuration for @amplience/frontend-starter-components.
 *
 * Framework: @storybook/nextjs-vite (Storybook 11)
 *   - Official framework for Next.js + Vite (recommended over experimental-nextjs-vite)
 *   - Handles next/image and next/link automatically — no manual mocks needed
 *   - Vite builder aligns with the Vitest-based test stack (ADR-0006)
 *
 * See ADR-0005 for builder and convention decisions.
 */
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: [
    '@storybook/addon-docs',
    '@storybook/addon-vitest',
    '@storybook/addon-a11y',
    '@storybook/addon-mcp',
    '@storybook/addon-links',
  ],
  framework: {
    name: '@storybook/nextjs-vite',
    options: {},
  },
  storySorts: [{ order: ['Intro', 'Atoms', 'Molecules', 'Organisms', 'Templates', 'Pages'] }],
  // `docs.autodocs` no longer exists as an option — autodocs-by-tag is the
  // built-in behaviour now, driven by the `autodocs` tag on stories.
}

export default config
