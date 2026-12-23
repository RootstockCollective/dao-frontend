import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

import { logApiError } from '@/app/api/utils/helpers'
import { resolveNameToAddress } from '@/lib/rns.server'

/** 255 is the longest a domain name can be; only `.rsk` names live in RNS. */
const RskNameSchema = z
  .string()
  .max(255)
  .regex(/^.+\.rsk$/i)

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * GET `/api/rns/resolve/:name` — resolves a `.rsk` name to the address it points to.
 *
 * @remarks
 * Never cached: people act on this address (delegating, transferring), so a name that just moved to
 * another address must not keep answering with the old one.
 *
 * @returns `{ address: string | null }`, `null` when the name points nowhere. A malformed name is a
 *   400, and a failed lookup a 503 — not `null`, which would claim the name does not exist.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ name: string }> },
): Promise<Response> {
  const { name } = await params

  const parsed = RskNameSchema.safeParse(name)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid RNS domain' }, { status: 400, headers: NO_STORE })
  }

  try {
    const address = await resolveNameToAddress(parsed.data)
    return NextResponse.json({ address }, { headers: NO_STORE })
  } catch (err) {
    logApiError(err, 'rns name resolution', { name: parsed.data })
    return NextResponse.json({ error: 'Failed to resolve RNS domain' }, { status: 503, headers: NO_STORE })
  }
}
