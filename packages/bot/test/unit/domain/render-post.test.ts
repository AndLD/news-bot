import { composeDigest } from '../../../src/domain/digest'
import type { Digest } from '../../../src/domain/digest'
import { MediaKind } from '../../../src/domain/media-kind'
import type { PostTemplate } from '../../../src/domain/post-template'
import { escapeHtml, renderPost } from '../../../src/domain/render-post'
import type { Topic } from '../../../src/domain/topic'
import { aNewsItem } from '../../support/builders/news-item'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка, фінанси та світ', parts: [] },
  {
    id: 'local',
    name: 'Локальні',
    parts: [
      { id: 'cities', name: 'Міста та влада' },
      { id: 'systemic', name: 'Системні зміни' }
    ]
  }
]

/** The template of the owner's file `config/post-template.json`. */
const template: PostTemplate = {
  header: { text: 'Новини України за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title} ({source})', style: 'plain', linked: 'title' }
}

// 22:30 UTC on the 1st is already the 2nd in Kyiv
const at = new Date('2026-12-01T22:30:00Z')

function fixtureDigest(): Digest {
  const digest = composeDigest(
    [
      aNewsItem({
        id: 'rate',
        title: 'НБУ зберіг ставку',
        source: 'bank.gov.ua',
        link: 'https://bank.gov.ua/a?x=1&y=2'
      }),
      aNewsItem({
        id: 'metro',
        title: 'Київ відкрив <нову> станцію & депо',
        source: 'kyivcity.gov.ua',
        placement: { topicId: 'local', partId: 'cities' }
      }),
      aNewsItem({
        id: 'tariff',
        title: 'Новий тариф',
        source: 'nerc',
        placement: { topicId: 'local', partId: 'systemic' }
      })
    ],
    topics,
    30
  )
  if (digest === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return digest
}

describe('renderPost', () => {
  it('writes the header, each topic with its items and the two parts of the local topic', () => {
    expect(renderPost(fixtureDigest(), template, at)).toEqual({
      lines: [
        '<b>Новини України за 2 грудня</b>',
        '',
        '<b>Економіка, фінанси та світ</b>',
        '• <a href="https://bank.gov.ua/a?x=1&amp;y=2">НБУ зберіг ставку</a> (bank.gov.ua)',
        '',
        '<b>Локальні</b>',
        '<i>Міста та влада</i>',
        '• <a href="https://example.com/news/metro">Київ відкрив &lt;нову&gt; станцію &amp; депо</a> (kyivcity.gov.ua)',
        '<i>Системні зміни</i>',
        '• <a href="https://example.com/news/tariff">Новий тариф</a> (nerc)'
      ]
    })
  })

  it('links the source when the template says so, shows the summary, and adds the footer and the media', () => {
    const digest = composeDigest([aNewsItem({ summary: 'Ставка — 15,5 %', source: 'A & B' })], topics, 30)
    const rendered = renderPost(
      digest as Digest,
      {
        ...template,
        header: { text: '<Дайджест>', style: 'plain' },
        item: { text: '{title}: {summary} {source}', style: 'italic', linked: 'source' },
        footer: { text: 'Станом на {date}', style: 'italic' },
        media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
      },
      at
    )
    expect(rendered).toEqual({
      lines: [
        '&lt;Дайджест&gt;',
        '',
        '<b>Економіка, фінанси та світ</b>',
        '<i>Новина item-1: Ставка — 15,5 % <a href="https://example.com/news/item-1">A &amp; B</a></i>',
        '',
        '<i>Станом на 2 грудня</i>'
      ],
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })
  })

  it('writes an item without a link when the template links nothing, and leaves a placeholder the line does not fill empty', () => {
    const digest = composeDigest([aNewsItem({ title: 'Без посилання' })], topics, 30)
    const rendered = renderPost(
      digest as Digest,
      { ...template, header: { text: 'Огляд {name}', style: 'plain' }, item: { text: '{title}', style: 'plain' } },
      at
    )
    expect(rendered.lines).toEqual(['Огляд ', '', '<b>Економіка, фінанси та світ</b>', 'Без посилання'])
  })
})

describe('escapeHtml', () => {
  it('escapes the characters Telegram reads as HTML', () => {
    expect(escapeHtml('a < b & c > "d"')).toBe('a &lt; b &amp; c &gt; &quot;d&quot;')
  })
})
