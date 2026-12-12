import { z } from 'zod'

import { MediaKind } from '../../domain/media-kind'
import { SourceKind } from '../../domain/news-source'
import { MAX_SEARCH_QUERY_LENGTH } from '../../domain/search-query'
import { ALLOWED_PLACEHOLDERS } from '../../domain/post-template'
import { PROMPT_PLACEHOLDERS } from '../../domain/prompt-context'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder'
import { TextStyle } from '../../domain/text-style'
import { fixedItemSchema } from './fixed-item-schema'

// The schemas of the files the owner edits (stack §3: validated at the adapter). Objects are strict, so a misspelt field is named
// rather than ignored.

const text = z.string().trim().min(1, 'must not be empty')
const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'must be lower-case letters, digits and hyphens, starting with a letter')
const positiveWhole = z.number().int('must be a whole number').positive('must be more than 0')
const words = z.array(text).min(1, 'must hold at least one word')
const queries = z
  .array(text.max(MAX_SEARCH_QUERY_LENGTH, `must be at most ${String(MAX_SEARCH_QUERY_LENGTH)} characters`))
  .min(1, 'must hold at least one query')

/** Adds an issue for each value of `ids` that appears before, at the path of that value. */
function refuseRepeats(ids: readonly string[], path: (index: number) => PropertyKey[], context: z.RefinementCtx): void {
  ids.forEach((value, index) => {
    if (ids.indexOf(value) !== index) {
      context.addIssue({ code: 'custom', path: path(index), message: `repeats the id "${value}"` })
    }
  })
}

const topicSchema = z
  .strictObject({
    id,
    name: text,
    icon: text.optional(),
    note: text.optional(),
    parts: z.array(z.strictObject({ id, name: text })).default([]),
    /** The fixed items of the topic (tasks 8.6 and 8.7), each filled by its own kind of data. */
    fixedItems: z.array(fixedItemSchema).default([])
  })
  .superRefine((topic, context) => {
    refuseRepeats(
      topic.parts.map((part) => part.id),
      (index) => ['parts', index, 'id'],
      context
    )
    if (topic.parts.length > 0 && topic.fixedItems.length > 0) {
      context.addIssue({ code: 'custom', path: ['fixedItems'], message: 'a topic shown in parts has no fixed items' })
    }
  })

export const topicListSchema = z
  .strictObject({ topics: z.array(topicSchema).min(1, 'must hold at least one topic') })
  .superRefine((list, context) => {
    refuseRepeats(
      list.topics.map((topic) => topic.id),
      (index) => ['topics', index, 'id'],
      context
    )
    const fixedIds = list.topics.flatMap((topic, topicIndex) =>
      topic.fixedItems.map((item, index) => ({ id: item.id, path: ['topics', topicIndex, 'fixedItems', index, 'id'] }))
    )
    fixedIds.forEach((entry, index) => {
      if (fixedIds.findIndex((other) => other.id === entry.id) !== index) {
        context.addIssue({ code: 'custom', path: entry.path, message: `repeats the fixed item "${entry.id}"` })
      }
    })
  })

export const searchCriteriaSchema = z.strictObject({
  scope: text,
  include: z
    .array(z.strictObject({ topicId: id, partId: id.optional(), words, queries }))
    .min(1, 'must hold at least one topic'),
  exclude: z.array(z.strictObject({ group: text, words }))
})

const line = z.strictObject({ text, style: z.enum(Object.values(TextStyle)), upperCase: z.boolean().optional() })

/** The most `maxLength` of a generated text: a line of the footer must fit in a message with room to spare. */
const MAX_GENERATED_LENGTH = 1000

/** A line of the footer; with a `prompt`, the language model writes its `{generated}` (task 6.14). */
const footerLine = line
  .extend({
    prompt: text.optional(),
    fallback: text.optional(),
    maxLength: positiveWhole.max(MAX_GENERATED_LENGTH, `must be at most ${String(MAX_GENERATED_LENGTH)}`).optional()
  })
  .superRefine((entry, context) => {
    const shown = placeholdersOf(entry.text).includes(TemplatePlaceholder.Generated)
    const placeholder = `{${TemplatePlaceholder.Generated}}`
    if (shown && entry.prompt === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['prompt'],
        message: `is needed by the ${placeholder} of the line's text`
      })
    }
    if (!shown && entry.prompt !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['text'],
        message: `must hold ${placeholder}, as the line has a prompt`
      })
    }
    if (entry.prompt !== undefined && entry.fallback === undefined) {
      context.addIssue({ code: 'custom', path: ['fallback'], message: 'is needed by a line that has a prompt' })
    }
    for (const placeholder of placeholdersOf(entry.prompt ?? '')) {
      if (!(PROMPT_PLACEHOLDERS as readonly string[]).includes(placeholder)) {
        context.addIssue({
          code: 'custom',
          path: ['prompt'],
          message: `has the placeholder {${placeholder}}; a prompt allows ${PROMPT_PLACEHOLDERS.map((known) => `{${known}}`).join(', ')}`
        })
      }
    }
  })

export const postTemplateSchema = z
  .strictObject({
    header: line,
    subheader: line.optional(),
    summary: line.optional(),
    topic: line,
    topicNote: line.optional(),
    topicPart: line,
    item: line.extend({
      linked: z.enum([TemplatePlaceholder.Title, TemplatePlaceholder.Source]).optional(),
      emoji: text.optional()
    }),
    footer: z.array(footerLine).default([]),
    media: z.strictObject({ kind: z.enum(Object.values(MediaKind)), url: z.url({ protocol: /^https$/ }) }).optional()
  })
  .superRefine((template, context) => {
    for (const [name, allowed] of Object.entries(ALLOWED_PLACEHOLDERS)) {
      const value = template[name as keyof typeof ALLOWED_PLACEHOLDERS]
      const lines = Array.isArray(value)
        ? value.map((entry, index) => ({ entry, path: [name, index] }))
        : [{ entry: value, path: [name] }]
      for (const { entry, path } of lines) {
        for (const placeholder of placeholdersOf(entry?.text ?? '')) {
          if (!(allowed as readonly string[]).includes(placeholder)) {
            context.addIssue({
              code: 'custom',
              path: [...path, 'text'],
              message: `has the placeholder {${placeholder}}; ${allowedText(allowed)}`
            })
          }
        }
      }
    }
    const prompted = template.footer.flatMap((entry, index) => (entry.prompt === undefined ? [] : [index]))
    prompted.slice(1).forEach((index) => {
      context.addIssue({
        code: 'custom',
        path: ['footer', index, 'prompt'],
        message: 'a template has at most one line with a prompt'
      })
    })
    const { linked } = template.item
    if (linked !== undefined && !placeholdersOf(template.item.text).includes(linked)) {
      context.addIssue({
        code: 'custom',
        path: ['item', 'linked'],
        message: `links {${linked}}, which the item's text does not hold`
      })
    }
  })

function allowedText(allowed: readonly TemplatePlaceholder[]): string {
  return allowed.length === 0
    ? 'this line allows no placeholder'
    : `this line allows ${allowed.map((known) => `{${known}}`).join(', ')}`
}

export const languageRulesSchema = z.strictObject({
  nonUkrainianLetters: z
    .array(z.string().regex(/^\p{L}$/u, 'must be one letter'))
    .min(1, 'must hold at least one letter'),
  notes: z.array(text).default([])
})

const domain = z
  .string()
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/,
    'must be a domain in lower case, such as example.com, with no scheme or path'
  )

const tavilySourceSchema = z.strictObject({
  id,
  kind: z.literal(SourceKind.Tavily),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole,
  domains: z
    .array(domain)
    .default([])
    .superRefine((domains, context) => {
      refuseRepeatedDomains(domains, context)
    }),
  language: z
    .strictObject({
      code: z.string().regex(/^[a-z]{2}$/, 'must be a language code of two lower-case letters, such as uk'),
      strict: z.boolean().default(false)
    })
    .optional()
})

/** Where Google News answers the searches of its RSS feed. */
export const GOOGLE_NEWS_RSS_URL = 'https://news.google.com/rss/search'

const googleNewsRssSourceSchema = z.strictObject({
  id,
  kind: z.literal(SourceKind.GoogleNewsRss),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole,
  edition: z.strictObject({
    hl: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, 'must be a language such as uk'),
    gl: z.string().regex(/^[A-Z]{2}$/, 'must be a country code of two capital letters, such as UA'),
    ceid: z.string().regex(/^[A-Z]{2}:[a-z]{2}(?:-[A-Z]{2})?$/, 'must be a country and a language such as UA:uk')
  }),
  url: z.url({ protocol: /^https?$/ }).default(GOOGLE_NEWS_RSS_URL),
  requestSpacingMs: z.number().int('must be a whole number').nonnegative('must not be below 0').default(2000)
})

const rssSourceSchema = z.strictObject({
  id,
  kind: z.literal(SourceKind.Rss),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  feeds: z
    .array(z.strictObject({ domain, url: z.url({ protocol: /^https?$/ }) }))
    .default([])
    .superRefine((feeds, context) => {
      refuseRepeatedDomains(
        feeds.map((feed) => feed.domain),
        context
      )
    })
})

function refuseRepeatedDomains(domains: readonly string[], context: z.RefinementCtx): void {
  domains.forEach((value, index) => {
    if (domains.indexOf(value) !== index) {
      context.addIssue({ code: 'custom', path: [index], message: `repeats the domain "${value}"` })
    }
  })
}

export const sourcesFileSchema = z
  .strictObject({
    sources: z.array(z.discriminatedUnion('kind', [tavilySourceSchema, googleNewsRssSourceSchema, rssSourceSchema])),
    blocked: z.array(domain).default([]),
    outlets: z
      .strictObject({
        minKeptRuns: positiveWhole.default(3),
        maxAdded: z.number().int('must be a whole number').nonnegative('must not be below 0').default(30),
        findFeeds: z.boolean().default(true),
        neverAdd: z.array(domain).default([])
      })
      .prefault({})
  })
  .superRefine((file, context) => {
    refuseRepeats(
      file.sources.map((source) => source.id),
      (index) => ['sources', index, 'id'],
      context
    )
  })
