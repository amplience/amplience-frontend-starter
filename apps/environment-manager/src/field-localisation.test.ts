import { describe, expect, it } from 'vitest'

import {
  addException,
  availableExceptions,
  exceptionLabel,
  exceptionsOf,
  fieldMode,
  toFieldLocalisation,
} from './field-localisation.js'

const owners = {
  'content/hero': ['title', 'subtitle'],
  'content/media': ['caption'],
  'partials/seo': ['title', 'description'],
}

describe('reading and writing the setting', () => {
  it('reads absent as "all", with no exceptions', () => {
    expect(fieldMode(undefined)).toBe('all')
    expect(fieldMode({ default: 'none', except: ['partials/seo'] })).toBe('none')
    expect(exceptionsOf('none')).toEqual([])
    expect(exceptionsOf({ default: 'none', except: ['partials/seo'] })).toEqual(['partials/seo'])
  })

  it('stays unset for "all" with no exceptions, and keeps the list when the default flips', () => {
    expect(toFieldLocalisation('all', [])).toBeUndefined()
    expect(toFieldLocalisation('none', [])).toBe('none')
    expect(toFieldLocalisation('all', ['content/hero.title'])).toEqual({
      default: 'all',
      except: ['content/hero.title'],
    })
  })
})

describe('the options', () => {
  it('offers owners and their fields, a single-field owner by name only', () => {
    expect(availableExceptions(owners, [])).toEqual([
      'content/hero',
      'content/hero.title',
      'content/hero.subtitle',
      'content/media',
      'partials/seo',
      'partials/seo.title',
      'partials/seo.description',
    ])
  })

  it('hides what is listed, and the fields of a listed owner', () => {
    expect(availableExceptions(owners, ['partials/seo', 'content/hero.title'])).toEqual([
      'content/hero',
      'content/hero.subtitle',
      'content/media',
    ])
  })

  it('lets a whole owner replace its fields', () => {
    expect(addException(['content/hero.title', 'content/media'], 'content/hero')).toEqual([
      'content/media',
      'content/hero',
    ])
    expect(exceptionLabel('content/hero.title')).toBe('hero.title')
    expect(exceptionLabel('partials/seo')).toBe('partials/seo')
  })
})
