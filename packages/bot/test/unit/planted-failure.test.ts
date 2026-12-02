// Planted for task 1.5: fails only on CI, to show that a failing test turns `verify` red; removed in the next commit
describe('the planted failure', () => {
  it('fails on CI', () => {
    expect(process.env['CI']).toBeUndefined()
  })
})
