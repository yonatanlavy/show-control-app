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
  it('goes on when the phone loses the network for a few seconds, and gives up when the helper stays away', async () => {
    jest.useFakeTimers();
    try {
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify(connection));
      native.registerExternal.mockResolvedValue(job('queued')); native.updateExternal.mockResolvedValue(undefined); native.complete.mockResolvedValue(undefined);
      native.receive.mockImplementation(async () => { native.getJobs.mockResolvedValue([{ ...job('ready'), uri: 'file:///downloads/song.mp3', bytes: 4_000 }]); });
      native.getJobs.mockReset().mockResolvedValue([job('downloading')]); imported.mockResolvedValue({});
      fetch.mockReset().mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ stage: 'downloading', percent: 20 }));
      for (let miss = 0; miss < 6; miss += 1) fetch.mockRejectedValueOnce(new TypeError('The network connection was lost.'));
      fetch.mockResolvedValue(response({ stage: 'ready', percent: 100 }));
      const result = MusicDownloads.download(library, source, target); void result.catch(() => undefined);
      await jest.advanceTimersByTimeAsync(10_000); await expect(result).resolves.toBe('attached');
      expect(imported).toHaveBeenCalledTimes(1); expect(native.updateExternal).not.toHaveBeenCalledWith(jobId, 'error', null, expect.anything());
      // A helper that was switched off is still reported, within a minute.
      native.getJobs.mockResolvedValue([job('downloading')]); fetch.mockReset().mockResolvedValueOnce(response({})).mockRejectedValue(new TypeError('Could not connect to the server.'));
      const lost = MusicDownloads.download(library, source, target); const reported = expect(lost).rejects.toThrow('DOWNLOAD_HELPER_OFFLINE');
      await jest.advanceTimersByTimeAsync(60_000); await reported;
    } finally { jest.useRealTimers(); }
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

describe('a long history of downloads', () => {
  const history = (count: number, stage: DownloadJob['stage'] = 'attached') => Array.from({ length: count }, (_, index) => ({ ...job(stage), id: `old-${index}`, createdAt: index }));
  beforeEach(() => { Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true }); native.remove.mockResolvedValue(undefined); native.complete.mockResolvedValue(undefined); imported.mockResolvedValue({}); });
  it('makes room for the next song by forgetting the oldest one that is already in a playlist', async () => {
    // Both phones refuse a new download as soon as 200 are listed.
    const ready = { ...job('ready'), uri: 'file:///downloads/song.mp3', bytes: 4_000 };
    let kept: DownloadJob[] = [{ ...job('ready'), id: 'waiting', createdAt: -1 }, ...history(199)];
    native.getJobs.mockReset().mockImplementation(async () => kept); native.remove.mockImplementation(async (id) => { kept = kept.filter((item) => item.id !== id); });
    native.start.mockImplementation(async () => { if (kept.length >= 200) throw new Error('DOWNLOAD_HISTORY_FULL'); kept = [...kept, ready]; return ready; });
    await expect(MusicDownloads.download(library, source, target)).resolves.toBe('attached');
    expect(native.remove.mock.calls).toEqual([['old-0']]); expect(kept.some((item) => item.id === 'waiting')).toBe(true);
    // A song that never reached a playlist is not thrown away for another one.
    kept = history(200, 'ready'); native.remove.mockClear();
    await expect(MusicDownloads.download(library, source, target)).rejects.toThrow('DOWNLOAD_HISTORY_FULL'); expect(native.remove).not.toHaveBeenCalled();
  });
});

describe('a show that starts while a song is downloading', () => {
  beforeEach(() => { jest.useFakeTimers(); native.complete.mockResolvedValue(undefined); native.remove.mockResolvedValue(undefined); native.updateExternal.mockResolvedValue(undefined); imported.mockResolvedValue({}); });
  afterEach(() => { jest.useRealTimers(); });
  const ready = { ...job('ready'), uri: 'file:///downloads/song.mp3', bytes: 4_000 };
  it('stops the work of the download on Android at once, and fetches the song after the show', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    let list: DownloadJob[] = []; native.getJobs.mockReset().mockImplementation(async () => list); native.start.mockReset().mockImplementation(async () => { list = [job('downloading')]; return list[0]!; });
    native.cancel.mockReset().mockImplementation(() => { list = [job('cancelled')]; }); native.remove.mockReset().mockImplementation(async () => { list = []; });
    const result = MusicDownloads.download(library, source, target); const refused = expect(result).rejects.toThrow('library.armed');
    await jest.advanceTimersByTimeAsync(3_000); expect(native.cancel).not.toHaveBeenCalled();
    setCriticalSessionActive(true); await jest.advanceTimersByTimeAsync(1_000); await refused;
    expect(native.cancel).toHaveBeenCalledTimes(1); expect(imported).not.toHaveBeenCalled();
    await MusicDownloads.recover(library); expect(native.start).toHaveBeenCalledTimes(1);
    setCriticalSessionActive(false); const recovered = MusicDownloads.recover(library); await jest.advanceTimersByTimeAsync(1_000); expect(native.start).toHaveBeenCalledTimes(2);
    list = [ready]; await jest.advanceTimersByTimeAsync(1_000); await recovered; expect(imported).toHaveBeenCalledTimes(1);
    // Only once, and never a download that the performer cancelled.
    list = [job('cancelled')]; await MusicDownloads.recover(library); expect(native.start).toHaveBeenCalledTimes(2);
  });
  it('never calls it a failed download on iPhone, where the computer goes on meanwhile', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue(JSON.stringify({ url: 'http://show-control.local', token: 'synthetic_pairing_code_12345678901234567890' }));
    let sent = false; fetch.mockReset().mockImplementation(async () => { sent = false; return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({ read: async () => sent ? { done: true, value: undefined } : (sent = true, { done: false, value: new TextEncoder().encode(JSON.stringify({ stage: 'downloading', percent: 20 })) }), releaseLock: jest.fn() }) } } as never; });
    native.registerExternal.mockResolvedValue(job('queued')); native.getJobs.mockReset().mockResolvedValue([job('downloading')]);
    const result = MusicDownloads.download(library, source, target); const refused = expect(result).rejects.toThrow('library.armed');
    await jest.advanceTimersByTimeAsync(3_000); setCriticalSessionActive(true); await jest.advanceTimersByTimeAsync(1_000); await refused;
    expect(native.updateExternal).not.toHaveBeenCalledWith(jobId, 'error', null, expect.anything());
    setCriticalSessionActive(false); native.getJobs.mockResolvedValue([ready]); await MusicDownloads.recover(library); expect(imported).toHaveBeenCalledTimes(1);
  });
});
