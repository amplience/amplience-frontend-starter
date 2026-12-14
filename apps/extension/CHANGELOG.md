# Amplience Frontend Helper — Changelog

## 0.2.0 — 2026-12-14

Closes out the QL-83 skeleton.

- Badge flips to ON per tab when the page carries the `data-amplience-starter` bridge marker
- Brand, reset and container-guide helpers moved to `utils/page.ts`, with Vitest coverage
- `typecheck` script (part of the root `pnpm typecheck`); removed the `extensionApi` option WXT 0.20 dropped
- CI builds the extension zip as a workflow artefact
- README with build and load-unpacked steps

## 0.1.0 — 2026-06-23

Initial skeleton release (QL-83).

- WXT + TypeScript scaffold in `apps/extension`
- Manifest v3, PNG icons at 16/32/48/128px
- Placeholder popup: header with connection pill, feature list
- Background service worker: sets badge to OFF on install
- Content script stub: injected into localhost and `*.vercel.app`
- Static host grants for dev; `optional_host_permissions` for custom demo domains
