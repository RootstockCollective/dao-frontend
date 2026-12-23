import type { Address } from 'viem'

import { buildBlockscoutRestRequest } from './blockscout-api'

/** Same one-hour window the `/api/rns/[address]` route has always used for this lookup. */
const REVALIDATE_SECONDS = 3600

interface BlockscoutAddressResponse {
  ens_domain_name?: string | null
}

/**
 * Asks Blockscout for the domain name it has indexed for an address.
 *
 * @remarks
 * Server-only: it needs `BLOCKSCOUT_API_KEY`. Blockscout's name comes from its own index, not from
 * RNS, so it can be stale or missing; use it only as a fallback behind the RNS lookup.
 *
 * @returns The name, or `null` when Blockscout has none. A 404 means it has never seen the address,
 *   which is not an error.
 * @throws When Blockscout fails (rate limit, outage, missing configuration), so the caller can
 *   decide what to do and log why.
 */
export async function fetchBlockscoutAddressName(address: Address): Promise<string | null> {
  const { url, headers } = buildBlockscoutRestRequest(`addresses/${address}`)
  const response = await fetch(url, { headers, next: { revalidate: REVALIDATE_SECONDS } })

  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`Blockscout address lookup failed with status ${response.status}`)
  }

  const data = (await response.json()) as BlockscoutAddressResponse
  return data?.ens_domain_name ?? null
}
