'use client'

/**
 * "Viewing as" picker for the visualisation pane (ADR-0029).
 *
 * Shown when the visualised content holds Audience-based Content. Picking an
 * audience re-requests the route with `?audience=` set — the pane's equivalent
 * of the site's cookie, which a cross-site CMS iframe can't rely on — so the
 * server re-renders the item, its chrome and its products for that audience.
 * Unsaved form edits survive: they live in VisualizationClient's state.
 */
import { useRouter } from 'next/navigation'
import type { ChangeEvent } from 'react'

import type { AudienceSourceName } from '../../lib/audience-source'
import { AUDIENCE_PARAM, type Audience } from '../../lib/audiences'
import styles from './AudiencePicker.module.css'

type Props = {
  /** The site's Audiences list. */
  readonly audiences: readonly Audience[]
  /** The key the pane is showing, if any. */
  readonly active?: string | undefined
  /** Where the list came from, to say where to add audiences when it's empty. */
  readonly source?: AudienceSourceName
}

const EMPTY_HINT: Record<AudienceSourceName, string> = {
  cms: 'Name this site’s audiences in its Audiences item to pick from them here.',
  commercetools: 'Give commercetools customer groups a key to pick from them here.',
}

export function AudiencePicker({ audiences, active, source = 'cms' }: Props) {
  const router = useRouter()
  // A key passed in the URL that the list doesn't name still shows as selected.
  const options =
    active === undefined || audiences.some((a) => a.key === active)
      ? audiences
      : [...audiences, { key: active, name: active }]

  const choose = (event: ChangeEvent<HTMLSelectElement>) => {
    const url = new URL(window.location.href)
    if (event.target.value === '') url.searchParams.delete(AUDIENCE_PARAM)
    else url.searchParams.set(AUDIENCE_PARAM, event.target.value)
    router.replace(`${url.pathname}${url.search}`)
  }

  return (
    <aside className={styles.root} aria-label="Audience preview" data-audience-picker>
      <label className={styles.label}>
        Viewing as
        <select value={active ?? ''} onChange={choose}>
          <option value="">Everyone (default content)</option>
          {options.map((audience) => (
            <option key={audience.key} value={audience.key}>
              {audience.name}
            </option>
          ))}
        </select>
      </label>
      {audiences.length === 0 && <span className={styles.hint}>{EMPTY_HINT[source]}</span>}
    </aside>
  )
}
