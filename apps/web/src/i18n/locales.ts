/** The languages of the website; the first is the default (record 0007). */
export const LOCALES = ['uk', 'en'] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'uk'
