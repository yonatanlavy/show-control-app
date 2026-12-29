import { arranged, brokenPart, compileRunSnapshot, inARow, markAt, mixMs, mixPlan, onTimeline, outerFades, partMs, sameSound, suggestedJoin, type AudioCue, type MixJoin, type SongMix } from '../../src/domain'
import { validateShowDocument } from '../../src/domain/validate-show'
import { tenSongs } from '../support/ten-songs'

const base = tenSongs.cues['song-1'] as AudioCue; const media = Object.values(tenSongs.media)[0]!
const sounds = { [media.id]: media, short: { ...media, id: 'short', durationMs: 400 } }
const song = (id: string, changes: Partial<AudioCue> = {}): AudioCue => ({ ...base, id, name: id, ...changes })
const row = (joins: readonly (MixJoin | undefined)[], ...songs: AudioCue[]): SongMix => arranged({ layout: 'row', parts: songs.map((one, index) => ({ song: one, startMs: 0, ...(joins[index] ? { join: joins[index] } : {}) })) }, sounds)
const crossfade = (ms: number): MixJoin => ({ kind: 'crossfade', ms }); const fade = (ms: number): MixJoin => ({ kind: 'fade', ms }); const cut: MixJoin = { kind: 'cut' }

describe('songs in a row', () => {
  it('lets only a crossfade overlap; after a fade or a cut the next song begins where the last one ends', () => {
    const mix = row([crossfade(5000), fade(3000), cut], song('a'), song('b'), song('c'), song('d'))
    expect(mix.parts.map((part) => part.startMs)).toEqual([0, 55_000, 115_000, 175_000]); expect(mixMs(mix, sounds)).toBe(235_000)
    const plan = mixPlan(mix, sounds)
    expect(plan.map((part) => [part.fadeInMs, part.fadeInCurve, part.fadeOutMs, part.fadeOutCurve])).toEqual([[0, 'smooth', 5000, 'equalPower'], [5000, 'equalPower', 3000, 'smooth'], [0, 'smooth', 6, 'linear'], [6, 'linear', 0, 'smooth']])
  })
  it('leaves the first fade in and the last fade out to the finished song, where they can be changed like on any song', () => {
    const mix = row([crossfade(2000)], song('a', { fadeInMs: 700 }), song('b', { fadeOutMs: 4000, fadeCurve: 'linear' }))
    expect(outerFades(mix, sounds)).toEqual({ fadeInMs: 700, fadeOutMs: 4000, fadeCurve: 'linear' })
    expect(mixPlan(mix, sounds)[0]!.fadeInMs).toBe(0); expect(mixPlan(mix, sounds)[1]!.fadeOutMs).toBe(0)
  })
  it('counts a part at its own cuts and speed', () => {
    const fast = song('a', { trimInMs: 10_000, trimOutMs: 40_000, playbackRate: 1.5 }); expect(partMs(fast, sounds)).toBe(20_000)
    const mix = row([cut], fast, song('b')); expect(mix.parts[1]!.startMs).toBe(20_000); expect(mixPlan(mix, sounds)[0]).toMatchObject({ trimInMs: 10_000, trimOutMs: 40_000, playbackRate: 1.5, lengthMs: 20_000 })
  })
  it('never makes a song louder than its file and keeps how loud they are beside each other', () => {
    expect(mixPlan(row([cut], song('a', { gainDb: -18 }), song('b', { gainDb: -6 })), sounds).map((part) => part.gainDb)).toEqual([-12, 0])
  })
  it('fits a crossfade that is longer than a song, and one song never fades in and out at the same moment', () => {
    const tiny = song('b', { mediaAssetId: 'short', trimOutMs: 400, fadeOutMs: 0 })
    const mix = row([crossfade(5000), crossfade(5000)], song('a'), tiny, song('c'))
    // The whole short sound is used up by the first crossfade, so nothing of it is left for a second one.
    expect(mix.parts.map((part) => part.startMs)).toEqual([0, 59_600, 60_000])
    // The chosen length is kept and comes back with a longer song.
    expect(mix.parts[0]!.join).toEqual(crossfade(5000))
    const longer = arranged({ ...mix, parts: mix.parts.map((part) => part.song.id === 'b' ? { ...part, song: song('b') } : part) }, sounds); expect(longer.parts.map((part) => part.startMs)).toEqual([0, 55_000, 110_000])
  })
  it('suggests a two second crossfade between songs, a shorter one between short pieces, and none between effects', () => {
    const effect = song('x', { mediaAssetId: 'short', trimOutMs: 400 }); const four = song('y', { trimOutMs: 4000 })
    expect(suggestedJoin(song('a'), song('b'), sounds)).toEqual(crossfade(2000)); expect(suggestedJoin(song('a'), four, sounds)).toEqual(crossfade(1000)); expect(suggestedJoin(effect, effect, sounds)).toEqual(cut)
  })
})

describe('sounds on a timeline', () => {
  const hit = (id: string, startMs: number) => ({ song: song(id, { mediaAssetId: 'short', trimOutMs: 400, fadeInMs: 0, fadeOutMs: 40 }), startMs })
  it('plays one sound several times at its own places, with the silence that was left before the first', () => {
    const mix = arranged({ layout: 'timeline', parts: [hit('c', 3000), hit('a', 1000), hit('b', 2000)] }, sounds)
    expect(mix.parts.map((part) => [part.song.id, part.startMs])).toEqual([['a', 1000], ['b', 2000], ['c', 3000]]); expect(mixMs(mix, sounds)).toBe(3400)
    expect(mixPlan(mix, sounds).map((part) => part.fadeOutMs)).toEqual([40, 40, 0])
  })
  it('sounds the same after changing from a row to a timeline and back, until something is moved', () => {
    const mix = row([crossfade(5000), fade(3000)], song('a'), song('b'), song('c')); const free = onTimeline(mix, sounds)
    const heard = (one: SongMix) => mixPlan(one, sounds).map(({ startMs, lengthMs, fadeInMs, fadeOutMs }) => ({ startMs, lengthMs, fadeInMs, fadeOutMs }))
    expect(heard(free)).toEqual(heard(mix)); const back = inARow(free, sounds)
    expect(back.parts.map((part) => part.join)).toEqual([crossfade(5000), fade(3000), undefined]); expect(back.parts.map((part) => part.startMs)).toEqual(mix.parts.map((part) => part.startMs))
  })
  it('closes the gaps when free places become a row', () => {
    const free: SongMix = { layout: 'timeline', parts: [{ song: song('a', { fadeOutMs: 0 }), startMs: 0 }, { song: song('b'), startMs: 90_000 }] }
    expect(inARow(free, sounds).parts.map((part) => [part.startMs, part.join])).toEqual([[0, cut], [60_000, undefined]])
  })
  it('knows which part is heard at any place', () => {
    const marks = [{ name: 'a', startMs: 0 }, { name: 'b', startMs: 1000 }, { name: 'c', startMs: 5000 }]
    expect([0, 999, 1000, 4999, 9000].map((at) => markAt(marks, at))).toEqual([0, 0, 1, 1, 2]); expect(markAt([], 100)).toBe(0)
  })
})

describe('a combined song in a show', () => {
  const piece = (mix: SongMix, changes: Partial<AudioCue> = {}) => ({ ...tenSongs, cues: { ...tenSongs.cues, 'song-1': { ...base, mix, ...changes } } })
  const mix = row([crossfade(2000)], song('part-a'), song('part-b', { gainDb: -6 }))
  it('goes on stage as one ordinary song, with only the names and places of its parts beside it', () => {
    const compiled = compileRunSnapshot(piece(mix), 'set-ten'); if (!compiled.ok) throw new Error(JSON.stringify(compiled.issues))
    expect(compiled.snapshot.cues['song-1']).not.toHaveProperty('mix'); expect(compiled.snapshot.media).toHaveLength(1)
    expect(compiled.snapshot.mixParts).toEqual({ 'song-1': [{ name: 'part-a', startMs: 0 }, { name: 'part-b', startMs: 58_000 }] })
    const plain = compileRunSnapshot(tenSongs, 'set-ten'); expect(plain.ok && plain.snapshot).not.toHaveProperty('mixParts')
  })
  it('is refused when it could not be made again', () => {
    expect(() => validateShowDocument(piece(mix))).not.toThrow()
    const broken = (change: (parts: SongMix['parts']) => SongMix['parts']) => () => validateShowDocument(piece({ ...mix, parts: change(mix.parts) }))
    expect(broken((parts) => parts.map((part) => ({ ...part, song: { ...part.song, mediaAssetId: 'gone' } })))).toThrow('combined song')
    expect(broken((parts) => parts.map((part) => ({ ...part, song: { ...part.song, artworkAssetId: 'gone' } })))).toThrow('combined song')
    expect(broken((parts) => parts.map((part) => ({ ...part, song: { ...part.song, trimOutMs: media.durationMs + 1 } })))).toThrow('combined song')
    expect(broken((parts) => [parts[0]!, parts[0]!])).toThrow('combined song'); expect(broken(() => [])).toThrow('invalid')
    // One combined song never holds another one.
    expect(broken((parts) => parts.map((part) => ({ ...part, song: { ...part.song, mix } as AudioCue })))).toThrow('invalid')
    expect(brokenPart(mix, sounds)).toBe(false)
  })
  it('needs a new recording only for a change that is heard inside it', () => {
    const louder = { ...mix, parts: mix.parts.map((part) => ({ ...part, song: { ...part.song, gainDb: part.song.gainDb + 3 } })) }
    const renamed = { ...mix, parts: mix.parts.map((part) => ({ ...part, song: { ...part.song, name: 'Other', notes: 'x' } })) }
    const softer = { ...mix, parts: mix.parts.map((part, index) => index ? { ...part, song: { ...part.song, fadeOutMs: 9000 } } : part) }
    expect([louder, renamed, softer].map((other) => sameSound(mix, other, sounds))).toEqual([true, true, true])
    expect(sameSound(mix, row([crossfade(2500)], ...mix.parts.map((part) => part.song)), sounds)).toBe(false); expect(sameSound(mix, row([fade(2000)], ...mix.parts.map((part) => part.song)), sounds)).toBe(false)
    expect(sameSound(mix, { ...mix, parts: [mix.parts[0]!, { ...mix.parts[1]!, song: { ...mix.parts[1]!.song, gainDb: -12 } }] }, sounds)).toBe(false)
  })
})
