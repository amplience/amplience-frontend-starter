/**
 * Locale and audience visibility rules on an item (partials/visibility) — the
 * show-or-hide counterpart to Locale- and Audience-based Content, for places a
 * wrapper can't go, such as hierarchy menus. Applied by `resolveVariantContent`,
 * so a hidden item is dropped before render rather than rendered empty.
 *
 * Matching mirrors the wrappers: locales exactly and case-insensitively,
 * audience keys case-insensitively. Device visibility is CSS, so the component
 * owns it.
 */

import type { VariantSelection } from './variant-content'

type Rule = { readonly rule?: unknown } & Readonly<Record<string, unknown>>

/** Whether one rule lets the item show, given the visitor's active values. */
const passes = (value: unknown, listKey: string, active: readonly string[]): boolean => {
  if (typeof value !== 'object' || value === null) return true
  const { rule, [listKey]: list } = value as Rule
  if (!Array.isArray(list)) return true
  const matched = list.some((v) => typeof v === 'string' && active.includes(v.toLowerCase()))
  if (rule === 'only') return matched
  if (rule === 'hide') return !matched
  return true
}

/** Whether `node` is visible to this locale and these audiences. */
export const isVisible = (node: unknown, selection: VariantSelection): boolean => {
  if (typeof node !== 'object' || node === null) return true
  const { localeVisibility, audienceVisibility } = node as Readonly<Record<string, unknown>>
  const locale = selection.locale === undefined ? [] : [selection.locale.toLowerCase()]
  return (
    passes(localeVisibility, 'locales', locale) &&
    passes(audienceVisibility, 'audiences', selection.audiences ?? [])
  )
}
