import { readFileSync } from 'node:fs'

// The iPhone app is compiled on a Mac only. These are the mistakes that stopped its first real build.
const read = (path: string) => readFileSync(path, 'utf8')

describe('the iPhone build', () => {
  it('knows both folders in which the speech engine is described', () => {
    const folders = read('modules/show-voice/ios/ShowVoice.podspec').match(/'HEADER_SEARCH_PATHS' => '([^']*)'/)?.[1]
    expect(folders).toContain('vendor/whisper.cpp/include"')
    expect(folders).toContain('vendor/whisper.cpp/ggml/include"')
  })
  it('names the store transaction in full, since SwiftUI has one of the same name', () => {
    expect(read('modules/show-commerce/ios/ShowCommerceModule.swift')).not.toMatch(/(?<![\w.])Transaction[\]).]/)
  })
  it('refuses a promise with a code and a sentence, which is all that Expo takes', () => {
    for (const name of ['audio/ios/ShowAudio', 'controller/ios/ShowController', 'voice/ios/ShowVoice']) {
      expect(read(`modules/show-${name}Module.swift`)).not.toMatch(/\.reject\("[^"]*", (?:"[^"]*"|[\w.]+), /)
    }
  })
})
