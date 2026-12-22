import { fetch as expoFetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { AiAssistant, generateArtwork, generateMusic, ProviderKeys } from '../../src/ai';
import { sampleShow } from '../../src/domain';
import { setCriticalSessionActive } from '../../src/runtime/critical-session-gate';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'generated-id' }));
jest.mock('expo-file-system', () => ({ Paths: { cache: 'file:///cache' }, Directory: class {}, File: class {} }));
const mockFetch = jest.mocked(expoFetch);
type ExpoResponse = Awaited<ReturnType<typeof expoFetch>>;
const reply = (argumentsText: string) => ({ ok: true, status: 200, json: async (): Promise<unknown> => ({ output: [{ type: 'function_call', name: 'prepare_playlist', arguments: argumentsText }] }) }) as unknown as ExpoResponse;
const input = () => ({ show: sampleShow, setId: 'set-main', prompt: 'How many songs?', locale: 'en' as const });

beforeEach(() => { jest.clearAllMocks(); setCriticalSessionActive(false); jest.mocked(SecureStore.getItemAsync).mockResolvedValue('private-test-key'); });

const raw = (json: () => Promise<unknown>) => ({ ok: true, status: 200, json }) as unknown as ExpoResponse;

describe('lane 3: malformed provider envelopes', () => {
  it.each([
    ['a non-JSON body', (): Promise<unknown> => Promise.reject(new SyntaxError('JSON Parse error: Unexpected character: <'))],
    ['a null body', async (): Promise<unknown> => null],
    ['a null output item', async (): Promise<unknown> => ({ output: [null] })],
    ['a non-array output', async (): Promise<unknown> => ({ output: 'prepare_playlist' })],
  ] as const)('reports %s from OpenAI as an invalid operation', async (_label, json) => {
    mockFetch.mockResolvedValue(raw(json));
    const result = AiAssistant.execute(input());
    await expect(result).rejects.toThrow('The assistant returned an invalid operation');
  });
  it.each([
    ['a null content item', { content: [null] }],
    ['a schema-invalid tool input', { content: [{ type: 'tool_use', name: 'prepare_playlist', input: { kind: 'answer', text: 7 } }] }],
  ] as const)('reports %s from Claude as an invalid operation', async (_label, body) => {
    mockFetch.mockResolvedValue(raw(async () => body));
    const result = AiAssistant.execute({ ...input(), provider: 'anthropic' });
    await expect(result).rejects.toThrow('The assistant returned an invalid operation');
  });
});

it('lane 3: keeps a Cancel during the body read as a cancellation', async () => {
  const cancellation = new AbortController();
  mockFetch.mockResolvedValue(raw(async () => { cancellation.abort(); throw new DOMException('Aborted', 'AbortError'); }));
  await expect(AiAssistant.execute({ ...input(), signal: cancellation.signal })).rejects.toMatchObject({ name: 'AbortError' });
});

describe('lane 3: malformed generation replies', () => {
  it.each([
    ['a non-JSON body', (): Promise<unknown> => Promise.reject(new SyntaxError('Unexpected token <'))],
    ['a null body', async (): Promise<unknown> => null],
    ['a null data item', async (): Promise<unknown> => ({ data: [null] })],
  ] as const)('reports %s for artwork as invalid generated artwork', async (_label, json) => {
    mockFetch.mockResolvedValue(raw(json));
    await expect(generateArtwork({ prompt: 'A red door' })).rejects.toThrow('Invalid generated artwork');
  });
  it.each([
    ['a non-JSON body', (): Promise<unknown> => Promise.reject(new SyntaxError('Unexpected token <'))],
    ['a null body', async (): Promise<unknown> => null],
    ['a schema-invalid plan', async (): Promise<unknown> => ({ chunks: [{ text: 'x', duration_ms: 'long' }] })],
  ] as const)('reports %s for a sung composition plan as an invalid composition', async (_label, json) => {
    mockFetch.mockResolvedValue(raw(json));
    const result = generateMusic({ purpose: 'Walk on', style: 'Jazz', tempo: 120, lengthSeconds: 30, lyrics: 'La la', locale: 'en' });
    await expect(result).rejects.toThrow('Provider returned an invalid composition');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe('lane 3: transport failures', () => {
  it.each(['openai', 'anthropic'] as const)('does not surface a raw %s transport error that can quote request headers', async (provider) => {
    mockFetch.mockRejectedValue(new Error('Unexpected char 0x200b at 3 in x-api-key value: private-test-key'));
    const result = AiAssistant.execute({ ...input(), provider });
    await expect(result).rejects.toThrow('Offline');
    await expect(result).rejects.toThrow(expect.objectContaining({ message: expect.not.stringContaining('private-test-key') }));
  });
  it('keeps a Cancel during the request as a cancellation', async () => {
    const cancellation = new AbortController();
    mockFetch.mockImplementation(async () => { cancellation.abort(); throw new DOMException('Aborted', 'AbortError'); });
    await expect(AiAssistant.execute({ ...input(), signal: cancellation.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('lane 3: provider key validation', () => {
  it.each(['sk-abc\u200bdef', 'sk-abc def', 'sk-abc\tdef', 'sk-“abc”'])('refuses a pasted key with characters no API key has: %p', async (key) => {
    await expect(ProviderKeys.set('openai', key)).rejects.toThrow('Invalid provider key');
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
  it('still saves an ordinary trimmed key', async () => {
    await ProviderKeys.set('anthropic', '  sk-ant-api03_ABC-123.xyz  ');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('showcontrol.provider.anthropic', 'sk-ant-api03_ABC-123.xyz', expect.anything());
  });
});
