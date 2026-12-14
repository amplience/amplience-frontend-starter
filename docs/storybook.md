[← Back](..)

# Storybook

The shared component library has its own Storybook for browsing or building components in isolation from the app.

1. Start Storybook\
   `pnpm sb` or `pnpm storybook`

2. View the results in a browser at\
   [http://localhost:6006](http://localhost:6006)

3. Optional: to run the stories as tests from Storybook's test panel, download its browser once\
   `pnpm storybook:browsers`\
   Re-run it after a Playwright upgrade if the panel reports a missing executable.
