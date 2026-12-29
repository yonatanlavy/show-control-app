// Measures what the phone made: how loud each tone is at every moment, and where a pitch changes.
import fs from 'node:fs'; import path from 'node:path'
import { cases } from './cases.mjs'
const [, , folder, source] = process.argv; let failed = 0
const say = (ok, text) => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`) }
const wav = (file) => { const b = fs.readFileSync(file); let at = 12; while (b.toString('latin1', at, at + 4) !== 'data') at += 8 + b.readUInt32LE(at + 4); const channels = b.readUInt16LE(22); const start = at + 8; const count = Math.floor((b.length - start) / 2); return { channels, rate: b.readUInt32LE(24), samples: new Int16Array(b.buffer.slice(b.byteOffset + start, b.byteOffset + start + count * 2)), frames: Math.floor(count / channels) } }
const tones = { 'a.mp3': [440, 660, 180], 'b.m4a': [880, 1100, 200], 'c.wav': [1320, 1540, 60], 'd.flac': [550, 770, 60], 'e.wav': [2000, 2000, 0.4], 'f.wav': [300, 500, 10], 'long1.mp3': [440, 660, 240], 'long2.mp3': [880, 1100, 240], 'long3.m4a': [550, 770, 240] }
const level = (w, hertz, center, width) => { const n = Math.round(width * w.rate); const from = Math.round(center * w.rate - n / 2); let re = 0; let im = 0; let sum = 0; for (let i = 0; i < n; i += 1) { const f = from + i; if (f < 0 || f >= w.frames) continue; const shape = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / n); const v = w.samples[f * w.channels] / 32768 * shape; re += v * Math.cos(2 * Math.PI * hertz * f / w.rate); im += v * Math.sin(2 * Math.PI * hertz * f / w.rate); sum += shape } return 2 * Math.hypot(re, im) / sum }
// ffmpeg turns one channel into two 3 dB quieter, so only the sound with one channel has its full level.
const base = (file) => file === 'c.wav' ? 0.3 : 0.3 * Math.SQRT1_2
const rising = { smooth: (p) => p * p * (3 - 2 * p), equalPower: (p) => Math.sin(p * Math.PI / 2), linear: (p) => p }; const falling = { smooth: (p) => 1 - rising.smooth(p), equalPower: (p) => Math.cos(p * Math.PI / 2), linear: (p) => 1 - p }
const wanted = (part, at) => { const inside = at * 1000 - part.startMs; if (inside < 0 || inside >= part.lengthMs) return 0; let l = inside < part.fadeInMs ? rising[part.fadeInCurve](inside / part.fadeInMs) : 1; const left = part.lengthMs - inside; if (left < part.fadeOutMs) l = Math.min(l, falling[part.fadeOutCurve](1 - left / part.fadeOutMs)); return l * part.gain * base(nameOf(part)) }
const nameOf = (part) => part.uri.slice(1, -1)
for (const [name, request] of Object.entries(cases)) {
  const file = path.join(folder, `${name}.wav`); if (!fs.existsSync(file)) { say(false, `${name}: no file`); continue }
  const w = wav(file); const offset = (request.fromMs ?? 0) / 1000; const end = Math.max(...request.parts.map((p) => p.startMs + p.lengthMs)); const length = (Math.min(end, request.toMs ?? end) - (request.fromMs ?? 0)) / 1000
  if (name === 'straight') {
    let run = 0; let longest = 0; let at = 0; for (let f = 0; f < w.frames; f += 1) { if (Math.abs(w.samples[f * w.channels]) < 80) { run += 1; if (run > longest) { longest = run; at = f / w.rate } } else run = 0 }
    say(longest / w.rate < 0.012, `${name}: no hole where one song follows the other, longest ${(longest / w.rate * 1000).toFixed(1)} ms at ${at.toFixed(2)} s; ${(w.frames / w.rate).toFixed(3)} s of ${length} s`); continue
  }
  say(Math.abs(w.frames / w.rate - length) < 0.002, `${name}: ${(w.frames / w.rate).toFixed(3)} s of ${length} s, ${w.rate} Hz, ${w.channels} channels`)
  if (name === 'untouched') { const s = wav(path.join(source, 'f.wav')); let worst = 0; for (let i = 0; i < Math.min(s.samples.length, w.samples.length); i += 1) worst = Math.max(worst, Math.abs(s.samples[i] - w.samples[i])); say(worst === 0 && s.samples.length === w.samples.length, `${name}: bit for bit the same as its file (worst ${worst})`) }
  // How loud every tone is, every 0.23 s, away from a change of pitch.
  let worst = 0; let where = ''; const all = []
  for (let at = offset + 0.06; at < offset + length - 0.06; at += Math.max(0.23, length / 1500)) for (const file of new Set(request.parts.map(nameOf))) {
    const [first, second, seconds] = tones[file]; if (seconds < 1) continue
    for (const hertz of new Set([first, second])) {
      let want = 0; let edge = false
      for (const part of request.parts.filter((p) => nameOf(p) === file)) { const inside = (at * 1000 - part.startMs) * part.playbackRate + part.trimInMs; const half = seconds * 500; if (Math.abs(inside - half) < 120 || Math.abs(at * 1000 - part.startMs) < 80 || Math.abs(at * 1000 - part.startMs - part.lengthMs) < 80) edge = true; if ((inside < half) === (hertz === first)) want += wanted(part, at) }
      if (edge) continue
      const off = Math.abs(level(w, hertz, at - offset, 0.05) - want); if (want > 0.01) all.push(off); if (off > worst) { worst = off; where = `${file} ${hertz} Hz at ${at.toFixed(2)} s` }
    }
  }
  all.sort((x, y) => x - y); if (name === 'speed') say(all[Math.floor(all.length / 2)] < 0.03, `${name}: usual difference ${(all[Math.floor(all.length / 2)] * 100).toFixed(2)}%, nine of ten under ${(all[Math.floor(all.length * 0.9)] * 100).toFixed(2)}%, worst ${(worst * 100).toFixed(2)}% (${where}); a tone through the speed changer is never quite even`)
  if (name !== 'effects' && name !== 'speed') say(worst < 0.008, `${name}: every tone as loud as calculated, worst ${(worst * 100).toFixed(2)}% of full level (${where})`)
  // Where the pitch changes says whether a song sits exactly at its place.
  for (const part of request.parts) {
    const [first, second, seconds] = tones[nameOf(part)]; const change = part.startMs + (seconds * 500 - part.trimInMs) / part.playbackRate; const at = change / 1000 - offset
    if (first === second || change < part.startMs + 200 || change > part.startMs + part.lengthMs - 200 || at < 0.2 || at > length - 0.2) continue
    let best = 0; let gap = Infinity; const width = 0.02
    for (let shift = -0.08; shift <= 0.08; shift += 0.0005) { const d = Math.abs(level(w, first, at + shift, width) - level(w, second, at + shift, width)); if (d < gap) { gap = d; best = shift } }
    say(Math.abs(best) <= (part.playbackRate === 1 ? 0.03 : 0.05), `${name}: ${nameOf(part)} is ${(best * 1000).toFixed(1)} ms from its exact place`)
  }
  if (name === 'effects') { const on = (at) => level(w, 2000, at, 0.02); const together = (at) => request.parts.filter((q) => q.startMs <= at && at < q.startMs + 340).length; say(request.parts.every((p) => Math.abs(on((p.startMs + 100) / 1000) - together(p.startMs + 100) * 0.9 * base('e.wav')) < 0.01) && on(0.45) < 0.001 && on(2.5) < 0.001, `${name}: six hits at their places, silence between them`) }
}
const same = (a, b, from) => { const x = wav(path.join(folder, `${a}.wav`)); const y = wav(path.join(folder, `${b}.wav`)); const skip = Math.round(from * x.rate) * x.channels; let worst = 0; for (let i = 0; i < y.samples.length; i += 1) worst = Math.max(worst, Math.abs(x.samples[i + skip] - y.samples[i])); return worst }
say(same('row', 'row-again', 0) === 0, 'the same songs give the same file'); say(same('row', 'row-window', 50) <= 1, `listening to a join is the same sound as the finished song (worst ${same('row', 'row-window', 50)})`)
console.log(fs.readFileSync(path.join(folder, 'log.txt'), 'utf8')); process.exitCode = failed ? 1 : 0
