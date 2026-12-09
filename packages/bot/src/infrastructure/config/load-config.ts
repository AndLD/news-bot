import { z } from 'zod'

import { TIME_OF_DAY } from '../../domain/schedule-times'
import { LogLevel } from '../logger/log-level'
import { TELEGRAM_ADDRESS } from '../telegram/telegram-address'
import type { Config } from './config'

const TELEGRAM_TOKEN = /^\d+:[\w-]{20,}$/
const MONGODB_URI = /^mongodb(\+srv)?:\/\/\S+$/

/** Where each external service answers: its public address by default; the tests point it at a local stub server. */
export const SERVICE_URLS = {
  telegram: 'https://api.telegram.org',
  tavily: 'https://api.tavily.com',
  gemini: 'https://generativelanguage.googleapis.com'
} as const

/** The model when `GEMINI_MODEL` is not set: the alias that follows the current Flash-Lite model (design record 0001). */
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest'

const text = z.string().min(1)
const serviceUrl = (fallback: string): z.ZodType<string, string | undefined> =>
  z
    .url({ protocol: /^https?$/ })
    .default(fallback)
    .transform((value) => value.replace(/\/+$/, ''))
const positiveWholeNumber = z.coerce.number().int().positive()
const switchOf = (fallback: 'true' | 'false'): z.ZodType<boolean, string | undefined> =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true')
const list = (item: z.ZodString): z.ZodType<string[], string> =>
  z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    )
    .pipe(z.array(item).min(1))

/** Each environment variable, its schema and what it expects (the error names the variable and this, never the value). */
const VARIABLES = {
  PUBLISHER_BOT_TOKEN: {
    schema: z.string().regex(TELEGRAM_TOKEN),
    expected: 'a Telegram bot token'
  },
  ADMIN_BOT_TOKEN: {
    schema: z.string().regex(TELEGRAM_TOKEN),
    expected: 'a Telegram bot token'
  },
  ADMIN_CHAT_ID: {
    schema: z.coerce.number().int(),
    expected: 'a Telegram chat id, a whole number'
  },
  TELEGRAM_CHANNELS: {
    schema: list(z.string().regex(TELEGRAM_ADDRESS)),
    expected:
      'channels separated by commas, each an @username, a -100… id, or a -100…/<topic id> topic of a forum group'
  },
  TELEGRAM_API_URL: {
    schema: serviceUrl(SERVICE_URLS.telegram),
    expected: 'the http(s) address of the Telegram Bot API'
  },
  MONGODB_URI: {
    schema: z.string().regex(MONGODB_URI),
    expected: 'a mongodb:// or mongodb+srv:// connection string'
  },
  TAVILY_API_KEY: { schema: text, expected: 'a Tavily API key' },
  TAVILY_API_URL: {
    schema: serviceUrl(SERVICE_URLS.tavily),
    expected: 'the http(s) address of the Tavily API'
  },
  GEMINI_API_KEY: { schema: text, expected: 'a Gemini API key' },
  GEMINI_API_URL: {
    schema: serviceUrl(SERVICE_URLS.gemini),
    expected: 'the http(s) address of the Gemini API'
  },
  GEMINI_MODEL: { schema: text.default(DEFAULT_GEMINI_MODEL), expected: 'the name of a Gemini model' },
  GEMINI_FALLBACK_MODEL: { schema: text.optional(), expected: 'the name of a Gemini model' },
  SEARCH_SCHEDULE: {
    schema: list(z.string().regex(TIME_OF_DAY)).default(['07:00', '16:00']),
    expected: 'times of day in Kyiv time as HH:MM, separated by commas'
  },
  LOOK_BACK_HOURS: {
    schema: positiveWholeNumber.default(24),
    expected: 'a positive whole number of hours'
  },
  NEWS_LIMIT: {
    schema: positiveWholeNumber.default(30),
    expected: 'a positive whole number of news items'
  },
  RETENTION_ENABLED: {
    schema: switchOf('false'),
    expected: 'true or false'
  },
  RETENTION_DAYS: {
    schema: positiveWholeNumber.default(3),
    expected: 'a positive whole number of days'
  },
  RECORD_CANDIDATES: {
    schema: switchOf('true'),
    expected: 'true or false'
  },
  CANDIDATES_CLEANUP_ENABLED: {
    schema: switchOf('false'),
    expected: 'true or false'
  },
  CANDIDATES_CLEANUP_DAYS: {
    schema: positiveWholeNumber.default(30),
    expected: 'a positive whole number of days'
  },
  SEARCH_CRITERIA_FILE: {
    schema: text,
    expected: 'the path of the search criteria file'
  },
  TOPICS_FILE: { schema: text, expected: 'the path of the topic list file' },
  POST_TEMPLATE_FILE: {
    schema: text,
    expected: 'the path of the post template file'
  },
  LANGUAGE_RULES_FILE: {
    schema: text,
    expected: 'the path of the language rules file'
  },
  SOURCES_FILE: { schema: text, expected: 'the path of the sources file' },
  LOG_LEVEL: {
    schema: z.enum(LogLevel).default(LogLevel.Info),
    expected: 'a pino log level'
  }
} as const

type VariableName = keyof typeof VARIABLES

const environmentSchema = z.object(
  Object.fromEntries(Object.entries(VARIABLES).map(([name, { schema }]) => [name, schema])) as {
    [Name in VariableName]: (typeof VARIABLES)[Name]['schema']
  }
)

/** The configuration could not be read: `variables` names every variable that is missing or invalid. */
export class ConfigError extends Error {
  constructor(
    readonly variables: readonly string[],
    problems: readonly string[]
  ) {
    super(`Invalid configuration: ${problems.join('; ')}`)
    this.name = 'ConfigError'
  }
}

/** Reads the configuration from the environment; an empty variable counts as missing, so its default applies. */
export function loadConfig(environment: Readonly<Record<string, string | undefined>>): Config {
  const present = Object.fromEntries(
    Object.keys(VARIABLES).map((name) => [name, environment[name] === '' ? undefined : environment[name]])
  )
  const result = environmentSchema.safeParse(present)
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))]
    const problems = names.map((name) =>
      present[name] === undefined
        ? `${name} is missing`
        : `${name} is invalid: expected ${VARIABLES[name as VariableName].expected}`
    )
    throw new ConfigError(names, problems)
  }
  const env = result.data
  return {
    telegram: {
      publisherToken: env.PUBLISHER_BOT_TOKEN,
      adminToken: env.ADMIN_BOT_TOKEN,
      adminChatId: env.ADMIN_CHAT_ID,
      channels: env.TELEGRAM_CHANNELS,
      apiUrl: env.TELEGRAM_API_URL
    },
    mongodb: { uri: env.MONGODB_URI },
    tavily: { apiKey: env.TAVILY_API_KEY, apiUrl: env.TAVILY_API_URL },
    gemini: {
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      // The same model again would only repeat the tries that failed
      fallbackModel: env.GEMINI_FALLBACK_MODEL === env.GEMINI_MODEL ? undefined : env.GEMINI_FALLBACK_MODEL,
      apiUrl: env.GEMINI_API_URL
    },
    search: {
      schedule: env.SEARCH_SCHEDULE,
      lookBackHours: env.LOOK_BACK_HOURS
    },
    post: { newsLimit: env.NEWS_LIMIT },
    retention: { enabled: env.RETENTION_ENABLED, days: env.RETENTION_DAYS },
    candidates: {
      recording: env.RECORD_CANDIDATES,
      cleanupEnabled: env.CANDIDATES_CLEANUP_ENABLED,
      cleanupDays: env.CANDIDATES_CLEANUP_DAYS
    },
    files: {
      searchCriteria: env.SEARCH_CRITERIA_FILE,
      topics: env.TOPICS_FILE,
      postTemplate: env.POST_TEMPLATE_FILE,
      languageRules: env.LANGUAGE_RULES_FILE,
      sources: env.SOURCES_FILE
    },
    logLevel: env.LOG_LEVEL
  }
}
