/**
 * Where the visualiser's audience list comes from (ADR-0029) — `AUDIENCE_SOURCE`.
 *
 * `cms` (the default) reads the site's Audiences item. `commercetools` lists
 * the project's customer groups instead, so a commerce-led demo targets the
 * groups its customers are already in. Either way only the visualisation
 * pane's picker reads the list — matching a visitor never needs it — and an
 * unrecognised value throws at boot, as `PRODUCT_SOURCE` does.
 */

import type { ContentClient } from '@amplience/frontend-starter-content'
import {
  listCustomerGroups,
  makeCommercetoolsClient,
  type CustomerGroupSummary,
} from '@amplience/frontend-starter-content/product/commercetools'

import { audienceList, AUDIENCES_KEY_SUFFIX, type Audience } from './audiences'

const SOURCES = ['cms', 'commercetools'] as const

export type AudienceSourceName = (typeof SOURCES)[number]

/** Resolve `AUDIENCE_SOURCE`: unset is `cms`; anything unknown is a configuration error. */
export const resolveAudienceSourceName = (raw: string | undefined): AudienceSourceName => {
  const value = raw?.trim().toLowerCase()
  if (value === undefined || value === '') return 'cms'
  const name = SOURCES.find((source) => source === value)
  if (name === undefined) {
    throw new Error(
      `AUDIENCE_SOURCE="${value}" is not a known audience source. ` +
        `Expected one of: ${SOURCES.join(', ')}.`,
    )
  }
  return name
}

export const audienceSourceName = resolveAudienceSourceName(process.env.AUDIENCE_SOURCE)

// Built only when chosen, so a CMS deployment never needs CTP_ credentials.
const commercetools = audienceSourceName === 'commercetools' ? makeCommercetoolsClient() : undefined

/** Customer groups as audiences, keys lowercased like every other audience key. */
export const audiencesFromCustomerGroups = (
  groups: readonly CustomerGroupSummary[],
): readonly Audience[] => audienceList({ audiences: groups })

/**
 * The site's audiences, for the picker. `client` is the pane's own (VSE)
 * client, so the CMS list shows unpublished edits. A failed read is reported
 * and yields `[]` — the picker still works, it just has nothing to list.
 */
export const listAudiences = async (
  client: ContentClient,
  siteName: string,
): Promise<readonly Audience[]> => {
  try {
    if (commercetools !== undefined) {
      return audiencesFromCustomerGroups(await listCustomerGroups(commercetools))
    }
    return audienceList(await client.getByKey(`${siteName}/${AUDIENCES_KEY_SUFFIX}`))
  } catch (error) {
    // A missing CMS item is ordinary (not set up yet); anything else is worth a line.
    if (commercetools !== undefined) console.warn('Could not list commercetools audiences', error)
    return []
  }
}
