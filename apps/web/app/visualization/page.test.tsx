// Route-level tests for /visualization (QL-43 follow-on).
//
// The route builds a per-request SDK client pinned to the `vse` param, so
// the tests swap `makeSdkContentClient` for a fixtures-backed double and
// capture the config it was built with — asserting both the rendering
// behaviour and that the VSE override actually reaches the client. Node
// environment — the page is a Server Component; assertions run against
// react-dom/server markup, the same SSR path Next exercises.

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ContentClient } from '@amplience/frontend-starter-content'
import { fixtureIdFor } from '@amplience/frontend-starter-content/fixture-id'

let sdkConfigs: unknown[] = []
let stubClient: ContentClient | undefined

vi.mock('@amplience/frontend-starter-content/sdk', async () => {
  const { makeMockContentClient, makeFailingContentClient } =
    await import('@amplience/frontend-starter-content/mock')
  return {
    makeSdkContentClient: (config: unknown) => {
      sdkConfigs.push(config)
      return (
        stubClient ??
        // Default double: fixtures by id, same port semantics as the SDK.
        makeMockContentClient()
      )
    },
    __failing: makeFailingContentClient,
  }
})

// The client boundary reaches for the app router, which plain SSR doesn't mount.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn() }),
}))

const loadRoute = async () => {
  vi.resetModules()
  return import('./page')
}

const routeProps = (params: Record<string, string | string[]>) => ({
  searchParams: Promise.resolve(params),
})

const VSE = 'g8tgyy0etx3f1hv243pqc24ci.staging.bigcontent.io'
/** The home hero fixture's id — a real, resolvable delivery ID. */
const HERO_ID = fixtureIdFor('frontend-starter', 'components/home-hero')
/** The custom-CSS fixture's id — resolves to the Site — custom CSS item. */
const CUSTOM_CSS_ID = fixtureIdFor('frontend-starter', 'site-components/custom-css')

const render = async (params: Record<string, string | string[]>) => {
  const route = await loadRoute()
  return renderToStaticMarkup(await route.default(routeProps(params)))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  sdkConfigs = []
  stubClient = undefined
  vi.restoreAllMocks()
})

describe('Visualization — happy path', () => {
  it('renders the requested item through the registry', async () => {
    const markup = await render({ vse: VSE, content: HERO_ID })
    // Structure, not copy — fixture text is editable content. A rendered
    // hero means dispatch succeeded and no failure card took its place.
    expect(markup).toContain('<h1')
    expect(markup).not.toContain('data-renderer-failure')
  })

  it('pins the per-request client to the vse host', async () => {
    await render({ vse: VSE, content: HERO_ID })
    expect(sdkConfigs).toHaveLength(1)
    expect(sdkConfigs[0]).toMatchObject({ stagingHost: VSE })
  })

  it('is force-dynamic and noindex', async () => {
    const route = await loadRoute()
    expect(route.dynamic).toBe('force-dynamic')
    expect(route.metadata.robots).toEqual({ index: false, follow: false })
  })
})

describe('Visualization — audiences (ADR-0029)', () => {
  const AUDIENCE_CONTENT_ID = fixtureIdFor('frontend-starter', 'components/about-audience-content')

  it('previews the default content, with a picker naming the site audiences', async () => {
    const markup = await render({ vse: VSE, content: AUDIENCE_CONTENT_ID })
    expect(markup).toContain('Content chosen per audience')
    expect(markup).toContain('data-audience-picker')
    expect(markup).toContain('VIP customers')
  })

  it('previews the variant for ?audience=', async () => {
    const markup = await render({ vse: VSE, content: AUDIENCE_CONTENT_ID, audience: 'vip' })
    expect(markup).toContain('Welcome back, VIP')
    expect(markup).not.toContain('Content chosen per audience')
  })

  it('shows no picker for content that does not personalise', async () => {
    expect(await render({ vse: VSE, content: HERO_ID })).not.toContain('data-audience-picker')
  })
})

describe('Visualization — hierarchy menus', () => {
  // A hierarchy menu's items live in its tree, not in the edited item, so the
  // route fetches the tree for the client to render.
  const HEADER_ROW_ID = fixtureIdFor('frontend-starter', 'components/header/site-header-row-1')

  it('renders a header row with its hierarchy menu items', async () => {
    const markup = await render({ vse: VSE, content: HEADER_ROW_ID })
    expect(markup).toContain('data-has-children')
    expect(markup).not.toContain('data-renderer-failure')
  })
})

describe('Visualization — thumbnail', () => {
  it('gives the item a real width, so container-sized media does not collapse', async () => {
    const markup = await render({ vse: VSE, content: HERO_ID, isThumbnail: 'true' })
    expect(markup).toContain('width:100%;margin-inline:auto')
    expect(markup).toContain('<h1')
  })
})

describe('Visualization — custom CSS', () => {
  // The returned tree is inspected rather than rendered to markup: the homepage
  // preview includes the header, whose HierarchyMenu renders via an async RSC
  // (HierarchyMenuServer) that renderToStaticMarkup can't resolve — the same
  // reason the top-level page path isn't markup-tested here. The live render is
  // covered by CustomCssVisualization.test.tsx.
  it('previews the item via CustomCssVisualization seeded with its CSS', async () => {
    const route = await loadRoute()
    const el = (await route.default(routeProps({ vse: VSE, content: CUSTOM_CSS_ID }))) as {
      type: { name?: string }
      props: { initialCss?: string }
    }
    // Branch taken: previewed via CustomCssVisualization, not a SchemaUnknown card.
    expect(el.type?.name).toBe('CustomCssVisualization')
    // Seeded with the item's CSS (the fixture ships a non-empty comment).
    expect(typeof el.props.initialCss).toBe('string')
    expect((el.props.initialCss ?? '').length).toBeGreaterThan(0)
    // Still pinned to the requested VSE.
    expect(sdkConfigs[0]).toMatchObject({ stagingHost: VSE })
  })
})

describe('Visualization — parameter validation', () => {
  const expectMisconfigured = (markup: string) => {
    expect(markup).toContain('visualization-misconfigured')
    expect(markup).toContain('vse={{vse.domain}}')
  }

  it('explains when params are missing entirely', async () => {
    expectMisconfigured(await render({}))
    expectMisconfigured(await render({ vse: VSE }))
    expectMisconfigured(await render({ content: HERO_ID }))
    expect(sdkConfigs).toHaveLength(0)
  })

  it('rejects repeated params', async () => {
    expectMisconfigured(await render({ vse: [VSE, VSE], content: HERO_ID }))
  })

  it('rejects vse hosts outside the staging suffix', async () => {
    expectMisconfigured(await render({ vse: 'evil.example.com', content: HERO_ID }))
  })

  it('rejects vse values that could escape the host position', async () => {
    for (const vse of [
      `nope.com/${VSE}`,
      `${VSE}/path`,
      `${VSE}:8080`,
      `user@${VSE}`,
      `${VSE}?x=1`,
    ]) {
      expectMisconfigured(await render({ vse, content: HERO_ID }))
    }
    expect(sdkConfigs).toHaveLength(0)
  })

  it('rejects content ids that are not delivery UUIDs', async () => {
    expectMisconfigured(await render({ vse: VSE, content: 'homepage' }))
    expectMisconfigured(await render({ vse: VSE, content: 'z'.repeat(36) }))
  })
})

describe('Visualization — unsaved items', () => {
  it('asks the editor to save, rather than reporting a misconfigured URL', async () => {
    const markup = await render({ vse: VSE, content: 'draft:V1StGXR8_Z5jdHi6B-myT' })
    expect(markup).toContain('data-visualization-not-saved')
    expect(markup).toContain('Save this content')
    expect(markup).not.toContain('visualization-misconfigured')
    expect(sdkConfigs).toHaveLength(0)
  })

  it('still validates the vse param first', async () => {
    const markup = await render({ vse: 'evil.example.com', content: 'draft:V1StGXR8_Z5jdHi6B-myT' })
    expect(markup).toContain('visualization-misconfigured')
  })
})

describe('Visualization — content failures stay loud', () => {
  it('renders the ContentUnavailable card for an unknown id', async () => {
    const markup = await render({ vse: VSE, content: '00000000-0000-4000-8000-000000000000' })
    expect(markup).toContain('data-renderer-failure')
    expect(markup).toContain('00000000-0000-4000-8000-000000000000')
  })

  it('renders the ContentUnavailable card when the client fails', async () => {
    const { makeFailingContentClient } = await import('@amplience/frontend-starter-content/mock')
    stubClient = makeFailingContentClient('network')
    const markup = await render({ vse: VSE, content: HERO_ID })
    expect(markup).toContain('data-renderer-failure')
  })
})
