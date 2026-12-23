import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resolveNameToAddress } from '@/lib/rns.server'

import { GET } from './route'

vi.mock('@/lib/rns.server', () => ({ resolveNameToAddress: vi.fn() }))
vi.mock('@/lib/logger', () => {
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), child: vi.fn(() => log) }
  return { logger: log }
})

const ADDRESS = '0x3dD03d7d6c3137f1Eb7582bA5957B8a2E26f304A'

const call = (name: string) =>
  GET(new Request(`https://app.test/api/rns/resolve/${name}`) as never, {
    params: Promise.resolve({ name }),
  })

describe('GET /api/rns/resolve/[name]', () => {
  beforeEach(() => {
    vi.mocked(resolveNameToAddress).mockReset()
  })

  it('returns the address, never cached', async () => {
    vi.mocked(resolveNameToAddress).mockResolvedValue(ADDRESS)

    const response = await call('alice.rsk')

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    await expect(response.json()).resolves.toEqual({ address: ADDRESS })
  })

  it('answers null when the name points nowhere', async () => {
    vi.mocked(resolveNameToAddress).mockResolvedValue(null)

    await expect((await call('nobody.rsk')).json()).resolves.toEqual({ address: null })
  })

  it.each(['alice', 'alice.eth', '.rsk', `${'a'.repeat(252)}.rsk`])(
    'rejects %s before resolving anything',
    async name => {
      const response = await call(name)

      expect(response.status).toBe(400)
      expect(resolveNameToAddress).not.toHaveBeenCalled()
    },
  )

  it('reports a failed lookup as 503, not as a missing name', async () => {
    vi.mocked(resolveNameToAddress).mockRejectedValue(new Error('RPC down'))

    const response = await call('alice.rsk')

    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })
})
