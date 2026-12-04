/** The source an RSS item names (`<source url="…">name</source>`), as Google News gives the outlet of each item. */
export interface RssItemSource {
  readonly url: string
  readonly name: string
}

/** The fields of an item of an RSS 2.0 feed that the sources read, as text with the entities decoded; a field the item lacks is absent. */
export interface RssItem {
  readonly title?: string
  readonly link?: string
  readonly pubDate?: string
  readonly description?: string
  readonly source?: RssItemSource
}

/** The text is not an RSS 2.0 feed: a page of another kind, or a feed cut short. */
export class NotAFeed extends Error {
  constructor(reason: string) {
    super(`not an RSS feed: ${reason}`)
    this.name = 'NotAFeed'
  }
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi
const CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/g
const ITEM = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g

/** The text of an element's content: its CDATA sections as they are, the entities of the rest decoded, the ends trimmed. */
function textOf(content: string): string {
  let text = ''
  let last = 0
  for (const match of content.matchAll(CDATA)) {
    text += decodeEntities(content.slice(last, match.index)) + (match[1] ?? '')
    last = match.index + match[0].length
  }
  return (text + decodeEntities(content.slice(last))).trim()
}

function decodeEntities(text: string): string {
  return text.replace(ENTITY, (entity, decimal?: string, hex?: string, name?: string) => {
    if (decimal !== undefined) {
      return String.fromCodePoint(Number(decimal))
    }
    if (hex !== undefined) {
      return String.fromCodePoint(Number.parseInt(hex, 16))
    }
    return NAMED_ENTITIES[(name ?? '').toLowerCase()] ?? entity
  })
}

/** The first element `name` of `xml` (not one with a prefix, such as `media:title`): its attributes and its content. */
function elementOf(xml: string, name: string): { attributes: string; content: string } | undefined {
  const match = new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)
  return match === null ? undefined : { attributes: match[1] ?? '', content: match[2] ?? '' }
}

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attributes)
  return match === null ? undefined : decodeEntities(match[1] ?? match[2] ?? '')
}

function itemOf(xml: string): RssItem {
  const text = (name: string): string | undefined => {
    const element = elementOf(xml, name)
    return element === undefined ? undefined : textOf(element.content)
  }
  const [title, link, pubDate, description] = [text('title'), text('link'), text('pubDate'), text('description')]
  const source = elementOf(xml, 'source')
  const sourceUrl = source === undefined ? undefined : attributeOf(source.attributes, 'url')
  return {
    ...(title !== undefined && { title }),
    ...(link !== undefined && { link }),
    ...(pubDate !== undefined && { pubDate }),
    ...(description !== undefined && { description }),
    ...(source !== undefined && sourceUrl !== undefined && { source: { url: sourceUrl, name: textOf(source.content) } })
  }
}

/**
 * The items of an RSS 2.0 feed, in its order. Reads only the fields that `RssItem` names, so a feed's other elements do not matter. Throws
 * `NotAFeed` for a text that is not an RSS feed (an HTML page, say) or one that ends before its channel does.
 */
export function rssItemsOf(xml: string): RssItem[] {
  if (!/<rss[\s>]/.test(xml)) {
    throw new NotAFeed('it has no <rss> element')
  }
  if (!/<\/channel>\s*<\/rss>\s*$/.test(xml)) {
    throw new NotAFeed('it ends before its channel does')
  }
  return [...xml.matchAll(ITEM)].map((match) => itemOf(match[1] ?? ''))
}
