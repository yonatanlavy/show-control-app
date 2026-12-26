import { outputRoutes } from '../../src/audio'
import { between, source, table } from '../support/swift-policy'

const swift = source('modules/show-audio/ios/OutputRoute.swift')
const ios = source('modules/show-audio/ios/ShowAudioModule.swift')
const android = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/ShowAudioService.kt')

describe('the output that carries the sound', () => {
  it('uses the same names in the app, on iPhone and on Android', () => {
    const named = [...between(swift, 'enum OutputRoute', '}').matchAll(/case ([\w, ]+)/g)].flatMap(([, names]) => names!.split(', '))
    expect([...named].sort()).toEqual([...outputRoutes].sort())
    const kotlin = source('modules/show-audio/android/src/main/java/app/showcontrol/audio/OutputRoute.kt')
    for (const [, name] of kotlin.matchAll(/"(\w+)" to setOf/g)) expect(outputRoutes).toContain(name)
    for (const [, , route] of table('output-route.cases').map(([devices, route]) => ['', devices, route])) expect(route === '-' || outputRoutes.includes(route as typeof outputRoutes[number])).toBe(true)
  })
  it('names each iPhone output, and never calls the earpiece a speaker', () => {
    const cases = between(swift, 'switch port {', 'default:'); const other = /default: return \.(\w+)/.exec(swift)?.[1]
    const ports = Object.fromEntries([...cases.matchAll(/case (.+): return \.(\w+)/g)].flatMap(([, names, route]) => names!.split(', ').map((name) => [name.slice(1), route])))
    expect(ports).toEqual({ builtInSpeaker: 'speaker', headphones: 'wired', lineOut: 'wired', usbAudio: 'usb', bluetoothA2DP: 'bluetooth', bluetoothLE: 'bluetooth', bluetoothHFP: 'bluetooth', HDMI: 'hdmi', displayPort: 'hdmi', airPlay: 'airplay' })
    expect(other).toBe('other')
  })
  it('is observed at preparation and whenever it changes', () => {
    expect(between(ios, 'private func prepareInternal(', 'private func dispatchInternal(')).toMatch(/currentOutput = outputRoute\(ports:[\s\S]*preparingSnapshot = false[\s\S]*emitRunState\(\)/)
    const change = between(ios, 'private func handleRouteChange(', 'private func observeOutput(')
    // Registered before the first early return, so it runs on every path.
    expect(change.indexOf('defer { commandQueue.async { self.observeOutput(output) } }')).toBeGreaterThan(0)
    expect(change.indexOf('defer {')).toBeLessThan(change.indexOf('guard mustStop'))
    expect(between(android, 'internal fun prepareSnapshot(', 'internal fun dispatchCommand(')).toMatch(/observeOutputRoute\(\)\s+preparingSnapshot = false/)
    expect(between(android, 'private fun routeChanged(', 'private fun routeDescription(')).toContain('observeOutputRoute()')
    expect(android).toContain('if (observeOutputRoute()) { dropStandby(); dropHits(); emitRunState() }')
    // An unknown output is left out, never reported as a name.
    expect(ios).toContain('if let currentOutput { state["outputRoute"] = currentOutput.rawValue }')
    expect(android).toContain('listOfNotNull(outputRoute?.let { "outputRoute" to it })')
  })
})
