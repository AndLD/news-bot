import { MergeOutlets } from '../../../../src/application/outlets/merge-outlets'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

describe('the merge of the stored outlets at start (I-21)', () => {
  const logged: string[] = []
  const merge = (store: MemoryOutlets): Promise<void> =>
    new MergeOutlets({
      outlets: store,
      neverAdd: ['ukr.net'],
      log: { info: (_fields, message) => logged.push(message), warn: (_fields, message) => logged.push(message) }
    }).run()

  beforeEach(() => {
    logged.length = 0
  })

  it('removes a domain that is never added and leaves one outlet a domain, once', async () => {
    const store = new MemoryOutlets([anOutlet('ukr.net'), anOutlet('rbc.ua'), anOutlet('sport.rbc.ua')])

    await merge(store)
    await merge(store)

    expect([...store.outlets.keys()]).toEqual(['rbc.ua'])
    expect(logged).toEqual(['outlets that are never added were removed', 'outlets of one domain were merged'])
  })

  it('logs a store that fails, and never throws', async () => {
    const store = new MemoryOutlets([anOutlet('sport.rbc.ua')])
    store.down = true

    await expect(merge(store)).resolves.toBeUndefined()

    expect(logged).toEqual(['the stored outlets could not be merged'])
  })
})
