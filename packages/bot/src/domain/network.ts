/** The social networks news-bot publishes to; the first version publishes to Telegram only. */
export const Network = {
  Telegram: 'telegram'
} as const

export type Network = (typeof Network)[keyof typeof Network]
