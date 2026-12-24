/* Compiles the actual Android dispatch, execute and voice-admission methods against engine doubles and a held queue,
 * then runs the press orders that used to lock a show. iOS keeps one first-in, first-out queue.
 * This is not an Android build, and it says nothing about what is heard on a phone.
 *
 *   node tests/native/command-order-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const androidRoot = path.join(root, 'modules/show-audio/android/src/main/java/app/showcontrol/audio');
const androidPath = option('android-source', path.join(androidRoot, 'ShowAudioService.kt'));
const library = option('kotlin-lib', path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1'));
const jarsIn = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? jarsIn(full) : entry.name.endsWith('.jar') ? [full] : [];
});
const between = (source, start, end) => {
  const from = source.indexOf(start); const to = source.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from && source.indexOf(start, from + 1) < 0, `Service boundary changed; review the harness: ${start.trim()}`);
  return source.slice(from, to);
};
const checks = [];

try {
  const source = fs.readFileSync(androidPath, 'utf8').replaceAll('\r\n', '\n');
  const harness = fs.readFileSync(path.join(root, 'tests/native/command-order/ServiceHarness.kt'), 'utf8')
    .replace('  // ACTUAL_DISPATCH', () => between(source, '  internal fun dispatchCommand(', '  internal fun shutdownEngine('))
    .replace('  // ACTUAL_EXECUTE', () => between(source, '  private fun executeCommand(', '  internal fun getRunState('))
    .replace('  // ACTUAL_SEMANTIC', () => between(source, '  internal fun dispatchSemantic(', '  private fun executeSemantic('))
    .replace('  // ACTUAL_CONTEXT', () => between(source, '  private fun validateSemanticContext(', '  private fun currentBackTarget('))
    .replace('  // ACTUAL_ADOPT', () => between(source, '  private fun adoptVoice(', '  private fun finishVoice('));
  fs.mkdirSync(path.join(root, '.native-check'), { recursive: true });
  const output = fs.mkdtempSync(path.join(root, '.native-check/command-order-source-'));
  const harnessPath = path.join(output, 'ServiceHarness.kt');
  fs.writeFileSync(harnessPath, harness);
  const available = jarsIn(library).filter((jar) => !/sources|javadoc/.test(jar)).sort();
  const jars = ['kotlin-compiler-embeddable-', 'kotlin-stdlib-2', 'kotlin-script-runtime-', 'kotlin-reflect-', 'trove4j-', 'annotations-', 'kotlinx-coroutines-core-jvm-'].map((name) => {
    const found = available.find((jar) => path.basename(jar).startsWith(name)); assert.ok(found, `Missing compiler jar: ${name}`); return found;
  });
  const java = option('java', process.platform === 'win32' ? 'C:/Program Files/Android/Android Studio/jbr/bin/java.exe' : 'java');
  const classpath = jars.join(path.delimiter); const classes = path.join(output, 'classes');
  const compiled = spawnSync(java, ['-cp', classpath, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-jvm-target', '17', '-classpath', classpath, '-d', classes,
    ...['NativeRemoteCoordinator.kt', 'TransportIdentity.kt'].map((file) => path.join(androidRoot, file)),
    ...['Json.kt', 'CommandOrderRegression.kt'].map((file) => path.join(root, 'tests/native/command-order', file)), harnessPath], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, `Android method compilation failed: ${compiled.error ?? compiled.stderr}`);
  const ran = spawnSync(java, ['-cp', [classes, classpath].join(path.delimiter), 'app.showcontrol.audio.CommandOrderRegressionKt'], { encoding: 'utf8' });
  process.stdout.write(ran.stdout ?? '');
  assert.equal(ran.status, 0, `Android command order regression failed: ${ran.error ?? ran.stderr}`);
  checks.push({ platform: 'Android', result: 'pass', evidence: 'Production dispatch, execute and voice-admission methods compiled and run on a JVM with a held queue; the engine is a double' });
} catch (error) {
  checks.push({ platform: 'Android', result: 'fail', detail: String(error) });
}

console.log(JSON.stringify({ checks }, null, 2));
process.exitCode = checks.every((check) => check.result === 'pass') ? 0 : 1;
