/** The placeholders a line of the template may hold, written `{name}`; each line allows its own (`PostTemplate`). */
export const TemplatePlaceholder = {
  /** The date of the post, in Kyiv time. */
  Date: 'date',
  /** The name of a topic or of a part. */
  Name: 'name',
  Title: 'title',
  Source: 'source',
  Summary: 'summary'
} as const

export type TemplatePlaceholder = (typeof TemplatePlaceholder)[keyof typeof TemplatePlaceholder]

/** The placeholders that a text holds, in order, known or not. */
export function placeholdersOf(text: string): string[] {
  // Split by a pattern with one group, the text alternates with the group's matches: the odd elements are the placeholders
  return text.split(/\{([^{}]*)\}/).filter((_part, index) => index % 2 === 1)
}
