/**
 * Collect the SKUs a content tree references (ADR-0027).
 *
 * Pure and synchronous: it knows nothing about `ProductSource`. The caller
 * resolves what this returns and hands the result back as `ctx.products`.
 *
 * Traversal mirrors the dispatcher's — same array handling, same `_meta.schema`
 * lookup, same `getChildren` — so a rail nested in a slot in a page is found
 * without a second notion of what "the tree" is.
 *
 * That includes Locale- and Audience-based Content: `ctx.locale` and
 * `ctx.audiences` select the same variant the dispatcher will render, so a rail
 * inside an override that loses is never collected, and one inside the variant
 * that wins is. Without them SKUs would be fetched for every variant and only
 * one rendered. Each must be the one the render will use; omitted, the default
 * content is what is collected, matching a render without it. `productSource`
 * likewise must be the render's `ctx.productSource`.
 */

import type { Registry, RenderContext } from '@amplience/frontend-starter-types'

import { isVariantContent, resolveVariantContent, selectVariantContent } from './variant-content'

/** What the collector reads from the render's context. */
export type CollectSkusContext = Pick<RenderContext, 'locale' | 'audiences' | 'productSource'>

/** Unique SKUs referenced anywhere in `content`, in first-seen order. */
export function collectSkus(
  content: unknown,
  registry: Registry,
  ctx: CollectSkusContext = {},
): readonly string[] {
  const found = new Set<string>()
  // A content tree can be self-referential through a mis-authored link; track
  // visited nodes so traversal terminates.
  const seen = new WeakSet<object>()

  const walk = (node: unknown): void => {
    if (node == null || typeof node !== 'object') return
    if (seen.has(node)) return
    seen.add(node)

    if (Array.isArray(node)) {
      for (const child of resolveVariantContent(node, ctx)) walk(child)
      return
    }

    if (isVariantContent(node)) {
      walk(selectVariantContent(node, ctx))
      return
    }

    const schemaUri = (node as { _meta?: { schema?: unknown } })._meta?.schema
    if (typeof schemaUri !== 'string') return

    const entry = registry.get(schemaUri)
    if (entry === undefined) return

    const referencedSkus = entry.referencedSkus as
      ((schema: unknown, ctx: RenderContext) => readonly string[]) | undefined
    if (referencedSkus !== undefined) {
      for (const sku of referencedSkus(node, ctx)) {
        if (typeof sku === 'string' && sku.length > 0) found.add(sku)
      }
    }

    const getChildren = entry.getChildren as ((schema: unknown) => readonly unknown[]) | undefined
    if (getChildren !== undefined) walk(getChildren(node))
  }

  walk(content)
  return [...found]
}
