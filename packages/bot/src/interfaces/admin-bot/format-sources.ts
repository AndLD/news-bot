import { SourceSwitchOutcome, type SourceSwitchResult } from '../../application/search/search-sources'
import { type SourceFailure, type SourceState, SourceStateOrigin } from '../../domain/news-source'
import { AdminBotText } from './admin-bot-texts'

/** The answer to `/sources`: each source of the file, its state and where the state comes from, then how to change it. */
export function formatSources(states: readonly SourceState[]): string {
  if (states.length === 0) {
    return AdminBotText.NoSources
  }
  const lines = states.map((state) =>
    AdminBotText.SourceLine(
      state.id,
      state.kind,
      stateWord(state.enabled),
      state.from === SourceStateOrigin.Admin ? AdminBotText.SourceFromAdminBot : AdminBotText.SourceFromFile
    )
  )
  return [AdminBotText.SourcesTitle, ...lines, '', AdminBotText.SourcesUsage].join('\n')
}

/** The answer to `/source on|off <id>`. */
export function formatSourceSwitch(result: SourceSwitchResult): string {
  switch (result.outcome) {
    case SourceSwitchOutcome.Unknown:
      return AdminBotText.SourceUnknown(result.sourceId, result.known.join(', '))
    case SourceSwitchOutcome.Changed:
      return AdminBotText.SourceSwitched(result.state.id, stateWord(result.state.enabled))
    case SourceSwitchOutcome.Unchanged:
      return AdminBotText.SourceAlreadySwitched(result.state.id, stateWord(result.state.enabled))
  }
}

/** The answer to `/source reset <id>`. */
export function formatSourceReset(result: SourceSwitchResult): string {
  switch (result.outcome) {
    case SourceSwitchOutcome.Unknown:
      return AdminBotText.SourceUnknown(result.sourceId, result.known.join(', '))
    case SourceSwitchOutcome.Changed:
      return AdminBotText.SourceReset(result.state.id, stateWord(result.state.enabled))
    case SourceSwitchOutcome.Unchanged:
      return AdminBotText.SourceAlreadyFromFile(result.state.id, stateWord(result.state.enabled))
  }
}

/** The line that names the sources that failed in a run, with why; undefined when none did. */
export function failedSourcesLine(
  failures: readonly SourceFailure[] | undefined,
  reasonLength: number
): string | undefined {
  if (failures === undefined || failures.length === 0) {
    return undefined
  }
  return AdminBotText.FailedSources(
    failures.map(({ sourceId, reason }) => `${sourceId} (${reason.slice(0, reasonLength)})`).join('; ')
  )
}

function stateWord(enabled: boolean): string {
  return enabled ? AdminBotText.SourceEnabled : AdminBotText.SourceDisabled
}
