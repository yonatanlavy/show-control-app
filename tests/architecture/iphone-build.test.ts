import { readFileSync } from 'node:fs'

// The iPhone app is compiled on a Mac only. These are the mistakes that stopped its first real build.
const read = (path: string) => readFileSync(path, 'utf8')

describe('the iPhone build', () => {
  it('knows both folders in which the speech engine is described', () => {
    const folders = read('modules/show-voice/ios/ShowVoice.podspec').match(/'HEADER_SEARCH_PATHS' => '([^']*)'/)?.[1]
    expect(folders).toContain('vendor/whisper.cpp/include"')
    expect(folders).toContain('vendor/whisper.cpp/ggml/include"')
  })
  it('takes the finished speech engine from beside the podspec, the only place that is linked', () => {
    const inPod = read('modules/show-voice/ios/ShowVoice.podspec').match(/vendored_frameworks = '([^']*)'/)?.[1]
    expect(inPod).toBe('Vendor/whisper.xcframework')
    expect(read('scripts/prepare-whisper.mjs')).toContain("'modules/show-voice/ios/" + inPod + "'")
  })
  it('names the store transaction in full, since SwiftUI has one of the same name', () => {
    expect(read('modules/show-commerce/ios/ShowCommerceModule.swift')).not.toMatch(/(?<![\w.])Transaction[\]).]/)
  })
  it('refuses a promise with a code and a sentence, which is all that Expo takes', () => {
    for (const name of ['audio/ios/ShowAudio', 'controller/ios/ShowController', 'voice/ios/ShowVoice']) {
      expect(read(`modules/show-${name}Module.swift`)).not.toMatch(/\.reject\("[^"]*", (?:"[^"]*"|[\w.]+), /)
    }
  })
  it('starts the search for a remote by the name that Swift gives it', () => {
    expect(read('modules/show-controller/ios/ShowControllerFlicBridge.h')).toContain('- (void)scanWithStatus:(SCFlicScanStatusHandler)status completion:')
    expect(read('modules/show-controller/ios/ShowControllerModule.swift')).toContain('self.flic.scan(status: ')
  })
})
