import { useTestDatabase, workerDatabaseName } from './support/test-database'

// Two files of the same smoke test, so that two workers use MongoDB at once, each in its own database
describe('the test database (first file)', () => {
  const db = useTestDatabase()

  it('is the database of this worker', () => {
    expect(db().databaseName).toBe(workerDatabaseName())
  })

  it('writes and reads a document', async () => {
    const items = db().collection<{ name: string; file: string }>('smoke')
    await items.insertOne({ name: 'written', file: 'first' })
    expect(await items.find({}, { projection: { _id: 0 } }).toArray()).toEqual([{ name: 'written', file: 'first' }])
  })

  it('starts each test from an empty database', async () => {
    expect(await db().collection('smoke').countDocuments()).toBe(0)
  })
})
