/** A complete, valid environment with test values only (the values of `.env.example` are of the same shape). */
export const validEnvironment: Readonly<Record<string, string>> = {
  PUBLISHER_BOT_TOKEN: '123456789:test-publisher-token-0000000000000',
  ADMIN_BOT_TOKEN: '987654321:test-admin-token-00000000000000000',
  ADMIN_CHAT_ID: '-1001234567890',
  TELEGRAM_CHANNELS: '@news_test_channel, -1009876543210',
  MONGODB_URI: 'mongodb://localhost:27017/news-bot',
  TAVILY_API_KEY: 'tvly-test-key',
  GEMINI_API_KEY: 'gemini-test-key',
  GEMINI_MODEL: 'gemini-2.5-flash',
  SEARCH_CRITERIA_FILE: 'config/search-criteria.json',
  TOPICS_FILE: 'config/topics.json',
  POST_TEMPLATE_FILE: 'config/post-template.json',
  LANGUAGE_RULES_FILE: 'config/language-rules.json',
  SOURCES_FILE: 'config/sources.json'
}
