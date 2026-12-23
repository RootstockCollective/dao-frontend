import { unstable_cache } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import type { Address } from 'viem'

import { logApiError } from '@/app/api/utils/helpers'
import { AddressSchema } from '@/app/api/utils/validators'
import { resolveAddressToName } from '@/lib/rns.server'

/**
 * Names are close to immutable and shared by every visitor, so a long window costs one RNS lookup
 * (plus a Blockscout call when RNS has no name) per address per hour instead of one per browser
 * per 30 seconds.
 */
const REVALIDATE_SECONDS = 3600

/**
 * Thrown from inside the cached function to keep a degraded result out of the cache: `unstable_cache`
 * stores whatever the function returns but never a thrown error. The route catches it and still
 * answers with the name it carries.
 */
class DegradedLookup extends Error {
  constructor(readonly resolvedName: string | null) {
    super('RNS lookup degraded: not cached')
  }
}

const getCachedName = unstable_cache(
  async (address: Address) => {
    const { name, degraded } = await resolveAddressToName(address)
    // A lookup that failed along the way must not stick as "no name" for the whole window
    if (degraded) throw new DegradedLookup(name)
    // (a thrown error is never cached, a returned value is)
    return name
  },
  ['rns-address-name'],
  { revalidate: REVALIDATE_SECONDS },
)

/**
 * GET `/api/rns/:address` — resolves an address to the domain name to show for it.
 *
 * @remarks
 * RNS is asked first and Blockscout only as a fallback (see `resolveAddressToName`). The calls happen
 * here, server-side, so the browser never talks to the RPC or Blockscout and `BLOCKSCOUT_API_KEY`
 * stays private.
 *
 * @returns `{ ens_domain_name: string | null }`. A missing name is `null`, not an error — an address
 *   with no domain is the normal case, and the caller renders the raw address for it. The only
 *   error is a malformed address (400).
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ address: string }> },
): Promise<Response> {
  const { address } = await params

  const parsed = AddressSchema.safeParse(address)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid address' }, { status: 400 })
  }

  try {
    // Lowercase so the same address in any casing shares one cache entry
    const name = await getCachedName(parsed.data.toLowerCase() as Address)
    return NextResponse.json({ ens_domain_name: name })
  } catch (err) {
    // A degraded lookup is expected: answer with what it found, but keep that answer out of every cache
    if (err instanceof DegradedLookup) {
      return NextResponse.json(
        { ens_domain_name: err.resolvedName },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }
    // `resolveAddressToName` never throws, so anything else is a bug. Log it, but still answer
    // "no name" so the page shows the address and carries on.
    logApiError(err, 'rns address resolution', { address: parsed.data })
    return NextResponse.json({ ens_domain_name: null }, { headers: { 'Cache-Control': 'no-store' } })
  }
}
