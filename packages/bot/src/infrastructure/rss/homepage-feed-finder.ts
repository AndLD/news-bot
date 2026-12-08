import type { FeedFinder } from '../../application/ports/feed-finder'
import type { FeedReader, FeedReading } from '../../application/ports/feed-reader'
import { areTitlesUkrainian, type LanguageRules } from '../../domain/language-rules'
import { FeedMissing, type FeedSearch } from '../../domain/outlet'
import { isRefusalStatus } from '../http/http-status'
import { feedAddressesOf, ukrainianSectionOf } from './feed-addresses'
import { feedItemsOf, type RssItem } from './rss-feed'

const REQUEST_TIMEOUT_MS = 10_000

export interface HomepageFeedFinderOptions {
  /** The owner's language rules: the letters Ukrainian does not use, by which a feed's language is told. */
  readonly rules: LanguageRules
  /** The homepage of a domain: `https://<domain>/` unless a test points it at a stub. */
  readonly homeOf?: (domain: string) => string
  readonly requestTimeoutMs?: number
}

/** What a request got: the text of the answer, if it gave one, and whether the site refused. */
interface Answer {
  readonly text?: string
  readonly refused: boolean
}

/** An address that answered with a feed. */
interface Feed {
  readonly address: string
  readonly items: number
  readonly ukrainian: boolean
}

function itemsOf(text: string): RssItem[] | undefined {
  try {
    return feedItemsOf(text)
  } catch {
    return undefined
  }
}

/** The feed to take: one in Ukrainian before any other, then the one with the most items, then the one asked first. */
function bestOf(feeds: readonly Feed[]): Feed | undefined {
  return [...feeds].sort(
    (first, second) => Number(second.ukrainian) - Number(first.ukrainian) || second.items - first.items
  )[0]
}

/**
 * Finds an outlet's own feed (task 8.5, I-20): asks every address its homepage names (alternate and ordinary links) and the usual paths, also
 * when the homepage cannot be read, and, when none of the feeds found is in Ukrainian, the same paths in the site's Ukrainian section. Of those
 * that answer with a feed it takes the Ukrainian one with the most items. Each address is asked once, never retried. With no feed it says
 * whether the site refused its homepage or an address it names; a refusal is never worked around.
 */
export class HomepageFeedFinder implements FeedFinder, FeedReader {
  private readonly rules: LanguageRules
  private readonly homeOf: (domain: string) => string
  private readonly requestTimeoutMs: number

  constructor(options: HomepageFeedFinderOptions) {
    this.rules = options.rules
    this.homeOf = options.homeOf ?? ((domain) => `https://${domain}/`)
    this.requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  }

  async find(domain: string): Promise<FeedSearch> {
    const home = this.homeOf(domain)
    const page = await this.get(home)
    const { named, guessed } = feedAddressesOf(page.text, home)
    let refused = page.refused
    const feeds: Feed[] = []
    const ask = async (address: string): Promise<Answer> => {
      const answer = await this.get(address)
      const feed = answer.text === undefined ? undefined : this.feedAt(address, answer.text)
      if (feed !== undefined) {
        feeds.push(feed)
      }
      return answer
    }
    for (const address of named) {
      refused = (await ask(address)).refused || refused
    }
    // A refused guess says nothing: some sites refuse every path they do not have
    for (const address of guessed) {
      await ask(address)
    }
    if (!feeds.some(({ ukrainian }) => ukrainian)) {
      const asked = new Set([...named, ...guessed])
      for (const address of feeds.map((feed) => ukrainianSectionOf(feed.address))) {
        if (address !== undefined && !asked.has(address)) {
          await ask(address)
        }
      }
    }
    const best = bestOf(feeds)
    if (best !== undefined) {
      return { feedUrl: best.address }
    }
    return { feedMissing: refused ? FeedMissing.Refused : FeedMissing.None }
  }

  /** What `address` answers when an administrator adds it (task 8.8). */
  async read(address: string): Promise<FeedReading> {
    const { text, refused } = await this.get(address)
    if (text === undefined) {
      return { reason: refused ? 'the site refuses the request' : 'it does not answer' }
    }
    const items = itemsOf(text)
    return items === undefined ? { reason: 'the answer is not a feed' } : { items: items.length }
  }

  private feedAt(address: string, text: string): Feed | undefined {
    const items = itemsOf(text)
    if (items === undefined) {
      return undefined
    }
    const titles = items.map(({ title }) => title ?? '')
    return { address, items: items.length, ukrainian: areTitlesUkrainian(titles, this.rules) }
  }

  /** The answer at `address`; one that cannot be read has no text. */
  private async get(address: string): Promise<Answer> {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(this.requestTimeoutMs) })
      if (!response.ok) {
        return { refused: isRefusalStatus(response.status) }
      }
      return { text: await response.text(), refused: false }
    } catch {
      return { refused: false }
    }
  }
}
