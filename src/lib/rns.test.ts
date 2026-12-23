import { afterEach, describe, expect, it, vi } from 'vitest'

import { resolveRnsDomain } from './rns'

const ADDRESS = '0x3dD03d7d6c3137f1Eb7582bA5957B8a2E26f304A'

describe('resolveRnsDomain', () => {
  afterEach(() => vi.unstubAllGlobals())

  const stubFetch = (response: Promise<Response>) => {
    const fetchMock = vi.fn().mockReturnValue(response)
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('asks our own route, never the RPC', async () => {
    const fetchMock = stubFetch(Promise.resolve(Response.json({ address: ADDRESS })))

    await expect(resolveRnsDomain('alice.rsk')).resolves.toBe(ADDRESS)
    expect(fetchMock).toHaveBeenCalledWith('/api/rns/resolve/alice.rsk')
  })

  it('encodes the name so it cannot change the path', async () => {
    const fetchMock = stubFetch(Promise.resolve(Response.json({ address: null })))

    await expect(resolveRnsDomain('../x?.rsk')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('/api/rns/resolve/..%2Fx%3F.rsk')
  })

  it.each([
    ['the route fails', () => Promise.resolve(new Response('{}', { status: 503 }))],
    ['the network fails', () => Promise.reject(new Error('offline'))],
  ])('throws when %s', async (_, response) => {
    stubFetch(response())

    await expect(resolveRnsDomain('alice.rsk')).rejects.toThrow('Error resolving RNS domain')
  })
})
