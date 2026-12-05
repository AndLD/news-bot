/** The switches of the sources that an administrator stored over the sources file (task 8.1). */
export interface SourceSwitchRepository {
  /** Whether each switched source is enabled, by source id; a source that was never switched, or was reset, is not in it. */
  read(): Promise<ReadonlyMap<string, boolean>>
  save(sourceId: string, enabled: boolean): Promise<void>
  /** Drops the switch of the source; whether there was one. */
  clear(sourceId: string): Promise<boolean>
}
