/**
 * Audience-based Content — personalisation, resolved before render (ADR-0029).
 *
 * The audience counterpart of Locale-based Content (see ./locale-content): a
 * wrapper holding default content plus per-audience overrides, replaced by
 * whichever set applies before anything renders. Splicing, nesting and
 * `collectSkus` all go through ./variant-content, shared with the locale
 * wrapper.
 *
 * A visitor can belong to several audiences, so an override applies when any
 * of its audience keys is one of the visitor's. The first override that applies
 * wins, so their order is priority; with none, or no audiences at all, the
 * default content applies. An override with no content is a deliberate "hide
 * this from these audiences", not an error.
 *
 * Keys are compared case-insensitively: commercetools customer-group keys can
 * be upper case (`VIP`), while the visitor's keys arrive lowercased
 * (`parseAudiences`).
 */

/** The Audience-based Content type's schema URI (its `_meta.schema`). */
export const AUDIENCE_CONTENT_SCHEMA = 'https://quadratic.amplience.com/v2/content/audience-content'

/** An Audience-based Content node as delivery returns it, every field optional. */
export type AudienceContentNode = {
  readonly _meta: { readonly schema: string }
  readonly defaultContent?: unknown
  readonly audienceOverrides?: unknown
}

type AudienceOverride = { readonly audiences?: unknown; readonly content?: unknown }

/** Whether `node` is an Audience-based Content wrapper, read off its `_meta.schema`. */
export const isAudienceContent = (node: unknown): node is AudienceContentNode =>
  typeof node === 'object' &&
  node !== null &&
  !Array.isArray(node) &&
  (node as { _meta?: { schema?: unknown } })._meta?.schema === AUDIENCE_CONTENT_SCHEMA

/** Delivery omits an empty array field entirely, so absent and empty are the same. */
const asNodes = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

const appliesTo = (
  override: AudienceOverride | null | undefined,
  audiences: readonly string[],
): boolean =>
  Array.isArray(override?.audiences) &&
  override.audiences.some((key) => typeof key === 'string' && audiences.includes(key.toLowerCase()))

/**
 * The blocks one wrapper stands for, for a visitor in `audiences`: the first
 * applicable override's content, else the default content.
 *
 * Returns the wrapper's own array, unresolved — a selected block may itself be a
 * wrapper. `resolveVariantContent` flattens those too.
 */
export const selectAudienceContent = (
  node: AudienceContentNode,
  audiences: readonly string[] | undefined,
): readonly unknown[] => {
  if (audiences !== undefined && audiences.length > 0 && Array.isArray(node.audienceOverrides)) {
    const match = (node.audienceOverrides as readonly (AudienceOverride | null)[]).find(
      (override) => appliesTo(override, audiences),
    )
    if (match != null) return asNodes(match.content)
  }
  return asNodes(node.defaultContent)
}

/**
 * Whether anything in `tree` varies by audience — an Audience-based Content
 * wrapper or an item with an audience visibility rule.
 */
export const variesByAudience = (tree: unknown): boolean => {
  const seen = new WeakSet<object>()
  const visit = (node: unknown): boolean => {
    if (node === null || typeof node !== 'object' || seen.has(node)) return false
    seen.add(node)
    return (
      isAudienceContent(node) || 'audienceVisibility' in node || Object.values(node).some(visit)
    )
  }
  return visit(tree)
}
