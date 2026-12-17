import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Plain ESM shared with hub-import.mjs; import it directly so the test
// exercises the exact code the seed runs.
import {
  affectedContentTypes,
  collapseFields,
  fieldInventory,
  offPaths,
  resolveFieldLocalisation,
  rewrapFields,
  withFieldLocalisation,
} from './field-localisation.mjs'

type Schema = { $id: string; properties: Record<string, Record<string, unknown>> }

const here = path.dirname(fileURLToPath(import.meta.url))
const schemasDir = path.join(here, '../../content-type-schemas/schemas')
const schemas = readdirSync(schemasDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(schemasDir, f), 'utf8')) as Schema)
const schema = (id: string) => {
  const found = schemas.find((s) => s.$id.endsWith(`/v2/${id}`))
  if (!found) throw new Error(`no schema ${id}`)
  return found
}
const inventory = fieldInventory(schemas)
const resolve = (setting: unknown) => resolveFieldLocalisation(setting, inventory)

const LOCALIZED_REF =
  /localization#\/definitions\/localized-string|core#\/definitions\/localized-value/
const COUNTERPART_REF = /quadratic\.amplience\.com\/v2\/[^"#]+#\/definitions\/localized-/
const refsIn = (node: unknown, pattern: RegExp): string[] => {
  const found: string[] = []
  JSON.stringify(node, (key, value: unknown) => {
    if (key === '$ref' && typeof value === 'string' && pattern.test(value)) found.push(value)
    return value
  })
  return found
}

const localized = (values: Record<string, unknown>) => ({
  values: Object.entries(values).map(([locale, value]) => ({ locale, value })),
  _meta: { schema: 'http://bigcontent.io/cms/schema/v1/core#/definitions/localized-value' },
})

describe('fieldInventory', () => {
  it('names each field where it is defined', () => {
    expect(Object.fromEntries([...inventory.owners].map(([o, f]) => [o, [...f]]))).toEqual({
      'content/announcement-bar': ['message', 'linkLabel'],
      'content/hero': ['preTitle', 'title', 'subtitle', 'description'],
      'content/hierarchy-menu-item': ['label'],
      'content/markdown-block': ['content'],
      'content/media-card': ['title', 'description'],
      'content/media': ['caption'],
      'content/menu-item': ['label'],
      'content/product': ['name', 'shortDescription', 'attributes', 'description'],
      'partials/cta': ['label'],
      'partials/section-header': ['title', 'subtitle', 'description'],
      'partials/seo': ['title', 'description', 'keywords', 'social'],
    })
  })

  it('follows partials into the content types that use them', () => {
    const hero = inventory.paths.get(schema('content/hero').$id) ?? []
    expect(hero).toContainEqual({
      owner: 'partials/cta',
      field: 'label',
      path: ['ctas', '[]', 'label'],
    })
    const card = inventory.paths.get(schema('content/media-card').$id) ?? []
    expect(card).toContainEqual({
      owner: 'partials/cta',
      field: 'label',
      path: ['links', 'cta', 'label'],
    })
    const page = inventory.paths.get(schema('content/page').$id) ?? []
    expect(page).toContainEqual({
      owner: 'partials/seo',
      field: 'social',
      path: ['social', 'title'],
    })
  })
})

describe('resolveFieldLocalisation', () => {
  it('treats unset as "all"', () => {
    expect(resolve(undefined).allOn).toBe(true)
    expect(resolve('all').allOn).toBe(true)
  })

  it('flips listed types, partials and fields from the default', () => {
    const r = resolve({ default: 'none', except: ['content/product.name', 'partials/seo'] })
    expect(r.isOn('content/product', 'name')).toBe(true)
    expect(r.isOn('content/product', 'description')).toBe(false)
    expect(r.isOn('partials/seo', 'title')).toBe(true)
    expect(r.isOn('content/hero', 'title')).toBe(false)
  })

  it('rejects unknown, twice-listed and already-covered entries, all at once', () => {
    expect(() =>
      resolve({
        default: 'all',
        except: [
          'content/nope',
          'content/hero.zip',
          'partials/cta',
          'partials/cta',
          'partials/seo',
          'partials/seo.title',
        ],
      }),
    ).toThrow(
      /"content\/nope" isn't .* "content\/hero\.zip" isn't a localised field .* "partials\/cta" is listed twice\. "partials\/seo\.title" is already covered by "partials\/seo"/,
    )
  })

  it('rejects a malformed setting', () => {
    expect(() => resolve('some')).toThrow(/Expected "all", "none"/)
    expect(() => resolve({ default: 'none', except: 'partials/seo' })).toThrow(
      /"except" must be a list/,
    )
  })
})

describe('withFieldLocalisation', () => {
  it('returns every schema untouched under "all"', () => {
    const all = resolve(undefined)
    for (const s of schemas) expect(withFieldLocalisation(s, all)).toBe(s)
  })

  it('leaves no localised reference under "none"', () => {
    const none = resolve('none')
    for (const s of schemas) {
      const out = withFieldLocalisation(s, none) as Schema & {
        definitions?: Record<string, unknown>
      }
      // seo's own localized-* definitions stay; nothing points at them any more.
      const { definitions = {}, ...rest } = out
      const kept = Object.fromEntries(
        Object.entries(definitions).filter(([n]) => !n.startsWith('localized-')),
      )
      expect(refsIn({ ...rest, definitions: kept }, LOCALIZED_REF), s.$id).toEqual([])
      expect(refsIn(out, COUNTERPART_REF), s.$id).toEqual([])
    }
  })

  it('makes a localized-string a plain string with its title and constraints', () => {
    const out = withFieldLocalisation(schema('content/hero'), resolve('none'))
    expect(out.properties.title).toEqual({
      type: 'string',
      title: 'Title',
      description: "Drives the <h1> and the section's accessible name.",
      minLength: 1,
    })
  })

  it('makes a localized-value its inner value, keeping the format', () => {
    const out = withFieldLocalisation(schema('content/markdown-block'), resolve('none'))
    expect(out.properties.content).toMatchObject({
      type: 'string',
      title: 'Content',
      format: 'markdown',
    })
    expect(out.properties.content).not.toHaveProperty('allOf')
  })

  it('points a counterpart at its plain definition', () => {
    const out = withFieldLocalisation(schema('content/page'), resolve('none'))
    expect(out.properties.title).toEqual({
      allOf: [
        { $ref: 'https://quadratic.amplience.com/v2/partials/seo#/definitions/title' },
        { description: 'Document title — <title> and SEO.' },
      ],
    })
  })

  it('changes only the listed fields under an exception list', () => {
    const r = resolve({ default: 'all', except: ['content/hero.title', 'partials/cta'] })
    const hero = withFieldLocalisation(schema('content/hero'), r)
    expect(refsIn(hero.properties.title, LOCALIZED_REF)).toEqual([])
    expect(refsIn(hero.properties.subtitle, LOCALIZED_REF)).toHaveLength(1)
    expect(refsIn(withFieldLocalisation(schema('partials/cta'), r), LOCALIZED_REF)).toEqual([])
    expect(withFieldLocalisation(schema('content/media'), r)).toBe(schema('content/media'))
  })
})

describe('collapseFields and rewrapFields', () => {
  const heroItem = () => ({
    body: {
      _meta: { schema: schema('content/hero').$id },
      title: localized({ 'en-US': 'Hello', 'fr-FR': 'Bonjour' }),
      subtitle: localized({ 'fr-FR': 'Seulement' }),
      ctas: [{ label: localized({ 'en-US': 'Shop', 'de-DE': 'Kaufen' }) }],
    },
  })
  const off = offPaths(
    inventory,
    resolve({
      default: 'all',
      except: ['content/hero.title', 'content/hero.subtitle', 'partials/cta'],
    }),
  )

  it('collapses to the default locale, then the first available', () => {
    const item = heroItem()
    expect(collapseFields(item, off, 'en-US')).toBe(true)
    expect(item.body).toMatchObject({
      title: 'Hello',
      subtitle: 'Seulement',
      ctas: [{ label: 'Shop' }],
    })
  })

  it('leaves fields that are on, and other content types, alone', () => {
    const item = heroItem()
    collapseFields(
      item,
      offPaths(inventory, resolve({ default: 'all', except: ['content/media'] })),
      'en-US',
    )
    expect(item).toEqual(heroItem())
  })

  it('re-wraps a pulled plain value as the default locale, and round-trips', () => {
    const item = heroItem()
    collapseFields(item, off, 'en-US')
    expect(rewrapFields(item, off, 'en-US')).toBe(true)
    expect(item.body.title).toEqual(localized({ 'en-US': 'Hello' }))
    expect(item.body.ctas[0]?.label).toEqual(localized({ 'en-US': 'Shop' }))
    expect(rewrapFields(item, off, 'en-US')).toBe(false)
  })
})

describe('affectedContentTypes', () => {
  it('lists the content types whose fields change shape, through partials too', () => {
    const affected = affectedContentTypes(
      inventory,
      resolve('all'),
      resolve({ default: 'all', except: ['partials/cta'] }),
    )
    expect(affected.map((id) => id.split('/v2/')[1]).sort()).toEqual([
      'content/hero',
      'content/markdown-block',
      'content/media-card',
    ])
  })
})
