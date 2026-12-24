import { sampleShow } from '../../src/domain'
import { createRehearsalRecord } from '../../src/storage/rehearsed-shows'

const mockFiles = new Map<string, string>(); let mockDies = false
jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///documents' },
  File: class {
    key: string; constructor(parent: string, name: string) { this.key = `${parent}/${name}` }
    get exists() { return mockFiles.has(this.key) }
    textSync() { return mockFiles.get(this.key)! }
    write(value: string) { mockFiles.set(this.key, value) }
    // Android and iPhone take the old file away first and then give the new one its name.
    moveSync(destination: { key: string }) { mockFiles.delete(destination.key); if (mockDies) throw new Error('The phone switched off'); mockFiles.set(destination.key, mockFiles.get(this.key)!); mockFiles.delete(this.key) }
  },
}))

it('still knows every rehearsed show when the phone switches off while the answer is saved', () => {
  const setId = sampleShow.sets[0]!.id; const other = { ...sampleShow, id: 'show-two' }
  createRehearsalRecord().setRehearsed(sampleShow, setId, true)
  mockDies = true; createRehearsalRecord().setRehearsed(other, setId, true); mockDies = false
  const reopened = createRehearsalRecord(); expect([reopened.isRehearsed(sampleShow, setId), reopened.isRehearsed(other, setId)]).toEqual([true, true])
})
