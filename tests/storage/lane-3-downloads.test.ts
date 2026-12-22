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

describe('lane 3: helper job status codes', () => {
  const connection = { url: 'http://show-control.local', token: 'synthetic_pairing_code_12345678901234567890' };
  function response(value: unknown) {
    let sent = false;
    return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({
      read: async () => sent ? { done: true, value: undefined } : (sent = true, { done: false, value: new TextEncoder().encode(JSON.stringify(value)) }),
      releaseLock: jest.fn(),
    }) } } as never;
  }
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify(connection));
    native.registerExternal.mockResolvedValue(job('queued'));
    native.updateExternal.mockResolvedValue(undefined);
  });
  it.each([
    ['/Users/performer/Music/secret set.mp3 failed', 'DOWNLOAD_HELPER_FAILED'],
    ['DOWNLOAD_STORAGE', 'DOWNLOAD_STORAGE'],
  ])('persists only a known code for helper status %p', async (errorCode, persisted) => {
    fetch.mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ stage: 'error', percent: null, errorCode }));
    native.getJobs.mockResolvedValueOnce([job('queued')]).mockResolvedValue([{ ...job('error'), errorCode: persisted }]);
    await expect(MusicDownloads.download(library, source, target)).rejects.toThrow(persisted);
    expect(native.updateExternal.mock.calls[0]).toEqual([jobId, 'error', null, persisted]);
  });
});

describe('lane 3: download recovery with several jobs', () => {
  it('keeps recovering later jobs after one recovered job fails, then reports the failure', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const otherId = 'b1b2c3d4-0000-4000-8000-000000000001';
    const failed = { ...job('error'), errorCode: 'DOWNLOAD_SOURCE_FAILED' };
    const ready = { ...job('ready'), id: otherId, uri: 'file:///owned/downloads/other.mp3', bytes: 1000 };
    native.getJobs.mockResolvedValue([{ ...job('downloading') }, ready]);
    native.getJobs.mockResolvedValueOnce([{ ...job('downloading') }, ready]).mockResolvedValueOnce([failed, ready]);
    native.complete.mockResolvedValue(undefined);
    imported.mockResolvedValue(sampleShow);
    await expect(MusicDownloads.recover(library)).rejects.toThrow('DOWNLOAD_SOURCE_FAILED');
    expect(imported).toHaveBeenCalledTimes(1);
    expect(native.complete).toHaveBeenCalledWith(otherId);
  });
});

describe('lane 3: source lookup results', () => {
  it('lists a source link once even when the lookup repeats it', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    native.search.mockResolvedValue([source, { ...source, url: 'HTTPS://INCOMPETECH.COM/music/royalty-free/mp3-royaltyfree/Cipher2.mp3', title: 'Cipher (again)' }, { ...source, url: 'https://example.com/other.mp3' }]);
    const results = await MusicDownloads.search('cipher');
    expect(results.map((item) => item.url)).toEqual([source.url, 'https://example.com/other.mp3']);
    expect(results[0]?.title).toBe('Cipher');
  });
});
