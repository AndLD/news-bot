import { ConfigError, loadConfig } from '../../../../src/infrastructure/config/load-config'
import { validEnvironment } from '../../../support/valid-environment'

const loadWith = (changes: Record<string, string | undefined>): ReturnType<typeof loadConfig> =>
  loadConfig({ ...validEnvironment, ...changes })

const errorOf = (changes: Record<string, string | undefined>): ConfigError => {
  try {
    loadWith(changes)
  } catch (error) {
    if (error instanceof ConfigError) {
      return error
    }
    throw error
  }
  throw new Error('loadConfig accepted the environment')
}

describe('loadConfig', () => {
  it('reads a channel that names a topic of a forum group', () => {
    const config = loadConfig({ ...validEnvironment, TELEGRAM_CHANNELS: '@news_test_channel, -1001234567890/42' })
    expect(config.telegram.channels).toEqual(['@news_test_channel', '-1001234567890/42'])
  })

  it('uses the Flash-Lite alias when no model is named', () => {
    const withoutModel = Object.fromEntries(
      Object.entries(validEnvironment).filter(([name]) => name !== 'GEMINI_MODEL')
    )
    expect(loadConfig(withoutModel).gemini.model).toBe('gemini-flash-lite-latest')
  })

  it('has a second model only when one is named, other than the first', () => {
    expect(loadConfig(validEnvironment).gemini.fallbackModel).toBeUndefined()
    expect(loadWith({ GEMINI_FALLBACK_MODEL: '' }).gemini.fallbackModel).toBeUndefined()
    expect(loadWith({ GEMINI_FALLBACK_MODEL: 'gemini-second' }).gemini.fallbackModel).toBe('gemini-second')
    expect(loadWith({ GEMINI_MODEL: 'same', GEMINI_FALLBACK_MODEL: 'same' }).gemini.fallbackModel).toBeUndefined()
  })

  it('reads a valid environment into typed values, with the defaults of the specification', () => {
    expect(loadConfig(validEnvironment)).toEqual({
      telegram: {
        publisherToken: validEnvironment['PUBLISHER_BOT_TOKEN'],
        adminToken: validEnvironment['ADMIN_BOT_TOKEN'],
        adminChatId: -1001234567890,
        channels: ['@news_test_channel', '-1009876543210'],
        apiUrl: 'https://api.telegram.org'
      },
      mongodb: { uri: 'mongodb://localhost:27017/news-bot' },
      tavily: { apiKey: 'tvly-test-key', apiUrl: 'https://api.tavily.com' },
      gemini: {
        apiKey: 'gemini-test-key',
        model: 'gemini-2.5-flash',
        apiUrl: 'https://generativelanguage.googleapis.com'
      },
      search: { schedule: ['07:00', '16:00'], lookBackHours: 24 },
      post: { newsLimit: 30 },
      retention: { enabled: false, days: 3 },
      candidates: { recording: true, cleanupEnabled: false, cleanupDays: 30 },
      files: {
        searchCriteria: 'config/search-criteria.json',
        topics: 'config/topics.json',
        postTemplate: 'config/post-template.json',
        languageRules: 'config/language-rules.json',
        sources: 'config/sources.json'
      },
      logLevel: 'info'
    })
  })

  it('reads the values that replace the defaults', () => {
    const config = loadWith({
      SEARCH_SCHEDULE: '06:30,12:00, 21:45',
      LOOK_BACK_HOURS: '12',
      NEWS_LIMIT: '10',
      RETENTION_ENABLED: 'true',
      RETENTION_DAYS: '7',
      RECORD_CANDIDATES: 'false',
      CANDIDATES_CLEANUP_ENABLED: 'true',
      CANDIDATES_CLEANUP_DAYS: '14',
      LOG_LEVEL: 'debug',
      MONGODB_URI: 'mongodb+srv://user:secret@cluster.example.net/news'
    })
    expect(config.search).toEqual({ schedule: ['06:30', '12:00', '21:45'], lookBackHours: 12 })
    expect(config.post.newsLimit).toBe(10)
    expect(config.retention).toEqual({ enabled: true, days: 7 })
    expect(config.candidates).toEqual({ recording: false, cleanupEnabled: true, cleanupDays: 14 })
    expect(config.logLevel).toBe('debug')
  })

  it('reads the address of each external service, with no trailing slash', () => {
    const config = loadWith({
      TELEGRAM_API_URL: 'http://127.0.0.1:4100/',
      TAVILY_API_URL: 'http://127.0.0.1:4101',
      GEMINI_API_URL: 'http://localhost:4102//'
    })
    expect([config.telegram.apiUrl, config.tavily.apiUrl, config.gemini.apiUrl]).toEqual([
      'http://127.0.0.1:4100',
      'http://127.0.0.1:4101',
      'http://localhost:4102'
    ])
  })

  it('treats an empty variable as missing, so its default applies', () => {
    expect(loadWith({ NEWS_LIMIT: '' }).post.newsLimit).toBe(30)
  })

  it('names a missing variable', () => {
    const error = errorOf({ PUBLISHER_BOT_TOKEN: undefined })
    expect(error.variables).toEqual(['PUBLISHER_BOT_TOKEN'])
    expect(error.message).toBe('Invalid configuration: PUBLISHER_BOT_TOKEN is missing')
  })

  it('names an empty required variable as missing', () => {
    expect(errorOf({ GEMINI_API_KEY: '' }).message).toContain('GEMINI_API_KEY is missing')
  })

  it('names an invalid variable and what it expects, never its value', () => {
    const value = 'mysql://user:hunter2@db.example.net/news'
    const error = errorOf({ MONGODB_URI: value })
    expect(error.variables).toEqual(['MONGODB_URI'])
    expect(error.message).toBe(
      'Invalid configuration: MONGODB_URI is invalid: expected a mongodb:// or mongodb+srv:// connection string'
    )
    expect(error.message).not.toContain('hunter2')
  })

  it.each([
    ['PUBLISHER_BOT_TOKEN', 'not-a-token'],
    ['ADMIN_CHAT_ID', '12.5'],
    ['TELEGRAM_CHANNELS', '@ok_channel,news'],
    ['TELEGRAM_CHANNELS', ' , '],
    ['TELEGRAM_CHANNELS', '@news_test_channel/42'],
    ['TELEGRAM_CHANNELS', '-1001234567890/0'],
    ['SEARCH_SCHEDULE', '7:00'],
    ['SEARCH_SCHEDULE', '24:00'],
    ['LOOK_BACK_HOURS', '0'],
    ['NEWS_LIMIT', 'thirty'],
    ['RETENTION_ENABLED', 'yes'],
    ['RETENTION_DAYS', '-3'],
    ['RECORD_CANDIDATES', 'on'],
    ['CANDIDATES_CLEANUP_ENABLED', '1'],
    ['CANDIDATES_CLEANUP_DAYS', '0'],
    ['LOG_LEVEL', 'verbose'],
    ['TELEGRAM_API_URL', 'not a url'],
    ['GEMINI_API_URL', 'ftp://files.example.net']
  ])('rejects %s=%s', (name, value) => {
    const error = errorOf({ [name]: value })
    expect(error.variables).toEqual([name])
    expect(error.message).toContain(`${name} is invalid`)
  })

  it('names every variable that is wrong at once', () => {
    const error = errorOf({ TAVILY_API_KEY: undefined, NEWS_LIMIT: '0' })
    expect(error.variables).toEqual(['TAVILY_API_KEY', 'NEWS_LIMIT'])
    expect(error.name).toBe('ConfigError')
  })
})
