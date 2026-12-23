import { getDocumentAsync } from 'expo-document-picker'
import { pickMedia, pickMediaFiles } from '../../src/storage/media-files'

jest.mock('expo-crypto', () => ({ randomUUID: () => 'id' }))
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }))
jest.mock('../../modules/show-audio', () => ({ __esModule: true, default: {} }))

describe('picked file size', () => {
  it.each([null, 0, -1, Number.NaN])('treats an unknown provider size (%p) as undeclared instead of refusing the file', async (size) => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'content://provider/song', name: 'song.mp3', size } as never] } as never)
    const picked = await pickMedia('audio/*')
    expect(picked).toEqual({ sourceUri: 'content://provider/song', displayName: 'song.mp3' })
  })
  it('keeps a real declared size for the staged copy check', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///song.mp3', name: 'song.mp3', size: 1234, mimeType: 'audio/mpeg' }] } as never)
    expect(await pickMedia('audio/*')).toEqual({ sourceUri: 'file:///song.mp3', displayName: 'song.mp3', declaredBytes: 1234, mimeType: 'audio/mpeg' })
  })
})

describe('picking several songs at once', () => {
  const asset = (name: string) => ({ uri: `file:///${name}`, name, size: 10 })
  const pick = (...names: string[]) => jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: names.map(asset) } as never)
  it('asks the picker for several files and returns them in file-name order, with 2 before 10', async () => {
    pick('10 Finale.mp3', '2 Opener.mp3', '01 Walk-in.mp3', '03 Reveal.mp3')
    expect((await pickMediaFiles('audio/*'))!.map((file) => file.displayName)).toEqual(['01 Walk-in.mp3', '2 Opener.mp3', '03 Reveal.mp3', '10 Finale.mp3'])
    expect(getDocumentAsync).toHaveBeenLastCalledWith(expect.objectContaining({ multiple: true, copyToCacheDirectory: true }))
  })
  it('sorts Hebrew names and ignores letter case', async () => {
    pick('ב סיום.mp3', 'a encore.mp3', 'B bows.mp3', 'א פתיחה.mp3')
    const names = (await pickMediaFiles('audio/*'))!.map((file) => file.displayName)
    expect(names.indexOf('a encore.mp3')).toBeLessThan(names.indexOf('B bows.mp3')); expect(names.indexOf('א פתיחה.mp3')).toBeLessThan(names.indexOf('ב סיום.mp3'))
  })
  it('returns nothing when the picker is closed and refuses an empty answer', async () => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: true, assets: null } as never); expect(await pickMediaFiles('audio/*')).toBeNull()
    pick(); await expect(pickMediaFiles('audio/*')).rejects.toThrow('did not return a file')
  })
})
