// Locale-variant lookup (ADR-0030, QL-170).

import { describe, expect, it, vi } from 'vitest'

import type { ContentClient, ContentItem } from '@amplience/frontend-starter-content'

import { getLocalized, variantKey } from './locale-variants'
import { defaultLocale } from './locales'
import type { Locale } from './locales'

const SITE = 'acme'
const FRENCH: Locale = { code: 'fr-FR', slug: 'fr-fr', delivery: 'fr-FR,en-US,*' }

const item = (title: string) => ({ _meta: { schema: 'page' }, title }) as unknown as ContentItem

const stubClient = (found: Record<string, ContentItem>) => {
  const getByKey = vi.fn((key: string) => {
    const hit = found[key]
    return hit ? Promise.resolve(hit) : Promise.reject(new Error(`no ${key}`))
  })
  const getByKeys = vi.fn((keys: readonly string[]) => Promise.resolve(keys.map((k) => found[k])))
  const client = { getByKey, getByKeys } as unknown as ContentClient
  return { client, getByKey, getByKeys }
}

describe('variantKey', () => {
  it('inserts the locale slug after the site prefix', () => {
    expect(variantKey(SITE, 'acme/about', FRENCH)).toBe('acme/fr-fr/about')
    expect(variantKey(SITE, 'acme/site/header', FRENCH)).toBe('acme/fr-fr/site/header')
  })

  it('rejects a key outside the site namespace', () => {
    expect(() => variantKey(SITE, 'other/about', FRENCH)).toThrow(/outside the "acme"/)
  })
})

describe('getLocalized', () => {
  it('reads only the shared key for the default locale', async () => {
    const shared = item('About')
    const { client, getByKey, getByKeys } = stubClient({ 'acme/about': shared })
    await expect(
      getLocalized(client, SITE, 'acme/about', defaultLocale, { depth: 'all' }),
    ).resolves.toBe(shared)
    expect(getByKey).toHaveBeenCalledWith('acme/about', {
      depth: 'all',
      locale: defaultLocale.delivery,
    })
    expect(getByKeys).not.toHaveBeenCalled()
  })

  it('asks for the variant and the shared key in one request, variant first', async () => {
    const { client, getByKey, getByKeys } = stubClient({})
    await getLocalized(client, SITE, 'acme/about', FRENCH, { depth: 'all' }).catch(() => undefined)
    expect(getByKeys).toHaveBeenCalledTimes(1)
    expect(getByKeys).toHaveBeenCalledWith(['acme/fr-fr/about', 'acme/about'], {
      depth: 'all',
      locale: FRENCH.delivery,
    })
    expect(getByKey).not.toHaveBeenCalled()
  })

  it('serves the variant when it exists', async () => {
    const variant = item('À propos')
    const { client } = stubClient({ 'acme/fr-fr/about': variant, 'acme/about': item('About') })
    await expect(getLocalized(client, SITE, 'acme/about', FRENCH)).resolves.toBe(variant)
  })

  it('falls back to the shared item when there is no variant', async () => {
    const shared = item('About')
    const { client } = stubClient({ 'acme/about': shared })
    await expect(getLocalized(client, SITE, 'acme/about', FRENCH)).resolves.toBe(shared)
  })

  it('serves a variant that has no shared item', async () => {
    const variant = item('Offres France')
    const { client } = stubClient({ 'acme/fr-fr/offres': variant })
    await expect(getLocalized(client, SITE, 'acme/offres', FRENCH)).resolves.toBe(variant)
  })

  it('throws not-found when neither key exists', async () => {
    const { client } = stubClient({})
    await expect(getLocalized(client, SITE, 'acme/about', FRENCH)).rejects.toMatchObject({
      name: 'ContentClientError',
      kind: 'not-found',
    })
  })
})
