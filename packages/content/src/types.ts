/**
 * Content type definitions for @amplience/frontend-starter-content.
 *
 * Two shapes live here that look similar but mean different things:
 *
 *  - `EnrichedContentItem<T>` — the on-disk fixture shape. Matches dc-cli's
 *    enriched content-item export format: a thin `{ id, label, body }` envelope
 *    where `body` is what the delivery API returns. The mock loader reads these.
 *
 *  - `ContentItem<T>` — what the `ContentClient` port returns to consumers.
 *    The body, with content-links optionally resolved depending on `depth`.
 *    Consumers (the renderer, pages, components) only see this shape.
 *
 * The split keeps "how fixtures look on disk" decoupled from "what the renderer
 * receives at runtime", and matches the dc-delivery-sdk-js return shape on the
 * consumer side so the SDK adapter (QL-43) is a drop-in.
 */

/** The schema URI Amplience uses to mark a content-link reference stub. */
export const CONTENT_LINK_SCHEMA =
  'http://bigcontent.io/cms/schema/v1/core#/definitions/content-link'

/** The Amplience content envelope `_meta`. Schema URI is the dispatch key. */
export type ContentMeta = {
  readonly schema: string
  readonly name?: string
  /**
   * The delivery UUID of this content item. Present on resolved inline items
   * (depth='all') and on direct fetches from the real SDK. Used as the React
   * key in the slot renderer so keys are stable and unique.
   */
  readonly deliveryId?: string
  readonly deliveryKeys?: {
    readonly values: readonly { readonly value: string }[]
  }
}

/**
 * A content-link reference stub — what a content-item body holds when it
 * references another content-item. The dispatcher recognises these by the
 * `_meta.schema` value and resolves them via the loader's id map when
 * `depth: 'all'` is requested.
 */
export type ContentLink = {
  readonly id: string
  readonly contentType: string
  readonly _meta: { readonly schema: typeof CONTENT_LINK_SCHEMA }
}

/**
 * The dc-cli enriched envelope — what every JSON file under `fixtures/`
 * conforms to. The `body` is the delivery shape; the envelope is purely
 * management-side metadata that round-trips with dc-cli imports.
 */
export type EnrichedContentItem<TBody = unknown> = {
  readonly id: string
  readonly label?: string
  readonly body: ContentBody<TBody>
}

/**
 * A content-item body — the delivery-shape payload. `_meta` carries the
 * schema URI (dispatch key) and optional delivery-key lookup info.
 * Everything else is type-specific content.
 */
export type ContentBody<TExtra = unknown> = TExtra & {
  readonly _meta: ContentMeta
}

/**
 * What the `ContentClient` port returns. Shape matches the delivery API
 * response — just the body, with content-links either inlined (depth: 'all')
 * or left as stubs (depth: 'root').
 */
export type ContentItem<TBody = unknown> = ContentBody<TBody>

/** Options that apply to any read. Mirrors the surface in ADR-0008. */
export type ContentRequestOptions = {
  /**
   * Resolve nested content-link references inline (`'all'`) or leave them as
   * reference stubs (`'root'`). Defaults to `'root'` to match the Amplience
   * delivery API's default.
   */
  readonly depth?: 'root' | 'all'
  /**
   * Locale to resolve field-level localization against, passed straight to
   * the delivery API. When set, localized fields collapse to the single
   * matching value before the body reaches a consumer — so the renderer and
   * components only ever see single-value fields (a localized `title` arrives
   * as a plain string, never a `{ values: [...] }` object).
   *
   * This is the per-request seam the routing-level language switcher hands
   * its resolved locale to; when omitted, the client falls back to its
   * configured deployment locale. Use a prioritised list with a wildcard
   * fallback (e.g. `'en-GB,*'`) so a field missing the requested locale still
   * resolves rather than coming back empty.
   */
  readonly locale?: string
}

/** Most keys one `getByKeys` call accepts — the Delivery API's `content/fetch` limit. */
export const MAX_KEYS_PER_FETCH = 12

/** Throws when a batch read asks for more keys than one request allows. */
export const assertFetchSize = (keys: readonly string[]): void => {
  if (keys.length > MAX_KEYS_PER_FETCH) {
    throw new Error(
      `getByKeys: ${keys.length} keys requested; one request allows ${MAX_KEYS_PER_FETCH}.`,
    )
  }
}

/** Discriminator for typed errors emitted by any ContentClient implementation. */
export type ContentClientErrorKind =
  'not-found' | 'unauthorised' | 'network' | 'malformed' | 'unknown'

/**
 * Typed error surface for ContentClient failures. The renderer's loud-failure
 * mode (ADR-0010) discriminates on `kind` to choose the right card.
 */
export class ContentClientError extends Error {
  public readonly kind: ContentClientErrorKind
  public override readonly cause?: unknown

  constructor(kind: ContentClientErrorKind, message: string, cause?: unknown) {
    super(message)
    this.name = 'ContentClientError'
    this.kind = kind
    if (cause !== undefined) this.cause = cause
  }
}

/**
 * True if `value` is a ContentClientError. Structural rather than
 * `instanceof`, so it stays reliable when more than one copy of this module
 * exists in the process (test doubles re-importing the package, or a
 * dependency tree that resolves two package instances).
 */
export const isContentClientError = (value: unknown): value is ContentClientError => {
  if (value instanceof ContentClientError) return true
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return v.name === 'ContentClientError' && typeof v.kind === 'string'
}

/** The schema URI Amplience uses to mark a field-level localized value. */
export const LOCALIZED_VALUE_SCHEMA =
  'http://bigcontent.io/cms/schema/v1/core#/definitions/localized-value'

/**
 * A field-level localized value as delivered when the request carries no
 * `locale` (or the API is asked to inline all locales): the per-locale values
 * plus the localized-value schema marker. When a `locale` *is* supplied, the
 * Delivery API collapses this to the single matching value before delivery —
 * the mock reproduces that collapse so its offline behaviour matches.
 */
export type LocalizedValue = {
  readonly values: readonly { readonly locale: string; readonly value: unknown }[]
  readonly _meta: { readonly schema: typeof LOCALIZED_VALUE_SCHEMA }
}

/** True if `value` is an unresolved field-level localized value. */
export const isLocalizedValue = (value: unknown): value is LocalizedValue => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (!Array.isArray(v.values)) return false
  const meta = v._meta
  if (typeof meta !== 'object' || meta === null) return false
  return (meta as Record<string, unknown>).schema === LOCALIZED_VALUE_SCHEMA
}

/** True if `value` is a content-link reference stub. */
export const isContentLink = (value: unknown): value is ContentLink => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string') return false
  if (typeof v.contentType !== 'string') return false
  const meta = v._meta
  if (typeof meta !== 'object' || meta === null) return false
  return (meta as Record<string, unknown>).schema === CONTENT_LINK_SCHEMA
}

// ---------------------------------------------------------------------------
// Media links (Amplience Content Hub assets)
// ---------------------------------------------------------------------------

/** The schema URI Amplience uses to mark an image media-link. */
export const IMAGE_LINK_SCHEMA = 'http://bigcontent.io/cms/schema/v1/core#/definitions/image-link'

/**
 * An Amplience image media-link — how an image field arrives in a delivery
 * body. Unlike a content-link it is not a reference to resolve: the fields
 * here are everything needed to build the asset's Dynamic Media URL (see
 * `mediaImageUrl`).
 */
export type MediaImageLink = {
  readonly _meta: { readonly schema: typeof IMAGE_LINK_SCHEMA }
  readonly id: string
  readonly name: string
  readonly endpoint: string
  readonly defaultHost: string
}

/** True if `value` is an image media-link. */
export const isMediaImageLink = (value: unknown): value is MediaImageLink => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (typeof v.name !== 'string') return false
  if (typeof v.endpoint !== 'string') return false
  if (typeof v.defaultHost !== 'string') return false
  const meta = v._meta
  if (typeof meta !== 'object' || meta === null) return false
  return (meta as Record<string, unknown>).schema === IMAGE_LINK_SCHEMA
}

/**
 * The Dynamic Media URL for an image media-link:
 * `https://{defaultHost}/i/{endpoint}/{name}`. Transformation parameters
 * (width, format, crop …) are the caller's concern — append a query string
 * where needed.
 */
export const mediaImageUrl = (link: MediaImageLink): string =>
  `https://${link.defaultHost}/i/${link.endpoint}/${encodeURIComponent(link.name)}`
