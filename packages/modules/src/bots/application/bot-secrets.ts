import type { SecretCipher } from '@news-bot/kernel'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import { tokenPlace } from './token-place.js'

/** The token of `BotSecrets` among the providers. */
export const BOT_SECRETS = Symbol('BotSecrets')

/** The runner's side of the tokens: opened just before the call that needs one, and moved to the current key pair by a rotation. */
export class BotSecrets {
  constructor(
    private readonly repository: DestinationTokenRepository,
    private readonly cipher: SecretCipher
  ) {}

  /** A destination's token, or nothing when its user set none. */
  async tokenOf(botId: string, destinationId: string): Promise<string | null> {
    const record = await this.repository.recordOf(botId, destinationId)
    return record === null ? null : this.cipher.decrypt(record, tokenPlace(botId, destinationId))
  }

  /** Re-encrypts up to `batch` tokens of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    const tokens = await this.repository.ofOtherKeys(currentKeyId, batch)
    for (const token of tokens) {
      const place = tokenPlace(token.botId, token.destinationId)
      const record = this.cipher.encrypt(this.cipher.decrypt(token.record, place), place)
      await this.repository.replaceRecord({ ...token, record, keyId: this.cipher.keyIdOf(record) }, token.record)
    }
    return tokens.length
  }
}
