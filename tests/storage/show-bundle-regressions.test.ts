import { sampleShow, type ControllerProfile } from '../../src/domain'
import { validateShowBundle, type ArchiveEntry, type PortableShowV1, type ShowBundleManifestV1 } from '../../src/storage/show-bundle'

const sha = 'b'.repeat(64); const path = 'media/track.wav'
const show: PortableShowV1 = { ...sampleShow, cues: { opening: sampleShow.cues.opening! },
  sets: [{ id: 'set-main', name: 'Main show', cueOrder: ['opening'], hitCueIds: [] }],
  media: { 'media-open': { id: 'media-open', checksumSha256: sha, bundlePath: path, bytes: 10, durationMs: 78_000, codec: 'wav', channels: 2, sampleRate: 48_000 } } }
const profile = (bindings: ControllerProfile['bindings']): ControllerProfile => ({ id: 'profile-stage', name: 'Stage', bindings: [
  { inputKey: 'go', command: { type: 'GO' } }, { inputKey: 'panic', command: { type: 'PANIC_FADE' } }, ...bindings] })
const manifest = (controllerProfiles: readonly ControllerProfile[]): ShowBundleManifestV1 => ({ format: 'showbundle', schemaVersion: 1, exportId: 'e', show, controllerProfiles,
  files: [{ path, sha256: sha, bytes: 10, mediaAssetId: 'media-open' }] })
const entries: ArchiveEntry[] = [{ path: 'manifest.json', kind: 'file', bytes: 10, compressedBytes: 10, sha256: 'c'.repeat(64) }, { path, kind: 'file', bytes: 10, compressedBytes: 8, sha256: sha }]

describe('show bundle controller profiles', () => {
  it('accepts every command a saved profile may hold', () => {
    const result = validateShowBundle(manifest([profile([
      { inputKey: 'pause', command: { type: 'PAUSE' } }, { inputKey: 'resume', command: { type: 'RESUME' } },
      { inputKey: 'play', command: { type: 'PLAY', cueId: 'opening' } }, { inputKey: 'select', command: { type: 'SELECT', cueId: 'opening' } },
    ])]), entries)
    expect(result).toMatchObject({ ok: true })
  })
  it('rejects a profile whose bindings collide, even when no show uses it', () => {
    const spare: ControllerProfile = { id: 'spare', name: 'Spare', bindings: [{ inputKey: 'a', command: { type: 'GO' } }, { inputKey: 'a', command: { type: 'SKIP' } }] }
    expect(validateShowBundle(manifest([profile([]), spare]), entries).ok).toBe(false)
  })
})

describe('show bundle documents', () => {
  it('rejects a show the library could not save, even in a cue no set plays', () => {
    const spare = { ...sampleShow.cues.opening!, id: 'spare', playbackRate: 5 }
    const bundle = { ...manifest([profile([])]), show: { ...show, cues: { ...show.cues, spare } } }
    expect(validateShowBundle(bundle, entries)).toMatchObject({ ok: false, issues: [{ code: 'INVALID_SHOW' }] })
  })
  it('rejects unknown fields that saving would refuse', () => {
    const bundle = { ...manifest([profile([])]), show: { ...show, sets: [{ ...show.sets[0]!, script: 'run()' }] } }
    expect(validateShowBundle(bundle, entries).ok).toBe(false)
  })
})

describe('show bundle payload names', () => {
  it('rejects a payload whose archive name differs from the manifest only in case', () => {
    const renamed = [entries[0]!, { ...entries[1]!, path: 'Media/Track.wav' }]
    expect(validateShowBundle(manifest([profile([])]), renamed)).toMatchObject({ ok: false, issues: [{ code: 'MISSING_FILE', path }] })
  })
})

describe('show bundle manifest entry', () => {
  it('requires the manifest under its exact name', () => {
    const renamed = [{ ...entries[0]!, path: 'Manifest.JSON' }, entries[1]!]
    expect(validateShowBundle(manifest([profile([])]), renamed)).toMatchObject({ ok: false, issues: [{ code: 'MISSING_FILE', path: 'manifest.json' }] })
  })
})
