import { BreakdownOutcome, RunBreakdowns } from '../../../../src/application/search/run-breakdowns'
import { CandidateFate } from '../../../../src/domain/candidate-fate'
import { RunTrigger } from '../../../../src/domain/run-trigger'
import { startSearchRun, type SearchRun } from '../../../../src/domain/search-run'
import { aCandidateRecord } from '../../../support/builders/candidate-record'

const window = { from: new Date('2026-11-30T05:00:00Z'), to: new Date('2026-12-01T05:00:00Z') }
const runOf = (id: string): SearchRun => startSearchRun(id, window, window.to, RunTrigger.Manual)

describe('the breakdown of a run', () => {
  const stored = new Map([
    ['run-1', runOf('run-1')],
    ['run-2', runOf('run-2')]
  ])
  let latest: SearchRun | undefined
  const asked: string[] = []
  const breakdowns = new RunBreakdowns({
    runs: {
      findById: (id) => Promise.resolve(stored.get(id)),
      latest: () => Promise.resolve(latest)
    },
    candidates: {
      ofRun: (runId) => {
        asked.push(runId)
        return Promise.resolve(
          runId === 'run-2' ? [aCandidateRecord(0, { topicId: 'economy' }, { fate: CandidateFate.SameLink })] : []
        )
      }
    }
  })

  beforeEach(() => {
    latest = stored.get('run-2')
    asked.length = 0
  })

  it('breaks down the run that started last when no id is given', async () => {
    expect(await breakdowns.of(undefined)).toEqual({
      outcome: BreakdownOutcome.Found,
      run: stored.get('run-2'),
      topics: [expect.objectContaining({ searchTopic: { topicId: 'economy' }, found: 1, sameLinks: 1 })]
    })
  })

  it('breaks down the run of the id given, with no topics when none of its candidates is recorded', async () => {
    expect(await breakdowns.of('run-1')).toEqual({
      outcome: BreakdownOutcome.Found,
      run: stored.get('run-1'),
      topics: []
    })
    expect(asked).toEqual(['run-1'])
  })

  it('says when no run has the id, or when no run was ever started', async () => {
    latest = undefined
    expect(await breakdowns.of('run-9')).toEqual({ outcome: BreakdownOutcome.NotFound, runId: 'run-9' })
    expect(await breakdowns.of(undefined)).toEqual({ outcome: BreakdownOutcome.NoRun })
    expect(asked).toEqual([])
  })
})
