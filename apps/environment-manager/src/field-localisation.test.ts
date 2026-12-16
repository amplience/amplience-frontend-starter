import { describe, expect, it } from 'vitest'

import {
  fieldMode,
  groupOwners,
  localisedFields,
  ownerLabel,
  toFieldLocalisation,
} from './field-localisation.js'

const owners = {
  'content/hero': ['title', 'subtitle'],
  'content/product': ['name', 'description'],
  'partials/seo': ['title', 'description'],
}

describe('fieldMode', () => {
  it('reads absent as "all"', () => {
    expect(fieldMode(undefined)).toBe('all')
    expect(fieldMode('none')).toBe('none')
    expect(fieldMode({ default: 'none', except: [] })).toBe('none')
  })
})

describe('localisedFields', () => {
  it('flips listed owners and fields from the default', () => {
    const on = localisedFields(
      { default: 'none', except: ['content/product.name', 'partials/seo'] },
      owners,
    )
    expect([...on].sort()).toEqual([
      'content/product.name',
      'partials/seo.description',
      'partials/seo.title',
    ])
  })
})

describe('toFieldLocalisation', () => {
  it('round-trips a setting, naming an owner once when all its fields differ', () => {
    const setting = { default: 'none' as const, except: ['content/product.name', 'partials/seo'] }
    expect(toFieldLocalisation('none', localisedFields(setting, owners), owners)).toEqual(setting)
  })

  it('stays unset for "all" with no exceptions, and is "none" for none', () => {
    expect(toFieldLocalisation('all', localisedFields(undefined, owners), owners)).toBeUndefined()
    expect(toFieldLocalisation('none', new Set(), owners)).toBe('none')
  })

  it('keeps the checklist when the default changes', () => {
    const on = new Set(['content/hero.title'])
    expect(toFieldLocalisation('all', on, owners)).toEqual({
      default: 'all',
      except: ['content/hero.subtitle', 'content/product', 'partials/seo'],
    })
  })
})

describe('groups and labels', () => {
  it('splits content types from partials', () => {
    expect(groupOwners(owners)).toEqual({
      contentTypes: ['content/hero', 'content/product'],
      partials: ['partials/seo'],
    })
    expect(ownerLabel('content/media-card')).toBe('Media card')
  })
})
