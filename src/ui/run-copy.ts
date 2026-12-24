import { useMemo } from 'react'
import { transitionBetween } from '../domain'
import { useI18n } from '../i18n'
import { songOutlook, type ShowSessionState } from '../runtime'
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

  const oms = snapshot?.transportMode === 'oms'
  const target = session.backTarget ?? null
  const place = target?.positionMs ?? null
  const targetCue = target ? snapshot?.cues[target.cueId] : undefined
  // A song cut in its first second has no place worth reading.
  const heardMs = place === null ? 0 : place / (targetCue?.type === 'audio' ? targetCue.playbackRate ?? 1 : 1)
  const clock = heardMs < 1000 ? null : listClock(heardMs)
  // Already on this song: Back only takes it to its beginning.
  const sameSong = target !== null && clock === null && target.cueId === (session.currentCueId || session.selectedCueId)
  const backLabel = !target ? t('command.PREVIOUS') : t(sameSong ? 'live.fromTop' : 'live.backTo', { number: number(target.cueId) })
  const back = {
    label: backLabel,
    /** The place that is kept, on its own line so the clock is never cut short. */
    detail: clock ?? undefined,
    accessibilityLabel: target ? [backLabel, ...(clock ? [clock] : []), nameOf(target.cueId)].join(' · ') : backLabel,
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

  const endedHint = session.endedCueId && session.selectedCueId ? t('live.ended', { number: number(session.selectedCueId) }) : null
  return { back, nextHint, endedHint, number, duration }
}

/** What the end of this song does. It counts down while the song plays, so only the line that shows it reads this. */
export function useOutlookLine(run: ShowSessionState): { text: string; automatic: boolean } {
  const { t } = useI18n(); const outlook = songOutlook(run)
  if (!outlook) return { text: '', automatic: false }
  if (outlook.kind !== 'crossfades' && outlook.kind !== 'follows') return { text: t(outlook.kind === 'waits' ? 'live.endWaits' : outlook.kind === 'loops' ? 'live.endLoops' : 'live.endLast'), automatic: false }
  const number = songNumber(run.snapshot?.cueOrder ?? [], outlook.nextCueId); const fades = outlook.kind === 'crossfades'
  // The next song starts by itself, so the line that says so is worth the accent.
  return { automatic: true, text: outlook.inMs === null ? t(fades ? 'live.endCrossfade' : 'live.endFollow', { number })
    : t(fades ? 'live.endCrossfadeIn' : 'live.endFollowIn', { number, time: listClock(Math.ceil(outlook.inMs / 1000) * 1000) }) }
}
