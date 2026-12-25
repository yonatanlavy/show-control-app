import { Directory, File, Paths } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';
import ShowAudio from '../../modules/show-audio';
import { VoiceNative, type VoiceStatus } from '../../modules/show-voice';
import { isCriticalSessionActive } from '../runtime/critical-session-gate';
import type { AppLocale, RunSnapshot } from '../domain';
export type { VoiceStatus } from '../../modules/show-voice';
const MODEL_SHA = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe';
const MODEL_BYTES = 147951465;
const MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin';
let modelDownloadInProgress = false;
// A stream that stops delivering bytes would otherwise keep setup busy forever.
const MODEL_STALL_TIMEOUT_MS = 60_000;
/** The app shows a failure with Retry unless it carries this name. Pressing Cancel, or leaving the page, is not a failure. */
const cancelledDownload = () => new DOMException('Speech model download cancelled', 'AbortError');
/** Hotel and venue networks answer with a login page, or not at all. The name makes the app ask to check the internet. */
const failedDownload = (detail: string) => new Error(`DOWNLOAD_FAILED: Offline speech model download failed. ${detail}`);
// Cancel must not wait for the stall deadline while a read is outstanding.
function readBeforeStall<T>(read: Promise<T>, signal?: AbortSignal): Promise<T> {
  let deadline: ReturnType<typeof setTimeout> | undefined; let abort: (() => void) | undefined;
  return Promise.race([read.catch((error: unknown) => { throw failedDownload(error instanceof Error ? error.message : String(error)); }), new Promise<never>((_resolve, reject) => {
    deadline = setTimeout(() => reject(failedDownload('No data arrived for a minute.')), MODEL_STALL_TIMEOUT_MS);
    abort = () => reject(cancelledDownload());
    signal?.addEventListener('abort', abort); if (signal?.aborted) abort();
  })]).finally(() => { clearTimeout(deadline); if (abort) signal?.removeEventListener('abort', abort); });
}
function modelFile(): File { return new File(Paths.document, 'speech-models', 'ggml-base.bin'); }
function stagedFile(): File { return new File(Paths.document, 'speech-models', 'base.download'); }
/** Closing the app during the download leaves up to 148 MB that nothing would ever read or show. */
function dropAbandonedDownload(): void {
  if (modelDownloadInProgress) return;
  try { const staged = stagedFile(); if (staged.exists) staged.delete(); } catch { /* The next download replaces it. */ }
}
function setupStatus(status: VoiceStatus): VoiceStatus {
  // Native modelReady describes an in-memory recognizer, which is unloaded
  // while calibrating or disarmed. Setup needs the downloaded file instead.
  let modelReady = false;
  try { const file = modelFile(); modelReady = file.exists && file.size === MODEL_BYTES; } catch { /* Missing/unreadable setup is unavailable. */ }
  return { ...status, modelReady };
}
function variantsOf(phrase: string): readonly string[] {
  const canonical = phrase.normalize('NFKC').toLocaleLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\s+/g, ' ').trim();
  // Accents and vowel points can go. The marks of が and й cannot: without them it is another letter, and another word.
  const folded = canonical.normalize('NFD').replace(/([\u3099\u309a]|и\u0306)|\p{M}/gu, '$1').normalize('NFC');
  // Suggestions require explicit selection; they never broaden an armed rule implicitly.
  const alternatives: readonly (readonly [string, string])[] = [
    ['thank you', 'thankyou'], ['all right', 'alright'], ['okay', 'ok'], ['four', '4'], ['two', '2'],
    ['מוזיקה', 'מוסיקה'], ['יאללה', 'יאלה'], ['בסדר', 'ב סדר'], ['اوكي', 'أوكي'],
    ['d accord', 'daccord'], ['va bene', 'vabene'], ['поехали', 'по ехали'], ['オーケー', 'ok'],
  ];
  // Spaced scripts match whole words ("ok" is not inside "look"); CJK text has no spaces.
  const padded = ` ${canonical} `; const cjk = (term: string) => /[\u3040-\u30ff\u3400-\u9fff]/.test(term);
  const has = (term: string) => cjk(term) ? canonical.includes(term) : padded.includes(` ${term} `);
  const swap = (from: string, to: string) => cjk(from) ? canonical.replace(from, to) : padded.replace(` ${from} `, ` ${to} `).trim();
  const variants = alternatives.flatMap(([left, right]) => has(left) ? [swap(left, right)] : has(right) ? [swap(right, left)] : []);
  return [canonical, folded, ...variants].filter((text) => text && text !== phrase);
}
export function resolveVoiceDirector() {
  return {
    getStatus: async (): Promise<VoiceStatus> => { dropAbandonedDownload(); return setupStatus(await VoiceNative.getStatus()); },
    subscribe: (listener: (status: VoiceStatus) => void) => VoiceNative.subscribe((status) => listener(setupStatus(status))),
    calibrate: async (): Promise<VoiceStatus> => {
      if (isCriticalSessionActive()) throw new Error('editor.previewSafety');
      return setupStatus(await VoiceNative.calibrate());
    },
    disarm: async (): Promise<VoiceStatus> => setupStatus(await VoiceNative.disarm()),
    async arm(snapshot: RunSnapshot, locale: AppLocale): Promise<VoiceStatus> {
      const file = modelFile();
      if (!file.exists || file.size !== MODEL_BYTES || await ShowAudio.sha256File(file.uri) !== MODEL_SHA) throw new Error('Download the verified offline speech model before arming');
      return setupStatus(await VoiceNative.arm(snapshot, locale, file.uri));
    },
    async downloadModel(signal?: AbortSignal, onProgress?: (percent: number) => void): Promise<void> {
      if (isCriticalSessionActive()) throw new Error('Speech model downloads are unavailable while a show is armed');
      if (modelDownloadInProgress) throw new Error('Speech model setup is already running');
      modelDownloadInProgress = true;
      try {
      const directory = new Directory(Paths.document, 'speech-models'); directory.create({ intermediates: true, idempotent: true });
      const staged = stagedFile();
      if (staged.exists) staged.delete(); staged.create();
      const handle = staged.open(); let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      // A server that accepts the connection but never answers is a stall too.
      const transfer = new AbortController(); const forward = () => transfer.abort();
      signal?.addEventListener('abort', forward); if (signal?.aborted) forward();
      try {
        const response = await readBeforeStall(expoFetch(MODEL_URL, { signal: transfer.signal }), signal);
        if (!response.ok || !response.body) throw failedDownload('The source refused.');
        reader = response.body.getReader(); let received = 0;
        while (true) {
          if (signal?.aborted || isCriticalSessionActive()) throw cancelledDownload();
          const chunk = await readBeforeStall(reader.read(), signal); if (chunk.done) break;
          received += chunk.value.length; if (received > MODEL_BYTES) throw failedDownload('Too much data.');
          handle.writeBytes(chunk.value);
          try { onProgress?.(Math.floor(received * 100 / MODEL_BYTES)); } catch { /* A display observer must not abort or delete the download. */ }
        }
        handle.close();
        if (received !== MODEL_BYTES || await ShowAudio.sha256File(staged.uri) !== MODEL_SHA) throw failedDownload('The file is not the speech model.');
        if (signal?.aborted || isCriticalSessionActive()) throw cancelledDownload();
        const destination = modelFile(); if (destination.exists) destination.delete(); await staged.move(destination);
      } catch (error) { transfer.abort(); await reader?.cancel().catch(() => undefined); try {handle.close()} catch { /* Already closed. */ } if (staged.exists) staged.delete(); throw error; }
      finally { signal?.removeEventListener('abort', forward); try { reader?.releaseLock(); } catch { /* Keep the original download error. */ } }
      } finally { modelDownloadInProgress = false; }
    },
    /** One phrase per line, as the rule form takes them. */
    suggestVariants(phrases: string): readonly string[] {
      const lines = phrases.split('\n').map((line) => line.trim()).filter(Boolean);
      return [...new Set(lines.flatMap(variantsOf))].filter((text) => !lines.includes(text)).slice(0, 8);
    },
  };
}
