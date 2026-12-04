/**
 * The visualization route (QL-43 follow-on; QL-92 registered the URIs).
 *
 * Amplience's content form drives this page: every content type carries a
 * `Localhost (dev)` visualization templated as
 * `/visualization?vse={{vse.domain}}&content={{content.sys.id}}`, so the
 * editor sees the item they're editing rendered through the same registry
 * the site uses. The renderer is type-agnostic (ADR-0010) — a hero, a
 * grid, a slot, or a full page all render; parity with the site comes from
 * the shared registry, not a shared URL.
 *
 * This is a dedicated route rather than `?content=` params on the public
 * catch-all (decided 2026-06-12): reading searchParams would force the
 * public route dynamic sitewide, `vse` handling stays off canonical URLs,
 * and the future dc-visualization-sdk live mode gets a home that never
 * ships in the public bundle.
 *
 * Always dynamic, always fresh: the whole point is "what does this item
 * look like *now*", so the route opts out of caching entirely. Always
 * `noindex`: visualization URLs are editor tooling, not site pages.
 *
 * The content client here is per-request and always SDK-backed — the `vse`
 * param *is* the data source (the VSE serves latest-saved versions), so
 * the deployment's own CONTENT_CLIENT setting doesn't apply. With a
 * staging host set, the SDK routes every request to `https://<vse>`; the
 * hub name is only used to build the CDN hostname that the staging
 * override replaces, so any value satisfies the SDK config when we fall
 * back to the placeholder.
 *
 * Bad input renders an explanatory card rather than a 404 — the audience
 * is an editor looking at a visualization pane, and "what's wrong and what
 * should the URL look like" beats a blank page (ADR-0010's loud-failure
 * stance applied to tooling).
 */

import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import {
  BLOG_ARTICLE_SCHEMA,
  LOCALE_SELECTOR_SCHEMA,
  PAGE_SCHEMA,
  PRODUCT_SCHEMA,
} from '@amplience/frontend-starter-components/registry'
import { isContentClientError, resolveContentConfig } from '@amplience/frontend-starter-content'
import { makeSdkContentClient } from '@amplience/frontend-starter-content/sdk'
import type { AnyComponentRegistryEntry } from '@amplience/frontend-starter-types'

import { audienceSourceName, listAudiences } from '../../lib/audience-source'
import { parseAudiences } from '../../lib/audiences'
import { addChildCategories, resolveChildCategories } from '../../lib/child-categories'
import { CUSTOM_CSS_SCHEMA, sanitizeCustomCss } from '../../lib/custom-css-schema'
import {
  canonicalLocaleSlug,
  defaultLocale,
  localeBasePath,
  localeForSlug,
} from '../../lib/locales'
import { isVseHost, VSE_SUFFIX } from '../../lib/preview'
import { productSourceName } from '../../lib/product-source'
import { registry } from '../../lib/registry'
import { resolveLinks } from '../../lib/resolve-links'
import { resolveProducts } from '../../lib/resolve-products'
import { HOMEPAGE_DELIVERY_KEY } from '../../lib/routing'
import { LocaleSelectorConfigured } from '../../src/components/LocaleSelectorConfigured'
import {
  ContentUnavailableCard,
  emitContentFailure,
  FailureCard,
  renderContent,
  uniqueProducts,
} from '../../src/renderer'
import { variesByAudience } from '../../src/renderer/audience-content'
import { AudiencePicker } from './AudiencePicker'
import { CustomCssVisualization } from './CustomCssVisualization'
import { findHierarchyMenus } from './hierarchy-menus'
import { NotSavedNotice } from './NotSavedNotice'
import { VisualizationClient } from './VisualizationClient'

export const dynamic = 'force-dynamic'

/**
 * The deployment registry, with the locale selector switched to query mode for
 * the pane: switching it updates `?locale=` (re-rendering this route in the
 * chosen locale) rather than navigating to a locale-prefixed site URL, which
 * doesn't exist here. Everything else renders as the site does.
 */
const localeSelectorQueryEntry: AnyComponentRegistryEntry = {
  component: LocaleSelectorConfigured,
  propsFromSchema: (schema) => {
    const { _meta: _envelope, ...rest } = schema as Record<string, unknown>
    return { ...rest, localeParam: 'locale' }
  },
}
const visualizationRegistry = new Map(registry)
visualizationRegistry.set(LOCALE_SELECTOR_SCHEMA, localeSelectorQueryEntry)

export const metadata: Metadata = {
  title: 'Visualization',
  robots: { index: false, follow: false },
}

const EXPECTED_TEMPLATE = '/visualization?vse={{vse.domain}}&content={{content.sys.id}}'

const DELIVERY_ID_CHARS = new Set('0123456789abcdef-')

/** Delivery IDs are UUIDs — 36 chars of hex and dashes. Set lookup, no patterns. */
const isDeliveryId = (value: string): boolean =>
  value.length === 36 && [...value.toLowerCase()].every((char) => DELIVERY_ID_CHARS.has(char))

/** The unified app's temporary id for an item that has never been saved (`draft:<nanoid>`). */
const isUnsavedDraftId = (value: string): boolean => value.startsWith('draft:')

/** Reject repeated params; return the single value or undefined. */
const single = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

type RouteProps = {
  searchParams: Promise<{
    vse?: string | string[]
    content?: string | string[]
    isThumbnail?: string | string[]
    locale?: string | string[]
    audience?: string | string[]
  }>
}

const misconfigured = (summary: string) => (
  <FailureCard
    failureClass="visualization-misconfigured"
    summary={summary}
    schemaUri={EXPECTED_TEMPLATE}
  />
)

export default async function VisualizationRoute({ searchParams }: RouteProps) {
  const params = await searchParams
  const vse = single(params.vse)
  const contentId = single(params.content)
  const isThumbnail = single(params.isThumbnail)
  // The pane's locale rides a `?locale=` query param (the selector's query
  // mode, or Amplience's `{{locale}}` template token) rather than a path
  // segment — unlike the site, the visualizer addresses content by delivery ID
  // and the locale is a preview toggle. Accept either the URL slug (`de-de`) or
  // the delivery code Amplience supplies (`de-DE`) via `canonicalLocaleSlug`.
  // An unknown value falls back to the default — the pane is editor tooling,
  // not a public route.
  const localeParam = single(params.locale)
  const canonicalSlug = localeParam !== undefined ? canonicalLocaleSlug(localeParam) : undefined
  const locale =
    (canonicalSlug !== undefined ? localeForSlug(canonicalSlug) : undefined) ?? defaultLocale
  // The pane's audiences ride `?audience=` too (ADR-0029): the site's cookie
  // can't be relied on in a cross-site CMS iframe.
  const audiences = parseAudiences(single(params.audience))

  if (vse === undefined || contentId === undefined) {
    return misconfigured(
      'This visualization needs both a vse and a content parameter — check the visualization URL registered on the content type.',
    )
  }
  if (!isVseHost(vse)) {
    return misconfigured(
      `The vse parameter must be a bare virtual-staging hostname ending in ${VSE_SUFFIX}.`,
    )
  }
  // Nothing to fetch until the item is saved — say so rather than reporting a misconfigured URL.
  if (isUnsavedDraftId(contentId)) return <NotSavedNotice />
  if (!isDeliveryId(contentId)) {
    return misconfigured(
      'The content parameter must be a delivery ID (UUID) — Amplience fills it from {{content.sys.id}}.',
    )
  }

  // Per-request client pinned to this request's VSE. The deployment's
  // resolved hub name rides along when it has one; the staging override
  // makes it cosmetic either way (see module doc).
  const config = resolveContentConfig()
  const client = makeSdkContentClient({
    hubName: config.kind === 'sdk' ? config.hubName : 'visualization',
    stagingHost: vse,
    ...(config.kind === 'sdk' && config.locale !== undefined && { locale: config.locale }),
  })

  let item: unknown
  try {
    item = await client.getById(contentId, { depth: 'all', locale: locale.delivery })
  } catch (error) {
    if (!isContentClientError(error)) throw error
    emitContentFailure(error, contentId)
    return <ContentUnavailableCard error={error} resource={contentId} />
  }

  const isTopLevel = [PAGE_SCHEMA, BLOG_ARTICLE_SCHEMA, PRODUCT_SCHEMA].includes(
    (item as { _meta?: { schema?: string } })?._meta?.schema ?? '',
  )

  const basePath = localeBasePath(locale)

  // The custom-CSS type has no component to render — its whole effect is the
  // CSS it applies to the site. So rather than a SchemaUnknown card, preview it
  // against the real homepage (server-rendered here, with chrome) and inject
  // the item's CSS on top, updated live client-side as the editor types.
  // Resolved once here, on the server: the client boundary cannot await a
  // port read (ADR-0027 — see its open question on live editing).
  const previewProducts = uniqueProducts(
    await resolveProducts(item, visualizationRegistry, locale, audiences),
  )
  // A hierarchy menu's items live in its tree, not in the item, so fetch each
  // tree here; the client puts them back into the live model by delivery ID.
  const hierarchyMenus = (
    await Promise.all(
      findHierarchyMenus(item).map(async ([id, key]) => {
        try {
          const tree = await client.getHierarchy<{ items?: unknown[] }>(key, {
            locale: locale.delivery,
          })
          const withCategories = await addChildCategories(tree, locale)
          return [[id, withCategories.items ?? []] as const]
        } catch {
          return [] // A missing or failing tree leaves the menu empty, as before.
        }
      }),
    )
  ).flat()
  const previewLinks = [
    ...(await resolveLinks([item, ...hierarchyMenus.map(([, items]) => items)], locale)),
  ]
  // Unticked too, so ticking "Show child categories" in the form shows them live.
  const previewChildCategories = [
    ...(await resolveChildCategories(item, locale, { includeUnticked: true })),
  ]

  const itemSchema = (item as { _meta?: { schema?: string } })?._meta?.schema ?? ''
  if (itemSchema === CUSTOM_CSS_SCHEMA) {
    const initialCss = sanitizeCustomCss(((item as { css?: string }).css ?? '').trim())
    const [homeResult, headerResult, footerResult] = await Promise.allSettled([
      client.getByKey(`${config.siteName}/${HOMEPAGE_DELIVERY_KEY}`, {
        depth: 'all',
        locale: locale.delivery,
      }),
      client
        .getByKey(`${config.siteName}/site/header`, { depth: 'all', locale: locale.delivery })
        .then((chrome) => addChildCategories(chrome, locale)),
      client
        .getByKey(`${config.siteName}/site/footer`, { depth: 'all', locale: locale.delivery })
        .then((chrome) => addChildCategories(chrome, locale)),
    ])
    // Render each fetched item, degrading to nothing rather than breaking the
    // preview — the point is to see the CSS applied, not to fail on chrome.
    const settledLinks = await resolveLinks(
      [homeResult, headerResult, footerResult].flatMap((r) =>
        r.status === 'fulfilled' ? [r.value] : [],
      ),
      locale,
    )
    const renderSettled = (result: PromiseSettledResult<unknown>, topOfPage = false): ReactNode => {
      if (result.status !== 'fulfilled') return null
      try {
        return renderContent(result.value, visualizationRegistry, {
          localeBasePath: basePath,
          locale: locale.code,
          audiences,
          links: settledLinks,
          loadPriority: topOfPage ? 'lcp' : 'lazy',
        })
      } catch {
        return null
      }
    }
    return (
      <CustomCssVisualization initialCss={initialCss}>
        {renderSettled(headerResult)}
        <main>{renderSettled(homeResult, true)}</main>
        {renderSettled(footerResult)}
      </CustomCssVisualization>
    )
  }

  if (isThumbnail) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        {/* Explicit width: media sized by its container (DynamicImage fill) collapses to 0px in a shrink-to-fit box. */}
        <div
          style={{
            width: '100%',
            marginInline: 'auto',
          }}
        >
          <VisualizationClient
            initialModel={item}
            loadPriority="lcp"
            localeBasePath={basePath}
            deliveryLocale={locale.delivery}
            initialProducts={previewProducts}
            initialLinks={previewLinks}
            initialChildCategories={previewChildCategories}
            hierarchyMenus={hierarchyMenus}
            productSource={productSourceName}
            localeCode={locale.code}
            audiences={audiences}
          />
        </div>
      </div>
    )
  }

  // "Viewing as", for content that personalises (or a pane already showing an
  // audience). The list is read only then, so other items pay nothing for it.
  let audiencePicker: ReactNode = null
  if (variesByAudience(item) || audiences.length > 0) {
    audiencePicker = (
      <AudiencePicker
        audiences={await listAudiences(client, config.siteName)}
        active={audiences[0]}
        source={audienceSourceName}
      />
    )
  }

  if (!isTopLevel) {
    return (
      <>
        {audiencePicker}
        <VisualizationClient
          initialModel={item}
          loadPriority="lcp"
          localeBasePath={basePath}
          deliveryLocale={locale.delivery}
          initialProducts={previewProducts}
          initialLinks={previewLinks}
          initialChildCategories={previewChildCategories}
          hierarchyMenus={hierarchyMenus}
          productSource={productSourceName}
          localeCode={locale.code}
          audiences={audiences}
        />
      </>
    )
  }

  // For page items, render with site chrome so the visualization matches what
  // a visitor would see. The header and footer are fetched via the same VSE
  // client so the editor sees the latest-saved version of both too.
  let header: ReactNode = null
  let footer: ReactNode = null
  const [headerResult, footerResult] = await Promise.allSettled([
    client
      .getByKey(`${config.siteName}/site/header`, { depth: 'all', locale: locale.delivery })
      .then((chrome) => addChildCategories(chrome, locale)),
    client
      .getByKey(`${config.siteName}/site/footer`, { depth: 'all', locale: locale.delivery })
      .then((chrome) => addChildCategories(chrome, locale)),
  ])
  const chromeLinks = await resolveLinks(
    [headerResult, footerResult].flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
    locale,
  )
  if (headerResult.status === 'fulfilled') {
    try {
      header = renderContent(headerResult.value, visualizationRegistry, {
        localeBasePath: basePath,
        locale: locale.code,
        audiences,
        links: chromeLinks,
      })
    } catch {
      // Not fatal — render without header rather than breaking the visualization.
    }
  }
  if (footerResult.status === 'fulfilled') {
    try {
      footer = renderContent(footerResult.value, visualizationRegistry, {
        localeBasePath: basePath,
        locale: locale.code,
        audiences,
        links: chromeLinks,
      })
    } catch {
      // Not fatal — render without footer rather than breaking the visualization.
    }
  }

  return (
    <>
      {audiencePicker}
      {header}
      <main>
        <VisualizationClient
          initialModel={item}
          loadPriority="lcp"
          localeBasePath={basePath}
          deliveryLocale={locale.delivery}
          initialProducts={previewProducts}
          initialLinks={previewLinks}
          initialChildCategories={previewChildCategories}
          hierarchyMenus={hierarchyMenus}
          productSource={productSourceName}
          localeCode={locale.code}
          audiences={audiences}
        />
      </main>
      {footer}
    </>
  )
}
