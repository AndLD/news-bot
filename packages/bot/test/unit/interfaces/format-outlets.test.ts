import { AdminBotText } from '../../../src/interfaces/admin-bot/admin-bot-texts'
import { formatOutletsAdded } from '../../../src/interfaces/admin-bot/format-outlets'
import { anOutlet } from '../../support/fakes/memory-outlets'

describe('the notice of the outlets a run added', () => {
  it('names them and how to remove one', () => {
    const text = formatOutletsAdded([anOutlet('nv.ua'), anOutlet('unian.ua')])
    expect(text).toBe(AdminBotText.OutletsAdded(2, 'nv.ua, unian.ua'))
    expect(text).toContain('nv.ua, unian.ua')
    expect(text).toContain('/outlet off <домен>')
  })
})
