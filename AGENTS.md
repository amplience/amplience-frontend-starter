# AGENTS.md

Context for AI coding agents (Claude Code, Cursor, Copilot, Codex and others) working in this repo. People are welcome to read it too. The human-facing docs live in [`docs/`](docs) and the [README](README.md); this file points into them rather than repeating them.

## What this is

Amplience Frontend Starter is an open-source Next.js frontend for Amplience CMS. Pages, navigation, layouts and brand styling all come from content: a recursive renderer walks the content tree and dispatches each item on its `_meta.schema` to a registered component. [`docs/index.md`](docs/index.md) has the overview.

## Repo shape

A pnpm workspace (`apps/*`, `packages/*`), with packages scoped `@amplience/frontend-starter-*`.

| Path                       | What it holds                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `apps/web`                 | The Next.js site (App Router)                                                                |
| `apps/environment-manager` | Local GUI for connecting hubs and switching content sources (`pnpm env-manager`)             |
| `apps/extension`           | Browser extension for Frontend Starter sites                                                 |
| `packages/components`      | Atomic-design component library, with Storybook                                              |
| `packages/content`         | The `ContentClient` port, its SDK and mock adapters, and the fixture sets                    |
| `packages/hub-management`  | Hub configuration as code: schemas, content types, extensions, settings, webhooks and flows  |
| `packages/theme`           | Design tokens as CSS custom properties                                                       |
| `packages/types`           | Shared schema and prop types                                                                 |
| `packages/config`          | Shared ESLint, Prettier, Vitest and lint-staged presets, consumed by every workspace package |
| `packages/automation`      | Scripts for demo infrastructure                                                              |

Every terminal command, and its Environment Manager equivalent, is in [`docs/commands.md`](docs/commands.md).

## Toolchain

- **pnpm 9.15.4 and Node 22.22.1+.** `.npmrc` sets `engine-strict=true`, so an install on the wrong versions fails straight away rather than drifting later. `node_modules` is strict (no phantom hoisting).
- **TypeScript** runs from a strict shared baseline in [`tsconfig.base.json`](tsconfig.base.json): `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` are all on, so indexed reads come back possibly `undefined` and optional properties can't be set to `undefined` explicitly.
- **ESLint** is type-aware through typescript-eslint's `projectService`. Unused imports and variables are wrapped by a local no-autofix fork ([`packages/config/no-autofix-local.js`](packages/config/no-autofix-local.js)): they block the commit and CI through `--max-warnings=0`, but `--fix` never deletes them. `pnpm lint:cleanup` sets `ESLINT_DISABLE_NO_AUTOFIX_WRAPPER=1` for a deliberate bulk clean-up. [CONTRIBUTING](CONTRIBUTING.md) has the detail.
- **Prettier** sorts imports and formats everything, Markdown and JSON fixtures included.
- **Styling** is CSS Modules over design tokens from `packages/theme`, with no Tailwind. Component CSS reads values through `var(--…)` so brand overlays and CMS custom CSS cascade through. See [`docs/theming.md`](docs/theming.md).
- **`next-env.d.ts`** is gitignored, following Vercel's recommendation, as Next.js regenerates it on every dev, build and typegen run.

## Checks

The Husky pre-commit hook runs lint-staged (Prettier and ESLint on staged files) and regenerates the docs fixtures when `docs/*.md` or the README is staged. CI runs:

```bash
pnpm typecheck && pnpm lint && pnpm format:check && pnpm test:coverage
```

CI also fails if `pnpm docs:generate` leaves a diff, and a separate workflow scans for secrets with gitleaks.

## Things that aren't obvious from the code

- **Adding a content type touches several lists.** The schema body goes in `packages/hub-management/content-type-schemas/schemas/`, with a same-named pointer file one level up (the file dc-cli actually imports). It's registered in `schemaManifest` in `packages/hub-management/src/index.ts`, and the content-type count asserted in `packages/hub-management/src/fixtures.test.ts` goes up by one. The full checklist is under "Adding a content type" in [`docs/content-types.md`](docs/content-types.md).
- **Fixture IDs are derived, not invented.** Each fixture's ID is a hash of its set name and file path ([`packages/content/scripts/lib/fixture-id.mjs`](packages/content/scripts/lib/fixture-id.mjs)). After adding or moving fixture files, `pnpm fixtures:ids` re-stamps them; it reports "0 re-minted" when everything is already right.
- **The mock content source imports fixtures statically.** It can't scan the disk, so a new fixture file also needs an import and an entry in its set's module under `packages/content/src/mock/sets/`. At runtime a missing one just loads as nothing; `fixture-ids.test.ts` is what catches it.
- **Navigation has two parallel menus.** The hierarchy menu (`site-hierarchy-menu-*`) is the one that renders; its children are ordered by `_meta.hierarchy.position` and listed in `_hierarchy/manifests.json`, and the two have to agree. Positions are 128-character sort keys, unique per parent: sibling _i_ is `'g'*i + 'O' + '~'*(127-i)`. The flat menu (`site-menu-*`) isn't rendered but is seeded to hubs, so it's kept in step.
- **Docs pages are generated.** The Markdown in `docs/` is the source for the site's `/docs` pages. `pnpm docs:generate` (or the pre-commit hook) rewrites the generated fixtures; they aren't edited by hand.
- **`apps/web` reads `apps/web/.env`, which the Environment Manager writes.** Next.js ranks `.env.local` above `.env`, so a stray `.env.local` silently overrides whatever the Environment Manager sets. `.env` files and `amplience.config.json` hold people's own hub credentials, are gitignored, and aren't recreated by git if lost.
- **Local fixture sets** in `packages/content/fixtures/local/` are gitignored and read once when `next dev` starts, so a regenerated set needs a dev-server restart. The checked-in sets are `frontend-starter`, `anyafinn` and `bare-bones`.
- **Leftover `quadratic` names are deliberate.** The project was renamed from Quadratic Lite, but identifiers that seeded hubs depend on kept the old name: the schema URIs (`https://quadratic.amplience.com/v2/…`), the `quadraticdemo` DAM account, the `Quadratic — ` prefix on seeded webhooks (sync matches on it), the dc-cli import maps (`~/.amplience/imports/quadratic-<hub>.json`) and the `introducing-quadratic-dynamic-hero*` placeholder images. Renaming any of them means re-keying or re-seeding hubs. When updating the GitHub slug, match on `github.com/amplience/…`, since a bare `amplience/frontend-starter` also matches every package name.
- **Hub imports upsert, they don't prune.** `pnpm hub:import` adds and updates, but content removed from the fixtures stays on a hub that was seeded earlier.

## Skills

Agent skills for content-type schemas, Workforce flows and brand fixture sets are in [`.claude/skills`](.claude/skills). [`docs/skills.md`](docs/skills.md) describes what each one does.
