/**
 * commercetools Customer Groups, read as audiences (ADR-0029).
 *
 * Only the key and name of each group: content refers to an audience by key,
 * so a group without one can't be targeted and is left out. Read-only, and
 * needs the `view_customer_groups` scope.
 */

import type { CommercetoolsClient } from './client'

type CtCustomerGroup = { readonly id: string; readonly key?: string; readonly name: string }

/** A customer group as an audience: what content refers to, and what editors see. */
export type CustomerGroupSummary = { readonly key: string; readonly name: string }

/** Every keyed customer group in the project, in id order. */
export const listCustomerGroups = async (
  client: CommercetoolsClient,
): Promise<readonly CustomerGroupSummary[]> => {
  const groups = await client.getAll<CtCustomerGroup>('/customer-groups')
  return groups.flatMap(({ key, name }) => (key ? [{ key, name }] : []))
}
