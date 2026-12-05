import { LanguageModelFailed } from '../../../../src/application/errors/language-model-failed'
import { CheckPostLanguage } from '../../../../src/application/language/check-post-language'
import type { PostRepository } from '../../../../src/application/ports/post-repository'
import type { LanguageRules } from '../../../../src/domain/language-rules'
import { LanguageVerdict } from '../../../../src/domain/language-verdict'
import type { Post } from '../../../../src/domain/post'
import { composePost } from '../../../../src/domain/post'
import type { PostTemplate } from '../../../../src/domain/post-template'
import { PostState } from '../../../../src/domain/post-state'
import { FakeLanguageModel } from '../../../support/fakes/fake-language-model'
import { aNewsItem } from '../../../support/builders/news-item'

const now = new Date('2026-12-02T07:05:00Z')
const template: PostTemplate = {
  header: { text: 'Новини за {date}', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'italic' },
  item: { text: '• {title} ({source})', style: 'plain', linked: 'title' }
}
const withSummary: PostTemplate = { ...template, item: { text: '{title}: {summary}', style: 'plain' } }

const rate = aNewsItem({ id: 'rate', title: 'НБУ зберіг облікову ставку', summary: 'Ставка — 15,5 %.' })
const metro = aNewsItem({ id: 'metro', title: 'Kyiv opens a new metro station', summary: 'Станцію відкрили.' })
const post = composePost({
  id: 'post-1',
  runId: 'run-1',
  listedItemIds: ['rate', 'metro'],
  skippedItemIds: [],
  composedAt: new Date('2026-12-02T07:04:00Z')
})

class RecordingPosts implements PostRepository {
  readonly saved: Post[] = []
  add(): never {
    throw new Error('not used')
  }
  save(saved: Post): Promise<void> {
    this.saved.push(saved)
    return Promise.resolve()
  }
  findById(): never {
    throw new Error('not used')
  }
  publishedBefore(): never {
    throw new Error('not used')
  }
}

const rules: LanguageRules = { nonUkrainianLetters: ['ё', 'ы', 'э', 'ъ'], notes: ['Latin names are fine.'] }
const ok = (ref: string): object => ({ ref, problems: [], corrected: null })

function setUp(): { model: FakeLanguageModel; posts: RecordingPosts; check: CheckPostLanguage } {
  const model = new FakeLanguageModel()
  const posts = new RecordingPosts()
  return { model, posts, check: new CheckPostLanguage(model, posts, { now: () => now }, rules) }
}

describe('CheckPostLanguage', () => {
  it('passes a post written in Ukrainian with one request, checking only the texts the template shows', async () => {
    const { model, posts, check } = setUp()
    model.reply({ answer: { texts: [ok('t1')] } })

    const result = await check.check(post, [rate], template)

    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [rate] })
    expect(model.requests).toHaveLength(1)
    expect(JSON.parse(model.requests[0]?.input ?? '')).toEqual({ texts: [{ ref: 't1', text: rate.title }] })
    expect(posts.saved).toEqual([])
  })

  it('passes a post after its one correction, with the corrected texts and the link untouched', async () => {
    const { model, check } = setUp()
    model.reply(
      {
        answer: {
          texts: [
            ok('t1'),
            ok('t2'),
            { ref: 't3', problems: ['англійською'], corrected: 'Київ відкрив нову станцію метро' },
            ok('t4')
          ]
        }
      },
      { answer: { texts: [ok('t1'), ok('t2'), ok('t3'), ok('t4')] } }
    )

    const result = await check.check(post, [rate, metro], withSummary)

    expect(result).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate, { ...metro, title: 'Київ відкрив нову станцію метро' }]
    })
    expect(JSON.parse(model.requests[1]?.input ?? '')).toMatchObject({
      texts: [{}, {}, { ref: 't3', text: 'Київ відкрив нову станцію метро' }, {}]
    })
  })

  it('finds the letters Ukrainian does not use even when the model sees no problem, and corrects them', async () => {
    const { model, check } = setUp()
    const russian = aNewsItem({ id: 'ru', title: 'Объявлена эвакуация' })
    model.reply(
      { answer: { texts: [{ ref: 't1', problems: [], corrected: 'Оголошено евакуацію' }] } },
      { answer: { texts: [ok('t1')] } }
    )

    const result = await check.check(post, [russian], template)

    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [{ ...russian, title: 'Оголошено евакуацію' }] })
  })

  it('stores a post that fails twice as rejected, with the reason', async () => {
    const { model, posts, check } = setUp()
    const russian = aNewsItem({ id: 'ru', title: 'Объявлена эвакуация' })
    model.reply(
      { answer: { texts: [{ ref: 't1', problems: ['російською'], corrected: 'Обьявлена евакуація' }] } },
      { answer: { texts: [{ ref: 't1', problems: ['помилка в слові'], corrected: null }] } }
    )

    const result = await check.check(post, [russian], template)

    expect(result.verdict).toBe(LanguageVerdict.Rejected)
    expect(posts.saved).toHaveLength(1)
    const rejected = posts.saved[0]
    expect(rejected).toMatchObject({ id: 'post-1', state: PostState.Rejected, rejectedAt: now })
    expect(rejected).toEqual(result.verdict === LanguageVerdict.Rejected ? result.post : undefined)
    expect(rejected?.state === PostState.Rejected ? rejected.rejectionReason : '').toBe(
      'the language check failed after the correction: the title of item 1: помилка в слові'
    )
  })

  it('ignores an empty or a far too long correction, so the text fails again', async () => {
    const { model, posts, check } = setUp()
    model.reply(
      {
        answer: {
          texts: [
            { ref: 't1', problems: ['кома'], corrected: ' ' },
            { ref: 't2', problems: ['англійською'], corrected: 'x'.repeat(500) }
          ]
        }
      },
      {
        answer: {
          texts: [
            { ref: 't1', problems: ['кома'], corrected: null },
            { ref: 't2', problems: ['англійською'], corrected: null }
          ]
        }
      }
    )

    const result = await check.check(post, [rate, metro], template)

    expect(result.verdict).toBe(LanguageVerdict.Rejected)
    expect(JSON.parse(model.requests[1]?.input ?? '')).toEqual({
      texts: [
        { ref: 't1', text: rate.title },
        { ref: 't2', text: metro.title }
      ]
    })
    expect(posts.saved[0]).toMatchObject({
      rejectionReason:
        'the language check failed after the correction: the title of item 1: кома; the title of item 2: англійською'
    })
  })

  it('checks the summary of the post after the texts of the items, and passes it corrected (task 6.11)', async () => {
    const { model, check } = setUp()
    model.reply(
      {
        answer: { texts: [ok('t1'), ok('t2'), { ref: 't3', problems: ['російською'], corrected: 'Ставку збережено' }] }
      },
      { answer: { texts: [ok('t1'), ok('t2'), ok('t3')] } }
    )

    const result = await check.check(post, [rate, metro], template, 'Ставку сохранили')

    expect((JSON.parse(model.requests[0]?.input ?? '') as { texts: unknown[] }).texts[2]).toEqual({
      ref: 't3',
      text: 'Ставку сохранили'
    })
    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [rate, metro], summary: 'Ставку збережено' })
  })

  it('passes the summary as it is when it has no problem, and names it in the reason of a rejection', async () => {
    const passing = setUp()
    passing.model.reply({ answer: { texts: [ok('t1'), ok('t2')] } })
    expect(await passing.check.check(post, [rate], template, 'Ставку збережено')).toEqual({
      verdict: LanguageVerdict.Passed,
      items: [rate],
      summary: 'Ставку збережено'
    })

    const failing = setUp()
    const wrong = { texts: [ok('t1'), { ref: 't2', problems: ['ы'], corrected: null }] }
    failing.model.reply({ answer: wrong }, { answer: wrong })
    await failing.check.check(post, [rate], template, 'Ставкы')
    const rejected = failing.posts.saved[0]
    expect(rejected?.state === PostState.Rejected ? rejected.rejectionReason : '').toContain(
      'the summary of the post: letters Ukrainian does not use: ы, ы'
    )
  })

  it('asks the model nothing when the template shows no text of an item', async () => {
    const { model, check } = setUp()
    const result = await check.check(post, [rate], { ...template, item: { text: '• {source}', style: 'plain' } })
    expect(result).toEqual({ verdict: LanguageVerdict.Passed, items: [rate] })
    expect(model.requests).toEqual([])
  })

  it.each([
    ['misses a text', { texts: [ok('t1')] }, /does not answer the texts t2/],
    ['checks a text twice', { texts: [ok('t1'), ok('t1'), ok('t2')] }, /answers the text t1 more than once/]
  ])('fails when the answer %s', async (_case, answer, message) => {
    const { model, posts, check } = setUp()
    model.reply({ answer })
    const checking = check.check(post, [rate, metro], template)
    await expect(checking).rejects.toThrow(LanguageModelFailed)
    await expect(checking).rejects.toThrow(message)
    expect(posts.saved).toEqual([])
  })
})
