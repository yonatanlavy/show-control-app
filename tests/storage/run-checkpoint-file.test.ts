import { sampleShow } from '../../src/domain'
import { clearRunCheckpoint, readRunCheckpoint, trackRunCheckpoint } from '../../src/storage/run-checkpoint'

const mockFiles = new Map<string, string>(); const mockMoves: string[] = []
jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///documents' },
  File: class {
    key: string; constructor(parent: string, name: string) { this.key = `${parent}/${name}` }
    get exists() { return mockFiles.has(this.key) }
    textSync() { return mockFiles.get(this.key)! }
    write(value: string) { mockFiles.set(this.key, value) }
    delete() { mockFiles.delete(this.key) }
    moveSync(destination: { key: string }, options?: { overwrite?: boolean }) {
      if (mockFiles.has(destination.key) && !options?.overwrite) throw new Error('exists')
      mockMoves.push(`${this.key} -> ${destination.key}`); mockFiles.set(destination.key, mockFiles.get(this.key)!); mockFiles.delete(this.key)
    }
  },
}))

const set = sampleShow.sets[0]!; const cueId = set.cueOrder[0]!
const main = 'file:///documents/show-control-run-checkpoint.json'; const pending = `${main}.tmp`
function save(positionMs: number) {
  let listener: ((state: never) => void) | null = null
  trackRunCheckpoint({ currentPlace: () => ({ cueId, positionMs, durationMs: 78_000 }), subscribe: (next) => { listener = next as never; return { remove: () => undefined } } })
  listener!({ snapshot: { showId: sampleShow.id, setId: set.id, revisionId: sampleShow.revisionId, cueOrder: set.cueOrder }, phase: 'running', sessionPurpose: 'performance', nativeSessionPending: false } as never)
}

describe('the saved place on disk', () => {
  beforeEach(() => { mockFiles.clear(); mockMoves.length = 0 })
  it('is written whole beside the old one, then moved over it', () => {
    save(42_000); save(50_000)
    expect(mockMoves).toEqual([`${pending} -> ${main}`, `${pending} -> ${main}`])
    expect(mockFiles.has(pending)).toBe(false)
    expect(readRunCheckpoint(sampleShow, set.id)?.positionMs).toBe(50_000)
  })
  it('keeps an old place whole when the process dies while writing the new one', () => {
    save(42_000); mockFiles.set(pending, '{"version":1,"sh')
    expect(readRunCheckpoint(sampleShow, set.id)?.positionMs).toBe(42_000)
  })
  it('finds a complete new place when the process died during the move', () => {
    save(42_000); mockFiles.set(pending, mockFiles.get(main)!); mockFiles.delete(main)
    expect(readRunCheckpoint(sampleShow, set.id)?.positionMs).toBe(42_000)
  })
  it('clears both files', () => {
    save(42_000); mockFiles.set(pending, 'x'); clearRunCheckpoint()
    expect(mockFiles.size).toBe(0)
  })
})
