import type { SecretPlace } from '@news-bot/kernel'

/** Where a destination's token is kept: a record opens only there (record 0008). */
export const tokenPlace = (botId: string, destinationId: string): SecretPlace => ({
  table: 'bot_secrets',
  rowId: `${botId}/${destinationId}`,
  field: 'token'
})
