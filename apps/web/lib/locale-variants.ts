/**
 * Locale variants by delivery key (ADR-0030).
 *
 * An item keyed `<site>/<rest>` is the shared item for every locale. An item
 * keyed `<site>/<locale-slug>/<rest>` is that locale's variant and replaces
 * the shared item for that locale only. Keyed reads (pages, blog articles,
 * header, footer, not-found) go through `getLocalized`, so a variant needs no
 * setting, flag or schema change: it exists or it doesn't.
 *
 * The default locale reads the shared key only. Every other locale asks for
 * both keys in one request and takes the first that exists.
 */

import { ContentClientError } from '@amplience/frontend-starter-content'
import type {
  ContentClient,
  ContentItem,
  ContentRequestOptions,
} from '@amplience/frontend-starter-content'

import { defaultLocale } from './locales'
import type { Locale } from './locales'

/** True for every locale but the default, which reads shared keys only. */
export const readsVariants = (locale: Locale): boolean => locale.slug !== defaultLocale.slug

/** The locale's variant of a site-namespaced key — `<site>/<locale-slug>/<rest>`. */
export const variantKey = (site: string, key: string, locale: Locale): string => {
  const prefix = `${site}/`
  if (!key.startsWith(prefix)) {
    throw new Error(`Delivery key "${key}" is outside the "${site}" site namespace (ADR-0014).`)
  }
  return `${prefix}${locale.slug}/${key.slice(prefix.length)}`
}

/** Read a key for a locale: its variant when one exists, the shared item otherwise. */
export const getLocalized = async <T = unknown>(
  client: ContentClient,
  site: string,
  key: string,
  locale: Locale,
  opts?: Omit<ContentRequestOptions, 'locale'>,
): Promise<ContentItem<T>> => {
  const request = { ...opts, locale: locale.delivery }
  if (!readsVariants(locale)) return client.getByKey<T>(key, request)

  const [variant, shared] = await client.getByKeys<T>([variantKey(site, key, locale), key], request)
  const item = variant ?? shared
  if (item === undefined) {
    throw new ContentClientError(
      'not-found',
      `getLocalized("${key}", ${locale.code}): no variant or shared item matches.`,
    )
  }
  return item
}
