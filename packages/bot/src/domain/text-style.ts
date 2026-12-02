/** The formatting of a line of a post. */
export const TextStyle = {
  Plain: 'plain',
  Bold: 'bold',
  Italic: 'italic'
} as const

export type TextStyle = (typeof TextStyle)[keyof typeof TextStyle]
