import type { ComponentRegistryEntry } from '@amplience/frontend-starter-types'

import { AccordionBlock, type AccordionBlockProps } from './AccordionBlock'

export const ACCORDION_BLOCK_SCHEMA = 'https://quadratic.amplience.com/v2/content/accordion-block'

/** Item fields arrive as strings after delivery-time localization. */
export type AccordionBlockSchema = Omit<AccordionBlockProps, 'bare' | 'localeBasePath'> & {
  readonly _meta: unknown
}

export const validateAccordionBlockSchema = (schema: unknown): schema is AccordionBlockSchema => {
  if (typeof schema !== 'object' || schema === null || !('items' in schema)) return false
  if (!Array.isArray(schema.items)) return false

  return schema.items.every((item: unknown) => {
    if (typeof item !== 'object' || item === null) return false
    if (!('title' in item) || !('content' in item)) return false

    return typeof item.title === 'string' && typeof item.content === 'string'
  })
}

export const accordionBlockRegistryEntry: ComponentRegistryEntry<
  AccordionBlockSchema,
  AccordionBlockProps
> = {
  component: AccordionBlock,
  propsFromSchema: ({ _meta: _envelope, ...props }, ctx) => ({
    ...props,
    bare: ctx.bare ?? false,
    localeBasePath: ctx.localeBasePath ?? '',
  }),
  validate: validateAccordionBlockSchema,
}
