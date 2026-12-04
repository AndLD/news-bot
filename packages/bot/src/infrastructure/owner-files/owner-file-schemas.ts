import { z } from 'zod'

import { MediaKind } from '../../domain/media-kind'
import { SourceKind } from '../../domain/news-source'
import { ALLOWED_PLACEHOLDERS } from '../../domain/post-template'
import { placeholdersOf, TemplatePlaceholder } from '../../domain/template-placeholder'
import { TextStyle } from '../../domain/text-style'

// The schemas of the files the owner edits (stack §3: validated at the adapter). Objects are strict, so a misspelt field is named
// rather than ignored.

const text = z.string().trim().min(1, 'must not be empty')
const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'must be lower-case letters, digits and hyphens, starting with a letter')
const words = z.array(text).min(1, 'must hold at least one word')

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
    parts: z.array(z.strictObject({ id, name: text })).default([])
  })
  .superRefine((topic, context) => {
    refuseRepeats(
      topic.parts.map((part) => part.id),
      (index) => ['parts', index, 'id'],
      context
    )
  })

export const topicListSchema = z
  .strictObject({ topics: z.array(topicSchema).min(1, 'must hold at least one topic') })
  .superRefine((list, context) => {
    refuseRepeats(
      list.topics.map((topic) => topic.id),
      (index) => ['topics', index, 'id'],
      context
    )
  })

export const searchCriteriaSchema = z.strictObject({
  scope: text,
  include: z
    .array(z.strictObject({ topicId: id, partId: id.optional(), words }))
    .min(1, 'must hold at least one topic'),
  exclude: z.array(z.strictObject({ group: text, words }))
})

const line = z.strictObject({ text, style: z.enum(Object.values(TextStyle)), upperCase: z.boolean().optional() })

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
    footer: z.array(line).default([]),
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

const positiveWhole = z.number().int('must be a whole number').positive('must be more than 0')

const tavilySourceSchema = z.strictObject({
  id,
  kind: z.literal(SourceKind.Tavily),
  enabled: z.boolean(),
  maxCandidates: positiveWhole,
  searchesPerRun: positiveWhole
})

const domain = z
  .string()
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/,
    'must be a domain in lower case, such as example.com, with no scheme or path'
  )

export const sourcesFileSchema = z
  .strictObject({
    sources: z.array(z.discriminatedUnion('kind', [tavilySourceSchema])),
    blocked: z.array(domain).default([])
  })
  .superRefine((file, context) => {
    refuseRepeats(
      file.sources.map((source) => source.id),
      (index) => ['sources', index, 'id'],
      context
    )
  })
