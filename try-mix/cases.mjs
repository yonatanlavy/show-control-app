// Writes the requests that the app would send, one file per case. `{x}` is the sound's place on the device.
import fs from 'node:fs'
const part = (file, trimInMs, trimOutMs, startMs, more = {}) => { const rate = more.playbackRate ?? 1; return { uri: `{${file}}`, trimInMs, trimOutMs, playbackRate: rate, gain: 1, startMs, lengthMs: Math.round((trimOutMs - trimInMs) / rate), fadeInMs: 0, fadeInCurve: 'smooth', fadeOutMs: 0, fadeOutCurve: 'smooth', ...more } }
const row = [part('a.mp3', 60_000, 120_000, 0, { fadeOutMs: 4000, fadeOutCurve: 'equalPower' }), part('b.m4a', 0, 200_000, 56_000, { gain: 0.5, fadeInMs: 4000, fadeInCurve: 'equalPower', fadeOutMs: 3000 }), part('c.wav', 0, 60_000, 256_000, { gain: 0.8, fadeInMs: 800 })]
const long = [part('long1.mp3', 0, 240_000, 0, { fadeOutMs: 2000, fadeOutCurve: 'equalPower' }), part('long2.mp3', 0, 240_000, 238_000, { fadeInMs: 2000, fadeInCurve: 'equalPower', fadeOutMs: 2000, fadeOutCurve: 'equalPower' }), part('long3.m4a', 0, 240_000, 476_000, { fadeInMs: 2000, fadeInCurve: 'equalPower' })]
export const cases = {
  row: { parts: row }, 'row-again': { parts: row }, 'row-window': { fromMs: 50_000, toMs: 64_000, parts: row },
  effects: { parts: [0, 500, 1000, 1500, 3000, 3200].map((at) => part('e.wav', 0, 400, at, { fadeOutMs: 40, gain: 0.9 })) },
  speed: { parts: [part('d.flac', 5_000, 55_000, 0, { playbackRate: 1.25 }), part('d.flac', 5_000, 55_000, 41_000, { playbackRate: 0.8 })] },
  'jump-aac': { parts: [part('b.m4a', 90_000, 110_000, 0)] }, 'jump-mp3': { parts: [part('a.mp3', 80_000, 100_000, 0)] },
  // A compressed file says that it is a little longer than it is. The next song still follows without a hole.
  straight: { parts: [part('a.mp3', 170_000, 180_045, 0, { fadeOutMs: 6, fadeOutCurve: 'linear' }), part('b.m4a', 190_000, 200_020, 10_045, { follows: true, fadeInMs: 6, fadeInCurve: 'linear', fadeOutMs: 6, fadeOutCurve: 'linear' }), part('f.wav', 0, 10_000, 20_065, { follows: true, fadeInMs: 6, fadeInCurve: 'linear' })] },
  untouched: { parts: [part('f.wav', 0, 10_000, 0)] },
  long: { parts: long }, 'long-other-join': { parts: long.map((one, index) => index === 1 ? { ...one, fadeInMs: 1500 } : one) }, 'long-listen': { fromMs: 234_000, toMs: 244_000, parts: long },
}
if (process.argv[1].endsWith('cases.mjs') && process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(Object.entries(cases).map(([name, request]) => ({ name, request }))))
