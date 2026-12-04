// Tests for putting fetched hierarchy trees back into the visualised model.
// Pure — synthetic nodes only.

import { describe, expect, it } from 'vitest'

import { HIERARCHY_MENU_SCHEMA } from '@amplience/frontend-starter-components/registry'

import { findHierarchyMenus, withHierarchyMenus } from './hierarchy-menus'

const menu = (id: string, key?: string) => ({
  _meta: {
    schema: HIERARCHY_MENU_SCHEMA,
    deliveryId: id,
    ...(key !== undefined && { deliveryKeys: { values: [{ value: key }] } }),
  },
})
const row = (...items: unknown[]) => ({ _meta: { schema: 'test/row' }, items })

describe('findHierarchyMenus', () => {
  it('finds menus at any depth, by delivery ID and key', () => {
    const tree = { rows: [row(menu('m1', 'site/nav')), row(menu('m2', 'site/footer-nav'))] }
    expect(findHierarchyMenus(tree)).toEqual([
      ['m1', 'site/nav'],
      ['m2', 'site/footer-nav'],
    ])
  })

  it('skips a menu with no delivery key', () => {
    expect(findHierarchyMenus(row(menu('m1')))).toEqual([])
  })
})

describe('withHierarchyMenus', () => {
  const items = [{ _meta: { schema: 'test/item' }, label: 'About' }]

  it('gives each menu the items fetched for its delivery ID', () => {
    const model = row(menu('m1'), menu('m2'))
    const out = withHierarchyMenus(model, new Map([['m1', items]]))
    expect(out.items[0]).toEqual({ ...menu('m1'), items })
    expect(out.items[1]).toEqual(menu('m2'))
  })

  it('returns the model untouched when there is nothing to add', () => {
    const model = row(menu('m1'))
    expect(withHierarchyMenus(model, new Map())).toBe(model)
  })
})
