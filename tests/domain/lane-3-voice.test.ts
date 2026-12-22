import { fetch as expoFetch } from 'expo/fetch';
import ShowAudio from '../../modules/show-audio';
import { resolveVoiceDirector } from '../../src/voice';

const MODEL_BYTES = 147951465;
const MODEL_SHA = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
const mockFiles = new Map<string, { exists: boolean; size: number }>();
const mockMoves: string[] = [];
jest.mock('expo-file-system', () => {
  const state = (name: string) => {
    if (!mockFiles.has(name)) mockFiles.set(name, { exists: false, size: 0 });
    return mockFiles.get(name) as { exists: boolean; size: number };
  };
  return {
    Paths: { document: 'file:///documents' },
    Directory: class { create() { /* Directory creation is not under test. */ } },
    File: class {
      readonly name: string;
      constructor(...parts: unknown[]) { this.name = String(parts[parts.length - 1]); }
      get uri() { return `file:///documents/speech-models/${this.name}`; }
      get exists() { return state(this.name).exists; }
      get size() { return state(this.name).size; }
      create() { Object.assign(state(this.name), { exists: true, size: 0 }); }
      delete() { Object.assign(state(this.name), { exists: false, size: 0 }); }
      open() { return { writeBytes: (bytes: { length: number }) => { state(this.name).size += bytes.length; }, close: () => undefined }; }
      move(destination: { name: string }) {
        mockMoves.push(`${this.name}->${destination.name}`);
        Object.assign(state(destination.name), { ...state(this.name) });
        this.delete();
      }
    },
  };
});
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('../../modules/show-audio', () => ({ __esModule: true, default: { sha256File: jest.fn() } }));
jest.mock('../../modules/show-voice', () => ({ VoiceNative: {} }));
const fetchModel = jest.mocked(expoFetch);
const digest = jest.mocked(ShowAudio.sha256File);

function streamOf(reads: (() => Promise<{ done: boolean; value?: { length: number } }>)[]) {
  const reader = { read: jest.fn(() => (reads.shift() ?? (() => Promise.resolve({ done: true })))()), cancel: jest.fn(() => Promise.resolve()), releaseLock: jest.fn() };
  fetchModel.mockResolvedValueOnce({ ok: true, body: { getReader: () => reader } } as never);
  return reader;
}
const chunk = (length: number) => () => Promise.resolve({ done: false, value: { length } });

beforeEach(() => {
  jest.useRealTimers(); jest.clearAllMocks(); mockFiles.clear(); mockMoves.length = 0;
  digest.mockResolvedValue(MODEL_SHA);
});

describe('lane 3: speech model download cancellation and stalls', () => {
  it('cancels promptly while a read has stalled', async () => {
    jest.useFakeTimers();
    const stalled = streamOf([chunk(1_000), () => new Promise(() => undefined)]);
    const cancellation = new AbortController();
    const failed = expect(resolveVoiceDirector().downloadModel(cancellation.signal)).rejects.toThrow('Speech model download cancelled');
    await jest.advanceTimersByTimeAsync(10);
    cancellation.abort();
    await jest.advanceTimersByTimeAsync(10);
    await failed;
    expect(stalled.cancel).toHaveBeenCalledTimes(1);
    expect(mockFiles.get('base.download')?.exists).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('lane 3: speech model response that never starts', () => {
  it('fails a request whose response headers never arrive and allows a retry', async () => {
    jest.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    fetchModel.mockImplementationOnce(((_url: string, options?: { signal?: AbortSignal }) => { requestSignal = options?.signal; return new Promise(() => undefined); }) as never);
    const failed = expect(resolveVoiceDirector().downloadModel()).rejects.toThrow('Offline speech model download failed');
    await jest.advanceTimersByTimeAsync(60_000);
    await failed;
    expect(requestSignal?.aborted).toBe(true);
    expect(mockFiles.get('base.download')?.exists).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    streamOf([chunk(MODEL_BYTES)]);
    await expect(resolveVoiceDirector().downloadModel()).resolves.toBeUndefined();
  });
});

describe('lane 3: phrase variant suggestions', () => {
  const suggest = (phrase: string) => resolveVoiceDirector().suggestVariants(phrase);
  it.each(['look', 'network', 'fourteen', 'took a bow'])('does not rewrite part of a longer word: %s', (phrase) => {
    expect(suggest(phrase).filter((value) => /4|2|okay|ok\b/.test(value) && value !== phrase)).toEqual([]);
  });
  it('still offers whole-word alternatives', () => {
    expect(suggest('Okay, go')).toContain('ok go');
    expect(suggest('ok go')).toContain('okay go');
    expect(suggest('four cards')).toContain('4 cards');
    expect(suggest('オーケーです')).toContain('okです');
  });
});
