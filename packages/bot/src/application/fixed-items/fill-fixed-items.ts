import {
  type ApiFixedItemSettings,
  type ApiRequestSettings,
  type FilledFixedItem,
  type FixedItemFailure,
  type FixedItemSettings,
  type FixedItemsOfRun
} from '../../domain/fixed-item'
import { checkedValue, type FieldValue, filledText, valueAtPath, withVariables } from '../../domain/fixed-item-values'
import { ApiRequestFailed } from '../errors/api-request-failed'
import type { JsonApi, JsonApiRequest } from '../ports/json-api'

/** The part of the logger the fixed items write to. */
export interface FixedItemsLog {
  warn(fields: object, message: string): void
}

export interface FillFixedItemsDependencies {
  /** The fixed items of the topics, as the topics file describes them. */
  readonly items: readonly FixedItemSettings[]
  readonly api: JsonApi
  readonly log: FixedItemsLog
}

/** A field that the answer lacks or that fails its check. */
class FieldFailed extends Error {}

/**
 * The generic runner of the fixed items (task 8.6, [publishing: fixed items](../../../../../docs/product/publishing.md#fixed-items)): once a
 * run, for the post's date, each item's requests are sent with their variables replaced, each field is taken from its request's answer by its
 * JSON path, checked and formatted, and the item's text is filled. An item whose request fails, or one of whose fields is missing or fails
 * its check, is left out with the reason, and logged; the others are filled. No configuration needs code of its own.
 */
export class FillFixedItems {
  constructor(private readonly deps: FillFixedItemsDependencies) {}

  /** The fixed items filled for a post of the date of `at` in Kyiv time, and the ones left out; the items are asked at the same time. */
  async fill(at: Date): Promise<FixedItemsOfRun> {
    const outcomes = await Promise.all(this.deps.items.map((item) => this.fillOne(item, at)))
    return {
      filled: outcomes.flatMap((outcome) => ('filled' in outcome ? [outcome.filled] : [])),
      failed: outcomes.flatMap((outcome) => ('failed' in outcome ? [outcome.failed] : []))
    }
  }

  private async fillOne(
    item: FixedItemSettings,
    at: Date
  ): Promise<{ readonly filled: FilledFixedItem } | { readonly failed: FixedItemFailure }> {
    try {
      return { filled: await this.fillFromApi(item, at) }
    } catch (error) {
      if (!(error instanceof ApiRequestFailed) && !(error instanceof FieldFailed)) {
        throw error
      }
      const reason = error instanceof ApiRequestFailed ? error.reason : error.message
      this.deps.log.warn({ fixedItem: item.id, reason }, 'a fixed item was left out')
      return { failed: { itemId: item.id, reason } }
    }
  }

  private async fillFromApi(item: ApiFixedItemSettings, at: Date): Promise<FilledFixedItem> {
    const answers = new Map(
      await Promise.all(
        item.requests.map(
          async (request) => [request.id, await this.deps.api.fetchJson(requestOf(item, request, at))] as const
        )
      )
    )
    const values = new Map<string, FieldValue>()
    for (const field of item.fields) {
      const raw = valueAtPath(answers.get(field.request), field.path)
      if (raw === undefined) {
        throw new FieldFailed(`the answer of "${field.request}" has nothing at ${field.path} for {${field.name}}`)
      }
      const checked = checkedValue(raw, field)
      if ('problem' in checked) {
        throw new FieldFailed(`{${field.name}}: ${checked.problem}`)
      }
      values.set(
        field.name,
        field.highlight === undefined ? { text: checked.text } : { text: checked.text, highlight: field.highlight }
      )
    }
    return {
      id: item.id,
      topicId: item.topicId,
      position: item.position,
      subject: item.subject,
      ...(item.emoji === undefined ? {} : { emoji: item.emoji }),
      text: filledText(item.text, values),
      link: withVariables(item.link, at, encodeURIComponent),
      label: item.label
    }
  }
}

/** A request of an item with the variables of its address, its query and its body replaced by the post's date. */
function requestOf(item: ApiFixedItemSettings, request: ApiRequestSettings, at: Date): JsonApiRequest {
  const url = new URL(withVariables(request.url, at, encodeURIComponent))
  for (const [name, value] of Object.entries(request.query)) {
    url.searchParams.set(name, withVariables(value, at))
  }
  return {
    method: request.method,
    url: url.toString(),
    ...(request.body === undefined
      ? {}
      : {
          body: Object.fromEntries(
            Object.entries(request.body).map(([name, value]) => [name, withVariables(value, at)])
          )
        }),
    timeoutMs: item.timeoutMs,
    retries: item.retries
  }
}
