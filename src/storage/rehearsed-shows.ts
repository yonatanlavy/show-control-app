import { File, Paths } from 'expo-file-system'
import type { Show } from '../domain'

/**
 * The performer's own answer to "Have you rehearsed this show on this phone?".
 * It is a note on this phone about what was rehearsed: it is not part of a show,
 * a revision or a library backup, and it is never evidence that anything works.
 */
export interface RehearsalStorage { read(): string | null; write(value: string): void }
interface Answer { readonly show: string; readonly heard: string; readonly at: number }

const MAX_ANSWERS = 200
const file = () => new File(Paths.document, 'show-control-rehearsed.json')
const pendingFile = () => new File(Paths.document, 'show-control-rehearsed.json.tmp')
// Moving the new answers over the old ones first removes the old file. If the phone stops there, the new file is complete.
const fileStorage: RehearsalStorage = {
  read: () => { const saved = file(); if (saved.exists) return saved.textSync(); const pending = pendingFile(); return pending.exists ? pending.textSync() : null },
  write: (value) => { const pending = pendingFile(); pending.write(value); pending.moveSync(file(), { overwrite: true }) },
}

/** A short, stable stand-in for a long description. It only decides whether to ask again. */
function digest(text: string): string {
  let a = 0xdeadbeef; let b = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) { const code = text.charCodeAt(index); a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return `${(b >>> 0).toString(16).padStart(8, '0')}${(a >>> 0).toString(16).padStart(8, '0')}`
}

/**
 * What a rehearsal actually heard: which audio, in which order, which part of it, and what starts by
 * itself. Names, notes, colors, artwork, volume, speed, delays and the length of fades can change without
 * asking again.
 */
export function rehearsedContent(show: Show, setId: string): string | null {
  const set = show.sets.find((candidate) => candidate.id === setId)
  if (!set) return null
  const heard = (id: string) => {
    const cue = show.cues[id]
    if (!cue) return null
    if (cue.type !== 'audio') { const { name: _name, notes: _notes, tags: _tags, colorToken: _color, ...rest } = cue; return rest }
    return [show.media[cue.mediaAssetId]?.checksumSha256 ?? null, cue.trimInMs, cue.trimOutMs ?? null, cue.endBehavior, cue.autoPlay ?? false, cue.crossfadeEnabled ?? false]
  }
  return digest(JSON.stringify([set.transportMode ?? 'legacyCueStack', set.cueOrder.map(heard), set.hitCueIds.map(heard)]))
}

/** Answers are kept in memory too, so a phone that cannot save still asks only once while the app is open. */
export function createRehearsalRecord(storage: RehearsalStorage = fileStorage, now: () => number = Date.now) {
  let answers: Map<string, Answer> | null = null
  const load = () => {
    if (answers) return answers
    answers = new Map()
    try {
      const raw = JSON.parse(storage.read() ?? 'null') as { version?: unknown; answers?: unknown } | null
      if (raw?.version === 1 && Array.isArray(raw.answers)) for (const answer of raw.answers as Partial<Answer>[]) {
        if (typeof answer?.show === 'string' && typeof answer.heard === 'string' && typeof answer.at === 'number') answers.set(answer.show, { show: answer.show, heard: answer.heard, at: answer.at })
      }
    } catch { /* An unreadable note means the question is asked again. */ }
    return answers
  }
  // JSON keeps two ids apart whatever characters they contain.
  const key = (show: Show, setId: string) => JSON.stringify([show.id, setId])
  return {
    isRehearsed(show: Show | null | undefined, setId: string | undefined): boolean {
      if (!show || !setId) return false
      const answer = load().get(key(show, setId))
      return answer !== undefined && answer.heard === rehearsedContent(show, setId)
    },
    setRehearsed(show: Show, setId: string, rehearsed: boolean): void {
      const all = load(); const heard = rehearsedContent(show, setId); const id = key(show, setId)
      all.delete(id)
      if (rehearsed && heard !== null) all.set(id, { show: id, heard, at: now() })
      const newest = [...all.values()].sort((left, right) => right.at - left.at).slice(0, MAX_ANSWERS)
      try { storage.write(JSON.stringify({ version: 1, answers: newest })) } catch { /* The answer still holds until the app closes. */ }
    },
  }
}
