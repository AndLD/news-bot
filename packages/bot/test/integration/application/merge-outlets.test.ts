import { MergeOutlets } from '../../../src/application/outlets/merge-outlets'
import { MongoOutletRepository } from '../../../src/infrastructure/mongodb/mongo-outlet-repository'
import { anOutlet } from '../../support/fakes/memory-outlets'
import { useTestDatabase } from '../support/test-database'

const FEED = 'https://novyny.live/rss'
const OTHERS = Array.from({ length: 19 }, (_, index) => `media${String(index + 1)}.ua`)
/** The 30 outlets of the issue: two domains with four hosts each, one with two, an aggregator and 19 others. */
const STORED = [
  ...['novyny.live', 'transport.novyny.live', 'mobilizatsiya.novyny.live', 'odesa.novyny.live'].map((domain) =>
    anOutlet(domain, { feedUrl: FEED })
  ),
  anOutlet('znaj.ua'),
  anOutlet('tck.znaj.ua', { state: 'off' }),
  anOutlet('amp.znaj.ua'),
  anOutlet('amp.tck.znaj.ua'),
  anOutlet('rbc.ua'),
  anOutlet('sport.rbc.ua'),
  anOutlet('ukr.net'),
  ...OTHERS.map((domain) => anOutlet(domain))
]

describe('the merge of the stored outlets on the database (I-21)', () => {
  const db = useTestDatabase()

  it('leaves one outlet a domain, the switched off one off, with one feed, and changes nothing the next time', async () => {
    const repository = new MongoOutletRepository(db())
    await repository.ensureIndexes()
    await repository.add(STORED)
    const merge = new MergeOutlets({
      outlets: repository,
      neverAdd: ['ukr.net'],
      log: { info: () => undefined, warn: () => undefined }
    })
    expect(await repository.all()).toHaveLength(30)

    await merge.run()
    const merged = await repository.all()
    await merge.run()

    expect(merged.map(({ domain }) => domain)).toEqual([...OTHERS, 'novyny.live', 'rbc.ua', 'znaj.ua'].sort())
    expect(merged).toContainEqual(anOutlet('novyny.live', { feedUrl: FEED }))
    expect(merged).toContainEqual(anOutlet('znaj.ua', { state: 'off' }))
    expect(await repository.all()).toEqual(merged)
  })
})
