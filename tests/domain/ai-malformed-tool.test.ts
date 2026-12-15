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

it.each(['{"kind":"answer","text":"cut off', 'not json', '{"kind":}'])('reports truncated or malformed tool arguments %p as an invalid operation', async (argumentsText) => {
  mockFetch.mockResolvedValue(reply(argumentsText));
  const result = AiAssistant.execute(input());
  await expect(result).rejects.toThrow('The assistant returned an invalid operation');
  await expect(result).rejects.not.toBeInstanceOf(SyntaxError);
});
