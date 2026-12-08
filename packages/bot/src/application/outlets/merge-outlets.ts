import { isBlockedDomain } from '../../domain/news-source'
import { mergedOutlets, outletDomainOf } from '../../domain/outlet'
import type { OutletRepository } from '../ports/outlet-repository'

/** The part of the logger the merge of the outlets writes to. */
export interface MergeOutletsLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

export interface MergeOutletsDependencies {
  readonly outlets: Pick<OutletRepository, 'all' | 'save' | 'remove'>
  /** The domains never made an outlet (`outlets.neverAdd`): one stored before is removed. */
  readonly neverAdd: readonly string[]
  readonly log: MergeOutletsLog
}

/**
 * Brings the stored outlets to one for each registrable domain (I-21), at every start; with nothing to merge it changes nothing. A merged outlet
 * is stored before those it replaces are removed, so a start that breaks off loses nothing and the next one finishes. A failure is logged and
 * the bot starts as it is.
 */
export class MergeOutlets {
  constructor(private readonly deps: MergeOutletsDependencies) {}

  async run(): Promise<void> {
    try {
      await this.merge()
    } catch (error) {
      this.deps.log.warn({ err: error }, 'the stored outlets could not be merged')
    }
  }

  private async merge(): Promise<void> {
    const { outlets, neverAdd, log } = this.deps
    const stored = await outlets.all()
    const dropped = stored.filter(({ domain }) => isBlockedDomain(outletDomainOf(domain), neverAdd))
    if (dropped.length > 0) {
      const domains = dropped.map(({ domain }) => domain)
      await outlets.remove(domains)
      log.info({ outlets: domains }, 'outlets that are never added were removed')
    }
    for (const { merged, from } of mergedOutlets(stored.filter((outlet) => !dropped.includes(outlet)))) {
      await outlets.save(merged)
      await outlets.remove(from.filter((domain) => domain !== merged.domain))
      log.info({ outlet: merged.domain, from }, 'outlets of one domain were merged')
    }
  }
}
