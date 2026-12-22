import { getDocumentAsync } from 'expo-document-picker'
import { pickMedia } from '../../src/storage/media-files'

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
