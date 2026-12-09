import { existsSync, readFileSync } from 'node:fs'

import { MongoClient, type Db } from 'mongodb'

import { connectionFile } from './mongodb-image'

/** The database of this test worker: `test_<worker id>`, so workers that run at once never share data. */
export function workerDatabaseName(): string {
  return `test_${process.env['JEST_WORKER_ID'] ?? '1'}`
}

/** The connection string of the run's container: a worker's parent is Jest's main process; a run in band is that process itself. */
export function connectionString(): string {
  const file = [process.ppid, process.pid].map(connectionFile).find((path) => existsSync(path))
  if (!file) {
    throw new Error('No MongoDB for the tests: run the integration tests through Jest, whose global setup starts it')
  }
  return readFileSync(file, 'utf8')
}

/**
 * Connects the test file to the database of its worker for the file's tests and empties it after each test. Call it at the top of a test file;
 * the returned function gives the database inside a test.
 */
export function useTestDatabase(): () => Db {
  let client: MongoClient | undefined
  let db: Db | undefined

  beforeAll(async () => {
    client = await MongoClient.connect(connectionString(), { directConnection: true })
    db = client.db(workerDatabaseName())
  })

  afterEach(async () => {
    const collections = await db?.collections()
    await Promise.all((collections ?? []).map((collection) => collection.deleteMany({})))
  })

  afterAll(async () => {
    await db?.dropDatabase()
    await client?.close()
  })

  return () => {
    if (!db) {
      throw new Error('The test database is used before it is connected')
    }
    return db
  }
}
