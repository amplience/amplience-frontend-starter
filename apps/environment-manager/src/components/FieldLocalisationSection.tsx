import { useEffect, useState } from 'react'

import { api } from '../api.js'
import {
  fieldMode,
  groupOwners,
  localisedFields,
  ownerLabel,
  toFieldLocalisation,
} from '../field-localisation.js'
import type { FieldMode } from '../field-localisation.js'
import type { FieldLocalisation, FieldOwners } from '../types.js'

type Props = {
  value: FieldLocalisation | undefined
  onChange: (next: FieldLocalisation | undefined) => void
}

/** Which fields hold a value per locale on this hub (ADR-0031), as a default and a checklist. */
export function FieldLocalisationSection({ value, onChange }: Props) {
  const [owners, setOwners] = useState<FieldOwners | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    api
      .fieldOwners()
      .then(setOwners)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : String(err)))
  }, [])

  const mode = fieldMode(value)
  const localised = owners === null ? new Set<string>() : localisedFields(value, owners)

  function update(nextMode: FieldMode, nextLocalised: ReadonlySet<string>) {
    if (owners !== null) onChange(toFieldLocalisation(nextMode, nextLocalised, owners))
  }

  function toggle(keys: string[], on: boolean) {
    const next = new Set(localised)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    update(mode, next)
  }

  function renderOwner(owner: string, fields: string[]) {
    const keys = fields.map((field) => `${owner}.${field}`)
    const onCount = keys.filter((key) => localised.has(key)).length
    return (
      <div className="field-localisation__owner" key={owner}>
        <div className="field field--checkbox">
          <label>
            <input
              type="checkbox"
              checked={onCount === keys.length}
              ref={(el) => {
                if (el) el.indeterminate = onCount > 0 && onCount < keys.length
              }}
              onChange={(e) => toggle(keys, e.target.checked)}
            />
            {ownerLabel(owner)}
          </label>
        </div>
        {fields.length > 1 && (
          <div className="field-localisation__fields">
            {fields.map((field, i) => (
              <div className="field field--checkbox" key={field}>
                <label>
                  <input
                    type="checkbox"
                    checked={localised.has(keys[i] ?? '')}
                    onChange={(e) => toggle([keys[i] ?? ''], e.target.checked)}
                  />
                  {field}
                </label>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  const groups = owners === null ? null : groupOwners(owners)

  return (
    <section className="form-group">
      <div className="form-section">
        <span className="form-section__label">Field localisation</span>
      </div>
      <div className="field">
        <label htmlFor="fieldLocalisationMode">Fields hold a value per locale</label>
        <select
          id="fieldLocalisationMode"
          value={mode}
          onChange={(e) => update(e.target.value as FieldMode, localised)}
          disabled={owners === null}
        >
          <option value="all">By default (translate in place)</option>
          <option value="none">Only where ticked (a copy per market)</option>
        </select>
        <p className="hint">
          Ticked fields hold a value per locale; the rest hold one. Teams that keep a copy of each
          page per market get single-value forms. Best chosen before the hub has content: changing
          it later means migrating the items it affects. Applied by <code>hub:import</code>.
        </p>
      </div>

      {loadError !== null && (
        <p className="form-error">Couldn&rsquo;t load the fields: {loadError}</p>
      )}
      {groups !== null && owners !== null && (
        <>
          <p className="form-subsection">Content types</p>
          {groups.contentTypes.map((owner) => renderOwner(owner, owners[owner] ?? []))}
          <p className="form-subsection">Shared partials</p>
          <p className="hint">
            Set once: a partial&rsquo;s fields follow this wherever it&rsquo;s used.
          </p>
          {groups.partials.map((owner) => renderOwner(owner, owners[owner] ?? []))}
        </>
      )}
    </section>
  )
}
