/**
 * Hierarchy menus in the visualisation pane. A menu's items live in its
 * hierarchy tree, not in the item being edited, so the route fetches each tree
 * on the server and the client puts its items back into the live model.
 */

import { HIERARCHY_MENU_SCHEMA } from '@amplience/frontend-starter-components/registry'

type MenuMeta = {
  readonly schema?: unknown
  readonly deliveryId?: unknown
  readonly deliveryKey?: unknown
  readonly deliveryKeys?: { readonly values?: readonly { readonly value?: unknown }[] }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const menuMeta = (node: unknown): MenuMeta | undefined => {
  const meta = isRecord(node) ? (node._meta as MenuMeta | undefined) : undefined
  return meta?.schema === HIERARCHY_MENU_SCHEMA ? meta : undefined
}

/** `[deliveryId, deliveryKey]` for every hierarchy menu in `content`. */
export const findHierarchyMenus = (content: unknown): readonly (readonly [string, string])[] => {
  const found: (readonly [string, string])[] = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!isRecord(node)) return
    const meta = menuMeta(node)
    const key = meta?.deliveryKeys?.values?.[0]?.value ?? meta?.deliveryKey
    if (typeof meta?.deliveryId === 'string' && typeof key === 'string') {
      found.push([meta.deliveryId, key])
    }
    Object.values(node).forEach(walk)
  }
  walk(content)
  return found
}

/** `model` with each hierarchy menu's `items` taken from its fetched tree, by delivery ID. */
export const withHierarchyMenus = <T>(
  model: T,
  menus: ReadonlyMap<string, readonly unknown[]>,
): T => {
  if (menus.size === 0) return model
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(visit)
    if (!isRecord(node)) return node
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) out[key] = visit(value)
    const id = menuMeta(node)?.deliveryId
    const items = typeof id === 'string' ? menus.get(id) : undefined
    return items === undefined ? out : { ...out, items }
  }
  return visit(model) as T
}
