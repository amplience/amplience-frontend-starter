/**
 * Variant wrappers — Locale-based and Audience-based Content — resolved by
 * splicing, before anything renders (ADR-0029).
 *
 * A wrapper is replaced in its parent's array by the blocks it selects, so:
 *
 *   - sibling position is right — the first selected block is the page's LCP
 *     candidate exactly as if it had been authored there (ADR-0021's ladder is
 *     positional, and a wrapper that stayed in the tree would take an index);
 *   - the wrappers need no registry entry and no DOM;
 *   - `collectSkus` can apply the same selection, so a product rail inside a
 *     variant that loses never has its SKUs fetched (ADR-0027).
 *
 * Both wrappers resolve in one pass, so either can nest inside the other.
 * Items whose locale or audience visibility rules exclude the visitor are
 * dropped in the same pass (./visibility). Pure and synchronous: the selection
 * is just the render's `locale` and `audiences`.
 */

import type { RenderContext } from '@amplience/frontend-starter-types'

import {
  isAudienceContent,
  selectAudienceContent,
  type AudienceContentNode,
} from './audience-content'
import { isLocaleContent, selectLocaleContent, type LocaleContentNode } from './locale-content'
import { isVisible } from './visibility'

/** What a wrapper selects by — the render's whole-tree locale and audiences. */
export type VariantSelection = Pick<RenderContext, 'locale' | 'audiences'>

/** Whether `node` is a Locale-based or Audience-based Content wrapper. */
export const isVariantContent = (node: unknown): node is LocaleContentNode | AudienceContentNode =>
  isLocaleContent(node) || isAudienceContent(node)

/** The blocks one wrapper stands for under `selection`, unresolved. */
export const selectVariantContent = (
  node: LocaleContentNode | AudienceContentNode,
  selection: VariantSelection,
): readonly unknown[] =>
  isLocaleContent(node)
    ? selectLocaleContent(node, selection.locale)
    : selectAudienceContent(node, selection.audiences)

/**
 * Replace every wrapper in `nodes` with the blocks it selects, recursively, so a
 * wrapper nested in a wrapper's content resolves too, and drop every item the
 * visitor isn't allowed to see.
 *
 * Returns `nodes` itself when there is nothing to change, so the common case —
 * every array on every page — costs one scan and allocates nothing.
 */
export const resolveVariantContent = (
  nodes: readonly unknown[],
  selection: VariantSelection,
): readonly unknown[] => {
  if (!nodes.some((node) => isVariantContent(node) || !isVisible(node, selection))) return nodes
  return nodes.flatMap((node) => {
    if (isVariantContent(node)) {
      return resolveVariantContent(selectVariantContent(node, selection), selection)
    }
    return isVisible(node, selection) ? [node] : []
  })
}
