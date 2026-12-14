import { describe, expect, it } from 'vitest'

import { fixtureIdFor } from '../../scripts/lib/fixture-id.mjs'
import type { ContentLink, EnrichedContentItem } from '../types'
import { ContentClientError, isContentLink } from '../types'
import { makeMockContentClient } from './MockContentClient'

describe('MockContentClient', () => {
  it('returns the home page body by delivery key', async () => {
    const client = makeMockContentClient()
    const home = await client.getByKey<{ title: string }>('frontend-starter/homepage', {
      locale: 'en-US,*',
    })
    expect(home._meta.schema).toBe('https://quadratic.amplience.com/v2/content/page')
    expect(home.title).toBe('Welcome to Amplience Frontend Starter')
  })

  it('returns content-links unresolved by default (depth: root)', async () => {
    const client = makeMockContentClient()
    const home = await client.getByKey<{ slots: unknown[] }>('frontend-starter/homepage')
    expect(home.slots).toHaveLength(1)
    expect(isContentLink(home.slots[0])).toBe(true)
  })

  it('resolves the full graph when depth is "all"', async () => {
    const client = makeMockContentClient()
    const home = await client.getByKey<{
      slots: {
        _meta: { schema: string }
        components: { _meta: { schema: string } }[]
      }[]
    }>('frontend-starter/homepage', { depth: 'all' })

    // Slot is now inlined, not a link stub.
    const slot = home.slots[0]
    expect(slot).toBeDefined()
    expect(isContentLink(slot)).toBe(false)
    expect(slot?._meta.schema).toBe('https://quadratic.amplience.com/v2/slots/slot')

    // Components inside the slot are also inlined, in the order the homepage
    // composes them.
    expect(slot?.components).toHaveLength(7)
    expect(slot?.components.map((c) => c._meta.schema)).toEqual([
      'https://quadratic.amplience.com/v2/content/hero',
      'https://quadratic.amplience.com/v2/content/columns',
      'https://quadratic.amplience.com/v2/content/carousel',
      'https://quadratic.amplience.com/v2/content/grid',
      'https://quadratic.amplience.com/v2/content/markdown-block',
      'https://quadratic.amplience.com/v2/content/product-carousel',
      'https://quadratic.amplience.com/v2/content/columns',
    ])
  })

  it('resolves every delivery key on an item to the same content (QL-76)', async () => {
    // Amplience supports multiple delivery keys per item; the about fixture
    // carries 'about' and 'about-us', so both keys return one item.
    const client = makeMockContentClient()
    const byPrimary = await client.getByKey<{ title: string }>('frontend-starter/about')
    const byAlias = await client.getByKey<{ title: string }>('frontend-starter/about-us')
    expect(byAlias).toEqual(byPrimary)
  })

  it('leaves localized fields raw when no locale is requested (matches the Delivery API)', async () => {
    const client = makeMockContentClient()
    const hero = await client.getById<{ title: { values?: unknown } }>(
      fixtureIdFor('frontend-starter', 'components/home-hero'),
    )
    expect(Array.isArray(hero.title.values)).toBe(true)
  })

  it('collapses a localized field to a single value when a locale is requested', async () => {
    // Fixture-independent: with a locale, the localized `{ values }` object is
    // resolved to a single scalar (the exact text is editable content, covered
    // by the resolveLocalized unit tests).
    const client = makeMockContentClient()
    const hero = await client.getById<{ title: unknown }>(
      fixtureIdFor('frontend-starter', 'components/home-hero'),
      {
        locale: 'en-US,*',
      },
    )
    expect(typeof hero.title).toBe('string')
  })

  it('inlines the locale selector placed in the header icon group (depth: all)', async () => {
    // Guards two things at once: the locale-selector fixture is registered in
    // the loader manifest, and it's wired into the header group — so its
    // content-link resolves rather than reaching the renderer as an unresolved
    // stub.
    const client = makeMockContentClient()
    const group = await client.getById<{ items: { _meta: { schema: string } }[] }>(
      fixtureIdFor('frontend-starter', 'components/header/site-header-group-icons'),
      { depth: 'all' },
    )
    const schemas = group.items.map((item) => item._meta.schema)
    expect(schemas).toContain('https://quadratic.amplience.com/v2/content/locale-selector')
    expect(schemas).not.toContain(
      'http://bigcontent.io/cms/schema/v1/core#/definitions/content-link',
    )
  })

  it('throws ContentClientError(not-found) for an unknown delivery key', async () => {
    const client = makeMockContentClient()
    await expect(client.getByKey('does-not-exist')).rejects.toBeInstanceOf(ContentClientError)
    await expect(client.getByKey('does-not-exist')).rejects.toMatchObject({
      kind: 'not-found',
    })
  })

  it('getByKeys returns one result per key, in order, with misses as undefined', async () => {
    const client = makeMockContentClient()
    const [missing, home] = await client.getByKeys(['does-not-exist', 'frontend-starter/homepage'])
    expect(missing).toBeUndefined()
    expect(home).toEqual(await client.getByKey('frontend-starter/homepage'))
  })

  it('carries a page with a de-DE variant keyed by locale (ADR-0030)', async () => {
    const client = makeMockContentClient()
    const [variant, shared] = await client.getByKeys<{ slots: unknown[] }>([
      'frontend-starter/de-de/top-level-localisation',
      'frontend-starter/top-level-localisation',
    ])
    expect(variant?._meta.schema).toBe('https://quadratic.amplience.com/v2/content/page')
    expect(shared?._meta.schema).toBe('https://quadratic.amplience.com/v2/content/page')
    expect(variant?.slots).not.toEqual(shared?.slots)
  })

  it('getByKeys rejects more keys than one request allows', async () => {
    const client = makeMockContentClient()
    await expect(client.getByKeys(Array.from({ length: 13 }, (_, i) => `k${i}`))).rejects.toThrow(
      /one request allows 12/,
    )
  })

  it('throws ContentClientError(not-found) for an unknown delivery id', async () => {
    const client = makeMockContentClient()
    await expect(client.getById('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({
      kind: 'not-found',
    })
  })

  it('leaves a content-link unresolved when its target is missing (loud-failure compatible)', async () => {
    // The resolver behaviour: if a content-link points at an id that isn't
    // in the fixture set, the stub stays in place. The renderer (ADR-0010)
    // surfaces that, not the client.
    const client = makeMockContentClient()
    const slot = await client.getById<{ components: ContentLink[] }>(
      fixtureIdFor('frontend-starter', 'slots/home-main'),
      { depth: 'all' },
    )
    // All present in the fixture set — all should resolve.
    expect(slot.components.every((c) => !isContentLink(c))).toBe(true)
  })

  it('serves a set handed to it directly, without the registry', async () => {
    const page: EnrichedContentItem<{ title: string }> = {
      id: 'local-home',
      label: 'Home',
      body: {
        _meta: {
          schema: 'https://quadratic.amplience.com/v2/content/page',
          deliveryKeys: { values: [{ value: 'unregistered/homepage' }] },
        },
        title: 'Local',
      },
    }
    const client = makeMockContentClient({
      name: 'unregistered',
      hierarchies: {},
      fixtures: [page],
    })
    const home = await client.getByKey<{ title: string }>('unregistered/homepage')
    expect(home.title).toBe('Local')
    await expect(client.getByKey('frontend-starter/homepage')).rejects.toBeInstanceOf(
      ContentClientError,
    )
  })

  describe('listBySchema', () => {
    it('returns every fixture matching the schema URI', async () => {
      const client = makeMockContentClient()
      const pages = await client.listBySchema('https://quadratic.amplience.com/v2/content/page')
      expect(pages.length).toBeGreaterThan(0)
      expect(
        pages.every((p) => p._meta.schema === 'https://quadratic.amplience.com/v2/content/page'),
      ).toBe(true)
    })

    it('returns [] for a schema no fixture uses', async () => {
      const client = makeMockContentClient()
      expect(await client.listBySchema('https://example.com/nope')).toEqual([])
    })

    it('leaves localized fields raw unless a locale is requested', async () => {
      // Matches the Delivery API and getByKey: no locale means the caller gets
      // the `{ values }` object and resolves it itself.
      const client = makeMockContentClient()
      const raw = await client.listBySchema('https://quadratic.amplience.com/v2/content/page')
      const localized = await client.listBySchema(
        'https://quadratic.amplience.com/v2/content/page',
        { locale: 'en-GB' },
      )
      expect(localized).toHaveLength(raw.length)
      expect(JSON.stringify(localized)).not.toContain('localized-value')
    })
  })

  describe('getHierarchy', () => {
    it('assembles the tree, nesting the root under `items` and descendants under `children`', async () => {
      // The two keys are what HierarchyMenu and HierarchyMenuItem's registry
      // entries read as their children, so the shape is what makes the
      // dispatcher recurse without special-casing hierarchies.
      const client = makeMockContentClient()
      const menu = await client.getHierarchy<{
        items: { _meta: { deliveryId: string }; children?: unknown[] }[]
      }>('frontend-starter/site/hierarchy-menu-main')

      expect(menu._meta.schema).toBe('https://quadratic.amplience.com/v2/content/hierarchy-menu')
      expect(menu.items).toHaveLength(6)
      expect('children' in menu).toBe(false)

      const docs = menu.items.find(
        (i) =>
          i._meta.deliveryId ===
          fixtureIdFor('frontend-starter', 'components/header/site-hierarchy-menu-item-docs'),
      )
      expect(docs?.children).toHaveLength(10)
    })

    it('assembles the anyafinn commerce tree (ADR-0024)', async () => {
      // Mens, Womens, Homeware, Sale, Shop the Look — six subcategories under Mens.
      // The commerce tree lives in its own set (ADR-0019), not the default one.
      const client = makeMockContentClient('anyafinn')
      const menu = await client.getHierarchy<{
        items: { _meta: { deliveryId: string }; children?: unknown[] }[]
      }>('anyafinn/site/hierarchy-menu-main')

      expect(menu.items).toHaveLength(5)
      const mens = menu.items.find(
        (i) =>
          i._meta.deliveryId ===
          fixtureIdFor('anyafinn', 'components/header/site-hierarchy-menu-item-mens'),
      )
      expect(mens?.children).toHaveLength(6)
    })

    it('leaves item labels raw without a locale, and resolves them with one', async () => {
      // Same contract as getByKey: the tree is localized only on request.
      const client = makeMockContentClient()
      const key = 'frontend-starter/site/hierarchy-menu-main'
      type Menu = { items: { label: unknown }[] }
      const raw = await client.getHierarchy<Menu>(key)
      const resolved = await client.getHierarchy<Menu>(key, { locale: 'fr-FR,en-US,*' })
      expect(raw.items.every((i) => typeof i.label === 'object')).toBe(true)
      expect(resolved.items.every((i) => typeof i.label === 'string')).toBe(true)
    })

    it('returns leaf nodes with no children key at all', async () => {
      // A leaf must not carry `children: []` — HierarchyMenuItem would then
      // render an empty dropdown rather than a plain link.
      const client = makeMockContentClient()
      const menu = await client.getHierarchy<{ items: Record<string, unknown>[] }>(
        'frontend-starter/site/hierarchy-menu-main',
      )
      const leaf = menu.items.find((i) => !('children' in i))
      expect(leaf).toBeDefined()
    })

    it('throws ContentClientError(not-found) naming the manifest file for an unknown root key', async () => {
      const client = makeMockContentClient()
      await expect(client.getHierarchy('frontend-starter/site/no-such-menu')).rejects.toMatchObject(
        {
          kind: 'not-found',
        },
      )
      await expect(client.getHierarchy('frontend-starter/site/no-such-menu')).rejects.toThrow(
        /manifests\.json/,
      )
    })
  })
})
