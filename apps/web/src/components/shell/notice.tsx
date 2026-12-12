import type { JSX, ReactNode } from 'react'

/** A centred title with a short text and what to do next: the empty pages and the error pages. */
export function Notice({ title, text, children }: { title: string; text: string; children?: ReactNode }): JSX.Element {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {children}
    </section>
  )
}
