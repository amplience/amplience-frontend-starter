/**
 * Shared contracts for the renderer and component registry.
 *
 * These are the type-level surfaces locked in by ADR-0009 (component
 * contract) and ADR-0010 (renderer pattern):
 *
 *  - `ComponentRegistryEntry<TSchema, TProps>` — a component plus its
 *    schema→props adapter, generic over both interfaces.
 *  - `Registry` — the Map a deployment composes and passes to
 *    `renderContent`. Argument-passing per ADR-0010 Axis 1B.
 *  - `RendererFailure` — the three loud-failure classes the dispatcher
 *    emits when dispatch cannot complete.
 *
 * This package is types-only: nothing here survives compilation.
 */

import type { ComponentType } from 'react'

/**
 * A schema URI as it appears in content `_meta.schema` — the dispatch key.
 * Per ADR-0010 §3 there is no aliasing or transformation: the URI in the
 * content is the URI in the registry.
 */
export type SchemaURI = string

/**
 * How urgently a block's media should load, graded by position (ADR-0021).
 *
 *  - `'lcp'`   — the page's likely Largest Contentful Paint element. Loads
 *                eagerly, with a head preload hint and `fetchpriority="high"`.
 *                At most one node per page carries this.
 *  - `'eager'` — above the fold, but not the LCP candidate. Loads eagerly so
 *                the browser doesn't discover it late, without a preload that
 *                would compete with the LCP for early bandwidth.
 *  - `'lazy'`  — below the fold. next/image's default deferred loading.
 *
 * The tiers are renderer-supplied and never authored: which of them is right
 * for a given block depends on the visitor's viewport, so there is no value an
 * author could set that would be correct for all of them.
 *
 * `mediaLoadingProps` in `@amplience/frontend-starter-components` is the single place
 * a tier becomes next/image props — components pass the tier along rather than
 * constructing `priority`, `loading` or `fetchPriority` themselves, which is
 * what keeps the combinations next/image rejects unrepresentable.
 */
export type MediaLoadPriority = 'lcp' | 'eager' | 'lazy'

/**
 * Per-node rendering context, threaded through recursion by the dispatcher.
 *
 * `bare` — true when the node renders inside a layout container (ColumnsBlock,
 * GridBlock) that already provides section/Container semantics. Adapters for
 * blocks with a `bare` prop read this to avoid double-wrapping.
 *
 * `loadPriority` — how urgently media in this node should load, graded by
 * how near the page's leading edge the node sits (ADR-0021). Set on the
 * render entry and demoted by position as the dispatcher recurses. Adapters
 * for blocks that render images read it and hand it to `mediaLoadingProps`,
 * which is the only thing that turns a tier into next/image props.
 */
export type RenderContext = {
  readonly bare?: boolean
  readonly loadPriority?: MediaLoadPriority
  /**
   * URL prefix for the active locale (ADR-0015) — `''` for the default
   * (unprefixed) locale, `/fr-fr` otherwise. Threaded through the whole tree
   * so the `Link` atom can keep internal navigation inside the current locale
   * without every component re-deriving it. Set once at the render entry;
   * the dispatcher forwards it to every child context.
   */
  readonly localeBasePath?: string
  /**
   * BCP 47 code for the active locale (`en-GB`), for components that format
   * values rather than link — `Price` above all. Distinct from
   * `localeBasePath` (a URL prefix) and from Amplience's delivery preference
   * list (`en-GB,*`); see `Locale` in apps/web, which keeps the three apart.
   *
   * Without it `Intl` falls back to each runtime's own default, which differs
   * between the server and the browser and surfaces as a hydration mismatch.
   */
  readonly locale?: string
  /**
   * The visitor's audience keys (ADR-0029), e.g. `['vip']` — what
   * Audience-based Content selects its variant by. Absent or empty means no
   * audience, so every wrapper shows its default content. Whole-tree, like
   * `locale`.
   */
  readonly audiences?: readonly string[]
  /**
   * next/image `sizes` description of the width a child occupies within its
   * parent's layout, expressed as a fraction of the viewport (e.g.
   * `(min-width: 992px) 33.34vw, 100vw`). Layout containers that know their
   * column geometry (GridBlock, ColumnsBlock) set this for their direct
   * children so media inside a child can size its srcset to the real slot
   * instead of next/image's 100vw default.
   *
   * It describes the *slot*, not the image: a child that renders an image
   * narrower than its slot (e.g. MediaCard's `beside` layout) scales this
   * down further before handing it to next/image. Unlike `localeBasePath`
   * it is not forwarded past the immediate children — each container sets it
   * afresh from its own geometry, and it simply falls away under a container
   * that declares none.
   */
  readonly slotSizes?: string
  /**
   * Products resolved before render, keyed by SKU — and by product id, for a
   * source that has one (ADR-0027). Values, not a source: adapters stay
   * synchronous because the fetching already happened.
   */
  readonly products?: ReadonlyMap<string, ResolvedProduct>
  /**
   * Page and product link targets resolved before render, keyed `page:<id>` or
   * `product:<sku>`, as site paths. The dispatcher reads it to turn link fields
   * into hrefs; like `products`, values rather than a fetcher.
   */
  readonly links?: ReadonlyMap<string, string>
  /**
   * The deployment's product source (`PRODUCT_SOURCE`: `cms`, `commercetools`).
   * Content that holds a product list per source — the multi-PIM carousel —
   * reads the one for this site. Whole-tree, like `locale`.
   */
  readonly productSource?: string
}

/**
 * One registry entry — the unit a deployment composes into its `Registry`.
 *
 * `TSchema` is the content shape this entry dispatches (a delivery body for
 * one schema URI); `TProps` is the component's prop contract. The adapter
 * between them lives here, at the renderer edge, so components stay free of
 * CMS envelope concerns (ADR-0009).
 */
export type ComponentRegistryEntry<TSchema = unknown, TProps = unknown> = {
  /** The React component this schema URI dispatches to. */
  readonly component: ComponentType<TProps>

  /**
   * Maps the content body to the component's props. Optional — when omitted
   * the dispatcher passes the content through as-is (identity adapter,
   * ADR-0010 §4). Receives the active `RenderContext` so nested blocks can
   * pick up layout cues (e.g. `bare`).
   */
  readonly propsFromSchema?: (schema: TSchema, ctx: RenderContext) => TProps

  /**
   * Optional renderer-edge validator (ADR-0009 §10). When present, the
   * dispatcher calls it before the adapter; a `false` return surfaces a
   * `PropsValidationFailure` card in place of the component.
   */
  readonly validate?: (schema: unknown) => schema is TSchema

  /**
   * For container entries (ContentPage, Slot, ColumnsBlock, GridBlock): returns the
   * child content nodes nested under this node. The dispatcher renders them
   * recursively and passes the result to `component` as `children`. Leaf
   * entries omit this.
   */
  readonly getChildren?: (schema: TSchema) => readonly unknown[]

  /**
   * The `RenderContext` applied to children rendered via `getChildren`.
   * Layout containers set `{ bare: true }` so nested blocks drop their own
   * section wrappers.
   */
  readonly childContext?: RenderContext

  /**
   * True when this entry's component renders media of its own *and* has
   * children — a template with a cover image above its body slots. The
   * dispatcher then demotes `loadPriority` by one step before forwarding it, so
   * this node's own image keeps the tier it was given while its children start
   * a step below it. That is what keeps "at most one `'lcp'` per page" true for
   * a node that is both a container and a media consumer (ADR-0021).
   *
   * Structural containers (ContentPage, Slot, GridBlock, ColumnsBlock) leave this
   * unset: they render no media of their own, so spending a step there would
   * starve the page's first real block of the tier meant for it.
   */
  readonly consumesLoadPriority?: boolean

  /**
   * Per-instance child context derived from this node's own content — merged
   * over the static `childContext` before children render. Use when the cue
   * depends on the node's props rather than being constant: e.g. GridBlock
   * computes `slotSizes` from its column counts, which `childContext` (a fixed
   * value) cannot express. Runs inside the dispatcher's adapter try/catch, so
   * a throw surfaces the standard failure card.
   */
  readonly childContextFromSchema?: (schema: TSchema, ctx: RenderContext) => RenderContext

  /**
   * SKUs this node's content references (ADR-0027). The pre-pass collects them
   * across the tree and resolves them in one call before rendering; the result
   * arrives as `ctx.products`. Pure and synchronous — it returns strings, so it
   * needs no knowledge of any source beyond `ctx.productSource`'s name.
   */
  readonly referencedSkus?: (schema: TSchema, ctx: RenderContext) => readonly string[]
}

/**
 * A registry entry with its generics erased — what registry *composition*
 * and the dispatcher's lookup see. The `any`s here are intentional and
 * contained (ADR-0010 §2): each entry's generic preserves type safety at
 * registration; the composed Map necessarily widens because entries for
 * different schemas have different shapes.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyComponentRegistryEntry = ComponentRegistryEntry<any, any>

/** The registry a deployment passes to `renderContent`. */
export type Registry = ReadonlyMap<SchemaURI, AnyComponentRegistryEntry>

// ---------------------------------------------------------------------------
// Loud-failure classes (ADR-0010 §6)
// ---------------------------------------------------------------------------

/**
 * The content references a schema URI not present in the registry — most
 * likely a content-modelling bug, or an unresolved content-link stub when
 * the tree was fetched without `depth: 'all'`.
 */
export type SchemaUnknownFailure = {
  readonly failureClass: 'SchemaUnknown'
  readonly schemaUri: SchemaURI
  readonly registeredSchemas: readonly SchemaURI[]
  /** Extra context for special cases, e.g. an unresolved content-link. */
  readonly hint?: string
}

/**
 * The schema URI is in the registry but the entry has no `component` —
 * a registration-time bug; rare.
 */
export type ComponentUnregisteredFailure = {
  readonly failureClass: 'ComponentUnregistered'
  readonly schemaUri: SchemaURI
}

/**
 * The entry's `validate` predicate returned false, or `propsFromSchema` /
 * `getChildren` threw while adapting the content.
 */
export type PropsValidationFailure = {
  readonly failureClass: 'PropsValidationFailure'
  readonly schemaUri: SchemaURI
  readonly reason: 'validate-returned-false' | 'adapter-threw'
  readonly error?: unknown
}

/** Union of everything the dispatcher can emit when dispatch fails. */
export type RendererFailure =
  SchemaUnknownFailure | ComponentUnregisteredFailure | PropsValidationFailure

// ---------------------------------------------------------------------------
// Amplience media types (QL-65)
// ---------------------------------------------------------------------------

/**
 * Resolved Amplience image-link — the raw reference returned by DC delivery
 * for an image-link field.
 * Mirrors http://bigcontent.io/cms/schema/v1/core#/definitions/image-link
 */
export type AmplienceImageLink = {
  readonly name: string
  readonly endpoint: string
  readonly defaultHost: string
  readonly id?: string
}

/**
 * The delivery shape of a field using the image-poi extension.
 * The extension bakes all DI transform params into `query` at authoring time,
 * and writes the asset's dimensions alongside them, so the payload is fully
 * self-describing — renderers never fetch the DI metadata endpoint.
 * The renderer only needs image (for base URL), query (for transforms), and
 * width/height/aspectRatio (for CSS box sizing — all describing the
 * DELIVERED image, crop applied when one is drawn).
 * `poi` is the exception: DI only honours it when a request fixes both
 * width and height, so the renderer also maps it to CSS `object-position`
 * for object-fit: cover boxes. Other fields the extension stores (crop
 * coordinates, rot, hue, aspectLock, etc.) are already encoded into `query`
 * or reflected in the delivered dimensions, and do not need to be read.
 */
export type TransformedImageField = {
  readonly image: AmplienceImageLink
  /** Pre-baked DI query string — everything except `w=`. E.g. "?sm=aspect&aspect=16:9" */
  readonly query?: string
  /** DELIVERED image width in px (crop applied when drawn), written by the extension at authoring time. */
  readonly width?: number
  /** DELIVERED image height in px (crop applied when drawn), written by the extension at authoring time. */
  readonly height?: number
  /**
   * The DELIVERED image's aspect ratio as a decimal (e.g. 1.7264), written
   * by the extension at authoring time — always consistent with `width` /
   * `height` above. Preferred sizing source for renderers. Optional: content
   * authored before the extension change carries none of the dimension
   * fields.
   */
  readonly aspectRatio?: number
  /** Point of interest as 0–1 fractions of the image; `{ x: -1, y: -1 }` when unset. */
  readonly poi?: { readonly x: number; readonly y: number }
}

/**
 * ManualImage mode — a direct URL with intrinsic dimensions entered by the author.
 * Maps to the <ManualImage> molecule.
 */
export type ManualImageData = {
  readonly mediaType: 'ManualImage'
  readonly image: {
    readonly src: string
    readonly alt: string
    readonly width: number
    readonly height: number
    /** Optional CSS aspect-ratio override e.g. "16 / 9" (CSS slash format). */
    readonly aspectRatio?: string
  }
}

/**
 * DynamicImage mode — a DAM asset picked via the image-poi extension.
 * Maps to the <DynamicImage> molecule.
 *
 * `image` is the full image-poi field delivered by DC: base image-link plus
 * pre-baked DI transforms (crop, POI, smart scaling) in `query`, and the
 * DELIVERED image's dimensions/ratio written by the extension.
 * The renderer appends fmt=webp&w={width} via the DI loader for responsive srcset.
 */
export type DynamicImageData = {
  readonly mediaType: 'DynamicImage'
  /** Full image-poi field — base image-link plus pre-baked DI transforms. */
  readonly image: TransformedImageField
  /** Alt text pre-populated from DAM by automatic-alt-text extension, author-overridable */
  readonly imageAltText?: string
}

/** Image-only media (`partials/media`): logos, social images, the hero mobile override. */
export type ContentImageData = ManualImageData | DynamicImageData

/** Mirrors http://bigcontent.io/cms/schema/v1/core#/definitions/video-link */
export type AmplienceVideoLink = {
  readonly name: string
  readonly endpoint: string
  readonly defaultHost: string
  readonly id?: string
  readonly mimeType?: string
}

/** Authorable video frame shapes, as stored in content ("16:9"). */
export type VideoAspectRatio = '16:9' | '9:16' | '4:3' | '1:1' | '21:9'

/**
 * `'player'`: controls and sound, loads on play. `'ambient'`: muted decorative loop.
 * Heroes, overlay cards and links force ambient (ADR-0025).
 */
export type VideoPlayback = 'player' | 'ambient'

type VideoCommon = {
  /** Accessible name. */
  readonly title?: string
  /** Frame shape. Defaults to 16:9. */
  readonly aspectRatio?: VideoAspectRatio
  /** Defaults to `'player'`. */
  readonly playback?: VideoPlayback
}

/** DynamicVideo mode — a DAM video. Maps to <DynamicVideo>. */
export type DynamicVideoData = VideoCommon & {
  readonly mediaType: 'DynamicVideo'
  readonly video: AmplienceVideoLink
  /** Optional poster; defaults to the video's own thumbnail. */
  readonly poster?: AmplienceImageLink
}

/** ExternalVideo mode — YouTube, Vimeo or `.mp4` URL. Maps to <ExternalVideo>. */
export type ExternalVideoData = VideoCommon & {
  readonly mediaType: 'ExternalVideo'
  readonly url: string
  readonly title: string
  /** Defaults to the YouTube thumbnail, where there is one. */
  readonly posterUrl?: string
}

/** The video media modes. */
export type ContentVideoData = DynamicVideoData | ExternalVideoData

/** All media modes (`partials/rich-media`), discriminated by mediaType. */
export type ContentMediaData = ContentImageData | ContentVideoData

/** Editorial lifecycle of a product, as the card and rail render it. */
export type ResolvedProductStatus = 'active' | 'coming-soon' | 'discontinued'

/**
 * A product as components render it — the presentational subset of the port's
 * normalised `Product` (ADR-0018), defined here so `packages/components` can
 * use it without importing `packages/content` (ADR-0027 §6). `apps/web` maps
 * `Product` onto this at the composition boundary.
 */
export type ResolvedProduct = {
  readonly sku: string
  /** The source's own product id, when it has one — see the port's `Product.id`. */
  readonly id?: string
  /** Its variants' SKUs, which content may reference — see `Product.variantSkus`. */
  readonly variantSkus?: readonly string[]
  readonly slug: string
  readonly name: string
  readonly href: string
  /** `compareAtAmount` is the "was" price, present only when reduced. */
  readonly price?: {
    readonly amount: number
    readonly currencyCode: string
    readonly compareAtAmount?: number
  }
  readonly media?: ContentMediaData
  readonly brand?: string
  readonly shortDescription?: string
  readonly status?: ResolvedProductStatus
}
