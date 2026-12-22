import { messages } from '../../i18n'

describe('lane 5 catalogue fixes', () => {
  it('translates the legacy-cue note in Russian instead of leaving English words', () => {
    expect(messages.ru['studio.legacy']).not.toMatch(/[A-Za-z]{3,}(?<!OMS)/u)
  })
})
