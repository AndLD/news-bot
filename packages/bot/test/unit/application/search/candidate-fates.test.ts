import { CandidateFates } from '../../../../src/application/search/candidate-fates'
import { CandidateFate } from '../../../../src/domain/candidate-fate'
import { aCandidate } from '../../../support/builders/selected-candidate'

const AT = new Date('2026-12-01T10:00:00Z')
const economy = { topicId: 'economy' }

describe('the fates of the candidates of a run', () => {
  const a = aCandidate('a')
  const b = aCandidate('b')
  const c = aCandidate('c')
  const d = aCandidate('d')
  const e = aCandidate('e')
  const f = aCandidate('f')
  const g = aCandidate('g')
  const fatesOf = (fates: CandidateFates): unknown[] =>
    fates.records('run-1', AT).map(({ link, fate }) => ({ link: link.split('/').pop(), fate }))

  it('records each candidate as found by its search topic, with the placement only, until a stage judges it', () => {
    const fates = new CandidateFates()
    const economyWithWords = { topicId: 'economy', words: ['ціни'] }
    fates.found(economyWithWords, [a])
    fates.found({ topicId: 'local', partId: 'kyiv' }, [b])

    expect(fates.records('run-1', AT)).toEqual([
      {
        runId: 'run-1',
        index: 0,
        searchTopic: { topicId: 'economy' },
        title: a.title,
        link: a.link,
        source: a.source,
        publishedAt: a.publishedAt,
        foundBy: ['tavily'],
        recordedAt: AT,
        fate: CandidateFate.Found
      },
      expect.objectContaining({
        index: 1,
        searchTopic: { topicId: 'local', partId: 'kyiv' },
        fate: CandidateFate.Found
      })
    ])
  })

  it('tells each fate a stage gives, with the group of an excluded one and the topic and importance of a kept one', () => {
    const fates = new CandidateFates()
    fates.found(economy, [a, b, c, d, e, f, g])
    fates.linksMatched([b, c, d, e, f, g])
    const keptE = { candidate: e, placement: economy, importance: 2 }
    const keptF = { candidate: f, placement: { topicId: 'local', partId: 'kyiv' }, importance: 5 }
    const keptG = { candidate: g, placement: economy, importance: 4 }
    fates.selected({
      kept: [keptE, keptF, keptG],
      excluded: [{ candidate: b, group: 'crime' }],
      outOfScope: [c],
      unjudged: [d]
    })
    fates.deduplicated([keptE, keptF, keptG], [keptF, keptG])
    fates.stored(keptF, true)
    fates.stored(keptG, false)

    expect(fatesOf(fates)).toEqual([
      { link: 'a', fate: CandidateFate.SameLink },
      { link: 'b', fate: CandidateFate.Excluded },
      { link: 'c', fate: CandidateFate.OutOfScope },
      { link: 'd', fate: CandidateFate.Unjudged },
      { link: 'e', fate: CandidateFate.SameEvent },
      { link: 'f', fate: CandidateFate.Taken },
      { link: 'g', fate: CandidateFate.SameLink }
    ])
    const records = fates.records('run-1', AT)
    expect(records[1]).toMatchObject({ group: 'crime' })
    expect(records[4]).toMatchObject({ placement: economy, importance: 2 })
    expect(records[5]).toMatchObject({ placement: { topicId: 'local', partId: 'kyiv' }, importance: 5 })
  })

  it('keeps the fate of a kept candidate when the run fails before the deduplication', () => {
    const fates = new CandidateFates()
    fates.found(economy, [a])
    fates.linksMatched([a])
    fates.selected({
      kept: [{ candidate: a, placement: economy, importance: 3 }],
      excluded: [],
      outOfScope: [],
      unjudged: []
    })

    expect(fates.records('run-1', AT)).toEqual([
      expect.objectContaining({ fate: CandidateFate.Kept, placement: economy, importance: 3 })
    ])
  })

  it('ignores a candidate that no search of the run found', () => {
    const fates = new CandidateFates()
    fates.found(economy, [a])
    fates.selected({ kept: [], excluded: [], outOfScope: [b], unjudged: [] })

    expect(fatesOf(fates)).toEqual([{ link: 'a', fate: CandidateFate.Found }])
  })
})
