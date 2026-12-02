import { AdminAccess } from '../../../../src/application/admin/admin-access'
import type { AdminChatMembership } from '../../../../src/application/ports/admin-chat-membership'

class FakeMembership implements AdminChatMembership {
  readonly asked: number[] = []
  answer: boolean | Error = true
  isMember(userId: number): Promise<boolean> {
    this.asked.push(userId)
    return this.answer instanceof Error ? Promise.reject(this.answer) : Promise.resolve(this.answer)
  }
}

describe('AdminAccess', () => {
  let time: number
  const membership = new FakeMembership()
  const warnings: object[] = []
  const access = new AdminAccess({
    membership,
    clock: { now: () => new Date(time) },
    log: { warn: (fields) => warnings.push(fields) },
    cacheMs: 1000
  })

  beforeEach(() => {
    time = 1_000_000
    membership.asked.length = 0
    membership.answer = true
    warnings.length = 0
  })

  it('admits a member and refuses a person who is not one', async () => {
    expect(await access.isAdministrator(1)).toBe(true)
    membership.answer = false
    expect(await access.isAdministrator(2)).toBe(false)
  })

  it('keeps an answer for the cache time and asks again after it', async () => {
    expect(await access.isAdministrator(10)).toBe(true)
    membership.answer = false
    time += 999
    expect(await access.isAdministrator(10)).toBe(true)
    time += 1
    expect(await access.isAdministrator(10)).toBe(false)
    expect(membership.asked).toEqual([10, 10])
  })

  it('refuses when the chat cannot be asked, logs it and keeps nothing', async () => {
    membership.answer = new Error('network down')
    expect(await access.isAdministrator(20)).toBe(false)
    expect(warnings).toHaveLength(1)
    membership.answer = true
    expect(await access.isAdministrator(20)).toBe(true)
  })

  it('uses the default cache time of a minute', async () => {
    const defaulted = new AdminAccess({
      membership,
      clock: { now: () => new Date(time) },
      log: { warn: () => undefined }
    })
    await defaulted.isAdministrator(30)
    time += 59_999
    await defaulted.isAdministrator(30)
    expect(membership.asked).toEqual([30])
  })
})
