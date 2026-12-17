/**
 * Field localisation, set per hub (ADR-0031).
 *
 * A hub's `fieldLocalisation` setting decides which fields hold a value per
 * locale. One walk of the schemas lists every localised field; the schema
 * transform, the seed's collapse, the pull's re-wrap and validation all read
 * that list, so they can't disagree.
 *
 *   "all"                                    every localised field (the default)
 *   "none"                                   no field holds a value per locale
 *   { "default": "all" | "none", "except": [ "content/hero.title", "partials/seo", … ] }
 *
 * A field is named where it's defined: `<owner>.<field>`, where the owner is a
 * schema ID without its host (`content/hero`, `partials/cta`) and the field is
 * its top-level property. A partial's field follows the partial's entry
 * wherever the partial is used.
 *
 * Plain ESM so `node scripts/hub-import.mjs` can import it without a TS loader;
 * `field-localisation.d.mts` gives the .ts test real types.
 */

const HOST = 'https://quadratic.amplience.com/v2/'
const LOCALIZED_STRING =
  'http://bigcontent.io/cms/schema/v1/localization#/definitions/localized-string'
const LOCALIZED_VALUE = 'http://bigcontent.io/cms/schema/v1/core#/definitions/localized-value'
const COUNTERPART_PREFIX = '#/definitions/localized-'

const isObject = (node) => node !== null && typeof node === 'object' && !Array.isArray(node)

/** The `$ref`s a node carries, directly or as an `allOf` entry. */
const refsOf = (node) => [
  ...(typeof node.$ref === 'string' ? [node.$ref] : []),
  ...(Array.isArray(node.allOf)
    ? node.allOf.map((e) => e?.$ref).filter((r) => typeof r === 'string')
    : []),
]

const ownerOf = (schemaId) => schemaId.slice(HOST.length)

/** `partials/seo#/definitions/localized-title` → { owner: 'partials/seo', field: 'title' }. */
const counterpartOf = (ref) => {
  if (!ref.startsWith(HOST)) return undefined
  const at = ref.indexOf(COUNTERPART_PREFIX)
  if (at === -1) return undefined
  return { owner: ref.slice(HOST.length, at), field: ref.slice(at + COUNTERPART_PREFIX.length) }
}

/** A localised value in content: `{ values: [...], _meta: { schema: '…localized…' } }`. */
const isLocalizedContent = (node) =>
  isObject(node) &&
  Array.isArray(node.values) &&
  typeof node._meta?.schema === 'string' &&
  node._meta.schema.includes('localized')

// ─── The walk ──────────────────────────────────────────────────────────────

/**
 * Every localised field a schema reaches, with its content path. Follows refs
 * into this model's partials (so a hero lists its CTA's label, owned by
 * `partials/cta`); a content-link is another item, so it isn't followed.
 */
const walkFields = (node, ctx, byId, visit) => {
  if (!isObject(node)) return
  // Only this node's own $ref: an allOf entry's is reached by walking the entry.
  const refs = typeof node.$ref === 'string' ? [node.$ref] : []

  if (refs.includes(LOCALIZED_STRING) || refs.includes(LOCALIZED_VALUE)) {
    visit({ owner: ctx.owner, field: ctx.field ?? ctx.path[ctx.start], path: ctx.path })
    return
  }

  for (const ref of refs) {
    if (!ref.startsWith(HOST) || ctx.seen.includes(ref)) continue
    const [id, fragment] = ref.split('#')
    const target = resolveRef(byId.get(id), fragment)
    if (target === undefined) continue
    const pair = counterpartOf(ref)
    walkFields(
      target,
      {
        owner: ownerOf(id),
        field: pair?.field,
        path: ctx.path,
        start: ctx.path.length,
        seen: [...ctx.seen, ref],
      },
      byId,
      visit,
    )
  }

  for (const [key, child] of Object.entries(node.properties ?? {})) {
    walkFields(child, { ...ctx, path: [...ctx.path, key] }, byId, visit)
  }
  if (isObject(node.items))
    walkFields(node.items, { ...ctx, path: [...ctx.path, '[]'] }, byId, visit)
  for (const key of ['allOf', 'anyOf', 'oneOf']) {
    for (const child of node[key] ?? []) walkFields(child, ctx, byId, visit)
  }
  // Conditional branches hold fields too (a media card's CTA); `if` only tests.
  for (const key of ['then', 'else']) walkFields(node[key], ctx, byId, visit)
}

/** `#/definitions/x` within a schema; the whole schema without a fragment. */
const resolveRef = (schema, fragment) => {
  if (schema === undefined) return undefined
  if (!fragment) return schema
  const match = /^\/definitions\/([^/]+)$/.exec(fragment)
  return match ? schema.definitions?.[match[1]] : undefined
}

/**
 * The model's localised fields, from the parsed schema bodies.
 *
 * - `owners`: each owner's own localised fields (what an exception can name).
 * - `paths`: per content type, every localised field it reaches and where its
 *   value sits in an item's body (`[]` for an array's items).
 */
export const fieldInventory = (schemas) => {
  const byId = new Map(schemas.map((s) => [s.$id, s]))
  const owners = new Map()
  const record = ({ owner, field }) => {
    if (field === undefined) return
    if (!owners.has(owner)) owners.set(owner, new Set())
    owners.get(owner).add(field)
  }

  for (const schema of schemas) {
    const owner = ownerOf(schema.$id)
    const seen = [schema.$id]
    walkFields(schema, { owner, path: [], start: 0, seen }, new Map(), record)
    // Definition fragments (`partials/section-header#/definitions/section-header`),
    // and counterparts (`localized-title` names the field `title`).
    for (const [name, def] of Object.entries(schema.definitions ?? {})) {
      const field = name.startsWith('localized-') ? name.slice('localized-'.length) : undefined
      walkFields(def, { owner, field, path: [], start: 0, seen }, new Map(), record)
    }
  }

  const paths = new Map()
  for (const schema of schemas.filter((s) => s.$id.startsWith(`${HOST}content/`))) {
    const found = []
    walkFields(
      schema,
      { owner: ownerOf(schema.$id), path: [], start: 0, seen: [schema.$id] },
      byId,
      (f) => found.push(f),
    )
    paths.set(schema.$id, found)
  }

  return { owners, paths }
}

// ─── The setting ───────────────────────────────────────────────────────────

/**
 * Validate a hub's setting against the model and return who's on.
 * Throws with every problem listed, so one save shows them all.
 */
export const resolveFieldLocalisation = (setting, inventory) => {
  const { owners } = inventory
  let fallback = 'all'
  let except = []
  const problems = []

  if (setting === undefined || setting === 'all' || setting === 'none') {
    fallback = setting ?? 'all'
  } else if (isObject(setting) && (setting.default === 'all' || setting.default === 'none')) {
    fallback = setting.default
    if (setting.except !== undefined && !Array.isArray(setting.except)) {
      problems.push('"except" must be a list of content types, partials or fields.')
    } else {
      except = setting.except ?? []
    }
  } else {
    problems.push('Expected "all", "none" or { "default": "all" | "none", "except": [...] }.')
  }

  const listed = new Set()
  for (const entry of except) {
    if (typeof entry !== 'string') {
      problems.push(`${JSON.stringify(entry)} isn't a content type, partial or field name.`)
      continue
    }
    if (listed.has(entry)) problems.push(`"${entry}" is listed twice.`)
    listed.add(entry)
    const [owner, field, ...rest] = entry.split('.')
    if (!owners.has(owner)) {
      problems.push(`"${owner}" isn't a content type or partial with localised fields.`)
    } else if (rest.length > 0 || (field !== undefined && !owners.get(owner).has(field))) {
      problems.push(
        `"${entry}" isn't a localised field of ${owner} (it has: ${[...owners.get(owner)].join(', ')}).`,
      )
    }
  }
  for (const entry of listed) {
    const owner = entry.split('.')[0]
    if (entry !== owner && listed.has(owner)) {
      problems.push(`"${entry}" is already covered by "${owner}".`)
    }
  }

  if (problems.length > 0) {
    throw new Error(`fieldLocalisation: ${problems.join(' ')}`)
  }

  const isOn = (owner, field) =>
    (fallback === 'all') !== (listed.has(owner) || listed.has(`${owner}.${field}`))
  return { isOn, allOn: fallback === 'all' && listed.size === 0 }
}

/** Per content type, the content paths of the fields that are switched off. */
export const offPaths = (inventory, resolved) => {
  const off = new Map()
  for (const [schemaId, fields] of inventory.paths) {
    const paths = fields.filter((f) => !resolved.isOn(f.owner, f.field)).map((f) => f.path)
    if (paths.length > 0) off.set(schemaId, paths)
  }
  return off
}

/**
 * The content types whose fields change shape between two settings — what a
 * change would need migrating on a hub that already has content.
 */
export const affectedContentTypes = (inventory, before, after) =>
  [...inventory.paths]
    .filter(([, fields]) =>
      fields.some((f) => before.isOn(f.owner, f.field) !== after.isOn(f.owner, f.field)),
    )
    .map(([schemaId]) => schemaId)

// ─── Schemas (hub:import) ──────────────────────────────────────────────────

/** A localised field's plain equivalent, keeping its title, constraints and format. */
const plainField = (node, location) => {
  const { allOf = [], properties, ...rest } = node
  const isLocalisedRef = (e) => e?.$ref === LOCALIZED_STRING || e?.$ref === LOCALIZED_VALUE
  const extras = Object.assign(
    {},
    ...allOf.filter((e) => !isLocalisedRef(e) && e?.$ref === undefined),
  )
  const otherRefs = allOf.filter((e) => !isLocalisedRef(e) && e?.$ref !== undefined)
  const keep = otherRefs.length > 0 ? { allOf: otherRefs } : {}

  if (refsOf(node).includes(LOCALIZED_STRING)) {
    return { type: 'string', ...extras, ...rest, ...keep }
  }
  const inner = properties?.values?.items?.properties?.value
  if (!isObject(inner)) {
    throw new Error(
      `${location}: a localized-value field needs its inner "value" schema to become plain.`,
    )
  }
  return { ...inner, ...extras, ...rest, ...keep }
}

/**
 * The schema with this hub's switched-off fields made plain. Returns the same
 * object when nothing changes, so "all" imports byte-for-byte what it did.
 */
export const withFieldLocalisation = (schema, resolved) => {
  if (resolved.allOn) return schema
  const owner = ownerOf(schema.$id)

  const transform = (node, path, start, location) => {
    if (Array.isArray(node)) {
      let changed = false
      const out = node.map((child, i) => {
        const next = transform(child, path, start, `${location}/${i}`)
        if (next !== child) changed = true
        return next
      })
      return changed ? out : node
    }
    if (!isObject(node)) return node

    const refs = refsOf(node)
    if (refs.includes(LOCALIZED_STRING) || refs.includes(LOCALIZED_VALUE)) {
      return resolved.isOn(owner, path[start]) ? node : plainField(node, location)
    }
    const pair = refs.map(counterpartOf).find(Boolean)
    if (pair && !resolved.isOn(pair.owner, pair.field)) {
      const rewrite = (r) =>
        r.replace(`${COUNTERPART_PREFIX}${pair.field}`, `#/definitions/${pair.field}`)
      return {
        ...node,
        ...(node.$ref && { $ref: rewrite(node.$ref) }),
        ...(node.allOf && {
          allOf: node.allOf.map((e) => (e?.$ref ? { ...e, $ref: rewrite(e.$ref) } : e)),
        }),
      }
    }

    let changed = false
    const out = { ...node }
    const step = (key, child, nextPath, nextStart) => {
      const next = transform(child, nextPath, nextStart, `${location}/${key}`)
      if (next !== child) {
        changed = true
        return next
      }
      return child
    }
    if (isObject(node.properties)) {
      const props = {}
      let propsChanged = false
      for (const [key, child] of Object.entries(node.properties)) {
        props[key] = step(`properties/${key}`, child, [...path, key], start)
        if (props[key] !== child) propsChanged = true
      }
      if (propsChanged) out.properties = props
    }
    if (isObject(node.items)) out.items = step('items', node.items, [...path, '[]'], start)
    for (const key of ['allOf', 'anyOf', 'oneOf']) {
      if (Array.isArray(node[key])) out[key] = step(key, node[key], path, start)
    }
    for (const key of ['then', 'else']) {
      if (isObject(node[key])) out[key] = step(key, node[key], path, start)
    }
    // Definition fragments are fields of this owner; a `localized-*` counterpart
    // is left as it is, since consumers are pointed at the plain one instead.
    if (isObject(node.definitions) && path.length === 0) {
      const defs = {}
      let defsChanged = false
      for (const [name, def] of Object.entries(node.definitions)) {
        defs[name] = name.startsWith('localized-') ? def : step(`definitions/${name}`, def, [], 0)
        if (defs[name] !== def) defsChanged = true
      }
      if (defsChanged) out.definitions = defs
    }
    return changed ? out : node
  }

  return transform(schema, [], 0, ownerOf(schema.$id))
}

// ─── Content (hub:import:content, hub:pull:content) ────────────────────────

/** Visit the value at each of a content type's off paths in an item's body. */
const eachOffValue = (item, off, fn) => {
  const body = item?.body ?? item
  const paths = off.get(body?._meta?.schema) ?? []
  const visit = (parent, key, path) => {
    const node = parent[key]
    if (path.length === 0) {
      if (node !== undefined) fn(parent, key, node)
      return
    }
    const [head, ...rest] = path
    if (head === '[]') {
      if (Array.isArray(node)) node.forEach((_, i) => visit(node, i, rest))
    } else if (isObject(node)) {
      visit(node, head, rest)
    }
  }
  for (const path of paths) visit({ body }, 'body', path)
}

/**
 * Collapse each switched-off field to a single value, in place: the default
 * locale's value, or the first there is.
 */
export const collapseFields = (item, off, defaultLocale) => {
  let changed = false
  eachOffValue(item, off, (parent, key, node) => {
    if (!isLocalizedContent(node)) return
    const pick = node.values.find((v) => v?.locale === defaultLocale) ?? node.values[0]
    if (pick === undefined) delete parent[key]
    else parent[key] = pick.value
    changed = true
  })
  return changed
}

/**
 * Wrap each switched-off field's plain value back as the default locale's, in
 * place, so a pulled set stays fully localised and can seed any hub.
 */
export const rewrapFields = (item, off, defaultLocale) => {
  let changed = false
  eachOffValue(item, off, (parent, key, node) => {
    if (isLocalizedContent(node)) return
    parent[key] = {
      values: [{ locale: defaultLocale, value: node }],
      _meta: { schema: LOCALIZED_VALUE },
    }
    changed = true
  })
  return changed
}
