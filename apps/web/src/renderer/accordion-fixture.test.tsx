import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  ACCORDION_BLOCK_SCHEMA,
  defaultRegistry,
} from '@amplience/frontend-starter-components/registry'
import { makeMockContentClient } from '@amplience/frontend-starter-content/mock'

import { renderContent } from './dispatch'

describe('Anya Finn accordion fixture', () => {
  it('resolves the home slot and renders its localized accordion', async () => {
    const client = makeMockContentClient('anyafinn')
    const page = await client.getByKey<{
      slots: { components: { _meta: { schema: string } }[] }[]
    }>('anyafinn/homepage', { depth: 'all', locale: 'fr-FR' })

    const accordion = page.slots[0]?.components.find(
      (item) => item._meta.schema === ACCORDION_BLOCK_SCHEMA,
    )
    expect(accordion).toBeDefined()

    const html = renderToStaticMarkup(
      <>{renderContent(accordion, defaultRegistry, { localeBasePath: '/fr-fr' })}</>,
    )
    expect(html).toContain('Découvrez Anya Finn')
    expect(html).toContain('Notre histoire')
    expect(html).toContain('<details')
    expect(html).toContain('href="/fr-fr/company/story"')
    expect(html).not.toContain('data-renderer-failure')
  })
})
