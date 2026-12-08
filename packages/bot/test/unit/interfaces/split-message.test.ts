import { splitMessage } from '../../../src/interfaces/admin-bot/split-message'

describe('splitMessage', () => {
  it('leaves a text within the limit whole', () => {
    expect(splitMessage('a\n\nb')).toEqual(['a\n\nb'])
  })

  it('cuts between blocks, as many to a message as fit', () => {
    expect(splitMessage('aaaa\n\nbbbb\n\ncccc', 10)).toEqual(['aaaa\n\nbbbb', 'cccc'])
  })

  it('cuts a block over the limit between its lines', () => {
    expect(splitMessage('title\n\naaaa\nbbbb\ncccc', 9)).toEqual(['title', 'aaaa\nbbbb', 'cccc'])
  })

  it('keeps to the limit of a Telegram message unless told another', () => {
    const messages = splitMessage(Array.from({ length: 60 }, () => 'x'.repeat(100)).join('\n'))

    expect(messages).toHaveLength(2)
    expect(Math.max(...messages.map((message) => message.length))).toBeLessThanOrEqual(4096)
  })
})
