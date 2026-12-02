import type { MediaKind } from './media-kind'
import { TemplatePlaceholder } from './template-placeholder'
import type { TextStyle } from './text-style'

/** One line of the template: its text with placeholders, and its formatting. */
export interface TemplateLine {
  readonly text: string
  readonly style: TextStyle
}

/** The line of a news item: which of its placeholders, if any, links to the item. */
export interface ItemLine extends TemplateLine {
  readonly linked?: typeof TemplatePlaceholder.Title | typeof TemplatePlaceholder.Source
}

/** The media sent before the text of every post. */
export interface PostMedia {
  readonly kind: MediaKind
  readonly url: string
}

/** The template the owner edits: how a post shows its header, its topics, the parts of a topic, its news items and its media. */
export interface PostTemplate {
  readonly header: TemplateLine
  readonly topic: TemplateLine
  readonly topicPart: TemplateLine
  readonly item: ItemLine
  readonly footer?: TemplateLine
  readonly media?: PostMedia
}

/** The placeholders each line of the template allows. */
export const ALLOWED_PLACEHOLDERS: Readonly<Record<keyof Omit<PostTemplate, 'media'>, readonly TemplatePlaceholder[]>> =
  {
    header: [TemplatePlaceholder.Date],
    topic: [TemplatePlaceholder.Name],
    topicPart: [TemplatePlaceholder.Name],
    item: [TemplatePlaceholder.Title, TemplatePlaceholder.Source, TemplatePlaceholder.Summary],
    footer: [TemplatePlaceholder.Date]
  }
