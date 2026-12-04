import type { FeedFinder } from '../../application/ports/feed-finder'
import { feedItemsOf } from './rss-feed'

const REQUEST_TIMEOUT_MS = 10_000
const LINK = /<link\b([^>]*)>/gi
const FEED_TYPE = /^application\/(?:rss|atom)\+xml$/i
/** The paths tried when the homepage names no feed. */
const USUAL_PATHS = ['/rss', '/feed'] as const

export interface HomepageFeedFinderOptions {
  /** The homepage of a domain: `https://<domain>/` unless a test points it at a stub. */
  readonly homeOf?: (domain: string) => string
  readonly requestTimeoutMs?: number
}

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(attributes)
  return match?.[2]?.replace(/&amp;/g, '&')
}

/** The addresses of the feeds a page names in its `<link rel="alternate">` of RSS or Atom, in its order, resolved against the page. */
export function alternateFeedsOf(html: string, page: string): string[] {
  const found: string[] = []
  for (const [, attributes = ''] of html.matchAll(LINK)) {
    const rel = attributeOf(attributes, 'rel')?.toLowerCase().split(/\s+/) ?? []
    const type = attributeOf(attributes, 'type') ?? ''
    const href = attributeOf(attributes, 'href')
    if (rel.includes('alternate') && FEED_TYPE.test(type.trim()) && href !== undefined) {
      try {
        found.push(new URL(href.trim(), page).toString())
      } catch {
        // An address that cannot be read is no feed
      }
    }
  }
  return found
}

/**
 * Finds an outlet's own feed (task 8.5): the first `<link rel="alternate">` of RSS or Atom of its homepage that answers with a feed, else
 * `/rss`, else `/feed` of its homepage, if one answers with a feed. Each address is asked once, never retried; none found is no feed.
 */
export class HomepageFeedFinder implements FeedFinder {
  private readonly homeOf: (domain: string) => string
  private readonly requestTimeoutMs: number

  constructor(options: HomepageFeedFinderOptions = {}) {
    this.homeOf = options.homeOf ?? ((domain) => `https://${domain}/`)
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  async find(domain: string): Promise<string | undefined> {
    const home = this.homeOf(domain)
    const page = await this.get(home)
    const named = page === undefined ? [] : alternateFeedsOf(page, home)
    for (const address of [...named, ...USUAL_PATHS.map((path) => new URL(path, home).toString())]) {
      if (await this.isFeed(address)) {
        return address
      }
    }
    return undefined
  }

  private async isFeed(address: string): Promise<boolean> {
    const text = await this.get(address)
    if (text === undefined) {
      return false
    }
    try {
      feedItemsOf(text)
      return true
    } catch {
      return false
    }
  }

  /** The text at `address`, or none when it cannot be read. */
  private async get(address: string): Promise<string | undefined> {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(this.requestTimeoutMs) })
      return response.ok ? await response.text() : undefined
    } catch {
      return undefined
    }
  }
}
