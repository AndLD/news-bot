import { channelKey, isSameChannel } from '../../../src/domain/channel'
import { Network } from '../../../src/domain/network'

describe('isSameChannel', () => {
  it('matches the same network and address', () => {
    expect(
      isSameChannel({ network: Network.Telegram, address: '@news' }, { network: Network.Telegram, address: '@news' })
    ).toBe(true)
  })

  it('tells two addresses apart', () => {
    expect(
      isSameChannel({ network: Network.Telegram, address: '@news' }, { network: Network.Telegram, address: '@other' })
    ).toBe(false)
  })
})

describe('channelKey', () => {
  it('names the network and the address', () => {
    expect(channelKey({ network: Network.Telegram, address: '-1001234' })).toBe('telegram:-1001234')
  })
})
