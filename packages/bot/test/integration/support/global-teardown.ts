import { rmSync } from 'node:fs'

import { started } from './global-setup'
import { connectionFile } from './mongodb-image'

/** Stops the container of the run and removes its connection file. */
export default async function globalTeardown(): Promise<void> {
  rmSync(connectionFile(process.pid), { force: true })
  await started.container?.stop()
}
