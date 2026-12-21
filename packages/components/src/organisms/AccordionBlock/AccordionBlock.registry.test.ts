import { describe, expect, it } from 'vitest'

import { defaultRegistry } from '../../registry'
import {
  ACCORDION_BLOCK_SCHEMA,
  accordionBlockRegistryEntry,
  validateAccordionBlockSchema,
} from './AccordionBlock.registry'

const schema = {
  _meta: { schema: ACCORDION_BLOCK_SCHEMA },
  items: [{ title: 'Delivery', content: 'Delivery **details**.' }],
  sectionHeader: { title: 'Help' },
  className: 'custom-accordion',
}

describe('accordionBlockRegistryEntry', () => {
  it('is registered under its schema URI and treats items as props, not child blocks', () => {
    expect(ACCORDION_BLOCK_SCHEMA).toBe(
      'https://quadratic.amplience.com/v2/content/accordion-block',
    )
    expect(defaultRegistry.get(ACCORDION_BLOCK_SCHEMA)).toBe(accordionBlockRegistryEntry)
    expect(accordionBlockRegistryEntry.getChildren).toBeUndefined()
  })

  it('strips the envelope and forwards authored props and render context', () => {
    expect(accordionBlockRegistryEntry.propsFromSchema?.(schema, {})).toEqual({
      items: schema.items,
      sectionHeader: schema.sectionHeader,
      className: schema.className,
      bare: false,
      localeBasePath: '',
    })
    expect(
      accordionBlockRegistryEntry.propsFromSchema?.(schema, {
        bare: true,
        localeBasePath: '/fr-fr',
      }),
    ).toMatchObject({ bare: true, localeBasePath: '/fr-fr' })
  })

  it('accepts resolved strings and an empty array', () => {
    expect(validateAccordionBlockSchema(schema)).toBe(true)
    expect(validateAccordionBlockSchema({ ...schema, items: [] })).toBe(true)
    expect(accordionBlockRegistryEntry.validate).toBe(validateAccordionBlockSchema)
  })

  it('rejects missing or malformed items and unresolved localized values', () => {
    const localized = { values: [{ locale: 'en-GB', value: 'Delivery' }] }
    expect(validateAccordionBlockSchema(null)).toBe(false)
    expect(validateAccordionBlockSchema({})).toBe(false)
    expect(validateAccordionBlockSchema({ items: 'invalid' })).toBe(false)
    expect(validateAccordionBlockSchema({ items: [null] })).toBe(false)
    expect(validateAccordionBlockSchema({ items: [{ title: 'Delivery' }] })).toBe(false)
    expect(validateAccordionBlockSchema({ items: [{ title: localized, content: 'Text' }] })).toBe(
      false,
    )
    expect(validateAccordionBlockSchema({ items: [{ title: 'Title', content: localized }] })).toBe(
      false,
    )
  })
})
