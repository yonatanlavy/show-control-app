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

// "3 / 10" between neutral spaces is reordered to "10 / 3" in a right-to-left
// paragraph. VoiceCapacity already isolates the same shape as left-to-right.
const isolatedRatio = /\u2066\{(\w+)\} \/ \{(\w+)\}\u2069/u
describe('lane 5 right-to-left counters', () => {
  it.each(['he', 'ar'] as const)('%s keeps the remote test counter in reading order', (locale) => {
    expect(messages[locale]['remote.testCount']).toMatch(isolatedRatio)
  })
})

describe('lane 5 right-to-left backup progress', () => {
  it.each(['he', 'ar'] as const)('%s keeps file and byte progress in reading order', (locale) => {
    expect(messages[locale]['backup.fileProgress']).toMatch(isolatedRatio)
    expect(messages[locale]['backup.byteProgress']).toMatch(isolatedRatio)
  })
})

describe('lane 5 right-to-left ranges', () => {
  it.each(['he', 'ar'] as const)('%s keeps a numeric range in reading order', (locale) => {
    expect(messages[locale]['common.range']).toContain('\u2066{min}–{max}\u2069')
  })
  it('keeps the Hebrew name-length range in reading order', () => {
    expect(messages.he['use.library.nameLimit']).toContain('\u20661–200\u2069')
  })
})

describe('lane 5 countdown plurals', () => {
  // One template serves 1, 2, 5 and 11 seconds; a spelled-out plural word is wrong for some of them.
  it.each(['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ar'] as const)('%s uses a count-independent unit for the GO countdown', (locale) => {
    expect(messages[locale]['run.countdown']).toMatch(/\{seconds\} (?:s|с|שנ׳|ث)$/u)
  })
})

describe('lane 5 unassigned-press plurals', () => {
  // The controller test shows this for one press as often as for many.
  it.each(['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ar'] as const)('%s states the unassigned count without a plural noun', (locale) => {
    expect(messages[locale]['remote.unknownCount']).toMatch(/: \{count\}\./u)
  })
})
