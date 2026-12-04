import type { Digest, DigestSection } from './digest'
import type { NewsItem } from './news-item'
import type { ItemLine, PostMedia, PostTemplate, TemplateLine } from './post-template'
import { TemplatePlaceholder } from './template-placeholder'
import { TextStyle } from './text-style'

/** The time zone of the date a post shows. */
export const POST_TIME_ZONE = 'Europe/Kyiv'

/** The kinds of the blocks of a post. */
export const PostBlockKind = {
  /** Lines shown as they are: the header, the footer. */
  Lines: 'lines',
  /** A topic: its heading, then its lines in one collapsed quote. */
  Quote: 'quote'
} as const
export type PostBlockKind = (typeof PostBlockKind)[keyof typeof PostBlockKind]

/** One block of a post, in Telegram's HTML; the lines are kept apart so that a long post can be split between them. */
export type PostBlock =
  | { readonly kind: typeof PostBlockKind.Lines; readonly lines: readonly string[] }
  | { readonly kind: typeof PostBlockKind.Quote; readonly heading: string; readonly lines: readonly string[] }

/** A post written by the template: its blocks, shown with an empty line between two of them, and the media sent before them. */
export interface RenderedPost {
  readonly blocks: readonly PostBlock[]
  readonly media?: PostMedia
}

type Values = Partial<Record<TemplatePlaceholder, string>>

const DATE_FORMAT = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: POST_TIME_ZONE })
const WEEKDAY_FORMAT = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', timeZone: POST_TIME_ZONE })

/**
 * The post of a digest written by the template ([publishing: writing the post](../../../../docs/product/publishing.md#writing-the-post)): the
 * header and the line under it, with the date and the weekday in Kyiv time; each topic as its heading (with its note) and its news items in one
 * collapsed quote, an empty line between two items, and for a topic in parts each part's name before its items; then the footer. The text of
 * the template, of the topics and of the items is escaped, and only the template's formatting, the quote and the item's link are HTML.
 */
export function renderPost(digest: Digest, template: PostTemplate, at: Date): RenderedPost {
  const dates: Values = {
    [TemplatePlaceholder.Date]: DATE_FORMAT.format(at),
    [TemplatePlaceholder.Weekday]: weekdayOf(at)
  }
  const header = [line(template.header, dates)]
  if (template.subheader !== undefined) {
    header.push(line(template.subheader, dates))
  }
  const blocks: PostBlock[] = [{ kind: PostBlockKind.Lines, lines: header }]
  for (const section of digest.sections) {
    blocks.push({ kind: PostBlockKind.Quote, heading: headingOf(section, template), lines: quoteOf(section, template) })
  }
  if (template.footer !== undefined && template.footer.length > 0) {
    blocks.push({ kind: PostBlockKind.Lines, lines: template.footer.map((footer) => line(footer, dates)) })
  }
  return template.media === undefined ? { blocks } : { blocks, media: template.media }
}

/** A text escaped for Telegram's HTML, in the text of a message or in the value of an attribute. */
export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function weekdayOf(at: Date): string {
  const weekday = WEEKDAY_FORMAT.format(at)
  return weekday.charAt(0).toLocaleUpperCase('uk-UA') + weekday.slice(1)
}

function headingOf(section: DigestSection, template: PostTemplate): string {
  const { topic } = section
  const heading = line(template.topic, {
    [TemplatePlaceholder.Icon]: topic.icon ?? '',
    [TemplatePlaceholder.Name]: topic.name
  })
  return template.topicNote === undefined || topic.note === undefined
    ? heading
    : `${heading} ${line(template.topicNote, { [TemplatePlaceholder.Note]: topic.note })}`
}

/** The lines of a topic's quote: its items, or each part's name and its items, with an empty line between two items and before a part. */
function quoteOf(section: DigestSection, template: PostTemplate): string[] {
  const items = (list: readonly NewsItem[]): string[] => list.map((item) => itemLine(template.item, item))
  const entries =
    section.parts.length === 0
      ? items(section.items).map((item) => [item])
      : section.parts.flatMap((entry) => {
          const [first, ...rest] = items(entry.items)
          const name = line(template.topicPart, { [TemplatePlaceholder.Name]: entry.part.name })
          return [first === undefined ? [name] : [name, first], ...rest.map((item) => [item])]
        })
  return entries.flatMap((entry, index) => (index === 0 ? entry : ['', ...entry]))
}

function itemLine(template: ItemLine, item: NewsItem): string {
  const values: Values = {
    [TemplatePlaceholder.Emoji]: template.emoji ?? '',
    [TemplatePlaceholder.Title]: item.title,
    [TemplatePlaceholder.Source]: item.source,
    [TemplatePlaceholder.Summary]: item.summary
  }
  return line(
    template,
    values,
    template.linked === undefined ? undefined : { placeholder: template.linked, href: item.link }
  )
}

/** A line of the template with its values, trimmed (an empty value at an edge leaves no space), escaped and styled. */
function line(
  template: TemplateLine,
  values: Values,
  link?: { readonly placeholder: TemplatePlaceholder; readonly href: string }
): string {
  const cased = (text: string): string => (template.upperCase === true ? text.toLocaleUpperCase('uk-UA') : text)
  // Split by a pattern with one group, the text alternates with the placeholders: the odd elements are the placeholders
  const html = template.text
    .split(/\{([^{}]*)\}/)
    .map((part, index) => {
      if (index % 2 === 0) {
        return escapeHtml(cased(part))
      }
      const value = escapeHtml(cased(values[part as TemplatePlaceholder] ?? ''))
      return link?.placeholder === part ? `<a href="${escapeHtml(link.href)}">${value}</a>` : value
    })
    .join('')
    .trim()
  return styled(html, template.style)
}

function styled(html: string, style: TextStyle): string {
  switch (style) {
    case TextStyle.Bold:
      return `<b>${html}</b>`
    case TextStyle.Italic:
      return `<i>${html}</i>`
    case TextStyle.Underline:
      return `<u>${html}</u>`
    case TextStyle.Spoiler:
      return `<tg-spoiler>${html}</tg-spoiler>`
    case TextStyle.Plain:
      return html
  }
}
