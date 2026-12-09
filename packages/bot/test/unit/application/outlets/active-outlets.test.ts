import { ActiveOutlets } from '../../../../src/application/outlets/active-outlets'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

describe('the active outlets as the sources use them', () => {
  const warnings: object[] = []
  let store: MemoryOutlets
  const active = (): ActiveOutlets => new ActiveOutlets(store, ['rt.com'], { warn: (fields) => warnings.push(fields) })

  beforeEach(() => {
    warnings.length = 0
    store = new MemoryOutlets([
      anOutlet('nv.ua', { feedUrl: 'https://nv.ua/rss' }),
      anOutlet('pravda.com.ua', { feedUrl: 'https://pravda.com.ua/rss/found' }),
      anOutlet('tsn.ua'),
      anOutlet('unian.ua', { state: 'off', feedUrl: 'https://unian.ua/rss' }),
      anOutlet('news.rt.com', { feedUrl: 'https://news.rt.com/rss' })
    ])
  })

  it('give Tavily the owner’s domains, then the active outlets’, once each, none switched off or blocked', async () => {
    expect(await active().domains(['pravda.com.ua', 'suspilne.media'])).toEqual([
      'pravda.com.ua',
      'suspilne.media',
      'nv.ua',
      'tsn.ua'
    ])
  })

  it('give the feeds the owner’s, then the active outlets’ that have one and are not the owner’s', async () => {
    const owner = [{ domain: 'pravda.com.ua', url: 'https://www.pravda.com.ua/rss/view_news/' }]
    expect(await active().feeds(owner)).toEqual([...owner, { domain: 'nv.ua', url: 'https://nv.ua/rss' }])
  })

  it('count a feed of the owner’s on a subdomain as the outlet’s (I-21)', async () => {
    const owner = [{ domain: 'sport.nv.ua', url: 'https://sport.nv.ua/rss' }]
    expect(await active().feeds(owner)).toEqual([
      ...owner,
      { domain: 'pravda.com.ua', url: 'https://pravda.com.ua/rss/found' }
    ])
  })

  it('give the owner’s alone, logged, when the store cannot be read', async () => {
    store.down = true
    expect(await active().domains(['pravda.com.ua'])).toEqual(['pravda.com.ua'])
    expect(await active().feeds([])).toEqual([])
    expect(warnings).toHaveLength(2)
  })
})
