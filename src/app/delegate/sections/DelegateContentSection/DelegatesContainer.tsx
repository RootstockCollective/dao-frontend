import { produce } from 'immer'
import { debounce } from 'lodash'
import { ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Address, isAddress } from 'viem'

import { DelegateCard } from '@/app/delegate/components/DelegateCard'
import {
  DENIED_DELEGATE_MESSAGE,
  getVotingWeightPercent,
  isDeniedDelegate,
  validateRnsDomain,
} from '@/app/delegate/lib/utils'
import { formatTimestampToMonthYear } from '@/app/proposals/shared/utils'
import { useNftHoldersWithVotingPower } from '@/app/user/Delegation/hooks/useNftHoldersWithVotingPower'
import { Button } from '@/components/Button'
import { CloseIconKoto } from '@/components/Icons'
import { NewPopover } from '@/components/NewPopover'
import { Paragraph, Span } from '@/components/Typography'
import { getEnsDomainName } from '@/lib/rns'
import { cn } from '@/lib/utils'
import { useIsDesktop } from '@/shared/hooks/useIsDesktop'

interface Props {
  hasOtherDelegatee: boolean
  isClosable: boolean
  onDelegate: (address: Address, rns?: string, imageIpfs?: string | null) => void
  onCloseClick?: () => void
}

export const DelegatesContainer = ({ hasOtherDelegatee, isClosable, onDelegate, onCloseClick }: Props) => {
  const isDesktop = useIsDesktop()
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [addressToDelegate, setAddressToDelegate] = useState({
    userInput: '',
    address: '',
    rns: '',
    status: '',
    statusMessage: '',
  })

  const { nftHolders: delegates, totalDelegatedVotes } = useNftHoldersWithVotingPower()

  const delegatesWithWeight = useMemo(
    () =>
      delegates.map(nftHolder => ({
        ...nftHolder,
        votingWeight: getVotingWeightPercent(nftHolder.votingPower, totalDelegatedVotes),
      })),
    [delegates, totalDelegatedVotes],
  )

  const onDelegateChangeAddress = (e: ChangeEvent<HTMLInputElement>) => {
    setAddressToDelegate(
      produce(draft => {
        draft.userInput = e.target.value
        draft.status = e.target.value.length > 0 ? 'pending' : ''
        draft.statusMessage = 'User is typing...'
        draft.rns = ''
      }),
    )
  }

  const validateAddress = useCallback(async (userInput: string) => {
    // Every write is dropped once the field no longer holds the value that was validated
    const applyIfCurrent = (recipe: (draft: typeof addressToDelegate) => void) =>
      setAddressToDelegate(
        produce(draft => {
          if (draft.userInput !== userInput) return
          recipe(draft)
        }),
      )
    const setStatus = (status: string, statusMessage = '') =>
      applyIfCurrent(draft => {
        draft.status = status
        draft.statusMessage = statusMessage
      })

    if (!isAddress(userInput, { strict: false }) && !userInput.endsWith('.rsk')) {
      setStatus('invalid', 'Invalid address')
      return
    }

    if (isDeniedDelegate(userInput)) {
      setStatus('invalid', DENIED_DELEGATE_MESSAGE)
      return
    }

    if (userInput.endsWith('.rsk')) {
      setStatus('pending', 'Validating RNS domain...')
      const isValidRNS = await validateRnsDomain(userInput)

      applyIfCurrent(draft => {
        if (!isValidRNS.valid) {
          draft.status = 'invalid'
          draft.statusMessage = isValidRNS.error || 'Invalid RNS domain'
          return
        }
        // A denied wallet can still be reached through any domain pointing at it
        if (isDeniedDelegate(isValidRNS.address)) {
          draft.status = 'invalid'
          draft.statusMessage = DENIED_DELEGATE_MESSAGE
          return
        }
        draft.address = isValidRNS.address
        draft.rns = isValidRNS.domain
        draft.status = 'valid'
        draft.statusMessage = 'Valid RNS domain'
      })
    } else {
      // Looked up before the address is accepted, so the confirmation modal never opens without a
      // name it was about to receive. No name is normal: the address alone is shown then.
      setStatus('pending', 'Looking up RNS name...')
      const name = await getEnsDomainName(userInput).catch(() => {})

      applyIfCurrent(draft => {
        draft.status = 'valid'
        draft.statusMessage = ''
        draft.address = userInput
        draft.rns = name ?? ''
      })
    }
  }, [])

  const onValidateAddress = useMemo(() => debounce(validateAddress, 1000), [validateAddress])

  const onUpdateDelegate = () => {
    if (addressToDelegate.status !== 'valid') {
      setPopoverOpen(true)
      return
    }
    onDelegate(addressToDelegate.address as Address, addressToDelegate.rns)
  }

  useEffect(() => {
    if (addressToDelegate.userInput.length > 0) {
      onValidateAddress(addressToDelegate.userInput)
    }
    // Drops the pending validation when the field changes, is emptied, or the component unmounts
    return () => onValidateAddress.cancel()
  }, [addressToDelegate.userInput, onValidateAddress])

  // closes the popover when the address is valid
  // in case kept open while was loading
  useEffect(() => {
    if (addressToDelegate.status === 'valid') {
      setPopoverOpen(false)
    }
  }, [addressToDelegate.status])

  const isAddressInvalid = addressToDelegate.status === 'invalid'

  return (
    <div className="bg-bg-80 mt-2 p-6 md:p-6">
      <div className="flex flex-col items-center">
        {isClosable && (
          <CloseIconKoto
            className="self-end cursor-pointer"
            onClick={onCloseClick}
            data-testid="closeDelegatesContainer"
          />
        )}
        <div className="flex flex-col items-center gap-3 w-full">
          <Span>
            {hasOtherDelegatee
              ? 'Input a new delegate for your voting power'
              : 'Input delegate to make governance decisions on your behalf'}
          </Span>
          <input
            type="text"
            name="address"
            placeholder="Delegate's RNS name or address"
            className={cn(
              'w-full max-w-md bg-bg-60 placeholder:text-base font-rootstock-sans p-4 mt-1 rounded text-white placeholder-bg-0',
              isAddressInvalid && 'border border-red-500',
            )}
            onChange={onDelegateChangeAddress}
            data-testid="delegateInput"
          />
          <NewPopover
            open={popoverOpen}
            onOpenChange={setPopoverOpen}
            anchor={
              <Button
                variant="primary"
                onClick={onUpdateDelegate}
                className="max-w-md"
                data-testid="delegateButton"
              >
                {hasOtherDelegatee ? 'Update delegate' : 'Delegate'}
              </Button>
            }
            className="bg-text-80 rounded-[4px] border border-text-80 p-6 shadow-lg w-72"
            contentClassName="flex flex-col items-start bg-transparent h-full"
            content={
              <Span className="text-left text-bg-100">
                {addressToDelegate.status === 'pending'
                  ? 'Please wait while we validate the address...'
                  : 'Please enter a valid address or RNS domain.'}
              </Span>
            }
          />
          <div className="flex flex-col items-center gap-2">
            {addressToDelegate.status === 'pending' && <Paragraph>Validating...</Paragraph>}
            {isAddressInvalid && <Paragraph>Error: {addressToDelegate.statusMessage}</Paragraph>}
            {addressToDelegate.rns && (
              <Paragraph>
                RNS Valid! Address: <br className="md:hidden" />
                <Span variant={isDesktop ? 'body-s' : 'body-xs'}>{addressToDelegate.address}</Span>
              </Paragraph>
            )}
          </div>
        </div>
        <Span className="mt-8 md:mt-10">or select one of the delegates vetted by the community</Span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-2 mt-6">
        {delegatesWithWeight.map(delegate => (
          <DelegateCard
            key={delegate.address}
            address={delegate.address as Address}
            name={delegate.RNS || undefined}
            imageIpfs={delegate.imageIpfs}
            since={formatTimestampToMonthYear(delegate.delegatedSince)}
            votingPower={delegate.votingPower}
            votingWeight={delegate.votingWeight ? `${delegate.votingWeight}%` : ' - '}
            totalVotes={delegate.totalVotes}
            delegators={delegate.delegators}
            onDelegate={onDelegate}
          />
        ))}
      </div>
    </div>
  )
}
