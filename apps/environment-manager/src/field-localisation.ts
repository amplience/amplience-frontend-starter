import type { FieldLocalisation, FieldOwners } from './types.js'

export type FieldMode = 'all' | 'none'

/** The default a setting starts from; absent is "all". */
export const fieldMode = (setting: FieldLocalisation | undefined): FieldMode =>
  setting === undefined || setting === 'all' ? 'all' : setting === 'none' ? 'none' : setting.default

/** Every localised field, as `owner.field`, that holds a value per locale under a setting. */
export const localisedFields = (
  setting: FieldLocalisation | undefined,
  owners: FieldOwners,
): Set<string> => {
  const except = new Set(typeof setting === 'object' ? (setting.except ?? []) : [])
  const allOn = fieldMode(setting) === 'all'
  const on = new Set<string>()
  for (const [owner, fields] of Object.entries(owners)) {
    for (const field of fields) {
      const listed = except.has(owner) || except.has(`${owner}.${field}`)
      if (allOn !== listed) on.add(`${owner}.${field}`)
    }
  }
  return on
}

/**
 * The setting for a default and a checklist: the fields that differ from the
 * default, with an owner whose fields all differ listed once by its own name.
 */
export const toFieldLocalisation = (
  mode: FieldMode,
  localised: ReadonlySet<string>,
  owners: FieldOwners,
): FieldLocalisation | undefined => {
  const except: string[] = []
  for (const [owner, fields] of Object.entries(owners)) {
    const differ = fields.filter((field) => localised.has(`${owner}.${field}`) !== (mode === 'all'))
    if (differ.length === 0) continue
    if (differ.length === fields.length) except.push(owner)
    else except.push(...differ.map((field) => `${owner}.${field}`))
  }
  if (except.length > 0) return { default: mode, except }
  // Unset is "all", so a hub that never changes it keeps today's config.
  return mode === 'all' ? undefined : 'none'
}

/** A content type or partial's name for the checklist: `content/media-card` → "Media card". */
export const ownerLabel = (owner: string) => {
  const name = (owner.split('/')[1] ?? owner).replaceAll('-', ' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** Owners split into the checklist's two groups, each sorted by label. */
export const groupOwners = (owners: FieldOwners) => {
  const byLabel = (a: string, b: string) => ownerLabel(a).localeCompare(ownerLabel(b))
  const names = Object.keys(owners)
  return {
    contentTypes: names.filter((o) => !o.startsWith('partials/')).sort(byLabel),
    partials: names.filter((o) => o.startsWith('partials/')).sort(byLabel),
  }
}
