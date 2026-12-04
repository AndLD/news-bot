import type { SourceSwitchRepository } from '../../../src/application/ports/source-switch-repository'

/** The switches of the sources in memory; a store that is down fails every call. */
export class MemorySourceSwitches implements SourceSwitchRepository {
  down = false
  readonly switches = new Map<string, boolean>()

  read(): Promise<ReadonlyMap<string, boolean>> {
    return this.call(() => new Map(this.switches))
  }

  save(sourceId: string, enabled: boolean): Promise<void> {
    return this.call(() => {
      this.switches.set(sourceId, enabled)
    })
  }

  clear(sourceId: string): Promise<boolean> {
    return this.call(() => this.switches.delete(sourceId))
  }

  private call<T>(body: () => T): Promise<T> {
    return this.down ? Promise.reject(new Error('the store is down')) : Promise.resolve(body())
  }
}
