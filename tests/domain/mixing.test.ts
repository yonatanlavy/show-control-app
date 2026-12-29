import { applyTransition, compileRunSnapshot, mixMs, mixPlan, onTimeline, inARow, type AudioCue, type ControllerProfile, type Cue, type MediaAsset, type Show, type SongMix } from '../../src/domain'
import { removeCueCascade } from '../../src/library/operations'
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
    expect(order(show)).toEqual(['song-1', 'song-2', 'song-3', 'song-4', cueId, 'song-6', 'song-8', 'song-10']); expect(show.cues['song-7']).toBeUndefined()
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
    const { show: kept, cueId } = combine(show, ['song-2', 'song-3'])
    expect(cue(kept, 'song-1')).toMatchObject({ crossfadeEnabled: true, crossfadeMs: 3000 }); expect(cue(kept, cueId)).toMatchObject({ autoPlay: true, crossfadeEnabled: true, crossfadeMs: 4000 }); expect(cue(kept, 'song-4').autoPlay).toBe(true)
    // The other way round, the piece begins with a song that never followed song 1, and ends with one that never led into song 4.
    const { show: turned, cueId: other } = combine(show, ['song-3', 'song-2'])
    expect(cue(turned, 'song-1').crossfadeEnabled).toBe(false); expect(cue(turned, other)).toMatchObject({ autoPlay: false, crossfadeEnabled: false }); expect(cue(turned, 'song-4').autoPlay).toBe(false)
  })
  it('is as loud as its loudest song and begins and ends like its first and last one', () => {
    const show = withCues(tenSongs, { 'song-1': { gainDb: -18, fadeInMs: 500 }, 'song-2': { gainDb: -9, fadeOutMs: 4000 } })
    const made = combine(show, ['song-1', 'song-2']); expect(cue(made.show, made.cueId)).toMatchObject({ gainDb: -9, fadeInMs: 500, fadeOutMs: 4000, trimInMs: 0, playbackRate: 1, endBehavior: 'stopAndReadyNext' })
  })
  it('leaves a song that is also a Hit, or in another playlist, where it is', () => {
    const show = { ...tenSongs, sets: [{ ...tenSongs.sets[0]!, hitCueIds: ['song-1'] }, { ...tenSongs.sets[0]!, id: 'other', cueOrder: ['song-2'] }] }
    const { show: next, cueId, absorbed } = combine(show, ['song-1', 'song-2', 'song-3'])
    expect(next.sets[0]!.hitCueIds).toEqual(['song-1']); expect(next.sets[1]!.cueOrder).toEqual(['song-2']); expect(cue(next, 'song-1').mix).toBeUndefined(); expect([...absorbed]).toEqual(['song-3'])
    expect(cueId).not.toBe('song-1'); expect(order(next)[0]).toBe(cueId)
    // The song outside and the one inside go by one name, so a button for it means whichever of them this playlist plays.
    expect(cue(next, cueId).mix!.parts.map((part) => part.song.id)).toEqual(['song-1', 'song-2', 'song-3']); expect(compileRunSnapshot(next, setId).ok).toBe(true)
  })
  it('keeps covers, notes and tags, and not the mark of a download', () => {
    const show = withCues(tenSongs, { 'song-1': { notes: 'Lights down', tags: ['calm', 'download:1'] }, 'song-2': { notes: 'Lights down', tags: ['calm', 'loud'] }, 'song-3': { notes: 'Bow' } })
    const made = combine(show, ['song-1', 'song-2', 'song-3']); const piece = cue(made.show, made.cueId); expect(piece.notes).toBe('Lights down\n\nBow'); expect(piece.tags).toEqual(expect.arrayContaining(['calm', 'loud'])); expect(piece.tags.join()).not.toContain('download')
  })
  it('opens a combined song when it is combined again, so there is never one inside another', () => {
    const first = combine(tenSongs, ['song-1', 'song-2']); const { cueId } = first; const louder = withCues(first.show, { [cueId]: { gainDb: cue(first.show, cueId).gainDb + 6, fadeOutMs: 5000 } })
    const again = combine(louder, [cueId, 'song-3'], 'two'); expect(again.cueId).toBe(cueId); const parts = cue(again.show, cueId).mix!.parts
    expect(parts.map((part) => part.song.name)).toEqual(['Song 1', 'Song 2', 'Song 3']); expect(parts.some((part) => 'mix' in part.song)).toBe(false)
    expect(parts[0]!.song.gainDb - parts[2]!.song.gainDb).toBe(6); expect(parts[1]!.join).toEqual({ kind: 'crossfade', ms: 2000 })
    // The recording of the first piece is not named by the show any more; the songs' own files always are.
    expect(Object.keys(again.show.media)).toEqual([asset.id, 'mix-two'])
  })
  it('keeps the places of a timeline when it is combined with another song', () => {
    const first = combine(tenSongs, ['song-1', 'song-2']); const { cueId } = first; const piece = cue(first.show, cueId)
    const free = { ...first.show, cues: { ...first.show.cues, [cueId]: { ...piece, mix: { layout: 'timeline' as const, parts: [{ song: piece.mix!.parts[0]!.song, startMs: 0 }, { song: piece.mix!.parts[1]!.song, startMs: 10_000 }] } } }, media: { ...first.show.media, 'mix-one': { ...first.show.media['mix-one']!, durationMs: 70_000 } } }
    const mix = joined(free, setId, ['song-3', cueId], id); expect(mix.layout).toBe('timeline'); expect(mix.parts.map((part) => [part.song.name, part.startMs])).toEqual([['Song 3', 0], ['Song 1', 58_000], ['Song 2', 68_000]])
  })
  it('names the piece after its songs, and stays readable', () => {
    const more = moreSongs('en'); expect(pieceName(['Rain', 'Thunder'], more)).toBe('Rain + Thunder'); expect(pieceName(['Rain', 'Rain', 'Rain'], more)).toBe('Rain')
    expect(pieceName(['The very long opening theme', 'Another quite long song title', 'Finale'], more)).toBe('The very long opening theme + 2 more'); expect(pieceName(['x'.repeat(90), 'y'.repeat(90)], more)).toHaveLength(83)
    expect(moreSongs('he')('גשם', 2)).toBe('גשם ועוד 2'); expect(songTitle('01 Rain', 1)).toBe('Rain')
  })
})

describe('changing a piece', () => {
  /** Songs 1, 2 and 3 as one, under the name `piece` in these tests. */
  let piece = ''; const start = () => { const made = combine(tenSongs, ['song-1', 'song-2', 'song-3']); piece = made.cueId; return made.show }
  const save = (show: Show, mix: SongMix, name = 'two') => { const next = remixed(show, setId, piece, mix, recordingOf(mix, show, name), id); validateShowDocument(next); return next }
  it('shows the recipe as it sounds now, with a volume and fades that were changed on the whole', () => {
    const made = start(); const show = withCues(made, { [piece]: { gainDb: cue(made, piece).gainDb - 6, fadeInMs: 3000, fadeOutMs: 7000 } }); const parts = recipe(cue(show, piece), show.media).parts
    const before = cue(tenSongs, 'song-1').gainDb; expect(parts.map((part) => part.song.gainDb)).toEqual([before - 6, before - 6, before - 6]); expect(parts[0]!.song.fadeInMs).toBe(3000); expect(parts[2]!.song.fadeOutMs).toBe(7000); expect(parts[1]!.song.fadeOutMs).toBe(1800)
    // Saving that very recipe changes nothing that is heard.
    expect(cue(save(show, recipe(cue(show, piece), show.media)), piece)).toMatchObject({ gainDb: before - 6, fadeInMs: 3000, fadeOutMs: 7000 })
  })
  it('moves a song of the playlist into the piece, and puts one that is taken out behind it', () => {
    const show = start(); const { parts } = recipe(cue(show, piece), show.media); const { mix: _mix, ...added } = cue(show, 'song-6')
    const next = save(show, { layout: 'row', parts: [parts[0]!, { song: added, startMs: 0 }, parts[2]!] })
    expect(order(next)).toEqual([piece, 'song-2', 'song-4', 'song-5', 'song-7', 'song-8', 'song-9', 'song-10']); expect(cue(next, 'song-2')).toMatchObject({ name: 'Song 2', autoPlay: false, crossfadeEnabled: false }); expect(next.cues['song-6']).toBeUndefined()
    expect(cue(next, piece).mix!.parts.map((part) => part.song.name)).toEqual(['Song 1', 'Song 6', 'Song 3']); expect(Object.keys(next.media)).toEqual([asset.id, 'mix-two'])
  })
  it('does not give back a sound of which another copy is still in the piece', () => {
    const show = start(); const { parts } = recipe(cue(show, piece), show.media); const short = { ...parts[1]!.song, trimOutMs: 9000 }
    const twice = save(show, { layout: 'timeline', parts: [parts[0]!, { song: short, startMs: 61_000 }, { song: { ...short, id: 'again' }, copyOf: 'song-2', startMs: 75_000 }] }); const back = order(twice)
    const left = recipe(cue(twice, piece), twice.media).parts.filter((part) => part.song.id !== 'song-2'); const once = save(twice, { layout: 'timeline', parts: left }, 'three'); expect(order(once)).toEqual(back)
    // The copy that is left is that song: taking the piece apart gives it back under its own name.
    expect(takenApart(once, piece, id).cueIds).toEqual(['song-1', 'song-2'])
  })
  it('gives back two songs that were made from the same file and share a name', () => {
    const show = withCues(tenSongs, { 'song-2': { name: 'Song 1', gainDb: -20, notes: 'The quiet one' } }); const { show: made, cueId } = combine(show, ['song-1', 'song-2']); const { show: apart } = takenApart(made, cueId, id)
    expect(order(apart)).toEqual(order(show)); expect(cue(apart, 'song-2')).toMatchObject({ gainDb: -20, notes: 'The quiet one' })
  })
  it('becomes an ordinary song again when only one is left, under its own name unless a button starts the piece', () => {
    const show = start(); const { parts } = recipe(cue(show, piece), show.media); const next = remixed(show, setId, piece, { layout: 'row', parts: [parts[1]!] }, undefined, id); validateShowDocument(next)
    expect(cue(next, 'song-2')).toMatchObject({ name: 'Song 2', mediaAssetId: asset.id }); expect(cue(next, 'song-2').mix).toBeUndefined(); expect(next.cues[piece]).toBeUndefined(); expect(Object.keys(next.media)).toEqual([asset.id]); expect(order(next).slice(0, 3)).toEqual(['song-2', 'song-1', 'song-3'])
    const kept = remixed(show, setId, piece, { layout: 'row', parts: [parts[1]!] }, undefined, id, true); expect(cue(kept, piece)).toMatchObject({ name: 'Song 2' }); expect(order(kept)).toHaveLength(10)
  })
  it('moves a song that is also a Hit into the piece, and leaves the Hit', () => {
    const made = combine({ ...tenSongs, sets: [{ ...tenSongs.sets[0]!, hitCueIds: ['song-6'] }] }, ['song-1', 'song-2', 'song-3']); piece = made.cueId; const { parts } = recipe(cue(made.show, piece), made.show.media); const { mix: _mix, ...added } = cue(made.show, 'song-6')
    const next = save(made.show, { layout: 'row', parts: [...parts, { song: added, startMs: 0 }] }); expect(order(next)).not.toContain('song-6'); expect(next.sets[0]!.hitCueIds).toEqual(['song-6']); expect(cue(next, 'song-6').name).toBe('Song 6')
  })
  it('can be taken apart: every song is back once, as it was, and waits for GO', () => {
    const before = withCues(tenSongs, { 'song-2': { gainDb: -20, trimInMs: 1000, notes: 'Look up' } }); const { show, cueId } = combine(before, ['song-2', 'song-3']); const { show: apart, cueIds } = takenApart(show, cueId, id); validateShowDocument(apart)
    expect(order(apart)).toEqual(order(before)); expect(cueIds).toEqual(['song-2', 'song-3']); expect(cue(apart, 'song-2')).toMatchObject({ gainDb: -20, trimInMs: 1000, notes: 'Look up', name: 'Song 2' })
    expect(cue(apart, 'song-3').autoPlay).toBe(false); expect(cue(apart, 'song-3').crossfadeEnabled).toBe(true); expect(cue(apart, 'song-4').autoPlay).toBe(true)
    expect(Object.keys(apart.media)).toEqual([asset.id])
  })
  it('takes a copy of a piece apart without touching the songs of the first one', () => {
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const copy = { ...cue(show, cueId), id: 'copy' }
    const twice = { ...show, cues: { ...show.cues, copy }, sets: [{ ...show.sets[0]!, cueOrder: [...order(show), 'copy'] }] }
    const one = takenApart(twice, cueId, id).show; const both = takenApart(one, 'copy', id).show; validateShowDocument(both); expect(new Set(order(both)).size).toBe(order(both).length); expect(order(both)).toHaveLength(12)
  })
})

describe('buttons and spoken phrases for a song that is inside another one', () => {
  const rule = (key: string, cueId: string | undefined, action: object, phrase = key) => ({ id: key, phrases: [phrase], locale: 'en' as const, enabled: true, ...(cueId ? { cueId } : {}), action, delayMs: 0 })
  const heard = (show: Show) => { const result = compileRunSnapshot(show, setId); if (!result.ok) throw new Error(JSON.stringify(result.issues)); return result.snapshot.voiceRules!.map((value) => [value.id, value.cueId, 'cueId' in value.action ? value.action.cueId : value.action.type]) }
  it('mean the combined song on stage, and nothing is rewritten in the show', () => {
    const stop: Cue = { id: 'stop', type: 'stop', name: 'Stop', tags: [], selector: { kind: 'cueIds', cueIds: ['song-2', 'song-1'] } }
    const voiceRules = [rule('from anywhere', undefined, { type: 'PLAY', cueId: 'song-2' }), rule('on to the next', 'song-1', { type: 'PLAY', cueId: 'song-2' }), rule('early', 'song-1', { type: 'GO' }), rule('at the end', 'song-2', { type: 'GO' }), rule('quiet', 'song-1', { type: 'PAUSE' }), rule('other', 'song-9', { type: 'GO' })]
    const show = { ...tenSongs, cues: { ...tenSongs.cues, stop }, sets: [{ ...tenSongs.sets[0]!, cueOrder: [...order(tenSongs), 'stop'] }], voiceRules } as unknown as Show
    const { show: next, cueId } = combine(show, ['song-1', 'song-2']); expect(next.voiceRules).toEqual(voiceRules); expect(next.cues.stop).toEqual(stop)
    // "On to the next" happens by itself now, and "early" would leave before song 2 was heard.
    expect(heard(next)).toEqual([['from anywhere', undefined, cueId], ['at the end', cueId, 'GO'], ['quiet', cueId, 'PAUSE'], ['other', 'song-9', 'GO']])
    const compiled = compileRunSnapshot(next, setId); expect(compiled.ok && compiled.snapshot.cues.stop).toMatchObject({ selector: { cueIds: [cueId] } })
    // Taken apart, every phrase means what it meant before.
    expect(heard(takenApart(next, cueId, id).show)).toEqual(heard(show))
  })
  it('leave the remote of another show alone', () => {
    const profile: ControllerProfile = { id: 'remote', name: 'Remote', bindings: [{ inputKey: 'a', command: { type: 'GO' } }, { inputKey: 'b', command: { type: 'PANIC_FADE' } }, { inputKey: 'c', command: { type: 'PLAY', cueId: 'song-2' } }] } as unknown as ControllerProfile
    const show = { ...tenSongs, controllerProfileId: 'remote' }; const { show: next, cueId } = combine(show, ['song-1', 'song-2']); const target = (one: Show) => { const result = compileRunSnapshot(one, setId, [profile]); return result.ok ? result.snapshot.controllerProfile!.bindings[2]!.command : result.issues }
    expect(target(show)).toEqual({ type: 'PLAY', cueId: 'song-2' }); expect(target(next)).toEqual({ type: 'PLAY', cueId }); expect(target(takenApart(next, cueId, id).show)).toEqual({ type: 'PLAY', cueId: 'song-2' })
    // The same while the song stays in the show as a Hit.
    const both = combine({ ...show, sets: [{ ...show.sets[0]!, hitCueIds: ['song-2'] }] }, ['song-1', 'song-2']); expect(target(both.show)).toEqual({ type: 'PLAY', cueId: both.cueId })
  })
  it('go with the combined song when it is deleted, so the show still opens', () => {
    const show = { ...tenSongs, voiceRules: [rule('inside', 'song-2', { type: 'PAUSE' }), rule('stays', 'song-9', { type: 'GO' })] } as unknown as Show; const { show: next, cueId } = combine(show, ['song-1', 'song-2'])
    const gone = removeCueCascade(next, cueId); expect(gone.voiceRules!.map((value) => value.id)).toEqual(['stays']); expect(compileRunSnapshot(gone, setId).ok).toBe(true)
  })
})

describe('fades that belong to one sound', () => {
  const sounds = (parts: readonly { name: string; startMs: number; lengthMs: number; fadeInMs?: number; fadeOutMs?: number }[]): SongMix => ({ layout: 'timeline', parts: parts.map(({ name, startMs, lengthMs, fadeInMs = 0, fadeOutMs = 0 }) => { const { mix: _mix, ...song } = cue(tenSongs, 'song-1'); return { startMs, song: { ...song, id: name, name, trimInMs: 0, trimOutMs: lengthMs, fadeInMs, fadeOutMs } } }) })
  const played = (mix: SongMix) => mixPlan(mix, tenSongs.media).map((part) => [part.fadeInMs, part.fadeOutMs])
  it('are never put on another sound that is heard at the same time', () => {
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const mix = sounds([{ name: 'bed', startMs: 0, lengthMs: 10_000, fadeInMs: 800, fadeOutMs: 1800 }, { name: 'boom', startMs: 0, lengthMs: 600 }, { name: 'last boom', startMs: 9000, lengthMs: 600 }])
    expect(played(mix)).toEqual([[800, 1800], [0, 0], [0, 0]]); const next = remixed(show, setId, cueId, mix, recordingOf(mix, show, 'two'), id); validateShowDocument(next)
    // The recording ends as it was made. The fade of the piece is still there for a GO that leaves early.
    expect(cue(next, cueId)).toMatchObject({ fadeInMs: 0, fadeOutMs: 1800, endsAsRecorded: true })
    // Apart, the bed has its fades again, and the piece's mark is gone with it.
    const apart = takenApart(next, cueId, id).show; expect(cue(apart, 'bed')).toMatchObject({ fadeInMs: 800, fadeOutMs: 1800 }); expect('endsAsRecorded' in cue(apart, 'bed')).toBe(false)
  })
  it('stay with the piece where the first or last sound is alone', () => {
    const mix = sounds([{ name: 'bed', startMs: 0, lengthMs: 10_000, fadeInMs: 800, fadeOutMs: 1800 }, { name: 'boom', startMs: 4000, lengthMs: 600 }]); expect(played(mix)).toEqual([[0, 0], [0, 0]])
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const next = remixed(show, setId, cueId, mix, recordingOf(mix, show, 'two'), id); expect(cue(next, cueId)).toMatchObject({ fadeInMs: 800, fadeOutMs: 1800 }); expect('endsAsRecorded' in cue(next, cueId)).toBe(false)
  })
  it('come back after a look at the timeline', () => {
    const show = withCues(tenSongs, { 'song-1': { fadeOutMs: 6000, fadeCurve: 'linear' }, 'song-2': { fadeInMs: 900, fadeOutMs: 7000 } }); const { show: made, cueId } = combine(show, ['song-1', 'song-2']); const row = recipe(cue(made, cueId), made.media)
    const free = onTimeline(row, made.media); expect(free.parts[0]!.song.fadeOutMs).toBe(2000); expect(inARow(free, made.media)).toEqual(row)
    const seen = remixed(made, setId, cueId, free, undefined, id); const apart = takenApart(seen, cueId, id).show; expect(cue(apart, 'song-1')).toMatchObject({ fadeOutMs: 6000, fadeCurve: 'linear' }); expect(cue(apart, 'song-2')).toMatchObject({ fadeInMs: 900, fadeOutMs: 7000 })
  })
})

describe('a piece whose speed was changed', () => {
  it('gives its speed to its songs when it is combined again or taken apart', () => {
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const faster = withCues(show, { [cueId]: { playbackRate: 1.25 } }); const apart = takenApart(faster, cueId, id).show; expect(cue(apart, 'song-1').playbackRate).toBe(1.25)
    const again = combine(faster, [cueId, 'song-3'], 'two'); const { parts } = cue(again.show, again.cueId).mix!; expect(parts.map((part) => [part.song.name, part.song.playbackRate, part.startMs])).toEqual([['Song 1', 1.25, 0], ['Song 2', 1.25, 46_400], ['Song 3', 1, 92_400]])
  })
  it('stays one recording when something was cut off it', () => {
    const { show, cueId } = combine(tenSongs, ['song-1', 'song-2']); const shorter = withCues(show, { [cueId]: { trimInMs: 5000 } }); const again = combine(shorter, [cueId, 'song-3'], 'two')
    expect(cue(again.show, again.cueId).mix!.parts.map((part) => part.song.name)).toEqual(['Piece', 'Song 3']); expect(Object.keys(again.show.media)).toEqual([asset.id, 'mix-one', 'mix-two'])
  })
})
