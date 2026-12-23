import { describe, it, expect, vi, beforeEach } from 'vitest'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { NextRequest } from 'next/server'

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(),
}))

import { config, proxy } from './proxy'
import { checkRateLimit } from '@/lib/rateLimit'

const mockedCheckRateLimit = vi.mocked(checkRateLimit)

function createRequest(path: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers,
  })
}

function allowedResult(limit = 5, remaining = 4) {
  return { success: true, limit, remaining, resetMs: 60_000 }
}

function rejectedResult(limit = 5, resetMs = 30_000) {
  return { success: false, limit, remaining: 0, resetMs }
}

describe('proxy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('rate limit enforcement', () => {
    it('returns 429 when rate limit is exceeded', () => {
      mockedCheckRateLimit.mockReturnValue(rejectedResult())

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.status).toBe(429)
    })

    it('includes Retry-After header (in seconds, rounded up) on 429', () => {
      mockedCheckRateLimit.mockReturnValue(rejectedResult(5, 45_500))

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.headers.get('Retry-After')).toBe('46')
    })

    it('includes rate limit headers on 429', () => {
      mockedCheckRateLimit.mockReturnValue(rejectedResult(5))

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.headers.get('X-RateLimit-Limit')).toBe('5')
      expect(response.headers.get('X-RateLimit-Remaining')).toBe('0')
    })

    it('returns error message in JSON body on 429', async () => {
      mockedCheckRateLimit.mockReturnValue(rejectedResult())

      const response = proxy(createRequest('/api/auth/login'))
      const body = await response.json()

      expect(body.error).toBe('Too many requests. Please try again later.')
    })
  })

  describe('successful requests', () => {
    it('passes through when rate limit is not exceeded', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.status).toBe(200)
    })

    it('includes rate limit headers on successful responses', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(5, 3))

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.headers.get('X-RateLimit-Limit')).toBe('5')
      expect(response.headers.get('X-RateLimit-Remaining')).toBe('3')
    })
  })

  describe('route matching', () => {
    it('applies rate limiting to /api/auth/challenge', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/challenge'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'auth_challenge', {
        limit: 5,
        windowMs: 60_000,
      })
    })

    it('applies rate limiting to /api/auth/login', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'auth_login', {
        limit: 5,
        windowMs: 60_000,
      })
    })

    it('applies rate limiting to /api/auth/verify with higher limit', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(20, 19))

      proxy(createRequest('/api/auth/verify'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'auth_verify', {
        limit: 20,
        windowMs: 60_000,
      })
    })

    it('passes through for unknown auth sub-routes without rate limiting', () => {
      const response = proxy(createRequest('/api/auth/unknown'))

      expect(response.status).toBe(200)
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it.each([
      '/api/gauges/notify-reward',
      '/api/gauges/backer-rewards-claimed',
      '/api/gauges/0xabcdef0123456789abcdef0123456789abcdef01/builder-rewards-claimed',
    ])('applies the shared gauges limit to %s', path => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(120, 119))

      proxy(createRequest(path))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'gauges', {
        limit: 120,
        windowMs: 60_000,
      })
    })

    it('applies the RNS resolve limit to a name lookup', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(60, 59))

      proxy(createRequest('/api/rns/resolve/alice.rsk'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'rns_resolve', {
        limit: 60,
        windowMs: 60_000,
      })
    })

    it('leaves the cached address-to-name route without a limit', () => {
      const response = proxy(createRequest('/api/rns/0xabcdef0123456789abcdef0123456789abcdef01'))

      expect(response.status).toBe(200)
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it('does not match a path that only starts with the gauges prefix text', () => {
      const response = proxy(createRequest('/api/gaugesX'))

      expect(response.status).toBe(200)
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it.each(['/api/cycles', '/api/cycles/backers', '/api/cycles/rewards-distributed'])(
      'applies the shared cycles limit to %s',
      path => {
        mockedCheckRateLimit.mockReturnValue(allowedResult(120, 119))

        proxy(createRequest(path))

        expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'cycles', {
          limit: 120,
          windowMs: 60_000,
        })
      },
    )

    it('does not match a path that only starts with the cycles prefix text', () => {
      const response = proxy(createRequest('/api/cyclesX'))

      expect(response.status).toBe(200)
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it.each([
      '/api/backers',
      '/api/builders',
      '/api/backers/0xabcdef0123456789abcdef0123456789abcdef01/tx-history/context',
      '/api/allocations/daily',
    ])('applies the shared database-read limit to %s', path => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(120, 119))

      proxy(createRequest(path))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'db_read', {
        limit: 120,
        windowMs: 60_000,
      })
    })

    it('limits logout like the other auth routes', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult(20, 19))

      proxy(createRequest('/api/auth/logout'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(expect.any(String), 'auth_logout', {
        limit: 20,
        windowMs: 60_000,
      })
    })

    it('passes through for non-auth API routes without rate limiting', () => {
      const response = proxy(createRequest('/api/like'))

      expect(response.status).toBe(200)
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })
  })

  describe('content security policy', () => {
    const scriptSrcOf = (policy: string | null) =>
      policy
        ?.split('; ')
        .find(directive => directive.startsWith('script-src '))
        ?.split(' ')
        .slice(1)

    it('sends a nonce-based policy on page requests', () => {
      const response = proxy(createRequest('/proposals'))
      const policy = response.headers.get('Content-Security-Policy')
      const nonce = response.headers.get('x-middleware-request-x-nonce')

      expect(nonce).toBeTruthy()
      expect(scriptSrcOf(policy)).toEqual(["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"])
      expect(policy).toContain("object-src 'none'")
      expect(policy).toContain("base-uri 'self'")
      expect(policy).toContain("frame-ancestors 'none'")
      expect(policy).not.toContain('unsafe-inline')
    })

    it('passes the same policy to the render so Next.js can nonce its scripts', () => {
      const response = proxy(createRequest('/'))

      expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(
        response.headers.get('Content-Security-Policy'),
      )
    })

    it('uses a fresh nonce for every request', () => {
      const first = proxy(createRequest('/')).headers.get('x-middleware-request-x-nonce')
      const second = proxy(createRequest('/')).headers.get('x-middleware-request-x-nonce')

      expect(first).not.toBe(second)
    })

    it("allows 'unsafe-eval' only in development", () => {
      vi.stubEnv('NODE_ENV', 'development')
      try {
        const policy = proxy(createRequest('/')).headers.get('Content-Security-Policy')

        expect(scriptSrcOf(policy)).toContain("'unsafe-eval'")
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('does not rate limit page requests', () => {
      proxy(createRequest('/proposals'))

      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it('leaves API responses without a policy', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      const response = proxy(createRequest('/api/auth/login'))

      expect(response.headers.get('Content-Security-Policy')).toBeNull()
    })
  })

  describe('matcher', () => {
    it.each([
      '/',
      '/proposals/123',
      '/communities',
      '/api/auth/login',
      '/api/gauges/notify-reward',
      '/api/backers',
      '/api/builders',
      '/api/allocations/daily',
      '/api/rns/resolve/alice.rsk',
      '/ingest/e',
      '/monitoring',
    ])('runs on %s', url => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true)
    })

    it.each([
      '/api/like',
      '/api/rns/0xabcdef0123456789abcdef0123456789abcdef01',
      '/_next/static/chunks/main.js',
      '/_next/image',
      '/images/logo.png',
      '/fonts/font.woff2',
      '/favicon.ico',
    ])('skips %s', url => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
    })

    it('skips router prefetches', () => {
      expect(
        unstable_doesMiddlewareMatch({ config, url: '/proposals', headers: { 'next-router-prefetch': '1' } }),
      ).toBe(false)
    })
  })

  describe('IP extraction', () => {
    it('extracts IP from x-forwarded-for header', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login', { 'x-forwarded-for': '203.0.113.50' }))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(
        '203.0.113.50',
        expect.any(String),
        expect.any(Object),
      )
    })

    it('uses the last hop of a multi-hop x-forwarded-for chain, the one the load balancer appended', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(
        createRequest('/api/auth/login', { 'x-forwarded-for': '203.0.113.50, 70.41.3.18, 150.172.238.178' }),
      )

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(
        '150.172.238.178',
        expect.any(String),
        expect.any(Object),
      )
    })

    it('ignores a spoofed x-forwarded-for prefix and keys on the address the proxy saw', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login', { 'x-forwarded-for': 'attacker-bucket-1, 198.51.100.7' }))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(
        '198.51.100.7',
        expect.any(String),
        expect.any(Object),
      )
    })

    it('does not use a non-IP value as a rate-limit key', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login', { 'x-forwarded-for': 'x'.repeat(4096), 'x-real-ip': 'nope' }))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith('127.0.0.1', expect.any(String), expect.any(Object))
    })

    it('accepts an IPv6 address', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login', { 'x-forwarded-for': '2001:db8::1' }))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith('2001:db8::1', expect.any(String), expect.any(Object))
    })

    it('falls back to x-real-ip when x-forwarded-for is absent', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login', { 'x-real-ip': '198.51.100.14' }))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith(
        '198.51.100.14',
        expect.any(String),
        expect.any(Object),
      )
    })

    it('falls back to 127.0.0.1 when no IP headers are present', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      proxy(createRequest('/api/auth/login'))

      expect(mockedCheckRateLimit).toHaveBeenCalledWith('127.0.0.1', expect.any(String), expect.any(Object))
    })
  })

  describe('third-party rewrites', () => {
    const rewrittenPaths = ['/ingest/e/', '/ingest/flags/', '/ingest/static/array.js', '/monitoring']

    it.each(rewrittenPaths)('forwards %s without the cookie header', path => {
      const response = proxy(
        createRequest(path, {
          cookie: 'auth-token=session-jwt; ph_phc_test_posthog=1',
          'user-agent': 'vitest',
        }),
      )

      expect(response.headers.get('x-middleware-override-headers')?.split(',')).not.toContain('cookie')
      expect(response.headers.get('x-middleware-request-cookie')).toBeNull()
      expect(response.headers.get('x-middleware-request-user-agent')).toBe('vitest')
      expect(mockedCheckRateLimit).not.toHaveBeenCalled()
    })

    it('leaves the cookie on routes the app serves', () => {
      mockedCheckRateLimit.mockReturnValue(allowedResult())

      const response = proxy(createRequest('/api/auth/verify', { cookie: 'auth-token=session-jwt' }))

      expect(response.headers.get('x-middleware-override-headers')).toBeNull()
    })
  })
})
