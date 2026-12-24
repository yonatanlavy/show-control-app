/** Shared by the source regressions that run a whole Android class: compile the app's own files with doubles, then run one main. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const jarsIn = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? jarsIn(full) : entry.name.endsWith('.jar') ? [full] : [];
});

/** Kotlin wants one package in each file; the doubles are easier to read in one. */
export function doubles(file) {
  const parts = fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n').split(/^(?=package )/m).filter((part) => part.startsWith('package '));
  return Object.fromEntries(parts.map((part, index) => [`Double${index}.kt`, part]));
}

/** `files` are compiled where they are; `written` are texts made for this run. The exit code is the result. */
export function compileAndRun({ name, main, files, written }) {
  const work = path.join(root, '.native-check'); fs.mkdirSync(work, { recursive: true });
  const output = fs.mkdtempSync(path.join(work, `${name}-`));
  try {
    for (const [file, text] of Object.entries(written)) fs.writeFileSync(path.join(output, file), text);
    const available = jarsIn(option('kotlin-lib', path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1'))).filter((jar) => !/sources|javadoc/.test(jar)).sort();
    const jars = ['kotlin-compiler-embeddable-', 'kotlin-stdlib-2', 'kotlin-script-runtime-', 'kotlin-reflect-', 'trove4j-', 'annotations-', 'kotlinx-coroutines-core-jvm-'].map((jar) => {
      const found = available.find((candidate) => path.basename(candidate).startsWith(jar)); assert.ok(found, `Missing compiler jar: ${jar}`); return found;
    });
    const java = option('java', process.platform === 'win32' ? 'C:/Program Files/Android/Android Studio/jbr/bin/java.exe' : 'java');
    const classpath = jars.join(path.delimiter); const classes = path.join(output, 'classes');
    const compiled = spawnSync(java, ['-cp', classpath, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-nowarn', '-no-stdlib', '-no-reflect', '-jvm-target', '17', '-classpath', classpath, '-d', classes,
      ...files.map((file) => path.join(root, file)), ...Object.keys(written).map((file) => path.join(output, file))], { encoding: 'utf8' });
    assert.equal(compiled.status, 0, `Compilation failed: ${compiled.error ?? compiled.stderr}`);
    const ran = spawnSync(java, ['-cp', [classes, classpath].join(path.delimiter), main], { encoding: 'utf8', timeout: 60_000 });
    process.stdout.write(ran.stdout ?? '');
    if (ran.status !== 0) { console.error(`FAIL ${name}: ${ran.error ?? ran.stderr}`); process.exitCode = 1; } else console.log(`PASS ${name}`);
  } catch (error) { console.error(`FAIL ${name}: ${error}`); process.exitCode = 1; }
  finally { fs.rmSync(output, { recursive: true, force: true }); if (!fs.readdirSync(work).length) fs.rmdirSync(work); }
}
