// Hand-written declarations for the field-localisation helpers (ADR-0031),
// which stay plain ESM so `node scripts/hub-import.mjs` can import them.

/** A hub's `fieldLocalisation` setting, as stored in amplience.config.json. */
export type FieldLocalisation = 'all' | 'none' | { default: 'all' | 'none'; except?: string[] }

export type LocalisedField = { owner: string; field: string; path: string[] }

export type FieldInventory = {
  /** Each content type's or partial's own localised fields. */
  owners: Map<string, Set<string>>
  /** Per content type schema ID, every localised field it reaches. */
  paths: Map<string, LocalisedField[]>
}

export type ResolvedFieldLocalisation = {
  isOn: (owner: string, field: string) => boolean
  allOn: boolean
}

export declare const fieldInventory: (schemas: { $id: string }[]) => FieldInventory

export declare const resolveFieldLocalisation: (
  setting: unknown,
  inventory: FieldInventory,
) => ResolvedFieldLocalisation

export declare const offPaths: (
  inventory: FieldInventory,
  resolved: ResolvedFieldLocalisation,
) => Map<string, string[][]>

export declare const affectedContentTypes: (
  inventory: FieldInventory,
  before: ResolvedFieldLocalisation,
  after: ResolvedFieldLocalisation,
) => string[]

export declare const withFieldLocalisation: <T>(schema: T, resolved: ResolvedFieldLocalisation) => T

export declare const collapseFields: (
  item: unknown,
  off: Map<string, string[][]>,
  defaultLocale: string,
) => boolean

export declare const rewrapFields: (
  item: unknown,
  off: Map<string, string[][]>,
  defaultLocale: string,
) => boolean
