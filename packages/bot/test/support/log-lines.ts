import { Writable } from 'node:stream'

/** A destination of the logger that keeps the JSON lines it receives, parsed. */
export class LogLines extends Writable {
  readonly lines: Record<string, unknown>[] = []
  readonly text: string[] = []

  override _write(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void): void {
    const line = chunk.toString()
    this.text.push(line)
    this.lines.push(JSON.parse(line) as Record<string, unknown>)
    done()
  }

  messages(): unknown[] {
    return this.lines.map((line) => line['msg'])
  }
}
