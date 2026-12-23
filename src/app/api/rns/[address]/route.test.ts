import { beforeEach, describe, expect, it, vi } from 'vitest'

import { logger } from '@/lib/logger'
import { resolveAddressToName } from '@/lib/rns.server'

import { GET } from './route'

const cacheConfig = vi.hoisted(() => ({ options: undefined as unknown }))

// Run the cached function straight through, and remember how it was configured
vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown, _keys: unknown, options: unknown) => {
    cacheConfig.options = options
    return fn
  },
}))
vi.mock('@/lib/rns.server', () => ({ resolveAddressToName: vi.fn() }))
vi.mock('@/lib/logger', () => {
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), child: vi.fn(() => log) }
  return { logger: log }
})

const ADDRESS = '0xa7671bd525f529b60bf9f6c28fbe5d64f2cd0d73'

const call = (address: string) =>
  GET(new Request(`https://app.test/api/rns/${address}`) as never, {
    params: Promise.resolve({ address }),
  })

describe('GET /api/rns/[address]', () => {
  beforeEach(() => {
    vi.mocked(resolveAddressToName).mockReset()
  })

  it('rejects a malformed address before resolving anything', async () => {
    const response = await call('not-an-address')

    expect(response.status).toBe(400)
    expect(resolveAddressToName).not.toHaveBeenCalled()
  })

  it('returns the resolved domain name', async () => {
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: 'alice.rsk', degraded: false })

    const response = await call(ADDRESS)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ens_domain_name: 'alice.rsk' })
  })

  it('reports an address with no domain as null rather than an error', async () => {
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: null, degraded: false })

    const response = await call(ADDRESS)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ens_domain_name: null })
  })

  it('looks the address up in lowercase, so every casing shares one cache entry', async () => {
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: null, degraded: false })

    await call('0xA7671BD525F529B60BF9F6C28FBE5D64F2CD0D73')

    expect(resolveAddressToName).toHaveBeenCalledWith(ADDRESS)
  })

  it('answers a degraded lookup but keeps it out of every cache', async () => {
    // e.g. Blockscout failed: the null is not "this address has no name", so it must not stick
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: null, degraded: true })

    const response = await call(ADDRESS)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ens_domain_name: null })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('still returns the name a degraded lookup found, uncached', async () => {
    // RNS was unreachable but Blockscout answered
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: 'bob.rsk', degraded: true })

    const response = await call(ADDRESS)

    await expect(response.json()).resolves.toEqual({ ens_domain_name: 'bob.rsk' })
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('does not mark a complete lookup as uncacheable', async () => {
    vi.mocked(resolveAddressToName).mockResolvedValue({ name: 'alice.rsk', degraded: false })

    const response = await call(ADDRESS)

    expect(response.headers.get('Cache-Control')).toBeNull()
  })

  it('answers "no name" and logs when something unexpected throws', async () => {
    vi.mocked(resolveAddressToName).mockRejectedValue(new Error('boom'))

    const response = await call(ADDRESS)

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ens_domain_name: null })
    // That answer comes from a failure, so it must never be cached
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(logger.child({}).error).toHaveBeenCalled()
  })

  it('caches names for one hour', () => {
    expect(cacheConfig.options).toEqual({ revalidate: 3600 })
  })
})
