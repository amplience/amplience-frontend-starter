'use client'

/**
 * Client boundary for the /visualization route (QL-93).
 *
 * The page server-renders the initial SDK fetch so the editor sees content
 * immediately (same behaviour as before QL-93). Once mounted, this component
 * attempts to connect to dc-visualization-sdk; if the route is embedded in
 * the Amplience content-form iframe, the SDK delivers unsaved form state via
 * form.changed() and the visualization pane re-renders on every field change
 * without requiring a save.
 *
 * Graceful fallback: if init() rejects — the route is opened standalone, in a
 * snapshot/edition context, or the SDK times out — the component keeps
 * rendering the server-fetched initialModel. Behaviour is identical to the
 * pre-QL-93 save-then-reload path; the route never breaks.
 *
 * Locale: the editor's locale picker in the visualization toolbar decides which
 * locale the SDK delivers the form model in, and the SDK can read that choice
 * but never set it. So the host picker is the source of truth: when it names a
 * locale other than the one the server rendered, the route is re-requested with
 * `?locale=` set to it, which re-fetches the page chrome and initial model in
 * that locale too. The pane's own locale selector (query mode) therefore only
 * sticks when the route is opened standalone, where there is no host picker.
 *
 * Registry choice: defaultRegistry (not the deployment registry). The
 * deployment registry's HierarchyMenuServer override is an async RSC that
 * fetches from the hierarchy API — it cannot run client-side. Instead the
 * route fetches each hierarchy menu's tree and passes its items in
 * (`hierarchyMenus`), and they're put back into the model before rendering.
 *
 * Model shape: the SDK is called with { format: 'inlined', depth: 'all' }
 * so the pushed model is fully inlined — the same shape as the VSE fetch with
 * depth: 'all'. Cross-item references that the form cannot resolve arrive as
 * content-link stubs; the renderer's existing stub path renders a failure card
 * in place (ADR-0010 §5B) rather than crashing.
 */
import { init } from 'dc-visualization-sdk'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'

import { defaultRegistry } from '@amplience/frontend-starter-components/registry'
import { resolveLocalized } from '@amplience/frontend-starter-content'
import type { ChildCategory, ContentBody } from '@amplience/frontend-starter-content'
import type {
  MediaLoadPriority,
  RenderContext,
  ResolvedProduct,
} from '@amplience/frontend-starter-types'

import { collectSkus, productMap, renderContent, withChildCategories } from '../../src/renderer'
import { fillLocaleGaps } from './fill-locale-gaps'
import { withHierarchyMenus } from './hierarchy-menus'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Props = {
  /**
   * The content model from the server fetch — JSON-serializable, passed as a
   * prop so Next.js serialises it across the server/client boundary.
   */
  initialModel: unknown
  /**
   * The `loadPriority` tier the renderer starts from (ADR-0021). A visualized
   * item is shown on its own, so it stands at the top of its own page —
   * `'lcp'`. Omitted → `'lazy'`.
   */
  loadPriority?: MediaLoadPriority
  /**
   * Products the server resolved for `initialModel` (ADR-0027). Passed as an
   * array because the RSC boundary carries plain JSON; rebuilt as a map here.
   *
   * The seed for the first paint; edits then top it up from `/api/products`,
   * so a SKU added in the content form resolves without a reload.
   */
  initialProducts?: readonly ResolvedProduct[]
  /**
   * Page and product link targets the server resolved for `initialModel`, as
   * `[key, path]` pairs. Not topped up live: a link added in the form resolves
   * on the next reload.
   */
  initialLinks?: readonly (readonly [string, string])[]
  /**
   * Child categories the server resolved for the category menu items in
   * `initialModel`, as `[category, children]` pairs — ticked or not, so ticking
   * "Show child categories" shows them live. A newly picked category resolves
   * on the next reload.
   */
  initialChildCategories?: readonly (readonly [string, readonly ChildCategory[]])[]
  /**
   * The items of each hierarchy menu in `initialModel`, fetched by the server
   * as `[deliveryId, items]` pairs. Edits to the tree show on the next reload.
   */
  hierarchyMenus?: readonly (readonly [string, readonly unknown[]])[]
  /**
   * BCP 47 code for the pane's locale (e.g. `de-DE`). Sent to `/api/products`
   * so live-resolved products carry the same prices and copy as the server's.
   */
  localeCode?: string
  /**
   * Audience keys the pane is previewing as (`?audience=`, ADR-0029), so
   * Audience-based Content shows that audience's variant. Omitted → the
   * default content.
   */
  audiences?: readonly string[]
  /**
   * The deployment's product source (`PRODUCT_SOURCE`), from the server — the
   * multi-PIM carousel shows the list for this site's source.
   */
  productSource?: string
  /**
   * Active locale URL prefix (ADR-0015) for the pane's locale, so internal
   * links in the visualized content stay inside that locale. Defaults to ''
   * (the default locale — links unprefixed).
   */
  localeBasePath?: string
  /**
   * Delivery-locale list for the pane's locale (e.g. `de-DE,*`). The server
   * fetch is already resolved to it, but the live `dc-visualization-sdk` model
   * arrives with field-level localized values *unresolved* (all locales inline)
   * — so it's collapsed here, client-side, to the single matching value before
   * the renderer sees it. Without this the live model fails the component
   * validators (a localized `title` is an object, not a string). Omitted → no
   * resolution (single-locale/default deployment).
   */
  deliveryLocale?: string
}

// ---------------------------------------------------------------------------
// WORKAROUND: empty pushes from the new Amplience UI
//
// The unified app's content form can push a body that is only
// `{ _meta: { deliveryId } }` (no schema, no fields) before the form has loaded,
// then the real model a moment later. Rendering it flashes a SchemaUnknown card,
// so it is ignored. Remove this guard once the host stops sending empty pushes.
// ---------------------------------------------------------------------------

const isEmptyHostPush = (content: unknown): boolean => {
  const meta = (content as { _meta?: { schema?: unknown } } | null | undefined)?._meta
  return meta !== undefined && typeof meta.schema !== 'string'
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function VisualizationClient({
  initialModel,
  loadPriority,
  localeBasePath = '',
  deliveryLocale,
  initialProducts,
  initialLinks,
  initialChildCategories,
  hierarchyMenus,
  localeCode,
  audiences,
  productSource,
}: Props) {
  // The model the content form last pushed (unsaved edits included), or
  // undefined until it does. Only the *live* model is state: `initialModel` is
  // the server's, and arrives fresh as a prop whenever the route re-renders (a
  // locale switch), so it is read, never copied.
  const [liveModel, setLiveModel] = useState<unknown>(undefined)
  const [, startTransition] = useTransition()
  const router = useRouter()
  // The locale picked in the host's visualization toolbar; null until the SDK
  // reports one (standalone, or the host has none selected).
  const [hostLocale, setHostLocale] = useState<string | null>(null)

  // Collapse field-level localized values to the pane's locale. The server
  // fetch is already resolved, so this is a no-op for `initialModel`; it's the
  // live SDK model (raw, all locales inline) that needs it. Safe on any shape.
  //
  // Then fill what the host nulled out: it collapses each localized field to
  // the pane's locale with no fallback, so a field authored only in another
  // locale arrives as `null`. The server model already holds the fallback
  // value (see ./fill-locale-gaps). For `initialModel` itself this is a no-op.
  const resolvedModel = useMemo(() => {
    const model = liveModel ?? initialModel
    const localized =
      deliveryLocale !== undefined ? resolveLocalized(model as ContentBody, deliveryLocale) : model
    return liveModel === undefined ? localized : fillLocaleGaps(localized, initialModel)
  }, [liveModel, deliveryLocale, initialModel])

  useEffect(() => {
    let unsubscribe: (() => void) | undefined

    init()
      .then((sdk) => {
        // form.changed delivers models in CDv2Response shape: { content: body }.
        // Extract .content so the renderer receives the same { _meta, ...fields }
        // shape as the server-side getById() fetch.
        //
        // startTransition marks the re-render as non-urgent: React coalesces
        // rapid updates (e.g. every keystroke) and skips intermediate renders
        // when a new model arrives before the previous one finishes painting.
        const unsubscribeForm = sdk.form.changed(
          ({ content }) => {
            if (isEmptyHostPush(content)) return // WORKAROUND — see isEmptyHostPush
            startTransition(() => {
              setLiveModel(content)
            })
          },
          { format: 'inlined', depth: 'all' },
        )
        const unsubscribeLocale = sdk.locale.changed(setHostLocale)
        unsubscribe = () => {
          unsubscribeForm()
          unsubscribeLocale()
        }
        // `changed` only fires on a change, so read the current pick too.
        sdk.locale.get().then(setHostLocale, () => {
          // The host has no locale to report — keep the pane's own.
        })
      })
      .catch(() => {
        // Not inside a content-form iframe — no live updates, keep initial model.
      })

    return () => {
      unsubscribe?.()
    }
  }, [])

  // Follow the host's locale picker (see the module doc). Compared
  // case-insensitively: the host speaks delivery codes (`fr-FR`), the route
  // accepts slugs (`fr-fr`). A locale the deployment doesn't serve resolves to
  // the default on the server, leaving `localeCode` unchanged — so this effect
  // doesn't re-run and can't loop.
  useEffect(() => {
    if (hostLocale === null || localeCode === undefined) return
    if (hostLocale.toLowerCase() === localeCode.toLowerCase()) return

    const url = new URL(window.location.href)
    url.searchParams.set('locale', hostLocale.toLowerCase())
    router.replace(`${url.pathname}${url.search}`)
  }, [hostLocale, localeCode, router])

  const [products, setProducts] = useState<ReadonlyMap<string, ResolvedProduct>>(() =>
    productMap(initialProducts ?? []),
  )

  // SKUs the current model references. The server resolved the initial set; an
  // edit can introduce more, and a client boundary cannot reach `ProductSource`
  // — so the route does it (ADR-0027).
  const skus = useMemo(
    () =>
      collectSkus(resolvedModel, defaultRegistry, {
        ...(localeCode !== undefined && { locale: localeCode }),
        ...(audiences !== undefined && { audiences }),
        ...(productSource !== undefined && { productSource }),
      }).join(','),
    [resolvedModel, localeCode, audiences, productSource],
  )

  useEffect(() => {
    const wanted = skus.split(',').filter(Boolean)
    const missing = wanted.filter((sku) => !products.has(sku))
    if (missing.length === 0) return

    const aborted = new AbortController()
    const query = new URLSearchParams({ skus: missing.join(',') })
    if (localeCode !== undefined) query.set('locale', localeCode)

    fetch(`/api/products?${query.toString()}`, { signal: aborted.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ products?: ResolvedProduct[] }>) : null))
      .then((body) => {
        const resolved = body?.products ?? []
        if (resolved.length === 0) return
        // Merge rather than replace: products already resolved stay put, so
        // removing a SKU never re-fetches the rest of the rail.
        setProducts((current) => new Map([...current, ...productMap(resolved)]))
      })
      .catch(() => {
        // Aborted, offline, or the route is unavailable — the rail renders with
        // whatever resolved, which is the same degradation a missing SKU gets.
      })

    return () => {
      aborted.abort()
    }
    // `products` is read but deliberately not a dependency: adding resolved
    // products would re-run this and, with nothing left missing, it would
    // simply exit — churn for no gain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skus, localeCode])

  const links = useMemo(() => new Map(initialLinks ?? []), [initialLinks])
  const withCategories = useMemo(
    () =>
      withChildCategories(
        withHierarchyMenus(resolvedModel, new Map(hierarchyMenus ?? [])),
        new Map(initialChildCategories ?? []),
      ),
    [resolvedModel, hierarchyMenus, initialChildCategories],
  )

  const ctx: RenderContext = {
    loadPriority: loadPriority ?? 'lazy',
    localeBasePath,
    products,
    links,
    ...(productSource !== undefined && { productSource }),
    ...(localeCode !== undefined && { locale: localeCode }),
    ...(audiences !== undefined && { audiences }),
  }
  return <>{renderContent(withCategories, defaultRegistry, ctx)}</>
}
