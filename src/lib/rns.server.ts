import { type Address, type Hex, isAddressEqual, zeroAddress } from 'viem'
import { namehash, normalize } from 'viem/ens'

import { RnsRegistryAbi, RnsResolverAbi } from '@/lib/abis/RnsAbi'
import { fetchBlockscoutAddressName } from '@/lib/blockscout/fetch-address-name'
import { RNS_REGISTRY_ADDRESS } from '@/lib/constants'
import { logger } from '@/lib/logger'
import { getReverseString } from '@/lib/rns'
import { publicClient } from '@/lib/viemPublicClient'

/** ERC-165 interface id of `name(bytes32)`, the function that reverse resolution needs. */
const NAME_RESOLVER_INTERFACE_ID = '0x691f3431'
/** ERC-165 interface id of `addr(bytes32)`, the function that forward resolution needs. */
const ADDR_RESOLVER_INTERFACE_ID = '0x3b3b57de'

/** Asks the registry which resolver serves `node`. Returns `null` when nobody configured it. */
async function getResolver(node: Hex): Promise<Address | null> {
  const resolver = await publicClient.readContract({
    address: RNS_REGISTRY_ADDRESS,
    abi: RnsRegistryAbi,
    functionName: 'resolver',
    args: [node],
  })
  // The registry answers with the zero address when nobody configured this node
  return isAddressEqual(resolver, zeroAddress) ? null : resolver
}

/**
 * Asks a resolver whether it implements an interface.
 * A resolver that predates ERC-165 reverts on supportsInterface, which also means "no".
 */
function resolverSupports(resolver: Address, interfaceId: Hex): Promise<boolean> {
  return publicClient
    .readContract({
      address: resolver,
      abi: RnsResolverAbi,
      functionName: 'supportsInterface',
      args: [interfaceId],
    })
    .catch(() => false)
}

/**
 * Reads the reverse record of an address straight from the RNS contracts.
 *
 * @remarks
 * Server-only: it talks to the RPC through `publicClient`. The returned name is only a *candidate*:
 * the owner of the address wrote it and nothing proves the name is theirs, so callers must verify it
 * with `verifyForward` before showing it.
 *
 * RPC failures are not caught here on purpose, so the caller can tell "no reverse record" apart from
 * "the node did not answer".
 *
 * @returns The name stored in the reverse record, or `null` when the address has no resolver, the
 *   resolver cannot answer `name()`, or the record is empty.
 */
export async function getReverseName(address: Address): Promise<string | null> {
  const node = namehash(getReverseString(address))

  const resolver = await getResolver(node)
  if (!resolver) return null
  if (!(await resolverSupports(resolver, NAME_RESOLVER_INTERFACE_ID))) return null

  const name = await publicClient.readContract({
    address: resolver,
    abi: RnsResolverAbi,
    functionName: 'name',
    args: [node],
  })
  return name || null
}

/**
 * Turns a name into its canonical form (`Alice.rsk` becomes `alice.rsk`), the only form that is
 * safe to hash, compare or show.
 *
 * @returns The normalized name, or `null` for a string that cannot be a name at all.
 */
export function normalizeName(name: string): string | null {
  try {
    return normalize(name)
  } catch {
    // `normalize` rejects strings that cannot be a name at all
    return null
  }
}

/** `namehash` does not normalize, so the name must be normalized before hashing. */
function nameNode(name: string): Hex | null {
  const normalized = normalizeName(name)
  return normalized === null ? null : namehash(normalized)
}

/** Whether two names are the same once normalized. Falls back to a case-insensitive comparison. */
function isSameName(a: string, b: string): boolean {
  return (normalizeName(a) ?? a.toLowerCase()) === (normalizeName(b) ?? b.toLowerCase())
}

/**
 * Resolves a name to the address it points to, straight from the RNS contracts.
 *
 * @remarks
 * Server-only. RPC failures are not caught here, so the caller can tell "this name points nowhere"
 * apart from "the node did not answer".
 *
 * @returns The address, or `null` when the name is not valid, has no resolver, the resolver cannot
 *   answer `addr()`, or the name points nowhere.
 */
export async function resolveNameToAddress(name: string): Promise<Address | null> {
  const node = nameNode(name)
  if (!node) return null

  const resolver = await getResolver(node)
  if (!resolver) return null
  if (!(await resolverSupports(resolver, ADDR_RESOLVER_INTERFACE_ID))) return null

  const address = await publicClient.readContract({
    address: resolver,
    abi: RnsResolverAbi,
    functionName: 'addr',
    args: [node],
  })
  return isAddressEqual(address, zeroAddress) ? null : address
}

/**
 * Confirms that `name` really points to `address`, by resolving the name forward (name to address).
 *
 * @remarks
 * The owner of an address can write any name in its reverse record, but only the owner of the name
 * controls where the name points. So a reverse result is trustworthy only if this returns `true`.
 * Addresses are compared with `isAddressEqual`, which ignores case, so Rootstock's checksum casing
 * does not matter.
 *
 * RPC failures are not caught here, same as `getReverseName`.
 *
 * @returns `true` only when the name resolves to `address`.
 */
export async function verifyForward(name: string, address: Address): Promise<boolean> {
  const resolved = await resolveNameToAddress(name)
  return resolved !== null && isAddressEqual(resolved, address)
}

export interface ResolveAddressOptions {
  /**
   * What Blockscout already answered for this address, when the caller has it from a response it
   * fetched anyway (`null`: Blockscout has no name). Given, the fallback uses it instead of asking
   * Blockscout again, which saves one request per address on lists. It is weighed exactly like a
   * freshly fetched name.
   */
  blockscoutName?: string | null
}

export interface AddressNameResult {
  /** The name to show, or `null` when neither source has one. */
  name: string | null
  /**
   * `true` when a lookup failed along the way (RNS unreachable, or Blockscout failed), so `name` may
   * be missing or unverified only because of that failure. Do not cache a degraded result.
   */
  degraded: boolean
}

/**
 * Resolves an address to the name that should be shown for it. RNS answers first; Blockscout is only
 * asked when RNS has no verified name.
 *
 * @remarks
 * Never throws: having no name is a normal result, and so is any lookup failing. Each time the
 * Blockscout fallback is reached it logs why (`reason`), so the share of addresses that need the
 * fallback can be measured from the logs.
 *
 * "This address has no name" and "a lookup failed" both give `name: null`, so `degraded` tells them
 * apart: callers that cache must skip degraded results, or a passing outage sticks as "no name".
 *
 * A verified RNS name is returned normalized, never as the reverse record spells it: the owner of
 * the address writes that record freely, so its casing or look-alike characters must not reach the
 * screen. And a name RNS has just refused is not let back in through Blockscout.
 */
export async function resolveAddressToName(
  address: Address,
  { blockscoutName }: ResolveAddressOptions = {},
): Promise<AddressNameResult> {
  let reason: 'no-reverse-record' | 'forward-check-failed' | 'rns-error'
  /** The reverse record's name, when the forward check proved it does not belong to the address. */
  let refusedName: string | undefined

  try {
    const candidate = await getReverseName(address)
    if (!candidate) {
      reason = 'no-reverse-record'
    } else {
      const name = normalizeName(candidate)
      if (name !== null && (await verifyForward(name, address))) {
        return { name, degraded: false }
      }
      reason = 'forward-check-failed'
      refusedName = candidate
    }
  } catch (err) {
    logger.warn({ err, address }, 'RNS lookup failed')
    reason = 'rns-error'
  }

  logger.info({ address, reason }, 'RNS has no verified name, asking Blockscout')
  try {
    const name = blockscoutName !== undefined ? blockscoutName : await fetchBlockscoutAddressName(address)
    // Blockscout indexes the same unverified reverse record, so it can hand back the very name the
    // forward check has just refused. That is a full answer from RNS, not a failure: no name.
    if (name && refusedName !== undefined && isSameName(name, refusedName)) {
      logger.warn({ address, name }, 'Blockscout returned the name RNS refused, ignoring it')
      return { name: null, degraded: false }
    }
    // Without RNS, a Blockscout name was not weighed against what RNS would have said
    return { name, degraded: reason === 'rns-error' }
  } catch (err) {
    logger.warn({ err, address }, 'Blockscout name lookup failed')
    return { name: null, degraded: true }
  }
}
