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

describe('levels changed while an audition is heard', () => {
  const wrapper = (native: object) => {
    let module!: typeof audio
    jest.isolateModules(() => { jest.doMock('expo', () => ({ requireOptionalNativeModule: () => native })); module = jest.requireActual<typeof import('../../modules/show-audio')>('../../modules/show-audio').default })
    return module
  }
  it('reach the audition as loudness and speed, and say whether anything changed', async () => {
    const setPreviewLevels = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false); const module = wrapper({ setPreviewLevels })
    await expect(module.setPreviewLevels({ gainDb: -6, playbackRate: 1.25 })).resolves.toBe(true)
    await expect(module.setPreviewLevels({ gainDb: 0, playbackRate: 1 })).resolves.toBe(false)
    expect(setPreviewLevels.mock.calls).toEqual([[-6, 1.25], [0, 1]])
  })
  it('do nothing on a build that predates them', async () => {
    await expect(wrapper({}).setPreviewLevels({ gainDb: -6, playbackRate: 1 })).resolves.toBe(false)
  })
  it.each([[Number.NaN, 1], [0, Number.POSITIVE_INFINITY]])('refuse %p dB at %p instead of sending them to the phone', async (gainDb, playbackRate) => {
    const setPreviewLevels = jest.fn()
    await expect(wrapper({ setPreviewLevels }).setPreviewLevels({ gainDb, playbackRate })).rejects.toThrow('non-finite'); expect(setPreviewLevels).not.toHaveBeenCalled()
  })
})
