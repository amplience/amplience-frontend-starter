import { describe, expect, it } from 'vitest'

import { audienceList, isAudienceKey, parseAudiences } from './audiences'

describe('isAudienceKey', () => {
  it('accepts lowercased commercetools-style keys', () => {
    expect(isAudienceKey('vip')).toBe(true)
    expect(isAudienceKey('new-customer')).toBe(true)
    expect(isAudienceKey('northeast_region')).toBe(true)
  })

  it('rejects anything else, including keys not yet lowercased', () => {
    for (const value of ['', 'VIP', 'new customer', 'vip;', 'a'.repeat(65)]) {
      expect(isAudienceKey(value)).toBe(false)
    }
  })
})

describe('parseAudiences', () => {
  it('is empty for an absent or empty value', () => {
    expect(parseAudiences(undefined)).toEqual([])
    expect(parseAudiences(null)).toEqual([])
    expect(parseAudiences('')).toEqual([])
  })

  it('splits, trims, lowercases and de-duplicates', () => {
    expect(parseAudiences(' VIP , new-customer,vip,Northeast_Region')).toEqual([
      'vip',
      'new-customer',
      'northeast_region',
    ])
  })

  it('drops values that are not keys', () => {
    expect(parseAudiences('vip,<script>,,new customer')).toEqual(['vip'])
  })

  it('caps how many it keeps', () => {
    const many = Array.from({ length: 20 }, (_, i) => `a${i}`).join(',')
    expect(parseAudiences(many)).toHaveLength(10)
  })
})

describe('audienceList', () => {
  it('reads the entries of an Audiences item', () => {
    const item = {
      audiences: [
        { key: 'vip', name: 'VIP customers' },
        { key: 'new-customer', name: 'New customers' },
      ],
    }
    expect(audienceList(item)).toEqual(item.audiences)
  })

  it('lowercases keys', () => {
    expect(audienceList({ audiences: [{ key: 'VIP', name: 'VIP' }] })).toEqual([
      { key: 'vip', name: 'VIP' },
    ])
  })

  it('skips half-authored entries and tolerates any shape', () => {
    expect(
      audienceList({
        audiences: [{ key: 'vip' }, { name: 'x' }, { key: 'Bad Key', name: 'x' }, null],
      }),
    ).toEqual([])
    expect(audienceList(undefined)).toEqual([])
    expect(audienceList({ audiences: 'nope' })).toEqual([])
  })
})
