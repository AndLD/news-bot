import { composeDigest } from '../../../src/domain/digest'
import type { Digest } from '../../../src/domain/digest'
import { MediaKind } from '../../../src/domain/media-kind'
import type { PostTemplate } from '../../../src/domain/post-template'
import { escapeHtml, PostBlockKind, renderPost } from '../../../src/domain/render-post'
import type { Topic } from '../../../src/domain/topic'
import { aNewsItem } from '../../support/builders/news-item'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка, фінанси та світ', icon: '💰', parts: [] },
  {
    id: 'local',
    name: 'Локальні',
    icon: '📍',
    note: 'великі міста',
    parts: [
      { id: 'cities', name: 'Міста та влада' },
      { id: 'systemic', name: 'Системні зміни' }
    ]
  }
]

/** The template of the owner's draft, as `config/post-template.json` gives it. */
const template: PostTemplate = {
  header: { text: '🇺🇦 Головне за {date}', style: 'bold', upperCase: true },
  subheader: { text: '{weekday} · дайджест новин', style: 'italic' },
  topic: { text: '{icon} {name}', style: 'bold' },
  topicNote: { text: '· {note}', style: 'italic' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source', emoji: '▪️' },
  footer: [
    { text: '💬 Бережіть себе', style: 'spoiler' },
    { text: '#дайджест #Україна', style: 'plain' }
  ]
}

// 22:30 UTC on Tuesday the 1st is already Wednesday the 2nd in Kyiv
const at = new Date('2026-12-01T22:30:00Z')

function digestOf(...items: Parameters<typeof aNewsItem>[0][]): Digest {
  const digest = composeDigest(
    items.map((item) => aNewsItem(item)),
    topics,
    30
  )
  if (digest === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return digest
}

const fixtureDigest = (): Digest =>
  digestOf(
    { id: 'rate', title: 'НБУ зберіг ставку', source: 'НБУ', link: 'https://bank.gov.ua/a?x=1&y=2', importance: 3 },
    { id: 'euro', title: 'Курс євро', source: 'Мінфін', link: 'https://minfin.ua/euro', importance: 2 },
    {
      id: 'metro',
      title: 'Київ відкрив <нову> станцію & депо',
      source: 'КМДА',
      link: 'https://kyivcity.gov.ua/m',
      placement: { topicId: 'local', partId: 'cities' },
      importance: 2
    },
    {
      id: 'bridge',
      title: 'Міст у Дніпрі',
      source: 'Dnipro "media"',
      link: 'https://dnipro.media/b',
      placement: { topicId: 'local', partId: 'cities' },
      importance: 1
    },
    {
      id: 'tariff',
      title: 'Новий тариф',
      source: 'НКРЕКП',
      link: 'https://nerc.gov.ua/t',
      placement: { topicId: 'local', partId: 'systemic' }
    }
  )

describe('renderPost', () => {
  it('lays the post out as the owner draft: header, a collapsed quote per topic, the source as the link, an empty line between items, a footer', () => {
    expect(renderPost(fixtureDigest(), template, at)).toEqual({
      blocks: [
        {
          kind: PostBlockKind.Lines,
          lines: ['<b>🇺🇦 ГОЛОВНЕ ЗА 2 ГРУДНЯ</b>', '<i>Середа · дайджест новин</i>']
        },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: [
            '▪️ НБУ зберіг ставку · <a href="https://bank.gov.ua/a?x=1&amp;y=2">НБУ</a>',
            '',
            '▪️ Курс євро · <a href="https://minfin.ua/euro">Мінфін</a>'
          ]
        },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>📍 Локальні</b> <i>· великі міста</i>',
          lines: [
            '<u>Міста та влада</u>',
            '▪️ Київ відкрив &lt;нову&gt; станцію &amp; депо · <a href="https://kyivcity.gov.ua/m">КМДА</a>',
            '',
            '▪️ Міст у Дніпрі · <a href="https://dnipro.media/b">Dnipro &quot;media&quot;</a>',
            '',
            '<u>Системні зміни</u>',
            '▪️ Новий тариф · <a href="https://nerc.gov.ua/t">НКРЕКП</a>'
          ]
        },
        {
          kind: PostBlockKind.Lines,
          lines: ['<tg-spoiler>💬 Бережіть себе</tg-spoiler>', '#дайджест #Україна']
        }
      ]
    })
  })

  it('leaves out what the template or the topic does not give: the line under the header, the note, the icon, the emoji and the footer', () => {
    const rendered = renderPost(
      digestOf({ id: 'one', title: 'Одна новина', source: 'A & B', link: 'https://example.com/1' }),
      {
        header: { text: 'Новини за {date}', style: 'bold' },
        topic: { text: '{icon} {name}', style: 'bold' },
        topicPart: { text: '{name}', style: 'italic' },
        item: { text: '{emoji} {title} ({source})', style: 'plain', linked: 'title' }
      },
      at
    )
    expect(rendered).toEqual({
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['<b>Новини за 2 грудня</b>'] },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: ['<a href="https://example.com/1">Одна новина</a> (A &amp; B)']
        }
      ]
    })
  })

  it('shows a topic without an icon, and a topic note only when the template gives its line', () => {
    const bare: Topic[] = [{ id: 'economy', name: 'Економіка', note: 'світ', parts: [] }]
    const digest = composeDigest([aNewsItem({ title: 'Т' })], bare, 30) as Digest
    const withoutNote: PostTemplate = { ...template, topicNote: undefined }
    expect(renderPost(digest, template, at).blocks[1]).toMatchObject({ heading: '<b>Економіка</b> <i>· світ</i>' })
    expect(renderPost(digest, withoutNote, at).blocks[1]).toMatchObject({ heading: '<b>Економіка</b>' })
  })

  it('shows the summary, styles an item, and keeps the media', () => {
    const rendered = renderPost(
      digestOf({ summary: 'Ставка — 15,5 %', source: 'A & B' }),
      {
        ...template,
        header: { text: '<Дайджест> {weekday}', style: 'plain' },
        subheader: undefined,
        item: { text: '{title}: {summary} {source}', style: 'italic', linked: 'source' },
        footer: [{ text: 'Станом на {date}', style: 'underline' }],
        media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
      },
      at
    )
    expect(rendered).toEqual({
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['&lt;Дайджест&gt; Середа'] },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: ['<i>Новина item-1: Ставка — 15,5 % <a href="https://example.com/news/item-1">A &amp; B</a></i>']
        },
        { kind: PostBlockKind.Lines, lines: ['<u>Станом на 2 грудня</u>'] }
      ],
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })
  })

  it('leaves a placeholder the line does not fill empty', () => {
    const rendered = renderPost(
      digestOf({ title: 'Без посилання' }),
      { ...template, header: { text: 'Огляд {name}', style: 'plain' }, subheader: undefined },
      at
    )
    expect(rendered.blocks[0]).toEqual({ kind: PostBlockKind.Lines, lines: ['Огляд'] })
  })
})

describe('escapeHtml', () => {
  it('escapes the characters Telegram reads as HTML', () => {
    expect(escapeHtml('a < b & c > "d"')).toBe('a &lt; b &amp; c &gt; &quot;d&quot;')
  })
})
