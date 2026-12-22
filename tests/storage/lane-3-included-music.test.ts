import { includedMusicInstalled, type IncludedMusicInfo } from '../../src/music/included-library';
import type { LibrarySnapshot } from '../../src/library/types';
import { sampleShow } from '../../src/domain';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));
jest.mock('../../modules/show-downloads', () => ({ __esModule: true, default: {} }));
const info: IncludedMusicInfo = { version: 'test', songs: 2, playlists: 1, bytes: 1000, sha256: 'f'.repeat(64), hashes: ['a'.repeat(64), 'b'.repeat(64)] };
const snapshot = (hashes: string[]): Pick<LibrarySnapshot, 'shows'> => ({ shows: hashes.map((value, index) => ({ ...sampleShow, id: String(index), media: { track: { ...Object.values(sampleShow.media)[0]!, checksumSha256: value } } })) });

it('lane 3: recognises installed recordings whose stored checksum uses capital hex digits', () => {
  expect(includedMusicInstalled(snapshot(info.hashes.map((value) => value.toUpperCase())), info)).toBe(true);
});
