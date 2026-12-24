import type { AudioCue } from '../../src/domain'
import { createLibraryStore } from '../../src/library/store'
import { phone, pickedFile, startPhone, stopPhone } from '../support/phone-storage'

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }))
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').fileSystem())
jest.mock('expo-sqlite', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').sqlite())
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }))
jest.mock('../../modules/show-audio', () => jest.requireActual<typeof import('../support/phone-storage')>('../support/phone-storage').audio())
jest.mock('../../modules/show-visual', () => ({ __esModule: true, default: { probeVisual: jest.fn(async () => ({ kind: 'image', width: 1, height: 1, mimeType: 'image/png' })) } }))

beforeEach(startPhone)
afterEach(stopPhone)

/** The loudest moment of a sound under its own fades, by the rule both native players use for the smooth curve. */
function loudest({ fadeInMs, fadeOutMs }: AudioCue, durationMs: number) {
  const smooth = (progress: number) => { const p = Math.min(1, Math.max(0, progress)); return p * p * (3 - 2 * p) }
  return Math.max(...Array.from({ length: durationMs }, (_, at) => Math.min(fadeInMs ? smooth(at / fadeInMs) : 1, fadeOutMs ? 1 - smooth((at - Math.max(0, durationMs - fadeOutMs)) / fadeOutMs) : 1)))
}

it.each([200, 600])('adds a sound effect of %i ms at full volume, not lost in the fades of a song', async (durationMs) => {
  phone.probe = { ...phone.probe, durationMs }; const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
  for (const song of [{}, { category: 'choice' as const, applyPreset: true }]) {
    const saved = await store.importAudio(show.id, show.sets[0]!.id, pickedFile('Ding.wav'), undefined, song); const cue = saved!.cues[saved!.sets[0]!.cueOrder.at(-1)!] as AudioCue
    expect(loudest(cue, durationMs)).toBe(1); expect(cue.fadeInMs + cue.fadeOutMs).toBeLessThan(durationMs)
  }
})
it('leaves the soft start and end of a song as they are', async () => {
  const store = createLibraryStore(); await store.initialize(); const show = await store.createShow('Mind Show')
  const saved = await store.importAudio(show.id, show.sets[0]!.id, pickedFile('Song.mp3')); expect(Object.values(saved!.cues)[0]).toMatchObject({ fadeInMs: 800, fadeOutMs: 1800 })
})
