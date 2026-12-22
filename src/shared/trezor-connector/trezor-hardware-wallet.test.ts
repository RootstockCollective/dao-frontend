import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@trezor/connect-web', () => ({
  default: {
    init: vi.fn(),
    ethereumGetAddress: vi.fn(),
    ethereumSignTransaction: vi.fn(),
  },
}))

const address = '0xa18f4fbee88592bee3d51d90ba791e769a9b902f'

const options = {
  email: 'dev@example.com',
  appUrl: 'http://localhost:3000',
  derivationPath: "m/44'/60'/0'/0/0",
  defaultChainId: 31,
  rpcUrls: { 31: 'http://localhost:8545' },
}

// The wallet module keeps the TrezorConnect.init() promise at module level, so every test loads a fresh copy.
async function load() {
  const { default: TrezorConnect } = await import('@trezor/connect-web')
  const { TrezorHardwareWallet } = await import('./trezor-hardware-wallet')
  const trezorConnect = vi.mocked(TrezorConnect)
  trezorConnect.init.mockReset().mockResolvedValue(undefined)
  trezorConnect.ethereumGetAddress
    .mockReset()
    .mockResolvedValue({ success: true, payload: { address } } as never)
  return { trezorConnect, TrezorHardwareWallet }
}

beforeEach(() => {
  vi.resetModules()
})

describe('TrezorHardwareWallet', () => {
  it('does not initialize TrezorConnect on setup', async () => {
    const { trezorConnect, TrezorHardwareWallet } = await load()

    await new TrezorHardwareWallet(options).setup()

    expect(trezorConnect.init).not.toHaveBeenCalled()
  })

  it('initializes TrezorConnect on first use, without lazyLoad', async () => {
    const { trezorConnect, TrezorHardwareWallet } = await load()

    const result = await new TrezorHardwareWallet(options).connect()

    expect(result).toEqual({ accounts: [address], chainId: 31 })
    expect(trezorConnect.init).toHaveBeenCalledExactlyOnceWith({
      manifest: { email: options.email, appUrl: options.appUrl, appName: 'Trezor Hardware Wallet' },
    })
  })

  it('shares one init between wallets that connect at the same time', async () => {
    const { trezorConnect, TrezorHardwareWallet } = await load()

    await Promise.all([
      new TrezorHardwareWallet(options).connect(),
      new TrezorHardwareWallet(options).connect(),
    ])

    expect(trezorConnect.init).toHaveBeenCalledTimes(1)
  })

  it('retries init after it failed', async () => {
    const { trezorConnect, TrezorHardwareWallet } = await load()
    trezorConnect.init.mockRejectedValueOnce(new Error('Unable to establish connection with Suite'))
    const wallet = new TrezorHardwareWallet(options)

    await expect(wallet.connect()).rejects.toThrow('Unable to establish connection with Suite')
    await expect(wallet.connect()).resolves.toEqual({ accounts: [address], chainId: 31 })

    expect(trezorConnect.init).toHaveBeenCalledTimes(2)
  })

  it('reports the message of a failed call', async () => {
    const { trezorConnect, TrezorHardwareWallet } = await load()
    trezorConnect.ethereumGetAddress.mockResolvedValue({
      success: false,
      error: { message: 'Popup closed', code: 'Method_Interrupted' },
    } as never)

    await expect(new TrezorHardwareWallet(options).connect()).rejects.toThrow('Connection cancelled by user')
  })
})
