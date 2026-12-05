import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The image of the MongoDB the tests run against: the version of the hosted store of production (MongoDB Atlas's free tier runs 8.0). */
export const MONGODB_IMAGE = 'mongo:8.0'

/**
 * The file through which the global setup hands the connection string of the container to the test workers: Jest may start its workers before
 * the global setup runs, so they do not inherit its environment. It is named after Jest's main process, the parent of every worker.
 */
export function connectionFile(mainProcessId: number): string {
  return join(tmpdir(), `news-bot-test-mongodb-${String(mainProcessId)}.txt`)
}
