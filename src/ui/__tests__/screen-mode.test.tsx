import { renderHook } from '@testing-library/react-native'
import { createScreenMode, type ScreenModeStorage } from '../../storage/screen-mode'
import { useScreenMode } from '../simple-mode'

function memory(initial: string | null = null) { let value = initial; let writes = 0; const storage: ScreenModeStorage = { read: () => value, write: (next) => { value = next; writes += 1 } }; return { storage, value: () => value, writes: () => writes } }
const mount = (storage: ScreenModeStorage, props: { saved: boolean | null; live: boolean }) => { const create = () => createScreenMode(storage); return renderHook(({ saved, live }: { saved: boolean | null; live: boolean }) => useScreenMode(saved, live, create), { initialProps: props }) }

it('draws the simple stage until something says otherwise, and follows the setting between shows', () => {
  const { storage } = memory(); const hook = mount(storage, { saved: null, live: false }); expect(hook.result.current).toBe(true)
  hook.rerender({ saved: false, live: false }); expect(hook.result.current).toBe(false); hook.rerender({ saved: true, live: false }); expect(hook.result.current).toBe(true)
})
it('never moves a key during a show: the stage it began with stays until it ends', () => {
  const { storage } = memory(); const hook = mount(storage, { saved: true, live: true }); hook.rerender({ saved: false, live: true }); expect(hook.result.current).toBe(true)
  hook.rerender({ saved: false, live: false }); expect(hook.result.current).toBe(false)
})
it('comes back to the full stage at once when the app was closed in the middle of a full show', () => {
  const kept = memory(); mount(kept.storage, { saved: false, live: false }).unmount(); expect(kept.value()).toBe('{"simple":false}')
  // The library is not open yet, and the show already runs.
  const again = mount(kept.storage, { saved: null, live: true }); expect(again.result.current).toBe(false); again.rerender({ saved: false, live: true }); expect(again.result.current).toBe(false)
})
it('writes its note only when the answer changed, and goes on without it when the phone refuses the file', () => {
  const kept = memory(); const hook = mount(kept.storage, { saved: true, live: false }); hook.rerender({ saved: true, live: true }); expect(kept.writes()).toBe(0); hook.rerender({ saved: false, live: false }); expect(kept.writes()).toBe(1)
  const refused = createScreenMode({ read: () => { throw new Error('unreadable') }, write: () => { throw new Error('full') } }); expect(refused.read()).toBe(true); expect(() => refused.write(false)).not.toThrow(); expect(refused.read()).toBe(false)
  expect(createScreenMode(memory('not json').storage).read()).toBe(true)
})
