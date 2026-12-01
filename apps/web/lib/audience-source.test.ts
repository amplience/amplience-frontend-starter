import { describe, expect, it } from 'vitest'

import type { ContentClient } from '@amplience/frontend-starter-content'

import {
  audiencesFromCustomerGroups,
  listAudiences,
  resolveAudienceSourceName,
} from './audience-source'

describe('resolveAudienceSourceName', () => {
  it('defaults to the CMS list when unset or blank', () => {
    expect(resolveAudienceSourceName(undefined)).toBe('cms')
    expect(resolveAudienceSourceName('  ')).toBe('cms')
  })

  it('accepts cms and commercetools, in any case', () => {
    expect(resolveAudienceSourceName(' CMS ')).toBe('cms')
    expect(resolveAudienceSourceName('CommerceTools')).toBe('commercetools')
  })

  it('throws on anything else rather than falling back', () => {
    expect(() => resolveAudienceSourceName('segment')).toThrow(/not a known audience source/)
  })
})

describe('audiencesFromCustomerGroups', () => {
  it('lowercases keys, keeping commercetools key characters such as underscores', () => {
    expect(
      audiencesFromCustomerGroups([
        { key: 'VIP', name: 'VIP customers' },
        { key: 'Northeast_Region', name: 'Northeast Region' },
        { key: 'non-members', name: 'Non-members' },
      ]),
    ).toEqual([
      { key: 'vip', name: 'VIP customers' },
      { key: 'northeast_region', name: 'Northeast Region' },
      { key: 'non-members', name: 'Non-members' },
    ])
  })
})

describe('listAudiences — cms', () => {
  const clientReturning = (getByKey: () => Promise<unknown>) =>
    ({ getByKey }) as unknown as ContentClient

  it("reads the site's Audiences item", async () => {
    const audiences = [{ key: 'vip', name: 'VIP customers' }]
    const client = clientReturning(() => Promise.resolve({ audiences }))
    expect(await listAudiences(client, 'acme')).toEqual(audiences)
  })

  it('is empty when the item is missing', async () => {
    const client = clientReturning(() => Promise.reject(new Error('not found')))
    expect(await listAudiences(client, 'acme')).toEqual([])
  })
})
