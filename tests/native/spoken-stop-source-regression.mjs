/* Compiles the actual Android listening methods against a microphone and a player double, then changes the song
 * while the words are still being worked out. iOS follows the same rule in SpeechMoment.swift.
 * This is not an Android build, and it says nothing about what is heard on a phone.
 *
 *   node tests/native/spoken-stop-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const androidRoot = path.join(root, 'modules/show-voice/android/src/main/java/app/showcontrol/voice');
const androidPath = option('android-source', path.join(androidRoot, 'ShowVoiceModule.kt'));
const library = option('kotlin-lib', path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1'));
const jarsIn = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? jarsIn(full) : entry.name.endsWith('.jar') ? [full] : [];
});
const between = (source, start, end) => {
  const from = source.indexOf(start); const to = source.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from && source.indexOf(start, from + 1) < 0, `Voice boundary changed; review the harness: ${start.trim()}`);
  return source.slice(from, to);
};
const checks = [];

try {
  const source = fs.readFileSync(androidPath, 'utf8').replaceAll('\r\n', '\n');
  const harness = fs.readFileSync(path.join(root, 'tests/native/spoken-stop/VoiceHarness.kt'), 'utf8')
    .replace('    // ACTUAL_PHRASE', () => between(source, '            val data = speech.toFloatArray()', '          }\n        }\n      } catch'))
    .replace('  // ACTUAL_UPDATE', () => between(source, '  fun update(event: JSONObject) {', '  private fun normalized('))
    .replace('  // ACTUAL_RECOGNIZED', () => between(source, '  private fun normalized(', '  fun stop(reason: String) {'));
  fs.mkdirSync(path.join(root, '.native-check'), { recursive: true });
  const output = fs.mkdtempSync(path.join(root, '.native-check/spoken-stop-source-'));
  const harnessPath = path.join(output, 'VoiceHarness.kt');
  fs.writeFileSync(harnessPath, harness);
  const available = jarsIn(library).filter((jar) => !/sources|javadoc/.test(jar)).sort();
  const jars = ['kotlin-compiler-embeddable-', 'kotlin-stdlib-2', 'kotlin-script-runtime-', 'kotlin-reflect-', 'trove4j-', 'annotations-', 'kotlinx-coroutines-core-jvm-'].map((name) => {
    const found = available.find((jar) => path.basename(jar).startsWith(name)); assert.ok(found, `Missing compiler jar: ${name}`); return found;
  });
  const java = option('java', process.platform === 'win32' ? 'C:/Program Files/Android/Android Studio/jbr/bin/java.exe' : 'java');
  const classpath = jars.join(path.delimiter); const classes = path.join(output, 'classes');
  const compiled = spawnSync(java, ['-cp', classpath, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-jvm-target', '17', '-classpath', classpath, '-d', classes,
    path.join(androidRoot, 'SpeechMoment.kt'), ...['Json.kt', 'SpokenStopRegression.kt', 'PhraseChecks.kt'].map((file) => path.join(root, 'tests/native/spoken-stop', file)), harnessPath], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, `Android method compilation failed: ${compiled.error ?? compiled.stderr}`);
  const ran = spawnSync(java, ['-cp', [classes, classpath].join(path.delimiter), 'app.showcontrol.voice.SpokenStopRegressionKt'], { encoding: 'utf8' });
  process.stdout.write(ran.stdout ?? '');
  assert.equal(ran.status, 0, `Android spoken stop regression failed: ${ran.error ?? ran.stderr}`);
  checks.push({ platform: 'Android', result: 'pass', evidence: 'Production phrase, player-state and recognition methods compiled and run on a JVM; speech recognition and the player are doubles' });
} catch (error) {
  checks.push({ platform: 'Android', result: 'fail', detail: String(error) });
}

console.log(JSON.stringify({ checks }, null, 2));
process.exitCode = checks.every((check) => check.result === 'pass') ? 0 : 1;
