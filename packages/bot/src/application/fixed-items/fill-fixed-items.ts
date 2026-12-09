import {
  type ApiFixedItemSettings,
  type ApiRequestSettings,
  type FieldSettings,
  type FilledFixedItem,
  type FixedItemFailure,
  FixedItemKind,
  type FixedItemSettings,
  type FixedItemsOfRun,
  isFilledOn,
  type SearchFixedItemSettings
} from '../../domain/fixed-item'
import { checkedValue, type FieldValue, filledText, valueAtPath, withVariables } from '../../domain/fixed-item-values'
import type { NewsCandidate } from '../../domain/news-candidate'
import { createTimeWindow, type TimeWindow } from '../../domain/time-window'
import { ApiRequestFailed } from '../errors/api-request-failed'
import { LanguageModelFailed } from '../errors/language-model-failed'
import { SearchFailed } from '../errors/search-failed'
import type { JsonApi, JsonApiRequest } from '../ports/json-api'
import type { LanguageModel } from '../ports/language-model'
import { FIXED_ITEM_INSTRUCTION, fixedItemInput } from '../prompts'
import { fixedItemAnswerSchema } from './fixed-item-answer'

/** The most results of an item's search the model reads, and the most characters of each one's text. */
const MAX_RESULTS = 20
const RESULT_TEXT_LENGTH = 600
const HOUR_MS = 60 * 60 * 1000

/** The search of a run that a fixed item filled from a search asks (task 8.7): the run's sources, or the ones it names. */
export interface FixedItemSearch {
  /** The candidates of `query` in `window`; `terms` for a source that cannot search; `sourceIds` limit the sources when not empty. Throws `SearchFailed`. */
  search(
    query: string,
    window: TimeWindow,
    terms: readonly string[],
    sourceIds: readonly string[]
  ): Promise<NewsCandidate[]>
}

/** The part of the logger the fixed items write to. */
export interface FixedItemsLog {
  warn(fields: object, message: string): void
}

export interface FillFixedItemsDependencies {
  /** The fixed items of the topics, as the topics file describes them. */
  readonly items: readonly FixedItemSettings[]
  readonly api: JsonApi
  /** Reads the fields of an item filled from a search (task 8.7). */
  readonly model: LanguageModel
  readonly log: FixedItemsLog
}

/** A field that the answer lacks or that fails its check. */
class FieldFailed extends Error {}

/**
 * The generic runner of the fixed items (task 8.6, [publishing: fixed items](../../../../../docs/product/publishing.md#fixed-items)): once a
 * run, for the post's date, each item's requests are sent with their variables replaced, each field is taken from its request's answer by its
 * JSON path, checked and formatted, and the item's text is filled. An item filled from a search (task 8.7) asks the run's search its own
 * query, and one request to the model names the result that gives it and reads its fields, from the results' titles, outlets and texts,
 * never their links; the item links to that result's article under its outlet's name. An item whose request, search or model fails, that no
 * result answers, or one of whose fields is missing or fails its check, is left out with the reason, and logged; the others are filled. On a
 * day its `weekdays` does not name (task 8.9) an item is not asked at all, and is neither filled nor failed. No configuration needs code of
 * its own.
 */
export class FillFixedItems {
  constructor(private readonly deps: FillFixedItemsDependencies) {}

  /** How many searches the items filled from a search add to a run of the date of `at` in Kyiv time. */
  searchesOn(at: Date): number {
    return this.itemsOn(at).filter((item) => item.kind === FixedItemKind.Search).length
  }

  /**
   * The fixed items filled for a post of the date of `at` in Kyiv time, and the ones left out; the items are asked at the same time, and the
   * ones filled from a search ask `search`.
   */
  async fill(at: Date, search: FixedItemSearch): Promise<FixedItemsOfRun> {
    const outcomes = await Promise.all(this.itemsOn(at).map((item) => this.fillOne(item, at, search)))
    return {
      filled: outcomes.flatMap((outcome) => ('filled' in outcome ? [outcome.filled] : [])),
      failed: outcomes.flatMap((outcome) => ('failed' in outcome ? [outcome.failed] : []))
    }
  }

  private itemsOn(at: Date): FixedItemSettings[] {
    return this.deps.items.filter((item) => isFilledOn(item, at))
  }

  private async fillOne(
    item: FixedItemSettings,
    at: Date,
    search: FixedItemSearch
  ): Promise<{ readonly filled: FilledFixedItem } | { readonly failed: FixedItemFailure }> {
    try {
      return {
        filled:
          item.kind === FixedItemKind.Api
            ? await this.fillFromApi(item, at)
            : await this.fillFromSearch(item, at, search)
      }
    } catch (error) {
      const reason = reasonOf(error)
      if (reason === undefined) {
        throw error
      }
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
    const values = valuesOf(item.fields, (field) => {
      const raw = valueAtPath(answers.get(field.request), field.path)
      if (raw === undefined) {
        throw new FieldFailed(`the answer of "${field.request}" has nothing at ${field.path} for {${field.name}}`)
      }
      return raw
    })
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
  private async fillFromSearch(
    item: SearchFixedItemSettings,
    at: Date,
    search: FixedItemSearch
  ): Promise<FilledFixedItem> {
    const window = createTimeWindow(new Date(at.getTime() - item.lookBackHours * HOUR_MS), at)
    const found = (await search.search(item.query, window, item.subject, item.sources)).slice(0, MAX_RESULTS)
    if (found.length === 0) {
      throw new FieldFailed('the search found nothing')
    }
    const results = new Map(found.map((result, index) => [`r${String(index + 1)}`, result]))
    const answer = await this.deps.model.generateStructured({
      instruction: FIXED_ITEM_INSTRUCTION,
      input: fixedItemInput(item.description, item.fields, results, RESULT_TEXT_LENGTH),
      answer: fixedItemAnswerSchema(
        [...results.keys()],
        item.fields.map((field) => field.name)
      )
    })
    const chosen = answer.ref === null ? undefined : results.get(answer.ref)
    if (chosen === undefined) {
      throw new FieldFailed('no result of the search gives it')
    }
    const values = valuesOf(item.fields, (field) => answer.values[field.name] ?? undefined)
    return {
      id: item.id,
      topicId: item.topicId,
      position: item.position,
      subject: item.subject,
      ...(item.emoji === undefined ? {} : { emoji: item.emoji }),
      text: filledText(item.text, values),
      link: chosen.link,
      label: chosen.source
    }
  }
}

/** The checked and formatted value of each field, taken from its source by `rawOf`; throws `FieldFailed` for a value that fails its check. */
function valuesOf<Field extends FieldSettings>(
  fields: readonly Field[],
  rawOf: (field: Field) => unknown
): Map<string, FieldValue> {
  const values = new Map<string, FieldValue>()
  for (const field of fields) {
    const checked = checkedValue(rawOf(field), field)
    if ('problem' in checked) {
      throw new FieldFailed(`{${field.name}}: ${checked.problem}`)
    }
    values.set(
      field.name,
      field.highlight === undefined ? { text: checked.text } : { text: checked.text, highlight: field.highlight }
    )
  }
  return values
}

/** Why an item was left out, for the errors that leave it out; undefined for any other error, which is not the item's. */
function reasonOf(error: unknown): string | undefined {
  if (error instanceof ApiRequestFailed || error instanceof SearchFailed) {
    return error.reason
  }
  if (error instanceof LanguageModelFailed || error instanceof FieldFailed) {
    return error.message
  }
  return undefined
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
