import { useCallback, useEffect, useState } from 'react'

import { api } from './api.js'
import { CollapsibleSection } from './components/CollapsibleSection.js'
import { EnvironmentCard } from './components/EnvironmentCard.js'
import { EnvironmentForm } from './components/EnvironmentForm.js'
import { FixturesCard } from './components/FixturesCard.js'
import { FlowsTab } from './components/FlowsTab.js'
import { HubGroup } from './components/HubGroup.js'
import { ListFilter } from './components/ListFilter.js'
import { SiteCard } from './components/SiteCard.js'
import { SortableHub } from './components/SortableHub.js'
import { FILTER_MIN_ITEMS, filterEnvironments } from './filter-environments.js'
import type { FlowsOverview } from './flow-rows.js'
import { groupHubs, groupNames, moveGroup, reorderWithin } from './hub-groups.js'
import type { Config, Environment, FixtureSetInfo } from './types.js'

type Modal = { mode: 'add' } | { mode: 'edit'; env: Environment } | null

type Tab = 'sources' | 'sites' | 'flows'

/**
 * Localhost web apps are surfaced per-hub in the Content Sources tab (the
 * "Web (localhost)" pseudo-row driven by env.localhostUrl), so they're
 * deliberately excluded from the flat Sites list. localhost isn't stored in
 * webApps[], but a manually-added one would be — this filters those too.
 */
const isLocalhostUrl = (url: string) => /(?:localhost|127\.0\.0\.1|\[::1\])/i.test(url)

/** How long to wait before the one fixture-sets retry — about a server restart. */
const FIXTURE_SETS_RETRY_MS = 1500

export function App() {
  const [config, setConfig] = useState<Config | null>(null)
  // Read with the hub list (start-up and Retry): a set appearing or
  // disappearing is someone editing the repo, which restarts the API server.
  const [fixtureSets, setFixtureSets] = useState<FixtureSetInfo[]>([])
  /**
   * The flow fixtures, read once at start-up rather than when the tab opens.
   *
   * ⚠️ Same reasoning as `fixtureSets` above — these are files, and a file
   * appearing or disappearing means someone edited the repo, which restarts
   * the API server anyway. Reading them here rather than inside the tab uses
   * the time between start-up and someone clicking "Flows", which is seconds,
   * so the grid's rows are in hand before it is ever rendered.
   */
  const [flowFixtures, setFlowFixtures] = useState<FlowsOverview | null>(null)
  const [modal, setModal] = useState<Modal>(null)
  /** Hubs whose field localisation changed and whose schemas and types haven't been synced since. */
  const [schemasAndTypesDue, setSchemasAndTypesDue] = useState<ReadonlySet<string>>(new Set())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('sources')
  const [hubQuery, setHubQuery] = useState('')
  const [dragName, setDragName] = useState<string | null>(null)
  const [dragGroup, setDragGroup] = useState<string | null>(null)

  // useCallback keeps the reference stable so the effect dep array is honest.
  // setState setters are guaranteed stable by React, so no extra deps needed.
  const load = useCallback(() => {
    // In parallel with the hub list, so it adds nothing to the load time. A
    // page that loads while the API server is restarting (it restarts on every
    // save to server/) gets one retry shortly after, instead of an empty set
    // list until a full reload. A failure keeps whatever list was already
    // shown — no set rows is worse than slightly stale ones.
    const loadSets = (retries: number) => {
      void api
        .fixtureSets()
        .then(setFixtureSets)
        .catch(() => {
          if (retries > 0) setTimeout(() => loadSets(retries - 1), FIXTURE_SETS_RETRY_MS)
        })
    }
    loadSets(1)

    void api
      .list()
      .then((nextConfig) => {
        setConfig(nextConfig)
        setLoadError(null)
      })
      .catch(() => setLoadError('Could not reach the API server. Is it running?'))
  }, [])

  useEffect(() => {
    load()

    // A failure is carried as `fixturesError` rather than thrown away: the
    // Flows tab renders it as a banner, which is the only place it means
    // anything.
    void api
      .flowFixtures()
      .then(setFlowFixtures)
      .catch((err: unknown) =>
        setFlowFixtures({
          fixtures: [],
          fixturesError: err instanceof Error ? err.message : 'Could not list the flow fixtures.',
        }),
      )
  }, [load])

  async function handleSave(env: Environment) {
    let updated: Config
    if (modal?.mode === 'edit') {
      updated = await api.update(modal.env.name, env)
      // A field-localisation change reaches editors only once schemas and types are synced.
      if (JSON.stringify(modal.env.fieldLocalisation) !== JSON.stringify(env.fieldLocalisation)) {
        setSchemasAndTypesDue((prev) => new Set(prev).add(env.name))
      }
    } else {
      updated = await api.add(env)
    }
    setConfig(updated)
    setModal(null)
  }

  async function handleActivate(name: string) {
    setConfig(await api.activate(name))
  }

  async function handleDelete(name: string) {
    setConfig(await api.remove(name))
  }

  const hubs = config?.environments ?? []
  // Exactly one thing is active across the panel, so "offline" is simply
  // "whatever is active isn't one of the hubs" (ADR-0019).
  const isOffline = config !== null && !hubs.some((e) => e.name === config.active)

  /**
   * The tab bar only exists once there is a hub to look at.
   *
   * Sites and Flows are both *about* hubs — a site is deployed from one and a
   * flow is pushed to one — so with an empty fleet both tabs can only show an
   * empty state explaining that there are no hubs, which is a worse way of
   * saying what the Content Sources tab says by just being there.
   *
   * ⚠️ Keyed on the hub list alone, deliberately. Gating a tab on whether its
   * own data loaded would make the tab bar flicker as reads land, and would
   * couple the top-level chrome to every panel underneath it.
   */
  const hasHubs = hubs.length > 0
  // Deleting the last hub while on another tab must not leave the panel
  // stranded with no way back, so the choice falls back rather than persisting.
  const activeTab: Tab = hasHubs ? tab : 'sources'
  const showHubFilter = hubs.length >= FILTER_MIN_ITEMS
  // Hiding the input must never leave a filter silently applied — deleting hubs
  // can drop the count back below the threshold while a query is still set.
  const hubFilter = showHubFilter ? hubQuery : ''
  const visibleHubs = filterEnvironments(hubs, hubFilter)

  // Reordering a filtered subset is ambiguous, so it waits for the filter to clear.
  const canReorder = hubFilter.trim() === '' && hubs.length > 1

  function saveOrder(next: string[]) {
    void api
      .reorder(next)
      .then(setConfig)
      .catch(() => setLoadError('Could not save the new hub order.'))
  }

  function moveHub(from: string, to: string, siblings: string[]) {
    saveOrder(
      reorderWithin(
        hubs.map((h) => h.name),
        siblings,
        from,
        to,
      ),
    )
  }

  function moveGroupTo(from: string, to: string) {
    saveOrder(moveGroup(hubs, from, to))
  }

  function renameGroupTo(from: string, to: string) {
    void api
      .renameGroup(from, to)
      .then(setConfig)
      .catch(() => setLoadError('Could not rename the group.'))
  }

  function renderHub(env: Environment, siblings: string[]) {
    return (
      <SortableHub
        key={env.name}
        name={env.name}
        label={env.label || env.name}
        siblings={siblings}
        enabled={canReorder}
        dragName={dragName}
        onDragStart={setDragName}
        onDragEnd={() => setDragName(null)}
        onDrop={(from, to) => {
          setDragName(null)
          moveHub(from, to, siblings)
        }}
        onNudge={(name, delta) => {
          const target = siblings[siblings.indexOf(name) + delta]
          if (target !== undefined) moveHub(name, target, siblings)
        }}
      >
        <EnvironmentCard
          env={env}
          fixtureSets={fixtureSets}
          isActive={env.name === config?.active}
          onActivate={() => {
            void handleActivate(env.name)
          }}
          onEdit={() => setModal({ mode: 'edit', env })}
          onUpdate={setConfig}
          schemasAndTypesDue={schemasAndTypesDue.has(env.name)}
          onSchemasAndTypesSynced={() =>
            setSchemasAndTypesDue((prev) => {
              const next = new Set(prev)
              next.delete(env.name)
              return next
            })
          }
        />
      </SortableHub>
    )
  }

  const sections = groupHubs(visibleHubs)
  const namedGroups = sections.flatMap((s) => (s.group === null ? [] : [s.group]))

  const builtInSets = fixtureSets.filter((set) => set.origin !== 'local')
  const localSets = fixtureSets.filter((set) => set.origin === 'local')
  const renderFixtureSet = (set: FixtureSetInfo) => (
    <FixturesCard
      key={set.name}
      set={set}
      // Exactly one thing is active across the panel, so a set is active only
      // when no hub is — never both (ADR-0019).
      isActive={isOffline && config?.active === set.name}
      onActivate={() => {
        void handleActivate(set.name)
      }}
    />
  )

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header__inner">
          <div>
            <h1>Environment Manager</h1>
            <p className="app-header__sub">Manage your environments and hubs from one place.</p>
          </div>
        </div>
      </header>

      <main className="app-main">
        {loadError && (
          <div className="banner banner--error">
            <strong>Error:</strong> {loadError}
            <button
              className="btn btn--sm btn--ghost"
              onClick={load}
              style={{ marginLeft: '1rem' }}
            >
              Retry
            </button>
          </div>
        )}

        {config === null && !loadError && <p className="loading">Loading…</p>}

        {config !== null && (
          <>
            {hasHubs && (
              <div className="tabs" role="tablist" aria-label="View">
                <button
                  className={`tab${activeTab === 'sources' ? ' tab--active' : ''}`}
                  role="tab"
                  aria-selected={activeTab === 'sources'}
                  onClick={() => setTab('sources')}
                >
                  Content Sources
                </button>
                <button
                  className={`tab${activeTab === 'sites' ? ' tab--active' : ''}`}
                  role="tab"
                  aria-selected={activeTab === 'sites'}
                  onClick={() => setTab('sites')}
                >
                  Sites
                </button>
                <button
                  className={`tab${activeTab === 'flows' ? ' tab--active' : ''}`}
                  role="tab"
                  aria-selected={activeTab === 'flows'}
                  onClick={() => setTab('flows')}
                >
                  Flows
                </button>
              </div>
            )}

            {/* Content Sources — hubs + fixtures */}
            {activeTab === 'sources' && (
              <div className="env-list">
                {/* Built-in sets are checked in and shared; local ones live in the
                    gitignored fixtures/local/ on this computer only. Split so the
                    difference shows before a hub is seeded from a set nobody
                    else has. readFixtureSets already orders built-in first. */}
                <CollapsibleSection
                  title="Built-in fixture sets"
                  caption="Included with Frontend Starter, so everyone using the repo has these."
                >
                  {builtInSets.map(renderFixtureSet)}
                  {builtInSets.length === 0 && (
                    <p className="env-card__description">
                      No fixture sets found under <code>packages/content/fixtures/</code>. Each set
                      is a directory with a <code>set.json</code>.
                    </p>
                  )}
                </CollapsibleSection>

                <CollapsibleSection
                  title="Your fixture sets"
                  caption={
                    <>
                      Only on this computer. Kept in <code>fixtures/local/</code> and never
                      committed.
                    </>
                  }
                >
                  {localSets.map(renderFixtureSet)}
                  {localSets.length === 0 && (
                    <p className="env-card__description">
                      None yet. Fixture sets you add under{' '}
                      <code>packages/content/fixtures/local/</code> appear here — the brand fixture
                      builder skill can make one from a live site.
                    </p>
                  )}
                </CollapsibleSection>

                <CollapsibleSection
                  title="Hubs"
                  caption="Live Amplience hubs."
                  headerExtra={
                    showHubFilter && (
                      <ListFilter
                        label="Filter hubs"
                        placeholder="Filter hubs…"
                        noun="hubs"
                        value={hubQuery}
                        onChange={setHubQuery}
                        resultCount={visibleHubs.length}
                        totalCount={hubs.length}
                      />
                    )
                  }
                >
                  {sections.map((section) => {
                    const names = section.hubs.map((h) => h.name)
                    const cards = section.hubs.map((env) => renderHub(env, names))
                    const { group } = section
                    // No groups in use: the plain list, as before.
                    if (sections.length === 1 && group === null) return cards
                    return (
                      <HubGroup
                        key={group ?? ''}
                        title={group ?? 'Ungrouped'}
                        count={section.hubs.length}
                        {...(group === null
                          ? {}
                          : { onRename: (name: string) => renameGroupTo(group, name) })}
                        reorderable={group !== null && canReorder && namedGroups.length > 1}
                        dragGroup={dragGroup}
                        onDragStart={setDragGroup}
                        onDragEnd={() => setDragGroup(null)}
                        onDrop={(from, to) => {
                          setDragGroup(null)
                          moveGroupTo(from, to)
                        }}
                        onNudge={(title, delta) => {
                          const target = namedGroups[namedGroups.indexOf(title) + delta]
                          if (target !== undefined) moveGroupTo(title, target)
                        }}
                      >
                        {cards}
                      </HubGroup>
                    )
                  })}

                  {visibleHubs.length === 0 && hubFilter.trim() !== '' && (
                    <p className="empty-state empty-state--filter">
                      No hubs match “{hubFilter.trim()}”.
                      <button className="btn btn--sm btn--ghost" onClick={() => setHubQuery('')}>
                        Clear filter
                      </button>
                    </p>
                  )}

                  <button
                    className="btn btn--primary btn--add"
                    onClick={() => setModal({ mode: 'add' })}
                  >
                    + Add hub
                  </button>
                </CollapsibleSection>
              </div>
            )}

            {/* Sites — every webApp across all hubs as one flat list. Draws
                from the same config; each card links back to the hub it takes
                content from, and can be re-pointed to a different hub. */}
            {activeTab === 'sites' && <SitesTab config={config} onUpdate={setConfig} />}

            {/* Flows — every flow fixture against every hub (QL-127). Reads
                its own data: the grid needs a Workforce call per hub, which
                nothing else on this page wants, so it is not folded into the
                config load. */}
            {activeTab === 'flows' && <FlowsTab hubs={hubs} fixtures={flowFixtures} />}
          </>
        )}
      </main>

      {modal !== null && (
        <EnvironmentForm
          {...(modal.mode === 'edit' ? { initial: modal.env } : {})}
          groups={groupNames(hubs)}
          onSave={handleSave}
          onCancel={() => setModal(null)}
          {...(modal.mode === 'edit'
            ? {
                onDelete: () => {
                  void handleDelete(modal.env.name).then(() => setModal(null))
                },
              }
            : {})}
        />
      )}
    </div>
  )
}

// ── Sites tab ─────────────────────────────────────────────────────────────────

/**
 * Flattens every hub's webApps into a single list and renders one SiteCard per
 * site. Localhost entries are filtered out (see isLocalhostUrl). The `key`
 * combines hub name + index so it stays stable across a hub's own edits, and a
 * cross-hub move naturally re-keys the card under its new hub.
 */
function SitesTab({ config, onUpdate }: { config: Config; onUpdate: (c: Config) => void }) {
  const sites = config.environments.flatMap((env) =>
    env.webApps
      .map((site, index) => ({ env, site, index }))
      .filter(({ site }) => !isLocalhostUrl(site.url)),
  )

  if (sites.length === 0) {
    return (
      <div className="env-list">
        <p className="empty-state">
          No sites yet. Add a site to a hub from the <strong>Content Sources</strong> tab and it
          will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="env-list">
      {sites.map(({ env, site, index }) => (
        <SiteCard
          key={`${env.name}:${index}`}
          env={env}
          site={site}
          index={index}
          environments={config.environments}
          onUpdate={onUpdate}
        />
      ))}
    </div>
  )
}
