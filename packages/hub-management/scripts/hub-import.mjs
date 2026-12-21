#!/usr/bin/env node
/**
 * INTERIM (QL-92) — dc-cli import wrapper, superseded by the automation
 * CLI's `frontend-starter schemas push` when QL-58 lands (ADR-0012). The file
 * layout it imports is the layout that CLI will adopt, so retiring this
 * script changes the verb, not the content.
 *
 * Usage:  node scripts/hub-import.mjs [settings|schemas|types|extensions|content|webhooks|schemas-and-types|all]
 *                                     [--set <fixture set>]
 *         `schemas-and-types` runs schemas, then types.
 *
 * Only the content step varies by fixture set; the model is shared, so the
 * other steps run once however many sets a hub carries.
 *
 * Import order matters and the script owns it — it mirrors dc-cli's own
 * `hub clone` pipeline (settings → schema → type → extension → content):
 *
 *   1. settings — settings/*.json: preview devices, locales and the
 *                 workflow states, staged with one schedule-preview
 *                 application per web app (ADR-0028). Workflow states come first because both
 *                 the content items and the dashboard extensions reference
 *                 them by id, and dc-cli mints a fresh id per state on each
 *                 new hub — recording the source→target pairing in a
 *                 mapping file the extensions step then reads.
 *   2. schemas  — content-type-schemas/ (partials first is not required;
 *                 dc-cli resolves $refs after registration)
 *   3. types    — content-types/, staged with `${hub}` substituted, then
 *                 imported with --sync so visualization changes reach
 *                 already-registered types
 *   4. extensions — extensions/*.json, staged with hub-independent tokens
 *                 resolved: `${repo:content}` → the content repo, and
 *                 `${status:Label}` → the workflow-state id the settings
 *                 step just created for that label. Depends on settings.
 *   5. webhooks — webhooks/*.json, expanded once per configured web app and
 *                 pushed through the Management API (NOT dc-cli — see below).
 *                 Nothing on the hub depends on a webhook (it points outward,
 *                 at a deployment), so its position is free; it sits here to
 *                 match the order the Environment Manager lists resources in.
 *                 One consequence of being before content: the content step
 *                 publishes, so a seed fires the webhooks it just created —
 *                 harmless (a revalidate is idempotent and cheap) and useful,
 *                 since a wrong secret shows up in the hub's delivery log
 *                 during the seed rather than the next time an editor
 *                 publishes.
 *   6. content  — every repository's fixtures in one dc-cli run, staged as
 *                 <repository label>/<site name>/… (keeping the fixture
 *                 directory as a folder only where two share a
 *                 repository: components/ and pages/). Without
 *                 --baseRepo, dc-cli matches each top-level folder to a
 *                 repository by label and builds one dependency tree across
 *                 all of them: it imports leaves first, resolves circular
 *                 links itself, and publishes only once everything is in.
 *                 The site-name folder keeps each set's items together, so
 *                 several sets on one hub don't merge into shared folders.
 *
 * The webhooks step is the one step that doesn't wrap dc-cli.
 * `dc-cli webhook import` discards the top-level `secret` (the HMAC signing
 * key) and filters out every header marked `"secret": true` before creating
 * the webhook — which is exactly the credential a protected endpoint needs,
 * so a webhook seeded through dc-cli arrives unauthenticated and 401s on
 * every delivery. `dc-management-sdk-js` is already a direct dependency here,
 * so the step uses the API directly: secrets survive, `active: false` becomes
 * expressible, and identity is the webhook's label rather than a mapping
 * file. See webhooks/README.md.
 *
 * The content import passes one explicit --mapFile per hub
 * (~/.amplience/imports/quadratic-<hubName>.json). The map records only
 * fixture id → hub id pairs, never a repository or folder, so it carries over
 * unchanged between import strategies. It is what makes re-runs update items
 * in place rather than duplicate them.
 *
 * dc-cli exits 0 on some import failures (e.g. LINKED_CONTENT_ITEMS_NOT_
 * FOUND aborts), so this script also scans dc-cli's output and fails the
 * run when an ERROR line went past.
 *
 * Configuration comes from the environment — the package scripts load
 * `packages/hub-management/.env` when present (node --env-file-if-exists; see
 * .env.example), and plain exported variables work the same way:
 *
 *   AMPLIENCE_HUB_NAME       hub name — visualization URIs + map-file name
 *   SITE_NAME                the site namespace the seeded keys live under
 *                            (ADR-0014) — fixtures are authored under their
 *                            own set's name (<set>/…) and the content step
 *                            re-prefixes them to <SITE_NAME>/… while staging,
 *                            the same way the types step fills ${hub}.
 *                            Defaults to the set's own name (ADR-0019 amends
 *                            ADR-0014), which the web app applies too — so a
 *                            hub carrying one set agrees with its deployment
 *                            without either being set. Set it explicitly to
 *                            seed a set under a different name, which is how
 *                            a partner gets the starter content under theirs.
 *   FIXTURE_SET              which set the content step seeds (ADR-0019).
 *                            `--set` wins over it. With neither, and more
 *                            than one set on disk, a terminal is asked and
 *                            anything else takes the default. Separate from
 *                            SITE_NAME on purpose: one says which content,
 *                            the other says which namespace it lands in.
 *   LOCALHOST_URL            localhost origin — fills ${localhostUrl} in viz URIs (default: http://localhost:3000)
 *   AMPLIENCE_REPO_CONTENT   repository id for pages + components (content step).
 *                            Each configured repository's label must be unique
 *                            on the hub — dc-cli matches repositories by label.
 *   AMPLIENCE_REPO_SLOTS     repository id for slots (content step)
 *   AMPLIENCE_REPO_PRODUCTS  optional — repository id for products (types +
 *                            content steps). Unset, products seed into the
 *                            content repo. Set, the types step also needs
 *                            AMPLIENCE_CLIENT_ID/SECRET to read its name.
 *   AMPLIENCE_CLIENT_ID      ┐ optional — when all three are set they're
 *   AMPLIENCE_CLIENT_SECRET  │ passed to dc-cli; otherwise dc-cli's own
 *   AMPLIENCE_HUB_ID         ┘ active configuration is used. The webhooks
 *                            step is the exception: it calls the Management
 *                            API directly, so it needs all three explicitly
 *                            and says so rather than falling back silently.
 *   AMPLIENCE_REVALIDATE_SECRET  fills ${secret:revalidate} in webhook
 *                            definitions — the shared secret the deployment's
 *                            /api/revalidate-* routes check. Unset means the
 *                            webhooks needing it are skipped with a warning,
 *                            never seeded unauthenticated.
 *
 * Items are imported with --publish (QL-92 decision): the production
 * delivery path serves them immediately, so QL-44/45 never meet
 * unpublished content. The staging VSE serves latest either way.
 */
import { spawn } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DynamicContent, Webhook } from 'dc-management-sdk-js'

import {
  collapseFields,
  fieldInventory,
  offPaths,
  resolveFieldLocalisation,
  withFieldLocalisation,
} from './lib/field-localisation.mjs'
import {
  availableSets,
  chooseSet,
  DEFAULT_FIXTURE_SET,
  positional,
  resolveSetName,
  setDirFor,
  setFromArgv,
} from './lib/fixture-sets.mjs'
import { describeLocaleFilter, filterLocales } from './lib/locales.mjs'
import {
  missingApplications,
  previewApplications,
  withPreviewApplications,
} from './lib/preview-apps.mjs'
import {
  commercetoolsSettings,
  mainAudienceSource,
  mainPim,
  needsCommercetools,
  seedsContentType,
  withProductPickers,
} from './lib/product-pickers.mjs'
import { alreadyMapped, moveProductItems, withProductsRepo } from './lib/products.mjs'
import { repositoryFolders } from './lib/repositories.mjs'
import {
  buildStatusMap,
  EXTENSION_INSTANCE_FIELDS,
  resolveTokens,
  stripFields,
} from './lib/resolve-placeholders.mjs'
import { inVisualizer, thumbnailSite, withWebAppVisualizations } from './lib/visualizations.mjs'
import {
  diffWebhooks,
  expandDefinition,
  MANAGED_LABEL_PREFIX,
  redact,
  requiredSecrets,
  WEBHOOK_INSTANCE_FIELDS,
} from './lib/webhooks.mjs'

const packageRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const repoRoot = path.join(packageRoot, '..', '..')
const dcCliEntry = path.join(
  packageRoot,
  'node_modules',
  '@amplience',
  'dc-cli',
  'dist',
  'index.js',
)
const stagingRoot = path.join(packageRoot, '.import')

/**
 * This hub's entry in amplience.config.json, falling back to the example
 * config if the real one isn't present. Undefined if neither lists the hub.
 */
function loadHubEntry(hubName) {
  const configPath = existsSync(path.join(repoRoot, 'amplience.config.json'))
    ? path.join(repoRoot, 'amplience.config.json')
    : path.join(repoRoot, 'amplience.config.example.json')
  if (!existsSync(configPath)) return undefined
  try {
    const config = JSON.parse(readFileSync(configPath, 'utf8'))
    return config.environments?.find((e) => e.hubName === hubName)
  } catch {
    return undefined
  }
}

/**
 * This hub's field localisation (ADR-0031), validated against the repo's
 * schemas. Exits on an invalid setting, before anything reaches the hub.
 */
function loadFieldLocalisation(hubEntry) {
  const dir = path.join(packageRoot, 'content-type-schemas', 'schemas')
  const schemas = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')))
  const inventory = fieldInventory(schemas)
  try {
    return { inventory, resolved: resolveFieldLocalisation(hubEntry?.fieldLocalisation, inventory) }
  } catch (err) {
    console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`)
    console.error(
      "  Fix the hub's field localisation in the Environment Manager, then run this again.",
    )
    process.exit(1)
  }
}

/** One line describing a hub's field localisation setting, for the logs. */
const describeFieldLocalisation = (setting) =>
  setting === undefined || typeof setting === 'string'
    ? (setting ?? 'all')
    : `${setting.default}, except ${(setting.except ?? []).join(', ') || 'nothing'}`

/** The web apps registered against this hub (empty if none). */
function loadWebApps(hubName) {
  return loadHubEntry(hubName)?.webApps ?? []
}

const argv = process.argv.slice(2)
const step = positional(argv) ?? 'all'
const steps = [
  'settings',
  'schemas',
  'types',
  'extensions',
  'webhooks',
  'content',
  'schemas-and-types',
  'all',
]
if (!steps.includes(step)) {
  console.error(`Unknown step "${step}" — expected one of: ${steps.join(', ')}`)
  process.exit(1)
}

// Only the content step is per-set, so only it is worth asking about — and the
// question comes now, before any work, rather than minutes in at the content
// phase. `chooseSet` stays quiet unless a person is actually at a terminal.
const seedsContent = step === 'content' || step === 'all'
let setName
try {
  // A bare `--set` asks to choose, so it prompts (or, with no terminal, fails
  // naming the sets) rather than quietly taking FIXTURE_SET or the default.
  const requestedSet =
    (await setFromArgv(argv, {
      example: 'pnpm hub:import content --set <set>',
      fallback: DEFAULT_FIXTURE_SET,
    })) ??
    // Blank is unset, as everywhere else in these scripts.
    (process.env.FIXTURE_SET || undefined)
  // Only a content seed is worth asking about; the other steps are set-agnostic
  // and must never block on a question.
  setName = seedsContent ? await chooseSet(requestedSet) : resolveSetName(requestedSet)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
const fixturesDir = setDirFor(setName)
const fixtureSet = JSON.parse(readFileSync(path.join(fixturesDir, 'set.json'), 'utf8'))

const env = (name) => {
  const value = process.env[name]
  return value === undefined || value === '' ? undefined : value
}

/** dc-cli credential flags — only when the env provides a full set. */
const credentialFlags = () => {
  const clientId = env('AMPLIENCE_CLIENT_ID')
  const clientSecret = env('AMPLIENCE_CLIENT_SECRET')
  const hubId = env('AMPLIENCE_HUB_ID')
  if (clientId && clientSecret && hubId) {
    // dc-cli loads ~/.amplience/dc-cli-config.json as defaults. Its SDK prefers
    // a configured PAT over OAuth credentials, so explicitly clear that value
    // when the Environment Manager supplied this hub's client credentials.
    return [
      '--clientId',
      clientId,
      '--clientSecret',
      clientSecret,
      '--hubId',
      hubId,
      '--patToken',
      '',
    ]
  }
  return []
}

const require_ = (name, why) => {
  const value = env(name)
  if (value === undefined) {
    console.error(`${name} is not set — needed to ${why}.`)
    process.exit(1)
  }
  return value
}

/**
 * Run dc-cli, streaming its output while also scanning it: dc-cli exits 0
 * on some failures, so an "ERROR" line in the stream is treated as one.
 */
const dcCli = (...args) =>
  new Promise((resolve) => {
    // Credential flags are appended after this log line, so secrets never echo.
    console.log(`\n→ dc-cli ${args.join(' ')}`)
    const child = spawn(process.execPath, [dcCliEntry, ...args, ...credentialFlags()], {
      // Inherit stdin only under a real TTY (interactive `pnpm hub:import`), so
      // any dc-cli prompt can be answered. When spawned without a TTY (e.g. by
      // the environment-manager), stdin is a pipe that never closes, so an
      // inherited prompt would block forever — give dc-cli no stdin instead so
      // a prompt reads EOF and falls through to its default. (Note: this is a
      // general safeguard; the known content-type-import stall is a schema
      // dependency, not a prompt — see the ordering note on the sync steps.)
      stdio: [process.stdin.isTTY ? 'inherit' : 'ignore', 'pipe', 'pipe'],
      shell: false,
    })
    let sawError = false
    let sawDuplicateKeys = false
    const watch = (stream, sink) => {
      stream.on('data', (chunk) => {
        const text = chunk.toString()
        if (text.includes('ERROR') || text.includes('Error: ') || text.includes('failed, aborting'))
          sawError = true
        if (text.includes('CONTENT_ITEM_DELIVERY_KEYS_DUPLICATE')) sawDuplicateKeys = true
        sink.write(text)
      })
    }
    watch(child.stdout, process.stdout)
    watch(child.stderr, process.stderr)
    child.on('error', () => {
      console.error(`Could not run dc-cli at ${dcCliEntry}. Run pnpm install and retry.`)
      process.exit(1)
    })
    child.on('close', (code) => {
      if (code !== 0 || sawError) {
        if (sawDuplicateKeys) {
          console.error(
            '\nℹ CONTENT_ITEM_DELIVERY_KEYS_DUPLICATE: an item already on the hub ' +
              '(possibly archived — archived items keep their delivery keys reserved) ' +
              'holds a key this import needs, and the dc-cli map does not reference it. ' +
              'Run hub:wipe (which frees delivery keys, including on archived items) ' +
              'and re-seed, or remove the key from the conflicting item in DC.',
          )
        }
        console.error(`\n✗ dc-cli reported a failure (exit ${code ?? 'unknown'}) — aborting.`)
        process.exit(code === 0 || code === null ? 1 : code)
      }
      resolve()
    })
  })

/** Run a read-only dc-cli command with `--json` and parse what it prints. */
const dcCliJson = (...args) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [dcCliEntry, ...args, '--json', ...credentialFlags()], {
      stdio: ['ignore', 'pipe', 'inherit'],
      shell: false,
    })
    let out = ''
    child.stdout.on('data', (chunk) => (out += chunk.toString()))
    child.on('error', () => {
      console.error(`Could not run dc-cli at ${dcCliEntry}. Run pnpm install and retry.`)
      process.exit(1)
    })
    child.on('close', (code) => {
      try {
        if (code !== 0) throw new Error(`exit ${code}`)
        resolve(JSON.parse(out))
      } catch (err) {
        console.error(
          `\n✗ dc-cli ${args.join(' ')} failed (${err instanceof Error ? err.message : err}).`,
        )
        process.exit(1)
      }
    })
  })

/**
 * Where dc-cli records the workflow-state source→target id mapping. Kept
 * separate from the content map (quadratic-<hub>.json) so a content wipe
 * never drops the status mappings the extensions step depends on. Keyed by
 * hub so parallel hubs don't collide.
 */
// Filename keeps the `quadratic-` prefix for the same reason as the content map above.
const settingsMapFile = () => {
  const key = env('AMPLIENCE_HUB_NAME') ?? env('AMPLIENCE_HUB_ID') ?? 'default'
  return path.join(os.homedir(), '.amplience', 'imports', `quadratic-settings-${key}.json`)
}

/** The single settings definition file (settings/*.json). Fail-loud otherwise. */
const settingsFile = () => {
  const dir = path.join(packageRoot, 'settings')
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []
  if (files.length !== 1) {
    console.error(
      `Expected exactly one settings/*.json file, found ${files.length} — ` +
        `the settings step imports a single hub-settings definition.`,
    )
    process.exit(1)
  }
  return path.join(dir, files[0])
}

const importSettings = async () => {
  const hubName = env('AMPLIENCE_HUB_NAME')
  let localhostUrl = env('LOCALHOST_URL') ?? 'http://localhost:3000'
  while (localhostUrl.endsWith('/')) localhostUrl = localhostUrl.slice(0, -1)
  const webApps = (hubName === undefined ? [] : loadWebApps(hubName)).map((site) => ({
    ...site,
    url: site.url.replace(/\/+$/, ''),
  }))
  const applications = previewApplications({ localhostUrl, webApps })

  const source = settingsFile()
  const staged = path.join(stagingRoot, 'settings', path.basename(source))
  rmSync(path.dirname(staged), { recursive: true, force: true })
  mkdirSync(path.dirname(staged), { recursive: true })
  const definition = withPreviewApplications(JSON.parse(readFileSync(source, 'utf8')), applications)
  writeFileSync(staged, JSON.stringify(definition, null, 2) + '\n')

  console.log(`\n→ Preview applications (ADR-0028):`)
  for (const app of applications) console.log(`  • ${app.name} — ${app.templatedUri}`)

  // -f overwrites existing workflow states without prompting (non-interactive).
  // The mapFile captures each state's source→target id for the extensions step.
  await dcCli('settings', 'import', staged, '--mapFile', settingsMapFile(), '-f')
  await checkPreviewApplications(applications)
}

/**
 * dc-cli merges preview applications into the hub's list, but writes an empty
 * list when the hub has none recorded at all — so read back and say so.
 */
const checkPreviewApplications = async (applications) => {
  const clientId = env('AMPLIENCE_CLIENT_ID')
  const clientSecret = env('AMPLIENCE_CLIENT_SECRET')
  const hubId = env('AMPLIENCE_HUB_ID')
  if (!clientId || !clientSecret || !hubId) return
  try {
    const client = new DynamicContent({ client_id: clientId, client_secret: clientSecret })
    const hub = await client.hubs.get(hubId)
    const missing = missingApplications(applications, hub.settings?.applications)
    if (missing.length > 0) {
      console.warn(
        `  ! The hub is missing preview application(s) ${missing.join(', ')} after import — ` +
          're-run `pnpm hub:import settings`, or add them under Settings → Preview.',
      )
    }
  } catch (err) {
    console.warn(
      `  ! Could not read back the preview applications ` +
        `(${err instanceof Error ? err.message : String(err)}).`,
    )
  }
}

const importExtensions = async () => {
  const hubName = env('AMPLIENCE_HUB_NAME')
  // The commercetools toolkit is seeded only where the hub has commercetools
  // settings; the Amplience PIM one needs none, so every hub gets it.
  const commercetools = commercetoolsSettings(loadHubEntry(hubName))
  const repoContent = env('AMPLIENCE_REPO_CONTENT')
  const repoSiteComponents = env('AMPLIENCE_REPO_SITE_COMPONENTS')

  // Join the settings definition (label → source id) with the map the
  // settings step wrote (source id → target id) to get label → target id.
  // Missing pieces are not fatal here: resolveTokens fails loud per-file
  // only if an extension actually references a status it can't resolve.
  const mapPath = settingsMapFile()
  const settingsMap = existsSync(mapPath) ? JSON.parse(readFileSync(mapPath, 'utf8')) : {}
  const settingsJson = JSON.parse(readFileSync(settingsFile(), 'utf8'))
  const statusMap = buildStatusMap(settingsJson, settingsMap)

  const source = path.join(packageRoot, 'extensions')
  const staged = path.join(stagingRoot, 'extensions')
  rmSync(staged, { recursive: true, force: true })
  mkdirSync(staged, { recursive: true })

  for (const file of readdirSync(source).filter((f) => f.endsWith('.json'))) {
    const text = readFileSync(path.join(source, file), 'utf8')
    if (needsCommercetools(text) && commercetools === undefined) {
      console.log(`  - ${file}: skipped (no commercetools settings for this hub)`)
      continue
    }
    // Drop instance fields (hubId, audit stamps, status) so the checked-in
    // definition is hub-independent, then resolve its ${…} tokens for this hub.
    const definition = stripFields(JSON.parse(text), EXTENSION_INSTANCE_FIELDS)
    let resolved
    try {
      resolved = resolveTokens(JSON.stringify(definition, null, 2), {
        hub: hubName,
        repoContent,
        repoSiteComponents,
        statusMap,
        ...(commercetools !== undefined && { commercetools }),
        source: file,
      })
    } catch (err) {
      console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`)
      process.exit(1)
    }
    // Parse-trip so a malformed resolution fails here, not inside dc-cli.
    writeFileSync(path.join(staged, file), JSON.stringify(JSON.parse(resolved), null, 2) + '\n')
  }

  await dcCli('extension', 'import', staged)
}

/**
 * Schemas are staged so the carousels' product fields can get this hub's
 * picker (lib/product-pickers.mjs) — every other schema is copied as-is.
 */
const importSchemas = async () => {
  const hubEntry = loadHubEntry(env('AMPLIENCE_HUB_NAME'))
  const commercetools = commercetoolsSettings(hubEntry) !== undefined
  const pim = mainPim(hubEntry)
  const audienceSource = mainAudienceSource(hubEntry)
  const { resolved } = loadFieldLocalisation(hubEntry)
  console.log(
    `\n→ Product pickers (eComm Toolkit): ${commercetools ? 'commercetools and Amplience PIM' : 'Amplience PIM'}` +
      ` — main PIM: ${pim}; main audience source: ${audienceSource}`,
  )
  console.log(`→ Field localisation: ${describeFieldLocalisation(hubEntry?.fieldLocalisation)}`)

  const source = path.join(packageRoot, 'content-type-schemas')
  const staged = path.join(stagingRoot, 'content-type-schemas')
  rmSync(staged, { recursive: true, force: true })
  cpSync(source, staged, { recursive: true })
  const schemasDir = path.join(staged, 'schemas')
  for (const file of readdirSync(schemasDir).filter((f) => f.endsWith('.json'))) {
    const schema = JSON.parse(readFileSync(path.join(schemasDir, file), 'utf8'))
    const picked = withFieldLocalisation(
      withProductPickers(schema, {
        mainPim: pim,
        commercetools,
        mainAudienceSource: audienceSource,
      }),
      resolved,
    )
    if (picked !== schema) {
      writeFileSync(path.join(schemasDir, file), JSON.stringify(picked, null, 2) + '\n')
    }
  }
  await dcCli('content-type-schema', 'import', staged)
}

/**
 * The products repository's *name*, when one is configured.
 *
 * dc-cli assigns content types to repositories by name, while the environment
 * holds ids — so the name is read from the Management API. A configured repo
 * that can't be read stops the seed: carrying on would leave the product type
 * unassigned and fail every product in the content step.
 */
const productsRepoName = async () => {
  const repoId = env('AMPLIENCE_REPO_PRODUCTS')
  if (!repoId) return undefined
  const clientId = require_('AMPLIENCE_CLIENT_ID', 'read the products repository name')
  const clientSecret = require_('AMPLIENCE_CLIENT_SECRET', 'read the products repository name')
  try {
    const client = new DynamicContent({ client_id: clientId, client_secret: clientSecret })
    const repo = await client.contentRepositories.get(repoId)
    if (!repo.name) throw new Error('the repository has no name')
    return repo.name
  } catch (err) {
    console.error(
      `\n✗ Could not read the products repository (${repoId}): ` +
        `${err instanceof Error ? err.message : String(err)}.\n` +
        '  Check AMPLIENCE_REPO_PRODUCTS, or clear it to seed products into the content repo.',
    )
    process.exit(1)
  }
}

const importTypes = async () => {
  const hubName = require_('AMPLIENCE_HUB_NAME', 'fill the ${hub} token in visualization URIs')
  const productsRepo = await productsRepoName()
  if (productsRepo !== undefined) {
    console.log(`\n→ Assigning the product content type to the "${productsRepo}" repository too`)
  }
  let localhostUrl = env('LOCALHOST_URL') ?? 'http://localhost:3000'
  while (localhostUrl.endsWith('/')) localhostUrl = localhostUrl.slice(0, -1)

  // Additional deployed sites — sourced from amplience.config.json at import time.
  // Strip trailing slashes from each URL for consistency.
  const webApps = loadWebApps(hubName).map((site) => ({
    ...site,
    url: site.url.replace(/\/+$/, ''),
  }))
  if (webApps.length > 0) {
    console.log(`\n→ Found ${webApps.length} additional web app(s) for hub "${hubName}":`)
    for (const site of webApps)
      console.log(
        `  • ${site.label !== '' ? `Web (${site.label})` : 'Web'} — ${site.url}${inVisualizer(site) ? '' : ' (not in visualizer)'}`,
      )
    const thumb = thumbnailSite(webApps)
    if (thumb !== undefined)
      console.log(`  Card thumbnails and default visualization: ${thumb.url}`)
  }

  const source = path.join(packageRoot, 'content-types')
  const staged = path.join(stagingRoot, 'content-types')
  rmSync(staged, { recursive: true, force: true })
  mkdirSync(staged, { recursive: true })

  // The multi-PIM carousel is a demo tool: only hubs that opt in register it.
  const hubEntry = loadHubEntry(hubName)
  for (const file of readdirSync(source)) {
    if (!seedsContentType(file, hubEntry)) continue
    const raw = readFileSync(path.join(source, file), 'utf8')
    const data = withProductsRepo(
      JSON.parse(raw.replaceAll('${hub}', hubName).replaceAll('${localhostUrl}', localhostUrl)),
      productsRepo,
    )

    // Point the card thumbnail at the thumbnail site and add a Web (…) visualization per site.
    const withSites = withWebAppVisualizations(data, webApps)

    writeFileSync(path.join(staged, file), JSON.stringify(withSites, null, 2) + '\n')
  }

  await dcCli('content-type', 'import', staged, '--sync')
}

/**
 * dc-cli only considers an item publishable when the *source file* carries a
 * `lastPublishedDate` (its import maps it to `lastPublish`, and
 * `itemShouldPublish` requires it — even under --republish). That field is
 * an export artefact meaning "was published at source"; hand-authored
 * fixtures never have it, so without help nothing would ever publish.
 *
 * Staging injects a fixed date far in the past, which lands exactly the
 * semantics we want from `--publish`:
 *   - item changed this run            → publishes (updated)
 *   - item never published on the hub  → publishes (no target date)
 *   - item unchanged + already published → skipped (target date is newer)
 * AMPLIENCE_REPUBLISH=1 still force-publishes everything.
 */
const PUBLISH_MARKER_DATE = '2000-01-01T00:00:00.000Z'

const markStagedItemsPublishable = (dir) => {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = path.join(entry.parentPath ?? entry.path, entry.name)
    const item = JSON.parse(readFileSync(file, 'utf8'))
    if (item.lastPublishedDate === undefined) {
      item.lastPublishedDate = PUBLISH_MARKER_DATE
      writeFileSync(file, JSON.stringify(item, null, 2))
    }
  }
}

/**
 * Fixtures are authored under their own set's namespace (`<set>/…`, ADR-0014),
 * and seeding re-prefixes every delivery key to the chosen SITE_NAME while
 * staging, so the hub's keys match what the deployment will ask for. Seeding
 * with SITE_NAME equal to the set name is the identity case.
 *
 * A key that doesn't carry the set's prefix throws rather than being skipped.
 * The old silent skip was how a second set could seed half-namespaced: its keys
 * would land unprefixed, collide across sites, and only show up as a 404 much
 * later.
 */
const namespaceStagedDeliveryKeys = (dir, fromPrefix, siteName) => {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = path.join(entry.parentPath ?? entry.path, entry.name)
    const item = JSON.parse(readFileSync(file, 'utf8'))
    const values = item.body?._meta?.deliveryKeys?.values
    if (!Array.isArray(values)) continue
    let changed = false
    for (const v of values) {
      if (typeof v.value !== 'string') continue
      if (!v.value.startsWith(fromPrefix)) {
        console.error(
          `\n✗ ${path.relative(stagingRoot, file)} has delivery key "${v.value}", which is ` +
            `not under "${fromPrefix}".\n` +
            `  Every key in the "${setName}" set must start with that prefix, or it can't be ` +
            're-namespaced and would seed into the wrong site.',
        )
        process.exit(1)
      }
      v.value = `${siteName}/${v.value.slice(fromPrefix.length)}`
      changed = true
    }
    if (changed) writeFileSync(file, JSON.stringify(item, null, 2))
  }
}

/**
 * The hub's configured locales, or undefined when we can't ask.
 *
 * Locales are a property of the hub (ADR-0019), so the seed reads them rather
 * than assuming. The probe needs Management API credentials, which the content
 * step doesn't otherwise require — without them we seed unfiltered, which is
 * exactly the old behaviour, so a partial credential set is never worse than
 * before.
 */
const probeHubLocales = async () => {
  const clientId = env('AMPLIENCE_CLIENT_ID')
  const clientSecret = env('AMPLIENCE_CLIENT_SECRET')
  const hubId = env('AMPLIENCE_HUB_ID')
  if (!clientId || !clientSecret || !hubId) return undefined
  try {
    const client = new DynamicContent({ client_id: clientId, client_secret: clientSecret })
    const hub = await client.hubs.get(hubId)
    const locales = hub.settings?.localization?.locales
    return Array.isArray(locales) && locales.length > 0 ? locales : undefined
  } catch (err) {
    console.warn(
      `  ! Could not read the hub's locales (${err instanceof Error ? err.message : String(err)}) — ` +
        'seeding every authored locale.',
    )
    return undefined
  }
}

/** Drop authored locales the hub doesn't have, across a staged phase. */
const filterStagedLocales = (dir, hubLocales) => {
  const kept = new Set()
  const dropped = new Set()
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = path.join(entry.parentPath ?? entry.path, entry.name)
    const item = JSON.parse(readFileSync(file, 'utf8'))
    const result = filterLocales(item, hubLocales)
    for (const l of result.kept) kept.add(l)
    for (const l of result.dropped) dropped.add(l)
    if (result.emptied.length > 0) {
      console.error(
        `\n✗ ${path.relative(stagingRoot, file)} would seed with empty localized ` +
          `field(s): ${result.emptied.join(', ')}.\n` +
          `  None of its authored locales are on this hub (${hubLocales.join(', ')}), so the ` +
          'item would exist with nothing to render.',
      )
      process.exit(1)
    }
    if (result.changed) writeFileSync(file, JSON.stringify(item, null, 2))
  }
  return { kept, dropped }
}

/** Collapse this hub's switched-off fields to one value, across a staged phase. */
const collapseStagedFields = (dir, off) => {
  let collapsed = 0
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = path.join(entry.parentPath ?? entry.path, entry.name)
    const item = JSON.parse(readFileSync(file, 'utf8'))
    if (collapseFields(item, off, fixtureSet.defaultLocale)) {
      writeFileSync(file, JSON.stringify(item, null, 2))
      collapsed++
    }
  }
  return collapsed
}

const importContent = async () => {
  const hubName = require_('AMPLIENCE_HUB_NAME', 'name the shared mapping file')
  // The set name, not the hub name (ADR-0019, amending ADR-0014): a hub can
  // carry several sets, so defaulting to the hub would have them all claim one
  // namespace. The deployment's resolveContentConfig applies the same default.
  const siteName = env('SITE_NAME') ?? setName

  // Seeding a set into a namespace that belongs to *another set* is almost
  // always a stale SITE_NAME rather than an intention: the keys collide and the
  // hub rejects the import partway through, which reads as a bug in the fixture
  // rather than a configuration mistake. Naming a site after no set at all
  // (a partner's own name) is the normal override and passes through.
  if (siteName !== setName && availableSets().includes(siteName)) {
    console.error(
      `\n✗ SITE_NAME is "${siteName}", which is another fixture set's own namespace.\n` +
        `  Seeding "${setName}" there would collide with "${siteName}"'s delivery keys.\n` +
        `  Unset SITE_NAME to seed "${setName}" into "${setName}/", or choose a name that\n` +
        "  isn't a set (e.g. a partner's site name).",
    )
    process.exit(1)
  }

  const contentRepo = require_('AMPLIENCE_REPO_CONTENT', 'target the content repository')
  const slotsRepo = require_('AMPLIENCE_REPO_SLOTS', 'target the slots repository')
  // Optional — only seeded when the deployment uses CMS-managed site config.
  const siteComponentsRepo = env('AMPLIENCE_REPO_SITE_COMPONENTS')
  // Optional — unset, products seed into the content repo with the pages.
  const productsRepo = env('AMPLIENCE_REPO_PRODUCTS')

  // --publish only queues items the run created or changed; when the hub
  // already matches the fixtures (e.g. recovering from a run that imported
  // but failed before publishing), AMPLIENCE_REPUBLISH=1 forces a publish
  // of every imported item regardless.
  const publishFlags = env('AMPLIENCE_REPUBLISH') ? ['--publish', '--republish'] : ['--publish']

  // One map across all phases and repositories (see module doc).
  // Filename keeps the `quadratic-` prefix: renaming it orphans every existing hub's map, so dc-cli would re-import the whole model as duplicates.
  const mapFile = path.join(os.homedir(), '.amplience', 'imports', `quadratic-${hubName}.json`)

  // Which fixture directories seed, and into which repository.
  const phases = [
    { dir: 'components', repo: 'AMPLIENCE_REPO_CONTENT' },
    { dir: 'slots', repo: 'AMPLIENCE_REPO_SLOTS' },
    { dir: 'pages', repo: 'AMPLIENCE_REPO_CONTENT' },
  ]
  // Site Components is seeded only when both the repo is configured and the
  // set actually ships fixtures for it — absent either, the feature simply
  // isn't in use.
  if (siteComponentsRepo && existsSync(path.join(fixturesDir, 'site-components'))) {
    phases.push({ dir: 'site-components', repo: 'AMPLIENCE_REPO_SITE_COMPONENTS' })
  }
  // A mis-targeted seed is expensive to undo, so say what this run is about to
  // do before it does any of it.
  console.log(
    `\n→ Seeding the "${setName}" fixture set into "${siteName}/" on hub "${hubName}"` +
      `${siteName === setName ? '' : ' [SITE_NAME override]'}` +
      `${siteComponentsRepo ? ' (with site components)' : ''}` +
      `${productsRepo ? ' (products into their own repo)' : ''}`,
  )

  // dc-cli finds repositories by label, so stage under each one's label.
  let folders
  try {
    folders = repositoryFolders(
      {
        AMPLIENCE_REPO_CONTENT: contentRepo,
        AMPLIENCE_REPO_SLOTS: slotsRepo,
        ...(siteComponentsRepo && { AMPLIENCE_REPO_SITE_COMPONENTS: siteComponentsRepo }),
        ...(productsRepo && { AMPLIENCE_REPO_PRODUCTS: productsRepo }),
      },
      await dcCliJson('content-repository', 'list'),
    )
  } catch (err) {
    console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  const hubEntry = loadHubEntry(hubName)
  const { inventory, resolved } = loadFieldLocalisation(hubEntry)
  const off = offPaths(inventory, resolved)
  const hubLocales = await probeHubLocales()
  if (hubLocales === undefined) {
    console.log('  locales: not read (no Management API credentials) — seeding all authored')
  } else {
    console.log(`  locales: ${hubLocales.join(', ')} (from the hub)`)
    if (!hubLocales.includes(fixtureSet.defaultLocale)) {
      console.error(
        `\n✗ This hub has no "${fixtureSet.defaultLocale}", the locale every field in the ` +
          `"${setName}" set is authored in.\n` +
          `  Seeding would produce a site of empty fields. Add it to the hub, or seed a set ` +
          'whose default locale it has.',
      )
      process.exit(1)
    }
  }

  // Stage the whole set as <repository label>/<site name>/…, then
  // check it, all before anything is imported: both checks (namespacing,
  // locale filtering) exit non-zero, and the hub must still be untouched when
  // they do. Staged per set, so seeding a second set doesn't clobber the
  // first's staging directory mid-run.
  const stagedRoot = path.join(stagingRoot, setName)
  const siteFolder = (repo) => path.join(stagedRoot, folders[repo], siteName)
  rmSync(stagedRoot, { recursive: true, force: true })
  // A fixture directory only becomes a folder of its own where it shares a
  // repository with another (components and pages, in the content repo).
  // Alone in its repository, its items go straight into the set's folder.
  const sharesRepo = (repo) =>
    phases.filter((phase) => folders[phase.repo] === folders[repo]).length > 1
  for (const { dir, repo } of phases) {
    const stagedDir = sharesRepo(repo) ? path.join(siteFolder(repo), dir) : siteFolder(repo)
    mkdirSync(stagedDir, { recursive: true })
    cpSync(path.join(fixturesDir, dir), stagedDir, { recursive: true })
  }
  namespaceStagedDeliveryKeys(stagedRoot, `${setName}/`, siteName)
  const localeTally = { kept: new Set(), dropped: new Set() }
  if (hubLocales !== undefined) {
    const { kept, dropped } = filterStagedLocales(stagedRoot, hubLocales)
    for (const l of kept) localeTally.kept.add(l)
    for (const l of dropped) localeTally.dropped.add(l)
  }
  if (off.size > 0) {
    const collapsed = collapseStagedFields(stagedRoot, off)
    console.log(
      `  field localisation: ${describeFieldLocalisation(hubEntry?.fieldLocalisation)} — ` +
        `${collapsed} item(s) collapsed to single values`,
    )
  }
  markStagedItemsPublishable(stagedRoot)

  // Products leave the staged pages for the products repository's own folder.
  if (productsRepo) {
    const moved = moveProductItems(
      path.join(siteFolder('AMPLIENCE_REPO_CONTENT'), 'pages'),
      siteFolder('AMPLIENCE_REPO_PRODUCTS'),
    )
    if (moved.length > 0) {
      console.log(`  products: ${moved.length} into the products repo`)

      // dc-cli updates a mapped item where it already lives, so products an
      // earlier seed put in the content repo stay there. Say so, rather than
      // look as though the setting was ignored.
      const map = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : undefined
      const stuck = alreadyMapped(moved, map)
      if (stuck.length > 0) {
        console.warn(
          `  ! ${stuck.length} of them were seeded before and will be updated where they are ` +
            '(the content repo, if that is where they went). To move them, wipe this set ' +
            "(hub:wipe --set) and seed again — a seed can't move an existing item between repos.",
        )
      }
    }
  }

  await dcCli('content-item', 'import', stagedRoot, '--mapFile', mapFile, '-f', ...publishFlags)

  const summary = describeLocaleFilter(localeTally, fixtureSet.authoredLocales?.length ?? 0)
  if (summary) console.log(`\n  ${summary}`)
}

/**
 * Named secrets available to webhook definitions, by token name.
 * A token whose value is absent skips the definition using it (see below),
 * so this map is the whole vocabulary of `${secret:…}`.
 */
const webhookSecrets = () => {
  const map = new Map()
  const revalidate = env('AMPLIENCE_REVALIDATE_SECRET')
  if (revalidate !== undefined) map.set('revalidate', revalidate)
  return map
}

/** Env var behind each secret token, for messages that tell you what to set. */
const SECRET_ENV = { revalidate: 'AMPLIENCE_REVALIDATE_SECRET' }

/** Every webhook on the hub, collected before mutating (pages would shift). */
const listAllWebhooks = async (hub) => {
  const all = []
  for (let page = 0; ; page++) {
    const result = await hub.related.webhooks.list({ size: 100, page })
    all.push(...result.getItems())
    if (page >= (result.page?.totalPages ?? 1) - 1) break
  }
  return all
}

const importWebhooks = async () => {
  const hubName = require_('AMPLIENCE_HUB_NAME', "resolve ${hub} and find this hub's web apps")
  // Unlike the dc-cli steps, this one has no "active configuration" to fall
  // back on — it authenticates itself, so it asks for credentials plainly.
  const clientId = require_('AMPLIENCE_CLIENT_ID', 'call the Management API for webhooks')
  const clientSecret = require_('AMPLIENCE_CLIENT_SECRET', 'call the Management API for webhooks')
  const hubId = require_('AMPLIENCE_HUB_ID', 'identify the hub to attach webhooks to')

  const source = path.join(packageRoot, 'webhooks')
  const files = existsSync(source) ? readdirSync(source).filter((f) => f.endsWith('.json')) : []
  if (files.length === 0) {
    console.log('\n→ No webhook definitions in webhooks/ — nothing to seed.')
    return
  }

  // A webhook points at a deployment. With none registered against this hub
  // there is no URL to send anything to, so this is a skip, not a failure.
  const webApps = loadWebApps(hubName).map((site) => ({
    ...site,
    url: site.url.replace(/\/+$/, ''),
  }))
  if (webApps.length === 0) {
    console.log(
      `\n→ Hub "${hubName}" has no web apps registered in amplience.config.json — ` +
        `skipping webhooks (a webhook needs a deployment to call). Add a site in the ` +
        `Environment Manager, then re-run this step.`,
    )
    return
  }
  console.log(
    `\n→ Expanding ${files.length} webhook definition(s) across ${webApps.length} web app(s)`,
  )

  const secrets = webhookSecrets()
  const desired = []
  for (const file of files) {
    const definition = stripFields(
      JSON.parse(readFileSync(path.join(source, file), 'utf8')),
      WEBHOOK_INSTANCE_FIELDS,
    )
    // Skip rather than fail: a deployment that doesn't use the feature behind
    // this webhook shouldn't be unable to run `pnpm hub:import`. Seeding it
    // without its secret would be worse than skipping — it would 401 on every
    // delivery and look like a broken integration.
    const missing = [...requiredSecrets(definition)].filter((name) => !secrets.has(name))
    if (missing.length > 0) {
      console.log(
        `  ⚠ ${file}: skipped — ${missing
          .map((n) => SECRET_ENV[n] ?? `\${secret:${n}}`)
          .join(', ')} not set. Set it to seed this webhook (it authenticates the call).`,
      )
      continue
    }
    try {
      desired.push(
        ...expandDefinition(definition, { webApps, hub: hubName, secrets, source: file }),
      )
    } catch (err) {
      console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`)
      process.exit(1)
    }
  }
  if (desired.length === 0) {
    console.log('  Nothing to seed.')
    return
  }

  const client = new DynamicContent({ client_id: clientId, client_secret: clientSecret })
  let hub
  try {
    hub = await client.hubs.get(hubId)
  } catch (err) {
    console.error(
      `\n✗ Could not read hub ${hubId}: ${err instanceof Error ? err.message : String(err)}`,
    )
    process.exit(1)
  }

  const existing = await listAllWebhooks(hub)
  const { create, update, prune } = diffWebhooks(desired, existing)
  const unmanaged = existing.length - (update.length + prune.length)
  console.log(
    `  ${create.length} to create, ${update.length} to update, ${prune.length} to remove` +
      (unmanaged > 0 ? `, ${unmanaged} left alone (not "${MANAGED_LABEL_PREFIX}…")` : ''),
  )

  try {
    for (const webhook of create) {
      await hub.related.webhooks.create(new Webhook(webhook))
      console.log(`  + ${webhook.label} → ${(webhook.handlers ?? []).join(', ')}`)
    }
    for (const webhook of update) {
      const { id, ...body } = webhook
      const target = existing.find((w) => w.id === id)
      await target.related.update(new Webhook(body))
      console.log(`  ~ ${webhook.label} → ${(body.handlers ?? []).join(', ')}`)
    }
    // A webhook outliving its deployment fires on every publish and fails
    // every time, so a site that's been renamed or destroyed takes its
    // webhook with it.
    for (const webhook of prune) {
      await webhook.related.delete()
      console.log(`  - ${webhook.label} (no web app claims it any more)`)
    }
  } catch (err) {
    console.error(`\n✗ Webhook write failed: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  if (env('AMPLIENCE_WEBHOOK_DEBUG') !== undefined) {
    console.log('\n  Resolved definitions (secrets masked):')
    for (const webhook of desired) console.log(`  ${JSON.stringify(redact(webhook))}`)
  }
}

if (step === 'settings' || step === 'all') await importSettings()
if (step === 'schemas' || step === 'schemas-and-types' || step === 'all') await importSchemas()
if (step === 'types' || step === 'schemas-and-types' || step === 'all') await importTypes()
if (step === 'extensions' || step === 'all') await importExtensions()
if (step === 'webhooks' || step === 'all') await importWebhooks()
if (step === 'content' || step === 'all') await importContent()

console.log('\n✓ hub-import complete')
