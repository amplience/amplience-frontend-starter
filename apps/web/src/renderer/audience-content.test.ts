// Tests for Audience-based Content selection (ADR-0029). Pure and synchronous,
// so they need no registry or renderer — synthetic nodes only.

import { describe, expect, it } from 'vitest'

import {
  AUDIENCE_CONTENT_SCHEMA,
  isAudienceContent,
  selectAudienceContent,
  variesByAudience,
} from './audience-content'

const block = (name: string) => ({ _meta: { schema: 'test/block' }, name })
const wrapper = (
  defaultContent: unknown,
  audienceOverrides?: unknown,
): Parameters<typeof selectAudienceContent>[0] => ({
  _meta: { schema: AUDIENCE_CONTENT_SCHEMA },
  ...(defaultContent !== undefined && { defaultContent }),
  ...(audienceOverrides !== undefined && { audienceOverrides }),
})
const override = (audiences: unknown, content?: unknown) => ({
  audiences,
  ...(content !== undefined && { content }),
})

const DEFAULT = [block('default')]
const VIP = [block('vip')]
const NEW = [block('new')]

describe('isAudienceContent', () => {
  it('recognises the wrapper by its schema URI', () => {
    expect(isAudienceContent(wrapper(DEFAULT))).toBe(true)
  })

  it('rejects other blocks, arrays and non-objects', () => {
    expect(isAudienceContent(block('x'))).toBe(false)
    expect(isAudienceContent([wrapper(DEFAULT)])).toBe(false)
    expect(isAudienceContent(null)).toBe(false)
    expect(isAudienceContent({})).toBe(false)
  })
})

describe('selectAudienceContent', () => {
  const node = wrapper(DEFAULT, [
    override(['vip', 'loyalty-member'], VIP),
    override(['new-customer'], NEW),
  ])

  it('shows the default content to a visitor with no audience', () => {
    expect(selectAudienceContent(node, undefined)).toBe(DEFAULT)
    expect(selectAudienceContent(node, [])).toBe(DEFAULT)
  })

  it('shows the default content when no override applies', () => {
    expect(selectAudienceContent(node, ['returning'])).toBe(DEFAULT)
  })

  it('applies an override naming any of its audiences', () => {
    expect(selectAudienceContent(node, ['vip'])).toBe(VIP)
    expect(selectAudienceContent(node, ['loyalty-member'])).toBe(VIP)
    expect(selectAudienceContent(node, ['new-customer'])).toBe(NEW)
  })

  it('matches keys case-insensitively, as commercetools keys can be upper case', () => {
    const upper = wrapper(DEFAULT, [override(['VIP'], VIP)])
    expect(selectAudienceContent(upper, ['vip'])).toBe(VIP)
  })

  it('uses override order as priority for a visitor in several audiences', () => {
    expect(selectAudienceContent(node, ['new-customer', 'vip'])).toBe(VIP)
  })

  it('treats an override with no content as an instruction to hide', () => {
    expect(selectAudienceContent(wrapper(DEFAULT, [override(['vip'])]), ['vip'])).toEqual([])
  })

  it('treats absent default content as empty', () => {
    expect(selectAudienceContent(wrapper(undefined), ['vip'])).toEqual([])
  })

  it('tolerates malformed overrides rather than throwing', () => {
    const malformed = wrapper(DEFAULT, [
      null,
      override(undefined, VIP),
      override('vip', VIP),
      override([42], VIP),
    ])
    expect(selectAudienceContent(malformed, ['vip'])).toBe(DEFAULT)
    expect(selectAudienceContent(wrapper(DEFAULT, 'not-an-array'), ['vip'])).toBe(DEFAULT)
  })
})

describe('variesByAudience', () => {
  it('counts an item with an audience visibility rule', () => {
    const rule = { audienceVisibility: { rule: 'only', audiences: ['vip'] } }
    expect(variesByAudience({ items: [{ ...block('a'), ...rule }] })).toBe(true)
  })

  it('finds a wrapper at any depth', () => {
    expect(variesByAudience(wrapper(DEFAULT))).toBe(true)
    expect(variesByAudience({ slots: [{ content: [block('a'), wrapper(DEFAULT)] }] })).toBe(true)
  })

  it('is false for a tree without one, including a self-referencing one', () => {
    const tree: Record<string, unknown> = { content: [block('a')] }
    tree.self = tree
    expect(variesByAudience(tree)).toBe(false)
    expect(variesByAudience(null)).toBe(false)
  })
})
