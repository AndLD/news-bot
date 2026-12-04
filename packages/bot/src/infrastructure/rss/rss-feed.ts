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

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0'
}
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi
const CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/
const ITEM = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g

/** The text of a group of a match, empty when the group took part in no match. */
function groupOf(match: RegExpMatchArray, index: number): string {
  return match[index] ?? ''
}

/** The text of an element's content: its CDATA sections as they are, the entities of the rest decoded, the ends trimmed. */
function textOf(content: string): string {
  // The parts split by the sections alternate: text to decode, then the content of a section
  return content
    .split(CDATA)
    .map((part, index) => (index % 2 === 0 ? decodeEntities(part) : part))
    .join('')
    .trim()
}

function decodeEntities(text: string): string {
  return text.replace(ENTITY, (entity: string, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) {
      return NAMED_ENTITIES[name.toLowerCase()] ?? entity
    }
    return String.fromCodePoint(hex === undefined ? Number(decimal) : Number.parseInt(hex, 16))
  })
}

/** The first element `name` of `xml` (not one with a prefix, such as `media:title`): its attributes and its content. */
function elementOf(xml: string, name: string): { attributes: string; content: string } | undefined {
  const match = new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)
  return match === null ? undefined : { attributes: groupOf(match, 1), content: groupOf(match, 2) }
}

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(attributes)
  return match === null ? undefined : decodeEntities(groupOf(match, 2))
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
  return [...xml.matchAll(ITEM)].map((match) => itemOf(groupOf(match, 1)))
}
