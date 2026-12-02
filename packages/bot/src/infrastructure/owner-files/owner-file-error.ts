/** A file the owner edits is missing or invalid; the message names the file and the field, so the owner can fix it. */
export class OwnerFileError extends Error {
  constructor(
    readonly file: string,
    readonly field: string,
    problem: string
  ) {
    super(field === '' ? `${file}: ${problem}` : `${file}: ${field}: ${problem}`)
    this.name = 'OwnerFileError'
  }
}
