# Amplience Frontend Helper

A browser extension (Chrome, Manifest V3) for demoing Amplience Frontend Starter sites. Built with [WXT](https://wxt.dev).

## What it does today

- **Brand switcher** — restyles the open page with any of the reference brands in `packages/theme/src/tokens.css`. The brand list is hardcoded for now (interim until the bridge, QL-84).
- **Container guides** — outlines layout containers by max-width so spacing issues are easy to spot.
- **Badge** — shows `ON` on pages carrying the Frontend Starter bridge marker (`data-amplience-starter` on `<html>`), `OFF` elsewhere.

Preferences persist across page loads.

## Build

```sh
pnpm --filter @amplience/frontend-starter-extension build   # → apps/extension/.output/chrome-mv3
pnpm --filter @amplience/frontend-starter-extension zip     # → apps/extension/.output/*.zip
pnpm --filter @amplience/frontend-starter-extension dev     # live-reloading dev build
```

CI builds the zip on every run and attaches it to the workflow as an artefact.

## Install (unpacked)

1. Run the build above.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose `apps/extension/.output/chrome-mv3`.

## Permissions

The extension runs on `localhost` and `*.vercel.app` out of the box. Any other demo domain is an optional permission, and Chrome asks once per origin.

See [CHANGELOG.md](CHANGELOG.md) for release history.
