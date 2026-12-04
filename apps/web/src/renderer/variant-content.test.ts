// Tests for splicing variant wrappers (Locale- and Audience-based Content).
// Pure and synchronous — synthetic nodes only.

import { describe, expect, it } from 'vitest'

import { AUDIENCE_CONTENT_SCHEMA } from './audience-content'
import { LOCALE_CONTENT_SCHEMA } from './locale-content'
import { isVariantContent, resolveVariantContent } from './variant-content'

const block = (name: string) => ({ _meta: { schema: 'test/block' }, name })
const wrapper = (defaultContent: unknown, localeOverrides?: unknown) => ({
  _meta: { schema: LOCALE_CONTENT_SCHEMA },
  ...(defaultContent !== undefined && { defaultContent }),
  ...(localeOverrides !== undefined && { localeOverrides }),
})
const override = (locales: unknown, content?: unknown) => ({
  locales,
  ...(content !== undefined && { content }),
})
const audienceWrapper = (defaultContent: unknown, audienceOverrides: unknown) => ({
  _meta: { schema: AUDIENCE_CONTENT_SCHEMA },
  defaultContent,
  audienceOverrides,
})

const DEFAULT = [block('default')]
const FRENCH = [block('french')]

describe('isVariantContent', () => {
  it('recognises both wrappers and nothing else', () => {
    expect(isVariantContent(wrapper(DEFAULT))).toBe(true)
    expect(isVariantContent(audienceWrapper(DEFAULT, []))).toBe(true)
    expect(isVariantContent(block('x'))).toBe(false)
    expect(isVariantContent(null)).toBe(false)
  })
})

describe('resolveVariantContent', () => {
  it('drops items whose visibility rules exclude the visitor, keeping the rest in order', () => {
    const vipOnly = { ...block('vip'), audienceVisibility: { rule: 'only', audiences: ['vip'] } }
    const nodes = [block('a'), vipOnly, block('b')]
    expect(resolveVariantContent(nodes, {})).toEqual([block('a'), block('b')])
    expect(resolveVariantContent(nodes, { audiences: ['vip'] })).toBe(nodes)
  })

  it('applies visibility rules to the blocks a wrapper selects', () => {
    const hidden = { ...block('fr'), localeVisibility: { rule: 'hide', locales: ['fr-FR'] } }
    expect(resolveVariantContent([wrapper([hidden, block('kept')])], { locale: 'fr-FR' })).toEqual([
      block('kept'),
    ])
  })

  it('returns the same array, untouched, when it holds no wrapper', () => {
    const nodes = [block('a'), block('b')]
    expect(resolveVariantContent(nodes, { locale: 'fr-FR' })).toBe(nodes)
  })

  it('splices the selected blocks in where the wrapper stood', () => {
    const nodes = [block('before'), wrapper(DEFAULT, [override(['fr-FR'], FRENCH)]), block('after')]
    expect(resolveVariantContent(nodes, { locale: 'fr-FR' })).toEqual([
      block('before'),
      ...FRENCH,
      block('after'),
    ])
    expect(resolveVariantContent(nodes, { locale: 'en-GB' })).toEqual([
      block('before'),
      ...DEFAULT,
      block('after'),
    ])
  })

  it('removes a wrapper that selects nothing', () => {
    const nodes = [block('before'), wrapper(DEFAULT, [override(['fr-FR'])]), block('after')]
    expect(resolveVariantContent(nodes, { locale: 'fr-FR' })).toEqual([
      block('before'),
      block('after'),
    ])
  })

  it('resolves a wrapper nested inside the content a wrapper selects', () => {
    const inner = wrapper([block('inner-default')], [override(['fr-FR'], [block('inner-french')])])
    const outer = wrapper([inner])
    expect(resolveVariantContent([outer], { locale: 'fr-FR' })).toEqual([block('inner-french')])
    expect(resolveVariantContent([outer], { locale: 'en-GB' })).toEqual([block('inner-default')])
  })

  it('passes unresolved content-link stubs through for the renderer to fail on', () => {
    const stub = { id: 'x', contentType: 'test/block', _meta: { schema: 'core#content-link' } }
    expect(resolveVariantContent([wrapper([stub])], { locale: 'en-GB' })).toEqual([stub])
  })

  it("resolves an audience wrapper by the visitor's audiences", () => {
    const nodes = [audienceWrapper(DEFAULT, [{ audiences: ['vip'], content: [block('vip')] }])]
    expect(resolveVariantContent(nodes, { audiences: ['vip'] })).toEqual([block('vip')])
    expect(resolveVariantContent(nodes, {})).toEqual(DEFAULT)
  })

  it('resolves either wrapper nested inside the other', () => {
    const audienceInLocale = wrapper(
      [audienceWrapper(DEFAULT, [{ audiences: ['vip'], content: [block('vip')] }])],
      [override(['fr-FR'], FRENCH)],
    )
    expect(
      resolveVariantContent([audienceInLocale], { locale: 'en-GB', audiences: ['vip'] }),
    ).toEqual([block('vip')])
    expect(
      resolveVariantContent([audienceInLocale], { locale: 'fr-FR', audiences: ['vip'] }),
    ).toEqual(FRENCH)

    const localeInAudience = audienceWrapper(DEFAULT, [
      { audiences: ['vip'], content: [wrapper([block('vip')], [override(['fr-FR'], FRENCH)])] },
    ])
    expect(
      resolveVariantContent([localeInAudience], { locale: 'fr-FR', audiences: ['vip'] }),
    ).toEqual(FRENCH)
  })
})
