import { useE2eWorld } from './support/e2e-world'

const SECOND = 1000

// The controlled clock of the harness: the process reads the seeded time, and the time the spec sets
describe('the controlled clock of the process', () => {
  const world = useE2eWorld()

  it('starts at the seeded time, flows, and moves when the spec sets it', async () => {
    const seed = new Date('2026-12-02T04:59:58.000Z')
    const bot = world.startBot({ clockStart: seed })
    const started = await bot.waitForLog('started')
    expect(Number(started['time'])).toBeGreaterThanOrEqual(seed.getTime())
    expect(Number(started['time'])).toBeLessThan(seed.getTime() + 30 * SECOND)

    const later = new Date('2026-12-05T05:00:00.000Z')
    const set = await bot.setClock(later)
    expect(set.getTime() - later.getTime()).toBeLessThan(SECOND)
    const read = await bot.readClock()
    expect(read.getTime()).toBeGreaterThanOrEqual(later.getTime())
    expect(read.getTime() - later.getTime()).toBeLessThan(5 * SECOND)

    expect((await bot.stop()).code).toBe(0)
    const stopped = bot.logs.find((line) => line['msg'] === 'stopped')
    expect(Number(stopped?.['time'])).toBeGreaterThanOrEqual(later.getTime())
  })

  it('keeps the real time when no seed is given', async () => {
    const before = Date.now()
    const bot = world.startBot()
    const read = await bot.readClock()
    expect(read.getTime()).toBeGreaterThanOrEqual(before)
    expect(read.getTime() - before).toBeLessThan(30 * SECOND)
    // The process handles SIGTERM once it has started: it connects the store first
    await bot.waitForLog('started')
    expect((await bot.stop()).code).toBe(0)
  })
})
