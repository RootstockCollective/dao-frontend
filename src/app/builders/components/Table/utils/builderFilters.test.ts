import { describe, expect, it } from 'vitest'

import { Builder, BuilderStateFlags } from '@/app/collective-rewards/types'

import { builderFilterMap, isRevokedBuilderHidden } from './builderFilters'

const GAUGE = '0x0000000000000000000000000000000000000002'

const createBuilder = (stateFlags: Partial<BuilderStateFlags>, gauge: Builder['gauge'] = GAUGE): Builder => ({
  address: '0x0000000000000000000000000000000000000001',
  builderName: 'builder',
  proposal: { id: 1n, name: 'proposal', description: 'description', date: 'January 01, 2025' },
  gauge,
  stateFlags: {
    initialized: true,
    kycApproved: true,
    communityApproved: true,
    kycPaused: false,
    selfPaused: false,
    ...stateFlags,
  },
})

const active = createBuilder({})
const deactivated = createBuilder({ communityApproved: false })
const revoked = createBuilder({ kycApproved: false })
const revokedAndDeactivated = createBuilder({ kycApproved: false, communityApproved: false })
const revokedAndPaused = createBuilder({ kycApproved: false, kycPaused: true })
const paused = createBuilder({ kycPaused: true })

describe('builderFilters', () => {
  describe('isRevokedBuilderHidden', () => {
    it('hides KYC revoked builders when the user has no backing on them', () => {
      expect(isRevokedBuilderHidden(revoked)).toBe(true)
      expect(isRevokedBuilderHidden(revoked, 0n)).toBe(true)
      expect(isRevokedBuilderHidden(revokedAndDeactivated, 0n)).toBe(true)
    })

    it('keeps KYC revoked builders visible for their backers', () => {
      expect(isRevokedBuilderHidden(revoked, 1n)).toBe(false)
      expect(isRevokedBuilderHidden(revokedAndDeactivated, 1n)).toBe(false)
    })

    it('never hides builders that are not KYC revoked', () => {
      expect(isRevokedBuilderHidden(active)).toBe(false)
      expect(isRevokedBuilderHidden(deactivated)).toBe(false)
      expect(isRevokedBuilderHidden(paused)).toBe(false)
    })
  })

  describe('all', () => {
    it('excludes KYC revoked builders without user backing', () => {
      const builders = [active, deactivated, paused, revoked, revokedAndDeactivated]
      expect(builders.filter(builder => builderFilterMap.all(builder, 0n))).toEqual([
        active,
        deactivated,
        paused,
      ])
    })

    it('includes KYC revoked builders backed by the user', () => {
      expect(builderFilterMap.all(revoked, 1n)).toBe(true)
      expect(builderFilterMap.all(revokedAndDeactivated, 1n)).toBe(true)
    })
  })

  describe('deactivated', () => {
    it('includes deactivated builders that are still KYC approved', () => {
      expect(builderFilterMap.deactivated(deactivated)).toBe(true)
    })

    it('excludes deactivated builders that are KYC revoked unless the user backs them', () => {
      expect(builderFilterMap.deactivated(revokedAndDeactivated)).toBe(false)
      expect(builderFilterMap.deactivated(revokedAndDeactivated, 1n)).toBe(true)
    })
  })

  describe('paused', () => {
    it('includes paused builders that are still KYC approved', () => {
      expect(builderFilterMap.paused(paused)).toBe(true)
    })

    it('excludes paused builders that are KYC revoked unless the user backs them', () => {
      expect(builderFilterMap.paused(revokedAndPaused)).toBe(false)
      expect(builderFilterMap.paused(revokedAndPaused, 1n)).toBe(true)
    })
  })

  describe('kycRevoked', () => {
    it('always lists KYC revoked builders, regardless of the user backing', () => {
      expect(builderFilterMap.kycRevoked(revoked)).toBe(true)
      expect(builderFilterMap.kycRevoked(revokedAndDeactivated, 0n)).toBe(true)
      expect(builderFilterMap.kycRevoked(active)).toBe(false)
    })
  })

  describe('active', () => {
    it('is not affected by the revoked rule', () => {
      expect(builderFilterMap.active(active)).toBe(true)
      expect(builderFilterMap.active(revoked, 1n)).toBe(false)
    })
  })
})
