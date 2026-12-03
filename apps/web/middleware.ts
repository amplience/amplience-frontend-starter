/**
 * Locale-routing middleware (ADR-0015).
 *
 * Every public path carries a locale internally: the `(site)` routes live
 * under a `[locale]` segment, and this middleware guarantees that segment is
 * always populated. Three cases, decided by a literal set-membership test on
 * the first path segment (never a runtime-compiled pattern — v1 finding #18):
 *
 *   - The first segment is a configured locale slug in canonical (lowercase)
 *     form (`/fr-fr/about`): pass it through untouched. The `[locale]` route
 *     serves it and reads the locale from the segment.
 *   - The first segment names a locale in some other casing (`/en-GB/about`):
 *     serve the lowercase canonical page (`/en-gb/about`) in place. Its
 *     canonical tag names the lowercase URL, so search engines still see one
 *     page. (ADR-0015 redirected here; see the swap note in `routeLocale`.)
 *   - Anything else (`/about`, `/`): rewrite internally to the default locale
 *     (`/en-gb/about`). The rewrite is invisible — the address bar keeps the
 *     clean URL — so every existing URL keeps working and the default locale
 *     stays unprefixed (ADR-0015 chose to *also* serve the explicit default
 *     prefix; switching to a redirect later is a single branch here).
 *
 * Every non-redirect response also carries the resolved locale slug in an
 * `x-locale` request header. Layouts and pages read the locale from their
 * `[locale]` param, but `not-found.tsx` gets no params — so the branded 404
 * reads this header to fetch its content at the right locale (ADR-0015).
 *
 * Schedule preview (ADR-0028): `/preview/<vse-host>/<path>` runs the same
 * three cases on `<path>`, then rewrites to the plain locale route with the
 * validated host forwarded in `x-preview-vse`. That header is stripped from
 * every incoming request first, so only a preview URL can ever set it.
 *
 * Audiences (ADR-0029): `?audience=vip` on any page sets the visitor's
 * audiences in the `afs-audiences` cookie, and `?audience=` with no value
 * clears it. The cookie is written onto the forwarded request as well as the
 * response, so the page that carried the param already renders as that
 * audience — no redirect needed.
 *
 * The matcher keeps this off everything that isn't a content page: Next
 * internals, route handlers under `/api/`, the visualization and debug tooling
 * routes (which sit outside `(site)` and manage their own rendering),
 * well-known probes, and any path with a file extension (static assets).
 */

import { NextResponse, type NextRequest } from 'next/server'

import { AUDIENCE_COOKIE, AUDIENCE_PARAM, parseAudiences } from './lib/audiences'
import { canonicalLocaleSlug, defaultLocale } from './lib/locales'
import { isVseHost, PREVIEW_HEADER, PREVIEW_SEGMENT, previewBasePath } from './lib/preview'
import { HOMEPAGE_DELIVERY_KEY } from './lib/routing'
import { sameOriginUrl } from './lib/same-origin'

/**
 * Inside a preview, a bare locale target (`/en-us`) names the homepage
 * outright: on Vercel a rewrite onto an empty `[[...slug]]` re-reads params
 * from the original `/preview/<host>` URL and 404s.
 */
const previewTarget = (base: string, target: string): string => {
  if (base === '' || target.split('/').filter(Boolean).length !== 1) return target
  return `${target.endsWith('/') ? target : `${target}/`}${HOMEPAGE_DELIVERY_KEY}`
}

/**
 * Route `path` (the site path, after any preview prefix) to its `[locale]`
 * page. `base` is `''` on the live site and `/preview/<host>` in a preview;
 * the internal rewrite drops it.
 */
const routeLocale = (
  request: NextRequest,
  headers: Headers,
  base: string,
  path: string,
): NextResponse => {
  // Keep the raw split (not filtered): index 1 is the first segment, and the
  // array rebuilds the path verbatim (leading/trailing slashes preserved).
  const segments = path.split('/')
  const firstSegment = segments[1] ?? ''

  if (firstSegment !== '') {
    const canonical = canonicalLocaleSlug(firstSegment)
    if (canonical !== undefined) {
      // A configured locale, served by the `[locale]` route with its header attached.
      headers.set('x-locale', canonical)
      if (canonical !== firstSegment) {
        segments[1] = canonical
        // Option 2 (current): serve a mis-cased locale in place. To restore the
        // ADR-0015 308 (Option 1, once the SAST open-redirect finding can be
        // dismissed), replace the return below with:
        //   return NextResponse.redirect(sameOriginUrl(request, `${base}${segments.join('/')}`), 308)
        return NextResponse.rewrite(
          sameOriginUrl(request, previewTarget(base, segments.join('/'))),
          {
            request: { headers },
          },
        )
      }
      if (base === '') return NextResponse.next({ request: { headers } })
      return NextResponse.rewrite(sameOriginUrl(request, previewTarget(base, path)), {
        request: { headers },
      })
    }
  }

  // Unprefixed — rewrite to the default locale so `[locale]` is populated.
  // The suffix is the original path (empty at the root, so `/` → `/en-gb`).
  headers.set('x-locale', defaultLocale.slug)
  const target = sameOriginUrl(
    request,
    previewTarget(base, `/${defaultLocale.slug}${path === '/' ? '' : path}`),
  )
  return NextResponse.rewrite(target, { request: { headers } })
}

/** The audiences `?audience=` asks for (`[]` to clear), or `undefined` when it's absent. */
const requestedAudiences = (request: NextRequest): readonly string[] | undefined => {
  const value = request.nextUrl.searchParams.get(AUDIENCE_PARAM)
  return value === null ? undefined : parseAudiences(value)
}

/** Write the requested audiences onto the response's cookie. */
const setAudienceCookie = (
  request: NextRequest,
  response: NextResponse,
  audiences: readonly string[],
): NextResponse => {
  if (audiences.length === 0) {
    response.cookies.delete(AUDIENCE_COOKIE)
  } else {
    response.cookies.set(AUDIENCE_COOKIE, audiences.join(','), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
    })
  }
  return response
}

/** Locale routing, inside a schedule preview or not. */
const routeRequest = (request: NextRequest): NextResponse => {
  const headers = new Headers(request.headers)
  headers.delete(PREVIEW_HEADER)

  const { pathname } = request.nextUrl
  const segments = pathname.split('/')
  const host = segments[1] === PREVIEW_SEGMENT ? (segments[2] ?? '') : ''

  // Anything that isn't a valid preview URL — including `/preview` with a bad
  // host — is an ordinary content path.
  if (!isVseHost(host)) return routeLocale(request, headers, '', pathname)

  headers.set(PREVIEW_HEADER, host)
  const response = routeLocale(
    request,
    headers,
    previewBasePath(host),
    `/${segments.slice(3).join('/')}`,
  )
  // Preview URLs carry the hub's staging host: keep them out of indexes and
  // out of the Referer sent to other origins.
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}

export function middleware(request: NextRequest): NextResponse {
  const audiences = requestedAudiences(request)
  // Onto the forwarded request first, so this render already sees them.
  if (audiences?.length === 0) request.cookies.delete(AUDIENCE_COOKIE)
  else if (audiences !== undefined) request.cookies.set(AUDIENCE_COOKIE, audiences.join(','))

  const response = routeRequest(request)
  return audiences === undefined ? response : setAudienceCookie(request, response, audiences)
}

export const config = {
  // Run on page paths only. Excludes Next internals (`_next/*`), route
  // handlers (`api/*` — a rewrite would land them on the content catch-all),
  // the visualization and debug tooling routes, well-known probes, and any path
  // containing a dot (static files like `/favicon.ico`, `/robots.txt`).
  // Preview URLs are matched separately: their staging host contains dots.
  matcher: ['/((?!_next/|api/|visualization|debug|\\.well-known|.*\\.).*)', '/preview/:path*'],
}
