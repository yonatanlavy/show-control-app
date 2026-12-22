import { fetch as expoFetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { AiAssistant } from '../../src/ai';
import { sampleShow } from '../../src/domain';
import { setCriticalSessionActive } from '../../src/runtime/critical-session-gate';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'generated-id' }));
jest.mock('expo-file-system', () => ({ Paths: { cache: 'file:///cache' }, Directory: class {}, File: class {} }));
const mockFetch = jest.mocked(expoFetch);
type ExpoResponse = Awaited<ReturnType<typeof expoFetch>>;
const reply = (argumentsText: string) => ({ ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', name: 'prepare_playlist', arguments: argumentsText }] }) }) as unknown as ExpoResponse;
const input = () => ({ show: sampleShow, setId: 'set-main', prompt: 'How many songs?', locale: 'en' as const });

beforeEach(() => { jest.clearAllMocks(); setCriticalSessionActive(false); jest.mocked(SecureStore.getItemAsync).mockResolvedValue('private-test-key'); });

const raw = (json: () => Promise<unknown>) => ({ ok: true, status: 200, json }) as unknown as ExpoResponse;

describe('lane 3: malformed provider envelopes', () => {
  it.each([
    ['a non-JSON body', () => Promise.reject(new SyntaxError('JSON Parse error: Unexpected character: <'))],
    ['a null body', async () => null],
    ['a null output item', async () => ({ output: [null] })],
    ['a non-array output', async () => ({ output: 'prepare_playlist' })],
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
