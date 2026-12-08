import type { Db } from 'mongodb'

/** The paths in `value` (`messages.channel`, the index of an array left out) at which a string holds `text`. */
function pathsOf(value: unknown, text: string, path = ''): string[] {
  if (typeof value === 'string') {
    return value.includes(text) ? [path] : []
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) => pathsOf(entry, text, path))
  }
  if (typeof value !== 'object' || value === null || value instanceof Date) {
    return []
  }
  return Object.entries(value).flatMap(([key, entry]) => [
    ...(key.includes(text) ? [`${path}<${key}>`] : []),
    ...pathsOf(entry, text, path === '' ? key : `${path}.${key}`)
  ])
}

/**
 * Every place in the whole database that holds `text`, as `<collection>.<path>`, sorted: it knows no collection and no field, so it also finds
 * the id of a run where the code of `/clear` does not look.
 */
export async function placesHolding(db: Db, text: string): Promise<string[]> {
  const places = new Set<string>()
  for (const collection of await db.collections()) {
    for (const document of await collection.find({}).toArray()) {
      pathsOf(document, text).forEach((path) => places.add(`${collection.collectionName}.${path}`))
    }
  }
  return [...places].sort()
}

/** Every document of every collection but those of `except`, by collection, as they are stored, in the order of their `_id`. */
export async function wholeStore(db: Db, except: readonly string[] = []): Promise<Record<string, unknown[]>> {
  const store: Record<string, unknown[]> = {}
  for (const collection of await db.collections()) {
    if (!except.includes(collection.collectionName)) {
      store[collection.collectionName] = await collection.find({}).sort({ _id: 1 }).toArray()
    }
  }
  return store
}
