import { interruptionHint } from '../feedback'

describe('what the stage says after the sound stopped by itself', () => {
  it('names the lost output or the playback problem before anyone has tried to get ready', () => {
    expect(interruptionHint('ROUTE_CHANGE')).toBe('run.routeWarning')
    expect(interruptionHint('PLAYBACK_FAULT: DECODE_FAILED: The song could not be read.')).toBe('run.playbackWarning')
    expect(interruptionHint('PLAYBACK_FAULT: phone_call')).toBe('interrupt.waiting')
  })
  it('says that getting ready failed only after it did', () => {
    expect(interruptionHint('PREPARE_FAILED: The song could not be read.')).toBe('interrupt.failed')
    expect(interruptionHint('AUDIO_INTERRUPTED: A call is active.')).toBe('interrupt.waiting')
  })
})
