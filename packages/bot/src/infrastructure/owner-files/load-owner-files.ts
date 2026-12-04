import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import type { z } from 'zod'

import { FixedItemKind, type FixedItemSettings } from '../../domain/fixed-item'
import type { LanguageRules } from '../../domain/language-rules'
import type { SourcesFile } from '../../domain/news-source'
import type { PostTemplate } from '../../domain/post-template'
import type { SearchCriteria } from '../../domain/search-criteria'
import { criteriaMismatches } from '../../domain/search-criteria'
import type { Topic } from '../../domain/topic'
import type { Config } from '../config/config'
import { OwnerFileError } from './owner-file-error'
import {
  languageRulesSchema,
  postTemplateSchema,
  searchCriteriaSchema,
  sourcesFileSchema,
  topicListSchema
} from './owner-file-schemas'

/** The content of the files the owner edits, validated. */
export interface OwnerFiles {
  readonly criteria: SearchCriteria
  readonly topics: readonly Topic[]
  readonly template: PostTemplate
  readonly languageRules: LanguageRules
  /** The sources of the news search and the blocked domains (task 8.1). */
  readonly sources: SourcesFile
  /** The fixed items of the topics (task 8.6), in the order of the topics and of each topic's list. */
  readonly fixedItems: readonly FixedItemSettings[]
}

/** Reads the text of a file by the path the configuration gives. */
export type ReadText = (file: string) => string

/** A reader of files whose relative paths are read from `directory`, whatever the working directory of the process. */
export function readTextFrom(directory: string): ReadText {
  return (file) => readFileSync(resolve(directory, file), 'utf8')
}

/** Reads and validates the five files the owner edits (the fixed items are in the topics file); throws an `OwnerFileError` that names the file and the field. */
export function loadOwnerFiles(files: Config['files'], read: ReadText): OwnerFiles {
  const topicList = parseFile(files.topics, read, topicListSchema).topics
  const topics = topicList.map(({ id, name, icon, note, parts }): Topic => ({
    id,
    name,
    parts,
    ...(icon === undefined ? {} : { icon }),
    ...(note === undefined ? {} : { note })
  }))
  const fixedItems = topicList.flatMap((topic) =>
    topic.fixedItems.map((item): FixedItemSettings => ({ ...item, topicId: topic.id }))
  )
  const criteria = parseFile(files.searchCriteria, read, searchCriteriaSchema)
  const [mismatch] = criteriaMismatches(criteria, topics)
  if (mismatch !== undefined) {
    throw new OwnerFileError(files.searchCriteria, 'include', `${mismatch} (${files.topics})`)
  }
  const template = parseFile(files.postTemplate, read, postTemplateSchema)
  const languageRules = parseFile(files.languageRules, read, languageRulesSchema)
  const sources = parseFile(files.sources, read, sourcesFileSchema)
  const sourceIds = sources.sources.map((source) => source.id)
  topicList.forEach((topic, topicIndex) => {
    topic.fixedItems.forEach((item, itemIndex) => {
      if (item.kind !== FixedItemKind.Search) {
        return
      }
      const unknown = item.sources.findIndex((id) => !sourceIds.includes(id))
      if (unknown !== -1) {
        throw new OwnerFileError(
          files.topics,
          `topics.${String(topicIndex)}.fixedItems.${String(itemIndex)}.sources.${String(unknown)}`,
          `names "${String(item.sources[unknown])}", which is not a source of ${files.sources}`
        )
      }
    })
  })
  return { criteria, topics, template, languageRules, sources, fixedItems }
}

function parseFile<T>(file: string, read: ReadText, schema: z.ZodType<T>): T {
  let content: unknown
  try {
    content = JSON.parse(read(file))
  } catch (error) {
    const problem =
      error instanceof SyntaxError
        ? `is not valid JSON (${error.message})`
        : `cannot be read (${String((error as NodeJS.ErrnoException).code)})`
    throw new OwnerFileError(file, '', problem)
  }
  const result = schema.safeParse(content)
  if (!result.success) {
    // A failed parse has at least one issue; the first one is enough for the owner to fix the file and start again
    const [issue] = result.error.issues as [z.core.$ZodIssue, ...z.core.$ZodIssue[]]
    throw new OwnerFileError(file, issue.path.map(String).join('.'), issue.message)
  }
  return result.data
}
