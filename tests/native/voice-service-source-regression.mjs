/* Compiles the whole Android listening service (modules/show-voice) against small Android doubles and runs it: the
 * microphone that is unplugged, the reason that stays readable, the app that is swiped away. Speech recognition is a double.
 * This is not an Android build, and it says nothing about what is heard on a phone.
 *
 *   node tests/native/voice-service-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import fs from 'node:fs';
import path from 'node:path';
import { compileAndRun, doubles, root } from './support/kotlin-run.mjs';

const source = fs.readFileSync(path.join(root, 'modules/show-voice/android/src/main/java/app/showcontrol/voice/ShowVoiceModule.kt'), 'utf8').replaceAll('\r\n', '\n');
// The model is native code: only its declaration leaves, everything else is the app's own text.
const from = source.indexOf('internal object WhisperNative {'); const to = source.indexOf('class ShowVoiceModule');
if (from < 0 || to < from) throw new Error('Voice boundary changed; review the harness');

compileAndRun({
  name: 'voice-service', main: 'app.showcontrol.voice.ListeningChecksKt',
  files: ['modules/show-voice/android/src/main/java/app/showcontrol/voice/SpeechMoment.kt', 'tests/native/spoken-stop/Json.kt', 'tests/native/voice-service/ListeningChecks.kt'],
  written: { 'ShowVoiceModule.kt': source.slice(0, from) + source.slice(to), ...doubles('tests/native/voice-service/Doubles.kt') },
});
