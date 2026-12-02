import { DropKnownLinks } from '../../../../src/application/deduplication/drop-known-links'
import { StoreFailed } from '../../../../src/application/errors/store-failed'
import { aCandidate } from '../../../support/builders/selected-candidate'

describe('DropKnownLinks', () => {
  it('keeps the first candidate of each link and drops the ones whose link is stored', async () => {
    const asked: string[][] = []
    const dropKnownLinks = new DropKnownLinks({
      storedLinks: (links) => {
        asked.push([...links])
        return Promise.resolve(new Set(['example.com/news/stored']))
      }
    })
    const first = aCandidate('a', { link: 'https://example.com/news/a?utm_medium=rss' })
    const twin = aCandidate('a-twin', { link: 'https://www.example.com/news/a/' })
    const stored = aCandidate('stored', { link: 'http://example.com/news/stored' })
    const fresh = aCandidate('b')

    await expect(dropKnownLinks.drop([first, twin, stored, fresh])).resolves.toEqual([first, fresh])
    expect(asked).toEqual([['example.com/news/a', 'example.com/news/stored', 'example.com/news/b']])
  })

  it('reads nothing when no candidate has a link', async () => {
    const storedLinks = jest.fn()
    await expect(
      new DropKnownLinks({ storedLinks }).drop([aCandidate('broken', { link: 'not a link' })])
    ).resolves.toEqual([])
    expect(storedLinks).not.toHaveBeenCalled()
  })

  it('fails with the failure of the store', async () => {
    const failure = new StoreFailed('read the stored links', new Error('down'))
    const dropKnownLinks = new DropKnownLinks({ storedLinks: () => Promise.reject(failure) })

    await expect(dropKnownLinks.drop([aCandidate('a')])).rejects.toBe(failure)
  })
})
