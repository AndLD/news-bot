import { writeFileSync } from 'node:fs'

import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb'

import { connectionFile, MONGODB_IMAGE } from './mongodb-image'

/** Holds the started container from the setup to the teardown: both run in Jest's main process. */
export const started: { container?: StartedMongoDBContainer } = {}

/** Starts one MongoDB for the whole run and writes its connection string where the workers read it. */
export default async function globalSetup(): Promise<void> {
  const container = await new MongoDBContainer(MONGODB_IMAGE).start()
  started.container = container
  writeFileSync(connectionFile(process.pid), container.getConnectionString())
}
