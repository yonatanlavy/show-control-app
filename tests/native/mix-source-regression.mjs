/* Runs the arithmetic that puts songs together (PcmMixer.kt, and PcmMixer.swift with --swift) on sounds that can be
 * calculated, and compares every sample with the calculation. Decoding a file is not part of this: it needs a phone's
 * own decoders. Nor does it say how a crossfade sounds to an ear.
 *
 *   node tests/native/mix-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars] [--swift] [--no-kotlin]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const flag = (name) => process.argv.includes(`--${name}`);
const here = path.join(root, 'tests/native/mix'); const casesFile = path.join(here, 'cases.txt');
const checks = [];

const readWav = (file) => {
  const bytes = fs.readFileSync(file); const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(bytes.toString('latin1', 0, 4) + bytes.toString('latin1', 8, 16) + bytes.toString('latin1', 36, 40), 'RIFFWAVEfmt data');
  assert.equal(view.getUint32(4, true), bytes.length - 8); assert.equal(view.getUint32(40, true), bytes.length - 44); assert.equal(view.getUint16(20, true), 1); assert.equal(view.getUint16(34, true), 16);
  const channels = view.getUint16(22, true); const rate = view.getUint32(24, true); assert.equal(view.getUint32(28, true), rate * channels * 2);
  const samples = new Int16Array((bytes.length - 44) / 2); for (let index = 0; index < samples.length; index += 1) samples[index] = view.getInt16(44 + index * 2, true);
  return { channels, rate, frames: samples.length / channels, samples };
};
const rising = { linear: (p) => p, smooth: (p) => p * p * (3 - 2 * p), equalPower: (p) => Math.sin(p * Math.PI / 2) };
const falling = { linear: (p) => 1 - p, smooth: (p) => 1 - rising.smooth(p), equalPower: (p) => Math.cos(p * Math.PI / 2) };
const cases = fs.readFileSync(casesFile, 'utf8').split('\n').filter((line) => line.trim() && !line.startsWith('#')).reduce((all, line) => {
  const [word, ...rest] = line.trim().split(' ');
  if (word === 'case') all.push({ name: rest[0], rate: Number(rest[1]), channels: Number(rest[2]), from: Number(rest[3]), to: Number(rest[4]), voices: [] });
  else all.at(-1).voices.push({ kind: rest[0], hertz: Number(rest[1]), amplitude: Number(rest[2]), start: Number(rest[3]), frames: Number(rest[4]), gain: Number(rest[5]), fadeIn: Number(rest[6]), inCurve: rest[7], fadeOut: Number(rest[8]), outCurve: rest[9] });
  return all;
}, []);
const clamp = (value) => Math.max(-32768, Math.min(32767, value)); const half = (value) => Math.floor(value + 0.5);
function expected({ rate, voices }, frame, channel) {
  let sum = 0;
  for (const voice of voices) {
    const inside = frame - voice.start; if (inside < 0 || inside >= voice.frames) continue;
    const raw = clamp(half(voice.kind === 'sine' ? Math.sin(2 * Math.PI * voice.hertz * inside / rate) * voice.amplitude : voice.kind === 'ramp' ? inside % 65536 - 32768 : voice.amplitude));
    let level = inside < voice.fadeIn ? rising[voice.inCurve](inside / voice.fadeIn) : 1; const left = voice.frames - inside;
    if (left <= voice.fadeOut) level = Math.min(level, falling[voice.outCurve]((voice.fadeOut - left) / voice.fadeOut));
    sum += (channel === 0 ? raw : clamp(-raw)) * level * voice.gain;
  }
  return sum;
}
function judge(folder) {
  for (const entry of cases) {
    const wav = readWav(path.join(folder, `${entry.name}.wav`)); assert.equal(wav.rate, entry.rate); assert.equal(wav.channels, entry.channels); assert.equal(wav.frames, entry.to - entry.from, entry.name);
    let worst = 0; let steepest = 0; let limited = 0;
    for (let frame = 0; frame < wav.frames; frame += 1) for (let channel = 0; channel < wav.channels; channel += 1) {
      const heard = wav.samples[frame * wav.channels + channel]; const wanted = expected(entry, entry.from + frame, channel);
      if (entry.name === 'two-loud-songs-meet') {
        // Never cut off: a little quieter than the sum where the sum does not fit, in one smooth movement, and the same shape.
        if (Math.abs(wanted) > 200) { const level = heard / wanted; assert.ok(level > 0.6 && level < 1.02, `${entry.name}: level ${level} at ${frame}`); if (level < 0.99) limited += 1; }
        if (frame) steepest = Math.max(steepest, Math.abs(heard - wav.samples[(frame - 1) * wav.channels + channel]));
      } else worst = Math.max(worst, Math.abs(heard - wanted));
    }
    if (entry.name === 'one-song-unchanged') assert.equal(worst, 0, 'one song alone has to pass through bit for bit');
    // Half a step of rounding, and a little for 32-bit arithmetic.
    else assert.ok(worst <= 0.6, `${entry.name}: ${worst} steps away from the calculation`);
    // 100 Hz at full level moves at most 467 steps from one sample to the next. A cut or a jump in the level would be more.
    if (entry.name === 'two-loud-songs-meet') { assert.ok(limited > 1000, 'the loud place was not held back'); assert.ok(steepest < 700, `a jump of ${steepest}`); }
  }
  for (const [from, to] of [[44100, 48000], [48000, 44100], [22050, 44100]]) {
    const file = path.join(folder, `rate-${from}-${to}.wav`); if (!fs.existsSync(file)) continue;
    const wav = readWav(file); assert.ok(Math.abs(wav.frames - to * 2) <= 1, `${from}-${to}: ${wav.frames} frames`);
    [1000, 5000].forEach((hertz, channel) => {
      let noise = 0; let signal = 0;
      for (let frame = 200; frame < wav.frames - 200; frame += 1) { const wanted = Math.sin(2 * Math.PI * hertz * frame / to) * 20000; noise += (wav.samples[frame * 2 + channel] - wanted) ** 2; signal += wanted ** 2; }
      const decibels = 10 * Math.log10(signal / noise); assert.ok(decibels > 70, `${from} to ${to}, ${hertz} Hz: only ${decibels.toFixed(1)} dB above its own noise`);
    });
  }
}
const run = (platform, work) => { try { checks.push({ platform, result: 'pass', evidence: work() }); } catch (error) { checks.push({ platform, result: 'fail', detail: String(error) }); } };
fs.mkdirSync(path.join(root, '.native-check'), { recursive: true });
const output = fs.mkdtempSync(path.join(root, '.native-check/mix-source-'));
const folders = {};

if (!flag('no-kotlin')) run('Android', () => {
  const jarsIn = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => { const full = path.join(directory, entry.name); return entry.isDirectory() ? jarsIn(full) : entry.name.endsWith('.jar') ? [full] : []; });
  const available = jarsIn(option('kotlin-lib', path.join(os.homedir(), '.gradle/caches/modules-2/files-2.1'))).filter((jar) => !/sources|javadoc/.test(jar)).sort();
  const jars = ['kotlin-compiler-embeddable-', 'kotlin-stdlib-2', 'kotlin-script-runtime-', 'kotlin-reflect-', 'trove4j-', 'annotations-', 'kotlinx-coroutines-core-jvm-'].map((name) => { const found = available.find((jar) => path.basename(jar).startsWith(name)); assert.ok(found, `Missing compiler jar: ${name}`); return found; });
  const java = option('java', process.platform === 'win32' ? 'C:/Program Files/Android/Android Studio/jbr/bin/java.exe' : 'java'); const classpath = jars.join(path.delimiter); const classes = path.join(output, 'classes');
  const compiled = spawnSync(java, ['-cp', classpath, 'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler', '-no-stdlib', '-no-reflect', '-nowarn', '-jvm-target', '17', '-classpath', classpath, '-d', classes,
    path.join(root, 'modules/show-audio/android/src/main/java/app/showcontrol/audio/PcmMixer.kt'), path.join(here, 'MixRun.kt')], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, `Compilation failed: ${compiled.error ?? compiled.stderr}`);
  const folder = folders.android = path.join(output, 'android'); fs.mkdirSync(folder);
  const ran = spawnSync(java, ['-cp', [classes, classpath].join(path.delimiter), 'app.showcontrol.audio.MixRunKt', folder, casesFile], { encoding: 'utf8' });
  assert.equal(ran.status, 0, `The run failed: ${ran.error ?? ran.stderr}`); judge(folder);
  return `${cases.length} combined songs and 3 changes of rate, every sample compared; the production PcmMixer.kt on a JVM`;
});
if (flag('swift')) run('iPhone', () => {
  const program = path.join(output, 'mix-run');
  const compiled = spawnSync('swiftc', ['-O', '-o', program, path.join(root, 'modules/show-audio/ios/PcmMixer.swift'), path.join(here, 'main.swift')], { encoding: 'utf8' });
  assert.equal(compiled.status, 0, `Compilation failed: ${compiled.error ?? compiled.stderr}`);
  const folder = folders.ios = path.join(output, 'ios'); fs.mkdirSync(folder);
  const ran = spawnSync(program, [folder, casesFile], { encoding: 'utf8' }); assert.equal(ran.status, 0, `The run failed: ${ran.error ?? ran.stderr}`); judge(folder);
  return `${cases.length} combined songs, every sample compared; the production PcmMixer.swift`;
});
if (folders.android && folders.ios && checks.every((check) => check.result === 'pass')) run('Both the same', () => {
  let worst = 0;
  for (const { name } of cases) { const [a, b] = [folders.android, folders.ios].map((folder) => readWav(path.join(folder, `${name}.wav`)).samples); for (let index = 0; index < a.length; index += 1) worst = Math.max(worst, Math.abs(a[index] - b[index])); }
  assert.ok(worst <= 1, `${worst} steps apart`); return `Android and iPhone are at most ${worst} step of 65,536 apart`;
});
console.log(JSON.stringify({ checks }, null, 2));
process.exitCode = checks.every((check) => check.result === 'pass') ? 0 : 1;
