/** GO's real handlers, on React Native's real Fabric renderer: only the native side (nodes and raw touches) is a stub. */
import { fabricStub } from '../../../tests/support/fabric-stub'
import { act, createElement } from 'react'
import { useTouchDown } from '../touch-down'
import { useSettled } from '../stage-keys'

jest.mock('react-native/Libraries/ReactPrivate/ReactNativePrivateInitializeCore', () => ({}))
jest.unmock('react-native/Libraries/Renderer/shims/ReactFabric')
jest.mock('react-native/src/private/webapis/dom/nodes/specs/NativeDOM', () => ({ __esModule: true, default: { linkRootNode: () => null, measure: () => undefined } }))
const log: string[] = []
const usePressability: (config: object) => object = jest.requireActual('react-native/Libraries/Pressability/usePressability').default
const { register } = jest.requireActual('react-native/Libraries/Renderer/shims/ReactNativeViewConfigRegistry')
const phased = (name: string) => ({ phasedRegistrationNames: { bubbled: `on${name}`, captured: `on${name}Capture` } })
register('StageKeyView', () => ({ uiViewClassName: 'StageKeyView', validAttributes: {}, directEventTypes: {}, bubblingEventTypes: { topTouchStart: phased('TouchStart'), topTouchMove: phased('TouchMove'), topTouchEnd: phased('TouchEnd'), topTouchCancel: phased('TouchCancel') } }))
const fabric = jest.requireActual('react-native/Libraries/Renderer/implementations/ReactFabric-dev')

const go = jest.fn(() => { log.push('GO') })
/** Exactly what Button spreads on Pressable, and what Pressable gives its View. */
function Key() {
  const settled = useSettled('go'); const press = useTouchDown(go, () => { if (!settled()) return false; go(); return true }) as Record<string, (event: never) => void>
  const handlers = usePressability({ onPress: press.onPress, onPressIn: press.onPressIn, delayPressIn: 0 })
  return createElement('StageKeyView', { ...handlers, onTouchStart: (event: never) => { log.push('onTouchStart'); press.onTouchStart!(event) }, onTouchEnd: (event: never) => { log.push('onTouchEnd'); press.onTouchEnd!(event) }, onTouchCancel: press.onTouchCancel } as object)
}
const touch = (id: number) => ({ identifier: id, pageX: 200, pageY: 600, locationX: 5, locationY: 5, target: 1, timestamp: performance.now() })
const event = (id: number, down: boolean) => ({ ...touch(id), touches: down ? [touch(id)] : [], changedTouches: [touch(id)] })

it('one finger on GO is one GO on React Native’s own renderer', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  await act(async () => { fabric.render(createElement(Key), 11, () => undefined, true) })
  const target = fabricStub.handles.at(-1); await new Promise((resolve) => { setTimeout(resolve, 550) })
  await act(async () => { fabricStub.raw(target, 'topTouchStart', event(0, true)) }); const landed = go.mock.calls.length
  await act(async () => { fabricStub.raw(target, 'topTouchEnd', event(0, false)) }); await new Promise((resolve) => { setTimeout(resolve, 50) })
  expect([landed, go.mock.calls.length]).toEqual([1, 1])
})
it('the half-second settle time really keeps a double tap from starting the show', async () => {
  go.mockClear(); log.length = 0
  await act(async () => { fabric.render(createElement(Key, { key: 'fresh' }), 21, () => undefined, true) })
  const target = fabricStub.handles.at(-1); await new Promise((resolve) => { setTimeout(resolve, 100) })
  await act(async () => { fabricStub.raw(target, 'topTouchStart', event(0, true)) }); await act(async () => { fabricStub.raw(target, 'topTouchEnd', event(0, false)) })
  expect(go).not.toHaveBeenCalled()
})
