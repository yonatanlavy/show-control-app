import { AndroidConfig, type ConfigPlugin } from 'expo/config-plugins'
import config from '../../app.config'

type Manifest = AndroidConfig.Manifest.AndroidManifest
const plugin = (name: string) => jest.requireActual<ConfigPlugin & { keepStageThroughRemotes?: (manifest: Manifest) => Manifest }>(`../../plugins/${name}`)

/** The screen as Expo writes it, and then as this app's own build steps leave it. */
function builtActivity() {
  const activity = { $: { 'android:name': '.MainActivity', 'android:configChanges': 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize' } }
  let manifest = { manifest: { $: { 'xmlns:android': '' }, application: [{ $: { 'android:name': '.MainApplication' }, activity: [activity, { $: { 'android:name': '.Other' } }] }] } } as unknown as Manifest
  for (const step of config.plugins ?? []) {
    const name = Array.isArray(step) ? step[0] : step
    if (typeof name !== 'string' || !name.startsWith('./plugins/')) continue
    manifest = plugin(name.slice('./plugins/'.length)).keepStageThroughRemotes?.(manifest) ?? manifest
  }
  return manifest.manifest.application?.[0]?.activity?.map((value) => value.$)
}

describe('the stage on Android', () => {
  it('stays open when a pedal, remote or keyboard with arrow keys connects or drops', () => {
    const [main, other] = builtActivity() ?? []
    expect(main?.['android:configChanges']?.split('|')).toEqual(['keyboard', 'keyboardHidden', 'orientation', 'screenSize', 'screenLayout', 'uiMode', 'smallestScreenSize', 'navigation'])
    expect(other).toEqual({ 'android:name': '.Other' })
  })
})
