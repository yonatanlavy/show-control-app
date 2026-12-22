const mockSeekPreview = jest.fn<Promise<void>, [number]>()
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({ seekPreview: (positionMs: number) => mockSeekPreview(positionMs) }) }))
let audio: typeof import('../../modules/show-audio').default

beforeEach(() => {
  mockSeekPreview.mockReset().mockResolvedValue(undefined)
  jest.isolateModules(() => { audio = jest.requireActual<typeof import('../../modules/show-audio')>('../../modules/show-audio').default })
})

it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('refuses an audition seek to %p instead of jumping to the start on Android', async (position) => {
  await expect(audio.seekPreview(position)).rejects.toThrow('non-finite')
  expect(mockSeekPreview).not.toHaveBeenCalled()
})

it('forwards a finite audition seek unchanged', async () => {
  await audio.seekPreview(12_345)
  expect(mockSeekPreview).toHaveBeenCalledWith(12_345)
})
