const mockOptional = jest.fn()
jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockOptional() }))

function load() {
  let entry!: typeof import('../../modules/show-controller').default
  jest.isolateModules(() => { entry = jest.requireActual<typeof import('../../modules/show-controller')>('../../modules/show-controller').default })
  return entry
}
beforeEach(() => mockOptional.mockReset())

it('contains a native controller registration failure at import instead of crashing the app', async () => {
  mockOptional.mockImplementationOnce(() => { throw new Error('Native registration failure') })
  const entry = load()
  expect(entry.isAvailable()).toBe(false)
  await expect(entry.probeAvailability()).resolves.toMatchObject({ nativeModuleAvailable: false })
  expect(() => entry.start()).toThrow('ShowController is unavailable')
})
