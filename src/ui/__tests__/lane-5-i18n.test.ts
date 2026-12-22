import { messages } from '../../i18n'

describe('lane 5 catalogue fixes', () => {
  it('translates the legacy-cue note in Russian instead of leaving English words', () => {
    expect(messages.ru['studio.legacy']).not.toMatch(/[A-Za-z]{3,}(?<!OMS)/u)
  })
})

describe('lane 5 Hits-bank wording', () => {
  // Only German and English call the bank "Hits"; every other catalogue names it in its own words.
  it.each(['he', 'es', 'fr', 'it', 'pt', 'ru', 'ja', 'ar'] as const)('%s names the Hits bank as its other screens do', (locale) => {
    expect(messages[locale]['remote.targetOutsideHit']).not.toMatch(/Hits?/)
  })
})
