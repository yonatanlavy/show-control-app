import { fetch as expoFetch } from 'expo/fetch'
import * as SecureStore from 'expo-secure-store'
import { AiAssistant } from '../../ai'
import { sampleShow } from '../../domain'
import { messages } from '../../i18n'
import { operationErrorKey } from '../feedback'

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }))
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' }))

describe('what the smart editing page says when a request fails', () => {
  it('names the reason: no key yet, a refused key, a used-up quota or no internet', async () => {
    const said = async () => messages.en[operationErrorKey(await AiAssistant.execute({ show: sampleShow, setId: 'set-main', prompt: 'Louder opener', locale: 'en' }).then(() => 'answered', (error: Error) => error.message))]
    const answer = (status: number) => jest.mocked(expoFetch).mockResolvedValueOnce({ ok: false, status } as never)
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null)
    expect(await said()).toBe('Add a valid key for your selected AI provider in Settings.')
    jest.mocked(SecureStore.getItemAsync).mockResolvedValue('key')
    answer(401); expect(await said()).toBe(messages.en['error.musicKey'])
    answer(429); expect(await said()).toBe(messages.en['error.musicQuota'])
    jest.mocked(expoFetch).mockRejectedValueOnce(new Error('Network request failed'))
    expect(await said()).toBe(messages.en['error.musicOffline'])
  })
})
