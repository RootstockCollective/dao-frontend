import Image from 'next/image'

import { CommunityItemButtonHandler } from '@/app/communities/components/CommunityItemButtonHandler'
import { ImageDebris } from '@/app/communities/components/ImageDebris'
import { Header, Paragraph } from '@/components/Typography'
import { applyPinataImageOptions } from '@/lib/ipfs'
import { cn } from '@/lib/utils'

interface CommunityItemProps {
  leftImageSrc: string
  title: string
  subtitle: string
  nftAddress: string
  description: string
  readMoreLink?: string
  variant?: 'portrait' | 'landscape'
  enableDebris?: boolean
  specialPower?: string
  isExternal?: boolean
}

/**
 * Server Component: Renders a community card as part of the static communities page.
 */

export const CommunityItem = ({
  leftImageSrc,
  title,
  nftAddress,
  description,
  readMoreLink,
  variant = 'landscape',
  enableDebris = false,
  specialPower,
  isExternal,
}: CommunityItemProps) => {
  const isExternalImage = leftImageSrc.startsWith('http')
  const image = isExternalImage
    ? applyPinataImageOptions(leftImageSrc, { width: 269, height: 269, quality: 90 })
    : leftImageSrc
  return (
    <div className="overflow-hidden h-full">
      <div
        className={cn(
          'rounded h-full bg-bg-60 flex p-4 gap-2',
          variant === 'portrait' ? 'flex-col' : 'flex-row gap-4',
        )}
        data-testid={`${title}Card`}
      >
        {/* image */}
        {image && (
          <div
            className={cn(
              'relative w-full h-auto',
              variant === 'portrait' ? 'aspect-square' : 'flex-1 aspect-3/4 max-w-1/2',
            )}
          >
            <Image
              crossOrigin={isExternalImage ? 'anonymous' : undefined}
              unoptimized={isExternalImage}
              src={image}
              alt={title}
              fill
              className="object-cover"
            />
            {enableDebris && (
              <ImageDebris
                image={image}
                config={variant === 'landscape' ? 'topRightDiagonal' : 'bottomRightDiagonal'}
              />
            )}
          </div>
        )}
        <div className="flex gap-[20px] flex-col flex-1">
          {/* Title */}
          <div className={cn(variant === 'landscape' ? 'mt-[32px]' : 'mt-[16px]')}>
            <Header variant="h3" caps className="wrap-break-words pt-[5px]">
              {title}
            </Header>
          </div>
          {specialPower && (
            <div>
              <Paragraph className="text-bg-0 font-medium mb-[8px]">Special power</Paragraph>
              <Header className="text-[20px]">{specialPower}</Header>
            </div>
          )}
          {/* Description */}
          <Paragraph className="hidden md:block">{description}</Paragraph>
          {/* Learn more */}
          <CommunityItemButtonHandler
            nftAddress={nftAddress}
            readMoreLink={readMoreLink}
            data-testid={`LearnMoreLink-${title}`}
            isExternal={isExternal}
          />
        </div>
      </div>
    </div>
  )
}
