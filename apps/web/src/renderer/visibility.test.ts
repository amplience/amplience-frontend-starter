// Tests for locale and audience visibility rules (partials/visibility).
// Pure and synchronous — synthetic nodes only.

import { describe, expect, it } from 'vitest'

import { isVisible } from './visibility'

const item = (rules: Record<string, unknown> = {}) => ({ _meta: { schema: 'test/item' }, ...rules })
const locales = (rule: string, list: string[]) => ({ localeVisibility: { rule, locales: list } })
const audiences = (rule: string, list: string[]) => ({
  audienceVisibility: { rule, audiences: list },
})

describe('isVisible', () => {
  it('shows an item with no rules to everyone', () => {
    expect(isVisible(item(), {})).toBe(true)
    expect(isVisible(item(), { locale: 'fr-FR', audiences: ['vip'] })).toBe(true)
  })

  it('"only" shows the item in the listed locales, matched exactly and case-insensitively', () => {
    const node = item(locales('only', ['en-GB', 'fr-FR']))
    expect(isVisible(node, { locale: 'fr-fr' })).toBe(true)
    expect(isVisible(node, { locale: 'de-DE' })).toBe(false)
    expect(isVisible(item(locales('only', ['fr'])), { locale: 'fr-CA' })).toBe(false)
  })

  it('"hide" hides the item in the listed locales only', () => {
    const node = item(locales('hide', ['de-DE']))
    expect(isVisible(node, { locale: 'de-DE' })).toBe(false)
    expect(isVisible(node, { locale: 'en-US' })).toBe(true)
  })

  it('treats a visitor with no audience as not matching', () => {
    expect(isVisible(item(audiences('only', ['vip'])), {})).toBe(false)
    expect(isVisible(item(audiences('hide', ['vip'])), {})).toBe(true)
  })

  it('matches any one of the visitor’s audiences, ignoring the key’s case', () => {
    const node = item(audiences('only', ['VIP']))
    expect(isVisible(node, { audiences: ['new-customer', 'vip'] })).toBe(true)
    expect(isVisible(item(audiences('hide', ['vip'])), { audiences: ['vip'] })).toBe(false)
  })

  it('needs every rule it sets to pass', () => {
    const node = item({ ...locales('only', ['en-GB']), ...audiences('only', ['vip']) })
    expect(isVisible(node, { locale: 'en-GB', audiences: ['vip'] })).toBe(true)
    expect(isVisible(node, { locale: 'en-GB' })).toBe(false)
    expect(isVisible(node, { locale: 'fr-FR', audiences: ['vip'] })).toBe(false)
  })

  it('ignores a half-authored rule rather than hiding the item', () => {
    expect(isVisible(item({ localeVisibility: { rule: 'only' } }), { locale: 'fr-FR' })).toBe(true)
    expect(isVisible(item({ localeVisibility: { locales: ['de-DE'] } }), { locale: 'en-US' })).toBe(
      true,
    )
  })
})
