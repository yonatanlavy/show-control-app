import { sampleShow, type AudioCue, type Show } from '../../src/domain'
import { createRehearsalRecord, rehearsedContent, type RehearsalStorage } from '../../src/storage/rehearsed-shows'

const setId = sampleShow.sets[0]!.id
const opening = sampleShow.cues.opening as AudioCue
const change = (changes: Partial<AudioCue>): Show => ({ ...sampleShow, revisionId: 'edited', cues: { ...sampleShow.cues, opening: { ...opening, ...changes } } })
const order = (cueOrder: readonly string[]): Show => ({ ...sampleShow, sets: [{ ...sampleShow.sets[0]!, cueOrder: [...cueOrder] }] })
function memory(initial: string | null = null) { let value = initial; const storage: RehearsalStorage = { read: () => value, write: (next) => { value = next } }; return { storage, value: () => value } }

it('remembers the answer after the app was closed', () => {
  const { storage } = memory(); const first = createRehearsalRecord(storage)
  expect(first.isRehearsed(sampleShow, setId)).toBe(false)
  first.setRehearsed(sampleShow, setId, true); expect(first.isRehearsed(sampleShow, setId)).toBe(true)
  const later = createRehearsalRecord(storage); expect(later.isRehearsed(sampleShow, setId)).toBe(true)
  later.setRehearsed(sampleShow, setId, false); expect(createRehearsalRecord(storage).isRehearsed(sampleShow, setId)).toBe(false)
})
it.each([
  ['a name', { name: 'Renamed' }], ['notes', { notes: 'Wait for applause' }], ['volume', { gainDb: -3 }], ['fades', { fadeInMs: 10, fadeOutMs: 400 }], ['a color', { colorToken: 'blue' }], ['the crossfade length', { crossfadeMs: 4000 }],
] as const)('does not ask again after changing %s', (_name, changes) => { expect(rehearsedContent(change(changes), setId)).toBe(rehearsedContent(sampleShow, setId)) })
it.each([
  ['another trim', { trimInMs: opening.trimInMs + 500 }], ['a loop', { endBehavior: 'loop' }], ['a song that now starts by itself', { autoPlay: !opening.autoPlay }], ['a crossfade', { crossfadeEnabled: !opening.crossfadeEnabled }],
] as const)('asks again after %s', (_name, changes) => { expect(rehearsedContent(change(changes), setId)).not.toBe(rehearsedContent(sampleShow, setId)) })
it('asks again when a song is replaced, added, removed or moved, and not when the same file is added again', () => {
  const base = rehearsedContent(sampleShow, setId); const ids = sampleShow.sets[0]!.cueOrder
  expect(rehearsedContent(order([...ids].reverse()), setId)).not.toBe(base)
  expect(rehearsedContent(order(ids.slice(1)), setId)).not.toBe(base)
  expect(rehearsedContent(order([...ids, 'opening']), setId)).not.toBe(base)
  const media = sampleShow.media[opening.mediaAssetId]!
  expect(rehearsedContent({ ...sampleShow, media: { ...sampleShow.media, [media.id]: { ...media, checksumSha256: 'f'.repeat(64) } } }, setId)).not.toBe(base)
  const again = order(ids.map((id) => id === 'opening' ? 'again' : id))
  expect(rehearsedContent({ ...again, cues: { ...again.cues, again: { ...opening, id: 'again' } } }, setId)).toBe(base)
})
it('keeps each show and playlist separate, whatever their ids contain', () => {
  const { storage } = memory(); const record = createRehearsalRecord(storage)
  const first = { ...sampleShow, id: 'show:a', sets: [{ ...sampleShow.sets[0]!, id: 'set' }] }; const second = { ...sampleShow, id: 'show', sets: [{ ...sampleShow.sets[0]!, id: 'a:set' }] }
  record.setRehearsed(first, 'set', true); expect(record.isRehearsed(second, 'a:set')).toBe(false)
  expect(record.isRehearsed(first, 'missing')).toBe(false); expect(record.isRehearsed(null, 'set')).toBe(false)
})
it.each(['not json', '{}', '{"version":2,"answers":[]}', '{"version":1,"answers":[null,{"show":1}]}'])('asks again when the note is unreadable: %s', (saved) => {
  expect(createRehearsalRecord(memory(saved).storage).isRehearsed(sampleShow, setId)).toBe(false)
})
it('holds an answer while the app is open even if the phone cannot save it', () => {
  const record = createRehearsalRecord({ read: () => { throw new Error('unreadable') }, write: () => { throw new Error('ENOSPC') } })
  expect(() => record.setRehearsed(sampleShow, setId, true)).not.toThrow(); expect(record.isRehearsed(sampleShow, setId)).toBe(true)
})
it('keeps the newest answers when there are very many', () => {
  const { storage, value } = memory(); let time = 0; const record = createRehearsalRecord(storage, () => ++time)
  for (let index = 0; index < 205; index += 1) record.setRehearsed({ ...sampleShow, id: `show-${index}` }, setId, true)
  expect((JSON.parse(value()!) as { answers: unknown[] }).answers).toHaveLength(200)
  const later = createRehearsalRecord(storage); expect(later.isRehearsed({ ...sampleShow, id: 'show-204' }, setId)).toBe(true); expect(later.isRehearsed({ ...sampleShow, id: 'show-0' }, setId)).toBe(false)
})
