// Unit tests for the renderer dispatcher (QL-36).
//
// Per ADR-0010's testability claim: each test constructs a tiny registry,
// calls renderContent, and asserts on server-rendered markup. No mocking,
// no module patching, no jsdom — the dispatcher is a pure function and
// renderToStaticMarkup is the same SSR path Next.js exercises.

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createRegistry,
  HERO_BLOCK_SCHEMA,
  heroBlockRegistryEntry,
  MENU_ITEM_SCHEMA,
  menuItemRegistryEntry,
} from '@amplience/frontend-starter-components/registry'
import { CONTENT_LINK_SCHEMA } from '@amplience/frontend-starter-content'
import type {
  AnyComponentRegistryEntry,
  ComponentRegistryEntry,
  MediaLoadPriority,
  Registry,
  SchemaURI,
} from '@amplience/frontend-starter-types'

import { AUDIENCE_CONTENT_SCHEMA } from './audience-content'
import { renderContent } from './dispatch'
import { LOCALE_CONTENT_SCHEMA } from './locale-content'

// ---------------------------------------------------------------------------
// Stub components and registry
// ---------------------------------------------------------------------------

const LEAF_SCHEMA = 'https://test.example.com/v1/content/leaf'
const BOX_SCHEMA = 'https://test.example.com/v1/content/box'
const IDENTITY_SCHEMA = 'https://test.example.com/v1/content/identity'

type LeafSchema = { _meta: unknown; label: string }
type LeafProps = { label: string; bare?: boolean }
const Leaf = ({ label, bare }: LeafProps) => <span data-bare={bare ?? false}>{label}</span>

const leafEntry: ComponentRegistryEntry<LeafSchema, LeafProps> = {
  component: Leaf,
  propsFromSchema: ({ _meta: _envelope, ...props }, ctx) => ({ ...props, bare: ctx.bare ?? false }),
}

type BoxSchema = { _meta: unknown; name: string; items?: readonly unknown[] }
type BoxProps = { name: string; children?: ReactNode }
const Box = ({ name, children }: BoxProps) => <div data-box={name}>{children}</div>

const boxEntry: ComponentRegistryEntry<BoxSchema, BoxProps> = {
  component: Box,
  propsFromSchema: ({ _meta: _envelope, items: _items, ...props }) => props,
  getChildren: (schema) => schema.items ?? [],
  childContext: { bare: true },
}

type IdentityProps = { _meta?: unknown; label?: string }
const Identity = ({ label }: IdentityProps) => <em>{label}</em>

// A leaf that echoes the formatting locale it was handed.
const PRICED_SCHEMA = 'https://test.example.com/v1/content/priced'
const pricedEntry: ComponentRegistryEntry<{ _meta: unknown }, { locale?: string }> = {
  component: ({ locale }: { locale?: string }) => <span data-locale={locale ?? 'none'} />,
  propsFromSchema: (_schema, ctx) => ({ ...(ctx.locale !== undefined && { locale: ctx.locale }) }),
}

// A leaf that reports what it read out of ctx.products (ADR-0027).
const RAIL_SCHEMA = 'https://test.example.com/v1/content/rail'
type RailSchema = { _meta: unknown; skus?: readonly string[] }
type RailProps = { names: readonly string[] }
const Rail = ({ names }: RailProps) => <span data-rail={names.join(',')} />

const railEntry: ComponentRegistryEntry<RailSchema, RailProps> = {
  component: Rail,
  referencedSkus: (schema) => schema.skus ?? [],
  propsFromSchema: (schema, ctx) => ({
    names: (schema.skus ?? []).flatMap((sku) => {
      const found = ctx.products?.get(sku)
      return found ? [found.name] : []
    }),
  }),
}

// A leaf that surfaces both render-context cues, for the loadPriority tests.
const EDGE_SCHEMA = 'https://test.example.com/v1/content/edge'
type EdgeProps = { label: string; bare?: boolean; loadPriority?: MediaLoadPriority }
const Edge = ({ label, bare, loadPriority }: EdgeProps) => (
  <span data-bare={bare ?? false} data-tier={loadPriority ?? 'lazy'}>
    {label}
  </span>
)

const edgeEntry: ComponentRegistryEntry<LeafSchema, EdgeProps> = {
  component: Edge,
  propsFromSchema: ({ _meta: _envelope, ...props }, ctx) => ({
    ...props,
    bare: ctx.bare ?? false,
    loadPriority: ctx.loadPriority ?? 'lazy',
  }),
}

// A container that consumes the tier for media of its own before passing what's
// left to its children — the BlogArticlePage shape (cover image above body slots).
const COVER_BOX_SCHEMA = 'https://test.example.com/v1/content/cover-box'
type CoverBoxProps = { name: string; loadPriority?: MediaLoadPriority; children?: ReactNode }
const CoverBox = ({ name, loadPriority, children }: CoverBoxProps) => (
  <div data-box={name} data-tier={loadPriority ?? 'lazy'}>
    {children}
  </div>
)
const coverBoxEntry: ComponentRegistryEntry<BoxSchema, CoverBoxProps> = {
  component: CoverBox,
  consumesLoadPriority: true,
  propsFromSchema: ({ _meta: _envelope, items: _items, ...props }, ctx) => ({
    ...props,
    loadPriority: ctx.loadPriority ?? 'lazy',
  }),
  getChildren: (schema) => schema.items ?? [],
}

// A container that derives per-instance child context (slotSizes) from its
// own content, plus a leaf that surfaces the received slotSizes — for the
// childContextFromSchema tests.
const SIZED_BOX_SCHEMA = 'https://test.example.com/v1/content/sized-box'
const SIZED_LEAF_SCHEMA = 'https://test.example.com/v1/content/sized-leaf'

type SizedBoxSchema = { _meta: unknown; name: string; slot: string; items?: readonly unknown[] }
const sizedBoxEntry: ComponentRegistryEntry<SizedBoxSchema, BoxProps> = {
  component: Box,
  propsFromSchema: ({ _meta: _envelope, items: _items, slot: _slot, ...props }) => props,
  getChildren: (schema) => schema.items ?? [],
  childContext: { bare: true },
  childContextFromSchema: (schema) => ({ slotSizes: schema.slot }),
}

type SizedLeafSchema = { _meta: unknown; label: string }
type SizedLeafProps = { label: string; slotSizes?: string }
const SizedLeaf = ({ label, slotSizes }: SizedLeafProps) => (
  <span data-slot={slotSizes ?? 'none'}>{label}</span>
)
const sizedLeafEntry: ComponentRegistryEntry<SizedLeafSchema, SizedLeafProps> = {
  component: SizedLeaf,
  propsFromSchema: ({ _meta: _envelope, ...props }, ctx) => ({
    ...props,
    ...(ctx.slotSizes !== undefined && { slotSizes: ctx.slotSizes }),
  }),
}

const makeRegistry = (): Registry =>
  new Map<SchemaURI, AnyComponentRegistryEntry>([
    [LEAF_SCHEMA, leafEntry],
    [BOX_SCHEMA, boxEntry],
    [IDENTITY_SCHEMA, { component: Identity }],
    [EDGE_SCHEMA, edgeEntry],
    [COVER_BOX_SCHEMA, coverBoxEntry],
    [SIZED_BOX_SCHEMA, sizedBoxEntry],
    [SIZED_LEAF_SCHEMA, sizedLeafEntry],
    [RAIL_SCHEMA, railEntry],
    [PRICED_SCHEMA, pricedEntry],
  ])

const node = (schema: string, fields: Record<string, unknown> = {}, deliveryId?: string) => ({
  _meta: { schema, ...(deliveryId === undefined ? {} : { deliveryId }) },
  ...fields,
})

const html = (content: unknown, registry: Registry = makeRegistry()): string =>
  renderToStaticMarkup(<>{renderContent(content, registry)}</>)

/** As `html`, but seeded with a root context — how the route renders pages. */
const htmlTop = (content: unknown): string =>
  renderToStaticMarkup(<>{renderContent(content, makeRegistry(), { loadPriority: 'lcp' })}</>)

// The dispatcher emits a structured console signal on every failure exit —
// silence it (and assert on it) via a spy.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------
// Happy paths
// ---------------------------------------------------------------------------

describe('renderContent — dispatch', () => {
  it('dispatches a leaf node by _meta.schema and adapts its props', () => {
    expect(html(node(LEAF_SCHEMA, { label: 'hello' }))).toBe('<span data-bare="false">hello</span>')
  })

  it('passes content through as-is when the entry has no adapter (identity, §4)', () => {
    expect(html(node(IDENTITY_SCHEMA, { label: 'as-is' }))).toBe('<em>as-is</em>')
  })

  it('renders an array node element-wise, in order', () => {
    const out = html([
      node(LEAF_SCHEMA, { label: 'one' }, 'id-1'),
      node(LEAF_SCHEMA, { label: 'two' }, 'id-2'),
    ])
    expect(out).toBe('<span data-bare="false">one</span><span data-bare="false">two</span>')
  })

  it('renders null/undefined nodes as nothing', () => {
    expect(html(null)).toBe('')
    expect(html(undefined)).toBe('')
  })
})

describe('renderContent — recursion', () => {
  it('renders container children via getChildren and passes them as children', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'outer',
      items: [node(LEAF_SCHEMA, { label: 'inside' }, 'id-1')],
    })
    expect(html(tree)).toBe('<div data-box="outer"><span data-bare="true">inside</span></div>')
  })

  it('applies the container childContext (bare) one level only', () => {
    // leaf directly in the box → bare; leaf inside a nested box → bare again,
    // but a top-level leaf stays non-bare.
    const tree = [
      node(LEAF_SCHEMA, { label: 'top' }, 'id-1'),
      node(
        BOX_SCHEMA,
        { name: 'outer', items: [node(LEAF_SCHEMA, { label: 'nested' }, 'id-2')] },
        'id-3',
      ),
    ]
    expect(html(tree)).toBe(
      '<span data-bare="false">top</span>' +
        '<div data-box="outer"><span data-bare="true">nested</span></div>',
    )
  })

  it('recurses through deeply nested containers (page → slot → grid shape)', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'page',
      items: [
        node(
          BOX_SCHEMA,
          {
            name: 'slot',
            items: [
              node(
                BOX_SCHEMA,
                { name: 'grid', items: [node(LEAF_SCHEMA, { label: 'deep' }, 'id-1')] },
                'id-2',
              ),
            ],
          },
          'id-3',
        ),
      ],
    })
    expect(html(tree)).toBe(
      '<div data-box="page"><div data-box="slot"><div data-box="grid">' +
        '<span data-bare="true">deep</span>' +
        '</div></div></div>',
    )
  })

  it('renders an empty container when getChildren returns no items', () => {
    expect(html(node(BOX_SCHEMA, { name: 'empty' }))).toBe('<div data-box="empty"></div>')
  })
})

describe('renderContent — childContextFromSchema', () => {
  it('merges the derived child context into the children', () => {
    const tree = node(SIZED_BOX_SCHEMA, {
      name: 'grid',
      slot: '50vw',
      items: [node(SIZED_LEAF_SCHEMA, { label: 'x' }, 'id-1')],
    })
    expect(html(tree)).toBe('<div data-box="grid"><span data-slot="50vw">x</span></div>')
  })

  it('does not leak slotSizes past the immediate children', () => {
    // sized box → plain box → sized leaf: the leaf is a grandchild, so the
    // intervening plain box (which declares no slotSizes) resets it.
    const tree = node(SIZED_BOX_SCHEMA, {
      name: 'grid',
      slot: '50vw',
      items: [
        node(
          BOX_SCHEMA,
          { name: 'inner', items: [node(SIZED_LEAF_SCHEMA, { label: 'x' }, 'id-1')] },
          'id-2',
        ),
      ],
    })
    expect(html(tree)).toBe(
      '<div data-box="grid"><div data-box="inner"><span data-slot="none">x</span></div></div>',
    )
  })
})

describe('renderContent — loadPriority (ADR-0021)', () => {
  const edge = (label: string, id: string) => node(EDGE_SCHEMA, { label }, id)
  const span = (label: string, tier: string, bare = false) =>
    `<span data-bare="${bare}" data-tier="${tier}">${label}</span>`

  it('is lazy everywhere when no root context is seeded', () => {
    expect(html(edge('solo', 'id-1'))).toBe(span('solo', 'lazy'))
  })

  it('reaches the root node at the tier it was seeded with', () => {
    expect(htmlTop(edge('solo', 'id-1'))).toBe(span('solo', 'lcp'))
  })

  it('demotes by one step across the first two siblings, then goes lazy', () => {
    // The ladder that motivates the whole cue: one LCP candidate, one
    // above-the-fold-but-not-LCP neighbour, lazy from there down.
    expect(htmlTop([edge('first', 'id-1'), edge('second', 'id-2'), edge('third', 'id-3')])).toBe(
      span('first', 'lcp') + span('second', 'eager') + span('third', 'lazy'),
    )
  })

  it('demotes an eager group to lazy at the second sibling (no second eager step)', () => {
    const out = renderToStaticMarkup(
      <>
        {renderContent([edge('first', 'id-1'), edge('second', 'id-2')], makeRegistry(), {
          loadPriority: 'eager',
        })}
      </>,
    )
    expect(out).toBe(span('first', 'eager') + span('second', 'lazy'))
  })

  it('flows through structural containers, demoting per sibling at each level', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'page',
      items: [
        node(BOX_SCHEMA, { name: 'slot-1', items: [edge('a', 'id-a'), edge('b', 'id-b')] }, 'id-1'),
        node(BOX_SCHEMA, { name: 'slot-2', items: [edge('c', 'id-c')] }, 'id-2'),
      ],
    })
    // Structural containers render no media of their own, so they forward the
    // tier untouched — otherwise nothing would ever reach the first real block.
    // The container's own childContext (bare) survives alongside it.
    expect(htmlTop(tree)).toBe(
      '<div data-box="page">' +
        '<div data-box="slot-1">' +
        span('a', 'lcp', true) +
        span('b', 'eager', true) +
        '</div>' +
        '<div data-box="slot-2">' +
        // slot-2 is sibling 1 of the page, so it arrives eager and its only
        // child keeps that; sibling 2 onwards would be lazy.
        span('c', 'eager', true) +
        '</div>' +
        '</div>',
    )
  })

  it('spends a step on a container that consumes the tier for its own media', () => {
    // The BlogArticlePage case: the cover image takes 'lcp', so the body slots
    // start one step below it — never two 'lcp' nodes (and two preloads) on a
    // page.
    const tree = node(COVER_BOX_SCHEMA, {
      name: 'article',
      items: [edge('body-1', 'id-1'), edge('body-2', 'id-2')],
    })
    expect(htmlTop(tree)).toBe(
      '<div data-box="article" data-tier="lcp">' +
        span('body-1', 'eager') +
        span('body-2', 'lazy') +
        '</div>',
    )
  })

  it('lets a container derive its own child tier, overriding what it inherited', () => {
    // childContextFromSchema runs last, so a container that knows its own
    // geometry can override an inherited cue rather than have it reapplied.
    const registry: Registry = new Map<SchemaURI, AnyComponentRegistryEntry>([
      [EDGE_SCHEMA, edgeEntry],
      [
        BOX_SCHEMA,
        { ...boxEntry, childContextFromSchema: () => ({ bare: true, loadPriority: 'lazy' }) },
      ],
    ])
    const tree = node(BOX_SCHEMA, { name: 'quiet', items: [edge('a', 'id-a')] })
    const out = renderToStaticMarkup(<>{renderContent(tree, registry, { loadPriority: 'lcp' })}</>)
    expect(out).toBe('<div data-box="quiet">' + span('a', 'lazy', true) + '</div>')
  })
})

// ---------------------------------------------------------------------------
// Loud failure (§5B / §6)
// ---------------------------------------------------------------------------

describe('renderContent — loud failure', () => {
  it('renders a SchemaUnknown card for an unregistered schema URI', () => {
    const out = html(node('https://test.example.com/v1/content/mystery'))
    expect(out).toContain('data-renderer-failure="SchemaUnknown"')
    expect(out).toContain('https://test.example.com/v1/content/mystery')
    expect(console.error).toHaveBeenCalledOnce()
  })

  it('renders a SchemaUnknown card when _meta.schema is missing', () => {
    const out = html({ label: 'no envelope' })
    expect(out).toContain('data-renderer-failure="SchemaUnknown"')
    expect(out).toContain('(missing _meta.schema)')
  })

  it('renders a SchemaUnknown card with a fetch-depth hint for an unresolved content-link', () => {
    const stub = {
      id: 'a1b2c3d4-0000-4000-8000-000000000000',
      contentType: LEAF_SCHEMA,
      _meta: { schema: CONTENT_LINK_SCHEMA },
    }
    const out = html(stub)
    expect(out).toContain('data-renderer-failure="SchemaUnknown"')
    expect(out).toContain('was not resolved')
  })

  it('renders a ComponentUnregistered card when the entry has no component', () => {
    const registry: Registry = new Map([
      [LEAF_SCHEMA, { component: undefined } as unknown as ComponentRegistryEntry],
    ])
    const out = html(node(LEAF_SCHEMA, { label: 'x' }), registry)
    expect(out).toContain('data-renderer-failure="ComponentUnregistered"')
  })

  it('renders a PropsValidationFailure card when validate rejects the content', () => {
    const registry: Registry = new Map([
      [
        LEAF_SCHEMA,
        {
          ...leafEntry,
          validate: (schema): schema is LeafSchema =>
            typeof (schema as LeafSchema).label === 'string',
        },
      ],
    ])
    const out = html(node(LEAF_SCHEMA, { label: 42 }), registry)
    expect(out).toContain('data-renderer-failure="PropsValidationFailure"')
  })

  it('renders a PropsValidationFailure card when the adapter throws', () => {
    const registry: Registry = new Map([
      [
        LEAF_SCHEMA,
        {
          component: Leaf,
          propsFromSchema: () => {
            throw new Error('missing required field "label"')
          },
        } as ComponentRegistryEntry,
      ],
    ])
    const out = html(node(LEAF_SCHEMA), registry)
    expect(out).toContain('data-renderer-failure="PropsValidationFailure"')
  })

  it('localises failure — siblings of a failing node still render (§5B)', () => {
    const out = html([
      node(LEAF_SCHEMA, { label: 'before' }, 'id-1'),
      node('https://test.example.com/v1/content/mystery', {}, 'id-2'),
      node(LEAF_SCHEMA, { label: 'after' }, 'id-3'),
    ])
    expect(out).toContain('before')
    expect(out).toContain('data-renderer-failure="SchemaUnknown"')
    expect(out).toContain('after')
  })

  it('rejects mismatched real-world content — hero missing its title (QL-37)', () => {
    // Through the real hero entry (the same instance defaultRegistry uses),
    // not a stub: the contract validator rejects content with no title.
    const registry = createRegistry([[HERO_BLOCK_SCHEMA, heroBlockRegistryEntry]])
    const badHero = {
      _meta: { schema: HERO_BLOCK_SCHEMA, deliveryId: 'hero-no-title' },
      subtitle: 'No title on this hero.',
    }
    const out = html(badHero, registry)
    expect(out).toContain('data-renderer-failure="PropsValidationFailure"')
    expect(out).toContain(HERO_BLOCK_SCHEMA)
  })

  it('localises failure inside a container — the parent still renders', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'outer',
      items: [
        node('https://test.example.com/v1/content/mystery', {}, 'id-1'),
        node(LEAF_SCHEMA, { label: 'good' }, 'id-2'),
      ],
    })
    const out = html(tree)
    expect(out).toContain('data-box="outer"')
    expect(out).toContain('data-renderer-failure="SchemaUnknown"')
    expect(out).toContain('good')
  })
})

describe('renderContent — resolved products reach any depth (ADR-0027)', () => {
  // The pre-pass collects across the whole tree, so the map has to survive the
  // walk down to wherever a rail actually sits. `childCtx` is built from an
  // allow-list rather than spreading `ctx`, so anything whole-tree must be
  // forwarded explicitly — this is the test that says so.
  const products = new Map([
    ['A', { sku: 'A', slug: 'a', name: 'Alpha', href: '/products/a' }],
    ['B', { sku: 'B', slug: 'b', name: 'Beta', href: '/products/b' }],
  ])

  const withProducts = (content: unknown): string =>
    renderToStaticMarkup(<>{renderContent(content, makeRegistry(), { products })}</>)

  it('reaches a rail at the top of the tree', () => {
    expect(withProducts(node(RAIL_SCHEMA, { skus: ['A', 'B'] }))).toContain(
      'data-rail="Alpha,Beta"',
    )
  })

  it('reaches a rail nested two containers deep — the real page shape', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'page',
      items: [node(BOX_SCHEMA, { name: 'slot', items: [node(RAIL_SCHEMA, { skus: ['B'] })] })],
    })
    expect(withProducts(tree)).toContain('data-rail="Beta"')
  })

  it('leaves a rail empty when the route supplied no map', () => {
    expect(html(node(RAIL_SCHEMA, { skus: ['A'] }))).toContain('data-rail=""')
  })

  it('skips SKUs the pre-pass could not resolve', () => {
    expect(withProducts(node(RAIL_SCHEMA, { skus: ['A', 'GONE'] }))).toContain('data-rail="Alpha"')
  })
})

describe('renderContent — the formatting locale reaches any depth', () => {
  // `Intl` without an explicit locale uses the runtime's own default, which is
  // not the same on the server as in the browser — so a component that formats
  // and never receives one hydrates with different text than it rendered.
  const withLocale = (content: unknown): string =>
    renderToStaticMarkup(<>{renderContent(content, makeRegistry(), { locale: 'en-GB' })}</>)

  it('reaches a formatter nested two containers deep', () => {
    const tree = node(BOX_SCHEMA, {
      name: 'page',
      items: [node(BOX_SCHEMA, { name: 'slot', items: [node(PRICED_SCHEMA)] })],
    })
    expect(withLocale(tree)).toContain('data-locale="en-GB"')
  })

  it('is simply absent when the route sets none', () => {
    expect(html(node(PRICED_SCHEMA))).toContain('data-locale="none"')
  })
})

describe('renderContent — Locale-based Content', () => {
  // The wrapper has no registry entry and renders nothing itself: it is replaced
  // by the blocks it selects before anything dispatches. The registry here is the
  // ordinary one, which is the point.
  const edge = (label: string) => node(EDGE_SCHEMA, { label }, `id-${label}`)
  const span = (label: string, tier: string) =>
    `<span data-bare="false" data-tier="${tier}">${label}</span>`

  const wrapper = (defaultContent: unknown[], ...overrides: [string[], unknown[]?][]) =>
    node(LOCALE_CONTENT_SCHEMA, {
      defaultContent,
      localeOverrides: overrides.map(([locales, content]) => ({
        locales,
        ...(content !== undefined && { content }),
      })),
    })

  const inLocale = (
    content: unknown,
    locale: string | undefined,
    loadPriority?: MediaLoadPriority,
  ) =>
    renderToStaticMarkup(
      <>
        {renderContent(content, makeRegistry(), {
          ...(locale !== undefined && { locale }),
          ...(loadPriority !== undefined && { loadPriority }),
        })}
      </>,
    )

  const tree = [
    edge('before'),
    wrapper([edge('default')], [['fr-FR'], [edge('french')]]),
    edge('after'),
  ]

  it('renders the default content for a locale with no override', () => {
    expect(inLocale(tree, 'en-GB')).toBe(
      span('before', 'lazy') + span('default', 'lazy') + span('after', 'lazy'),
    )
  })

  it('renders the matching override in place of the default', () => {
    expect(inLocale(tree, 'fr-FR')).toBe(
      span('before', 'lazy') + span('french', 'lazy') + span('after', 'lazy'),
    )
  })

  it('renders nothing for a wrapper whose matching override is empty', () => {
    const hidden = [edge('before'), wrapper([edge('default')], [['fr-FR']]), edge('after')]
    expect(inLocale(hidden, 'fr-FR')).toBe(span('before', 'lazy') + span('after', 'lazy'))
  })

  it('gives the selected blocks the loadPriority of the position the wrapper stood in', () => {
    // The wrapper is spliced out, so it spends no step of the ladder: the first
    // selected block is the page's LCP candidate as if authored there. A wrapper
    // that stayed in the tree would take index 0 and push its content down.
    const leading = [
      wrapper([edge('default-1'), edge('default-2')], [['fr-FR'], [edge('fr-1'), edge('fr-2')]]),
      edge('after'),
    ]
    expect(inLocale(leading, 'fr-FR', 'lcp')).toBe(
      span('fr-1', 'lcp') + span('fr-2', 'eager') + span('after', 'lazy'),
    )
    expect(inLocale(leading, 'en-GB', 'lcp')).toBe(
      span('default-1', 'lcp') + span('default-2', 'eager') + span('after', 'lazy'),
    )
  })

  it('resolves a wrapper handed over as the root of the tree', () => {
    const root = wrapper([edge('default')], [['fr-FR'], [edge('french')]])
    expect(inLocale(root, 'fr-FR', 'lcp')).toBe(span('french', 'lcp'))
    expect(inLocale(root, 'en-GB', 'lcp')).toBe(span('default', 'lcp'))
  })

  it('resolves a wrapper inside a container, as pages and slots hold them', () => {
    const slot = node(BOX_SCHEMA, {
      name: 'slot',
      items: [
        wrapper(
          [node(LEAF_SCHEMA, { label: 'default' })],
          [['fr-FR'], [node(LEAF_SCHEMA, { label: 'french' })]],
        ),
      ],
    })
    expect(inLocale(slot, 'fr-FR')).toBe(
      '<div data-box="slot"><span data-bare="true">french</span></div>',
    )
  })

  it('resolves a wrapper nested in a wrapper', () => {
    const nested = wrapper([wrapper([edge('inner-default')], [['fr-FR'], [edge('inner-french')]])])
    expect(inLocale([nested], 'fr-FR')).toBe(span('inner-french', 'lazy'))
  })

  it('shows the default content, and says so, when the context carries no locale', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(inLocale(tree, undefined)).toBe(
      span('before', 'lazy') + span('default', 'lazy') + span('after', 'lazy'),
    )
    expect(warn).toHaveBeenCalledOnce()
    expect(JSON.stringify(warn.mock.calls)).toContain('LocaleContentWithoutLocale')
  })

  it('stays quiet when the context carries a locale', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    inLocale(tree, 'fr-FR')
    expect(warn).not.toHaveBeenCalled()
  })

  it('still fails loudly for an unresolved link inside the selected variant', () => {
    const stub = { id: 'x', contentType: 'test/y', _meta: { schema: CONTENT_LINK_SCHEMA } }
    expect(inLocale([wrapper([stub])], 'en-GB')).toContain('not resolved')
  })
})

describe('renderContent — Audience-based Content', () => {
  // Resolved by the same splice as Locale-based Content (ADR-0029), so these
  // cover what differs: selection by the visitor's audiences, at any depth.
  const edge = (label: string) => node(EDGE_SCHEMA, { label }, `id-${label}`)
  const span = (label: string, tier: string) =>
    `<span data-bare="false" data-tier="${tier}">${label}</span>`
  const wrapper = (defaultContent: unknown[], ...overrides: [string[], unknown[]][]) =>
    node(AUDIENCE_CONTENT_SCHEMA, {
      defaultContent,
      audienceOverrides: overrides.map(([audiences, content]) => ({ audiences, content })),
    })
  const asAudiences = (content: unknown, audiences?: readonly string[]) =>
    renderToStaticMarkup(
      <>
        {renderContent(content, makeRegistry(), {
          locale: 'en-GB',
          ...(audiences !== undefined && { audiences }),
        })}
      </>,
    )

  const tree = [wrapper([edge('default')], [['vip'], [edge('vip')]]), edge('after')]

  it('renders the default content for a visitor with no audience, without a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(asAudiences(tree)).toBe(span('default', 'lazy') + span('after', 'lazy'))
    expect(warn).not.toHaveBeenCalled()
  })

  it("renders the override for one of the visitor's audiences in place of the default", () => {
    expect(asAudiences(tree, ['returning', 'vip'])).toBe(
      span('vip', 'lazy') + span('after', 'lazy'),
    )
  })

  it('resolves a wrapper handed over as the root of the tree', () => {
    expect(asAudiences(tree[0], ['vip'])).toBe(span('vip', 'lazy'))
  })

  it('carries the audiences into a container, as pages and slots hold wrappers', () => {
    const slot = node(BOX_SCHEMA, {
      name: 'slot',
      items: [
        wrapper(
          [node(LEAF_SCHEMA, { label: 'default' })],
          [['vip'], [node(LEAF_SCHEMA, { label: 'vip' })]],
        ),
      ],
    })
    const page = node(BOX_SCHEMA, { name: 'page', items: [slot] })
    expect(asAudiences(page, ['vip'])).toContain('<span data-bare="true">vip</span>')
  })
})

describe('renderContent — visibility rules', () => {
  // Dropped before render, so a parent whose children are all hidden gets no
  // children at all — a plain link, not an empty dropdown.
  const registry = createRegistry([[MENU_ITEM_SCHEMA, menuItemRegistryEntry]])
  const item = (label: string, extra: Record<string, unknown> = {}) => ({
    _meta: { schema: MENU_ITEM_SCHEMA },
    label,
    link: { type: 'url', url: `/${label}` },
    ...extra,
  })
  const parent = item('parent', {
    children: [item('vip', { audienceVisibility: { rule: 'only', audiences: ['vip'] } })],
  })
  const render = (audiences?: readonly string[]) =>
    renderToStaticMarkup(
      <>{renderContent(parent, registry, { locale: 'en-GB', ...(audiences && { audiences }) })}</>,
    )

  it('renders a parent with every child hidden as a plain link', () => {
    expect(render()).not.toContain('data-has-children')
    expect(render()).not.toContain('href="/vip"')
  })

  it('renders the child for a visitor its rule allows', () => {
    expect(render(['vip'])).toContain('data-has-children')
    expect(render(['vip'])).toContain('href="/vip"')
  })
})
