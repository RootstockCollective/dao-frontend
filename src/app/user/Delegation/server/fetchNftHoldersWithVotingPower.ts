'use server'

import { unstable_cache } from 'next/cache'
import { type Address, formatEther } from 'viem'

import { isDeniedDelegate } from '@/app/delegate/lib/utils'
import { fetchNftHoldersOfAddress } from '@/app/user/Balances/actions'
import Big from '@/lib/big'
import { OG_CONTRIBUTORS_NFT_ADDRESS } from '@/lib/constants'
import { stRif } from '@/lib/contracts'
import { resolveAddressToName } from '@/lib/rns.server'
import { publicClient } from '@/lib/viemPublicClient'

async function fetchNftHoldersShepherds() {
  const holders = await fetchNftHoldersOfAddress(OG_CONTRIBUTORS_NFT_ADDRESS, null)

  // Clean the data from any duplicates
  const holdersToUse = holders.items.reduce<Record<string, (typeof holders.items)[0]>>(
    (previous, current) => {
      if (!isDeniedDelegate(current.owner)) {
        previous[current.owner] = current
      }
      return previous
    },
    {},
  )
  return await Promise.all(
    Object.values(holdersToUse).map(async holder => {
      // Not `holder.ens_domain_name` as is: Blockscout's list name is unverified. The lookup asks RNS
      // first and never throws. The list name is handed over as the Blockscout fallback, so no holder
      // costs a second Blockscout request for an answer this list already carries.
      const { name } = await resolveAddressToName(holder.owner as Address, {
        blockscoutName: holder.ens_domain_name ?? null,
      })
      return { address: holder.owner, RNS: name, imageIpfs: holder.image_url }
    }),
  )
}

async function getNftHoldersShepherds() {
  const holders = await fetchNftHoldersShepherds()

  // Prepare contract calls to fetch voting power
  const stRifContractCalls = holders.map(({ address }) => ({
    ...stRif,
    functionName: 'getVotes',
    args: [address.toLowerCase()],
  }))

  const votingPowerResults = await publicClient.multicall({ contracts: stRifContractCalls })

  return holders.map((holder, i) => {
    const votingPower = BigInt(votingPowerResults[i]?.result?.toString() || '0')
    const formatted = Big(formatEther(votingPower)).floor().toNumber()
    return {
      ...holder,
      votingPower: formatted,
    }
  })
}

export const getCachedNftHoldersShepherds = unstable_cache(getNftHoldersShepherds, ['nft_shepherds'], {
  revalidate: 60, // Every 60 seconds
  tags: ['nft_shepherds'],
})
