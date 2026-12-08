import type { MediaKind } from './media-kind'
import { TemplatePlaceholder } from './template-placeholder'
import type { TextStyle } from './text-style'

/** One line of the template: its text with placeholders, its formatting, and whether it is written in capital letters. */
export interface TemplateLine {
  readonly text: string
  readonly style: TextStyle
  readonly upperCase?: boolean
}

/** The line of a news item: which of its placeholders, if any, links to the item, and the emoji it shows when the model writes none. */
export interface ItemLine extends TemplateLine {
  readonly linked?: typeof TemplatePlaceholder.Title | typeof TemplatePlaceholder.Source
  readonly emoji?: string
}

/** The media sent before the text of every post. */
export interface PostMedia {
  readonly kind: MediaKind
  readonly url: string
}

/**
 * The template the owner edits: the header and the line under it, the label of the summary the language model writes (no summary without it),
 * how a topic heading shows a topic and its note, the parts of a topic, the news items (in a collapsed quote per topic), the lines of the
 * footer, and the media.
 */
export interface PostTemplate {
  readonly header: TemplateLine
  readonly subheader?: TemplateLine
  readonly summary?: TemplateLine
  readonly topic: TemplateLine
  readonly topicNote?: TemplateLine
  readonly topicPart: TemplateLine
  readonly item: ItemLine
  readonly footer?: readonly TemplateLine[]
  readonly media?: PostMedia
}

/** What the header, the line under it and the footer may show: the day of the post and where its news start. */
const POST_MOMENTS = [
  TemplatePlaceholder.Date,
  TemplatePlaceholder.Weekday,
  TemplatePlaceholder.FromTime,
  TemplatePlaceholder.FromDate
] as const

/** The placeholders each line of the template allows. */
export const ALLOWED_PLACEHOLDERS: Readonly<Record<keyof Omit<PostTemplate, 'media'>, readonly TemplatePlaceholder[]>> =
  {
    header: POST_MOMENTS,
    subheader: POST_MOMENTS,
    summary: [],
    topic: [TemplatePlaceholder.Icon, TemplatePlaceholder.Name],
    topicNote: [TemplatePlaceholder.Note],
    topicPart: [TemplatePlaceholder.Name],
    item: [
      TemplatePlaceholder.Emoji,
      TemplatePlaceholder.Title,
      TemplatePlaceholder.Source,
      TemplatePlaceholder.Summary,
      TemplatePlaceholder.Time
    ],
    footer: POST_MOMENTS
  }
