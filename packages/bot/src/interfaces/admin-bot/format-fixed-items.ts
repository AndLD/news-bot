import type { FixedItemFailure } from '../../domain/fixed-item'
import { AdminBotText } from './admin-bot-texts'

/** The line that names the fixed items a run left out (task 8.6), with why; undefined when it left none out. */
export function failedFixedItemsLine(
  failures: readonly FixedItemFailure[] | undefined,
  reasonLength: number
): string | undefined {
  if (failures === undefined || failures.length === 0) {
    return undefined
  }
  return AdminBotText.FailedFixedItems(
    failures.map(({ itemId, reason }) => `${itemId} (${reason.slice(0, reasonLength)})`).join('; ')
  )
}
