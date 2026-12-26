import { between, source } from '../support/swift-policy'

/** Read only: neither phone's screen is drawn here. */
it('shows the audience nothing at all during a song without a picture, never a symbol from the phone', () => {
  const android = source('modules/show-visual/android/src/main/java/app/showcontrol/visual/ShowVisualModule.kt')
  const iphone = source('modules/show-visual/ios/ShowVisualModule.swift')
  // Both ask for the neutral screen when the song has no video, picture or cover and the show has no default picture.
  expect(between(android, 'private fun showCue(', 'private fun localFile(')).toContain('if (uri == null) { presentation?.fallback(); return }')
  expect(between(iphone, 'private func show(', 'private func localURL(')).toContain('else { canvas?.showFallback() }')
  expect(between(android, 'fun fallback()', 'fun testPattern(').trim()).toBe('fun fallback() { blackout() }')
  expect(between(iphone, 'func showFallback()', 'func testPattern(').trim()).toBe('func showFallback() { blackout() }')
  expect(android).not.toContain('android.R.drawable'); expect(iphone).not.toContain('UIImage(systemName:')
})
