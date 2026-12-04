import type { CandidateRepository } from '../../../../src/application/ports/candidate-repository'
import { RecordCandidates } from '../../../../src/application/search/record-candidates'
import type { CandidateRecord } from '../../../../src/domain/candidate-record'
import { aCandidateRecord } from '../../../support/builders/candidate-record'

const NOW = new Date('2026-12-31T10:00:00Z')

class MemoryCandidates implements Pick<CandidateRepository, 'addMany' | 'deleteRecordedBefore'> {
  readonly added: CandidateRecord[][] = []
  readonly cutoffs: Date[] = []
  failure: Error | undefined
  addMany(records: readonly CandidateRecord[]): Promise<void> {
    this.added.push([...records])
    return this.failure ? Promise.reject(this.failure) : Promise.resolve()
  }
  deleteRecordedBefore(cutoff: Date): Promise<number> {
    this.cutoffs.push(cutoff)
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(4)
  }
}

describe('the recording of the candidates of a run', () => {
  let store: MemoryCandidates
  let lines: { level: string; fields: object; message: string }[]
  const records = [aCandidateRecord(0, { topicId: 'economy' })]

  beforeEach(() => {
    store = new MemoryCandidates()
    lines = []
  })

  const recorder = (recording: boolean, cleanupDays: number | undefined): RecordCandidates =>
    new RecordCandidates({
      store,
      clock: { now: () => NOW },
      log: {
        info: (fields, message) => lines.push({ level: 'info', fields, message }),
        warn: (fields, message) => lines.push({ level: 'warn', fields, message })
      },
      recording,
      cleanupDays
    })

  it('stores the records of a run, and cleans up nothing while the clean-up is off', async () => {
    await recorder(true, undefined).record('run-1', records)

    expect(store.added).toEqual([records])
    expect(store.cutoffs).toEqual([])
    expect(lines).toEqual([])
  })

  it('stores nothing while the switch is off, or when the run found no candidate', async () => {
    await recorder(false, undefined).record('run-1', records)
    await recorder(true, undefined).record('run-2', [])

    expect(store.added).toEqual([])
  })

  it('deletes the records older than the clean-up age when the clean-up is on, recording or not', async () => {
    await recorder(false, 30).record('run-1', records)

    expect(store.cutoffs).toEqual([new Date('2026-12-01T10:00:00Z')])
    expect(lines).toEqual([
      { level: 'info', fields: { runId: 'run-1', deleted: 4 }, message: 'the old candidate records were cleaned up' }
    ])
  })

  it('logs a store that fails as a warning and never throws', async () => {
    store.failure = new Error('the store is down')

    await expect(recorder(true, 30).record('run-1', records)).resolves.toBeUndefined()

    expect(lines.map(({ level, message }) => ({ level, message }))).toEqual([
      { level: 'warn', message: 'the candidates of a search run could not be recorded' },
      { level: 'warn', message: 'the old candidate records could not be cleaned up' }
    ])
    expect(lines[0]?.fields).toEqual({ err: store.failure, runId: 'run-1' })
  })
})
