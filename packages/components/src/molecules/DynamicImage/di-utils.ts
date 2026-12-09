import type { ImageLoaderProps } from 'next/image'

import type {
  AmplienceImageLink,
  ContentMediaData,
  TransformedImageField,
} from '@amplience/frontend-starter-types'

import { parseVideoUrl, youTubeThumbnailUrl } from '../ExternalVideo/parse-video-url'
import { damVideoThumbnailUrl, videoAspectRatioCss } from '../NativeVideo/video-utils'

/**
 * QL design system breakpoints — kept here as the canonical reference for
 * the `sizes` prop values used by DynamicImage consumers.
 *
 *   sm  480  — compact mobile
 *   md  768  — tablet / large mobile
 *   lg  1024 — small desktop
 *   xl  1200 — standard desktop (matches --site-max-width)
 */
export const DI_BREAKPOINTS = [
  { name: 'sm', width: 480 },
  { name: 'md', width: 768 },
  { name: 'lg', width: 1024 },
  { name: 'xl', width: 1200 },
] as const satisfies readonly { name: string; width: number }[]

export type DiBreakpoint = (typeof DI_BREAKPOINTS)[number]

/** https://{defaultHost}/i/{endpoint}/{encodedName} */
export function buildDiBaseUrl(image: AmplienceImageLink): string {
  // TEMP: Unified App writes the wrong endpoint on christiandemo (support #90379) - remove once fixed
  const endpoint = image.endpoint === 'democore320' ? 'christiandemo' : image.endpoint
  return `https://${image.defaultHost}/i/${endpoint}/${encodeURIComponent(image.name)}`
}

/**
 * next/image custom loader for Amplience Dynamic Imaging.
 *
 * The `src` prop passed to <Image> should be the base DI URL plus the
 * pre-baked query string from the image-poi extension, e.g.:
 *   "https://cdn.media.amplience.net/i/demo/hero?sm=aspect&aspect=16:9"
 *
 * next/image calls this loader for each width in its deviceSizes config,
 * producing a srcset of DI URLs. The browser picks the right one based on
 * the `sizes` hint and device pixel ratio — retina screens automatically
 * receive a higher-resolution image.
 */
export function amplienceDiLoader({ src, width }: ImageLoaderProps): string {
  // src may or may not already have a query string
  const separator = src.includes('?') ? '&' : '?'
  return `${src}${separator}fmt=webp&w=${width}`
}

/**
 * Resolves a ContentMedia value to a plain image URL — for consumers that
 * need a URL rather than a rendered component: og:image / social-card tags,
 * RSS enclosures, JSON-LD.
 *
 *  - ManualImage  — the authored src, as-is.
 *  - DynamicImage — the DI URL with the pre-baked transform query (crop, POI)
 *    plus an optional width cap. No `fmt` override: DI serves the asset's
 *    stored format (jpg/png), which social scrapers handle universally.
 *  - DynamicVideo — the poster, else the DAM thumbnail.
 *  - ExternalVideo — posterUrl, else the YouTube thumbnail.
 *
 * Returns undefined when a DAM link is incomplete.
 */
export function contentMediaUrl(
  media: ContentMediaData,
  opts: { readonly width?: number } = {},
): string | undefined {
  // Defensive on every access: delivery payloads can predate the media
  // partial (a legacy flat image shape with no mediaType, or hub items not
  // yet re-saved). An og:image is never worth crashing a render — or an
  // entire static build — over, so anything unrecognised resolves to
  // undefined and the tag is simply omitted.
  if (media.mediaType === 'ManualImage') return media.image?.src

  if (media.mediaType === 'DynamicImage') {
    const link = media.image?.image
    if (!link?.name || !link?.endpoint || !link?.defaultHost) return undefined

    const base = buildDiBaseUrl(link)
    const query = media.image.query?.replace(/^\?/, '')
    const params = [query, opts.width !== undefined ? `w=${opts.width}` : undefined]
      .filter(Boolean)
      .join('&')
    return params ? `${base}?${params}` : base
  }

  if (media.mediaType === 'DynamicVideo') {
    const poster = media.poster
    if (poster?.name && poster.endpoint && poster.defaultHost) {
      const base = buildDiBaseUrl(poster)
      return opts.width !== undefined ? `${base}?w=${opts.width}` : base
    }
    const link = media.video
    if (!link?.name || !link?.endpoint || !link?.defaultHost) return undefined
    return damVideoThumbnailUrl(link, opts.width)
  }

  if (media.mediaType === 'ExternalVideo') {
    if (media.posterUrl) return media.posterUrl
    const parsed = parseVideoUrl(media.url)
    return parsed?.provider === 'youtube' ? youTubeThumbnailUrl(parsed.id) : undefined
  }

  // Unknown mediaType — legacy or malformed payload.
  return undefined
}

/**
 * Resolves the CSS aspect-ratio for an image-poi field from the delivery
 * payload alone — no network, works identically in server and client renders
 * (the constraint the /visualization live-edit loop imposes).
 *
 * The di-transform extension writes `width`, `height`, and `aspectRatio`
 * into the field at pick time, all describing the DELIVERED image — crop
 * applied when one is drawn, otherwise the original. That makes them
 * interchangeable sizing sources with no crop-awareness needed here:
 *
 *  1. `aspectRatio` — the delivered ratio as a decimal (e.g. 1.7264).
 *  2. `width` / `height` — delivered pixel dimensions, same ratio in
 *     fraction form.
 *
 * Returns undefined when neither applies (content authored before the
 * extension wrote dimensions) — callers render without a ratio rather than
 * guessing.
 */
export function resolveDiAspectRatio(field: TransformedImageField): string | undefined {
  if (typeof field.aspectRatio === 'number' && field.aspectRatio > 0) {
    // A single number is a valid CSS aspect-ratio value.
    return String(field.aspectRatio)
  }

  const { width, height } = field
  if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
    return `${width} / ${height}`
  }

  return undefined
}

/**
 * Maps the extension's point of interest to a CSS `object-position`, so
 * object-fit: cover keeps the focal point in frame when a box crops the image.
 * Returns undefined when POI is unset (the extension writes -1,-1) or invalid.
 */
export function diObjectPosition(field: TransformedImageField | undefined): string | undefined {
  const poi = field?.poi
  if (!poi) return undefined
  const { x, y } = poi
  const inRange = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1
  if (!inRange(x) || !inRange(y)) return undefined
  return `${+(x * 100).toFixed(2)}% ${+(y * 100).toFixed(2)}%`
}

/**
 * Resolves the CSS aspect-ratio for any ContentMedia value, from the delivery
 * payload alone (no network). The single entry point both HeroBlock (to size
 * its ::before spacer) and ArtDirectedMedia (to reserve <source>/<img> boxes)
 * use, so desktop and a mobile override resolve their ratios identically.
 *
 *  - ManualImage  — the authored `aspectRatio` override, else intrinsic w/h.
 *  - DynamicImage — delegates to resolveDiAspectRatio (extension-written
 *    aspectRatio → delivered width/height).
 *  - DynamicVideo / ExternalVideo — the authored frame shape (16:9 default).
 *
 * Defensive on every access: hub content can predate the media partial (a
 * legacy flat image shape). Returns undefined rather than throwing so a stale
 * payload degrades to "no reserved ratio" instead of failing the static build.
 */
export function resolveContentMediaAspectRatio(media: ContentMediaData): string | undefined {
  if (media.mediaType === 'ManualImage' && media.image !== undefined) {
    return media.image.aspectRatio ?? `${media.image.width} / ${media.image.height}`
  }
  if (media.mediaType === 'DynamicImage' && media.image !== undefined) {
    return resolveDiAspectRatio(media.image)
  }
  if (media.mediaType === 'DynamicVideo' || media.mediaType === 'ExternalVideo') {
    return videoAspectRatioCss(media.aspectRatio)
  }
  return undefined
}

/**
 * Parses a CSS aspect-ratio string into a numeric width/height ratio.
 * Accepts both the slash form ("16 / 9", "2752 / 1536") and a bare decimal
 * ("1.7264"). Returns undefined for anything unparseable or non-positive.
 *
 * Used to derive placeholder width/height for getImageProps on a DynamicImage,
 * which has no intrinsic pixel dimensions of its own — the ratio is enough to
 * generate a correct srcset and reserve a shift-free box.
 */
export function cssRatioToNumber(css: string | undefined): number | undefined {
  if (!css) return undefined
  if (css.includes('/')) {
    const [w, h] = css.split('/').map((p) => Number(p.trim()))
    if (w !== undefined && h !== undefined && w > 0 && h > 0) return w / h
    return undefined
  }
  const n = Number(css.trim())
  return Number.isFinite(n) && n > 0 ? n : undefined
}
