/** The commercetools `ProductSource` adapter (ADR-0018). */

export { CommercetoolsClient } from './client'
export type { CommercetoolsClientConfig, FetchLike } from './client'
export { CommercetoolsProductSource } from './CommercetoolsProductSource'
export { listCustomerGroups } from './customer-groups'
export type { CustomerGroupSummary } from './customer-groups'
export type { CommercetoolsProductSourceOptions } from './CommercetoolsProductSource'
export {
  makeCommercetoolsClient,
  makeCommercetoolsProductSource,
  resolveCommercetoolsConfig,
} from './config'
export type { CommercetoolsEnvConfig } from './config'
export { mapProjection } from './mapProjection'
