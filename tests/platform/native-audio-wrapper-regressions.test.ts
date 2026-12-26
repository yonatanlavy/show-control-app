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

const wrapper = (native: object) => {
  let module!: typeof audio
  jest.isolateModules(() => { jest.doMock('expo', () => ({ requireOptionalNativeModule: () => native })); module = jest.requireActual<typeof import('../../modules/show-audio')>('../../modules/show-audio').default })
  return module
}
describe('levels changed while an audition is heard', () => {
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

describe('the wave of a song', () => {
  const song = (index: number) => `file:///songs/${index}.mp3`
  it('is read once, however often a rehearsal comes back to the song', async () => {
    const waveform = jest.fn(async (uri: string) => [uri.length / 100]); const module = wrapper({ waveform })
    const first = await module.waveform(song(1)); await module.waveform(song(2))
    expect(await Promise.all([module.waveform(song(1)), module.waveform(song(1)), module.waveform(song(2))])).toEqual([first, first, first])
    expect(waveform.mock.calls).toEqual([[song(1), 1024], [song(2), 1024]])
    await module.waveform(song(1), 64); expect(waveform).toHaveBeenCalledTimes(3)
  })
  it('is read again after a failure, and only the latest songs are kept', async () => {
    const waveform = jest.fn(async (_uri: string) => [0.5]).mockRejectedValueOnce(new Error('busy')); const module = wrapper({ waveform })
    await expect(module.waveform(song(0))).rejects.toThrow('busy'); await expect(module.waveform(song(0))).resolves.toEqual([0.5])
    for (let index = 1; index <= 40; index += 1) await module.waveform(song(index))
    expect(waveform).toHaveBeenCalledTimes(42); await module.waveform(song(40)); expect(waveform).toHaveBeenCalledTimes(42)
    await module.waveform(song(0)); expect(waveform).toHaveBeenCalledTimes(43)
  })
})
