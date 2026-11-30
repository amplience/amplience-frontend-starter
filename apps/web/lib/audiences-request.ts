/**
 * Audiences (ADR-0029) — the request-scoped half, server only.
 *
 * The one place a site route learns who the visitor is. Today that's the
 * `afs-audiences` cookie the middleware sets from `?audience=`; a deployment
 * that knows its signed-in customer or reads a CDP changes this function and
 * nothing else.
 */

import { cookies } from 'next/headers'
import { cache } from 'react'

import { AUDIENCE_COOKIE, parseAudiences } from './audiences'

/** This request's audience keys — `[]` for an anonymous visitor or outside a request. */
export const getAudiences = cache(async (): Promise<readonly string[]> => {
  try {
    return parseAudiences((await cookies()).get(AUDIENCE_COOKIE)?.value)
  } catch {
    // No request scope (build, tests, module init) — no audience.
    return []
  }
})
