import { fetch as expoFetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { recommendMusic } from '../../src/ai/music-recommendations';
import { librarySongs } from '../../src/music/library';
import { sampleShow } from '../../src/domain';
import { setCriticalSessionActive } from '../../src/runtime/critical-session-gate';
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn() }));
const fetchMock = jest.mocked(expoFetch); const keys = jest.mocked(SecureStore);
const request = { routine: 'A participant thinks of a childhood memory.', category: 'memory' as const, songs: librarySongs([sampleShow]), locale: 'he' as const, provider: 'openai' as const };
const plan = { summary: 'Use a quiet bed.', clarification: null, choices: [], suggestions: [] };
type ResponseType = Awaited<ReturnType<typeof expoFetch>>;
const response = (body: unknown, status = 200) => ({ ok: status === 200, status, text: async () => JSON.stringify(body) }) as ResponseType;
beforeEach(() => { jest.clearAllMocks(); setCriticalSessionActive(false); keys.getItemAsync.mockResolvedValue('private-test-key'); });
afterEach(() => setCriticalSessionActive(false));
describe('lane 3: recommendation reply edge cases', () => {
  it.each([
    ['openai', { output: [null] }],
    ['anthropic', { content: [null] }],
  ] as const)('reports a null %s reply item as an invalid recommendation', async (provider, body) => {
    fetchMock.mockResolvedValue(response(body));
    await expect(recommendMusic({ ...request, provider })).rejects.toThrow('MUSIC_AI_INVALID');
  });
});
