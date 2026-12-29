import { applyTransition, compileRunSnapshot, mixMs, type AudioCue, type Cue, type MediaAsset, type Show, type SongMix } from '../../src/domain'
import { validateShowDocument } from '../../src/domain/validate-show'
import { combined, joined, pieceName, recipe, remixed, takenApart } from '../../src/library/mixing'
import { moreSongs, songTitle } from '../../src/library/names'
import { tenSongs } from '../support/ten-songs'

let counter = 0; const id = () => `new-${++counter}`; beforeEach(() => { counter = 0 })
const setId = 'set-ten'; const asset = Object.values(tenSongs.media)[0]!
const recordingOf = (mix: SongMix, show: Show, name = 'one'): MediaAsset => ({ ...asset, id: `mix-${name}`, checksumSha256: name.padEnd(64, '0').replace(/[^a-f0-9]/g, 'a'), localUri: `file:///library/media/${name}.wav`, durationMs: mixMs(mix, show.media) })
const combine = (show: Show, cueIds: readonly string[], name = 'one') => { const mix = joined(show, setId, cueIds, id); const result = combined(show, setId, cueIds, mix, recordingOf(mix, show, name), 'Piece', id); validateShowDocument(result.show); return result }
const cue = (show: Show, cueId: string) => show.cues[cueId] as AudioCue
const order = (show: Show) => show.sets.find((set) => set.id === setId)!.cueOrder
const withCues = (show: Show, cues: Record<string, Partial<AudioCue>>): Show => ({ ...show, cues: { ...show.cues, ...Object.fromEntries(Object.entries(cues).map(([key, changes]) => [key, { ...cue(show, key), ...changes }])) } })

describe('putting songs together', () => {
  it('makes one song at the place of the first one, in the order in which they were chosen', () => {
    const { show, cueId, absorbed } = combine(tenSongs, ['song-7', 'song-5', 'song-9'])
    expect(order(show)).toEqual(['song-1', 'song-2', 'song-3', 'song-4', 'song-7', 'song-6', 'song-8', 'song-10']); expect(cueId).toBe('song-7')
    expect(cue(show, cueId).mix!.parts.map((part) => part.song.id)).toEqual(['song-7', 'song-5', 'song-9']); expect([...absorbed]).toEqual(['song-7', 'song-5', 'song-9'])
    expect(Object.keys(show.cues)).not.toContain('song-5'); expect(compileRunSnapshot(show, setId).ok).toBe(true)
  })
  it('keeps a crossfade or a play-after that was chosen before, and suggests one where a song waited for GO', () => {
    // Song 3 crossfades into song 4 already.
    const follow = applyTransition(tenSongs, setId, 'song-4', { kind: 'follow' }); const mix = joined(follow, setId, ['song-3', 'song-4', 'song-5', 'song-6'], id)
    expect(mix.parts.map((part) => part.join)).toEqual([{ kind: 'crossfade', ms: 2000 }, { kind: 'fade', ms: 1800 }, { kind: 'crossfade', ms: 2000 }, undefined])
  })
  it('keeps what leads into the piece and out of it, and nothing starts by itself beside a new neighbour', () => {
    let show = applyTransition(tenSongs, setId, 'song-1', { kind: 'crossfade', ms: 3000 }); show = applyTransition(show, setId, 'song-3', { kind: 'crossfade', ms: 4000 })
    const kept = combine(show, ['song-2', 'song-3']).show
    expect(cue(kept, 'song-1')).toMatchObject({ crossfadeEnabled: true, crossfadeMs: 3000 }); expect(cue(kept, 'song-2')).toMatchObject({ autoPlay: true, crossfadeEnabled: true, crossfadeMs: 4000 }); expect(cue(kept, 'song-4').autoPlay).toBe(true)
    // The other way round, the piece begins with a song that never followed song 1, and ends with one that never led into song 4.
    const turned = combine(show, ['song-3', 'song-2']).show
    expect(cue(turned, 'song-1').crossfadeEnabled).toBe(false); expect(cue(turned, 'song-3')).toMatchObject({ autoPlay: false, crossfadeEnabled: false }); expect(cue(turned, 'song-4').autoPlay).toBe(false)
  })
  it('is as loud as its loudest song and begins and ends like its first and last one', () => {
    const show = withCues(tenSongs, { 'song-1': { gainDb: -18, fadeInMs: 500 }, 'song-2': { gainDb: -9, fadeOutMs: 4000 } })
    expect(cue(combine(show, ['song-1', 'song-2']).show, 'song-1')).toMatchObject({ gainDb: -9, fadeInMs: 500, fadeOutMs: 4000, trimInMs: 0, playbackRate: 1, endBehavior: 'stopAndReadyNext' })
  })
  it('leaves a song that is also a Hit, or in another playlist, where it is', () => {
    const show = { ...tenSongs, sets: [{ ...tenSongs.sets[0]!, hitCueIds: ['song-1'] }, { ...tenSongs.sets[0]!, id: 'other', cueOrder: ['song-2'] }] }
    const { show: next, cueId, absorbed } = combine(show, ['song-1', 'song-2', 'song-3'])
    expect(next.sets[0]!.hitCueIds).toEqual(['song-1']); expect(next.sets[1]!.cueOrder).toEqual(['song-2']); expect(cue(next, 'song-1').mix).toBeUndefined(); expect([...absorbed]).toEqual(['song-3'])
    expect(cueId).not.toBe('song-1'); expect(order(next)[0]).toBe(cueId)
    // What is inside the piece never shares an identity with a song that is still outside.
    expect(cue(next, cueId).mix!.parts.map((part) => part.song.id).filter((part) => next.cues[part])).toEqual([])
  })
  it('makes spoken phrases, fades and stops for one of the songs mean the piece', () => {
    const rule = (key: string, cueId: string, action: object) => ({ id: key, phrases: ['next one'], locale: 'en' as const, enabled: true, cueId, action, delayMs: 0 })
    const stop: Cue = { id: 'stop', type: 'stop', name: 'Stop', tags: [], selector: { kind: 'cueIds', cueIds: ['song-2', 'song-1'] } }
    const show = { ...tenSongs, cues: { ...tenSongs.cues, stop }, sets: [{ ...tenSongs.sets[0]!, cueOrder: [...order(tenSongs), 'stop'] }],
      voiceRules: [rule('a', 'song-1', { type: 'GO' }), rule('b', 'song-2', { type: 'GO' }), rule('c', 'song-9', { type: 'PLAY', cueId: 'song-2' })] } as unknown as Show
    const next = combine(show, ['song-1', 'song-2']).show
    expect(next.voiceRules!.map((value) => [value.id, value.cueId, value.action])).toEqual([['a', 'song-1', { type: 'GO' }], ['c', 'song-9', { type: 'PLAY', cueId: 'song-1' }]])
    expect(next.cues.stop).toMatchObject({ selector: { cueIds: ['song-1'] } }); expect(compileRunSnapshot(next, setId).ok).toBe(true)
  })
  it('keeps covers, notes and tags, and not the mark of a download', () => {
    const show = withCues(tenSongs, { 'song-1': { notes: 'Lights down', tags: ['calm', 'download:1'] }, 'song-2': { notes: 'Lights down', tags: ['calm', 'loud'] }, 'song-3': { notes: 'Bow' } })
    const piece = cue(combine(show, ['song-1', 'song-2', 'song-3']).show, 'song-1'); expect(piece.notes).toBe('Lights down\n\nBow'); expect(piece.tags).toEqual(expect.arrayContaining(['calm', 'loud'])); expect(piece.tags.join()).not.toContain('download')
  })
  it('opens a combined song when it is combined again, so there is never one inside another', () => {
    const first = combine(tenSongs, ['song-1', 'song-2']); const louder = withCues(first.show, { 'song-1': { gainDb: cue(first.show, 'song-1').gainDb + 6, fadeOutMs: 5000 } })
    const again = combine(louder, ['song-1', 'song-3'], 'two'); const parts = cue(again.show, 'song-1').mix!.parts
    expect(parts.map((part) => part.song.name)).toEqual(['Song 1', 'Song 2', 'Song 3']); expect(parts.some((part) => 'mix' in part.song)).toBe(false)
    expect(parts[0]!.song.gainDb - parts[2]!.song.gainDb).toBe(6); expect(parts[1]!.join).toEqual({ kind: 'crossfade', ms: 2000 })
    // The recording of the first piece is not named by the show any more; the songs' own files always are.
    expect(Object.keys(again.show.media)).toEqual([asset.id, 'mix-two'])
  })
  it('keeps the places of a timeline when it is combined with another song', () => {
    const first = combine(tenSongs, ['song-1', 'song-2']); const piece = cue(first.show, 'song-1')
    const free = { ...first.show, cues: { ...first.show.cues, 'song-1': { ...piece, mix: { layout: 'timeline' as const, parts: [{ song: piece.mix!.parts[0]!.song, startMs: 0 }, { song: piece.mix!.parts[1]!.song, startMs: 10_000 }] } } }, media: { ...first.show.media, 'mix-one': { ...first.show.media['mix-one']!, durationMs: 70_000 } } }
    const mix = joined(free, setId, ['song-3', 'song-1'], id); expect(mix.layout).toBe('timeline'); expect(mix.parts.map((part) => [part.song.name, part.startMs])).toEqual([['Song 3', 0], ['Song 1', 58_000], ['Song 2', 68_000]])
  })
  it('names the piece after its songs, and stays readable', () => {
    const more = moreSongs('en'); expect(pieceName(['Rain', 'Thunder'], more)).toBe('Rain + Thunder'); expect(pieceName(['Rain', 'Rain', 'Rain'], more)).toBe('Rain')
    expect(pieceName(['The very long opening theme', 'Another quite long song title', 'Finale'], more)).toBe('The very long opening theme + 2 more'); expect(pieceName(['x'.repeat(90), 'y'.repeat(90)], more)).toHaveLength(83)
    expect(moreSongs('he')('גשם', 2)).toBe('גשם ועוד 2'); expect(songTitle('01 Rain', 1)).toBe('Rain')
  })
})

describe('changing a piece', () => {
  const start = () => combine(tenSongs, ['song-1', 'song-2', 'song-3']).show
  const save = (show: Show, mix: SongMix, name = 'two') => { const next = remixed(show, setId, 'song-1', mix, recordingOf(mix, show, name), id); validateShowDocument(next); return next }
  it('shows the recipe as it sounds now, with a volume and fades that were changed on the whole', () => {
    const show = withCues(start(), { 'song-1': { gainDb: cue(start(), 'song-1').gainDb - 6, fadeInMs: 3000, fadeOutMs: 7000 } }); const parts = recipe(cue(show, 'song-1'), show.media).parts
    const before = cue(tenSongs, 'song-1').gainDb; expect(parts.map((part) => part.song.gainDb)).toEqual([before - 6, before - 6, before - 6]); expect(parts[0]!.song.fadeInMs).toBe(3000); expect(parts[2]!.song.fadeOutMs).toBe(7000); expect(parts[1]!.song.fadeOutMs).toBe(1800)
    // Saving that very recipe changes nothing that is heard.
    expect(cue(save(show, recipe(cue(show, 'song-1'), show.media)), 'song-1')).toMatchObject({ gainDb: before - 6, fadeInMs: 3000, fadeOutMs: 7000 })
  })
  it('moves a song of the playlist into the piece, and puts one that is taken out behind it', () => {
    const show = start(); const { parts } = recipe(cue(show, 'song-1'), show.media); const { mix: _mix, ...added } = cue(show, 'song-6')
    const next = save(show, { layout: 'row', parts: [parts[0]!, { song: added, startMs: 0 }, parts[2]!] })
    expect(order(next)).toEqual(['song-1', 'song-2', 'song-4', 'song-5', 'song-7', 'song-8', 'song-9', 'song-10']); expect(cue(next, 'song-2')).toMatchObject({ name: 'Song 2', autoPlay: false, crossfadeEnabled: false }); expect(next.cues['song-6']).toBeUndefined()
    expect(cue(next, 'song-1').mix!.parts.map((part) => part.song.name)).toEqual(['Song 1', 'Song 6', 'Song 3']); expect(Object.keys(next.media)).toEqual([asset.id, 'mix-two'])
  })
  it('does not give back a sound of which another copy is still in the piece', () => {
    const show = start(); const { parts } = recipe(cue(show, 'song-1'), show.media); const short = { ...parts[1]!.song, trimOutMs: 9000 }
    const twice = save(show, { layout: 'timeline', parts: [parts[0]!, { song: short, startMs: 61_000 }, { song: { ...short, id: 'again' }, startMs: 75_000 }] }); const back = order(twice)
    const once = save(twice, { layout: 'timeline', parts: recipe(cue(twice, 'song-1'), twice.media).parts.filter((part) => part.song.id !== 'song-2') }, 'three'); expect(order(once)).toEqual(back)
  })
  it('becomes an ordinary song again when only one is left', () => {
    const show = start(); const { parts } = recipe(cue(show, 'song-1'), show.media); const next = remixed(show, setId, 'song-1', { layout: 'row', parts: [parts[1]!] }, undefined, id); validateShowDocument(next)
    expect(cue(next, 'song-1')).toMatchObject({ name: 'Song 2', mediaAssetId: asset.id }); expect(cue(next, 'song-1').mix).toBeUndefined(); expect(Object.keys(next.media)).toEqual([asset.id]); expect(order(next).length).toBe(10)
  })
  it('can be taken apart: every song is back once, as it was, and waits for GO', () => {
    const before = withCues(tenSongs, { 'song-2': { gainDb: -20, trimInMs: 1000, notes: 'Look up' } }); const { show } = combine(before, ['song-2', 'song-3']); const { show: apart, cueIds } = takenApart(show, 'song-2', id); validateShowDocument(apart)
    expect(order(apart)).toEqual(order(before)); expect(cueIds).toEqual(['song-2', 'song-3']); expect(cue(apart, 'song-2')).toMatchObject({ gainDb: -20, trimInMs: 1000, notes: 'Look up', name: 'Song 2' })
    expect(cue(apart, 'song-3').autoPlay).toBe(false); expect(cue(apart, 'song-3').crossfadeEnabled).toBe(true); expect(cue(apart, 'song-4').autoPlay).toBe(true)
    expect(Object.keys(apart.media)).toEqual([asset.id])
  })
  it('takes a copy of a piece apart without touching the songs of the first one', () => {
    const { show } = combine(tenSongs, ['song-1', 'song-2']); const copy = { ...cue(show, 'song-1'), id: 'copy' }
    const twice = { ...show, cues: { ...show.cues, copy }, sets: [{ ...show.sets[0]!, cueOrder: [...order(show), 'copy'] }] }
    const one = takenApart(twice, 'song-1', id).show; const both = takenApart(one, 'copy', id).show; validateShowDocument(both); expect(new Set(order(both)).size).toBe(order(both).length); expect(order(both)).toHaveLength(12)
  })
})
