/* Compiles the whole Android player service, its policies and its real gain envelope against doubles for Android and
 * Media3, then plays complete shows on a clock that only the test moves. What it hears is the envelope's own output.
 * This is not an Android build. Swift is not compiled here, and it says nothing about what is heard on a phone.
 *
 *   node tests/native/service-run-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const moduleRoot = path.join(root, 'modules/show-audio/android/src/main');
const androidRoot = path.join(moduleRoot, 'java/app/showcontrol/audio');
const doubles = path.join(root, 'tests/native/service-run');
const library = option('kotlin-lib', path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1'));
const jarsIn = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? jarsIn(full) : entry.name.endsWith('.jar') ? [full] : [];
});
const read = (file) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const checks = [];

try {
  fs.mkdirSync(path.join(root, '.native-check'), { recursive: true });
  const output = fs.mkdtempSync(path.join(root, '.native-check/service-run-source-'));
  const write = (name, text) => { const file = path.join(output, name); fs.writeFileSync(file, text); return file; };
  const strings = [...read(path.join(moduleRoot, 'res/values/strings.xml')).matchAll(/<string name="([^"]+)"/g)].map(([, name]) => name);
  const doubled = ['AndroidDoubles.kt', 'AndroidxDoubles.kt'].flatMap((name) => read(path.join(doubles, name)).split(/^(?=package )/m).slice(1).map((text, index) =>
    write(`${index}-${name}`, text.replace('// RESOURCE_NAMES', strings.map((entry, id) => `const val ${entry} = ${id + 1}`).join('; ')))));
  const bridge = read(path.join(androidRoot, 'ShowAudioModule.kt')); const start = bridge.indexOf('object ShowAudioRuntime {');
  assert.ok(start > 0, 'Runtime boundary changed; review the harness');
  const runtime = write('ShowAudioRuntime.kt', `package app.showcontrol.audio\nimport android.app.Activity\nimport android.content.Context\nimport android.content.Intent\nimport android.os.Handler\nimport android.os.Looper\n${bridge.slice(start)}`);
  // Each run is one behaviour with its own main function, so it can come and go with that behaviour.
  const runs = fs.readdirSync(doubles).filter((name) => name.endsWith('Run.kt')).map((name) => path.basename(name, '.kt')).sort();
  assert.ok(runs.length > 0, 'No service run was found');
  // The Expo bridge, file inspection, quiet mode and phone-status readings are not what plays the show.
  const outside = ['ShowAudioModule.kt', 'MixRenderer.kt', 'AudioFileTools.kt', 'ShowQuietMode.kt', 'BackgroundReliability.kt'];
  const production = fs.readdirSync(androidRoot).filter((name) => name.endsWith('.kt') && !outside.includes(name)).map((name) => path.join(androidRoot, name));
  const available = jarsIn(library).filter((jar) => !/sources|javadoc/.test(jar)).sort();
  const jars = ['kotlin-compiler-embeddable-', 'kotlin-stdlib-2', 'kotlin-script-runtime-', 'kotlin-reflect-', 'trove4j-', 'annotations-', 'kotlinx-coroutines-core-jvm-'].map((name) => {
    const found = available.find((jar) => path.basename(jar).startsWith(name)); assert.ok(found, `Missing compiler jar: ${name}`); return found;
  });
  const java = option('java', process.platform === 'win32' ? 'C:/Program Files/Android/Android Studio/jbr/bin/java.exe' : 'java');
  const classpath = jars.join(path.delimiter); const classes = path.join(output, 'classes');
  const compiled = spawnSync(java, ['-cp', classpath, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-nowarn', '-jvm-target', '17', '-classpath', classpath, '-d', classes,
    ...production, runtime, ...doubled, path.join(doubles, 'Stage.kt'), ...runs.map((name) => path.join(doubles, `${name}.kt`))], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, `Android service compilation failed: ${compiled.error ?? compiled.stderr}`);
  for (const name of runs) {
    const ran = spawnSync(java, ['-cp', [classes, classpath].join(path.delimiter), `app.showcontrol.audio.${name}Kt`, path.join(output, name)], { encoding: 'utf8' });
    process.stdout.write(ran.stdout ?? '');
    assert.equal(ran.status, 0, `${name} failed: ${ran.error ?? ran.stderr}`);
  }
  checks.push({ platform: 'Android', result: 'pass', evidence: 'The complete production service, policies and gain envelope compiled and run on a JVM; Android, Media3 and the clock are doubles' });
} catch (error) {
  checks.push({ platform: 'Android', result: 'fail', detail: String(error) });
}

console.log(JSON.stringify({ checks }, null, 2));
process.exitCode = checks.every((check) => check.result === 'pass') ? 0 : 1;
