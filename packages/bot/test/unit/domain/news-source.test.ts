import { candidatesPerQuery, isBlockedDomain, sourceStateOf, SourceStateOrigin } from '../../../src/domain/news-source'
import { aTavilySource } from '../../support/builders/source'

describe('the sources of the news search', () => {
  it("take the state an administrator stored over the file's value", () => {
    const settings = aTavilySource('tavily', { enabled: true })
    expect(sourceStateOf(settings, undefined)).toEqual({
      id: 'tavily',
      kind: 'tavily',
      enabled: true,
      from: SourceStateOrigin.File
    })
    expect(sourceStateOf(settings, false)).toEqual({
      id: 'tavily',
      kind: 'tavily',
      enabled: false,
      from: SourceStateOrigin.Admin
    })
    expect(sourceStateOf(settings, true).from).toBe(SourceStateOrigin.Admin)
  })

  it('share the cap of candidates evenly by the queries of a run, at least one each', () => {
    expect(candidatesPerQuery(240, 12)).toBe(20)
    expect(candidatesPerQuery(100, 12)).toBe(8)
    expect(candidatesPerQuery(5, 12)).toBe(1)
    expect(candidatesPerQuery(30, 0)).toBe(30)
  })

  it('block a domain, its www form and its subdomains, but not a domain that only ends alike', () => {
    expect(isBlockedDomain('ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('WWW.RIA.RU', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('sport.ria.ru', ['ria.ru'])).toBe(true)
    expect(isBlockedDomain('aria.ru', ['ria.ru'])).toBe(false)
    expect(isBlockedDomain('ria.ru', [])).toBe(false)
  })
})
