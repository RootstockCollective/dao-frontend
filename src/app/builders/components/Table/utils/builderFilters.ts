import { Builder } from '@/app/collective-rewards/types'
import {
  isBuilderActive,
  isBuilderDeactivated,
  isBuilderInProgress,
  isBuilderKycRevoked,
  isBuilderPaused,
  isBuilderSelfPaused,
} from '@/app/collective-rewards/utils'

import { BuilderFilterOptionId } from '../BuilderFilterDropdown'

/**
 * @param builder builder to evaluate
 * @param userBacking on-chain allocation of the connected user on the builder (0n when disconnected)
 */
export type BuilderFilter = (builder: Builder, userBacking?: bigint) => boolean

/**
 * KYC-revoked builders are hidden from the list, they can only be found through the "Revoked Builders" filter.
 * Backers that still have an allocation on a revoked builder keep seeing it, so they can withdraw their backing.
 */
export const isRevokedBuilderHidden: BuilderFilter = (builder, userBacking = 0n) =>
  isBuilderKycRevoked(builder.stateFlags) && userBacking <= 0n

// Shared filter functions for builders
export const filterActive: BuilderFilter = builder => isBuilderActive(builder.stateFlags)
export const filterDeactivated: BuilderFilter = (builder, userBacking) =>
  isBuilderDeactivated(builder) && !isRevokedBuilderHidden(builder, userBacking)
export const filterKycRevoked: BuilderFilter = builder => isBuilderKycRevoked(builder.stateFlags)
export const filterPaused: BuilderFilter = (builder, userBacking) =>
  (isBuilderPaused(builder.stateFlags) || isBuilderSelfPaused(builder.stateFlags)) &&
  !isRevokedBuilderHidden(builder, userBacking)
export const filterInProgress: BuilderFilter = builder => isBuilderInProgress(builder)
export const filterAll: BuilderFilter = (builder, userBacking) =>
  !isRevokedBuilderHidden(builder, userBacking)

// Centralized filter map to avoid duplication
export const builderFilterMap: Record<BuilderFilterOptionId, BuilderFilter> = {
  active: filterActive,
  deactivated: filterDeactivated,
  kycRevoked: filterKycRevoked,
  paused: filterPaused,
  inProgress: filterInProgress,
  all: filterAll,
}
