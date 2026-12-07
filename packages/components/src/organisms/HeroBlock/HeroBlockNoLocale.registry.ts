import type { ComponentRegistryEntry } from '@amplience/frontend-starter-types'

import { HeroBlock, type HeroBlockProps } from './HeroBlock'
import { validateHeroBlockSchema, type HeroBlockSchema } from './HeroBlock.registry'

/**
 * Schema URI for the no-locale Hero Block variant.
 *
 * `preTitle`/`title`/`subtitle`/`description` are plain strings instead of
 * localized-string fields — that only changes content authoring, not the
 * delivery shape, so this variant renders with the same `<HeroBlock>`
 * component, schema type and validator as heroBlockRegistryEntry.
 */
export const HERO_BLOCK_NOLOCALE_SCHEMA = 'https://quadratic.amplience.com/v2/content/hero_nolocale'

/**
 * Registry entry for the no-locale hero schema. Structurally identical to
 * heroBlockRegistryEntry; the schema URI is the only difference that matters
 * for dispatch.
 */
export const heroBlockNoLocaleRegistryEntry: ComponentRegistryEntry<
  HeroBlockSchema,
  HeroBlockProps
> = {
  component: HeroBlock,
  propsFromSchema: ({ _meta: _envelope, ...props }, ctx) => ({
    ...props,
    loadPriority: ctx.loadPriority ?? 'lazy',
    bare: ctx.bare ?? false,
    localeBasePath: ctx.localeBasePath ?? '',
  }),
  validate: validateHeroBlockSchema,
}
