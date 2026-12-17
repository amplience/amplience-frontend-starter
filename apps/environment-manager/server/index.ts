import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { streamText } from 'hono/streaming'

import {
  defaultSiteName,
  LEGACY_FIXTURES_NAME,
  migrateActive,
  namespaceForSet,
  resolveActiveSource,
  siteIdentity,
  type ActiveSource,
} from './active-source.ts'
import { readHubFlows, type HubFlow } from './content-flows.ts'
import { buildDamCheck } from './dam-permissions.ts'
import { hubManagementEnvVars, updateEnvVars, webEnvVars } from './env-files.ts'
import { applyOrder, renameGroup } from './environment-order.ts'
import { readFixtureSets, resolveFixtureSet, type FixtureSetInfo } from './fixture-sets.ts'
import { confirmsRemoval, matchForAction, opKey, Steps, type FlowAction } from './flow-ops.ts'
import { deepGet, gqlErrors, isAuthError, liveGqlFetch, type GqlFetch } from './graphql.ts'
import { deriveIdentifier } from './hub-identifier.ts'
import { buildPermissionsReport, type FetchJson } from './permissions.ts'
import {
  cliAuthTokenPaths,
  deployArgs,
  deriveProjectName,
  envAddArgs,
  envRmArgs,
  extractToken,
  linkArgs,
  nextAvailableName,
  parseDeploymentUrl,
  parseNextCursor,
  parseProjectNames,
  projectListArgs,
  runtimeEnvVars,
  stripAnsi,
  type VercelSiteInput,
} from './vercel.ts'
import {
  buildWorkforceCheck,
  cmsHubIdFor,
  resolveCmsHubId,
  WORKFORCE_KEY,
  WORKFORCE_LABEL,
} from './workforce-permissions.ts'
import {
  ORGANIZATIONS_QUERY,
  organizationsIn,
  PAT_ENV_VARS,
  publicOrganizations,
  removeToken,
  resolvePat,
  storeToken,
  upsertOrganization,
  type Organization,
} from './workforce-token.ts'

// ── Paths ─────────────────────────────────────────────────────────────────────

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// apps/environment-manager/server/ → 3 levels up → repo root
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..')
const HUB_MANAGEMENT_ROOT = path.join(REPO_ROOT, 'packages', 'hub-management')
const CONFIG_PATH = path.join(REPO_ROOT, 'amplience.config.json')
const WEB_APP_ROOT = path.join(REPO_ROOT, 'apps', 'web')
const WEB_ENV = path.join(WEB_APP_ROOT, '.env')
const HUB_MANAGEMENT_ENV = path.join(HUB_MANAGEMENT_ROOT, '.env')
const PORT = 3099

/**
 * The fixture sets on disk.
 *
 * Read once at startup: a set appearing or disappearing is someone editing the
 * repository, which restarts this server anyway, and re-reading on every request
 * would put a directory scan behind the panel's polling.
 */
const FIXTURE_SETS: FixtureSetInfo[] = readFixtureSets(REPO_ROOT)

// ── Types ─────────────────────────────────────────────────────────────────────

// `name` is the delivery-key namespace (SITE_NAME, ADR-0014); matches the
// field the UI reads/writes and what's stored in amplience.config.json.
// vercelProjectName/vercelScope are set only for sites provisioned via
// "Create Vercel site" — they're what let the destroy-site endpoint find and
// remove the right Vercel project later.
type WebApp = {
  label: string
  url: string
  brand: string
  name: string
  vercelProjectName?: string
  vercelScope?: string
  /** At most one per hub — see src/types.ts. */
  thumbnail?: true
  /** `false` keeps the site out of visualizations — see src/types.ts. */
  visualization?: false
}

type Environment = {
  name: string
  label: string
  hubName: string
  hubId: string
  /**
   * The organization the hub belongs to. Recorded at discovery because a
   * Workforce personal access token is scoped to an organization, so this is
   * what says which hubs one token covers (ADR-0023). Optional: a hub added
   * before this existed simply has it filled in on the next credentials check.
   */
  organizationId?: string
  localhostUrl: string
  repoContent: string
  repoSlots: string
  /** "Site Components" repo (authoring/permission boundary for CMS site config); "" = unset. */
  repoSiteComponents: string
  /** Optional repo the seed puts products in; "" = the content repo. */
  repoProducts?: string
  /**
   * Shared secret for the deployment's /api/revalidate-* routes, seeded into
   * the webhooks that call them; "" = unset, so those webhooks are skipped
   * rather than seeded unauthenticated (see src/types.ts).
   */
  revalidateSecret: string
  clientId: string
  clientSecret: string
  stagingHost: string
  defaultBrand: string
  /**
   * SITE_NAME for the hub's `Web (localhost)` row (ADR-0014), and the fallback
   * for any site added with a blank site name. Blank = the set's name
   * (`defaultFixtureSet`, else the default set — ADR-0019); see `defaultSiteName`.
   */
  defaultSite: string
  /**
   * Which fixture set this hub's sites carry when their own names don't say
   * (ADR-0019). A site named after a set serves that set; this is for the
   * partner path, where `frontend-starter` content is seeded under `acme/`.
   */
  defaultFixtureSet?: string
  webApps: WebApp[]
  republish: boolean
  /** Opt-in per environment: allow dc-cli's --ignoreSchemaValidation (see src/types.ts). */
  ignoreSchemaValidation?: boolean
  /** Which fields hold a value per locale (ADR-0031, see src/types.ts). */
  fieldLocalisation?: unknown
  /** Optional single group the hub is listed under (see src/types.ts). */
  group?: string
  /** Optional emoji or http(s) image URL shown beside the label (see src/types.ts). */
  icon?: string
}

type Config = {
  /** A hub's name, or a fixture set's. The hubs are enumerable, so the two tell apart. */
  active: string
  /**
   * Workforce credentials, keyed by organization rather than by hub: a personal
   * access token covers every hub in its organization, and a user may hold at
   * most five per organization (ADR-0023). Absent until one is set up — flows
   * are the only thing that needs it.
   */
  organizations?: Organization[]
  environments: Environment[]
}

// ── Config helpers ────────────────────────────────────────────────────────────

const DEFAULT_ACTIVE = migrateActive(LEGACY_FIXTURES_NAME, FIXTURE_SETS)

/**
 * Read the config, migrating the shape on the way through.
 *
 * Migration runs on every read rather than once, because the file is
 * hand-editable and a checkout can predate any given change. It is a no-op on an
 * already-migrated config, and nothing is written back — the next write persists
 * it, so simply looking at the panel doesn't rewrite someone's file.
 *
 * Two migrations so far: the `fixtures` sentinel becomes the name of the set it
 * meant, and `fixturesBrand` is dropped. That field was a single brand for "the
 * fixtures", from when there was one set; with several, one override applied to
 * whichever is active meant switching set never changed the brand, and each set
 * now declares its own in `set.json`. Dropped on read rather than left to rot,
 * so it doesn't sit in people's files looking like it still does something.
 */
async function readConfig(): Promise<Config> {
  if (!existsSync(CONFIG_PATH)) {
    return { active: DEFAULT_ACTIVE, environments: [] }
  }
  const raw = await readFile(CONFIG_PATH, 'utf-8')
  const { fixturesBrand: _dropped, ...config } = JSON.parse(raw) as Config & {
    fixturesBrand?: string
  }
  return { ...config, active: migrateActive(config.active, FIXTURE_SETS) }
}

/** What the config says is live, and the site identity that follows from it. */
function activeSourceOf(config: Config): ActiveSource {
  return resolveActiveSource(config.active, config.environments, FIXTURE_SETS)
}

async function writeConfig(config: Config): Promise<void> {
  await writeFile(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', 'utf-8')
}

// ── .env writer ───────────────────────────────────────────────────────────────

/**
 * Write Amplience connection vars to apps/web/.env AND packages/hub-management/.env
 * so that both the web app and the CLI scripts (`pnpm hub:import` etc.) stay in sync
 * with the active environment. Both read a plain `.env` — Next.js ranks an
 * `.env.local` above it, so a stray one would silently outrank what's written here.
 * With a fixture set active there is no hub, so the connection vars are commented
 * out, `CONTENT_CLIENT` pins the app to the mock, and the set supplies the site
 * identity instead.
 *
 * Both files take `SITE_NAME` and `FIXTURE_SET` from the same resolved identity,
 * so no action can set one without the other — which is the failure this is
 * built to prevent. The key-by-key mapping lives in ./env-files.ts.
 */
async function writeActiveEnvFiles(config: Config): Promise<void> {
  const source = activeSourceOf(config)
  const env = source.kind === 'hub' ? source.env : null
  const site = siteIdentity(source)

  // apps/web/.env — only the vars the web app needs
  const existingWeb = existsSync(WEB_ENV) ? await readFile(WEB_ENV, 'utf-8') : ''
  await writeFile(WEB_ENV, updateEnvVars(existingWeb, webEnvVars(env, site)), 'utf-8')

  // packages/hub-management/.env — full set of vars consumed by hub:import /
  // hub:wipe / flows:pull. The Workforce token is organization-scoped, so it is
  // looked up by the active hub's organization rather than read off the hub
  // (ADR-0023); absent is normal and simply leaves the flows commands unarmed.
  const organizationId = config.environments.find(
    (candidate) => candidate.name === config.active,
  )?.organizationId
  const { token } = resolvePat(config.organizations ?? [], organizationId, process.env)
  const existingHubEnv = existsSync(HUB_MANAGEMENT_ENV)
    ? await readFile(HUB_MANAGEMENT_ENV, 'utf-8')
    : ''
  await writeFile(
    HUB_MANAGEMENT_ENV,
    updateEnvVars(
      existingHubEnv,
      hubManagementEnvVars(env, site, {
        ...(organizationId === undefined ? {} : { organizationId }),
        ...(token === undefined ? {} : { pat: token }),
      }),
    ),
    'utf-8',
  )
}

// ── Amplience Management API helpers ─────────────────────────────────────────

const AMPLIENCE_AUTH = 'https://auth.amplience.net/oauth/token'
const AMPLIENCE_API = 'https://api.amplience.net/v2/content'

async function getAmplienceToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch(AMPLIENCE_AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  })
  if (!res.ok) throw new Error(`Amplience auth failed: HTTP ${res.status}`)
  const data = (await res.json()) as { access_token: string }
  return data.access_token
}

async function fetchCount(token: string, url: string): Promise<number> {
  const sep = url.includes('?') ? '&' : '?'
  const res = await fetch(`${url}${sep}size=1`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Amplience API ${res.status}: ${url}`)
  const data = (await res.json()) as { page: { totalElements: number } }
  return data.page.totalElements
}

/**
 * The hub's configured locales — the same list the seed reconciles against
 * (ADR-0019 §6.6), read the same way `probeHubLocales` in hub-import.mjs does.
 *
 * Support configures these per hub on request, so they vary, and a set's
 * authored locales are reconciled against them at seed time. Returns an empty
 * list rather than throwing: the panel's other counts are still worth showing
 * when only this one call fails.
 */
async function fetchHubLocales(token: string, hubId: string): Promise<string[]> {
  try {
    const res = await fetch(`${AMPLIENCE_API}/hubs/${hubId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return []
    const hub = (await res.json()) as {
      settings?: { localization?: { locales?: string[] } }
    }
    return hub.settings?.localization?.locales ?? []
  } catch {
    return []
  }
}

// ── Hub discovery ─────────────────────────────────────────────────────────────

type DiscoveredRepo = { id: string; name: string; label: string; features: string[] }
type DiscoveredHub = {
  id: string
  name: string
  label: string
  /** Organization the hub belongs to — half of the opaque Workforce hub id. */
  organizationId: string
  repos: DiscoveredRepo[]
  stagingHost?: string
}

/**
 * Fetch the hubs + content repositories accessible to a given credential pair.
 * Uses HAL links from the hub resource so the URLs are API-driven rather than
 * guessed. URI template variables (e.g. {?page,size}) are stripped before use.
 */
async function discoverHubs(clientId: string, clientSecret: string): Promise<DiscoveredHub[]> {
  const token = await getAmplienceToken(clientId, clientSecret)

  const strip = (href: string) => href.replace(/\{[^}]*\}/g, '')

  // List all hubs visible to these credentials
  const hubsRes = await fetch(`${AMPLIENCE_API}/hubs?size=50`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!hubsRes.ok) throw new Error(`Failed to list hubs: HTTP ${hubsRes.status}`)

  const hubsBody = (await hubsRes.json()) as {
    _embedded?: {
      hubs?: {
        id: string
        name: string
        label?: string
        organizationId: string
        settings?: {
          virtualStagingEnvironment?: { hostname?: string }
          previewVirtualStagingEnvironment?: { hostname?: string }
        }
        _links?: Record<string, { href: string; templated?: boolean }>
      }[]
    }
  }

  const rawHubs = hubsBody._embedded?.hubs ?? []

  return Promise.all(
    rawHubs.map(async (hub): Promise<DiscoveredHub> => {
      // VSE hostname is embedded in hub settings — prefer preview VSE, fall back to standard VSE
      const stagingHost =
        hub.settings?.previewVirtualStagingEnvironment?.hostname ??
        hub.settings?.virtualStagingEnvironment?.hostname

      const base = {
        id: hub.id,
        name: hub.name,
        label: hub.label ?? hub.name,
        organizationId: hub.organizationId,
        ...(stagingHost !== undefined ? { stagingHost } : {}),
      }

      const reposHref = hub._links?.['content-repositories']?.href
      if (!reposHref) {
        return { ...base, repos: [] }
      }

      const reposRes = await fetch(`${strip(reposHref)}?size=50`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!reposRes.ok) {
        return { ...base, repos: [] }
      }

      const reposBody = (await reposRes.json()) as {
        _embedded?: {
          'content-repositories'?: {
            id: string
            name: string
            label?: string
            features?: string[]
          }[]
        }
      }

      const repos = (reposBody._embedded?.['content-repositories'] ?? []).map(
        (r): DiscoveredRepo => ({
          id: r.id,
          name: r.name,
          label: r.label ?? r.name,
          features: r.features ?? [],
        }),
      )

      return { ...base, repos }
    }),
  )
}

// ── Script runner ─────────────────────────────────────────────────────────────

/**
 * Build the env vars to inject into a spawned script.
 * Spreads process.env so PATH, HOME, etc. are inherited, then layers the
 * selected environment's Amplience credentials on top.
 * dc-cli is a devDependency of packages/hub-management — prepend its bin dir to PATH
 * so node_modules/.bin/dc-cli is found when running scripts directly.
 */
function buildEnv(env: Environment, republish = false, setName?: string): NodeJS.ProcessEnv {
  // Which content this run is about, and the namespace it lands in. An op naming
  // a set is asking for that set specifically, so it brings its own namespace —
  // the hub's localhost row describes a different site and must not re-target it.
  // Without one, both come from the localhost row, as the .env files already say.
  const site =
    setName === undefined
      ? siteIdentity({
          kind: 'hub',
          env,
          set: resolveFixtureSet(env.defaultSite, env.defaultFixtureSet, FIXTURE_SETS),
        })
      : {
          siteName: namespaceForSet(
            setName,
            env,
            env.webApps.map((w) => w.name ?? ''),
            FIXTURE_SETS,
          ),
          fixtureSet: setName,
        }
  const dcCliBin = path.join(HUB_MANAGEMENT_ROOT, 'node_modules', '.bin')
  const rootBin = path.join(REPO_ROOT, 'node_modules', '.bin')
  return {
    ...process.env,
    PATH: `${dcCliBin}:${rootBin}:${process.env.PATH ?? ''}`,
    AMPLIENCE_HUB_NAME: env.hubName,
    LOCALHOST_URL: env.localhostUrl,
    AMPLIENCE_REPO_CONTENT: env.repoContent,
    AMPLIENCE_REPO_SLOTS: env.repoSlots,
    // Blank when the deployment has no Site Components repo (feature not in use).
    AMPLIENCE_REPO_SITE_COMPONENTS: env.repoSiteComponents ?? '',
    // Blank seeds products into the content repo, as before.
    AMPLIENCE_REPO_PRODUCTS: env.repoProducts ?? '',
    AMPLIENCE_CLIENT_ID: env.clientId,
    AMPLIENCE_CLIENT_SECRET: env.clientSecret,
    AMPLIENCE_HUB_ID: env.hubId,
    AMPLIENCE_REPUBLISH: republish || env.republish ? '1' : '',
    // Per-environment opt-in; set explicitly (not inherited from a stray shell
    // var) so behaviour is deterministic per hub. Read by hub-wipe.mjs.
    AMPLIENCE_IGNORE_SCHEMA_VALIDATION: env.ignoreSchemaValidation ? '1' : '',
    // Written as a pair, always, so a stale value in one can't re-target the
    // other. Blank falls through to the script's own default (ADR-0014).
    ...((site?.siteName ?? '') !== '' && { SITE_NAME: site?.siteName }),
    ...((site?.fixtureSet ?? '') !== '' && { FIXTURE_SET: site?.fixtureSet }),
    // Fills ${secret:revalidate} in webhook definitions. Absent (not empty)
    // when unset, so the webhooks step skips those definitions with a warning
    // instead of seeding a webhook that would 401 on every delivery.
    ...((env.revalidateSecret ?? '') !== '' && {
      AMPLIENCE_REVALIDATE_SECRET: env.revalidateSecret,
    }),
  }
}

type StreamWriter = { write: (text: string) => Promise<unknown> }

/**
 * Active child processes keyed by environment name.
 * Used by the cancel endpoint to kill a running operation.
 */
const runningOps = new Map<string, ReturnType<typeof spawn>>()

/**
 * Spawn an arbitrary command, piping stdout + stderr into the Hono stream.
 * Resolves on clean exit, rejects on non-zero exit or signal kill.
 *
 * - `cwd` defaults to the hub-management root (where the seed/sync scripts run);
 *   Vercel commands pass the web-app root.
 * - `envName`, when set, registers the child in `runningOps` so the existing
 *   cancel endpoint can kill it.
 * - `input`, when set, is written to the child's stdin and the stream closed —
 *   used to feed `vercel env add` its value without exposing it in argv.
 */
function runCommand(
  stream: StreamWriter,
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  opts: { cwd?: string; envName?: string; input?: string } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    // detached: true puts the child in its own process group so that a
    // cancel can send SIGKILL to the whole group (node/vercel + grandchildren).
    const child = spawn(command, args, {
      cwd: opts.cwd ?? HUB_MANAGEMENT_ROOT,
      env,
      detached: true,
    })

    if (opts.envName !== undefined) {
      runningOps.set(opts.envName, child)
      console.log(`[runCommand] registered pid=${String(child.pid)} for env="${opts.envName}"`)
    }

    // Feed stdin (if any) and always close it. Closing is essential even with
    // no input: these commands run without a TTY, so if one puts up a prompt
    // (e.g. `vercel env rm` confirming a removal) an open stdin would hang the
    // child forever. EOF makes it abort/skip instead. `vercel env add` reads
    // its value from stdin, so the write must precede the end().
    if (opts.input !== undefined) {
      child.stdin.write(opts.input)
    }
    child.stdin.end()

    child.stdout.on('data', (chunk: Buffer) => {
      void stream.write(chunk.toString())
    })
    child.stderr.on('data', (chunk: Buffer) => {
      void stream.write(chunk.toString())
    })
    child.on('error', (err: Error) => {
      if (opts.envName !== undefined) runningOps.delete(opts.envName)
      void stream.write(`\n✗ Failed to start ${command}: ${err.message}\n`)
      reject(err)
    })
    child.on('close', (code: number | null, signal: string | null) => {
      if (opts.envName !== undefined) runningOps.delete(opts.envName)
      if (signal !== null) {
        reject(new Error('Aborted'))
      } else if (code === 0) {
        resolve()
      } else {
        reject(new Error(`${command} exited with code ${code ?? 'unknown'}`))
      }
    })
  })
}

/** Spawn a Node script (seed/sync/wipe) via the shared command runner. */
function runScript(
  stream: StreamWriter,
  scriptPath: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  envName?: string,
): Promise<void> {
  return runCommand(stream, 'node', [scriptPath, ...args], env, {
    ...(envName !== undefined ? { envName } : {}),
  })
}

/**
 * Run a command to completion and capture its output, without streaming.
 * Used by the Vercel preflight (version/whoami checks). Never rejects — a
 * missing binary resolves with code null so the caller can report cleanly.
 */
function execCapture(
  command: string,
  args: string[],
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env: vercelEnv() })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString()))
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString()))
    child.on('error', (err: Error) => resolve({ code: null, stdout, stderr: stderr + err.message }))
    child.on('close', (code: number | null) => resolve({ code, stdout, stderr }))
  })
}

/**
 * Environment for spawned Vercel commands: inherit the operator's shell env
 * (so an ambient `vercel login` session and a globally-installed CLI are found)
 * and prepend the repo's node_modules/.bin in case vercel is a local dep.
 */
function vercelEnv(): NodeJS.ProcessEnv {
  const rootBin = path.join(REPO_ROOT, 'node_modules', '.bin')
  return { ...process.env, PATH: `${rootBin}:${process.env.PATH ?? ''}` }
}

/**
 * Resolve a Vercel bearer token without asking the operator for one:
 * explicit (form) → VERCEL_TOKEN env → the token the CLI stored at
 * `vercel login`. Returns null if none is found (caller fails loud).
 */
function resolveVercelToken(explicit?: string): string | null {
  if (explicit !== undefined && explicit.trim() !== '') return explicit.trim()
  if (process.env.VERCEL_TOKEN !== undefined && process.env.VERCEL_TOKEN !== '') {
    return process.env.VERCEL_TOKEN
  }
  const paths = cliAuthTokenPaths({
    home: homedir(),
    platform: process.platform,
    ...(process.env.XDG_DATA_HOME !== undefined ? { xdgDataHome: process.env.XDG_DATA_HOME } : {}),
    ...(process.env.XDG_CONFIG_HOME !== undefined
      ? { xdgConfigHome: process.env.XDG_CONFIG_HOME }
      : {}),
    ...(process.env.LOCALAPPDATA !== undefined ? { localAppData: process.env.LOCALAPPDATA } : {}),
  })
  for (const p of paths) {
    if (!existsSync(p)) continue
    try {
      const token = extractToken(readFileSync(p, 'utf-8'))
      if (token !== null) return token
    } catch {
      // Unreadable/!JSON — try the next candidate.
    }
  }
  return null
}

/**
 * Read the project id + team (org) id that `vercel link` wrote to
 * .vercel/project.json at the repo root, so the API call can target the
 * just-linked project.
 */
function readLinkedProject(): { projectId: string; orgId?: string } {
  const p = path.join(REPO_ROOT, '.vercel', 'project.json')
  const data = JSON.parse(readFileSync(p, 'utf-8')) as { projectId?: string; orgId?: string }
  if (data.projectId === undefined || data.projectId === '') {
    throw new Error('Linked project id not found in .vercel/project.json.')
  }
  return { projectId: data.projectId, ...(data.orgId ? { orgId: data.orgId } : {}) }
}

/**
 * Configure the freshly-linked project via the Vercel REST API — the settings
 * the CLI can't set. Sets the Root Directory (no CLI equivalent) and pins the
 * framework preset to Next.js: a `vercel link` leaves the preset as "Other",
 * and Vercel doesn't re-detect it on an existing project, so it must be set
 * explicitly for Vercel to wire up Next.js SSR/ISR/routing rather than treat
 * the output as static. Build/Output/Install/Dev commands stay unset (default).
 */
async function configureVercelProject(
  token: string,
  projectId: string,
  orgId: string | undefined,
  rootDirectory: string,
): Promise<void> {
  const url = new URL(`https://api.vercel.com/v9/projects/${projectId}`)
  if (orgId !== undefined) url.searchParams.set('teamId', orgId)
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rootDirectory, framework: 'nextjs' }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Vercel API could not configure project: HTTP ${res.status} ${detail}`.trim())
  }
}

// ── Operation config ─────────────────────────────────────────────────────────

const HUB_IMPORT_SCRIPT = path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'hub-import.mjs')
const HUB_WIPE_SCRIPT = path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'hub-wipe.mjs')

type OpConfig = {
  script: string
  args: string[]
  republish: boolean
  label: string
  /** Acts on content items, so a `set` query scopes it. The model is shared. */
  perSet?: boolean
}

/**
 * Maps the URL :op segment to the underlying script + arguments.
 * "seed-*" variants force-republish everything (REPUBLISH=1).
 * "sync-*" variants publish only new/changed items.
 * "wipe-*" removes the named resource; "wipe-items"/"wipe-all" also clear the
 * import mapping. The per-resource wipes refuse while a dependant still exists.
 * Note: schemas and types don't have a distinct seed/sync command — both run
 * hub-import.mjs with the relevant step. The naming difference is cosmetic,
 * reflecting the user's intent (first run vs update).
 */
const OP_CONFIG: Record<string, OpConfig> = {
  'seed-settings': {
    script: HUB_IMPORT_SCRIPT,
    args: ['settings'],
    republish: false,
    label: 'Seed settings',
  },
  'sync-settings': {
    script: HUB_IMPORT_SCRIPT,
    args: ['settings'],
    republish: false,
    label: 'Sync settings',
  },
  'seed-schemas': {
    script: HUB_IMPORT_SCRIPT,
    args: ['schemas'],
    republish: false,
    label: 'Seed schemas',
  },
  'sync-schemas': {
    script: HUB_IMPORT_SCRIPT,
    args: ['schemas'],
    republish: false,
    label: 'Sync schemas',
  },
  'seed-types': {
    script: HUB_IMPORT_SCRIPT,
    args: ['types'],
    republish: false,
    label: 'Seed content types',
  },
  'sync-types': {
    script: HUB_IMPORT_SCRIPT,
    args: ['types'],
    republish: false,
    label: 'Sync content types',
  },
  // Schemas then types, in one run: what a field-localisation change (ADR-0031) needs.
  'sync-schemas-and-types': {
    script: HUB_IMPORT_SCRIPT,
    args: ['schemas-and-types'],
    republish: false,
    label: 'Sync schemas & content types',
  },
  'seed-extensions': {
    script: HUB_IMPORT_SCRIPT,
    args: ['extensions'],
    republish: false,
    label: 'Seed extensions',
  },
  'sync-extensions': {
    script: HUB_IMPORT_SCRIPT,
    args: ['extensions'],
    republish: false,
    label: 'Sync extensions',
  },
  // Webhooks are seeded through the Management API rather than dc-cli (dc-cli
  // strips secret headers), but they're the same script and the same step
  // vocabulary — seed and sync are one operation, as with schemas and types.
  'seed-webhooks': {
    script: HUB_IMPORT_SCRIPT,
    args: ['webhooks'],
    republish: false,
    label: 'Seed webhooks',
  },
  'sync-webhooks': {
    script: HUB_IMPORT_SCRIPT,
    args: ['webhooks'],
    republish: false,
    label: 'Sync webhooks',
  },
  'wipe-webhooks': {
    script: HUB_WIPE_SCRIPT,
    args: ['webhooks'],
    republish: false,
    label: 'Remove webhooks',
  },
  'seed-items': {
    script: HUB_IMPORT_SCRIPT,
    args: ['content'],
    republish: true,
    label: 'Seed content items',
    perSet: true,
  },
  'sync-items': {
    script: HUB_IMPORT_SCRIPT,
    args: ['content'],
    republish: false,
    label: 'Sync content items',
    perSet: true,
  },
  'wipe-items': {
    script: HUB_WIPE_SCRIPT,
    args: ['content'],
    republish: false,
    label: 'Wipe content items',
    perSet: true,
  },
  // The per-resource teardowns mirror the seed operations above. Each refuses
  // when something still depends on it — types while items use them, schemas
  // while types reference them — naming the step to run first.
  'wipe-types': {
    script: HUB_WIPE_SCRIPT,
    args: ['types'],
    republish: false,
    label: 'Wipe content types',
  },
  'wipe-schemas': {
    script: HUB_WIPE_SCRIPT,
    args: ['schemas'],
    republish: false,
    label: 'Wipe schemas',
  },
  'wipe-extensions': {
    script: HUB_WIPE_SCRIPT,
    args: ['extensions'],
    republish: false,
    label: 'Wipe extensions',
  },
  // A set scopes the content step of a full run; the model steps ignore it.
  'seed-all': {
    script: HUB_IMPORT_SCRIPT,
    args: ['all'],
    republish: true,
    label: 'Seed all',
    perSet: true,
  },
  'sync-all': {
    script: HUB_IMPORT_SCRIPT,
    args: ['all'],
    republish: false,
    label: 'Sync all',
    perSet: true,
  },
  'wipe-all': { script: HUB_WIPE_SCRIPT, args: ['all'], republish: false, label: 'Wipe all' },
}

// ── App ───────────────────────────────────────────────────────────────────────

const app = new Hono()

app.use('*', cors({ origin: 'http://localhost:5174' }))

// ── Field localisation (ADR-0031) ─────────────────────────────────────────────

/** The resolver `hub:import` uses, and the model's localised fields from the repo's schemas. */
async function fieldLocalisationModel() {
  const lib = (await import(
    pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'field-localisation.mjs')).href
  )) as typeof import('../../../packages/hub-management/scripts/lib/field-localisation.mjs')
  const dir = path.join(HUB_MANAGEMENT_ROOT, 'content-type-schemas', 'schemas')
  const schemas = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf-8')) as { $id: string })
  return { lib, inventory: lib.fieldInventory(schemas) }
}

/**
 * Live items per content type across the given repositories. Pages after the
 * first are fetched in parallel, and the whole count gives up after 10s, so a
 * large hub can't hold up a save.
 */
async function countLiveItemsBySchema(token: string, repoIds: string[]) {
  const signal = AbortSignal.timeout(10_000)
  type Page = {
    _embedded?: { 'content-items'?: { body?: { _meta?: { schema?: string } } }[] }
    page?: { totalPages?: number }
  }
  const fetchPage = async (repoId: string, page: number) => {
    const url = `${AMPLIENCE_API}/content-repositories/${repoId}/content-items?status=ACTIVE&size=100&page=${page}`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal })
    if (!res.ok) throw new Error(`HTTP ${res.status} listing items`)
    return (await res.json()) as Page
  }
  const pages = await Promise.all(
    repoIds.map(async (repoId) => {
      const first = await fetchPage(repoId, 0)
      const rest = Array.from({ length: (first.page?.totalPages ?? 1) - 1 }, (_, i) =>
        fetchPage(repoId, i + 1),
      )
      return [first, ...(await Promise.all(rest))]
    }),
  )
  const counts = new Map<string, number>()
  for (const page of pages.flat()) {
    for (const item of page._embedded?.['content-items'] ?? []) {
      const schema = item.body?._meta?.schema
      if (schema !== undefined) counts.set(schema, (counts.get(schema) ?? 0) + 1)
    }
  }
  return counts
}

/** Why a hub's field localisation can't be saved, or undefined when it can. */
async function fieldLocalisationError(setting: unknown) {
  const { lib, inventory } = await fieldLocalisationModel()
  try {
    lib.resolveFieldLocalisation(setting, inventory)
    return undefined
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

// GET /api/field-localisation  — the checklist: each owner's localised fields
app.get('/api/field-localisation', async (c) => {
  const { inventory } = await fieldLocalisationModel()
  return c.json(Object.fromEntries([...inventory.owners].map(([owner, f]) => [owner, [...f]])))
})

// POST /api/environments/:name/field-localisation/impact  — content types a
// change reshapes, with their live items on the hub (null when it can't be read)
app.post('/api/environments/:name/field-localisation/impact', async (c) => {
  const { name } = c.req.param()
  const { fieldLocalisation } = await c.req.json<{ fieldLocalisation?: unknown }>()
  const env = (await readConfig()).environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)

  const { lib, inventory } = await fieldLocalisationModel()
  let affected: string[]
  try {
    affected = lib.affectedContentTypes(
      inventory,
      lib.resolveFieldLocalisation(env.fieldLocalisation, inventory),
      lib.resolveFieldLocalisation(fieldLocalisation, inventory),
    )
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400)
  }
  if (affected.length === 0) return c.json([])

  let counts: Map<string, number>
  try {
    const token = await getAmplienceToken(env.clientId, env.clientSecret)
    const repos = [env.repoContent, env.repoSlots, env.repoSiteComponents, env.repoProducts].filter(
      (id): id is string => (id ?? '') !== '',
    )
    counts = await countLiveItemsBySchema(token, repos)
  } catch (err) {
    console.error(`Couldn't count items on "${name}" for field localisation:`, err)
    return c.json(affected.map((schema) => ({ schema, count: null })))
  }
  return c.json(affected.map((schema) => ({ schema, count: counts.get(schema) ?? 0 })))
})

// GET /api/environments
app.get('/api/environments', async (c) => {
  const config = await readConfig()
  return c.json(config)
})

// POST /api/environments  — add a new environment
app.post('/api/environments', async (c) => {
  const body = await c.req.json<Environment>()
  const invalid = await fieldLocalisationError(body.fieldLocalisation)
  if (invalid !== undefined) return c.json({ error: invalid }, 400)
  const config = await readConfig()

  // The GUI collects a label, not an identifier — derive one when it's absent
  // (an explicit name from an API caller or an older client still wins).
  const name =
    (body.name ?? '').trim() ||
    deriveIdentifier(body.label ?? '', [
      // A hub can't take a set's name: `active` is one field, and a hub wins the
      // tie, so the set would become unreachable from the panel.
      ...FIXTURE_SETS.map((s) => s.name),
      LEGACY_FIXTURES_NAME,
      ...config.environments.map((e) => e.name),
    ])

  if (config.environments.some((e) => e.name === name)) {
    return c.json({ error: `A hub with the identifier "${name}" already exists.` }, 409)
  }

  const env: Environment = { ...body, name }
  config.environments.push(env)

  // Auto-activate if this is the first environment, and write env files so
  // the web app picks up the new hub immediately without a manual activate.
  if (config.environments.length === 1) {
    config.active = name
    await writeActiveEnvFiles(config)
  }

  await writeConfig(config)
  return c.json(config, 201)
})

// PUT /api/environment-order  — persist the hub order
app.put('/api/environment-order', async (c) => {
  const { names } = await c.req.json<{ names?: unknown }>()
  if (!Array.isArray(names) || !names.every((n) => typeof n === 'string')) {
    return c.json({ error: 'Expected { names: string[] }.' }, 400)
  }
  const config = await readConfig()
  config.environments = applyOrder(config.environments, names)
  await writeConfig(config)
  return c.json(config)
})

// PUT /api/environment-groups  — rename a group across all its hubs
app.put('/api/environment-groups', async (c) => {
  const { from, to } = await c.req.json<{ from?: unknown; to?: unknown }>()
  if (
    typeof from !== 'string' ||
    typeof to !== 'string' ||
    from.trim() === '' ||
    to.trim() === ''
  ) {
    return c.json({ error: 'Expected { from, to } as non-blank strings.' }, 400)
  }
  const config = await readConfig()
  config.environments = renameGroup(config.environments, from, to)
  await writeConfig(config)
  return c.json(config)
})

// PUT /api/environments/:name  — update an existing environment
app.put('/api/environments/:name', async (c) => {
  const { name } = c.req.param()
  const body = await c.req.json<Environment>()
  const invalid = await fieldLocalisationError(body.fieldLocalisation)
  if (invalid !== undefined) return c.json({ error: invalid }, 400)
  const config = await readConfig()

  const idx = config.environments.findIndex((e) => e.name === name)
  if (idx === -1) {
    return c.json({ error: `Environment "${name}" not found.` }, 404)
  }

  if (name !== body.name && config.active === name) {
    config.active = body.name
  }

  config.environments[idx] = body
  await writeConfig(config)

  // If the updated environment is currently active, keep the env files in sync.
  if (config.active === body.name) {
    await writeActiveEnvFiles(config)
  }

  return c.json(config)
})

// PUT /api/fixtures is gone: a set's brand is declared in its own `set.json`,
// so there is nothing per-deployment left to edit. One override applied to
// whichever set was active meant switching set never changed the brand.

// GET /api/fixture-sets  — the sets on disk, for the panel's Fixture Sets list
app.get('/api/fixture-sets', (c) => c.json(FIXTURE_SETS))

/**
 * PATCH /api/environments/:name/activate
 *
 * `:name` is a hub's identifier or a fixture set's name — exactly one thing is
 * active across the panel, so one endpoint sets it either way. The legacy
 * `fixtures` sentinel still resolves, for a config or a client that predates the
 * sets having names of their own.
 */
app.patch('/api/environments/:name/activate', async (c) => {
  const { name } = c.req.param()
  const config = await readConfig()
  const requested = migrateActive(name, FIXTURE_SETS)

  const known =
    config.environments.some((e) => e.name === requested) ||
    FIXTURE_SETS.some((s) => s.name === requested)
  if (!known) {
    const sets = FIXTURE_SETS.map((s) => s.name).join(', ')
    return c.json({ error: `No hub or fixture set named "${name}". Sets on disk: ${sets}.` }, 404)
  }

  config.active = requested
  await writeConfig(config)

  // Write the connection and site vars to both .env files, so `pnpm dev` and the
  // hub:* scripts agree on what is live without any manual editing. A fixture
  // set clears the connection vars and pins the app to the mock.
  await writeActiveEnvFiles(config)

  return c.json(config)
})

// DELETE /api/environments/:name
app.delete('/api/environments/:name', async (c) => {
  const { name } = c.req.param()
  const config = await readConfig()

  const before = config.environments.length
  config.environments = config.environments.filter((e) => e.name !== name)

  if (config.environments.length === before) {
    return c.json({ error: `Environment "${name}" not found.` }, 404)
  }

  // Deleting the active hub leaves the env files pointing at credentials that
  // no longer exist, so fall back to a fixture set — which always works offline
  // — and rewrite them, rather than leaving the app aimed at nothing.
  const wasActive = config.active === name
  if (wasActive) {
    config.active = config.environments[0]?.name ?? DEFAULT_ACTIVE
  }

  await writeConfig(config)
  if (wasActive) await writeActiveEnvFiles(config)
  return c.json(config)
})

// POST /api/amplience/discover  — resolve hub + repos from a credential pair
app.post('/api/amplience/discover', async (c) => {
  const body = await c.req.json<{ clientId?: string; clientSecret?: string }>()
  const { clientId, clientSecret } = body
  if (!clientId || !clientSecret) {
    return c.json({ error: 'clientId and clientSecret are required' }, 400)
  }
  try {
    const hubs = await discoverHubs(clientId, clientSecret)
    return c.json({ hubs })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return c.json({ error: `Discovery failed: ${message}` }, 500)
  }
})

// ── Permissions ───────────────────────────────────────────────────────────────

// POST /api/amplience/permissions — preflight what a credential pair can read
// (live GET probes) and write (permission-filtered HAL links) across the
// resource areas the seed/sync/wipe operations touch. Takes credentials in
// the body (like /api/amplience/discover) so the settings modal can check
// form values that haven't been saved yet.
app.post('/api/amplience/permissions', async (c) => {
  const body = await c.req.json<{
    clientId?: string
    clientSecret?: string
    hubId?: string
    repoContent?: string
    repoSlots?: string
    repoSiteComponents?: string
    repoProducts?: string
  }>()
  const { clientId, clientSecret, hubId } = body
  if (!clientId || !clientSecret || !hubId) {
    return c.json({ error: 'clientId, clientSecret and hubId are required' }, 400)
  }

  try {
    const token = await getAmplienceToken(clientId, clientSecret)
    const fetchJson: FetchJson = async (url) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      let resBody: unknown = null
      try {
        resBody = await res.json()
      } catch {
        resBody = null
      }
      return { status: res.status, body: resBody }
    }
    const report = await buildPermissionsReport(
      {
        hubId,
        repoContent: body.repoContent ?? '',
        repoSlots: body.repoSlots ?? '',
        repoSiteComponents: body.repoSiteComponents ?? '',
        repoProducts: body.repoProducts ?? '',
      },
      fetchJson,
    )

    // DAM AssetStore read + write live in Content Hub (a separate GraphQL API)
    // but use the same token, so they're probed independently of DC hub
    // readability and appended to the same report. A failure here shouldn't
    // sink the whole preflight — record it as a check-level error instead.
    try {
      const damCheck = await buildDamCheck(liveGqlFetch(token))
      report.checks.push(damCheck)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      report.checks.push({
        key: 'dam',
        label: 'DAM AssetStore (media library)',
        read: 'error',
        write: 'error',
        detail: `probe failed: ${message}`,
      })
    }

    // Workforce content flows run on the same GraphQL API but NOT on the same
    // credential: client credentials have no flow access at all, so this probe
    // uses the organization's personal access token (ADR-0023). The
    // organization is resolved first because that is what a token is scoped to.
    // Probed independently for the same reason as DAM, and equally fail-soft.
    try {
      const config = await readConfig()
      const resolved = await resolveCmsHubId(fetchJson, hubId)
      if (resolved.organizationId !== undefined) {
        report.hub.organizationId = resolved.organizationId
        await rememberOrganization(hubId, resolved.organizationId)
      }
      const pat = resolvePat(config.organizations ?? [], resolved.organizationId, process.env)
      const workforceCheck = await buildWorkforceCheck(
        pat.token === undefined ? undefined : liveGqlFetch(pat.token),
        fetchJson,
        hubId,
        { preresolved: resolved, patState: pat.state },
      )
      report.checks.push(workforceCheck)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      report.checks.push({
        key: WORKFORCE_KEY,
        label: WORKFORCE_LABEL,
        read: 'error',
        write: 'error',
        detail: `probe failed: ${message}`,
      })
    }

    return c.json(report)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return c.json({ error: `Permissions check failed: ${message}` }, 500)
  }
})

// ── Workforce access (ADR-0023) ───────────────────────────────────────────────

/**
 * Fill in an environment's `organizationId` once it is known, so the setup panel
 * can say which hubs a token covers without a Management API call per hub. A
 * no-op when it is already recorded or the hub isn't one of ours.
 */
async function rememberOrganization(hubId: string, organizationId: string): Promise<void> {
  const config = await readConfig()
  const env = config.environments.find((candidate) => candidate.hubId === hubId)
  if (env === undefined || env.organizationId === organizationId) return
  env.organizationId = organizationId
  await writeConfig(config)
}

/**
 * What a pasted token turns out to be.
 *
 * `wrong-org` is the one worth catching: a token that is perfectly valid but
 * belongs to a different organization is indistinguishable from a good one
 * until a hub in *this* organization is probed with it, which is how a bad
 * paste used to be discovered — as a failing credentials row some steps later.
 */
type TokenVerdict =
  | { state: 'ok'; label?: string }
  | { state: 'denied'; detail: string }
  | { state: 'wrong-org'; covers: string[] }
  | { state: 'unverified' }

/**
 * Ask the token which organizations it can see. That answers three questions at
 * once — is it a real token, does it reach this organization, and what is that
 * organization called — so it is worth doing before storing rather than after.
 *
 * An inconclusive answer is deliberately NOT a rejection: no network, or a
 * response we don't recognise, must not stop someone saving a token that is
 * probably fine.
 */
async function verifyToken(token: string, organizationId: string): Promise<TokenVerdict> {
  let res
  try {
    res = await liveGqlFetch(token)(ORGANIZATIONS_QUERY)
  } catch {
    return { state: 'unverified' }
  }

  const errors = gqlErrors(res.body)
  if (isAuthError(errors)) {
    return { state: 'denied', detail: errors?.[0]?.message ?? 'the token was not accepted' }
  }

  const organizations = organizationsIn(res.body)
  if (organizations.length === 0) return { state: 'unverified' }

  const match = organizations.find((org) => org.id === organizationId)
  if (match === undefined) {
    return { state: 'wrong-org', covers: organizations.map((org) => org.label ?? org.id) }
  }
  return { state: 'ok', ...(match.label !== undefined ? { label: match.label } : {}) }
}

// GET /api/workforce/organizations — which organizations have a token, which
// hubs each one covers, and whether one is awaiting approval. Never the tokens.
app.get('/api/workforce/organizations', async (c) => {
  const config = await readConfig()
  return c.json({
    organizations: publicOrganizations(config.organizations ?? [], config.environments),
    // An environment variable outranks everything stored here, so the panel has
    // to say so — otherwise replacing a token appears to change nothing.
    envOverride: PAT_ENV_VARS.some((name) => (process.env[name] ?? '').trim() !== ''),
  })
})

// PUT /api/workforce/organizations/:id/token — store a token pasted in from
// Dynamic Content, once it has been checked against this organization. Clears
// any outstanding request for one.
app.put('/api/workforce/organizations/:id/token', async (c) => {
  const organizationId = c.req.param('id')
  const { token } = await c.req.json<{ token?: string }>()
  if (token === undefined || token.trim() === '') {
    return c.json({ error: 'token is required' }, 400)
  }

  const verdict = await verifyToken(token.trim(), organizationId)
  if (verdict.state === 'denied') {
    return c.json({ error: `Amplience did not accept that token — ${verdict.detail}` }, 400)
  }
  if (verdict.state === 'wrong-org') {
    return c.json(
      {
        error: `That token works, but not for this organization. It covers ${verdict.covers.join(', ')}. Create one from a hub in this organization instead.`,
      },
      400,
    )
  }

  const config = await readConfig()
  const stored = storeToken(config.organizations ?? [], organizationId, token)
  config.organizations =
    verdict.state === 'ok' && verdict.label !== undefined
      ? upsertOrganization(stored, organizationId, { label: verdict.label })
      : stored
  await writeConfig(config)
  // The token is organization-scoped, so storing one changes what the active
  // hub can do. Rewriting the env files here is what puts AMPLIENCE_PAT in
  // front of the terminal commands without making someone re-activate the hub.
  await writeActiveEnvFiles(config)
  return c.json({
    organizations: publicOrganizations(config.organizations, config.environments),
    ...(verdict.state === 'unverified'
      ? { warning: 'Saved, but it could not be checked against Amplience just now.' }
      : {}),
  })
})

// DELETE /api/workforce/organizations/:id/token — forget it, so a wrong one can
// be replaced. Nothing leaves this machine; the token stays live in Amplience
// until someone deletes it there.
app.delete('/api/workforce/organizations/:id/token', async (c) => {
  const organizationId = c.req.param('id')
  const config = await readConfig()
  config.organizations = removeToken(config.organizations ?? [], organizationId)
  await writeConfig(config)
  // Removing it has to reach the env files too, or a token that has been
  // forgotten here keeps working in the terminal.
  await writeActiveEnvFiles(config)
  return c.json({ organizations: publicOrganizations(config.organizations, config.environments) })
})

// POST /api/workforce/organizations/:id/token/request — record that a token has
// been asked for. A non-admin's request waits on an organization admin, so the
// hub is saved without one and the row reads "awaiting approval" until it lands.
app.post('/api/workforce/organizations/:id/token/request', async (c) => {
  const organizationId = c.req.param('id')
  const config = await readConfig()
  config.organizations = upsertOrganization(config.organizations ?? [], organizationId, {
    patRequestedAt: new Date().toISOString(),
  })
  await writeConfig(config)
  return c.json({ organizations: publicOrganizations(config.organizations, config.environments) })
})

// ── Vercel provisioning (ADR-0017) ─────────────────────────────────────────────

// ── Flows tab (ADR-0023, QL-127) ──────────────────────────────────────────────

/** Where the checked-in flow fixtures live, with `local/` beside them. */
const FLOWS_DIR = path.join(HUB_MANAGEMENT_ROOT, 'flows')

/**
 * The flow fixtures in the repository, checked-in and locally-pulled.
 *
 * ⚠️ The label is the identity — it is what a push matches on and what the grid
 * matches on — so a label defined in both homes is refused rather than resolved
 * by precedence, by the same `mergeFixtures` the commands use. Sharing that
 * function rather than re-implementing it is the point: a grid that silently
 * picked one copy would disagree with the push it is describing.
 */
async function readFlowFixtures(): Promise<FlowFixture[]> {
  const { mergeFixtures, LOCAL_DIR } = (await import(
    pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'fixtures.mjs')).href
  )) as typeof import('../../../packages/hub-management/scripts/lib/fixtures.mjs')

  const read = (dir: string, local: boolean) => {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const parsed: unknown = JSON.parse(readFileSync(path.join(dir, name), 'utf-8'))
        const label = deepGet(parsed, ['label'])
        return {
          label: typeof label === 'string' ? label : name.replace(/\.json$/, ''),
          source: local ? `flows/${LOCAL_DIR}/${name}` : `flows/${name}`,
          value: { file: name, local },
        }
      })
  }

  return mergeFixtures(read(FLOWS_DIR, false), read(path.join(FLOWS_DIR, LOCAL_DIR), true)).map(
    (entry) => ({ label: entry.label, file: entry.value.file, local: entry.value.local }),
  )
}

type FlowFixture = { label: string; file: string; local: boolean }

/**
 * GET /api/workforce/fixtures — the grid's rows, from disk alone.
 *
 * Deliberately separate from reading the hubs, and deliberately first: rows are
 * files and columns are config, so the whole grid can be on screen before any
 * Workforce call is made. Only the cells need the network.
 *
 * Shaped as a map of subjects rather than a bare array so the listeners and
 * extensions tables can be added to the same response (QL-166, QL-167) without
 * the client learning a second endpoint shape.
 */
app.get('/api/workforce/fixtures', async (c) => {
  try {
    return c.json({ flows: await readFlowFixtures() })
  } catch (err) {
    // A fixtures failure is a repository problem, not a hub problem: both
    // labels defined twice, say. Reported as a value so the grid can show the
    // reason rather than rendering as "no flows in the repo".
    return c.json({ flows: [], flowsError: err instanceof Error ? err.message : String(err) })
  }
})

/**
 * GET /api/workforce/hubs/:name/flows — one hub's column.
 *
 * ⚠️ One hub per request, where QL-127 fanned out across the fleet in one.
 * The fan-out meant the slowest hub decided when *anything* appeared, and with
 * three tables coming it would have meant the slowest hub in the slowest table
 * deciding for all three. Per hub, each column fills as it answers.
 *
 * Never 500s for a hub that simply cannot be read: an absent token is a setup
 * step, not an error, and a column that failed must still render as a column.
 * Only an unknown hub is a 404, because that is a bug in the caller.
 */
app.get('/api/workforce/hubs/:name/flows', async (c) => {
  const name = c.req.param('name')
  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (env === undefined) return c.json({ error: `No hub called "${name}".` }, 404)

  // No organization on the hub yet means nothing can be looked up: the opaque
  // Workforce hub id is built from it. Reported as the same "set this up"
  // state as a missing token, because that is what it is.
  if ((env.organizationId ?? '') === '' || (env.hubId ?? '') === '') {
    return c.json({ unavailable: { reason: 'no-token' as const } })
  }

  const { token } = resolvePat(config.organizations ?? [], env.organizationId, process.env)
  const result = await readHubFlows(
    token === undefined ? undefined : liveGqlFetch(token),
    cmsHubIdFor(env.organizationId!, env.hubId),
  )

  // `rows`, not `flows`: the same key every subject's per-hub endpoint
  // answers with, so one client-side resolver serves all three grids.
  return result.ok
    ? c.json({ rows: result.flows satisfies HubFlow[] })
    : c.json({
        unavailable: {
          reason: result.reason,
          ...(result.reason === 'no-token' ? {} : { detail: result.detail }),
        },
      })
})

// ── Per-cell flow operations (QL-162) ─────────────────────────────────────────

/**
 * Flow operations in flight, keyed per cell by `opKey`.
 *
 * ⚠️ Deliberately a different map from `runningOps`. That one is keyed by
 * environment name and holds the spawned seed/sync child so the cancel
 * endpoint can kill it; a flow op sharing that key space would be killed by a
 * cancel meant for a seed, or would evict the seed's entry so that cancel then
 * found nothing. Flow ops are in-process GraphQL calls with no child to kill —
 * they are tracked only so a second click, or a held-down key, cannot start
 * the same operation twice.
 */
const runningFlowOps = new Set<string>()

/** The actions the route accepts. Widened here so adding one is a single edit. */
const FLOW_ACTIONS: readonly FlowAction[] = ['push', 'sync', 'remove', 'enable', 'disable']

/** The full fixture bodies, for a push. The grid only needs their labels. */
async function readFlowFixtureBodies(): Promise<Record<string, unknown>[]> {
  const { mergeFixtures, LOCAL_DIR } = (await import(
    pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'fixtures.mjs')).href
  )) as typeof import('../../../packages/hub-management/scripts/lib/fixtures.mjs')

  const read = (dir: string) => {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const value = JSON.parse(readFileSync(path.join(dir, name), 'utf-8')) as Record<
          string,
          unknown
        >
        const label = typeof value.label === 'string' ? value.label : name.replace(/\.json$/, '')
        return { label, source: name, value }
      })
  }
  return mergeFixtures(read(FLOWS_DIR), read(path.join(FLOWS_DIR, LOCAL_DIR))).map((e) => e.value)
}

/** The extension catalogue, checked-in plus `local/`, as the commands read it. */
async function readExtensionCatalogue() {
  const [{ mergeCatalogue, parseEntry }, { LOCAL_DIR }] = await Promise.all([
    import(
      pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'extensions.mjs')).href
    ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/extensions.mjs')>,
    import(
      pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'fixtures.mjs')).href
    ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/fixtures.mjs')>,
  ])
  const base = path.join(HUB_MANAGEMENT_ROOT, 'workforce-extensions')
  const read = (dir: string) => {
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => ({
        source: path.join(path.basename(dir), name),
        value: parseEntry(JSON.parse(readFileSync(path.join(dir, name), 'utf-8')), name),
      }))
  }
  return mergeCatalogue(read(base), read(path.join(base, LOCAL_DIR)))
}

/** Resolve a hub's Workforce credentials, or throw a reason worth showing. */
function workforceFetchFor(env: Environment, organizations: Organization[]) {
  if ((env.organizationId ?? '') === '' || (env.hubId ?? '') === '') {
    throw new Error(
      `"${env.label}" has no organization recorded yet, so its Workforce hub id cannot be built. ` +
        `Run the credentials check on it first.`,
    )
  }
  const { token } = resolvePat(organizations, env.organizationId, process.env)
  if (token === undefined) {
    throw new Error(
      `No Workforce personal access token for "${env.label}"'s organization. Set one up from ` +
        `the hub's credentials check.`,
    )
  }
  const organizationId = env.organizationId
  return { token, gql: liveGqlFetch(token), hubRef: cmsHubIdFor(organizationId, env.hubId) }
}

const CREATE_FLOW_OP = `mutation create($input: CreateContentFlowInput!) {
  createContentFlow(input: $input) { id label }
}`

const UPDATE_FLOW_OP = `mutation update($input: UpdateContentFlowInput!) {
  updateContentFlow(input: $input) { id label }
}`

const DELETE_FLOW_OP = `mutation removeFlow($id: ID!) {
  deleteContentFlow(input: { id: $id })
}`

// ⚠️ A mutation of its own, not a field on `UpdateContentFlowInput` — that
// input carries id, label, description, flow and icon, and no status at all
// (confirmed by probe, 17 Oct 2026). Which is the good outcome twice over:
// flipping a status needs no flow body, so it cannot overwrite a graph someone
// adjusted on the hub, and a sync has never been able to reset a flow's
// enabled state as a side effect.
const SET_FLOW_STATUS_OP = `mutation setStatus($id: ID!, $status: ContentFlowStatus!) {
  setContentFlowStatus(input: { id: $id, status: $status })
}`

const INSTALL_EXTENSION_OP = `mutation install($input: CreateExtensionInstanceInput!) {
  createExtensionInstance(input: $input) { id label }
}`

/** Send a mutation, turning a GraphQL error into a thrown Error. */
async function mutateWorkforce(
  gql: GqlFetch,
  query: string,
  variables: Record<string, unknown>,
): Promise<unknown> {
  const res = await gql(query, variables)
  const errors = gqlErrors(res.body)
  if (errors !== undefined) throw new Error(errors[0]?.message ?? 'The mutation was refused.')
  if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
  return deepGet(res.body, ['data'])
}

/**
 * POST /api/workforce/flows/:action — push, sync or remove one flow on one hub.
 *
 * Small JSON in, small JSON out: the cell shows a spinner then a tick, and the
 * returned steps go to the shared log drawer. Not streamed — these are a
 * handful of GraphQL calls over a few seconds, where a spinner already answers
 * "is it doing something" and the step list answers "what did it do".
 *
 * ⚠️ Every guard is re-derived from a **fresh read** of the hub rather than
 * trusted from the request. The grid that produced the click can be minutes
 * old, and the three states that must not be acted on — already there, already
 * gone, duplicated — are exactly the ones that appear in that window.
 */
app.post('/api/workforce/flows/:action', async (c) => {
  const action = c.req.param('action') as FlowAction
  if (!FLOW_ACTIONS.includes(action)) {
    return c.json({ error: `Unknown action "${c.req.param('action')}".` }, 400)
  }

  const body = await c.req.json<{ hub?: string; label?: string; confirm?: string }>()
  const hubName = (body.hub ?? '').trim()
  const label = (body.label ?? '').trim()
  if (hubName === '' || label === '') return c.json({ error: 'hub and label are required.' }, 400)

  const config = await readConfig()
  const env = config.environments.find((e) => e.name === hubName)
  if (env === undefined) return c.json({ error: `No hub called "${hubName}".` }, 404)

  const steps = new Steps()
  const fail = (error: string, status: 400 | 409 | 500) =>
    c.json({ ok: false, action, hub: hubName, label, steps: steps.all(), error }, status)

  // ⚠️ Removal needs the label typed back, checked here as well as in the
  // dialog: a guard that exists only in the browser is not a guard, and this
  // is the one action with no undo.
  if (action === 'remove' && !confirmsRemoval(body.confirm, label)) {
    return fail(
      `Removing "${label}" from ${env.label} needs the flow's label typed back to confirm. It ` +
        `deletes the flow and its run history on that hub, and cannot be undone.`,
      400,
    )
  }

  // A repeat — a double click, or a key held down — must not start a second
  // copy of an operation that is already mutating the hub.
  const key = opKey(hubName, label, action)
  if (runningFlowOps.has(key)) return fail(`That operation is already running.`, 409)
  runningFlowOps.add(key)

  try {
    const { token, gql, hubRef } = workforceFetchFor(env, config.organizations ?? [])

    const onHub = await readHubFlows(gql, hubRef)
    if (!onHub.ok) {
      return fail(onHub.reason === 'no-token' ? 'No token for this hub.' : onHub.detail, 500)
    }
    steps.add('read the hub', `${onHub.flows.length} flows`)

    const match = matchForAction(onHub.flows, label, action, env.label)
    if (!match.ok) return fail(match.error, 409)

    if (match.action === 'delete') {
      await mutateWorkforce(gql, DELETE_FLOW_OP, { id: match.flow.id })
      steps.add('removed flow', label)
      return c.json({ ok: true, action, hub: hubName, label, steps: steps.all() })
    }

    // Enable and disable return here, before the fixture is read: the status
    // lives on the hub's flow, not in the repository, so none of what follows
    // — the fixture, the extension installs, the token resolution — applies.
    if (match.action === 'status') {
      if (match.already) {
        steps.add(`already ${match.status.toLowerCase()}`, label)
      } else {
        await mutateWorkforce(gql, SET_FLOW_STATUS_OP, {
          id: match.flow.id,
          status: match.status,
        })
        steps.add(match.status === 'ENABLED' ? 'enabled flow' : 'disabled flow', label)
      }
      return c.json({
        ok: true,
        action,
        hub: hubName,
        label,
        steps: steps.all(),
        flowId: match.flow.id,
      })
    }

    const fixture = (await readFlowFixtureBodies()).find((f) => f.label === label)
    if (fixture === undefined) {
      return fail(`No flow fixture called "${label}" in the repository any more.`, 400)
    }

    const [{ readRegistry, listenerSchemas }, flowsLib, extensionsLib] = await Promise.all([
      import(
        pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'workforce-api.mjs')).href
      ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/workforce-api.mjs')>,
      import(
        pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'flows.mjs')).href
      ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/flows.mjs')>,
      import(
        pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'extensions.mjs')).href
      ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/extensions.mjs')>,
    ])

    const mgmtToken = await getAmplienceToken(env.clientId, env.clientSecret)
    const organizationId = env.organizationId!
    let { registry } = await readRegistry(token, mgmtToken, env.hubId, organizationId)

    // Matches `pnpm flows:push`: an extension the catalogue knows and the hub
    // has not got is installed rather than refused. It is a change to the hub
    // nobody explicitly asked for, so it gets its own step in the log.
    const catalogue = await readExtensionCatalogue()
    for (const want of extensionsLib.missingExtensions([fixture], registry.extensionInstances)) {
      const entry = extensionsLib.findEntry(catalogue, want.extensionId)
      if (entry?.installable !== true) continue
      const resolvedEnv = extensionsLib.resolveEnv(entry.env, {
        env: process.env,
        hubId: env.hubId,
        hubName: env.hubName,
        source: entry.label,
      })
      await mutateWorkforce(gql, INSTALL_EXTENSION_OP, {
        input: extensionsLib.installInput(entry, {
          version: want.version,
          hubRef,
          env: resolvedEnv,
        }),
      })
      steps.add(
        'installed extension',
        `${entry.label}${want.version === undefined ? '' : ` (v${want.version})`}`,
      )
      // Re-read, so resolution sees what was just installed.
      registry = (await readRegistry(token, mgmtToken, env.hubId, organizationId)).registry
    }

    // The declaration replays each bound listener's schema, and the list query
    // does not return one — shared with `flows:push` so the two cannot drift.
    const needed = new Set<string>()
    for (const act of (fixture.flow as { actions?: { config?: Record<string, unknown> }[] })
      ?.actions ?? []) {
      const token_ = act?.config?.['amp:webhookId']
      const hit = typeof token_ === 'string' ? /^\$\{listener:([^}]*)\}$/.exec(token_) : null
      if (hit !== null) needed.add(hit[1].trim())
    }
    if (needed.size > 0) {
      registry.listeners = await listenerSchemas(token, registry.listeners, needed)
    }

    const { flow, warnings } = flowsLib.resolveGraph(fixture, registry, {
      hub: env.label,
      catalogue: extensionsLib.catalogueIndex(catalogue),
    })
    const { flow: ready, cleared } = flowsLib.clearReviewers(flow)
    if (cleared > 0) steps.add('cleared review steps', `${cleared} reviewer list`)

    if (match.action === 'create') {
      const made = await mutateWorkforce(gql, CREATE_FLOW_OP, {
        input: flowsLib.createFlowInput(fixture, ready, hubRef),
      })
      steps.add('created flow', label)
      return c.json({
        ok: true,
        action,
        hub: hubName,
        label,
        steps: steps.all(),
        flowId: deepGet(made, ['createContentFlow', 'id']),
        ...(warnings.length === 0 ? {} : { warnings }),
      })
    }

    await mutateWorkforce(gql, UPDATE_FLOW_OP, {
      input: flowsLib.updateFlowInput(fixture, ready, match.flow.id),
    })
    steps.add('updated flow', label)
    return c.json({
      ok: true,
      action,
      hub: hubName,
      label,
      steps: steps.all(),
      flowId: match.flow.id,
      ...(warnings.length === 0 ? {} : { warnings }),
    })
  } catch (err) {
    // The steps so far travel with the failure: knowing an extension was
    // installed before the push failed is the difference between a clean retry
    // and a confusing second attempt.
    return fail(err instanceof Error ? err.message : String(err), 500)
  } finally {
    runningFlowOps.delete(key)
  }
})

// POST /api/vercel/preflight — is the Vercel CLI installed and logged in?
// Env-independent; drives whether the "Create Vercel site" action is offered
// and what guidance to show (install / `vercel login`).
app.post('/api/vercel/preflight', async (c) => {
  const version = await execCapture('vercel', ['--version'])
  if (version.code !== 0) {
    return c.json({
      cliInstalled: false,
      authenticated: false,
      detail: 'Vercel CLI not found. Install it with `npm i -g vercel`.',
    })
  }
  const who = await execCapture('vercel', ['whoami'])
  const authenticated = who.code === 0
  const user = authenticated ? who.stdout.trim() : ''
  return c.json({
    cliInstalled: true,
    authenticated,
    version: version.stdout.trim(),
    ...(user !== '' ? { user } : {}),
    ...(authenticated ? {} : { detail: 'Not logged in. Run `vercel login`.' }),
  })
})

// POST /api/environments/:name/vercel/create-site — provision a new Vercel
// project for this environment, push its runtime env vars, deploy, and record
// the resulting URL in webApps[]. Streams progress like the seed/sync ops and
// is cancellable via the existing DELETE …/cancel endpoint (registered under
// `name` in runningOps).
app.post('/api/environments/:name/vercel/create-site', async (c) => {
  const { name } = c.req.param()
  const body = await c.req.json<{
    brand?: string
    sitename?: string
    projectName?: string
    label?: string
    token?: string
    scope?: string
  }>()

  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)
  if (env.hubName.trim() === '') {
    return c.json({ error: 'Environment has no hub name — set one before provisioning.' }, 400)
  }

  const site: VercelSiteInput = {
    brand: body.brand ?? '',
    sitename: body.sitename ?? '',
    ...(body.projectName !== undefined ? { projectName: body.projectName } : {}),
  }
  const projectName = deriveProjectName(env.hubName, site)
  const cliOpts = {
    ...(body.token ? { token: body.token } : {}),
    ...(body.scope ? { scope: body.scope } : {}),
  }
  const fallbackSite = defaultSiteName(env, FIXTURE_SETS)
  const envVars = runtimeEnvVars({ ...env, defaultSite: fallbackSite }, site)
  const cmdEnv = vercelEnv()

  return streamText(c, async (stream) => {
    await stream.writeln(`▶ Create Vercel site "${projectName}" — "${env.label || env.name}"…\n`)
    try {
      // 1. Preflight — fail loud before we create anything.
      const who = await execCapture('vercel', [
        'whoami',
        ...(cliOpts.token ? ['--token', cliOpts.token] : []),
      ])
      if (who.code !== 0) {
        throw new Error('Vercel CLI not authenticated — run `vercel login` (or pass a token).')
      }
      await stream.writeln(`• Authenticated as ${who.stdout.trim()}`)

      // 2. Ensure the project name is unique in this scope, so we create a fresh
      // project rather than silently adopting (and then overwriting) an existing
      // one. `vercel project ls` runs in the same scope the link will use, so no
      // separate team resolution is needed. On any failure we proceed with the
      // requested name (no worse than before).
      let targetName = projectName
      await stream.writeln('\n• Checking project-name availability…')
      let lastOut = ''
      try {
        // `vercel project ls` has no name filter, so page through all projects
        // in the scope (the same scope link uses) via the --next cursor.
        const taken: string[] = []
        let cursor: string | undefined
        for (let page = 0; page < 50; page++) {
          let pageOut = ''
          const listCapture: StreamWriter = {
            write: (t: string) => {
              pageOut += t
              return Promise.resolve(undefined)
            },
          }
          await runCommand(listCapture, 'vercel', projectListArgs(cliOpts, cursor), cmdEnv, {
            cwd: REPO_ROOT,
          })
          lastOut = pageOut
          taken.push(...parseProjectNames(pageOut))
          const next = parseNextCursor(pageOut)
          if (next === null) break
          cursor = next
        }
        targetName = nextAvailableName(projectName, taken)
        await stream.writeln(
          targetName === projectName
            ? `  "${projectName}" is available.`
            : `  "${projectName}" already exists — using "${targetName}".`,
        )
      } catch (err) {
        // Surface WHY the list failed (bad flag, auth, scope…) so it's
        // debuggable rather than silently degrading to a possible overwrite.
        const msg = err instanceof Error ? err.message : String(err)
        const detail = stripAnsi(lastOut)
          .trim()
          .split('\n')
          .filter(Boolean)
          .slice(-4)
          .join('\n    ')
        await stream.writeln(`  ⚠ Could not list existing projects (${msg}).`)
        if (detail !== '') await stream.writeln(`    ${detail}`)
        await stream.writeln('    Proceeding with the requested name.')
      }

      // 3. Link/create the project under the operator's scope. The CLI handles
      // auth + team resolution and writes .vercel/project.json. Run from the
      // repo root so the deploy below uploads the whole workspace.
      await stream.writeln(`\n• Linking project "${targetName}"…`)
      await runCommand(stream, 'vercel', linkArgs(targetName, cliOpts), cmdEnv, {
        cwd: REPO_ROOT,
        envName: name,
      })

      // 4. Configure the project via the API — the settings the CLI can't set:
      // Root Directory = apps/web (a CLI link records "./", breaking Next.js
      // detection) and framework = Next.js (a link leaves it "Other"). Reuses
      // the CLI's own login token, so nothing extra is asked for.
      const token = resolveVercelToken(body.token)
      if (token === null) {
        throw new Error(
          'No Vercel token found — run `vercel login` (or set VERCEL_TOKEN) so the root directory can be set.',
        )
      }
      const { projectId, orgId } = readLinkedProject()
      await stream.writeln('• Setting Root Directory to "apps/web" and framework to Next.js…')
      await configureVercelProject(token, projectId, orgId, 'apps/web')

      // 5. Push the runtime env vars (values via stdin, not argv). Remove first
      // so a re-run overwrites cleanly rather than erroring on an existing var.
      await stream.writeln(`\n• Pushing ${String(envVars.length)} runtime variable(s)…`)
      const discard: StreamWriter = { write: () => Promise.resolve(undefined) }
      for (const v of envVars) {
        for (const target of v.targets) {
          await stream.writeln(`  – ${v.key} → ${target}`)
          await runCommand(discard, 'vercel', envRmArgs(v.key, target, cliOpts), cmdEnv, {
            cwd: REPO_ROOT,
          }).catch(() => {
            // No existing value to remove — expected on a first run.
          })
          // Value via stdin with NO trailing newline — `vercel env add` stores
          // stdin verbatim, so a newline would be baked into the value (and
          // e.g. fail SITE_NAME validation). Close stdin (in runCommand) is
          // what signals end-of-value.
          await runCommand(stream, 'vercel', envAddArgs(v.key, target, cliOpts), cmdEnv, {
            cwd: REPO_ROOT,
            envName: name,
            input: v.value,
          })
        }
      }

      // 6. Deploy to production from the repo root (so the pnpm workspace is
      // present); Vercel builds apps/web via the Root Directory set in step 4.
      await stream.writeln('\n• Deploying to production…')
      let deployOut = ''
      const capture: StreamWriter = {
        write: (t: string) => {
          deployOut += t
          return stream.write(t)
        },
      }
      await runCommand(capture, 'vercel', deployArgs(cliOpts), cmdEnv, {
        cwd: REPO_ROOT,
        envName: name,
      })

      // 7. Record the deployed site in webApps[] — same shape the manual
      //    "Add existing site" form writes, so the two paths converge.
      const url = parseDeploymentUrl(deployOut)
      if (url === null) {
        await stream.writeln(
          '\n⚠ Deploy finished but no URL was found in the output — add the site manually once you have its URL.',
        )
      } else {
        const fresh = await readConfig()
        const target = fresh.environments.find((e) => e.name === name)
        if (target !== undefined) {
          target.webApps.push({
            label: (body.label ?? '').trim(),
            url,
            brand: site.brand.trim() || env.defaultBrand,
            name: site.sitename.trim() || fallbackSite,
            vercelProjectName: targetName,
            ...(cliOpts.scope ? { vercelScope: cliOpts.scope } : {}),
          })
          await writeConfig(fresh)
          await stream.writeln(`\n✓ Recorded site: ${url}`)
        }
      }

      await stream.writeln('\n✓ Done.')
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'Aborted'
          ? 'Aborted by user.'
          : err instanceof Error
            ? err.message
            : String(err)
      await stream.writeln(`\n✗ ${msg}`)
    }
  })
})

// POST /api/environments/:name/vercel/redeploy-site — re-point a provisioned
// site to a different hub ("content source") and redeploy it. A deployment's
// hub is fixed at build time by its env vars (AMPLIENCE_HUB_NAME etc.), so
// switching hubs means: rewrite those vars to the target hub's values, then run
// a fresh prod deploy. On success the site row is moved from the source hub's
// webApps[] to the target's (carrying any edited label/brand/name and the new
// deployment URL). Only sites with a tracked vercelProjectName can be
// redeployed — manual sites have no project to build, so this refuses them.
// Streams progress like create-site and is cancellable via …/cancel (keyed on
// the source `name`).
app.post('/api/environments/:name/vercel/redeploy-site', async (c) => {
  const { name } = c.req.param()
  const body = await c.req.json<{
    index?: number
    targetName?: string
    label?: string
    brand?: string
    sitename?: string
    token?: string
    scope?: string
  }>()

  const index = body.index
  if (index === undefined) return c.json({ error: 'Missing site index.' }, 400)
  const targetName = body.targetName
  if (targetName === undefined || targetName === '') {
    return c.json({ error: 'Missing target hub name.' }, 400)
  }

  const config = await readConfig()
  const sourceEnv = config.environments.find((e) => e.name === name)
  if (!sourceEnv) return c.json({ error: `Environment "${name}" not found.` }, 404)
  const site = sourceEnv.webApps[index]
  if (!site) return c.json({ error: 'Site not found at that index.' }, 404)
  if (site.vercelProjectName === undefined || site.vercelProjectName === '') {
    return c.json(
      {
        error:
          'This site has no tracked Vercel project — it was added manually, not provisioned by Amplience Frontend Starter. Move it without a redeploy instead.',
      },
      400,
    )
  }
  const targetEnv = config.environments.find((e) => e.name === targetName)
  if (!targetEnv) return c.json({ error: `Target hub "${targetName}" not found.` }, 404)
  if (targetEnv.hubName.trim() === '') {
    return c.json({ error: 'Target hub has no hub name — set one before redeploying.' }, 400)
  }

  const projectName = site.vercelProjectName
  const cliOpts = {
    ...(body.token ? { token: body.token } : {}),
    ...((body.scope ?? site.vercelScope) ? { scope: body.scope ?? site.vercelScope } : {}),
  }
  const siteInput: VercelSiteInput = {
    brand: body.brand ?? site.brand,
    sitename: body.sitename ?? site.name,
  }
  // Env vars computed against the TARGET hub — this is what re-points the build.
  const targetFallbackSite = defaultSiteName(targetEnv, FIXTURE_SETS)
  const envVars = runtimeEnvVars({ ...targetEnv, defaultSite: targetFallbackSite }, siteInput)
  // Reset every hub-determining key first (both runtime targets), so a var that
  // no longer applies after the move (e.g. a brand that reverted to default, or
  // a custom-CSS flag the target hub doesn't use) doesn't linger from the old hub.
  const KNOWN_KEYS = [
    'AMPLIENCE_HUB_NAME',
    'SITE_NAME',
    'NEXT_PUBLIC_BRAND',
    'AMPLIENCE_CUSTOM_CSS',
  ]
  const RESET_TARGETS = ['production', 'preview'] as const
  const cmdEnv = vercelEnv()

  return streamText(c, async (stream) => {
    const siteName = site.label || projectName
    await stream.writeln(
      name === targetName
        ? `▶ Updating "${siteName}" and redeploying…\n`
        : `▶ Re-pointing "${siteName}" to "${targetEnv.label || targetEnv.name}" and redeploying…\n`,
    )
    try {
      // 1. Preflight.
      const who = await execCapture('vercel', [
        'whoami',
        ...(cliOpts.token ? ['--token', cliOpts.token] : []),
      ])
      if (who.code !== 0) {
        throw new Error('Vercel CLI not authenticated — run `vercel login` (or pass a token).')
      }
      await stream.writeln(`• Authenticated as ${who.stdout.trim()}`)

      // 2. Link the existing project so env/deploy target it (writes
      //    .vercel/project.json). The project already exists, so this just
      //    associates the working dir — root dir/framework stay as configured.
      await stream.writeln(`\n• Linking project "${projectName}"…`)
      await runCommand(stream, 'vercel', linkArgs(projectName, cliOpts), cmdEnv, {
        cwd: REPO_ROOT,
        envName: name,
      })

      // 3. Reset the known hub env vars, then push the target hub's values.
      //    Removing a key that no longer applies (e.g. a now-blank brand) is how
      //    a field is "cleared" — the app falls back to its own default rather
      //    than reading an empty value. rm output is discarded (a "not found" is
      //    expected and noisy), but each key is announced so the step isn't a
      //    silent gap.
      await stream.writeln('\n• Resetting hub environment variables…')
      const discard: StreamWriter = { write: () => Promise.resolve(undefined) }
      for (const key of KNOWN_KEYS) {
        await stream.writeln(`  – clearing ${key}`)
        for (const target of RESET_TARGETS) {
          await runCommand(discard, 'vercel', envRmArgs(key, target, cliOpts), cmdEnv, {
            cwd: REPO_ROOT,
          }).catch(() => {
            // Nothing to remove — expected for keys the old hub didn't set.
          })
        }
      }
      await stream.writeln(`• Pushing ${String(envVars.length)} runtime variable(s)…`)
      for (const v of envVars) {
        for (const target of v.targets) {
          await stream.writeln(`  – ${v.key} → ${target}`)
          // Value via stdin (no trailing newline) so it never lands in argv.
          await runCommand(stream, 'vercel', envAddArgs(v.key, target, cliOpts), cmdEnv, {
            cwd: REPO_ROOT,
            envName: name,
            input: v.value,
          })
        }
      }

      // 4. Deploy to production from the repo root.
      await stream.writeln('\n• Deploying to production…')
      let deployOut = ''
      const capture: StreamWriter = {
        write: (t: string) => {
          deployOut += t
          return stream.write(t)
        },
      }
      await runCommand(capture, 'vercel', deployArgs(cliOpts), cmdEnv, {
        cwd: REPO_ROOT,
        envName: name,
      })
      const url = parseDeploymentUrl(deployOut)

      // 5. Write the updated site back to the config, carrying the edited
      //    fields and the (possibly new) deployment URL. Re-read first so a
      //    concurrent edit isn't clobbered; guard the index. A same-hub edit
      //    (brand/site-name change, no move) replaces in place; a hub change
      //    removes from the source and appends to the target.
      const fresh = await readConfig()
      const freshSource = fresh.environments.find((e) => e.name === name)
      const freshTarget = fresh.environments.find((e) => e.name === targetName)
      if (freshSource === undefined || freshTarget === undefined) {
        throw new Error('Config changed during redeploy — source or target hub is gone.')
      }
      const moved: WebApp = {
        label: (body.label ?? site.label).trim(),
        url: url ?? site.url,
        brand: siteInput.brand.trim() || targetEnv.defaultBrand,
        name: siteInput.sitename.trim() || targetFallbackSite,
        vercelProjectName: projectName,
        ...(site.vercelScope ? { vercelScope: site.vercelScope } : {}),
        // The thumbnail flag is per hub, so it stays only when the site does.
        ...(name === targetName && site.thumbnail ? { thumbnail: true as const } : {}),
        ...(site.visualization === false ? { visualization: false as const } : {}),
      }
      if (name === targetName) {
        if (freshSource.webApps[index] === undefined) {
          throw new Error('Config changed during redeploy — site index no longer exists.')
        }
        freshSource.webApps[index] = moved
      } else {
        freshSource.webApps = freshSource.webApps.filter((_, i) => i !== index)
        freshTarget.webApps.push(moved)
      }
      await writeConfig(fresh)

      if (url === null) {
        await stream.writeln(
          '\n⚠ Deploy finished but no URL was found in the output — the site was moved; verify its URL in the config.',
        )
      } else {
        await stream.writeln(`\n✓ Redeployed and re-pointed: ${url}`)
      }
      await stream.writeln('\n✓ Done.')
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'Aborted'
          ? 'Aborted by user.'
          : err instanceof Error
            ? err.message
            : String(err)
      await stream.writeln(`\n✗ ${msg}`)
    }
  })
})

// POST /api/environments/:name/vercel/destroy-site — delete the Vercel project
// behind a webApps[] entry, then drop it from the config. Only sites created
// via "Create Vercel site" carry a vercelProjectName; sites added manually via
// "Add existing site" were never ours to provision, so this route refuses
// them (400) rather than guessing at a project to delete — the caller should
// remove those from the config directly instead (PUT /environments/:name).
app.post('/api/environments/:name/vercel/destroy-site', async (c) => {
  const { name } = c.req.param()
  const body = await c.req.json<{ index?: number; token?: string; scope?: string }>()
  const index = body.index
  if (index === undefined) return c.json({ error: 'Missing site index.' }, 400)

  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)
  const site = env.webApps[index]
  if (!site) return c.json({ error: 'Site not found at that index.' }, 404)
  if (site.vercelProjectName === undefined || site.vercelProjectName === '') {
    return c.json(
      {
        error:
          'This site has no tracked Vercel project — it was added manually, not provisioned by Amplience Frontend Starter. Remove it from the config instead.',
      },
      400,
    )
  }

  const projectName = site.vercelProjectName
  const scope = body.scope ?? site.vercelScope

  return streamText(c, async (stream) => {
    try {
      await stream.writeln(`▶ Destroying Vercel project "${projectName}"…`)
      const token = resolveVercelToken(body.token)
      if (token === null) {
        throw new Error(
          'No Vercel token found — run `vercel login` (or set VERCEL_TOKEN) so the project can be deleted.',
        )
      }

      const url = new URL(`https://api.vercel.com/v9/projects/${projectName}`)
      if (scope !== undefined && scope !== '') url.searchParams.set('teamId', scope)
      const res = await fetch(url, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        await stream.writeln('✓ Vercel project deleted.')
      } else if (res.status === 404) {
        // Already gone (e.g. deleted manually in the Vercel dashboard) —
        // treat as success so the config entry can still be cleaned up.
        await stream.writeln('• Project already gone on Vercel — continuing.')
      } else {
        const detail = await res.text().catch(() => '')
        throw new Error(`Vercel API could not delete project: HTTP ${res.status} ${detail}`.trim())
      }

      // Re-read in case the config changed since the request started, then
      // drop this site by index.
      const fresh = await readConfig()
      const target = fresh.environments.find((e) => e.name === name)
      if (target !== undefined) {
        target.webApps = target.webApps.filter((_, i) => i !== index)
        await writeConfig(fresh)
      }
      await stream.writeln('\n✓ Removed from config.')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      await stream.writeln(`\n✗ ${msg}`)
    }
  })
})

// ── Stats ─────────────────────────────────────────────────────────────────────

// GET /api/environments/:name/stats  — fetch resource counts from Amplience API
app.get('/api/environments/:name/stats', async (c) => {
  const { name } = c.req.param()
  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)

  if (!env.clientId || !env.clientSecret || !env.hubId || !env.repoContent || !env.repoSlots) {
    return c.json(
      {
        error:
          'Environment is missing credentials — clientId, clientSecret, hubId, repoContent and repoSlots are all required.',
      },
      400,
    )
  }

  try {
    const token = await getAmplienceToken(env.clientId, env.clientSecret)
    // Ordered as the GUI lists them: settings → schemas → types → extensions
    // → webhooks → content items.
    const productItemsCount =
      env.repoProducts !== undefined && env.repoProducts !== ''
        ? fetchCount(
            token,
            `${AMPLIENCE_API}/content-repositories/${env.repoProducts}/content-items?status=ACTIVE`,
          )
        : Promise.resolve(0)
    const [
      workflowStates,
      schemas,
      types,
      extensions,
      webhooks,
      contentItems,
      slotItems,
      locales,
      productItems,
    ] = await Promise.all([
      fetchCount(token, `${AMPLIENCE_API}/hubs/${env.hubId}/workflow-states`),
      fetchCount(token, `${AMPLIENCE_API}/hubs/${env.hubId}/content-type-schemas?status=ACTIVE`),
      fetchCount(token, `${AMPLIENCE_API}/hubs/${env.hubId}/content-types?status=ACTIVE`),
      fetchCount(token, `${AMPLIENCE_API}/hubs/${env.hubId}/extensions`),
      fetchCount(token, `${AMPLIENCE_API}/hubs/${env.hubId}/webhooks`),
      fetchCount(
        token,
        `${AMPLIENCE_API}/content-repositories/${env.repoContent}/content-items?status=ACTIVE`,
      ),
      fetchCount(
        token,
        `${AMPLIENCE_API}/content-repositories/${env.repoSlots}/content-items?status=ACTIVE`,
      ),
      fetchHubLocales(token, env.hubId),
      productItemsCount,
    ])
    return c.json({
      workflowStates,
      schemas,
      types,
      extensions,
      webhooks,
      items: contentItems + slotItems + productItems,
      locales,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error(`Failed to fetch stats for environment!! "${env.name}":`, err)
    return c.json({ error: `Stats fetch failed: ${message}` }, 500)
  }
})

// ── Content provenance ────────────────────────────────────────────────────────

/**
 * Every content item in a repository, active and archived.
 *
 * Both statuses, because the classifier needs to see archived items to attribute
 * them — but `summarise` counts only the live ones. A wipe archives rather than
 * deletes and prunes the map entries for what it removed, so the archived
 * remains match no map entry; counting them would file a completed wipe's output
 * under `custom` and make the wipe look like it had failed.
 */
async function listRepoItems(token: string, repoId: string) {
  const items: { id: string; label: string; status: string; schema?: string }[] = []
  for (const status of ['ACTIVE', 'ARCHIVED']) {
    for (let page = 0; ; page++) {
      const url = `${AMPLIENCE_API}/content-repositories/${repoId}/content-items?status=${status}&size=100&page=${page}`
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error(`HTTP ${res.status} listing ${status} items`)
      const body = (await res.json()) as {
        _embedded?: {
          'content-items'?: {
            id: string
            label?: string
            status?: string
            body?: { _meta?: { schema?: string } }
          }[]
        }
        page?: { totalPages?: number }
      }
      for (const item of body._embedded?.['content-items'] ?? []) {
        // The listing already carries each item's body, so its content type
        // comes free — the breakdown's item lists show it beside the title.
        const schema = item.body?._meta?.schema
        items.push({
          id: item.id,
          label: item.label ?? item.id,
          status: item.status ?? status,
          ...(schema === undefined ? {} : { schema }),
        })
      }
      if (page + 1 >= (body.page?.totalPages ?? 1)) break
    }
  }
  return items
}

/**
 * Which fixture set each item on the hub came from, as counts — or why that
 * can't be known (no dc-cli import map on this machine). Shared by the
 * content-breakdown endpoint and the unscoped Sync all, so the panel and the
 * operation agree on which sets a hub has.
 */
async function classifyHubContent(env: Environment) {
  const mapFile = path.join(homedir(), '.amplience', 'imports', `quadratic-${env.hubName}.json`)
  if (!existsSync(mapFile)) {
    return {
      available: false as const,
      reason:
        `No dc-cli import map for "${env.hubName}" on this machine, so no item can be traced ` +
        'back to the set it came from. Seeding from here builds one.',
      mapFile,
    }
  }

  const [{ classifyHubItems, summarise }, { readAllSets }] = await Promise.all([
    import(
      pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'provenance.mjs')).href
    ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/provenance.mjs')>,
    import(
      pathToFileURL(path.join(HUB_MANAGEMENT_ROOT, 'scripts', 'lib', 'fixture-sets.mjs')).href
    ) as Promise<typeof import('../../../packages/hub-management/scripts/lib/fixture-sets.mjs')>,
  ])

  const map = JSON.parse(readFileSync(mapFile, 'utf-8')) as {
    contentItems?: [string, string][]
  }
  const token = await getAmplienceToken(env.clientId, env.clientSecret)
  const repos = [env.repoContent, env.repoSlots, env.repoSiteComponents, env.repoProducts].filter(
    (id): id is string => (id ?? '') !== '',
  )
  const items = (await Promise.all(repos.map((id) => listRepoItems(token, id)))).flat()

  const sets = readAllSets().map((s) => ({ name: s.name, ids: s.ids }))
  const classified = classifyHubItems(items, map.contentItems ?? [], sets)
  return {
    available: true as const,
    ...summarise(classified),
    // The two buckets with no source on disk, itemised so the panel can say
    // which items they are. Live only, to match the counts `summarise` gives.
    orphanedItems: itemRefs(classified.orphaned),
    customItems: itemRefs(classified.custom),
  }
}

/**
 * The live items of a bucket, as the panel lists them. The classifier buckets
 * the very objects `listRepoItems` built, so `schema` survives it even though
 * its declared `HubItem` type doesn't name it.
 */
function itemRefs(
  items: readonly { id: string; label?: string; status?: string; schema?: string }[],
) {
  return items
    .filter((i) => i.status !== 'ARCHIVED')
    .map((i) => ({
      id: i.id,
      label: i.label ?? i.id,
      ...(i.schema === undefined ? {} : { schema: i.schema }),
    }))
}

/**
 * The repository's fixture sets that have content on this hub, in panel order.
 * Empty when that can't be known (no import map, or the hub couldn't be read),
 * so the caller falls back to syncing the localhost row's set alone.
 */
async function installedSets(env: Environment): Promise<string[]> {
  try {
    const breakdown = await classifyHubContent(env)
    if (!breakdown.available) return []
    return FIXTURE_SETS.map((s) => s.name).filter((n) => (breakdown.bySet[n] ?? 0) > 0)
  } catch (err) {
    console.error(`Could not list the fixture sets on "${env.name}":`, err)
    return []
  }
}

/**
 * GET /api/environments/:name/content-breakdown
 *
 * Which fixture set each item on the hub came from, as counts (ADR-0019 §6.7).
 *
 * The classifier and the set reader are the ones the wipe script uses, imported
 * rather than reimplemented — a panel that disagreed with the command about what
 * `custom` means would be worse than no panel at all.
 *
 * The evidence is dc-cli's import map, which is machine-local. With no map
 * nothing can be attributed, and every item would look hand-authored, so this
 * reports unavailable rather than guessing. The caller's rule is: anything that
 * needs to know where an item came from needs the map; anything that acts on
 * everything doesn't.
 */
app.get('/api/environments/:name/content-breakdown', async (c) => {
  const { name } = c.req.param()
  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)

  if (!env.clientId || !env.clientSecret || !env.repoContent || !env.repoSlots) {
    return c.json({ error: 'Environment is missing credentials or repository IDs.' }, 400)
  }

  try {
    return c.json(await classifyHubContent(env))
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error(`Failed to classify content for "${env.name}":`, err)
    return c.json({ error: `Content breakdown failed: ${message}` }, 500)
  }
})

// ── Operations (streaming) ────────────────────────────────────────────────────
//
// POST /api/environments/:name/:op[?set=<fixture set>]
//
// :op must be a key in OP_CONFIG — see the table above for the full list.
//
// Query parameters, all of which mirror a flag on the terminal and apply only to
// content operations, which are the only ones a fixture set is about:
//
//   set=<name>              --set <name>     one set's items
//   provenance=custom       --custom         items the import map never saw
//   provenance=orphaned     --orphaned       items whose source left the repo
//   apply=1                 --apply          go ahead; without it the two
//                                            provenance wipes only report
//
// All operations stream their output as plain text.

app.post('/api/environments/:name/:op', async (c) => {
  const { name, op } = c.req.param()
  const opCfg = OP_CONFIG[op]
  if (opCfg === undefined) return c.json({ error: `Unknown operation "${op}".` }, 400)

  const config = await readConfig()
  const env = config.environments.find((e) => e.name === name)
  if (!env) return c.json({ error: `Environment "${name}" not found.` }, 404)

  const requestedSet = c.req.query('set')
  if (requestedSet !== undefined && !FIXTURE_SETS.some((s) => s.name === requestedSet)) {
    const sets = FIXTURE_SETS.map((s) => s.name).join(', ')
    return c.json({ error: `Unknown fixture set "${requestedSet}" — available: ${sets}.` }, 400)
  }
  const provenance = c.req.query('provenance')
  if (provenance !== undefined && provenance !== 'custom' && provenance !== 'orphaned') {
    return c.json({ error: `Unknown provenance "${provenance}" — custom or orphaned.` }, 400)
  }
  if (provenance !== undefined && requestedSet !== undefined) {
    return c.json({ error: 'A set and a provenance select different things — pass one.' }, 400)
  }

  // Only the content steps vary by set; the model is shared, so passing --set to
  // a schema or type step would read as if it were seeding a per-set model.
  const perSet = opCfg.perSet === true
  const setName = perSet ? requestedSet : undefined
  const scopeFlag = perSet && provenance !== undefined ? `--${provenance}` : undefined

  const args = [
    ...opCfg.args,
    ...(setName === undefined ? [] : ['--set', setName]),
    ...(scopeFlag === undefined ? [] : [scopeFlag]),
    // Neither `custom` nor `orphaned` can be put back from the repository, so
    // the script reports what it would remove and stops unless told to proceed.
    // The panel confirms first, then calls with apply=1.
    ...(scopeFlag !== undefined && c.req.query('apply') === '1' ? ['--apply'] : []),
  ]

  return streamText(c, async (stream) => {
    const scope =
      provenance !== undefined ? ` · ${provenance}` : setName === undefined ? '' : ` · ${setName}`
    await stream.writeln(`▶ ${opCfg.label}${scope} — "${env.label || env.name}"…\n`)
    try {
      // An unscoped Sync all covers every set already on the hub, not just the
      // one the localhost row points at: the model steps run once with the first
      // set, then each further set gets its content step.
      const installed =
        op === 'sync-all' && setName === undefined && scopeFlag === undefined
          ? await installedSets(env)
          : []
      if (installed.length > 0) {
        await stream.writeln(`Fixture sets on this hub: ${installed.join(', ')}\n`)
        for (const [i, set] of installed.entries()) {
          if (i > 0) await stream.writeln(`\n▶ Sync content items · ${set}\n`)
          await runScript(
            stream,
            opCfg.script,
            [i === 0 ? 'all' : 'content', '--set', set],
            buildEnv(env, opCfg.republish, set),
            name,
          )
        }
      } else {
        await runScript(stream, opCfg.script, args, buildEnv(env, opCfg.republish, setName), name)
      }
      // A provenance wipe without --apply only reported. Saying "Done" there
      // reads as the work having happened, which is how a dry run gets mistaken
      // for a wipe that refused.
      const reportedOnly = scopeFlag !== undefined && c.req.query('apply') !== '1'
      await stream.writeln(reportedOnly ? '\n✓ Reported — nothing has changed.' : '\n✓ Done.')
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'Aborted'
          ? 'Aborted by user.'
          : err instanceof Error
            ? err.message
            : String(err)
      await stream.writeln(`\n✗ ${msg}`)
    }
  })
})

// DELETE /api/environments/:name/cancel  — kill the running operation for this environment
app.delete('/api/environments/:name/cancel', (c) => {
  const { name } = c.req.param()
  const child = runningOps.get(name)
  console.log(
    `[cancel] name="${name}" keys=[${[...runningOps.keys()].join(', ')}] found=${child !== undefined}`,
  )
  if (child === undefined) return c.json({ error: 'No running operation.' }, 404)
  // Kill the entire process group (negative PID) with SIGKILL so dc-cli grandchildren
  // are also terminated immediately and cannot be ignored by a hung process.
  const pid = child.pid
  console.log(`[cancel] pid=${String(pid)} sending SIGKILL to process group -${String(pid)}`)
  if (pid !== undefined) {
    try {
      process.kill(-pid, 'SIGKILL')
      console.log(`[cancel] process.kill(-${pid}, SIGKILL) succeeded`)
    } catch (err) {
      console.log(
        `[cancel] process.kill failed (${String(err)}), falling back to child.kill('SIGKILL')`,
      )
      child.kill('SIGKILL')
    }
  } else {
    console.log(`[cancel] pid undefined, falling back to child.kill('SIGKILL')`)
    child.kill('SIGKILL')
  }
  return c.json({ ok: true })
})

// ── Start ─────────────────────────────────────────────────────────────────────

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`  ➜  API server running at http://localhost:${PORT}`)
  console.log(
    `  ➜  Config: ${existsSync(CONFIG_PATH) ? CONFIG_PATH : `${CONFIG_PATH} (not yet created — starting blank)`}`,
  )
})
