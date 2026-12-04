import { OutletSwitch } from '../../../../src/application/outlets/outlet-switch'
import { anOutlet, MemoryOutlets } from '../../../support/fakes/memory-outlets'

describe('the outlets in the admin bot', () => {
  it('are listed the most kept first, then by domain', async () => {
    const store = new MemoryOutlets([
      anOutlet('unian.ua', { keptRuns: 3 }),
      anOutlet('nv.ua', { keptRuns: 3 }),
      anOutlet('tsn.ua', { keptRuns: 8 })
    ])
    expect((await new OutletSwitch(store).list()).map(({ domain }) => domain)).toEqual(['tsn.ua', 'nv.ua', 'unian.ua'])
  })
})
