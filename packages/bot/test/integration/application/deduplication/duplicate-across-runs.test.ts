import { DeduplicateEvents } from '../../../../src/application/deduplication/deduplicate-events'
import { DropKnownLinks } from '../../../../src/application/deduplication/drop-known-links'
import { takeNewsItem } from '../../../../src/domain/news-item'
import type { SelectedCandidate } from '../../../../src/domain/selected-candidate'
import { createTimeWindow } from '../../../../src/domain/time-window'
import { MongoNewsItemRepository } from '../../../../src/infrastructure/mongodb/mongo-news-item-repository'
import { aSelected } from '../../../support/builders/selected-candidate'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { useTestDatabase } from '../../support/test-database'

/** The news item a run takes of a story. */
const take = (
  runId: string,
  id: string,
  { candidate, placement, importance }: SelectedCandidate
): ReturnType<typeof takeNewsItem> => takeNewsItem({ id, runId, ...candidate, placement, importance })

describe('taking each story once across two runs', () => {
  const db = useTestDatabase()
  let items: MongoNewsItemRepository

  beforeAll(async () => {
    items = new MongoNewsItemRepository(db())
    await items.ensureIndexes()
  })

  it('drops in the second run the story of the first, by its link and by its event', async () => {
    const firstWindow = createTimeWindow(new Date('2026-11-30T14:00:00Z'), new Date('2026-12-01T05:00:00Z'))
    const nbu = aSelected('nbu', 4, {
      title: 'НБУ зберіг облікову ставку',
      link: 'https://example.com/news/nbu',
      publishedAt: new Date('2026-11-30T16:00:00Z')
    })
    const firstModel = new FakeLanguageModel().reply({ answer: { events: [{ refs: ['n1'], storedRef: null }] } })
    const [firstStory] = await new DeduplicateEvents(firstModel, items, { warn: () => undefined }).deduplicate(
      [nbu],
      firstWindow
    )
    expect(firstStory).toBe(nbu)
    await items.addNew([take('run-1', 'item-nbu', nbu)])

    const secondWindow = createTimeWindow(firstWindow.to, new Date('2026-12-01T14:00:00Z'))
    const sameLink = aSelected('nbu-utm', 4, { link: 'http://www.example.com/news/nbu/?utm_source=telegram' })
    const sameEvent = aSelected('nbu-other-source', 5, {
      title: 'Нацбанк не змінив облікову ставку',
      link: 'https://other.example.org/nbu-rate',
      publishedAt: new Date('2026-12-01T07:00:00Z')
    })
    const fresh = aSelected('metro', 3, { link: 'https://example.com/news/metro' })
    const candidates = [sameLink, sameEvent, fresh].map(({ candidate }) => candidate)

    const unknownLinks = await new DropKnownLinks(items).drop(candidates)
    expect(unknownLinks).toEqual([sameEvent.candidate, fresh.candidate])

    const secondModel = new FakeLanguageModel().reply({
      answer: {
        events: [
          { refs: ['n1'], storedRef: 's1' },
          { refs: ['n2'], storedRef: null }
        ]
      }
    })
    const stories = await new DeduplicateEvents(secondModel, items, { warn: () => undefined }).deduplicate(
      [sameEvent, fresh],
      secondWindow
    )
    expect(stories).toEqual([fresh])
    const storedInput = JSON.parse(secondModel.requests[0]?.input ?? '') as {
      storedItems: { ref: string; title: string }[]
    }
    expect(storedInput.storedItems).toEqual([
      expect.objectContaining({ ref: 's1', title: 'НБУ зберіг облікову ставку' })
    ])

    await items.addNew(stories.map((story) => take('run-2', 'item-metro', story)))
    expect((await items.ofRun('run-2')).map((item) => item.link)).toEqual(['https://example.com/news/metro'])
  })
})
