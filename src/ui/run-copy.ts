import { useMemo } from 'react'
import { markAt, transitionBetween } from '../domain'
import { useI18n } from '../i18n'
import { numberedFiles, songTitle } from '../library/names'
import { songOutlook, type ShowSessionState } from '../runtime'
import { playbackReadout } from '../runtime/playback-readout'
import { hasOnlyIndependentVoices } from '../runtime/show-session'
import { getReadyLabel, goContinuesAt } from './resume-place'
import { listClock } from './timing'

/** The number performers see beside a song in every list. */
export const songNumber = (order: readonly string[], cueId: string) => String(order.indexOf(cueId) + 1).padStart(2, '0')

/** Short stage sentences: where Back goes, what the song's end does, and what the next GO does. */
export function useRunCopy(session: ShowSessionState) {
  const { t, locale } = useI18n()
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }), [locale])
  const { snapshot } = session
  const order = snapshot?.cueOrder ?? []
  const number = (cueId: string) => songNumber(order, cueId)
  const duration = (milliseconds: number) => seconds.format(milliseconds / 1000)
  const nameOf = (cueId: string) => snapshot?.cues[cueId]?.name ?? cueId
  const numbered = useMemo(() => numberedFiles((snapshot?.cueOrder ?? []).map((id) => snapshot?.cues[id]?.name)), [snapshot])
  /** A song without the number that its file carries, for a place that already shows its number. */
  const bareTitle = (cueId: string) => { const index = order.indexOf(cueId); return index < 0 ? nameOf(cueId) : songTitle(nameOf(cueId), index + 1, numbered) }
  /** Number and name, so "Back to 05" and the song on GO speak the same language. */
  const titleOf = (cueId: string) => order.includes(cueId) ? `${number(cueId)} ${bareTitle(cueId)}` : nameOf(cueId)

  const oms = snapshot?.transportMode === 'oms'
  const target = session.backTarget ?? null
  const place = target?.positionMs ?? null
  const targetCue = target ? snapshot?.cues[target.cueId] : undefined
  // A song cut in its first second has no place worth reading.
  const heardMs = place === null ? 0 : place / (targetCue?.type === 'audio' ? targetCue.playbackRate ?? 1 : 1)
  const clock = heardMs < 1000 ? null : listClock(heardMs)
  // Already on this song: Back only takes it to its beginning.
  const sameSong = target !== null && clock === null && target.cueId === (session.currentCueId || session.selectedCueId)
  const backLabel = target ? t('live.backTo', { number: number(target.cueId) }) : t('command.PREVIOUS')
  const back = {
    label: backLabel, sameSong, clock, restart: target ? t('simple.restart', { number: number(target.cueId) }) : backLabel,
    /** Where in that song, on its own line, so neither the number nor the clock is ever cut short. */
    detail: target ? clock ?? listClock(0) : undefined,
    accessibilityLabel: target ? [sameSong ? t('live.fromTop', { number: number(target.cueId) }) : backLabel, ...(clock ? [clock] : []), nameOf(target.cueId)].join(' · ') : backLabel,
    hint: target ? t('live.backHint', { name: nameOf(target.cueId) }) : undefined,
    // A playlist from before contextual transport has no undo; its plain Previous still works.
    available: ['ready', 'running', 'paused', 'fading', 'stopped'].includes(session.phase) && !session.pendingCommandIds.length &&
      (oms ? target !== null : snapshot?.schemaVersion === 2 && session.currentCueIndex > 0),
  }

  /** What one more GO does to the song that is playing now. */
  const nextHint = (() => {
    const current = snapshot?.cues[session.currentCueId]
    if (!oms || current?.type !== 'audio') return t('use.run.advance')
    const from = number(session.currentCueId)
    if (!session.nextCueId) return t('live.goEnds', { current: from, seconds: duration(current.fadeOutMs) })
    const next = number(session.nextCueId)
    const transition = transitionBetween(snapshot!.cues, session.currentCueId, session.nextCueId)
    if (transition?.kind === 'crossfade') return t('live.goCrossfades', { current: from, next, seconds: duration(transition.ms) })
    return current.fadeOutMs > 0 ? t('live.goFades', { current: from, next, seconds: duration(current.fadeOutMs) }) : t('live.goCuts', { current: from, next })
  })()

  /** After Fade out all the next song waits, and Back still knows where the faded one was cut. */
  const faded = oms && ['ready', 'stopped'].includes(session.phase) && place !== null && target !== null && session.selectedCueId !== '' && target.cueId !== session.selectedCueId ? target.cueId : ''
  const endedHint = !session.selectedCueId ? null : session.endedCueId ? t('live.ended', { number: number(session.selectedCueId) }) : faded ? t('stage.faded', { number: number(faded), next: number(session.selectedCueId) }) : null
  /**
   * The words on the GO key: what one press does now, then the song it does it to.
   * After a call the same key first makes the run ready, silently. GO stays a second, separate press.
   */
  const goLabel = ({ target, finished, resumable, counting, song }: { target: string; finished: boolean; resumable: boolean; counting: boolean; song: (cueId: string) => string }) => {
    if (resumable) return getReadyLabel(session, t('interrupt.getReady'))
    if (finished) return t('common.complete')
    const named = (word: string) => target ? `${word} · ${song(target)}` : word
    const { phase } = session; const waitSeconds = Math.ceil(session.countdownRemainingMs / 1000); const continuesAt = goContinuesAt(session, target)
    // Fade out all is still at work. The key says so, and which song waits for the next GO.
    if (phase === 'fading' && session.fadingCueId) return named(t('stage.fadingOut', { number: number(session.fadingCueId) }))
    // GO's own fade: the song on stage goes out, and the next one starts right after.
    if (phase === 'fading' && oms && session.currentCueId && waitSeconds <= 0 && (session.mainSequenceVoiceCount ?? 0) > 0) return named(t('stage.fadingOut', { number: number(session.currentCueId) }))
    if (continuesAt) return `${t('run.go')} · ${continuesAt} · ${song(target)}`
    if (phase === 'paused') {
      const waiting = waitSeconds > 0 ? t('use.run.pausedDelay', { seconds: waitSeconds }) : session.activeVoiceCount === 0 && session.hasPendingActions === true ? t('run.scheduledActions') : hasOnlyIndependentVoices(session) ? t('run.hits') : ''
      return waiting ? `${t('run.resume')} · ${waiting}` : named(t('run.resume'))
    }
    if (counting && waitSeconds > 0) return t('run.countdown', { seconds: waitSeconds })
    // On the last song GO fades it out and ends the show; a bare NEXT would not say so.
    if (phase === 'running' && oms && !session.nextCueId && session.currentCueId) return `${t('live.endShow')} · ${t('live.fadesOut', { name: song(session.currentCueId) })}`
    return named(t(phase === 'running' ? 'run.next' : 'run.go'))
  }
  return { back, nextHint, endedHint, number, duration, titleOf, bareTitle, goLabel }
}

/** What the end of this song does. It counts down while the song plays, so only the line that shows it reads this. */
/** Which of the songs inside a combined one is on now, as "2 of 3 · name". Null for every other song. */
export function useInsideLine(run: ShowSessionState): string | null {
  const { t, locale } = useI18n(); const cue = run.snapshot?.cues[run.currentCueId || run.selectedCueId]; const marks = cue ? run.snapshot?.mixParts?.[cue.id] : undefined
  const { positionMs } = playbackReadout(run)
  if (cue?.type !== 'audio' || !marks || marks.length < 2 || positionMs === null) return null
  const at = markAt(marks, cue.trimInMs + positionMs); const figures = new Intl.NumberFormat(locale)
  return t('mix.now', { number: figures.format(at + 1), count: figures.format(marks.length), name: songTitle(marks[at]!.name, 0, numberedFiles(marks.map((mark) => mark.name))) })
}

export function useOutlookLine(run: ShowSessionState): { text: string; automatic: boolean; loops: boolean } {
  const { t } = useI18n(); const outlook = songOutlook(run)
  if (!outlook) return { text: '', automatic: false, loops: false }
  if (outlook.kind !== 'crossfades' && outlook.kind !== 'follows') return { text: t(outlook.kind === 'waits' ? 'live.endWaits' : outlook.kind === 'loops' ? 'live.endLoops' : 'live.endLast'), automatic: false, loops: outlook.kind === 'loops' }
  const number = songNumber(run.snapshot?.cueOrder ?? [], outlook.nextCueId); const fades = outlook.kind === 'crossfades'
  // The next song starts by itself, so the line that says so is worth the accent.
  return { automatic: true, loops: false, text: outlook.inMs === null ? t(fades ? 'live.endCrossfade' : 'live.endFollow', { number })
    : t(fades ? 'live.endCrossfadeIn' : 'live.endFollowIn', { number, time: listClock(Math.ceil(outlook.inMs / 1000) * 1000) }) }
}
