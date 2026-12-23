import { isAddress } from 'viem'

/**
 * Builds the name under which RNS stores the reverse record of an address:
 * `<address without 0x, lowercase>.addr.reverse`.
 *
 * @remarks
 * Lowercase is mandatory: namehash is case-sensitive, so a differently-cased string points to a node
 * that does not exist and the lookup would silently look like "no reverse record".
 *
 * @throws If `address` is not a valid address.
 */
export const getReverseString = (address: string): string => {
  if (!isAddress(address, { strict: false })) {
    throw new Error(`Invalid address: ${address}`)
  }
  return `${address.slice(2).toLowerCase()}.addr.reverse`
}

/**
 * Resolves a `.rsk` name to an address, via our own `/api/rns/resolve/:name` route, so the browser
 * never talks to the RPC itself.
 *
 * @returns The address, or `null` when the name points nowhere.
 * @throws When the lookup itself fails, which must not read as "this name does not exist".
 */
export const resolveRnsDomain = async (domain: string): Promise<string | null> => {
  try {
    const response = await fetch(`/api/rns/resolve/${encodeURIComponent(domain)}`)
    if (!response.ok) throw new Error(`Unexpected status ${response.status}`)
    const { address } = (await response.json()) as { address: string | null }
    return address
  } catch {
    throw new Error('Error resolving RNS domain')
  }
}

/**
 * Resolves an address to its RNS/ENS domain name, via our own `/api/rns/:address` route.
 *
 * @remarks
 * Browser-only by design (it early-returns on the server and caches in `localStorage`), which is
 * precisely why it cannot call Blockscout itself: the PRO API needs a key, and a key the browser
 * can read is a leaked key. The route does the upstream call server-side and caches it for
 * everyone; the `localStorage` entry below stays as a per-visitor short-circuit.
 *
 * @returns The domain name, or `undefined` when the address has none or the lookup fails —
 *   callers render the raw address in that case, so failures stay silent on purpose.
 */
export async function getEnsDomainName(address: string): Promise<string | undefined> {
  // Check if window object exists (for server-side safety)
  if (typeof window === 'undefined') {
    return undefined
  }

  const cacheKey = `ens_${address}`

  // Check localStorage cache
  try {
    const cachedData = localStorage.getItem(cacheKey)
    if (cachedData) {
      const parsed = JSON.parse(cachedData)
      if (Date.now() - parsed.timestamp < 30000) {
        return parsed.result || undefined
      }
    }
  } catch {
    // Ignore cache read errors
  }

  try {
    const response = await fetch(`/api/rns/${address}`)

    if (!response.ok) {
      localStorage.setItem(cacheKey, JSON.stringify({ result: undefined, timestamp: Date.now() }))
      return undefined
    }

    const data = await response.json()
    const result = data?.ens_domain_name || undefined

    // Cache the result
    localStorage.setItem(cacheKey, JSON.stringify({ result, timestamp: Date.now() }))

    return result
  } catch {
    // Cache negative result on network error
    localStorage.setItem(cacheKey, JSON.stringify({ result: null, timestamp: Date.now() }))
    return undefined
  }
}

export const isRnsDomain = (domain: string) => {
  return domain.toLowerCase().trim().endsWith('.rsk')
}
