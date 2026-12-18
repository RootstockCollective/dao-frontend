import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'

import { CommunityItem } from './CommunityItem'

describe('CommunityItem', () => {
  const title = 'Early adopters'
  const nftAddress = '0x123'
  const communityItemProps = {
    leftImageSrc: '/src',
    title,
    subtitle: '',
    nftAddress,
    description: '',
    numberOfMembers: 0,
  }

  afterEach(() => {
    cleanup()
  })

  test('should render community item', async () => {
    const { findByText, findByTestId } = render(<CommunityItem {...communityItemProps} />)

    expect(await findByText(title)).toBeVisible()
    expect(await findByTestId(`${title}Card`)).toBeVisible()
  })
})
