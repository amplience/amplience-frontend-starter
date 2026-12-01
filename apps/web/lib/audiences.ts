/**
 * Audiences (ADR-0029) — the pure, runtime-neutral half.
 *
 * A visitor's audiences are a list of keys (`vip`, `new-customer`) that
 * Audience-based Content selects its variant by. On the site they ride the
 * `afs-audiences` cookie, set by visiting any page with `?audience=`; in the
 * visualisation pane they ride the `?audience=` param itself. The middleware,
 * the server routes and the pane all import from here, so nothing in this
 * module may touch `next/headers` or Node APIs.
 *
 * Keys use commercetools' customer-group key characters (letters, digits, `-`
 * and `_`) and are case-insensitive: everything here lowercases them, so `VIP`
 * in content, `vip` in the cookie and a `VIP` customer group all match.
 */

/** Cookie holding the visitor's audience keys, comma-separated. */
export const AUDIENCE_COOKIE = 'afs-audiences'

/** Query param that sets (or, empty, clears) the visitor's audiences. */
export const AUDIENCE_PARAM = 'audience'

/** Where the site's Audiences list lives, under the site's key namespace. */
export const AUDIENCES_KEY_SUFFIX = 'site/audiences'

/** More than any demo needs; bounds what a hand-edited cookie can make us scan. */
const MAX_AUDIENCES = 10
const MAX_KEY_LENGTH = 64
const KEY_CHARS = new Set('abcdefghijklmnopqrstuvwxyz0123456789-_')

/** A lowercased audience key — set lookup, no patterns. */
export const isAudienceKey = (value: string): boolean =>
  value.length > 0 &&
  value.length <= MAX_KEY_LENGTH &&
  [...value].every((char) => KEY_CHARS.has(char))

/**
 * Audience keys from a cookie or query value (`vip,new-customer`): lowercased,
 * de-duplicated, and anything that isn't a key dropped. Absent or empty is `[]`.
 */
export const parseAudiences = (value: string | null | undefined): readonly string[] => {
  if (value == null || value === '') return []
  const keys = value
    .split(',')
    .map((key) => key.trim().toLowerCase())
    .filter(isAudienceKey)
  return [...new Set(keys)].slice(0, MAX_AUDIENCES)
}

/** One entry of the site's Audiences list. */
export type Audience = { readonly key: string; readonly name: string }

/**
 * The entries of a delivered Audiences item (or anything shaped like one),
 * keys lowercased, skipping any without a valid key or a name. Tolerant of any
 * shape, so a missing or half-authored item yields `[]` rather than an error.
 */
export const audienceList = (item: unknown): readonly Audience[] => {
  const entries = (item as { audiences?: unknown } | null)?.audiences
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry: unknown) => {
    const { key, name } = (entry ?? {}) as { key?: unknown; name?: unknown }
    const lowered = typeof key === 'string' ? key.toLowerCase() : ''
    return isAudienceKey(lowered) && typeof name === 'string' && name !== ''
      ? [{ key: lowered, name }]
      : []
  })
}
