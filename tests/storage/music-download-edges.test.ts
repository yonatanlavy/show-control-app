import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import NativeDownloads, { type DownloadJob } from '../../modules/show-downloads';
import { sampleShow } from '../../src/domain';
import type { LibraryStore } from '../../src/library/types';
import { checkedSourceUrl, MusicDownloads } from '../../src/music/downloads';
import { setCriticalSessionActive } from '../../src/runtime/critical-session-gate';

const jobId = '4a3a31aa-ea0c-4099-a812-54d6c760779f';
jest.mock('expo-crypto', () => ({ randomUUID: () => '4a3a31aa-ea0c-4099-a812-54d6c760779f' }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' }));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('../../modules/show-downloads', () => ({ __esModule: true, default: { getJobs: jest.fn(), start: jest.fn(), complete: jest.fn(), remove: jest.fn(), cancel: jest.fn(), search: jest.fn(), registerExternal: jest.fn(), updateExternal: jest.fn(), receive: jest.fn() } }));
const native = jest.mocked(NativeDownloads);
const fetch = jest.mocked(expoFetch);
const source = { url: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Cipher2.mp3', title: 'Cipher', uploader: 'Kevin MacLeod', durationSeconds: 231 };
const target = { showId: sampleShow.id, setId: sampleShow.sets[0]!.id, category: 'mindReading' as const };
const job = (stage: DownloadJob['stage']): DownloadJob => ({ ...target, ...source, id: jobId, createdAt: 1, stage, percent: 10 });
const imported = jest.fn();
const library = { getSnapshot: () => ({ shows: [sampleShow] }), importAudio: imported } as unknown as LibraryStore;
const originalOS = Platform.OS;
beforeEach(() => { jest.clearAllMocks(); setCriticalSessionActive(false); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true }); setCriticalSessionActive(false); });

describe('source host names written with a trailing dot', () => {
  it.each(['https://localhost./song', 'https://LOCALHOST../song', 'https://studio.localhost./song', 'https://printer.local./song', 'https://./song'])('rejects %s like its undotted form', (url) => {
    expect(() => checkedSourceUrl(url)).toThrow('DOWNLOAD_URL');
  });
  it('still accepts a public fully qualified host', () => {
    expect(checkedSourceUrl('https://example.com./song.mp3')).toBe('https://example.com./song.mp3');
  });
});

describe('a native download record that disappears while the helper is polled', () => {
  const connection = { url: 'http://show-control.local', token: 'synthetic_pairing_code_12345678901234567890' };
  function response(value: unknown) {
    let sent = false;
    return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({
      read: async () => sent ? { done: true, value: undefined } : (sent = true, { done: false, value: new TextEncoder().encode(JSON.stringify(value)) }),
      releaseLock: jest.fn(),
    }) } } as never;
  }
  it('reports DOWNLOAD_NOT_FOUND rather than a property error, and retains that code', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify(connection));
    native.registerExternal.mockResolvedValue(job('queued'));
    native.updateExternal.mockResolvedValue(undefined);
    native.getJobs.mockResolvedValueOnce([job('queued')]).mockResolvedValueOnce([]);
    fetch.mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ stage: 'downloading', percent: 20 }));
    const progress = jest.fn();
    await expect(MusicDownloads.download(library, source, target, undefined, progress)).rejects.toThrow('DOWNLOAD_NOT_FOUND');
    expect(progress).not.toHaveBeenCalled();
    expect(native.updateExternal).toHaveBeenLastCalledWith(jobId, 'error', null, 'DOWNLOAD_NOT_FOUND');
    expect(imported).not.toHaveBeenCalled();
  });
});

describe('a search that also finds a very long recording', () => {
  beforeEach(() => { Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true }); });
  it('still offers the songs that can be downloaded', async () => {
    const mix = { ...source, url: 'https://example.com/ten-hours', title: 'Ten hours of calm piano', durationSeconds: 36_000 };
    native.search.mockResolvedValue([mix, source, { ...source, url: 'https://example.com/unknown', durationSeconds: null }]);
    expect((await MusicDownloads.search('calm piano')).map((found) => found.url)).toEqual([source.url, 'https://example.com/unknown']);
    // Only that recording: nothing to offer, which is an answer and not a failure.
    native.search.mockResolvedValue([mix]); expect(await MusicDownloads.search('ten hours')).toEqual([]);
  });
});
