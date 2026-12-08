import { CandidateFate } from '../../../src/domain/candidate-fate'
import { breakdownOf } from '../../../src/domain/run-breakdown'
import { aCandidateRecord } from '../../support/builders/candidate-record'

const economy = { topicId: 'economy' }
const kyiv = { topicId: 'local', partId: 'kyiv' }
const kept = { placement: economy, importance: 3 }

describe('breakdownOf', () => {
  it('counts what became of the candidates of each search topic, in the order the run found the topics', () => {
    const records = [
      aCandidateRecord(5, economy, { fate: CandidateFate.Taken, ...kept }),
      aCandidateRecord(0, kyiv, { fate: CandidateFate.SameLink }),
      aCandidateRecord(1, kyiv, { fate: CandidateFate.Excluded, group: 'crime' }),
      aCandidateRecord(2, kyiv, { fate: CandidateFate.OutOfScope }),
      aCandidateRecord(3, kyiv, { fate: CandidateFate.SameEvent, ...kept }),
      aCandidateRecord(4, economy, { fate: CandidateFate.Kept, ...kept }, { foundBy: ['tavily', 'rss'] }),
      aCandidateRecord(6, economy, undefined, { foundBy: ['rss'] })
    ]

    expect(breakdownOf(records)).toEqual([
      {
        searchTopic: kyiv,
        found: 4,
        sameLinks: 1,
        kept: 1,
        excluded: 1,
        unjudged: 0,
        outOfScope: 1,
        sameEvents: 1,
        taken: 0,
        byGroup: { crime: 1 },
        bySource: { tavily: 4 }
      },
      {
        searchTopic: economy,
        found: 3,
        sameLinks: 0,
        kept: 2,
        excluded: 0,
        unjudged: 0,
        outOfScope: 0,
        sameEvents: 0,
        taken: 1,
        byGroup: {},
        bySource: { tavily: 2, rss: 2 }
      }
    ])
  })

  it('counts no source for a record made before the sources were recorded (task 8.1)', () => {
    const { foundBy, ...older } = aCandidateRecord(0, economy)
    expect(foundBy).toEqual(['tavily'])
    expect(breakdownOf([older])).toEqual([expect.objectContaining({ found: 1, bySource: {} })])
  })

  it('adds up to the found ones for the candidates of a run that succeeded (task 6.15)', () => {
    const fates = [
      { fate: CandidateFate.SameLink },
      { fate: CandidateFate.OutOfScope },
      { fate: CandidateFate.Excluded, group: 'crime' },
      { fate: CandidateFate.Excluded, group: 'fixed:usd' },
      { fate: CandidateFate.Unjudged },
      { fate: CandidateFate.SameEvent, ...kept },
      { fate: CandidateFate.Taken, ...kept }
    ] as const
    const [topic] = breakdownOf(fates.map((judgement, index) => aCandidateRecord(index, economy, judgement)))

    expect(topic).toMatchObject({ found: 7, unjudged: 1, kept: 2, byGroup: { crime: 1, 'fixed:usd': 1 } })
    if (topic !== undefined) {
      expect(topic.sameLinks + topic.outOfScope + topic.excluded + topic.unjudged + topic.kept).toBe(topic.found)
      expect(topic.sameEvents + topic.taken).toBe(topic.kept)
    }
  })

  it('is empty for a run with no records', () => {
    expect(breakdownOf([])).toEqual([])
  })
})
