/**
 * Blog archive assembly — the shared step between `/blog` and `/blog/[slug]`.
 *
 * Both routes start from the same `listBySchema(BLOG_ARTICLE_SCHEMA)` read and
 * need the same thing from it: the articles that belong to *this* site, keyed
 * by the slug their URL uses. The archive page renders them; the article page
 * enumerates their slugs for `generateStaticParams`. Deriving that once here
 * keeps the two routes from drifting — a slug the archive links to and a slug
 * the router prerenders should never disagree.
 *
 * Two properties fall out of doing it in one pure function:
 *
 *   Site scoping. The blog-article schema is shared hub-wide; the
 *   `<site>/blog/` delivery-key namespace is not (ADR-0014). Articles on
 *   another site of the same hub, and articles of the same type published
 *   outside the blog route, stay out.
 *
 *   One card per slug. Only one item can answer at `/blog/<slug>`, so the
 *   archive shows one entry for it. That is not merely cosmetic: the Filter API
 *   reads the *published* index, which can hold more than one item claiming a
 *   slug — an item archived in the CMS keeps its published snapshot, and its
 *   delivery key with it, until it is explicitly unpublished. A hub whose seed
 *   has been torn down and rebuilt several times therefore answers with one
 *   copy per cycle. `duplicateSlugs` reports them so the condition is visible
 *   in server logs rather than silently rendering as a wall of repeats.
 *
 *   Locale variants (ADR-0030). Given a locale slug, `<site>/<locale>/blog/<slug>`
 *   items are that locale's variants: a variant replaces the shared article
 *   with the same slug, and a variant with no shared article is listed for
 *   that locale only. Without one, variant keys fall outside `<site>/blog/`
 *   and stay out, which is what the default locale wants.
 */

/** One article, paired with the slug its public URL uses. */
export type BlogArchiveEntry<T> = {
  readonly article: T
  readonly slug: string
}

export type BlogArchive<T> = {
  /** Newest first, one entry per slug. */
  readonly entries: readonly BlogArchiveEntry<T>[]
  /** Slugs more than one published item claimed — empty in a healthy hub. */
  readonly duplicateSlugs: readonly string[]
}

/** The `_meta` fields this module reads; everything else is the caller's. */
type WithMeta = {
  readonly _meta?: unknown
}

/** Extract the first delivery key value from the standard `_meta` shape. */
export const deliveryKeyFromMeta = (meta: unknown): string | undefined => {
  const m = meta as { deliveryKeys?: { values?: { value: string }[] } } | undefined
  return m?.deliveryKeys?.values?.[0]?.value
}

/** Extract the delivery UUID from the standard `_meta` shape. */
const deliveryIdFromMeta = (meta: unknown): string => {
  const m = meta as { deliveryId?: string } | undefined
  return m?.deliveryId ?? ''
}

/** Read `publishDate` off an item without constraining the caller's type. */
const publishDateOf = (item: WithMeta): string => {
  const withDate = item as { publishDate?: unknown }
  return typeof withDate.publishDate === 'string' ? withDate.publishDate : ''
}

type Scoped<T> = BlogArchiveEntry<T> & { readonly variant: boolean }

/**
 * Turn a schema-wide read into this site's archive: newest first, one entry
 * per slug, a locale variant winning over the shared article.
 *
 * Ordering is `publishDate` descending, then delivery id ascending. The second
 * key only decides ties, which in practice means duplicate claims on one slug —
 * copies of the same article, so which one wins is immaterial, but it has to be
 * the *same* one on every render or the prerendered pages and the archive drift
 * apart between builds. A stable id comparison gives that; wall-clock or
 * response order would not.
 */
export const blogArchiveFromItems = <T extends WithMeta>(
  items: readonly T[],
  siteName: string,
  localeSlug?: string,
): BlogArchive<T> => {
  const blogPrefix = `${siteName}/blog/`
  const variantPrefix = localeSlug === undefined ? undefined : `${siteName}/${localeSlug}/blog/`

  const scoped = items
    .flatMap((article): Scoped<T>[] => {
      const key = deliveryKeyFromMeta(article._meta)
      if (variantPrefix !== undefined && key?.startsWith(variantPrefix)) {
        return [{ article, slug: key.slice(variantPrefix.length), variant: true }]
      }
      if (!key?.startsWith(blogPrefix)) return []
      return [{ article, slug: key.slice(blogPrefix.length), variant: false }]
    })
    .sort((a, b) => {
      const byDate = publishDateOf(b.article).localeCompare(publishDateOf(a.article))
      if (byDate !== 0) return byDate
      return deliveryIdFromMeta(a.article._meta).localeCompare(deliveryIdFromMeta(b.article._meta))
    })

  const winners = new Map<string, Scoped<T>>()
  const duplicateSlugs: string[] = []
  const seen = new Set<string>()
  for (const entry of scoped) {
    // A variant and its shared article are not duplicates; two of either are.
    const claim = `${entry.variant ? 'variant' : 'shared'}:${entry.slug}`
    if (seen.has(claim)) {
      if (!duplicateSlugs.includes(entry.slug)) duplicateSlugs.push(entry.slug)
      continue
    }
    seen.add(claim)
    const current = winners.get(entry.slug)
    if (current === undefined || (entry.variant && !current.variant)) winners.set(entry.slug, entry)
  }

  const entries = scoped
    .filter((entry) => winners.get(entry.slug) === entry)
    .map(({ article, slug }) => ({ article, slug }))
  return { entries, duplicateSlugs }
}

/**
 * Log a duplicate-slug finding once per render.
 *
 * The archive still renders correctly when this fires, so it is a warning, not
 * a failure card — but it means published content is outliving its CMS
 * lifecycle, which only ever grows, so it should not pass unnoticed.
 */
export const warnOnDuplicateSlugs = (duplicateSlugs: readonly string[]): void => {
  if (duplicateSlugs.length === 0) return
  console.warn(
    `[blog] More than one published item claims ${duplicateSlugs.length} blog ` +
      `slug(s): ${duplicateSlugs.join(', ')}. Newest-then-stable-id wins. This ` +
      'means archived items still hold published snapshots — run hub:wipe, ' +
      'which unpublishes before archiving, to retract them.',
  )
}
