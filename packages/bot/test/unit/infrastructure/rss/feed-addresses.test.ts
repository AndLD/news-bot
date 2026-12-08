import {
  alternateFeedsOf,
  feedAddressesOf,
  linkedFeedsOf,
  ukrainianSectionOf
} from '../../../../src/infrastructure/rss/feed-addresses'

const HOME = 'https://news.example.ua/'
const anchor = (href: string): string => `<a href="${href}">стрічка</a>`

describe('the addresses of an outlet’s feed', () => {
  it('takes the ordinary links to its own site that name a feed', () => {
    const html = [
      '/rss/all.rss',
      'https://www.news.example.ua/?feed=rss2',
      'https://sport.news.example.ua/atom.xml#top',
      'https://other.example.ua/rss',
      'mailto:rss@news.example.ua',
      'http://[bad',
      '/news/atom-power-station-starts-work-again',
      '/novyny/energoatomu'
    ]
      .map(anchor)
      .concat('<a name="rss">без адреси</a>')
      .join('')

    expect(linkedFeedsOf(html, HOME)).toEqual([
      'https://news.example.ua/rss/all.rss',
      'https://www.news.example.ua/?feed=rss2',
      'https://sport.news.example.ua/atom.xml'
    ])
  })

  it('takes only the alternate links that are of RSS or Atom and have an address', () => {
    const html = [
      '<link type="application/rss+xml" href="/no-rel.xml">',
      '<link rel="alternate" href="/no-type.xml">',
      '<link rel="alternate" type="application/rss+xml">',
      '<link rel="alternate" type="application/atom+xml" href="/atom.xml">'
    ].join('')

    expect(alternateFeedsOf(html, HOME)).toEqual([`${HOME}atom.xml`])
  })

  it('adds the Ukrainian names of an address that holds ru, and leaves out a feed of comments', () => {
    const html = [anchor('/rss/news_ru.xml'), anchor('/comments/feed/')].join('')

    expect(feedAddressesOf(html, HOME).named).toEqual([
      'https://news.example.ua/rss/news_ru.xml',
      'https://news.example.ua/rss/news_uk.xml',
      'https://news.example.ua/rss/news_ua.xml'
    ])
  })

  it('guesses the usual paths when the homepage cannot be read', () => {
    const paths = ['rss', 'feed', 'rss/all', 'rss/all.rss', 'rss.xml', 'feed.xml', 'xml/rss.xml']

    expect(feedAddressesOf(undefined, HOME)).toEqual({ named: [], guessed: paths.map((path) => `${HOME}${path}`) })
  })

  it('takes no more than ten ordinary links of the homepage', () => {
    const html = Array.from({ length: 30 }, (_, index) => anchor(`/rss/${String(index)}`)).join('')

    expect(feedAddressesOf(html, HOME).named).toHaveLength(10)
  })

  it('gives an address its Ukrainian section, unless it is there already', () => {
    expect(ukrainianSectionOf(`${HOME}rss/all`)).toBe(`${HOME}uk/rss/all`)
    expect(ukrainianSectionOf(`${HOME}ua/rss`)).toBeUndefined()
  })
})
