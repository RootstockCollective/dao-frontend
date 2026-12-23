import { type Address, zeroAddress } from 'viem'
import { namehash } from 'viem/ens'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchBlockscoutAddressName } from '@/lib/blockscout/fetch-address-name'
import { publicClient } from '@/lib/viemPublicClient'

import { resolveAddressToName, resolveNameToAddress } from './rns.server'

vi.mock('@/lib/constants', () => ({
  RNS_REGISTRY_ADDRESS: '0x7d284aaac6e925aad802a53c0c69efe3764597b8',
  NODE_URL: 'http://rpc.test',
}))
vi.mock('@/lib/viemPublicClient', () => ({ publicClient: { readContract: vi.fn() } }))
vi.mock('@/lib/blockscout/fetch-address-name', () => ({ fetchBlockscoutAddressName: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))

const ADDRESS: Address = '0x3dD03d7d6c3137f1Eb7582bA5957B8a2E26f304A'
const OTHER: Address = '0x00000000000000000000000000000000000000ab'
const RESOLVER: Address = '0x00000000000000000000000000000000000000cd'

interface Chain {
  resolver?: Address
  supportsInterface?: boolean | Error
  name?: string
  addr?: Address
}

/** Fakes the RNS contracts. By default the address has a reverse record that verifies forward. */
const mockChain = ({
  resolver = RESOLVER,
  supportsInterface = true,
  name = 'alice.rsk',
  addr = ADDRESS,
}: Chain = {}) => {
  const answers: Record<string, unknown> = { resolver, supportsInterface, name, addr }
  vi.mocked(publicClient.readContract).mockImplementation((async ({
    functionName,
  }: {
    functionName: string
  }) => {
    const answer = answers[functionName]
    if (answer instanceof Error) throw answer
    return answer
  }) as never)
}

const calledFunctions = () =>
  vi.mocked(publicClient.readContract).mock.calls.map(([call]) => call.functionName)

beforeEach(() => {
  vi.mocked(publicClient.readContract).mockReset()
  vi.mocked(fetchBlockscoutAddressName).mockReset()
  vi.mocked(fetchBlockscoutAddressName).mockResolvedValue('from-blockscout.rsk')
})

describe('resolveAddressToName: RNS reverse lookup', () => {
  it('returns a verified RNS name without calling Blockscout', async () => {
    mockChain()

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: 'alice.rsk', degraded: false })
    expect(fetchBlockscoutAddressName).not.toHaveBeenCalled()
  })

  it('reads the reverse node of the address in lowercase and without 0x', async () => {
    mockChain()

    await resolveAddressToName(ADDRESS)

    const [firstCall] = vi.mocked(publicClient.readContract).mock.calls[0]
    expect(firstCall.args).toEqual([namehash('3dd03d7d6c3137f1eb7582ba5957b8a2e26f304a.addr.reverse')])
  })

  it('falls back when the address has no resolver', async () => {
    mockChain({ resolver: zeroAddress })

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({
      name: 'from-blockscout.rsk',
      degraded: false,
    })
    expect(calledFunctions()).toEqual(['resolver'])
  })

  it.each([
    ['says it does not support name()', false],
    ['reverts on supportsInterface', new Error('execution reverted')],
  ])('falls back without asking for a name when the resolver %s', async (_, supportsInterface) => {
    mockChain({ supportsInterface })

    await expect(resolveAddressToName(ADDRESS)).resolves.toMatchObject({ name: 'from-blockscout.rsk' })
    expect(calledFunctions()).not.toContain('name')
  })

  it('returns the name normalized, not as the reverse record spells it', async () => {
    mockChain({ name: 'Alice.RSK' })

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: 'alice.rsk', degraded: false })
  })

  it('falls back without a forward check when the reverse record cannot be a name', async () => {
    mockChain({ name: 'a_b..rsk' })

    await expect(resolveAddressToName(ADDRESS)).resolves.toMatchObject({ name: 'from-blockscout.rsk' })
    expect(calledFunctions()).not.toContain('addr')
  })

  it.each(['impostor.rsk', 'Impostor.RSK'])(
    'does not let a refused reverse name back in when Blockscout returns it as %s',
    async blockscoutName => {
      mockChain({ name: 'impostor.rsk', addr: OTHER })
      vi.mocked(fetchBlockscoutAddressName).mockResolvedValue(blockscoutName)

      // RNS answered in full, so this "no name" is not degraded and may be cached
      await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: null, degraded: false })
    },
  )

  it('still takes a different name from Blockscout after refusing the reverse one', async () => {
    mockChain({ name: 'impostor.rsk', addr: OTHER })

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({
      name: 'from-blockscout.rsk',
      degraded: false,
    })
  })

  it('never returns a reverse name that points to another address', async () => {
    mockChain({ name: 'impostor.rsk', addr: OTHER })
    vi.mocked(fetchBlockscoutAddressName).mockResolvedValue(null)

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: null, degraded: false })
    expect(fetchBlockscoutAddressName).toHaveBeenCalledWith(ADDRESS)
  })
})

describe('resolveAddressToName: Blockscout fallback', () => {
  beforeEach(() => mockChain({ resolver: zeroAddress }))

  it('uses the name Blockscout has', async () => {
    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({
      name: 'from-blockscout.rsk',
      degraded: false,
    })
  })

  it('reports no name when Blockscout has none', async () => {
    vi.mocked(fetchBlockscoutAddressName).mockResolvedValue(null)

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: null, degraded: false })
  })

  it('reports no name, marked as degraded, when Blockscout fails', async () => {
    vi.mocked(fetchBlockscoutAddressName).mockRejectedValue(new Error('429'))

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({ name: null, degraded: true })
  })

  it('uses a name the caller already has from Blockscout instead of asking again', async () => {
    await expect(resolveAddressToName(ADDRESS, { blockscoutName: 'listed.rsk' })).resolves.toEqual({
      name: 'listed.rsk',
      degraded: false,
    })
    expect(fetchBlockscoutAddressName).not.toHaveBeenCalled()
  })

  it('takes a null from the caller as "Blockscout has no name", without asking again', async () => {
    await expect(resolveAddressToName(ADDRESS, { blockscoutName: null })).resolves.toEqual({
      name: null,
      degraded: false,
    })
    expect(fetchBlockscoutAddressName).not.toHaveBeenCalled()
  })

  it('marks a Blockscout name as degraded when RNS could not be read', async () => {
    mockChain({ resolver: new Error('RPC down') as never })

    await expect(resolveAddressToName(ADDRESS)).resolves.toEqual({
      name: 'from-blockscout.rsk',
      degraded: true,
    })
  })
})

describe('resolveNameToAddress', () => {
  it('returns the address the name points to', async () => {
    mockChain()

    await expect(resolveNameToAddress('alice.rsk')).resolves.toBe(ADDRESS)
  })

  it('normalizes the name, so any casing reads the same node', async () => {
    mockChain()

    await resolveNameToAddress('Alice.RSK')

    const [firstCall] = vi.mocked(publicClient.readContract).mock.calls[0]
    expect(firstCall.args).toEqual([namehash('alice.rsk')])
  })

  it.each<[string, Chain]>([
    ['has no resolver', { resolver: zeroAddress }],
    ['has a resolver that cannot answer addr()', { supportsInterface: false }],
    ['points to the zero address', { addr: zeroAddress }],
  ])('returns null when the name %s', async (_, chain) => {
    mockChain(chain)

    await expect(resolveNameToAddress('alice.rsk')).resolves.toBeNull()
  })

  it('returns null for a string that cannot be a name, without reading the chain', async () => {
    mockChain()

    await expect(resolveNameToAddress('a_b..rsk')).resolves.toBeNull()
    expect(publicClient.readContract).not.toHaveBeenCalled()
  })

  it('lets an RPC failure through, so it does not read as "no such name"', async () => {
    mockChain({ resolver: new Error('RPC down') as never })

    await expect(resolveNameToAddress('alice.rsk')).rejects.toThrow('RPC down')
  })
})
