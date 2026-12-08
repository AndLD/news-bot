/** Where an outlet's feed may be (I-20): what its homepage names, the usual paths, and the Ukrainian names of an address. */

const LINK = /<link\b([^>]*)>/gi
const ANCHOR = /<a\b([^>]*)>/gi
const FEED_TYPE = /^application\/(?:rss|atom)\+xml$/i
/** The paths tried whatever the homepage says, and when it cannot be read. */
const USUAL_PATHS = ['/rss', '/feed', '/rss/all', '/rss/all.rss', '/rss.xml', '/feed.xml', '/xml/rss.xml'] as const
/** The most addresses taken from each kind of the homepage's links, so that a page full of them costs no more requests. */
const MAX_NAMED = 10
const FEED_WORD = /^(?:rss|feeds?|atom)$/i
const PATH_PARTS = /[/?&=]/
const NAME_WORDS = /[._-]/
/** A part of an address with more words is an article's name, not a feed's. */
const MAX_NAME_WORDS = 4
/** A feed of the readers' comments, which holds no news. */
const COMMENTS = /comments/i
/** `rus` or `ru` as a word of a path or a query. */
const RUSSIAN_NAME = /(?<=[/._=-])(rus|ru)(?=[/._&-]|$)/i
const UKRAINIAN_NAMES: Readonly<Record<string, readonly string[]>> = { rus: ['ukr'], ru: ['uk', 'ua'] }
const UKRAINIAN_SECTION = /^\/(?:uk|ua|ukr)(?:\/|$)/i

/** The addresses a search asks: those the homepage names, then those only guessed. */
export interface FeedAddresses {
  readonly named: readonly string[]
  readonly guessed: readonly string[]
}

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(attributes)
  return match?.[2]?.replace(/&amp;/g, '&')
}

function urlOf(href: string, page: string): URL | undefined {
  try {
    const url = new URL(href.trim(), page)
    url.hash = ''
    return url
  } catch {
    // An address that cannot be read is no feed
    return undefined
  }
}

/** The addresses of the feeds a page names in its `<link rel="alternate">` of RSS or Atom, in its order, resolved against the page. */
export function alternateFeedsOf(html: string, page: string): string[] {
  const found: string[] = []
  for (const [, attributes = ''] of html.matchAll(LINK)) {
    const rel = attributeOf(attributes, 'rel')?.toLowerCase().split(/\s+/) ?? []
    const type = attributeOf(attributes, 'type') ?? ''
    const href = attributeOf(attributes, 'href')
    const url = href === undefined ? undefined : urlOf(href, page)
    if (rel.includes('alternate') && FEED_TYPE.test(type.trim()) && url !== undefined) {
      found.push(url.toString())
    }
  }
  return found
}

function namesAFeed(url: URL): boolean {
  return `${url.pathname}${url.search}`.split(PATH_PARTS).some((part) => {
    const words = part.split(NAME_WORDS)
    return words.length <= MAX_NAME_WORDS && words.some((word) => FEED_WORD.test(word))
  })
}

/** Whether `url` is of the page's own site: its host or a host under it, `www.` aside. */
function isOfSite(url: URL, page: string): boolean {
  const site = new URL(page).host.replace(/^www\./, '')
  return url.host === site || url.host.endsWith(`.${site}`)
}

/** The addresses of the ordinary links of a page to its own site that name a feed (`rss`, `feed`, `atom`), each once, in its order. */
export function linkedFeedsOf(html: string, page: string): string[] {
  const found = new Set<string>()
  for (const [, attributes = ''] of html.matchAll(ANCHOR)) {
    const href = attributeOf(attributes, 'href')
    const url = href === undefined ? undefined : urlOf(href, page)
    if (url !== undefined && /^https?:$/.test(url.protocol) && isOfSite(url, page) && namesAFeed(url)) {
      found.add(url.toString())
    }
  }
  return [...found]
}

/** The same address under the Ukrainian names of the `rus` or `ru` it holds; none when it holds neither. */
function ukrainianNamesOf(address: string): string[] {
  const url = new URL(address)
  const path = `${url.pathname}${url.search}`
  const word = RUSSIAN_NAME.exec(path)?.[1]?.toLowerCase() ?? ''
  return (UKRAINIAN_NAMES[word] ?? []).map((name) => new URL(path.replace(RUSSIAN_NAME, name), url).toString())
}

/** The same address in the site's Ukrainian section (`/uk`), where a site keeps the Ukrainian copy of a feed; none for one already there. */
export function ukrainianSectionOf(address: string): string | undefined {
  const url = new URL(address)
  if (UKRAINIAN_SECTION.test(url.pathname)) {
    return undefined
  }
  url.pathname = `/uk${url.pathname}`
  return url.toString()
}

/** The addresses to ask for the feed of the site at `home`, each once; `html` is its homepage, absent when that could not be read. */
export function feedAddressesOf(html: string | undefined, home: string): FeedAddresses {
  const fromPage =
    html === undefined
      ? []
      : [...alternateFeedsOf(html, home).slice(0, MAX_NAMED), ...linkedFeedsOf(html, home).slice(0, MAX_NAMED)].filter(
          (address) => !COMMENTS.test(new URL(address).pathname)
        )
  const named = new Set(fromPage.flatMap((address) => [address, ...ukrainianNamesOf(address)]))
  const guessed = USUAL_PATHS.map((path) => new URL(path, home).toString()).filter((address) => !named.has(address))
  return { named: [...named], guessed }
}
