import type { Digest } from './digest'
import type { NewsItem } from './news-item'
import type { ItemLine, PostMedia, PostTemplate, TemplateLine } from './post-template'
import { TemplatePlaceholder } from './template-placeholder'
import { TextStyle } from './text-style'

/** The time zone of the date a post shows. */
export const POST_TIME_ZONE = 'Europe/Kyiv'

/**
 * A post written by the template: its lines in Telegram's HTML (an empty line between the header, each topic and the footer), and the media
 * sent before them. The lines are kept apart so that a long post can be split between them.
 */
export interface RenderedPost {
  readonly lines: readonly string[]
  readonly media?: PostMedia
}

type Values = Partial<Record<TemplatePlaceholder, string>>

const DATE_FORMAT = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: POST_TIME_ZONE })

/**
 * The post of a digest written by the template ([publishing: writing the post](../../../../docs/product/publishing.md#writing-the-post)): the
 * header with the date in Kyiv time, each topic and, for a topic in parts, each part, with the lines of its news items, then the footer; the
 * text of the template and of the items is escaped, and only the template's formatting and the item's link are HTML.
 */
export function renderPost(digest: Digest, template: PostTemplate, at: Date): RenderedPost {
  const date = DATE_FORMAT.format(at)
  const blocks: string[][] = [[line(template.header, { [TemplatePlaceholder.Date]: date })]]
  for (const section of digest.sections) {
    blocks.push([
      line(template.topic, { [TemplatePlaceholder.Name]: section.topic.name }),
      ...section.items.map((item) => itemLine(template.item, item)),
      ...section.parts.flatMap((entry) => [
        line(template.topicPart, { [TemplatePlaceholder.Name]: entry.part.name }),
        ...entry.items.map((item) => itemLine(template.item, item))
      ])
    ])
  }
  if (template.footer !== undefined) {
    blocks.push([line(template.footer, { [TemplatePlaceholder.Date]: date })])
  }
  const lines = blocks.flatMap((block, index) => (index === 0 ? block : ['', ...block]))
  return template.media === undefined ? { lines } : { lines, media: template.media }
}

/** A text escaped for Telegram's HTML, in the text of a message or in the value of an attribute. */
export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function itemLine(template: ItemLine, item: NewsItem): string {
  const values: Values = {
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

function line(
  template: TemplateLine,
  values: Values,
  link?: { readonly placeholder: TemplatePlaceholder; readonly href: string }
): string {
  // Split by a pattern with one group, the text alternates with the placeholders: the odd elements are the placeholders
  const html = template.text
    .split(/\{([^{}]*)\}/)
    .map((part, index) => {
      if (index % 2 === 0) {
        return escapeHtml(part)
      }
      const value = escapeHtml(values[part as TemplatePlaceholder] ?? '')
      return link?.placeholder === part ? `<a href="${escapeHtml(link.href)}">${value}</a>` : value
    })
    .join('')
  return styled(html, template.style)
}

function styled(html: string, style: TextStyle): string {
  switch (style) {
    case TextStyle.Bold:
      return `<b>${html}</b>`
    case TextStyle.Italic:
      return `<i>${html}</i>`
    case TextStyle.Plain:
      return html
  }
}
