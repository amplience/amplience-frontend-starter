import type { FieldLocalisation, FieldOwners } from './types.js'

export type FieldMode = 'all' | 'none'

/** The default a setting starts from; absent is "all". */
export const fieldMode = (setting: FieldLocalisation | undefined): FieldMode =>
  setting === undefined || setting === 'all' ? 'all' : setting === 'none' ? 'none' : setting.default

/** The entries that differ from the default. */
export const exceptionsOf = (setting: FieldLocalisation | undefined): string[] =>
  typeof setting === 'object' ? (setting.except ?? []) : []

/** The setting to save. Unset is "all", so a hub that never changes it keeps today's config. */
export const toFieldLocalisation = (
  mode: FieldMode,
  except: readonly string[],
): FieldLocalisation | undefined =>
  except.length > 0 ? { default: mode, except: [...except] } : mode === 'all' ? undefined : 'none'

const ownerOf = (entry: string) => entry.split('.')[0] ?? entry

/**
 * Every entry an exception can be: each content type or partial, then each of
 * its fields. An owner with one field is offered only by its own name.
 */
export const exceptionOptions = (owners: FieldOwners): string[] =>
  Object.keys(owners)
    .sort()
    .flatMap((owner) => {
      const fields = owners[owner] ?? []
      return fields.length > 1 ? [owner, ...fields.map((f) => `${owner}.${f}`)] : [owner]
    })

/** What's left to pick: not already listed, and not covered by a listed owner. */
export const availableExceptions = (owners: FieldOwners, except: readonly string[]): string[] => {
  const listed = new Set(except)
  return exceptionOptions(owners).filter((e) => !listed.has(e) && !listed.has(ownerOf(e)))
}

/** Add an entry; a whole content type or partial replaces any of its fields already listed. */
export const addException = (except: readonly string[], entry: string): string[] =>
  entry.includes('.') ? [...except, entry] : [...except.filter((e) => ownerOf(e) !== entry), entry]

/** How an entry reads as a tag: `content/hero.title` → `hero.title`; partials keep their prefix. */
export const exceptionLabel = (entry: string) =>
  entry.startsWith('content/') ? entry.slice('content/'.length) : entry
