import { describe, expect, it } from 'vitest'

import { CommercetoolsClient, type FetchLike } from './client'
import { listCustomerGroups } from './customer-groups'

const API_URL = 'https://api.test.commercetools.com'
const AUTH_URL = 'https://auth.test.commercetools.com'

const respond = (body: unknown) => ({
  ok: true,
  status: 200,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(JSON.stringify(body)),
})

const fetch: FetchLike = (url) => {
  if (url.startsWith(AUTH_URL))
    return Promise.resolve(respond({ access_token: 't', expires_in: 3600 }))
  if (url.startsWith(`${API_URL}/demo/customer-groups`)) {
    const results = [
      { id: 'g1', key: 'vip', name: 'VIP customers' },
      { id: 'g2', name: 'No key, so not targetable' },
      { id: 'g3', key: 'new-customer', name: 'New customers' },
    ]
    return Promise.resolve(respond({ limit: 500, offset: 0, count: 3, total: 3, results }))
  }
  return Promise.reject(new Error(`unexpected request: ${url}`))
}

describe('listCustomerGroups', () => {
  it('lists every keyed customer group as key and name', async () => {
    const client = new CommercetoolsClient({
      projectKey: 'demo',
      clientId: 'id',
      clientSecret: 'secret',
      apiUrl: API_URL,
      authUrl: AUTH_URL,
      fetch,
    })
    expect(await listCustomerGroups(client)).toEqual([
      { key: 'vip', name: 'VIP customers' },
      { key: 'new-customer', name: 'New customers' },
    ])
  })
})
