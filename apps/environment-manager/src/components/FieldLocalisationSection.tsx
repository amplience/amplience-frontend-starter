import { useEffect, useState } from 'react'

import { api } from '../api.js'
import {
  addException,
  availableExceptions,
  exceptionLabel,
  exceptionsOf,
  fieldMode,
  toFieldLocalisation,
} from '../field-localisation.js'
import type { FieldMode } from '../field-localisation.js'
import type { FieldLocalisation, FieldOwners } from '../types.js'
import { TagPicker } from './TagPicker.js'

type Props = {
  value: FieldLocalisation | undefined
  onChange: (next: FieldLocalisation | undefined) => void
}

const tag = (entry: string) => ({ value: entry, label: exceptionLabel(entry) })

/** Which fields hold a value per locale on this hub (ADR-0031): a default, and exceptions to it. */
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
  const except = exceptionsOf(value)

  return (
    <section className="form-group">
      <div className="form-section">
        <span className="form-section__label">Field localisation</span>
      </div>
      <div className="field">
        <label htmlFor="fieldLocalisationMode">Show field localisation on:</label>
        <select
          id="fieldLocalisationMode"
          value={mode}
          onChange={(e) => onChange(toFieldLocalisation(e.target.value as FieldMode, except))}
        >
          <option value="all">All text fields</option>
          <option value="none">None</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="fieldLocalisationExcept">Apart from:</label>
        <TagPicker
          id="fieldLocalisationExcept"
          options={owners === null ? [] : availableExceptions(owners, except).map(tag)}
          selected={except.map(tag)}
          onAdd={(entry) => onChange(toFieldLocalisation(mode, addException(except, entry)))}
          onRemove={(entry) =>
            onChange(
              toFieldLocalisation(
                mode,
                except.filter((e) => e !== entry),
              ),
            )
          }
          placeholder="Type a content type, partial or field"
          describedBy="fieldLocalisationHint"
        />
        <p className="hint" id="fieldLocalisationHint">
          These exceptions{' '}
          {mode === 'all'
            ? 'hold a single value. '
            : 'are localised; every other field holds a single value. '}
          Best chosen before the hub has content: changing it later means migrating the items it
          affects. Applied by <code>hub:import</code>.
        </p>
        {loadError !== null && (
          <p className="form-error">Couldn&rsquo;t load the fields: {loadError}</p>
        )}
      </div>
    </section>
  )
}
