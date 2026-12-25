import { fetch as expoFetch } from 'expo/fetch';
import ShowAudio from '../../modules/show-audio';
import { operationErrorKey } from '../../src/ui/feedback';
import { resolveVoiceDirector } from '../../src/voice';

const MODEL_BYTES = 147951465;
const mockFiles = new Map<string, number>();
jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///documents' },
  Directory: class { create() { /* The folder is not under test. */ } },
  File: class {
    readonly name: string;
    constructor(...parts: unknown[]) { this.name = String(parts.at(-1)); }
    get uri() { return `file:///documents/speech-models/${this.name}`; }
    get exists() { return mockFiles.has(this.name); }
    get size() { return mockFiles.get(this.name) ?? 0; }
    create() { mockFiles.set(this.name, 0); }
    delete() { mockFiles.delete(this.name); }
    open() { return { writeBytes: (bytes: { length: number }) => { mockFiles.set(this.name, this.size + bytes.length); }, close: () => undefined }; }
    move(destination: { name: string }) { mockFiles.set(destination.name, this.size); this.delete(); }
  },
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('../../modules/show-audio', () => ({ __esModule: true, default: { sha256File: jest.fn() } }));
jest.mock('../../modules/show-voice', () => ({ VoiceNative: { getStatus: async () => ({ available: true, armed: false, modelReady: false, calibrated: false, detail: '' }) } }));
const fetchModel = jest.mocked(expoFetch);
/** Answers with these reads, one after the other; a number is that many bytes. */
const answer = (...reads: (number | Promise<never>)[]) => fetchModel.mockResolvedValueOnce({ ok: true, body: { getReader: () => ({
  read: () => { const next = reads.shift(); return next === undefined ? Promise.resolve({ done: true }) : typeof next === 'number' ? Promise.resolve({ done: false, value: { length: next } }) : next; },
  cancel: () => Promise.resolve(), releaseLock: () => undefined,
}) } } as never);
const failure = (work: Promise<unknown>) => work.then(() => { throw new Error('It did not fail'); }, (error: Error) => error);

beforeEach(() => { jest.clearAllMocks(); mockFiles.clear(); jest.mocked(ShowAudio.sha256File).mockResolvedValue('not the model'); });

describe('cancelling the speech download', () => {
  it('ends quietly, as every other cancelled task does', async () => {
    const cancel = new AbortController();
    answer(1_000, new Promise<never>(() => undefined));
    const ended = failure(resolveVoiceDirector().downloadModel(cancel.signal));
    await Promise.resolve(); cancel.abort();
    // The app shows an error with Retry for any failure that does not carry this name.
    expect((await ended).name).toBe('AbortError');
    const late = new AbortController();
    answer(MODEL_BYTES);
    jest.mocked(ShowAudio.sha256File).mockImplementationOnce(async () => { late.abort(); return '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'; });
    expect((await failure(resolveVoiceDirector().downloadModel(late.signal))).name).toBe('AbortError');
  });
});

describe('a speech download cut short when the app was closed', () => {
  it('gives its space back when Voice is opened again', async () => {
    mockFiles.set('base.download', 120_000_000);
    await resolveVoiceDirector().getStatus();
    expect([...mockFiles.keys()]).toEqual([]);
  });
  it('is left alone while it is still running', async () => {
    let settle: () => void = () => undefined;
    answer(5_000, new Promise<never>((_resolve, reject) => { settle = () => reject(new Error('The network connection was lost')); }));
    const ended = failure(resolveVoiceDirector().downloadModel());
    await new Promise((resolve) => { setImmediate(resolve); });
    await resolveVoiceDirector().getStatus();
    expect(mockFiles.get('base.download')).toBe(5_000);
    settle(); await ended;
    expect(mockFiles.size).toBe(0);
  });
});

describe('a speech download that fails', () => {
  const shown = async () => operationErrorKey((await failure(resolveVoiceDirector().downloadModel())).message);
  it('never speaks of a damaged backup when a venue login page answers instead', async () => {
    answer(4_096);
    expect(await shown()).toBe('error.downloadFailed');
  });
  it.each([
    ['no internet', () => fetchModel.mockRejectedValueOnce(new Error('Unable to resolve host for https://huggingface.co/ggml-base.bin'))],
    ['a refusal', () => fetchModel.mockResolvedValueOnce({ ok: false, body: null } as never)],
    ['a connection lost halfway', () => answer(5_000, Promise.reject(new Error('http: stream was reset')))],
    ['too much data', () => answer(MODEL_BYTES, 1)],
  ])('asks to check the internet after %s', async (_name, arrange) => { arrange(); expect(await shown()).toBe('error.downloadFailed'); });
});

describe('suggested phrases', () => {
  const suggest = (phrases: string) => resolveVoiceDirector().suggestVariants(phrases);
  it('are made for each line, never for all of them run together', () => {
    expect(suggest('okay\nlights')).toEqual(['ok']);
    expect(suggest('Thank you\r\n\nokay')).toEqual(['thank you', 'thankyou', 'ok']);
    // A suggestion that is already one of the lines is no suggestion.
    expect(suggest('okay\nok')).not.toContain('ok');
  });
});

describe('suggested spellings without accents', () => {
  const suggest = (phrases: string) => resolveVoiceDirector().suggestVariants(phrases);
  it.each(['次がはじまる', 'ゴー', 'давай', 'стой'])('never turn %s into another word', (phrase) => { expect(suggest(phrase)).toEqual([]); });
  it.each([['décolle', 'decolle'], ['всё', 'все'], ['עֲצֹר', 'עצר'], ['أوقف', 'اوقف']])('still offer %s as %s', (phrase, plain) => { expect(suggest(phrase)).toContain(plain); });
});
